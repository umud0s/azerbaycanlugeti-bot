import type { Db } from '../db/index.js';
import { bakuDay, bakuMonth, addDays } from '../money/dates.js';
import { formatAmount } from '../money/amount.js';
import { accountBalance, monthSummary, budgetStatus, type Tx } from '../money/balances.js';
import { bakuHm, owedNow } from './reminders.js';
import { buildCalendar } from '../work/calendar.js';
import { buildForecast } from '../finance/forecast.js';
import { categoryLabel, payTypeLabel } from '../debts.js';

const WEEKDAYS = ['Bazar', 'Bazar ertəsi', 'Çərşənbə axşamı', 'Çərşənbə', 'Cümə axşamı', 'Cümə', 'Şənbə'];
const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avqust', 'sentyabr', 'oktyabr', 'noyabr', 'dekabr'];

function dayLabel(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}
function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}
function whenText(diff: number): string {
  if (diff < 0) return `${-diff} gün gecikib`;
  if (diff === 0) return 'bu gün';
  if (diff === 1) return 'sabah';
  return `${diff} gün sonra`;
}

/** Səhər hesabatının mətni. Hər bölmə yalnız məzmunu varsa yazılır. */
export function buildMorningReport(db: Db, now: Date): string {
  const iso = now.toISOString();
  const today = bakuDay(iso);
  const dow = new Date(`${today}T12:00:00Z`).getUTCDay();
  const blocks: string[] = [`Sabahınız xeyir. ${WEEKDAYS[dow]}, ${dayLabel(today)}.`];

  const tasks = db.prepare("SELECT title, due_at FROM tasks WHERE due_at IS NOT NULL AND status NOT IN ('done') ORDER BY due_at").all() as { title: string; due_at: string }[];
  const meetings = db.prepare("SELECT topic, at, with_whom FROM meetings WHERE at IS NOT NULL AND status = 'planned' ORDER BY at").all() as { topic: string; at: string; with_whom: string | null }[];
  const health = db.prepare("SELECT title, at FROM health_entries WHERE at IS NOT NULL AND status = 'planned' ORDER BY at").all() as { title: string; at: string }[];

  const plan: string[] = [];
  for (const m of meetings.filter((x) => bakuDay(x.at) === today)) plan.push(`${bakuHm(m.at)} · Görüş: ${m.topic}${m.with_whom ? ` (${m.with_whom})` : ''}`);
  for (const t of tasks.filter((x) => bakuDay(x.due_at) === today)) plan.push(`${bakuHm(t.due_at)} · ${t.title}`);
  for (const h of health.filter((x) => bakuDay(x.at) === today)) plan.push(`${bakuHm(h.at)} · Sağlamlıq: ${h.title}`);
  if (plan.length) blocks.push(`Bu gün:\n${plan.map((p) => `• ${p}`).join('\n')}`);

  const clash = buildCalendar(db, today, today).conflicts;
  if (clash.length) {
    const names = db.prepare(`SELECT id, topic FROM meetings WHERE id IN (${clash.flatMap((c) => [c.a, c.b]).map(() => '?').join(',')})`).all(...clash.flatMap((c) => [c.a, c.b])) as { id: number; topic: string }[];
    const topic = (id: number) => names.find((n) => n.id === id)?.topic ?? '';
    blocks.push(`Diqqət, bu gün görüşlər üst-üstə düşür:\n${clash.map((c) => `• ${topic(c.a)} və ${topic(c.b)}`).join('\n')}`);
  }
  const late = tasks.filter((x) => bakuDay(x.due_at) < today);
  if (late.length) blocks.push(`Vaxtı keçmiş işlər:\n${late.map((t) => `• ${t.title} (${whenText(daysBetween(today, bakuDay(t.due_at)))})`).join('\n')}`);

  const soon = addDays(today, 3);
  const pay: string[] = [];
  const bills = db.prepare("SELECT service, amount_q, due_date FROM bills WHERE status IN ('waiting','late') AND due_date IS NOT NULL AND due_date <= ? ORDER BY due_date").all(soon) as { service: string; amount_q: number; due_date: string }[];
  for (const b of bills) pay.push(`${b.service}: ${formatAmount(b.amount_q)} · ${whenText(daysBetween(today, b.due_date))}`);
  const debts = db.prepare(
    `SELECT d.person, d.direction, d.due_date, d.category, d.pay_type, d.installment_q,
            d.principal_q - COALESCE((SELECT SUM(amount_q) FROM debt_payments p WHERE p.debt_id = d.id), 0) AS left_q
     FROM debts d WHERE d.due_date IS NOT NULL AND d.due_date <= ? ORDER BY d.due_date`,
  ).all(soon) as { person: string; direction: string; due_date: string; category: string; pay_type: string; installment_q: number | null; left_q: number | null }[];
  for (const d of debts.filter((x) => x.left_q === null || x.left_q > 0)) {
    const amount = formatAmount(owedNow(d));
    pay.push(`${d.direction === 'i_owe' ? 'Borcum' : 'Mənə borcu var'} · ${d.person}: ${amount} · ${whenText(daysBetween(today, d.due_date))} · ${categoryLabel(d.category)}, ${payTypeLabel(d.pay_type).toLocaleLowerCase('az')}`);
  }
  if (pay.length) blocks.push(`Ödənişlər:\n${pay.map((p) => `• ${p}`).join('\n')}`);

  const txs = db.prepare('SELECT account_id, kind, amount_q, at, status, category_id, recurring_id FROM transactions').all() as (Tx & { account_id: number })[];
  const accounts = db.prepare('SELECT id, opening_balance_q FROM accounts').all() as { id: number; opening_balance_q: number }[];
  if (accounts.length) {
    const total = accounts.reduce((s, a) => s + accountBalance(a.opening_balance_q, txs.filter((t) => t.account_id === a.id)), 0);
    const month = bakuMonth(iso);
    const sum = monthSummary(txs, month);
    const fin = [`Ümumi qalıq: ${formatAmount(total)}`, `Bu ay: gəlir ${formatAmount(sum.income_q)}, xərc ${formatAmount(sum.expense_q)}`];
    const budgets = db.prepare('SELECT b.category_id, b.limit_q, c.name FROM budgets b JOIN categories c ON c.id = b.category_id WHERE b.month = ?').all(month) as { category_id: number; limit_q: number; name: string }[];
    for (const b of budgets) {
      const spent = txs.filter((t) => t.status === 'done' && t.kind === 'expense' && t.category_id === b.category_id && bakuMonth(t.at) === month).reduce((s, t) => s + t.amount_q, 0);
      const st = budgetStatus(b.limit_q, spent);
      if (st.over) fin.push(`Büdcə aşılıb: ${b.name} (${formatAmount(spent)} / ${formatAmount(b.limit_q)})`);
      else if (st.pct >= 80) fin.push(`Büdcə dolmaq üzrədir: ${b.name} (${st.pct}%)`);
    }
    const fc = buildForecast(db, now, 30);
    if (fc.first_negative) fin.push(`Diqqət: ${dayLabel(fc.first_negative)} tarixində hesablarda vəsait çatmaya bilər`);
    blocks.push(`Maliyyə:\n${fin.map((f) => `• ${f}`).join('\n')}`);
  }

  if (!plan.length && !late.length && !pay.length) blocks.splice(1, 0, 'Bu gün planlaşdırılmış iş, görüş və ya yaxın ödəniş yoxdur.');
  return blocks.join('\n\n');
}
