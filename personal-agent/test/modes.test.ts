import { describe, it, expect } from 'vitest';
import { loadConfig } from '../src/config.js';
import { buildApp } from '../src/app.js';
import { openDb, migrate } from '../src/db/index.js';
import { hashPassword } from '../src/auth.js';
import { nextDeadline } from '../src/modes/index.js';
import { dueReminders } from '../src/telegram/reminders.js';

const NOW = new Date('2026-12-14T08:00:00Z'); // Bakı 12:00
async function setup() {
  const config = loadConfig({ SESSION_SECRET: 's'.repeat(32), OWNER_PASSWORD_HASH: await hashPassword('test-parol-123') });
  const db = openDb(':memory:'); migrate(db);
  const app = buildApp({ config, db, now: () => NOW });
  const login = await app.inject({ method: 'POST', url: '/api/login', payload: { password: 'test-parol-123' } });
  const cookie = String(login.headers['set-cookie']).split(';')[0];
  const call = (method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string, payload?: unknown) => app.inject({ method, url, payload: payload as never, headers: { cookie } });
  return { db, call };
}

describe('rejimlər', () => {
  it('standart rejim normaldır; dəyişir; yanlış ad qəbul olunmur', async () => {
    const { call } = await setup();
    expect((await call('GET', '/api/mode')).json().mode).toBe('normal');
    expect((await call('PUT', '/api/mode', { mode: 'taxi' })).json().mode).toBe('taxi');
    expect((await call('GET', '/api/mode')).json().mode).toBe('taxi');
    expect((await call('PUT', '/api/mode', { mode: 'pilot' })).statusCode).toBe(400);
  });

  it('rejimə keçib qayıdanda heç bir məlumat silinmir', async () => {
    const { call } = await setup();
    await call('POST', '/api/tasks', { title: 'Adi tapşırıq' });
    await call('PUT', '/api/mode', { mode: 'taxi' });
    await call('POST', '/api/taxi/earnings', { day: '2026-12-14', platform: 'Bolt', amount_q: 8000, trips: 5 });
    await call('PUT', '/api/mode', { mode: 'normal' });
    expect((await call('GET', '/api/tasks')).json()).toHaveLength(1);
    expect((await call('GET', '/api/taxi/earnings')).json()).toHaveLength(1);
    await call('PUT', '/api/mode', { mode: 'taxi' });
    expect((await call('GET', '/api/taxi/earnings')).json()[0].amount_q).toBe(8000);
  });

  it('taksi: bu günün xülasəsi', async () => {
    const { call } = await setup();
    await call('PUT', '/api/mode', { mode: 'taxi' });
    await call('POST', '/api/taxi/earnings', { day: '2026-12-14', amount_q: 12000, trips: 7, km: 90 });
    await call('POST', '/api/taxi/costs', { day: '2026-12-14', kind: 'fuel', amount_q: 3000 });
    await call('POST', '/api/taxi/services', { title: 'Yağ dəyişimi', due_on: '2026-12-18', remind_days: 7 });
    const s = (await call('GET', '/api/mode/summary')).json();
    const t = Object.fromEntries(s.tiles.map((x: { id: string; q?: number; n?: number }) => [x.id, x.q ?? x.n]));
    expect(t).toMatchObject({ income_today: 12000, costs_today: 3000, net_today: 9000, trips_today: 7, net_month: 9000 });
    expect(s.items[0]).toMatchObject({ kind: 'service', title: 'Yağ dəyişimi' });
  });

  it('mühasib: təkrarlanan müddət «bitdi» olanda növbəti aya keçir; haqlar bir dəfə yazılır', async () => {
    expect(nextDeadline('2026-12-31', 'monthly')).toBe('2027-01-31');
    expect(nextDeadline('2027-01-31', 'monthly')).toBe('2027-02-28');
    expect(nextDeadline('2026-12-20', 'quarterly')).toBe('2027-03-20');
    expect(nextDeadline('2026-12-20', 'none')).toBeNull();
    const { call } = await setup();
    await call('PUT', '/api/mode', { mode: 'accountant' });
    const c = (await call('POST', '/api/acc/clients', { name: 'Araz MMC', monthly_fee_q: 15000 })).json();
    await call('POST', '/api/acc/clients', { name: 'Mehdi sahibkar' });
    const d = (await call('POST', '/api/acc/deadlines', { client_id: c.id, title: 'ƏDV bəyannaməsi', due_on: '2026-12-20', repeat: 'monthly' })).json();
    const done = (await call('PATCH', `/api/acc/deadlines/${d.id}`, { status: 'done' })).json();
    expect(done).toMatchObject({ due_on: '2027-01-20', status: 'open', client_name: 'Araz MMC' });
    expect((await call('POST', '/api/acc/fees/generate', { month: '2026-12' })).json().created).toBe(1);
    expect((await call('POST', '/api/acc/fees/generate', { month: '2026-12' })).json().created).toBe(0);
    const fee = (await call('GET', '/api/acc/fees')).json()[0];
    expect((await call('GET', '/api/mode/summary')).json().tiles.find((x: { id: string }) => x.id === 'unpaid_fees').q).toBe(15000);
    await call('POST', `/api/acc/fees/${fee.id}/pay`);
    expect((await call('GET', '/api/mode/summary')).json().tiles.find((x: { id: string }) => x.id === 'unpaid_fees').q).toBe(0);
  });

  it('həkim: bu günkü qəbullar və aylıq gəlir', async () => {
    const { call } = await setup();
    await call('PUT', '/api/mode', { mode: 'doctor' });
    const p = (await call('POST', '/api/doc/patients', { name: 'Leyla H.' })).json();
    await call('POST', '/api/doc/visits', { patient_id: p.id, at: '2026-12-14T09:00:00.000Z', reason: 'Baxış', fee_q: 5000, status: 'done', paid: 1 });
    await call('POST', '/api/doc/visits', { patient_id: p.id, at: '2026-12-14T11:00:00.000Z', reason: 'Nəticə', fee_q: 3000, status: 'scheduled' });
    const s = (await call('GET', '/api/mode/summary')).json();
    const t = Object.fromEntries(s.tiles.map((x: { id: string; q?: number; n?: number }) => [x.id, x.q ?? x.n]));
    expect(t).toMatchObject({ visits_today: 2, income_month: 5000 });
    expect((await call('GET', '/api/doc/patients')).json()[0]).toMatchObject({ visits: 1 });
    expect((await call('GET', '/api/doc/income')).json()[0]).toMatchObject({ month: '2026-12', paid_q: 5000 });
  });

  it('xatırlatmalar yalnız seçilmiş rejimdə gəlir', async () => {
    const { db, call } = await setup();
    await call('POST', '/api/acc/deadlines', { title: 'Vergi', due_on: '2026-12-15' });
    expect(dueReminders(db, NOW).some((r) => r.key.startsWith('accdl:'))).toBe(false);
    await call('PUT', '/api/mode', { mode: 'accountant' });
    const r = dueReminders(db, NOW).filter((x) => x.key.startsWith('accdl:'));
    expect(r).toHaveLength(1);
    expect(r[0].text).toContain('Sabah');
  });
});
