import { describe, it, expect } from 'vitest';
import { loadConfig } from '../src/config.js';
import { buildApp } from '../src/app.js';
import { openDb, migrate } from '../src/db/index.js';
import { hashPassword } from '../src/auth.js';
import { dueReminders, markSent } from '../src/telegram/reminders.js';
import { bakuToIso } from '../src/work/recurrence.js';

const D = '2026-12-07';
let clock = new Date(bakuToIso(D, '08:00'));
async function setup() {
  const config = loadConfig({ SESSION_SECRET: 's'.repeat(32), OWNER_PASSWORD_HASH: await hashPassword('test-parol-123') });
  const db = openDb(':memory:'); migrate(db);
  const app = buildApp({ config, db, now: () => clock });
  const login = await app.inject({ method: 'POST', url: '/api/login', payload: { password: 'test-parol-123' } });
  const cookie = String(login.headers['set-cookie']).split(';')[0];
  const call = (method: 'GET' | 'POST' | 'PATCH', url: string, payload?: unknown) => app.inject({ method, url, payload: payload as never, headers: { cookie } });
  // Baza vaxt damğasını həqiqi saatdan alır; testdə dərmanlar köhnə tarixdən sayılsın.
  const post = async (body: unknown, since = '2026-01-01') => { const m = (await call('POST', '/api/medications', body)).json(); db.prepare('UPDATE medications SET created_at = ?').run(`${since}T00:00:00Z`); return m; };
  return { db, call, post };
}
const meds = (db: any, at: string) => dueReminders(db, new Date(bakuToIso(D, at))).filter((r) => r.key.startsWith('med'));

describe('dərman xatırlatması', () => {
  it('əvvəlcədən xəbərdarlıq, vaxtında xatırlatma və qəbul edilməyibsə təkrar', async () => {
    const { call, db, post } = await setup();
    const m = await post({ name: 'Vitamin D', dose: '1 həb', times: '09:00', remind_before_min: 10 });
    expect(meds(db, '08:49')).toHaveLength(0);
    const pre = meds(db, '08:51');
    expect(pre.map((r) => r.key)).toEqual([`medpre:${m.id}:${D}:09:00`]);
    expect(pre[0].med).toEqual({ id: m.id, time: '09:00', day: D });
    expect(meds(db, '09:01').map((r) => r.key)).toContain(`med:${m.id}:${D}:09:00`);
    expect(meds(db, '09:16').map((r) => r.key)).toContain(`medre:${m.id}:${D}:09:00:1`);
    const late = meds(db, '09:50').map((r) => r.key);
    expect(late).toContain(`medre:${m.id}:${D}:09:00:2`);
    expect(late).not.toContain(`medre:${m.id}:${D}:09:00:1`);
  });
  it('qəbul işarələnəndə xatırlatmalar dayanır; geri qaytarmaq olur', async () => {
    const { call, db, post } = await setup();
    const m = await post({ name: 'Vitamin D', times: '09:00' });
    expect((await call('POST', `/api/medications/${m.id}/intake`, { time: '10:00' })).statusCode).toBe(400);
    expect((await call('POST', `/api/medications/${m.id}/intake`, { time: '09:00' })).statusCode).toBe(200);
    expect(meds(db, '09:20')).toHaveLength(0);
    const t = (await call('GET', '/api/medications/today')).json();
    expect([t.taken_n, t.total_n]).toEqual([1, 1]);
    expect((await call('POST', `/api/medications/${m.id}/intake`, { time: '09:00', taken: false })).statusCode).toBe(200);
    expect(meds(db, '09:20').length).toBeGreaterThan(0);
  });
  it('söndürülmüş xatırlatma göndərilmir, amma cədvəldə qalır; Bu gün siyahısında qəbul edilən yox olur', async () => {
    const { call, db, post } = await setup();
    const m = await post({ name: 'Aspirin', times: '09:00', remind: 0 });
    expect(meds(db, '09:05')).toHaveLength(0);
    expect((await call('GET', '/api/medications/today')).json().slots).toHaveLength(1);
    expect(JSON.stringify((await call('GET', '/api/today')).json().items)).toContain('Aspirin');
    await call('POST', `/api/medications/${m.id}/intake`, { time: '09:00' });
    expect(JSON.stringify((await call('GET', '/api/today')).json().items)).not.toContain('Aspirin');
  });
  it('həftəlik faiz yalnız vaxtı keçmiş qəbulları sayır; kanallar göstərilir', async () => {
    const { call, post } = await setup();
    clock = new Date(bakuToIso(D, '21:00'));
    const m = await post({ name: 'X', times: '08:00, 20:00' }, D);
    await call('POST', `/api/medications/${m.id}/intake`, { time: '08:00' });
    const t = (await call('GET', '/api/medications/today')).json();
    expect(t.week_pct).toBe(50);
    expect(t.channels).toEqual({ push: false, telegram: false });
    clock = new Date(bakuToIso(D, '08:00'));
    void markSent;
  });
});
