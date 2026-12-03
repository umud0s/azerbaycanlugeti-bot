import { bakuDay } from './dates.js';
import type { Tx } from './balances.js';

export type CatTx = Tx & { category_name?: string | null };

/** [from, to] (Bakı günləri, daxil) aralığı üçün gəlir/xərc. Köçürmələr və gözlənilən sətirlər sayılmır. */
export function rangeSummary(txs: Tx[], from: string, to: string) {
  let income_q = 0;
  let expense_q = 0;
  for (const t of txs) {
    if (t.status !== 'done') continue;
    const d = bakuDay(t.at);
    if (d < from || d > to) continue;
    if (t.kind === 'income') income_q += t.amount_q;
    else if (t.kind === 'expense') expense_q += t.amount_q;
  }
  const net_q = income_q - expense_q;
  return { income_q, expense_q, net_q, savingsRate: income_q > 0 ? Math.round((net_q / income_q) * 100) : null };
}

export function expenseByCategory(txs: CatTx[], from: string, to: string): { category: string; amount_q: number }[] {
  const m = new Map<string, number>();
  for (const t of txs) {
    if (t.kind !== 'expense' || t.status !== 'done') continue;
    const d = bakuDay(t.at);
    if (d < from || d > to) continue;
    const k = t.category_name ?? 'Kateqoriyasız';
    m.set(k, (m.get(k) ?? 0) + t.amount_q);
  }
  return [...m].map(([category, amount_q]) => ({ category, amount_q })).sort((a, b) => b.amount_q - a.amount_q);
}
