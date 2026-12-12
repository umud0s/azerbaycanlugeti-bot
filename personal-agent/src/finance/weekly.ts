import type { Db } from '../db/index.js';
import { bakuDay, addDays } from '../money/dates.js';
import { salesWeek, salesLines, type SalesWeek } from '../work/sales.js';
import { formatAmount } from '../money/amount.js';

const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avqust', 'sentyabr', 'oktyabr', 'noyabr', 'dekabr'];
const dm = (day: string) => `${Number(day.slice(8))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`;
const kg = (n: number) => `${(Math.round(n * 10) / 10).toString().replace('.', ',')} kq`;

export type Weekly = {
  from: string; to: string;
  tasks_done: number; prev_tasks_done: number;
  meetings_held: number;
  income_q: number; expense_q: number; prev_expense_q: number;
  weight: { last: number; change: number | null } | null;
  sales: SalesWeek;
};

/** Son 7 gün (bu gün daxil) və ondan əvvəlki 7 gün. */
export function weeklyReview(db: Db, now: Date): Weekly {
  const to = bakuDay(now.toISOString());
  const from = addDays(to, -6);
  const pFrom = addDays(to, -13); const pTo = addDays(to, -7);
  const within = (iso: string, a: string, b: string) => { const d = bakuDay(iso); return d >= a && d <= b; };
  const upd = (table: string, status: string) => (db.prepare(`SELECT updated_at FROM ${table} WHERE status = ?`).all(status) as { updated_at: string }[]).map((r) => r.updated_at);
  const done = upd('tasks', 'done');
  const txs = db.prepare("SELECT kind, amount_q, at FROM transactions WHERE status = 'done' AND kind IN ('income','expense')").all() as { kind: string; amount_q: number; at: string }[];
  const sum = (kind: string, a: string, b: string) => txs.filter((t) => t.kind === kind && within(t.at, a, b)).reduce((s, t) => s + t.amount_q, 0);
  const w = db.prepare("SELECT value, at FROM health_metrics WHERE kind = 'weight' ORDER BY at").all() as { value: number; at: string }[];
  const inWeek = w.filter((x) => within(x.at, from, to));
  let weight: Weekly['weight'] = null;
  if (inWeek.length) {
    const last = inWeek[inWeek.length - 1].value;
    const before = w.filter((x) => bakuDay(x.at) < from).pop() ?? (inWeek.length > 1 ? inWeek[0] : undefined);
    weight = { last, change: before ? Math.round((last - before.value) * 10) / 10 : null };
  }
  return {
    from, to,
    tasks_done: done.filter((d) => within(d, from, to)).length, prev_tasks_done: done.filter((d) => within(d, pFrom, pTo)).length,
    meetings_held: upd('meetings', 'held').filter((d) => within(d, from, to)).length,
    income_q: sum('income', from, to), expense_q: sum('expense', from, to), prev_expense_q: sum('expense', pFrom, pTo),
    weight, sales: salesWeek(db, now),
  };
}

const cmp = (cur: number, prev: number, unit: string): string => (prev === 0 && cur === 0 ? '' : prev === 0 ? '' : cur === prev ? ` (keçən həftə ilə eyni)` : ` (keçən həftə ${prev}${unit})`);

export function weeklyText(w: Weekly): string {
  const lines = [`Həftənin xülasəsi: ${dm(w.from)} – ${dm(w.to)}`];
  lines.push(`• Tamamlanan tapşırıq: ${w.tasks_done}${cmp(w.tasks_done, w.prev_tasks_done, '')}`);
  if (w.meetings_held) lines.push(`• Keçirilən görüş: ${w.meetings_held}`);
  let spend = `• Xərc: ${formatAmount(w.expense_q)}`;
  if (w.prev_expense_q > 0) {
    const pct = Math.round(((w.expense_q - w.prev_expense_q) / w.prev_expense_q) * 100);
    spend += pct === 0 ? ' (keçən həftə ilə eyni)' : ` (keçən həftəyə görə ${Math.abs(pct)}% ${pct > 0 ? 'çox' : 'az'})`;
  }
  lines.push(spend);
  if (w.income_q) lines.push(`• Gəlir: ${formatAmount(w.income_q)}`);
  if (w.weight) {
    const ch = w.weight.change;
    lines.push(`• Çəki: ${kg(w.weight.last)}${ch === null ? '' : ch === 0 ? ' (dəyişməyib)' : ` (${ch > 0 ? '+' : '−'}${kg(Math.abs(ch))})`}`);
  }
  lines.push(...salesLines(w.sales));
  const quiet = !w.sales.sent && !w.sales.won && !w.sales.quiet.length && !w.tasks_done && !w.meetings_held && !w.expense_q && !w.income_q && !w.weight;
  return quiet ? `${lines[0]}\nBu həftə qeyd olunan heç nə yoxdur. Yeni həftəyə təmiz başlayırsınız.` : lines.join('\n');
}
