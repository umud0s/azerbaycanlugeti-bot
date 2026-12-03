import { bakuMonth, addDays } from './dates.js';

export type TxKind = 'income' | 'expense' | 'transfer_out' | 'transfer_in';
export type Tx = {
  kind: TxKind;
  amount_q: number;
  at: string;
  status: 'done' | 'expected';
  category_id?: number | null;
  recurring_id?: number | null;
};

const SIGN: Record<TxKind, 1 | -1> = { income: 1, transfer_in: 1, expense: -1, transfer_out: -1 };

export function accountBalance(opening_q: number, txs: Tx[]): number {
  return txs.reduce((sum, t) => (t.status === 'done' ? sum + SIGN[t.kind] * t.amount_q : sum), opening_q);
}

/** Köçürmələr və gözlənilən sətirlər sayılmır. savingsRate faiz kimi tam ədəddir. */
export function monthSummary(txs: Tx[], month: string) {
  let income_q = 0;
  let expense_q = 0;
  for (const t of txs) {
    if (t.status !== 'done' || bakuMonth(t.at) !== month) continue;
    if (t.kind === 'income') income_q += t.amount_q;
    else if (t.kind === 'expense') expense_q += t.amount_q;
  }
  const net_q = income_q - expense_q;
  return { income_q, expense_q, net_q, savingsRate: income_q > 0 ? Math.round((net_q / income_q) * 100) : null };
}

export function budgetStatus(limit_q: number, spent_q: number) {
  return { pct: Math.min(100, Math.round((spent_q / limit_q) * 100)), over: spent_q > limit_q };
}

export function forecast30(today: string, balance_q: number, upcoming: { due: string; amount_q: number; sign: 1 | -1 }[]): number {
  const end = addDays(today, 30);
  return upcoming.reduce((sum, u) => (u.due >= today && u.due <= end ? sum + u.sign * u.amount_q : sum), balance_q);
}
