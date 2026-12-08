import { bakuMonth, addMonths, dueDayFor } from '../money/dates.js';

export type GoalPlan = {
  pct: number;
  remaining_q: number;
  months_left: number | null;
  /** Son tarixə çatmaq üçün aylıq ayrılmalı məbləğ. */
  need_monthly_q: number | null;
  /** Hazırkı aylıq ödənişlə çatma tarixi. */
  projected_date: string | null;
  status: 'done' | 'late' | 'behind' | 'ok' | 'open';
};

const diffDays = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

export function goalPlan(g: { target_q: number; saved_q: number; due_date: string | null; monthly_q: number | null }, today: string): GoalPlan {
  const remaining_q = Math.max(0, g.target_q - g.saved_q);
  const pct = Math.min(100, Math.floor((g.saved_q / g.target_q) * 100));
  if (remaining_q === 0) return { pct: 100, remaining_q: 0, months_left: null, need_monthly_q: null, projected_date: null, status: 'done' };
  let projected_date: string | null = null;
  if (g.monthly_q && g.monthly_q > 0) {
    const n = Math.ceil(remaining_q / g.monthly_q);
    projected_date = dueDayFor(addMonths(bakuMonth(`${today}T12:00:00Z`), n), Number(today.slice(8)));
  }
  if (!g.due_date) return { pct, remaining_q, months_left: null, need_monthly_q: null, projected_date, status: 'open' };
  const days = diffDays(today, g.due_date);
  if (days <= 0) return { pct, remaining_q, months_left: 0, need_monthly_q: remaining_q, projected_date, status: 'late' };
  const months_left = Math.max(1, Math.ceil(days / 30.4375));
  const need_monthly_q = Math.ceil(remaining_q / months_left);
  const behind = !!projected_date && projected_date > g.due_date;
  return { pct, remaining_q, months_left, need_monthly_q, projected_date, status: behind ? 'behind' : 'ok' };
}
