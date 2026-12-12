import { describe, it, expect } from 'vitest';
import { loadConfig } from '../src/config.js';
import { buildApp } from '../src/app.js';
import { openDb, migrate } from '../src/db/index.js';
import { hashPassword } from '../src/auth.js';
import { weighted, winRate } from '../src/finance/pipeline.js';

async function setup() {
  const config = loadConfig({ SESSION_SECRET: 's'.repeat(32), OWNER_PASSWORD_HASH: await hashPassword('test-parol-123') });
  const db = openDb(':memory:'); migrate(db);
  const app = buildApp({ config, db, now: () => new Date('2026-12-08T08:00:00Z') });
  const login = await app.inject({ method: 'POST', url: '/api/login', payload: { password: 'test-parol-123' } });
  const cookie = String(login.headers['set-cookie']).split(';')[0];
  const call = (method: 'GET' | 'POST' | 'PATCH', url: string, payload?: unknown) => app.inject({ method, url, payload: payload as never, headers: { cookie } });
  return { db, call };
}

describe('boru kəməri hesabı', () => {
  it('mərhələ ehtimalı və qazanma faizi', () => {
    expect(weighted('sent', 100000)).toBe(50000);
    expect(weighted('talk', 100000)).toBe(75000);
    expect(weighted('won', 100000)).toBe(0);
    expect(winRate(0, 0)).toBeNull();
    expect(winRate(1, 3)).toBe(25);
  });
});

describe('/api/proposals', () => {
  it('yaradılır, göndərilmə tarixi bu gün olur, bağlananda tarix yazılır, açılanda silinir', async () => {
    const { call } = await setup();
    const p = (await call('POST', '/api/proposals', { title: 'Sayt', amount_q: 120000, decision_date: '2026-12-10' })).json();
    expect(p.sent_at).toBe('2026-12-08');
    expect(p.weighted_q).toBe(60000);
    expect(p.days_to_decision).toBe(2);
    const lost = (await call('PATCH', `/api/proposals/${p.id}`, { status: 'lost', lost_reason: 'budget' })).json();
    expect(lost.closed_at).toBe('2026-12-08');
    expect(lost.weighted_q).toBe(0);
    const back = (await call('PATCH', `/api/proposals/${p.id}`, { status: 'sent' })).json();
    expect(back.closed_at).toBeNull();
    expect(back.lost_reason).toBeNull();
  });
  it('müştəriyə əvvəl deyilən qiyməti göstərir (qazanılmış təklif, yoxdursa ödəniş)', async () => {
    const { call, db } = await setup();
    const c = (await call('POST', '/api/contacts', { name: 'Aygün' })).json();
    db.prepare("INSERT INTO accounts (name) VALUES ('N')").run();
    db.prepare("INSERT INTO transactions (account_id, kind, amount_q, at, contact_id) VALUES (1,'income',90000,'2026-11-01T10:00:00Z',?)").run(c.id);
    const a = (await call('POST', '/api/proposals', { title: 'Yeni', amount_q: 150000, contact_id: c.id })).json();
    expect(a.last_price_q).toBe(90000);
    const w = (await call('POST', '/api/proposals', { title: 'Köhnə', amount_q: 110000, contact_id: c.id, status: 'won' })).json();
    expect(w.status).toBe('won');
    expect((await call('GET', '/api/proposals')).json().find((x: { id: number }) => x.id === a.id).last_price_q).toBe(110000);
  });
  it('cavab günü gələn təklif «Bu gün»də görünür; hesabatda ehtimal ayrıca verilir', async () => {
    const { call, db } = await setup();
    await call('POST', '/api/proposals', { title: 'Gecikən', amount_q: 100000, decision_date: '2026-12-06', status: 'talk' });
    await call('POST', '/api/proposals', { title: 'Gələcək', amount_q: 200000, decision_date: '2026-12-20' });
    const items = (await call('GET', '/api/today')).json().items;
    const it = items.find((i: { kind: string }) => i.kind === 'proposal');
    expect(it.title).toBe('Gecikən');
    expect(it.flag).toBe('late');
    expect(items.filter((i: { kind: string }) => i.kind === 'proposal')).toHaveLength(1);
    db.prepare("INSERT INTO accounts (name) VALUES ('N')").run();
    db.prepare("INSERT INTO transactions (account_id, kind, amount_q, at, status) VALUES (1,'income',50000,'2026-12-15T10:00:00Z','expected')").run();
    const s = (await call('GET', '/api/reports/summary?period=month')).json();
    expect(s.pipeline).toEqual({ confirmed_q: 50000, weighted_q: 75000 + 100000, open_n: 2 });
  });
});

import { dueReminders as _due } from '../src/telegram/reminders.js';
import { quietDays, followUpDraft } from '../src/work/sales.js';
describe('satış xatırlatmaları', () => {
  it('quietDays: yazılan gün sayğacı sıfırlayır', () => {
    expect(quietDays({ sent_at: '2026-12-01', followed_at: null, created_at: '2026-12-01T00:00:00Z' }, '2026-12-05')).toBe(4);
    expect(quietDays({ sent_at: '2026-12-01', followed_at: '2026-12-04', created_at: '2026-12-01T00:00:00Z' }, '2026-12-05')).toBe(1);
  });
  it('mətn müştərinin adı və təklif ilə hazırlanır', () => {
    expect(followUpDraft('Elnur Əliyev', 'Sayt', 3)).toContain('Salam, Elnur!');
    expect(followUpDraft(null, 'Sayt', 8)).toContain('«Sayt»');
  });
  it('3 gün cavabsız təklif üçün bir dəfə xatırlatma, «yazdım»dan sonra susur', async () => {
    const { db, call } = await setup();
    db.prepare("INSERT INTO contacts(name) VALUES ('Rəşid Məmmədov')").run();
    db.prepare("INSERT INTO proposals(title, contact_id, amount_q, sent_at) VALUES ('Sayt', 1, 100000, '2026-12-04')").run();
    const noon = new Date('2026-12-08T08:00:00Z');
    const r = _due(db, noon).filter((x) => x.key.startsWith('propq:'));
    expect(r).toHaveLength(1);
    expect(r[0].text).toContain('Salam, Rəşid!');
    const list = (await call('GET', '/api/proposals')).json() as { items?: { quiet_days: number }[] } | { quiet_days: number }[];
    const first = Array.isArray(list) ? list[0] : list.items![0];
    expect(first.quiet_days).toBe(4);
    await call('PATCH', '/api/proposals/1', { followed_at: '2026-12-08' });
    expect(_due(db, noon).filter((x) => x.key.startsWith('propq:'))).toHaveLength(0);
  });
  it('səyahət: 3 gün qalmış hazır olmayan əşyalar, ərəfə və plan bəndi', () => {
    const db = openDb(':memory:'); migrate(db);
    db.prepare("INSERT INTO trips(place, start_date, status) VALUES ('Tbilisi', '2026-12-11', 'planned')").run();
    db.prepare("INSERT INTO trip_items(trip_id, kind, title, done) VALUES (1,'pack','Pasport',0),(1,'pack','Adapter',1)").run();
    const r = _due(db, new Date('2026-12-08T08:00:00Z')).filter((x) => x.key.startsWith('trip'));
    expect(r.map((x) => x.key)).toEqual(['trip3:1:2026-12-11']);
    expect(r[0].text).toContain('Pasport');
    expect(r[0].text).not.toContain('Adapter');
    db.prepare("INSERT INTO trip_items(trip_id, kind, title, day, time) VALUES (1,'plan','Uçuş','2026-12-11','14:00')").run();
    const eve = _due(db, new Date('2026-12-10T15:00:00Z')).filter((x) => x.key.startsWith('trip1:'));
    expect(eve).toHaveLength(1);
    const dep = _due(db, new Date('2026-12-11T09:30:00Z')).filter((x) => x.key.startsWith('tripitem:'));
    expect(dep).toHaveLength(1);
    expect(dep[0].text).toContain('Uçuş');
  });
});
