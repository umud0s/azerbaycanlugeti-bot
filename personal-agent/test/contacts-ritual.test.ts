import { describe, it, expect } from 'vitest';
import { loadConfig } from '../src/config.js';
import { buildApp } from '../src/app.js';
import { openDb, migrate } from '../src/db/index.js';
import { hashPassword } from '../src/auth.js';
import { dueReminders } from '../src/telegram/reminders.js';
import { weeklyReview, weeklyText } from '../src/finance/weekly.js';

const NOW = new Date('2026-12-07T08:00:00Z'); // 12:00 Bakı, bazar ertəsi
async function setup(now = NOW) {
  const config = loadConfig({ SESSION_SECRET: 's'.repeat(32), OWNER_PASSWORD_HASH: await hashPassword('test-parol-123') });
  const db = openDb(':memory:'); migrate(db);
  const app = buildApp({ config, db, now: () => now });
  const login = await app.inject({ method: 'POST', url: '/api/login', payload: { password: 'test-parol-123' } });
  const cookie = String(login.headers['set-cookie']).split(';')[0];
  const call = (method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string, payload?: unknown) => app.inject({ method, url, payload: payload as never, headers: { cookie } });
  return { db, call };
}

describe('əlaqə siyahısı', () => {
  it('yaradılır, görüş keçirilib işarələnəndə son əlaqə yenilənir, silinəndə bağlantılar qopur', async () => {
    const { call, db } = await setup();
    const c = (await call('POST', '/api/contacts', { name: 'Ələsgər', phone: '+994501112233', last_contact: '2026-10-01' })).json();
    expect(c).toMatchObject({ name: 'Ələsgər', remind_days: 30, days_since: 67, overdue: true });
    const m = (await call('POST', '/api/meetings', { topic: 'Təklif', at: '2026-12-05T10:00:00Z', status: 'held', contact_id: c.id })).json();
    expect(m.contact_id).toBe(c.id);
    const after = (await call('GET', '/api/contacts')).json()[0];
    expect(after).toMatchObject({ last_contact: '2026-12-05', overdue: false, meetings_n: 1 });
    await call('POST', '/api/tasks', { title: 'Qiymət göndər', contact_id: c.id });
    await call('POST', '/api/accounts', { name: 'Kart' });
    await call('POST', '/api/transactions', { account_id: 1, kind: 'income', amount_q: 150000, contact_id: c.id, note: 'Avans' });
    const h = (await call('GET', `/api/contacts/${c.id}/history`)).json();
    expect(h.meetings).toHaveLength(1); expect(h.tasks).toHaveLength(1); expect(h.payments[0].amount_q).toBe(150000);
    expect((await call('GET', '/api/contacts')).json()[0]).toMatchObject({ open_tasks_n: 1, paid_q: 150000 });
    expect((await call('DELETE', `/api/contacts/${c.id}`)).statusCode).toBe(204);
    expect((db.prepare('SELECT contact_id FROM tasks').get() as { contact_id: number | null }).contact_id).toBeNull();
  });
  it('tapşırıq layihəyə bağlanır; layihənin tarixçəsi açıq tapşırıqları göstərir', async () => {
    const { call } = await setup();
    const p = (await call('POST', '/api/projects', { name: 'Sayt' })).json();
    await call('POST', '/api/tasks', { title: 'Dizayn', project_id: p.id });
    expect((await call('GET', `/api/projects/${p.id}/history`)).json().tasks).toHaveLength(1);
    expect((await call('POST', '/api/tasks', { title: 'Səhv', project_id: 999 })).statusCode).toBe(400);
  });
  it('30 gündür əlaqə olmayan müştəri üçün bir dəfə xatırlatma çıxır və «Bu gün»də görünür', async () => {
    const { call, db } = await setup();
    await call('POST', '/api/contacts', { name: 'Nigar', last_contact: '2026-10-20' });
    await call('POST', '/api/contacts', { name: 'Yeni', last_contact: '2026-12-01' });
    const r = dueReminders(db, NOW).filter((x) => x.key.startsWith('contact:'));
    expect(r).toHaveLength(1);
    expect(r[0].text).toContain('Nigar ilə 48 gündür');
    const t = (await call('GET', '/api/today')).json();
    expect(t.items.find((i: { kind: string }) => i.kind === 'contact')).toMatchObject({ title: 'Nigar', flag: 'due' });
  });
});

describe('gündəlik plan və axşam xülasəsi', () => {
  it('ən vacib iş və əhval saxlanılır, sabah və qalan işlər hesablanır', async () => {
    const { call, db } = await setup();
    expect((await call('PUT', '/api/ritual', { focus: 'Təklifi göndər' })).json()).toMatchObject({ focus: 'Təklifi göndər', focus_done: false });
    expect((await call('PUT', '/api/ritual', { mood: 'good' })).json()).toMatchObject({ focus: 'Təklifi göndər', mood: 'good' });
    expect((await call('PUT', '/api/ritual', { focus_done: true })).json().focus_done).toBe(true);
    expect((await call('PUT', '/api/ritual', { mood: 'bad' })).statusCode).toBe(400);
    db.prepare("INSERT INTO tasks (title, due_at) VALUES ('Sabah işi','2026-12-08T06:00:00Z'),('Bu günkü açıq','2026-12-07T12:00:00Z')").run();
    const t = (await call('GET', '/api/today')).json();
    expect(t.ritual).toMatchObject({ focus: 'Təklifi göndər', focus_done: true, mood: 'good' });
    expect(t.tomorrow).toMatchObject({ total: 1, carry: 1 });
    expect(t.tomorrow.items[0].title).toBe('Sabah işi');
    expect(t.plan).toHaveProperty('daily_spend_q');
  });
});

describe('həftəlik xülasə', () => {
  it('tapşırıq, xərc, keçən həftə ilə müqayisə və çəki dəyişməsi', async () => {
    const { db } = await setup();
    db.prepare("INSERT INTO tasks (title, status, updated_at) VALUES ('a','done','2026-12-06T05:00:00Z'),('b','done','2026-12-03T05:00:00Z'),('c','done','2026-11-29T05:00:00Z')").run();
    db.prepare("INSERT INTO accounts (name) VALUES ('K')").run();
    db.prepare("INSERT INTO transactions (account_id, kind, amount_q, at, status) VALUES (1,'expense',20000,'2026-12-04T10:00:00Z','done'),(1,'expense',10000,'2026-11-30T10:00:00Z','done')").run();
    db.prepare("INSERT INTO health_metrics (kind, value, at) VALUES ('weight',79,'2026-11-30T05:00:00Z'),('weight',78.2,'2026-12-06T05:00:00Z')").run();
    const w = weeklyReview(db, NOW);
    expect(w).toMatchObject({ tasks_done: 2, prev_tasks_done: 1, expense_q: 20000, prev_expense_q: 10000, weight: { last: 78.2, change: -0.8 } });
    const text = weeklyText(w);
    expect(text).toContain('Tamamlanan tapşırıq: 2');
    expect(text).toContain('100% çox');
    expect(text).toContain('78,2 kq');
  });
  it('boş həftədə sakit mətn', async () => {
    const { db } = await setup();
    expect(weeklyText(weeklyReview(db, NOW))).toContain('heç nə yoxdur');
  });
});

describe('ixrac', () => {
  it('məlumatı fayl kimi verir, sirləri daxil etmir', async () => {
    const { call, db } = await setup();
    await call('POST', '/api/tasks', { title: 'Mənim işim' });
    db.prepare("INSERT INTO settings (key, value) VALUES ('ai_key','sk-ant-gizli')").run();
    const r = await call('GET', '/api/export');
    expect(r.headers['content-disposition']).toContain('bayqus-2026-12-07.json');
    expect(r.body).toContain('Mənim işim');
    expect(r.body).not.toContain('sk-ant-gizli');
    expect(Object.keys(JSON.parse(r.body).tables)).not.toContain('settings');
  });
});

describe('bazar axşamı bildirişi', () => {
  it('bazar günü 19:00-dan sonra bir dəfə göndərilir, başqa gün göndərilmir', async () => {
    const { runTick } = await import('../src/telegram/scheduler.js');
    const { setSetting, TG } = await import('../src/telegram/store.js');
    const { db } = await setup();
    setSetting(db, TG.chatId, '5');
    const sent: string[] = [];
    const client = { async getMe() { return { username: 'b' }; }, async sendMessage(_c: number, t: string) { sent.push(t); }, async getUpdates() { return []; } };
    await runTick(db, client, new Date('2026-12-06T16:30:00Z')); // bazar 20:30 Bakı
    await runTick(db, client, new Date('2026-12-06T17:30:00Z'));
    expect(sent.filter((t) => t.startsWith('Həftənin xülasəsi'))).toHaveLength(1);
    const before = sent.length;
    await runTick(db, client, new Date('2026-12-09T16:30:00Z')); // çərşənbə
    expect(sent.filter((t) => t.startsWith('Həftənin xülasəsi'))).toHaveLength(1);
    expect(sent.length).toBeGreaterThanOrEqual(before);
  });
});
