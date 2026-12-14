import { slotsFor } from './meds.js';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../db/index.js';
import { bakuDay, bakuMonth, addDays, addMonths } from '../money/dates.js';
import { formatAmount } from '../money/amount.js';
import { accountBalance, monthSummary, budgetStatus, type Tx } from '../money/balances.js';
import { buildCalendar } from '../work/calendar.js';
import { buildForecast } from '../finance/forecast.js';
import { planInputs, SMART } from './smart.js';
import { planDebts } from '../finance/debtplan.js';
import { getSetting } from '../telegram/store.js';
import { bakuHm, owedNow } from '../telegram/reminders.js';
import { getRitual } from './extras.js';
import { occasionView, docView, habitsFor } from '../work/life.js';
import { quietDays, followUpDraft, STALE_DAYS } from '../work/sales.js';

export type TodayItem = {
  kind: 'task' | 'meeting' | 'med' | 'payment' | 'contact' | 'proposal' | 'trip' | 'occasion' | 'document' | 'habit';
  id: number | null;
  time: string | null;
  title: string;
  sub: string;
  flag: 'late' | 'conflict' | 'due' | null;
  go: string;
  /** Bir toxunuşla görülə bilən işlər və müştəriyə göndəriləcək hazır mətn. */
  acts?: { k: string; label: string }[];
  draft?: string;
};

const TASK_ACTS = [{ k: 'tomorrow', label: 'Sabaha' }];
const CONTACT_ACTS = [{ k: 'draft', label: 'Mesaj mətni' }, { k: 'wrote', label: 'Yazdım' }];

const diffDays = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
const inDays = (n: number) => (n <= 0 ? 'bu gün' : n === 1 ? 'sabah' : `${n} gün sonra`);

/** Bu gün xərcləmək olar: ay sonuna qədər bəlli gəlir və öhdəliklər nəzərə alınır, qalan məbləğ qalan günlərə bölünür. */
export function safeToday(db: Db, now: Date): number {
  const today = bakuDay(now.toISOString());
  const month = today.slice(0, 7);
  const last = `${month}-${String(new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate()).padStart(2, '0')}`;
  const daysLeft = diffDays(today, last) + 1;
  const fc = buildForecast(db, now, Math.max(1, daysLeft));
  let free = fc.balance_q;
  for (const e of fc.events) {
    if (e.date > last) continue;
    if (e.kind === 'expense') free -= e.amount_q;
    else if (e.source === 'expected') free += e.amount_q;
  }
  return Math.max(0, Math.floor(free / daysLeft));
}

export function buildToday(db: Db, now: Date) {
  const today = bakuDay(now.toISOString());
  const items: TodayItem[] = [];

  const cal = buildCalendar(db, today, today);
  const conflictIds = new Set(cal.items.filter((i) => i.kind === 'meeting' && i.conflict).map((i) => i.id));
  const meets = db.prepare("SELECT id, topic, at, with_whom FROM meetings WHERE at IS NOT NULL AND status = 'planned'").all() as { id: number; topic: string; at: string; with_whom: string | null }[];
  for (const m of meets.filter((x) => bakuDay(x.at) === today)) {
    items.push({ kind: 'meeting', id: m.id, time: bakuHm(m.at), title: m.topic, sub: m.with_whom ? `Görüş · ${m.with_whom}` : 'Görüş', flag: conflictIds.has(m.id) ? 'conflict' : null, go: 'gorushler' });
  }

  const tasks = db.prepare("SELECT id, title, due_at FROM tasks WHERE due_at IS NOT NULL AND status != 'done' ORDER BY due_at").all() as { id: number; title: string; due_at: string }[];
  for (const t of tasks) {
    const day = bakuDay(t.due_at);
    if (day === today) items.push({ kind: 'task', id: t.id, time: bakuHm(t.due_at), title: t.title, sub: 'Tapşırıq', flag: null, go: 'tapshiriqlar', acts: TASK_ACTS });
    else if (day < today) items.push({ kind: 'task', id: t.id, time: null, title: t.title, sub: `Tapşırıq · ${diffDays(day, today)} gün gecikib`, flag: 'late', go: 'tapshiriqlar', acts: TASK_ACTS });
  }

  for (const s of slotsFor(db, today)) {
    if (s.taken) continue;
    items.push({ kind: 'med', id: s.med_id, time: s.time, title: s.name, sub: s.dose ? `Dərman · ${s.dose}` : 'Dərman', flag: null, go: 'dermanlar' });
  }

  const soon = addDays(today, 3);
  const bills = db.prepare("SELECT id, service, amount_q, due_date FROM bills WHERE status IN ('waiting','late') AND due_date IS NOT NULL AND due_date <= ? ORDER BY due_date").all(soon) as { id: number; service: string; amount_q: number; due_date: string }[];
  for (const b of bills) {
    const n = diffDays(today, b.due_date);
    items.push({ kind: 'payment', id: b.id, time: null, title: b.service, sub: `${formatAmount(b.amount_q)} · ${n < 0 ? `${-n} gün gecikib` : inDays(n)}`, flag: n < 0 ? 'late' : 'due', go: 'kommunal' });
  }
  const debts = db.prepare(
    `SELECT d.id, d.person, d.direction, d.due_date, d.installment_q,
            d.principal_q - COALESCE((SELECT SUM(amount_q) FROM debt_payments p WHERE p.debt_id = d.id), 0) AS left_q
     FROM debts d WHERE d.direction = 'i_owe' AND d.due_date IS NOT NULL AND d.due_date <= ? ORDER BY d.due_date`,
  ).all(soon) as { id: number; person: string; direction: string; due_date: string; installment_q: number | null; left_q: number | null }[];
  for (const d of debts.filter((x) => x.left_q === null || x.left_q > 0)) {
    const n = diffDays(today, d.due_date);
    items.push({ kind: 'payment', id: d.id, time: null, title: d.person, sub: `Borc · ${formatAmount(owedNow(d))} · ${n < 0 ? `${-n} gün gecikib` : inDays(n)}`, flag: n < 0 ? 'late' : 'due', go: 'borclar' });
  }

  const cs = db.prepare('SELECT id, name, last_contact, remind_days, created_at FROM contacts WHERE remind_days > 0').all() as { id: number; name: string; last_contact: string | null; remind_days: number; created_at: string }[];
  const stale = cs
    .map((c) => ({ c, since: diffDays(c.last_contact ?? bakuDay(c.created_at), today) }))
    .filter((x) => x.since >= x.c.remind_days)
    .sort((a, b) => b.since - a.since).slice(0, 3);
  for (const { c, since } of stale) items.push({ kind: 'contact', id: c.id, time: null, title: c.name, sub: `Əlaqə · ${since} gündür yazılmayıb`, flag: 'due', go: 'elaqeler', acts: CONTACT_ACTS, draft: `Salam, ${c.name.split(' ')[0]}! Çoxdandır danışmamışıq, halınızı soruşmaq istədim. Necəsiniz, işlər necə gedir?` });

  const props = db.prepare(
    `SELECT p.id, p.title, p.decision_date, p.sent_at, p.followed_at, p.created_at, c.name AS who
     FROM proposals p LEFT JOIN contacts c ON c.id = p.contact_id WHERE p.status IN ('sent','talk')`,
  ).all() as { id: number; title: string; decision_date: string | null; sent_at: string | null; followed_at: string | null; created_at: string; who: string | null }[];
  const hot = props
    .map((p) => ({ p, q: quietDays(p, today), n: p.decision_date ? diffDays(p.decision_date, today) : null }))
    .filter(({ q, n }) => (n !== null && n >= 0) || q >= STALE_DAYS)
    .sort((a, b) => (b.n ?? -1) - (a.n ?? -1) || b.q - a.q).slice(0, 3);
  for (const { p, q, n } of hot) {
    const sub = n !== null && n > 0 ? `Təklif · cavab ${n} gün gecikib` : n === 0 ? 'Təklif · cavab günü bu gündür, yazın' : `Təklif · ${q} gündür cavab yoxdur`;
    items.push({ kind: 'proposal', id: p.id, time: null, title: p.who ? `${p.who} · ${p.title}` : p.title, sub, flag: n !== null && n > 0 ? 'late' : 'due', go: 'teklifler', acts: CONTACT_ACTS, draft: followUpDraft(p.who, p.title, q) });
  }

  const trips = db.prepare("SELECT t.id, t.place, t.start_date, t.end_date, (SELECT COUNT(*) FROM trip_items i WHERE i.trip_id = t.id AND i.kind = 'pack') AS pt, (SELECT COUNT(*) FROM trip_items i WHERE i.trip_id = t.id AND i.kind = 'pack' AND i.done = 1) AS pd FROM trips t WHERE t.start_date IS NOT NULL AND t.status != 'done'").all() as { id: number; place: string; start_date: string; end_date: string | null; pt: number; pd: number }[];
  for (const t of trips) {
    const n = diffDays(today, t.start_date);
    const packed = t.pt ? ` · əşyalar ${t.pd}/${t.pt}` : '';
    if (n > 0 && n <= 14) items.push({ kind: 'trip', id: t.id, time: null, title: t.place, sub: `Səyahət · ${n} gün qalıb${packed}`, flag: n <= 3 && t.pd < t.pt ? 'due' : null, go: `seyahet/${t.id}` });
    else if (n <= 0 && today <= (t.end_date ?? t.start_date)) items.push({ kind: 'trip', id: t.id, time: null, title: t.place, sub: 'Səyahət · davam edir', flag: null, go: `seyahet/${t.id}` });
  }

  // Bu gün olan və ya yaxın əhəmiyyətli günlər
  const occ = db.prepare('SELECT id, title, kind, date, remind_days FROM occasions').all() as { id: number; title: string; kind: string; date: string; remind_days: number }[];
  for (const o of occ) {
    const v = occasionView(o.date, today);
    if (v.days_left > Math.min(o.remind_days, 3)) continue;
    const what = o.kind === 'birthday' ? 'Ad günü' : o.kind === 'anniversary' ? 'İldönümü' : 'Xüsusi gün';
    items.push({ kind: 'occasion', id: o.id, time: null, title: o.title, sub: `${what} · ${v.days_left === 0 ? 'bu gün' : inDays(v.days_left)}${v.turns ? ` · ${v.turns}` : ''}`, flag: v.days_left === 0 ? 'due' : null, go: 'gunler' });
  }
  // Müddəti bitən və ya yaxınlaşan sənədlər
  const docs = db.prepare('SELECT id, title, expires_on, remind_days FROM documents').all() as { id: number; title: string; expires_on: string; remind_days: number }[];
  for (const d of docs) {
    const v = docView(d.expires_on, d.remind_days, today);
    if (v.state === 'ok' || v.days_left > 14) continue;
    items.push({ kind: 'document', id: d.id, time: null, title: d.title, sub: v.days_left < 0 ? `Sənəd · müddəti ${-v.days_left} gün əvvəl bitib` : `Sənəd · ${v.days_left === 0 ? 'müddəti bu gün bitir' : `${v.days_left} gün qalıb`}`, flag: v.days_left < 0 ? 'late' : 'due', go: 'senedler' });
  }
  const hab = habitsFor(db, today, true);
  const habLeft = hab.filter((h) => !h.done_today);
  if (hab.length && habLeft.length) items.push({ kind: 'habit', id: null, time: null, title: 'Vərdişlər', sub: `${hab.length - habLeft.length}/${hab.length} bu gün · qalan: ${habLeft.slice(0, 3).map((h) => h.title).join(', ')}`, flag: null, go: 'verdisler' });

  const rank = (i: TodayItem) => (i.flag === 'late' ? 0 : i.time ? 1 : 2);
  items.sort((a, b) => rank(a) - rank(b) || (a.time ?? '99').localeCompare(b.time ?? '99'));

  const fc = buildForecast(db, now, 30);
  const hasAccounts = (db.prepare('SELECT COUNT(*) AS n FROM accounts').get() as { n: number }).n > 0;

  // Agent qeydi: ən vacib bir cümlə.
  const conflicts = cal.conflicts.length;
  const late = items.filter((i) => i.flag === 'late');
  let note: { text: string; go: string };
  if (conflicts) note = { text: `Bu gün ${conflicts} görüş üst-üstə düşür. Birini başqa vaxta keçirmək məsləhətdir.`, go: 'gorushler' };
  else if (hasAccounts && fc.first_negative) note = { text: `${fc.first_negative.slice(8)}.${fc.first_negative.slice(5, 7)} tarixində hesabda vəsait çatmaya bilər. Proqnoza baxın.`, go: 'proqnoz' };
  else if (late.length) note = { text: late.length === 1 ? `«${late[0].title}» gecikir. Bu gün həll etmək yaxşı olardı.` : `${late.length} iş gecikir. Əvvəlcə ən köhnəsindən başlayın.`, go: late[0].go };
  else if (items.some((i) => i.kind === 'payment')) note = { text: 'Yaxın günlərdə ödəniş var. Xatırlatma gec qalmasın deyə indi baxmaq olar.', go: 'maliyye' };
  else if (items.length) note = { text: `Bu gün ${items.length} iş var, gərgin görünmür.`, go: 'is' };
  else note = { text: 'Bu gün üçün planlaşdırılmış heç nə yoxdur.', go: 'is' };

  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Baku', hour: '2-digit', hourCycle: 'h23' }).format(now));
  const period: 'morning' | 'day' | 'evening' = hour >= 5 && hour < 12 ? 'morning' : hour >= 12 && hour < 18 ? 'day' : 'evening';
  const upd = (table: string, status: string) => (db.prepare(`SELECT updated_at FROM ${table} WHERE status = ?`).all(status) as { updated_at: string }[]).filter((r) => bakuDay(r.updated_at) === today).length;
  const spent = (db.prepare("SELECT amount_q, at FROM transactions WHERE kind = 'expense' AND status = 'done'").all() as { amount_q: number; at: string }[]).filter((r) => bakuDay(r.at) === today);
  const summary = { tasks_done: upd('tasks', 'done'), meetings_held: upd('meetings', 'held'), spent_q: spent.reduce((a, r) => a + r.amount_q, 0), spent_n: spent.length };

  const tomorrowDay = addDays(today, 1);
  const tomorrow: { time: string | null; title: string; kind: 'task' | 'meeting' }[] = [
    ...tasks.filter((t) => bakuDay(t.due_at) === tomorrowDay).map((t) => ({ time: bakuHm(t.due_at), title: t.title, kind: 'task' as const })),
    ...meets.filter((m) => bakuDay(m.at) === tomorrowDay).map((m) => ({ time: bakuHm(m.at), title: m.topic, kind: 'meeting' as const })),
  ].sort((a, b) => (a.time ?? '').localeCompare(b.time ?? ''));
  const carry = tasks.filter((t) => bakuDay(t.due_at) <= today).length;
  const panel = buildFinancePanel(db, now);
  const lastWeight = db.prepare("SELECT value FROM health_metrics WHERE kind = 'weight' ORDER BY at DESC LIMIT 1").get() as { value: number } | undefined;
  const plan = {
    daily_spend_q: fc.daily_spend_q,
    budget: panel.budget ? { name: panel.budget.name, pct: panel.budget.pct, over: panel.budget.over } : null,
    meds_today: items.filter((i) => i.kind === 'med').length,
    weight: lastWeight?.value ?? null,
  };

  // Ana ekranın dörd canlı kartı
  const slots = slotsFor(db, today);
  const nowHm = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Baku', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now);
  const left = slots.filter((s) => !s.taken);
  const nextSlot = left.find((s) => s.time >= nowHm) ?? left[0] ?? null;
  const medTaken = slots.length - left.length;
  const open = items.filter((i) => i.kind !== 'trip').length;
  const done = summary.tasks_done + summary.meetings_held + medTaken;
  const tripRow = trips
    .map((tr) => ({ tr, n: diffDays(today, tr.start_date) }))
    .filter(({ tr, n }) => n > 0 || today <= (tr.end_date ?? tr.start_date))
    .sort((a, b) => a.n - b.n)[0];
  const tiles = {
    day: { done, total: done + open },
    med: slots.length ? { taken: medTaken, total: slots.length, next: nextSlot?.time ?? null } : null,
    trip: tripRow ? { id: tripRow.tr.id, place: tripRow.tr.place, days: Math.max(0, tripRow.n), ongoing: tripRow.n <= 0, pack_done: tripRow.tr.pd, pack_total: tripRow.tr.pt } : null,
    spark: hasAccounts ? panel.forecast.points : null,
  };

  return {
    today,
    period,
    tiles,
    ritual: getRitual(db, today),
    plan,
    tomorrow: { items: tomorrow.slice(0, 5), total: tomorrow.length, carry },
    summary,
    note,
    items,
    money: hasAccounts ? { balance_q: fc.balance_q, end_balance_q: fc.end_balance_q, first_negative: fc.first_negative, safe_q: safeToday(db, now) } : null,
  };
}

export function buildFinancePanel(db: Db, now: Date) {
  const iso = now.toISOString();
  const month = bakuMonth(iso);
  const accounts = db.prepare('SELECT id, opening_balance_q FROM accounts').all() as { id: number; opening_balance_q: number }[];
  const txs = db.prepare('SELECT account_id, kind, amount_q, at, status, category_id, recurring_id FROM transactions').all() as (Tx & { account_id: number })[];
  const balance_q = accounts.reduce((s, a) => s + accountBalance(a.opening_balance_q, txs.filter((t) => t.account_id === a.id)), 0);
  const cur = monthSummary(txs, month);
  const prev = monthSummary(txs, addMonths(month, -1));
  const fc = buildForecast(db, now, 30);

  const budgets = db.prepare('SELECT b.category_id, b.limit_q, c.name FROM budgets b JOIN categories c ON c.id = b.category_id WHERE b.month = ?').all(month) as { category_id: number; limit_q: number; name: string }[];
  let budget: { name: string; pct: number; spent_q: number; limit_q: number; over: boolean } | null = null;
  for (const b of budgets) {
    const spent_q = txs.filter((t) => t.status === 'done' && t.kind === 'expense' && t.category_id === b.category_id && bakuMonth(t.at) === month).reduce((s, t) => s + t.amount_q, 0);
    const st = budgetStatus(b.limit_q, spent_q);
    if (!budget || st.pct > budget.pct) budget = { name: b.name, pct: st.pct, spent_q, limit_q: b.limit_q, over: st.over };
  }

  const debts = planInputs(db, now);
  let debt: { total_q: number; months: number | null; method: string } | null = null;
  if (debts.length) {
    const extra_q = Number(getSetting(db, SMART.planExtra) ?? 0) || 0;
    const method = getSetting(db, SMART.planMethod) === 'snowball' ? 'snowball' : 'avalanche';
    const plan = planDebts(debts, extra_q, method);
    debt = { total_q: debts.reduce((s, d) => s + d.remaining_q, 0), months: plan.months, method };
  }

  const next = fc.events.filter((e) => e.kind === 'expense' && e.date >= fc.today).sort((a, b) => a.date.localeCompare(b.date))[0] ?? null;
  const project = db.prepare(
    `SELECT p.name,
            COALESCE(SUM(CASE WHEN t.kind='income' AND t.status='done' THEN t.amount_q END),0) - COALESCE(SUM(CASE WHEN t.kind='expense' AND t.status='done' THEN t.amount_q END),0) AS profit_q
     FROM projects p JOIN transactions t ON t.project_id = p.id GROUP BY p.id ORDER BY profit_q DESC LIMIT 1`,
  ).get() as { name: string; profit_q: number } | undefined;

  return {
    balance_q,
    forecast: { points: fc.points.map((p) => p.balance_q), end_balance_q: fc.end_balance_q, first_negative: fc.first_negative },
    month: { income_q: cur.income_q, expense_q: cur.expense_q, prev_expense_q: prev.expense_q, change_pct: prev.expense_q > 0 ? Math.round(((cur.expense_q - prev.expense_q) / prev.expense_q) * 100) : null },
    budget,
    debt,
    next: next ? { date: next.date, label: next.label, amount_q: next.amount_q } : null,
    project: project ?? null,
  };
}

export function registerToday(app: FastifyInstance, db: Db, now: () => Date = () => new Date()): void {
  app.get('/api/today', async () => buildToday(db, now()));
  app.get('/api/finance/panel', async () => buildFinancePanel(db, now()));
}
