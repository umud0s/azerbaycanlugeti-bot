import { describe, it, expect } from 'vitest';
import { loadConfig } from '../src/config.js';
import { buildApp } from '../src/app.js';
import { openDb, migrate } from '../src/db/index.js';
import { hashPassword } from '../src/auth.js';

async function setup() {
  const config = loadConfig({ SESSION_SECRET: 's'.repeat(32), OWNER_PASSWORD_HASH: await hashPassword('test-parol-123') });
  const db = openDb(':memory:'); migrate(db);
  const app = buildApp({ config, db, now: () => new Date('2026-12-07T08:00:00Z') });
  const login = await app.inject({ method: 'POST', url: '/api/login', payload: { password: 'test-parol-123' } });
  const cookie = String(login.headers['set-cookie']).split(';')[0];
  const call = (method: 'GET' | 'POST' | 'PATCH', url: string, payload?: unknown) => app.inject({ method, url, payload: payload as never, headers: { cookie } });
  return { db, call };
}

describe('/api/today', () => {
  it('boş bazada sakit qeyd qaytarır', async () => {
    const { call } = await setup();
    const r = (await call('GET', '/api/today')).json();
    expect(r.items).toEqual([]);
    expect(r.money).toBeNull();
    expect(r.note.text).toContain('heç nə');
  });
  it('bu günün işlərini, gecikmişi, dərmanı və üst-üstə düşən görüşü göstərir', async () => {
    const { db, call } = await setup();
    // 2026-12-07 Bakı: UTC+4
    db.prepare("INSERT INTO meetings (topic, at, duration_min) VALUES ('A görüşü','2026-12-07T06:00:00Z',60),('B görüşü','2026-12-07T06:30:00Z',60)").run();
    db.prepare("INSERT INTO tasks (title, due_at) VALUES ('Bu gün iş','2026-12-07T12:00:00Z'),('Köhnə iş','2026-12-04T12:00:00Z'),('Sabah iş','2026-12-08T12:00:00Z')").run();
    db.prepare("INSERT INTO medications (name, dose, times, created_at) VALUES ('Vitamin D','1 həb','08:30, 20:00','2026-01-01T00:00:00Z')").run();
    const r = (await call('GET', '/api/today')).json();
    const titles = r.items.map((i: { title: string }) => i.title);
    expect(titles).not.toContain('Sabah iş');
    expect(r.items[0]).toMatchObject({ title: 'Köhnə iş', flag: 'late' });
    expect(r.items.filter((i: { kind: string }) => i.kind === 'med')).toHaveLength(2);
    expect(r.items.filter((i: { flag: string }) => i.flag === 'conflict')).toHaveLength(2);
    expect(r.note.go).toBe('gorushler');
  });
  it('canlı kartlar: gün irəliləyişi, dərman, yaxın səyahət', async () => {
    const { db, call } = await setup();
    db.prepare("INSERT INTO tasks (title, due_at) VALUES ('A','2026-12-07T12:00:00Z'),('B','2026-12-07T13:00:00Z')").run();
    db.prepare("INSERT INTO tasks (title, due_at, status, updated_at) VALUES ('C','2026-12-07T10:00:00Z','done','2026-12-07T07:00:00Z')").run();
    db.prepare("INSERT INTO medications (name, times, created_at) VALUES ('Vitamin D','08:30, 20:00','2026-01-01T00:00:00Z')").run();
    db.prepare("INSERT INTO trips (place, start_date, end_date, status) VALUES ('İstanbul','2026-12-16','2026-12-20','planned')").run();
    db.prepare("INSERT INTO trip_items (trip_id, kind, title, done) VALUES (1,'pack','Pasport',1),(1,'pack','Adapter',0)").run();
    const k = (await call('GET', '/api/today')).json().tiles;
    expect(k.day).toEqual({ done: 1, total: 5 }); // 1 bitmiş + 2 tapşırıq + 2 dərman vaxtı
    expect(k.med).toMatchObject({ taken: 0, total: 2 });
    expect(k.trip).toMatchObject({ place: 'İstanbul', days: 9, pack_done: 1, pack_total: 2, ongoing: false });
    expect(k.spark).toBeNull();
  });
  it('yaxın ödəniş «due» işarəsi alır', async () => {
    const { db, call } = await setup();
    db.prepare("INSERT INTO bills (service, amount_q, due_date) VALUES ('İşıq', 4500, '2026-12-08')").run();
    const r = (await call('GET', '/api/today')).json();
    expect(r.items[0]).toMatchObject({ kind: 'payment', title: 'İşıq', flag: 'due' });
  });
});

describe('/api/finance/panel', () => {
  it('hesab yoxdursa da işləyir', async () => {
    const { call } = await setup();
    const r = (await call('GET', '/api/finance/panel')).json();
    expect(r.balance_q).toBe(0);
    expect(r.debt).toBeNull();
    expect(r.budget).toBeNull();
  });
  it('qalıq, ay müqayisəsi və növbəti ödənişi hesablayır', async () => {
    const { db, call } = await setup();
    db.prepare("INSERT INTO accounts (name, opening_balance_q) VALUES ('Kart', 100000)").run();
    const acc = (db.prepare('SELECT id FROM accounts').get() as { id: number }).id;
    db.prepare("INSERT INTO transactions (account_id, kind, amount_q, at, status) VALUES (?, 'expense', 20000, '2026-12-03T10:00:00Z', 'done'), (?, 'expense', 10000, '2026-11-10T10:00:00Z', 'done')").run(acc, acc);
    db.prepare("INSERT INTO bills (service, amount_q, due_date) VALUES ('Qaz', 3000, '2026-12-12')").run();
    const r = (await call('GET', '/api/finance/panel')).json();
    expect(r.balance_q).toBe(70000);
    expect(r.month).toMatchObject({ expense_q: 20000, prev_expense_q: 10000, change_pct: 100 });
    expect(r.forecast.points.length).toBeGreaterThan(10);
    expect(r.next).toMatchObject({ label: expect.stringContaining('Qaz') });
  });
});

describe('/api/today dövr və xülasə', () => {
  it('Bakı saatı ilə dövrü və günün xülasəsini verir', async () => {
    const { db, call } = await setup(); // 2026-12-07T08:00Z = 12:00 Bakı → gündüz
    const r = (await call('GET', '/api/today')).json();
    expect(r.period).toBe('day');
    expect(r.summary).toEqual({ tasks_done: 0, meetings_held: 0, spent_q: 0, spent_n: 0 });
    db.prepare("INSERT INTO tasks (title, status, updated_at) VALUES ('Bitən','done','2026-12-07T05:00:00Z'),('Dünən','done','2026-12-05T05:00:00Z')").run();
    db.prepare("INSERT INTO accounts (name, opening_balance_q) VALUES ('K', 0)").run();
    db.prepare("INSERT INTO transactions (account_id, kind, amount_q, at, status) VALUES (1,'expense',1250,'2026-12-07T06:00:00Z','done')").run();
    const s = (await call('GET', '/api/today')).json().summary;
    expect(s).toMatchObject({ tasks_done: 1, spent_q: 1250, spent_n: 1 });
  });
  it('soyuyan təklif və əlaqə: hazır mətn və bir toxunuşluq düymələr', async () => {
    const { db, call } = await setup();
    db.prepare("INSERT INTO contacts(name, last_contact, remind_days) VALUES ('Leyla Həsənova','2026-11-01',30)").run();
    db.prepare("INSERT INTO contacts(name) VALUES ('Rəşid Məmmədov')").run();
    db.prepare("INSERT INTO proposals(title, contact_id, amount_q, sent_at) VALUES ('Sayt', 2, 100000, '2026-12-01')").run();
    db.prepare("INSERT INTO tasks (title, due_at) VALUES ('Köhnə iş','2026-12-04T12:00:00Z')").run();
    const r = (await call('GET', '/api/today')).json();
    const prop = r.items.find((i: { kind: string }) => i.kind === 'proposal');
    expect(prop.sub).toContain('6 gündür cavab yoxdur');
    expect(prop.draft).toContain('Salam, Rəşid!');
    expect(prop.acts.map((a: { k: string }) => a.k)).toEqual(['draft', 'wrote']);
    const contact = r.items.find((i: { kind: string }) => i.kind === 'contact');
    expect(contact.draft).toContain('Salam, Leyla!');
    expect(r.items.find((i: { kind: string }) => i.kind === 'task').acts.map((a: { k: string }) => a.k)).toEqual(['tomorrow']);
    // «Yazdım» təklifi siyahıdan çıxarır
    await call('PATCH', '/api/proposals/1', { followed_at: '2026-12-07' });
    expect((await call('GET', '/api/today')).json().items.some((i: { kind: string }) => i.kind === 'proposal')).toBe(false);
  });
});
