import { describe, it, expect } from 'vitest';
import { loadConfig } from '../src/config.js';
import { buildApp } from '../src/app.js';
import { openDb, migrate } from '../src/db/index.js';
import { hashPassword } from '../src/auth.js';

async function setup() {
  const config = loadConfig({ SESSION_SECRET: 's'.repeat(32), OWNER_PASSWORD_HASH: await hashPassword('test-parol-123') });
  const db = openDb(':memory:'); migrate(db);
  const app = buildApp({ config, db, now: () => new Date('2026-12-08T08:00:00Z') });
  const login = await app.inject({ method: 'POST', url: '/api/login', payload: { password: 'test-parol-123' } });
  const cookie = String(login.headers['set-cookie']).split(';')[0];
  const call = (method: 'GET' | 'POST', url: string, payload?: unknown) => app.inject({ method, url, payload: payload as never, headers: { cookie } });
  return { db, call };
}

describe('«Bu ay ödənildi»', () => {
  it('aylıq davamlı öhdəlik hesabsız işarələnir: tarix bir ay irəli keçir, pul hərəkəti yazılmır', async () => {
    const { call, db } = await setup();
    const d = (await call('POST', '/api/debts', { person: 'Kirayə mənzil', direction: 'i_owe', pay_type: 'monthly', installment_q: 65000, due_date: '2026-12-08', plan_note: 'Kirayə' })).json();
    expect(d.id).toBeTruthy();
    const r = await call('POST', `/api/debts/${d.id}/mark-paid`, {});
    expect(r.statusCode).toBe(201);
    expect(r.json().debt.due_date).toBe('2027-01-08');
    expect(db.prepare('SELECT COUNT(*) AS n FROM transactions').get()).toEqual({ n: 0 });
    const after = (await call('GET', '/api/debts')).json()[0];
    expect(after.last_paid_at).toBe('2026-12-08');
    expect(after.paid_q).toBe(65000);
  });
  it('hesab seçilsə xərc də yazılır; ödənilmiş borca təkrar basanda 409', async () => {
    const { call, db } = await setup();
    db.prepare("INSERT INTO accounts (name, opening_balance_q) VALUES ('Nağd', 100000)").run();
    const once = (await call('POST', '/api/debts', { person: 'Elçin', direction: 'i_owe', principal_q: 30000, due_date: '2026-12-08' })).json();
    const r = await call('POST', `/api/debts/${once.id}/mark-paid`, { account_id: 1 });
    expect(r.statusCode).toBe(201);
    expect(db.prepare("SELECT amount_q FROM transactions WHERE kind = 'expense'").get()).toEqual({ amount_q: 30000 });
    expect((await call('POST', `/api/debts/${once.id}/mark-paid`, {})).statusCode).toBe(409);
  });
});
