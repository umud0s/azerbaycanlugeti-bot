import { describe, it, expect } from 'vitest';
import { accountBalance, monthSummary, budgetStatus, forecast30, type Tx } from '../../src/money/balances.js';

const tx = (kind: Tx['kind'], amount_q: number, at: string, status: Tx['status'] = 'done'): Tx => ({ kind, amount_q, at, status });

describe('accountBalance', () => {
  it('adds income and transfer_in, subtracts expense and transfer_out, ignores expected', () => {
    const txs = [
      tx('income', 20000, '2026-12-01T08:00:00Z'),
      tx('expense', 5000, '2026-12-02T08:00:00Z'),
      tx('transfer_out', 10000, '2026-12-02T09:00:00Z'),
      tx('transfer_in', 3000, '2026-12-02T10:00:00Z'),
      tx('expense', 99999, '2026-12-20T08:00:00Z', 'expected'),
    ];
    expect(accountBalance(100000, txs)).toBe(100000 + 20000 - 5000 - 10000 + 3000);
  });
});

describe('monthSummary', () => {
  const txs = [
    tx('income', 345000, '2026-12-01T08:00:00Z'),
    tx('expense', 192000, '2026-12-02T08:00:00Z'),
    tx('transfer_out', 50000, '2026-12-02T08:00:00Z'),
    tx('transfer_in', 50000, '2026-12-02T08:00:00Z'),
    tx('expense', 9000, '2026-11-30T08:00:00Z'),
    tx('expense', 7777, '2026-12-25T08:00:00Z', 'expected'),
  ];
  it('ignores transfers, other months and expected rows', () => {
    const s = monthSummary(txs, '2026-12');
    expect(s).toEqual({ income_q: 345000, expense_q: 192000, net_q: 153000, savingsRate: 44 });
  });
  it('savingsRate is null when there is no income', () => {
    expect(monthSummary([tx('expense', 100, '2026-12-02T08:00:00Z')], '2026-12').savingsRate).toBeNull();
  });
  it('uses the Baku month for a 23:30 UTC row', () => {
    expect(monthSummary([tx('income', 100, '2026-11-30T20:30:00Z')], '2026-12').income_q).toBe(100);
  });
});

describe('budgetStatus', () => {
  it('caps pct at 100 and flags over', () => {
    expect(budgetStatus(60000, 54000)).toEqual({ pct: 90, over: false });
    expect(budgetStatus(20000, 21000)).toEqual({ pct: 100, over: true });
  });
});

describe('forecast30', () => {
  it('sums items due within 30 days of today', () => {
    const f = forecast30('2026-12-03', 100000, [
      { due: '2026-12-10', amount_q: 5800, sign: -1 },
      { due: '2026-12-12', amount_q: 90000, sign: 1 },
      { due: '2027-01-02', amount_q: 1000, sign: -1 },
      { due: '2027-01-05', amount_q: 9999, sign: -1 },
      { due: '2026-12-02', amount_q: 8888, sign: -1 },
    ]);
    expect(f).toBe(100000 - 5800 + 90000 - 1000);
  });
});
