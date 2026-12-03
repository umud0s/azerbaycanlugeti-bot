import { describe, it, expect } from 'vitest';
import { makeApp } from './helpers.js';
import { bakuDay } from '../src/money/dates.js';

type Call = Awaited<ReturnType<typeof makeApp>>['call'];
const acct = async (call: Call, name: string, opening = 0) =>
  (await call('POST', '/api/accounts', { name, kind: 'card', opening_balance_q: opening })).json().id as number;
const cat = async (call: Call, name: string) => {
  const rows = (await call('GET', '/api/categories')).json() as { id: number; name: string; kind: string }[];
  return rows.find((c) => c.name === name)!.id;
};

describe('accounts and balances', () => {
  it('balances come from transactions and transfers move money between accounts', async () => {
    const { call } = await makeApp();
    const a = await acct(call, 'Əsas', 100000);
    const b = await acct(call, 'İkinci', 0);
    await call('POST', '/api/transactions', { account_id: a, kind: 'income', amount_q: 20000, at: '2026-12-01T08:00:00Z' });
    await call('POST', '/api/transactions', { account_id: a, kind: 'expense', amount_q: 5000, at: '2026-12-02T08:00:00Z' });
    expect((await call('POST', '/api/transfers', { from: a, to: b, amount_q: 10000, at: '2026-12-02T09:00:00Z' })).statusCode).toBe(201);
    const list = (await call('GET', '/api/accounts')).json() as { id: number; balance_q: number }[];
    expect(list.find((x) => x.id === a)!.balance_q).toBe(105000);
    expect(list.find((x) => x.id === b)!.balance_q).toBe(10000);
  });
  it('transfers do not count as income or expense in the summary', async () => {
    const { call } = await makeApp();
    const a = await acct(call, 'A', 100000);
    const b = await acct(call, 'B', 0);
    await call('POST', '/api/transactions', { account_id: a, kind: 'income', amount_q: 20000, at: '2026-12-01T08:00:00Z' });
    await call('POST', '/api/transactions', { account_id: a, kind: 'expense', amount_q: 5000, at: '2026-12-02T08:00:00Z' });
    await call('POST', '/api/transfers', { from: a, to: b, amount_q: 10000, at: '2026-12-02T09:00:00Z' });
    const s = (await call('GET', '/api/reports/summary?period=month&date=2026-12-10')).json();
    expect(s).toMatchObject({ income_q: 20000, expense_q: 5000, net_q: 15000 });
  });
  it('a transfer to a missing account leaves no rows behind', async () => {
    const { call, db } = await makeApp();
    const a = await acct(call, 'A', 1000);
    const r = await call('POST', '/api/transfers', { from: a, to: 999, amount_q: 500 });
    expect([400, 404]).toContain(r.statusCode);
    expect((db.prepare('SELECT COUNT(*) AS n FROM transactions').get() as { n: number }).n).toBe(0);
  });
  it('rejects a transfer to the same account', async () => {
    const { call } = await makeApp();
    const a = await acct(call, 'A', 1000);
    expect((await call('POST', '/api/transfers', { from: a, to: a, amount_q: 500 })).statusCode).toBe(400);
  });
  it('refuses to delete an account that has transactions, deletes an empty one', async () => {
    const { call } = await makeApp();
    const a = await acct(call, 'A');
    const e = await acct(call, 'Boş');
    await call('POST', '/api/transactions', { account_id: a, kind: 'expense', amount_q: 100, at: '2026-12-01T08:00:00Z' });
    const r = await call('DELETE', `/api/accounts/${a}`);
    expect(r.statusCode).toBe(409);
    expect(r.json().error).toBe('ACCOUNT_HAS_TRANSACTIONS');
    expect((await call('DELETE', `/api/accounts/${e}`)).statusCode).toBe(204);
  });
});

describe('transactions', () => {
  it('rejects zero, negative and fractional amounts and transfer kinds on the plain endpoint', async () => {
    const { call } = await makeApp();
    const a = await acct(call, 'A');
    for (const amount_q of [0, -5, 1.5]) {
      expect((await call('POST', '/api/transactions', { account_id: a, kind: 'expense', amount_q })).statusCode).toBe(400);
    }
    expect((await call('POST', '/api/transactions', { account_id: a, kind: 'transfer_out', amount_q: 100 })).statusCode).toBe(400);
  });
  it('a 23:30 UTC expense belongs to the next Baku day and month', async () => {
    const { call } = await makeApp();
    const a = await acct(call, 'A');
    await call('POST', '/api/transactions', { account_id: a, kind: 'expense', amount_q: 4200, at: '2026-11-30T20:30:00Z' });
    expect((await call('GET', '/api/transactions?month=2026-12')).json()).toHaveLength(1);
    expect((await call('GET', '/api/transactions?month=2026-11')).json()).toHaveLength(0);
    expect((await call('GET', '/api/reports/summary?period=month&date=2026-12-15')).json().expense_q).toBe(4200);
  });
  it('filters by category', async () => {
    const { call } = await makeApp();
    const a = await acct(call, 'A');
    const food = await cat(call, 'Ərzaq');
    const cafe = await cat(call, 'Kafe');
    await call('POST', '/api/transactions', { account_id: a, kind: 'expense', amount_q: 100, category_id: food, at: '2026-12-01T08:00:00Z' });
    await call('POST', '/api/transactions', { account_id: a, kind: 'expense', amount_q: 200, category_id: cafe, at: '2026-12-01T08:00:00Z' });
    expect((await call('GET', `/api/transactions?category=${cafe}`)).json()).toHaveLength(1);
  });
  it('deleting one leg of a transfer deletes the whole group', async () => {
    const { call, db } = await makeApp();
    const a = await acct(call, 'A', 1000);
    const b = await acct(call, 'B');
    await call('POST', '/api/transfers', { from: a, to: b, amount_q: 500 });
    const row = db.prepare("SELECT id FROM transactions WHERE kind='transfer_out'").get() as { id: number };
    expect((await call('DELETE', `/api/transactions/${row.id}`)).statusCode).toBe(204);
    expect((db.prepare('SELECT COUNT(*) AS n FROM transactions').get() as { n: number }).n).toBe(0);
  });
});

describe('debts', () => {
  it('a payment lowers the remaining debt and records an expense; overpaying is rejected', async () => {
    const { call } = await makeApp();
    const a = await acct(call, 'A', 50000);
    const d = (await call('POST', '/api/debts', { person: 'Elçin', direction: 'i_owe', principal_q: 20000, due_date: '2026-12-20' })).json().id as number;
    expect((await call('POST', `/api/debts/${d}/payments`, { amount_q: 5000, account_id: a, at: '2026-12-02T08:00:00Z' })).statusCode).toBe(201);
    const list = (await call('GET', '/api/debts')).json() as { id: number; remaining_q: number }[];
    expect(list.find((x) => x.id === d)!.remaining_q).toBe(15000);
    const accounts = (await call('GET', '/api/accounts')).json() as { id: number; balance_q: number }[];
    expect(accounts.find((x) => x.id === a)!.balance_q).toBe(45000);
    expect((await call('POST', `/api/debts/${d}/payments`, { amount_q: 15001, account_id: a })).statusCode).toBe(400);
  });
  it('money owed to me comes in as income', async () => {
    const { call } = await makeApp();
    const a = await acct(call, 'A', 0);
    const d = (await call('POST', '/api/debts', { person: 'Tural', direction: 'owed_to_me', principal_q: 45000, due_date: '2026-12-20' })).json().id as number;
    await call('POST', `/api/debts/${d}/payments`, { amount_q: 10000, account_id: a, at: '2026-12-02T08:00:00Z' });
    const accounts = (await call('GET', '/api/accounts')).json() as { balance_q: number }[];
    expect(accounts[0].balance_q).toBe(10000);
  });
});

describe('bills', () => {
  it('pay marks the bill paid and writes an expense; paying twice is 409', async () => {
    const { call } = await makeApp();
    const a = await acct(call, 'A', 10000);
    const b = (await call('POST', '/api/bills', { service: 'İşıq', amount_q: 5800, due_date: '2026-12-10' })).json().id as number;
    const r = await call('POST', `/api/bills/${b}/pay`, { account_id: a, at: '2026-12-02T08:00:00Z' });
    expect(r.statusCode).toBe(200);
    expect(r.json().status).toBe('paid');
    expect((await call('POST', `/api/bills/${b}/pay`, { account_id: a })).statusCode).toBe(409);
    const accounts = (await call('GET', '/api/accounts')).json() as { balance_q: number }[];
    expect(accounts[0].balance_q).toBe(4200);
  });
});

describe('recurring', () => {
  it('run is idempotent per month and clamps day 31 in February', async () => {
    const { call, db } = await makeApp();
    const a = await acct(call, 'A', 0);
    await call('POST', '/api/recurring', { name: 'İdman zalı', amount_q: 6000, day_of_month: 31, account_id: a });
    const first = await call('POST', '/api/recurring/run?month=2027-02');
    expect(first.json().created).toBe(1);
    expect((await call('POST', '/api/recurring/run?month=2027-02')).json().created).toBe(0);
    const row = db.prepare('SELECT at FROM transactions').get() as { at: string };
    expect(row.at.startsWith('2027-02-28')).toBe(true);
  });
});

describe('budgets and reports', () => {
  it('flags a category that went over its monthly limit', async () => {
    const { call } = await makeApp();
    const a = await acct(call, 'A');
    const cafe = await cat(call, 'Kafe');
    await call('PUT', '/api/budgets', { month: '2026-12', category_id: cafe, limit_q: 20000 });
    await call('POST', '/api/transactions', { account_id: a, kind: 'expense', amount_q: 21000, category_id: cafe, at: '2026-12-05T08:00:00Z' });
    const rows = (await call('GET', '/api/budgets?month=2026-12')).json() as { name: string; over: boolean; pct: number; spent_q: number }[];
    expect(rows[0]).toMatchObject({ name: 'Kafe', over: true, pct: 100, spent_q: 21000 });
  });
  it('summary returns a category split and a 30 day forecast', async () => {
    const { call } = await makeApp();
    const a = await acct(call, 'A', 100000);
    const food = await cat(call, 'Ərzaq');
    await call('POST', '/api/transactions', { account_id: a, kind: 'expense', amount_q: 5400, category_id: food, at: '2026-12-02T08:00:00Z' });
    const today = bakuDay(new Date().toISOString());
    await call('POST', '/api/bills', { service: 'Qaz', amount_q: 6300, due_date: today });
    const s = (await call('GET', '/api/reports/summary?period=month&date=2026-12-10')).json();
    expect(s.byCategory).toEqual([{ category: 'Ərzaq', amount_q: 5400 }]);
    expect(s.forecast30_q).toBe(100000 - 5400 - 6300);
    expect(s.balance_q).toBe(100000 - 5400);
  });
  it('week and year periods are supported', async () => {
    const { call } = await makeApp();
    const a = await acct(call, 'A');
    await call('POST', '/api/transactions', { account_id: a, kind: 'income', amount_q: 1000, at: '2026-03-10T08:00:00Z' });
    expect((await call('GET', '/api/reports/summary?period=year&date=2026-12-10')).json().income_q).toBe(1000);
    expect((await call('GET', '/api/reports/summary?period=week&date=2026-12-10')).json().income_q).toBe(0);
    expect((await call('GET', '/api/reports/summary?period=bad')).statusCode).toBe(400);
  });
});

describe('savings goals', () => {
  it('creates and lists', async () => {
    const { call } = await makeApp();
    expect((await call('POST', '/api/savings-goals', { name: 'Noutbuk', target_q: 300000, saved_q: 30000 })).statusCode).toBe(201);
    expect((await call('GET', '/api/savings-goals')).json()).toHaveLength(1);
  });
});
