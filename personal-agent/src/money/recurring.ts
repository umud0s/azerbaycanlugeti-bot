import { dueDayFor, bakuMonth, bakuNoonIso } from './dates.js';
import type { Tx } from './balances.js';

export type Recurring = {
  id: number; name: string; amount_q: number; day_of_month: number;
  account_id: number | null; category_id: number | null; ends_on: string | null;
};
export type NewTx = {
  account_id: number | null; kind: 'expense'; amount_q: number; category_id: number | null;
  note: string; at: string; recurring_id: number; status: 'done' | 'expected';
};

/** Verilən ay üçün daimi ödənişdən bir əməliyyat yaradır; artıq varsa və ya bitibsə null. */
export function materializeRecurring(rec: Recurring, month: string, existing: Tx[], today: string): NewTx | null {
  const day = dueDayFor(month, rec.day_of_month);
  if (rec.ends_on && day > rec.ends_on) return null;
  if (existing.some((t) => t.recurring_id === rec.id && bakuMonth(t.at) === month)) return null;
  return {
    account_id: rec.account_id, kind: 'expense', amount_q: rec.amount_q, category_id: rec.category_id,
    note: rec.name, at: bakuNoonIso(day), recurring_id: rec.id, status: day <= today ? 'done' : 'expected',
  };
}
