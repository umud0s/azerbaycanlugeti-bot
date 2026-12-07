import type { Db } from '../db/index.js';
import { bakuDay, bakuMonth, addDays, addMonths, dueDayFor, nextDueDate } from '../money/dates.js';
import { accountBalance, type Tx } from '../money/balances.js';

export type ForecastEvent = {
  date: string;
  label: string;
  amount_q: number;
  kind: 'income' | 'expense';
  source: 'expected' | 'recurring' | 'bill' | 'debt' | 'income_pattern';
};
export type Forecast = {
  today: string;
  days: number;
  balance_q: number;
  /** Gündəlik dəyişkən xərc: son 60 günün orta göstəricisi (daimi, kommunal və borc ödənişləri çıxılır). */
  daily_spend_q: number;
  points: { date: string; balance_q: number }[];
  lowest: { date: string; balance_q: number };
  first_negative: string | null;
  end_balance_q: number;
  events: ForecastEvent[];
};

const FIXED_CATEGORIES = ['Borc ödənişi', 'Kommunal'];

/** Növbəti `days` gün üçün gündəlik qalıq proqnozu: məlum ödənişlər, təkrarlanan gəlir və orta gündəlik xərc. */
export function buildForecast(db: Db, now: Date, days = 60): Forecast {
  const all = <T>(sql: string, ...p: unknown[]) => db.prepare(sql).all(...(p as never[])) as T[];
  const today = bakuDay(now.toISOString());
  const tomorrow = addDays(today, 1);
  const end = addDays(today, days);
  const inRange = (d: string) => d >= tomorrow && d <= end;
  /** Keçmiş tarixli, hələ ödənilməmiş öhdəlik sabah ödəniləcək kimi sayılır. */
  const upcoming = (d: string) => (d < tomorrow ? tomorrow : d);

  const accounts = all<{ id: number; opening_balance_q: number }>('SELECT id, opening_balance_q FROM accounts');
  const allTx = all<Tx & { account_id: number }>('SELECT account_id, kind, amount_q, at, status, category_id, recurring_id FROM transactions');
  const balance_q = accounts.reduce((s, a) => s + accountBalance(a.opening_balance_q, allTx.filter((t) => t.account_id === a.id)), 0);

  const events: ForecastEvent[] = [];
  const push = (e: ForecastEvent) => { if (inRange(e.date)) events.push(e); };

  // 1) əl ilə qoyulmuş gözlənilən əməliyyatlar
  const materialized = new Set<string>();
  for (const t of all<{ kind: string; amount_q: number; at: string; note: string | null; recurring_id: number | null }>(
    "SELECT kind, amount_q, at, note, recurring_id FROM transactions WHERE status = 'expected' AND kind IN ('income','expense')",
  )) {
    const day = bakuDay(t.at);
    if (t.recurring_id) materialized.add(`${t.recurring_id}:${bakuMonth(t.at)}`);
    push({ date: upcoming(day), label: t.note ?? (t.kind === 'income' ? 'Gözlənilən gəlir' : 'Gözlənilən xərc'), amount_q: t.amount_q, kind: t.kind as 'income' | 'expense', source: 'expected' });
  }
  for (const t of allTx) if (t.recurring_id) materialized.add(`${t.recurring_id}:${bakuMonth(t.at)}`);

  // 2) daimi ödənişlər
  const recurring = all<{ id: number; name: string; amount_q: number; day_of_month: number; ends_on: string | null }>('SELECT id, name, amount_q, day_of_month, ends_on FROM recurring');
  for (let m = bakuMonth(tomorrow + 'T00:00:00Z'); m <= end.slice(0, 7); m = addMonths(m, 1)) {
    for (const r of recurring) {
      const day = dueDayFor(m, r.day_of_month);
      if ((r.ends_on && day > r.ends_on) || materialized.has(`${r.id}:${m}`)) continue;
      push({ date: day, label: r.name, amount_q: r.amount_q, kind: 'expense', source: 'recurring' });
    }
  }

  // 3) kommunal ödənişlər
  for (const b of all<{ service: string; amount_q: number; due_date: string }>("SELECT service, amount_q, due_date FROM bills WHERE status IN ('waiting','late') AND due_date IS NOT NULL")) {
    push({ date: upcoming(b.due_date), label: b.service, amount_q: b.amount_q, kind: 'expense', source: 'bill' });
  }

  // 4) borc ödənişləri (mən borcluyam)
  const debts = all<{ person: string; due_date: string; pay_type: 'monthly' | 'yearly' | 'once'; installment_q: number | null; principal_q: number | null; end_date: string | null; due_day: number | null; paid_q: number }>(
    `SELECT d.person, d.due_date, d.pay_type, d.installment_q, d.principal_q, d.end_date, d.due_day,
            COALESCE((SELECT SUM(amount_q) FROM debt_payments p WHERE p.debt_id = d.id), 0) AS paid_q
     FROM debts d WHERE d.direction = 'i_owe' AND d.due_date IS NOT NULL`,
  );
  for (const d of debts) {
    let remaining = d.principal_q == null ? Infinity : d.principal_q - d.paid_q;
    let cursor = d.due_date;
    const dueDay = d.due_day ?? Number(d.due_date.slice(8, 10));
    for (let i = 0; i < 60 && remaining > 0; i++) {
      const amt = d.pay_type === 'once' ? remaining : Math.min(d.installment_q ?? remaining, remaining);
      if (!Number.isFinite(amt) || amt <= 0) break;
      if (upcoming(cursor) > end) break;
      if (cursor >= tomorrow || i === 0) push({ date: upcoming(cursor), label: d.person, amount_q: amt, kind: 'expense', source: 'debt' });
      remaining -= amt;
      if (d.pay_type === 'once') break;
      const next = nextDueDate(cursor, d.pay_type, dueDay, d.end_date);
      if (next === cursor) break;
      cursor = next;
      for (let k = 0; k < 36 && cursor < tomorrow; k++) { const n = nextDueDate(cursor, d.pay_type, dueDay, d.end_date); if (n === cursor) break; cursor = n; }
    }
  }

  // 5) təkrarlanan gəlir: son ~100 gündə ən azı 2 fərqli ayda görünən kateqoriya, eyni ayın gününə
  const since = addDays(today, -100);
  const incomes = all<{ at: string; amount_q: number; category_id: number | null; name: string | null }>(
    "SELECT t.at, t.amount_q, t.category_id, c.name FROM transactions t LEFT JOIN categories c ON c.id = t.category_id WHERE t.kind = 'income' AND t.status = 'done' ORDER BY t.at",
  ).filter((t) => bakuDay(t.at) >= since && bakuDay(t.at) <= today);
  const groups = new Map<number, typeof incomes>();
  for (const t of incomes) groups.set(t.category_id ?? 0, [...(groups.get(t.category_id ?? 0) ?? []), t]);
  const expectedIncomeMonths = new Set(events.filter((e) => e.source === 'expected' && e.kind === 'income').map((e) => e.date.slice(0, 7)));
  for (const list of groups.values()) {
    const byMonth = new Map<string, number>();
    for (const t of list) byMonth.set(bakuMonth(t.at), (byMonth.get(bakuMonth(t.at)) ?? 0) + t.amount_q);
    if (byMonth.size < 2) continue;
    const avg = Math.round([...byMonth.values()].reduce((a, b) => a + b, 0) / byMonth.size);
    const day = Number(bakuDay(list[list.length - 1].at).slice(8));
    const label = list[0].name ?? 'Gəlir';
    for (let m = bakuMonth(tomorrow + 'T00:00:00Z'); m <= end.slice(0, 7); m = addMonths(m, 1)) {
      const date = dueDayFor(m, day);
      if (!expectedIncomeMonths.has(m)) push({ date, label: `${label} (təxmin)`, amount_q: avg, kind: 'income', source: 'income_pattern' });
    }
  }

  // 6) orta gündəlik dəyişkən xərc
  const spendSince = addDays(today, -60);
  const spend = all<{ at: string; amount_q: number }>(
    `SELECT t.at, t.amount_q FROM transactions t LEFT JOIN categories c ON c.id = t.category_id
     WHERE t.kind = 'expense' AND t.status = 'done' AND t.recurring_id IS NULL AND COALESCE(c.name, '') NOT IN (${FIXED_CATEGORIES.map(() => '?').join(',')})`,
    ...FIXED_CATEGORIES,
  ).filter((t) => bakuDay(t.at) >= spendSince && bakuDay(t.at) <= today);
  let daily_spend_q = 0;
  if (spend.length) {
    const first = spend.map((t) => bakuDay(t.at)).sort()[0];
    const span = Math.min(60, Math.max(7, Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${first}T00:00:00Z`)) / 86_400_000) + 1));
    daily_spend_q = Math.round(spend.reduce((s, t) => s + t.amount_q, 0) / span);
  }

  events.sort((a, b) => a.date.localeCompare(b.date) || b.amount_q - a.amount_q);
  const points = [{ date: today, balance_q }];
  let bal = balance_q;
  let idx = 0;
  for (let d = tomorrow; d <= end; d = addDays(d, 1)) {
    while (idx < events.length && events[idx].date === d) { bal += events[idx].kind === 'income' ? events[idx].amount_q : -events[idx].amount_q; idx++; }
    bal -= daily_spend_q;
    points.push({ date: d, balance_q: bal });
  }
  const lowest = points.reduce((m, p) => (p.balance_q < m.balance_q ? p : m), points[0]);
  const neg = points.find((p) => p.balance_q < 0);
  return { today, days, balance_q, daily_spend_q, points, lowest, first_negative: neg?.date ?? null, end_balance_q: bal, events };
}
