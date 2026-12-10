import type { Db } from '../db/index.js';
import { addDays, bakuDay } from '../money/dates.js';
import { formatAmount } from '../money/amount.js';
import { bakuToIso } from '../work/recurrence.js';
import { categoryLabel, payTypeLabel } from '../debts.js';

/** `url`: bildirişə toxunanda açılacaq ünvan; `med`: bildirişdən birbaşa «Qəbul etdim» demək üçün. */
export type Reminder = { key: string; text: string; url?: string; med?: { id: number; time: string; day: string } };

const MIN = 60_000;
/** Vaxtı keçəndən sonra bu qədər müddət ərzində xatırlatma hələ də göndərilir (server dayanıbsa). */
const GRACE_MS = 6 * 60 * MIN;
const MEETING_LEAD_MIN = 30;
const MED_GRACE_MS = 2 * 60 * MIN;

const hm = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Baku', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
export const bakuHm = (iso: string): string => hm.format(new Date(iso));

function leftText(ms: number): string {
  const min = Math.round(ms / MIN);
  if (min <= 0) return 'vaxtı çatıb';
  if (min < 60) return `${min} dəqiqə qalıb`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m === 0 ? `${h} saat qalıb` : `${h} saat ${m} dəqiqə qalıb`;
}

type Row = { id: number; title: string; at: string; before: number | null };

function collect(rows: Row[], kind: string, label: string, now: number, defaultBefore: number | null, out: Reminder[]): void {
  for (const r of rows) {
    const at = Date.parse(r.at);
    if (Number.isNaN(at)) continue;
    const lead = (r.before ?? defaultBefore ?? 0) * MIN;
    if (now < at - lead || now > at + GRACE_MS) continue;
    out.push({
      key: `${kind}:${r.id}:${r.at}:${r.before ?? ''}`,
      text: `${label}: ${r.title}\nSaat ${bakuHm(r.at)} · ${leftText(at - now)}`,
    });
  }
}

/** Növbəti ödənişin məbləği: taksit (qalıqdan çox olmamaqla); ümumi məbləği olmayan öhdəlikdə sadəcə taksit. */
export function owedNow(d: { installment_q: number | null; left_q: number | null }): number {
  if (d.left_q === null) return d.installment_q ?? 0;
  return Math.min(d.installment_q ?? d.left_q, d.left_q);
}

/** Ödənişdən 1 gün əvvəl, Bakı vaxtı ilə səhər 09:00 (= 05:00 UTC); ödəniş günü gecə yarısına qədər hələ də göndərilir. */
function dayBefore(kind: string, id: number, due: string, text: (when: string) => string, now: number, out: Reminder[]): void {
  const start = Date.parse(`${addDays(due, -1)}T05:00:00Z`);
  const end = Date.parse(`${due}T20:00:00Z`);
  if (Number.isNaN(start) || now < start || now >= end) return;
  const today = bakuDay(new Date(now).toISOString());
  out.push({ key: `${kind}:${id}:${due}`, text: text(today === due ? 'Bu gün' : 'Sabah') });
}

/** Vaxtı gəlmiş, hələ göndərilməmiş xatırlatmalar. Göndərilənlərin qeydi çağıran tərəfdədir. */
export function dueReminders(db: Db, nowDate: Date): Reminder[] {
  const now = nowDate.getTime();
  const out: Reminder[] = [];
  const tasks = db.prepare(
    "SELECT id, title, due_at AS at, remind_before_min AS before FROM tasks WHERE due_at IS NOT NULL AND status NOT IN ('done')",
  ).all() as Row[];
  collect(tasks, 'task', 'Tapşırıq', now, null, out);
  const meetings = db.prepare(
    "SELECT id, topic AS title, at, NULL AS before FROM meetings WHERE at IS NOT NULL AND status = 'planned'",
  ).all() as Row[];
  collect(meetings, 'meeting', 'Görüş', now, MEETING_LEAD_MIN, out);
  const health = db.prepare(
    "SELECT id, title, at, remind_before_min AS before FROM health_entries WHERE at IS NOT NULL AND status = 'planned'",
  ).all() as Row[];
  collect(health, 'health', 'Sağlamlıq', now, null, out);
  // Dərman: hər qəbul vaxtı üçün ayrıca. Əvvəlcədən xəbərdarlıq (varsa), vaxtında xatırlatma, qəbul edilməyibsə 15 və 45 dəqiqə sonra təkrar.
  const today = bakuDay(nowDate.toISOString());
  const meds = db.prepare('SELECT id, name, dose, times, start_date, end_date, remind_before_min AS lead FROM medications WHERE active = 1 AND remind = 1').all() as { id: number; name: string; dose: string | null; times: string; start_date: string | null; end_date: string | null; lead: number }[];
  const taken = new Set((db.prepare('SELECT med_id, time FROM med_intakes WHERE day = ?').all(today) as { med_id: number; time: string }[]).map((r) => `${r.med_id}|${r.time}`));
  for (const m of meds) {
    if ((m.start_date && today < m.start_date) || (m.end_date && today > m.end_date)) continue;
    const what = `${m.name}${m.dose ? ` · ${m.dose}` : ''}`;
    for (const t of m.times.split(',').map((x) => x.trim()).filter(Boolean)) {
      if (taken.has(`${m.id}|${t}`)) continue;
      const at = Date.parse(bakuToIso(today, t));
      if (Number.isNaN(at)) continue;
      const base = { url: '/#dermanlar', med: { id: m.id, time: t, day: today } };
      if (m.lead > 0 && now >= at - m.lead * MIN && now < at) out.push({ ...base, key: `medpre:${m.id}:${today}:${t}`, text: `${m.lead} dəqiqədən sonra dərman vaxtı: ${what}\nSaat ${t}` });
      if (now >= at && now <= at + MED_GRACE_MS) out.push({ ...base, key: `med:${m.id}:${today}:${t}`, text: `Dərman vaxtı: ${what}\nSaat ${t}` });
      // Yalnız ən son çatmış təkrar göndərilir (server dayanıbsa bir neçəsi birdən getməsin).
      const nag = now >= at + 45 * MIN ? 2 : now >= at + 15 * MIN ? 1 : 0;
      if (nag && now <= at + MED_GRACE_MS) out.push({ ...base, key: `medre:${m.id}:${today}:${t}:${nag}`, text: `Dərmanı qəbul etdiniz? ${what}\nSaat ${t}. Qəbul etmisinizsə, tətbiqdə «Qəbul etdim» düyməsinə toxunun.` });
    }
  }
  const debts = db.prepare(
    `SELECT d.id, d.person, d.direction, d.category, d.pay_type, d.due_date, d.installment_q,
            d.principal_q - COALESCE((SELECT SUM(amount_q) FROM debt_payments p WHERE p.debt_id = d.id), 0) AS left_q /* ümumi məbləğ yoxdursa NULL */
     FROM debts d WHERE d.due_date IS NOT NULL`,
  ).all() as { id: number; person: string; direction: string; category: string; pay_type: string; due_date: string; installment_q: number | null; left_q: number | null }[];
  for (const d of debts.filter((x) => x.left_q === null || x.left_q > 0)) {
    const amount = formatAmount(owedNow(d));
    const info = `${categoryLabel(d.category)} · ${payTypeLabel(d.pay_type)}`;
    dayBefore('debt', d.id, d.due_date, (when) => (d.direction === 'i_owe'
      ? `${when} ödəniş günüdür: ${d.person}\n${amount} · ${info}`
      : `${when} ${d.person} sizə ödəniş etməlidir\n${amount} · ${info}`), now, out);
  }
  const bills = db.prepare("SELECT id, service, amount_q, due_date FROM bills WHERE status IN ('waiting','late') AND due_date IS NOT NULL").all() as { id: number; service: string; amount_q: number; due_date: string }[];
  for (const b of bills) dayBefore('bill', b.id, b.due_date, (when) => `${when} kommunal ödəniş günüdür: ${b.service}\n${formatAmount(b.amount_q)}`, now, out);
  // Müştəri: uzun müddətdir əlaqə yoxdursa, bir dəfə (hər «son əlaqə» tarixi üçün) xatırlat; səhər 10:00-dan sonra.
  if (Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Baku', hour: '2-digit', hourCycle: 'h23' }).format(nowDate)) >= 10) {
    const cs = db.prepare('SELECT id, name, last_contact, remind_days, created_at FROM contacts WHERE remind_days > 0').all() as { id: number; name: string; last_contact: string | null; remind_days: number; created_at: string }[];
    for (const c of cs) {
      const base = c.last_contact ?? bakuDay(c.created_at);
      const since = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${base}T00:00:00Z`)) / 86_400_000);
      if (since >= c.remind_days) out.push({ key: `contact:${c.id}:${base}`, text: `${c.name} ilə ${since} gündür əlaqə yoxdur.\nBir mesaj yazmaq və ya zəng etmək vaxtıdır.` });
    }
  }
  const sent = db.prepare('SELECT 1 FROM sent_notifications WHERE key = ?');
  return out.filter((r) => !sent.get(r.key));
}

export function markSent(db: Db, key: string): void {
  db.prepare('INSERT OR IGNORE INTO sent_notifications(key) VALUES(?)').run(key);
}
