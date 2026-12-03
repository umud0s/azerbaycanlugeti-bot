import { describe, it, expect, beforeEach } from 'vitest';
import { openDb, migrate, type Db } from '../src/db/index.js';
import { dueReminders, markSent } from '../src/telegram/reminders.js';
import { buildMorningReport } from '../src/telegram/report.js';
import { handleMessage, pollOnce, newPairCode } from '../src/telegram/bot.js';
import { runTick } from '../src/telegram/scheduler.js';
import { getSetting, setSetting, TG } from '../src/telegram/store.js';
import { makeTelegramClient, type TgClient, type TgUpdate } from '../src/telegram/client.js';
import { loadConfig } from '../src/config.js';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/auth.js';

function fakeClient() {
  const sent: { chat: number; text: string }[] = [];
  const queue: TgUpdate[] = [];
  const client: TgClient = {
    async getMe() { return { username: 'umud_bot' }; },
    async sendMessage(chat, text) { sent.push({ chat, text }); },
    async getUpdates(offset) { return queue.filter((u) => u.update_id >= offset); },
  };
  return { client, sent, queue };
}
const at = (s: string) => new Date(s);
/** formatAmount sıxışmayan boşluq işlədir; testlərdə adi boşluğa çevrilir. */
const flat = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ');
let db: Db;
beforeEach(() => { db = openDb(':memory:'); migrate(db); });

describe('xatırlatmalar', () => {
  it('tapşırıq vaxtından öncə, qabaqcadan xəbərdarlıq anında göndərilir', () => {
    db.prepare("INSERT INTO tasks(title, due_at, remind_before_min) VALUES('Hesabat göndər', '2026-12-10T10:00:00.000Z', 30)").run();
    expect(dueReminders(db, at('2026-12-10T09:29:00Z'))).toHaveLength(0);
    const r = dueReminders(db, at('2026-12-10T09:31:00Z'));
    expect(r).toHaveLength(1);
    expect(r[0].text).toContain('Hesabat göndər');
    expect(r[0].text).toContain('14:00'); // Bakı vaxtı
  });
  it('göndərildikdən sonra təkrarlanmır, vaxt dəyişsə yenidən işə düşür', () => {
    db.prepare("INSERT INTO tasks(title, due_at) VALUES('A', '2026-12-10T10:00:00.000Z')").run();
    const [r] = dueReminders(db, at('2026-12-10T10:01:00Z'));
    markSent(db, r.key);
    expect(dueReminders(db, at('2026-12-10T10:02:00Z'))).toHaveLength(0);
    db.prepare("UPDATE tasks SET due_at = '2026-12-10T12:00:00.000Z'").run();
    expect(dueReminders(db, at('2026-12-10T12:01:00Z'))).toHaveLength(1);
  });
  it('görülmüş iş və çox köhnə vaxt üçün göndərilmir', () => {
    db.prepare("INSERT INTO tasks(title, due_at, status) VALUES('Bitib', '2026-12-10T10:00:00.000Z', 'done')").run();
    db.prepare("INSERT INTO tasks(title, due_at) VALUES('Köhnə', '2026-12-01T10:00:00.000Z')").run();
    expect(dueReminders(db, at('2026-12-10T10:05:00Z'))).toHaveLength(0);
  });
  it('görüş üçün 30 dəqiqə əvvəl, ləğv olunan görüş üçün heç', () => {
    db.prepare("INSERT INTO meetings(topic, at) VALUES('Müştəri', '2026-12-10T10:00:00.000Z')").run();
    db.prepare("INSERT INTO meetings(topic, at, status) VALUES('Ləğv', '2026-12-10T10:00:00.000Z', 'cancelled')").run();
    expect(dueReminders(db, at('2026-12-10T09:20:00Z'))).toHaveLength(0);
    const r = dueReminders(db, at('2026-12-10T09:40:00Z'));
    expect(r).toHaveLength(1);
    expect(r[0].text).toContain('Müştəri');
  });
});

describe('səhər hesabatı', () => {
  it('Bakı gününə görə bölür: UTC gecə yarısı ilə Bakı səhəri qarışmır', () => {
    // 2026-12-10 08:00 Bakı = 04:00Z; 2026-12-09 22:30Z = 2026-12-10 02:30 Bakı (həmin gün)
    db.prepare("INSERT INTO tasks(title, due_at) VALUES('Bu günün işi', '2026-12-09T22:30:00.000Z')").run();
    db.prepare("INSERT INTO tasks(title, due_at) VALUES('Sabahın işi', '2026-12-10T21:00:00.000Z')").run();
    const t = flat(buildMorningReport(db, at('2026-12-10T04:30:00Z')));
    expect(t).toContain('Bu günün işi');
    expect(t).not.toContain('Sabahın işi');
  });
  it('gecikmiş iş və yaxın ödənişləri göstərir, boş gündə bunu deyir', () => {
    expect(buildMorningReport(db, at('2026-12-10T04:30:00Z'))).toContain('planlaşdırılmış iş');
    db.prepare("INSERT INTO tasks(title, due_at) VALUES('Gecikən', '2026-12-08T10:00:00.000Z')").run();
    db.prepare("INSERT INTO bills(service, amount_q, due_date) VALUES('İşıq', 4550, '2026-12-11')").run();
    db.prepare("INSERT INTO bills(service, amount_q, due_date) VALUES('Uzaq', 1000, '2026-12-30')").run();
    const t = flat(buildMorningReport(db, at('2026-12-10T04:30:00Z')));
    expect(t).toContain('Gecikən');
    expect(t).toContain('2 gün gecikib');
    expect(t).toMatch(/İşıq: 45,50 ₼ · sabah/);
    expect(t).not.toContain('Uzaq');
  });
  it('borcun qalığı və büdcə aşımı hesablanır', () => {
    db.prepare("INSERT INTO accounts(name, opening_balance_q) VALUES('Nağd', 100000)").run();
    db.prepare("INSERT INTO debts(person, direction, principal_q, due_date) VALUES('Elnur', 'i_owe', 10000, '2026-12-11')").run();
    db.prepare("INSERT INTO debt_payments(debt_id, amount_q, at) VALUES(1, 4000, '2026-12-01T10:00:00.000Z')").run();
    const cat = (db.prepare("SELECT id FROM categories WHERE name='Ərzaq'").get() as { id: number }).id;
    db.prepare("INSERT INTO budgets(category_id, month, limit_q) VALUES(?, '2026-12', 5000)").run(cat);
    db.prepare("INSERT INTO transactions(account_id, kind, amount_q, category_id, at) VALUES(1, 'expense', 6000, ?, '2026-12-05T10:00:00.000Z')").run(cat);
    const t = flat(buildMorningReport(db, at('2026-12-10T04:30:00Z')));
    expect(t).toContain('Elnur: 60 ₼');
    expect(t).toContain('Büdcə aşılıb: Ərzaq');
    expect(t).toContain('Ümumi qalıq: 940 ₼');
  });
});

describe('bot: hesabın bağlanması və komandalar', () => {
  it('düzgün kod chat-ı bağlayır, kod bir dəfəlikdir', async () => {
    const { client, sent } = fakeClient();
    const code = newPairCode(db);
    await handleMessage(db, client, { chat: { id: 111 }, text: `/start ${code}` }, new Date());
    expect(getSetting(db, TG.chatId)).toBe('111');
    expect(getSetting(db, TG.pairCode)).toBeNull();
    expect(sent[0].text).toContain('bağlandı');
  });
  it('yanlış kod bağlamır; 5 yanlış cəhddən sonra kod dəyişir', async () => {
    const { client } = fakeClient();
    const code = newPairCode(db);
    for (let i = 0; i < 5; i++) await handleMessage(db, client, { chat: { id: 9 }, text: '000000' }, new Date());
    expect(getSetting(db, TG.chatId)).toBeNull();
    expect(getSetting(db, TG.pairCode)).not.toBe(code);
    await handleMessage(db, client, { chat: { id: 9 }, text: code }, new Date());
    expect(getSetting(db, TG.chatId)).toBeNull();
  });
  it('sahibdən başqa hesaba heç nə cavab verilmir və məlumat yazılmır', async () => {
    const { client, sent } = fakeClient();
    setSetting(db, TG.chatId, '111');
    db.prepare("INSERT INTO accounts(name) VALUES('Nağd')").run();
    await handleMessage(db, client, { chat: { id: 222 }, text: '50 market' }, new Date());
    expect(sent).toHaveLength(0);
    expect(db.prepare('SELECT COUNT(*) n FROM transactions').get()).toEqual({ n: 0 });
  });
  it('«35 taksi» xərc kimi yazılır, kateqoriya sözdən tapılır, yoxsa Digər', async () => {
    const { client, sent } = fakeClient();
    setSetting(db, TG.chatId, '111');
    db.prepare("INSERT INTO accounts(name) VALUES('Nağd')").run();
    await handleMessage(db, client, { chat: { id: 111 }, text: '35 nəqliyyat taksi' }, at('2026-12-10T10:00:00Z'));
    await handleMessage(db, client, { chat: { id: 111 }, text: '12,5₼ sürpriz' }, at('2026-12-10T10:00:00Z'));
    const rows = db.prepare('SELECT t.amount_q, t.kind, c.name FROM transactions t JOIN categories c ON c.id = t.category_id ORDER BY t.id').all();
    expect(rows).toEqual([{ amount_q: 3500, kind: 'expense', name: 'Nəqliyyat' }, { amount_q: 1250, kind: 'expense', name: 'Digər' }]);
    expect(flat(sent[0].text)).toContain('35 ₼');
  });
  it('hesab yoxdursa xərc yazılmır, başa düşülməyən mətnə kömək göstərilir', async () => {
    const { client, sent } = fakeClient();
    setSetting(db, TG.chatId, '111');
    await handleMessage(db, client, { chat: { id: 111 }, text: '35 taksi' }, new Date());
    await handleMessage(db, client, { chat: { id: 111 }, text: 'salam necəsən' }, new Date());
    expect(sent[0].text).toContain('hesab yaradın');
    expect(sent[1].text).toContain('başa düşmədim');
    expect(db.prepare('SELECT COUNT(*) n FROM transactions').get()).toEqual({ n: 0 });
  });
  it('pollOnce offseti emaldan sonra irəli çəkir', async () => {
    const { client, queue, sent } = fakeClient();
    setSetting(db, TG.chatId, '111');
    queue.push({ update_id: 7, message: { chat: { id: 111 }, text: '/start' } });
    expect(await pollOnce(db, client, 0)).toBe(1);
    expect(getSetting(db, TG.offset)).toBe('8');
    expect(await pollOnce(db, client, 0)).toBe(0);
    expect(sent).toHaveLength(1);
  });
});

describe('dövr (runTick)', () => {
  it('hesabat gündə bir dəfə, yalnız 08:30-dan sonra gedir', async () => {
    const { client, sent } = fakeClient();
    setSetting(db, TG.chatId, '111');
    await runTick(db, client, at('2026-12-10T04:00:00Z')); // 08:00 Bakı
    expect(sent).toHaveLength(0);
    await runTick(db, client, at('2026-12-10T04:31:00Z')); // 08:31 Bakı
    await runTick(db, client, at('2026-12-10T05:31:00Z'));
    expect(sent).toHaveLength(1);
    await runTick(db, client, at('2026-12-11T04:31:00Z'));
    expect(sent).toHaveLength(2);
  });
  it('xatırlatma göndərilməsə qeyd olunmur, sonrakı dövrdə yenidən cəhd edilir', async () => {
    db.prepare("INSERT INTO tasks(title, due_at) VALUES('A', '2026-12-10T10:00:00.000Z')").run();
    setSetting(db, TG.chatId, '111');
    setSetting(db, TG.reportDay, '2026-12-10');
    let fail = true;
    const sent: string[] = [];
    const client: TgClient = {
      async getMe() { return { username: 'x' }; },
      async sendMessage(_c, t) { if (fail) throw new Error('şəbəkə'); sent.push(t); },
      async getUpdates() { return []; },
    };
    await runTick(db, client, at('2026-12-10T10:01:00Z'));
    fail = false;
    await runTick(db, client, at('2026-12-10T10:02:00Z'));
    await runTick(db, client, at('2026-12-10T10:03:00Z'));
    expect(sent).toHaveLength(1);
  });
  it('bağlı chat yoxdursa heç nə göndərilmir', async () => {
    const { client, sent } = fakeClient();
    await runTick(db, client, at('2026-12-10T05:00:00Z'));
    expect(sent).toHaveLength(0);
  });
});

describe('Telegram müştərisi', () => {
  it('xəta mesajında token görünmür', async () => {
    const token = '123456:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
    const c = makeTelegramClient(token, (async () => new Response(JSON.stringify({ ok: false, error_code: 401, description: 'Unauthorized' }), { status: 401 })) as typeof fetch);
    const err = await c.getMe().catch((e: Error) => e);
    expect((err as Error).message).toBe('Unauthorized');
    expect(JSON.stringify(err)).not.toContain(token);
  });
});

describe('Ayarlar API', () => {
  const GOOD = '123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw0';
  async function setup(getMeFails = false) {
    const { client, sent } = fakeClient();
    if (getMeFails) client.getMe = async () => { throw new Error('401'); };
    const config = loadConfig({ SESSION_SECRET: 's'.repeat(32), OWNER_PASSWORD_HASH: await hashPassword('test-parol-123') });
    const d = openDb(':memory:'); migrate(d);
    const app = buildApp({ config, db: d, telegram: () => client });
    const login = await app.inject({ method: 'POST', url: '/api/login', payload: { password: 'test-parol-123' } });
    const cookie = String(login.headers['set-cookie']).split(';')[0];
    const call = (method: 'GET' | 'PUT' | 'POST' | 'DELETE', url: string, payload?: unknown) => app.inject({ method, url, payload: payload as never, headers: { cookie } });
    return { app, d, call, sent };
  }
  it('giriş olmadan açılmır', async () => {
    const { app } = await setup();
    expect((await app.inject({ method: 'GET', url: '/api/settings/telegram' })).statusCode).toBe(401);
  });
  it('yanlış formatlı və Telegramın rədd etdiyi token 400 verir', async () => {
    expect((await (await setup()).call('PUT', '/api/settings/telegram', { token: 'abc' })).statusCode).toBe(400);
    const s = await setup(true);
    const r = await s.call('PUT', '/api/settings/telegram', { token: GOOD });
    expect(r.statusCode).toBe(400);
    expect(r.json()).toEqual({ error: 'BAD_TOKEN' });
    expect(getSetting(s.d, TG.token)).toBeNull();
  });
  it('token saxlanır, status tokeni açıqlamır, kod verilir, test mesajı yalnız bağlandıqdan sonra', async () => {
    const s = await setup();
    const put = await s.call('PUT', '/api/settings/telegram', { token: GOOD });
    expect(put.statusCode).toBe(200);
    const body = put.json();
    expect(body).toMatchObject({ connected: true, bot_username: 'umud_bot', linked: false });
    expect(body.pair_code).toMatch(/^\d{6}$/);
    expect(JSON.stringify(body)).not.toContain(GOOD);
    expect((await s.call('POST', '/api/settings/telegram/test')).statusCode).toBe(409);
    setSetting(s.d, TG.chatId, '55');
    expect((await s.call('POST', '/api/settings/telegram/test')).statusCode).toBe(204);
    expect(s.sent[0].chat).toBe(55);
    expect((await s.call('GET', '/api/settings/telegram')).json()).toMatchObject({ linked: true, pair_code: null });
  });
  it('yeni token köhnə bağlı chat-ı sıfırlayır; silmə hamısını təmizləyir', async () => {
    const s = await setup();
    setSetting(s.d, TG.chatId, '55');
    await s.call('PUT', '/api/settings/telegram', { token: GOOD });
    expect(getSetting(s.d, TG.chatId)).toBeNull();
    expect((await s.call('DELETE', '/api/settings/telegram')).statusCode).toBe(204);
    expect((await s.call('GET', '/api/settings/telegram')).json()).toMatchObject({ connected: false, linked: false, pair_code: null });
  });
});
