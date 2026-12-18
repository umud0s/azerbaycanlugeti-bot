import type { Db } from '../db/index.js';
import { addDays, bakuDay } from '../money/dates.js';
import { formatAmount } from '../money/amount.js';
import { bakuToIso } from '../work/recurrence.js';
import { occasionView, docView, habitsFor } from '../work/life.js';
import { quietDays, lastStep, followUpDraft, STALE_DAYS } from '../work/sales.js';
import { categoryLabel, payTypeLabel } from '../debts.js';
import { currentMode } from '../modes/index.js';
import { moreReminders } from '../modes/more.js';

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
  if (Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Baku', hour: '2-digit', hourCycle: 'h23' }).format(nowDate)) >= 10) salesReminders(db, today, out);
  tripReminders(db, today, now, out);
  lifeReminders(db, today, nowDate, out);
  modeReminders(db, today, nowDate, out);
  const sent = db.prepare('SELECT 1 FROM sent_notifications WHERE key = ?');
  return out.filter((r) => !sent.get(r.key));
}

export function markSent(db: Db, key: string): void {
  db.prepare('INSERT OR IGNORE INTO sent_notifications(key) VALUES(?)').run(key);
}

/** Cavab gözləyən təklif: sakitlik 3 gün və 7 gün olanda, cavab günü gələndə — hazır mesaj mətni ilə. */
function salesReminders(db: Db, today: string, out: Reminder[]): void {
  const rows = db.prepare(
    `SELECT p.id, p.title, p.sent_at, p.followed_at, p.created_at, p.decision_date, c.name AS who
     FROM proposals p LEFT JOIN contacts c ON c.id = p.contact_id WHERE p.status IN ('sent','talk')`,
  ).all() as { id: number; title: string; sent_at: string | null; followed_at: string | null; created_at: string; decision_date: string | null; who: string | null }[];
  for (const p of rows) {
    const q = quietDays(p, today);
    const base = lastStep(p);
    const who = p.who ? `${p.who} · ` : '';
    if (p.decision_date && p.decision_date <= today && today <= addDays(p.decision_date, 2)) {
      out.push({ key: `propdec:${p.id}:${p.decision_date}`, url: '/#teklifler', text: `Cavab günü: ${who}${p.title}\nBu gün müştəriyə yazmaq vaxtıdır.\n\n${followUpDraft(p.who, p.title, q)}` });
      continue;
    }
    const step = q >= 7 ? 7 : q >= STALE_DAYS ? STALE_DAYS : 0;
    if (step) out.push({ key: `propq:${p.id}:${base}:${step}`, url: '/#teklifler', text: `${q} gündür cavab yoxdur: ${who}${p.title}\nMüştəri soyumasın deyə yazın. Hazır mətn:\n\n${followUpDraft(p.who, p.title, q)}` });
  }
}

/** Səyahət: 3 gün qalmış hazır olmayan əşyalar, ərəfə günü və yola çıxış səhəri, vaxtı olan plan bəndindən 1 saat əvvəl. */
function tripReminders(db: Db, today: string, now: number, out: Reminder[]): void {
  const trips = db.prepare("SELECT id, place, start_date FROM trips WHERE start_date IS NOT NULL AND status != 'done'").all() as { id: number; place: string; start_date: string }[];
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Baku', hour: '2-digit', hourCycle: 'h23' }).format(new Date(now)));
  for (const t of trips) {
    const left = Math.round((Date.parse(`${t.start_date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
    const url = `/#seyahet/${t.id}`;
    const todo = (db.prepare("SELECT title FROM trip_items WHERE trip_id = ? AND kind = 'pack' AND done = 0 ORDER BY id").all(t.id) as { title: string }[]).map((x) => x.title);
    const list = todo.length ? `\nHazır deyil: ${todo.slice(0, 6).join(', ')}${todo.length > 6 ? ` və daha ${todo.length - 6}` : ''}` : '';
    if (left === 3 && hour >= 10 && todo.length) out.push({ key: `trip3:${t.id}:${t.start_date}`, url, text: `${t.place} səyahətinə 3 gün qalıb.${list}` });
    if (left === 1 && hour >= 18) out.push({ key: `trip1:${t.id}:${t.start_date}`, url, text: `Sabah yola çıxırsınız: ${t.place}.${todo.length ? list : '\nÇanta hazırdır.'}\nSənədləri və şarj cihazlarını son dəfə yoxlayın.` });
    if (left === 0 && hour >= 7 && hour < 14) out.push({ key: `trip0:${t.id}:${t.start_date}`, url, text: `Bu gün səyahət günüdür: ${t.place}. Yaxşı yol!${list}` });
    if (left >= -30 && left <= 30) {
      const plan = db.prepare("SELECT id, title, day, time FROM trip_items WHERE trip_id = ? AND kind = 'plan' AND done = 0 AND day = ? AND time IS NOT NULL").all(t.id, today) as { id: number; title: string; day: string; time: string }[];
      for (const it of plan) {
        const at = Date.parse(bakuToIso(it.day, it.time));
        if (!Number.isNaN(at) && now >= at - 60 * MIN && now <= at + 30 * MIN) out.push({ key: `tripitem:${it.id}:${it.day}:${it.time}`, url, text: `${t.place}: ${it.title}\nSaat ${it.time} · ${leftText(at - now)}` });
      }
    }
  }
}

/** Ad günü / ildönümü, sənəd müddəti və vərdiş seriyası. Səhər 09:00-dan sonra (vərdiş üçün axşam 20:00-dan sonra). */
function lifeReminders(db: Db, today: string, nowDate: Date, out: Reminder[]): void {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Baku', hour: '2-digit', hourCycle: 'h23' }).format(nowDate));
  if (hour >= 9) {
    const occ = db.prepare('SELECT id, title, kind, date, remind_days, note FROM occasions').all() as { id: number; title: string; kind: string; date: string; remind_days: number; note: string | null }[];
    for (const o of occ) {
      const v = occasionView(o.date, today);
      const what = o.kind === 'birthday' ? 'ad günü' : o.kind === 'anniversary' ? 'ildönümü' : 'xüsusi gün';
      const age = v.turns && o.kind === 'birthday' ? ` (${v.turns} yaş)` : v.turns && o.kind === 'anniversary' ? ` (${v.turns}-ci il)` : '';
      const idea = o.note ? `\nHədiyyə fikri: ${o.note}` : '';
      if (v.days_left === 0) out.push({ key: `occ:${o.id}:${v.next}:0`, url: '/#gunler', text: `Bu gün ${o.title} ${what}${age}. Təbrik etməyi unutmayın.${idea}` });
      else if (o.remind_days > 0 && v.days_left <= o.remind_days) out.push({ key: `occ:${o.id}:${v.next}:pre`, url: '/#gunler', text: `${v.days_left === 1 ? 'Sabah' : `${v.days_left} gün sonra`} ${o.title} ${what}${age}. Hədiyyə və ya zəng üçün vaxt var.${idea}` });
    }
  }
  if (hour >= 10) {
    const docs = db.prepare('SELECT id, title, expires_on, remind_days FROM documents').all() as { id: number; title: string; expires_on: string; remind_days: number }[];
    for (const d of docs) {
      const v = docView(d.expires_on, d.remind_days, today);
      // Yalnız ən son çatmış pillə: ilk xəbərdarlıq, sonra 7 gün, 1 gün, bitmə günü, bitib
      const step = v.days_left < 0 ? 'x' : v.days_left === 0 ? '0' : v.days_left <= 1 ? '1' : v.days_left <= 7 && d.remind_days > 7 ? '7' : v.days_left <= d.remind_days ? 'a' : '';
      if (!step) continue;
      const text = v.days_left < 0 ? `${d.title} müddəti ${-v.days_left} gün əvvəl bitib. Yeniləməyi təxirə salmayın.`
        : v.days_left === 0 ? `${d.title} müddəti bu gün bitir.`
        : `${d.title} müddətinin bitməsinə ${v.days_left} gün qalıb. Yeniləmək üçün vaxt var.`;
      out.push({ key: `doc:${d.id}:${d.expires_on}:${step}`, url: '/#senedler', text });
    }
  }
  if (hour >= 20) {
    const left = habitsFor(db, today, true).filter((h) => !h.done_today && h.streak >= 2);
    for (const h of left) out.push({ key: `habit:${h.id}:${today}`, url: '/#verdisler', text: `«${h.title}» seriyası ${h.streak} gündür davam edir. Bu gün hələ qeyd etməmisiniz, seriya qırılmasın.` });
  }
}

const daysTo = (a: string, b: string): number => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);

/** Peşə rejimi: yalnız seçilmiş rejimin xatırlatmaları gəlir (digər rejimin datası yerində qalır, amma səs-küy salmır). */
function modeReminders(db: Db, today: string, nowDate: Date, out: Reminder[]): void {
  const mode = currentMode(db);
  if (mode === 'normal') return;
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Baku', hour: '2-digit', hourCycle: 'h23' }).format(nowDate));
  moreReminders(db, mode, today, hour, bakuHm, out);
  if (mode === 'accountant' && hour >= 9) {
    const rows = db.prepare("SELECT d.id, d.title, d.due_on, d.remind_days, c.name client FROM acc_deadlines d LEFT JOIN acc_clients c ON c.id = d.client_id WHERE d.status = 'open'").all() as { id: number; title: string; due_on: string; remind_days: number; client: string | null }[];
    for (const d of rows) {
      const left = daysTo(today, d.due_on);
      const who = d.client ? ` (${d.client})` : '';
      const step = left < 0 ? 'x' : left === 0 ? '0' : left === 1 ? '1' : left <= d.remind_days ? 'a' : '';
      if (!step) continue;
      const text = left < 0 ? `Müddət ${-left} gün əvvəl keçib: ${d.title}${who}`
        : left === 0 ? `Bu gün son gündür: ${d.title}${who}`
        : `${left === 1 ? 'Sabah' : `${left} gün sonra`} son gün: ${d.title}${who}`;
      out.push({ key: `accdl:${d.id}:${d.due_on}:${step}`, url: '/#muddetler', text });
    }
  }
  if (mode === 'taxi' && hour >= 9) {
    const rows = db.prepare('SELECT id, title, due_on, remind_days FROM taxi_services').all() as { id: number; title: string; due_on: string; remind_days: number }[];
    for (const s of rows) {
      const left = daysTo(today, s.due_on);
      const step = left < 0 ? 'x' : left === 0 ? '0' : left <= s.remind_days ? 'a' : '';
      if (!step) continue;
      out.push({ key: `taxisvc:${s.id}:${s.due_on}:${step}`, url: '/#mashin', text: left < 0 ? `${s.title}: vaxtı ${-left} gün əvvəl keçib.` : left === 0 ? `${s.title}: bu gündür.` : `${s.title}: ${left} gün qalıb.` });
    }
  }
  if (mode === 'doctor' && hour >= 8) {
    const rows = db.prepare("SELECT v.id, v.at, v.reason, p.name patient FROM doc_visits v LEFT JOIN doc_patients p ON p.id = v.patient_id WHERE v.status = 'scheduled' ORDER BY v.at").all() as { id: number; at: string; reason: string | null; patient: string | null }[];
    const todays = rows.filter((v) => bakuDay(v.at) === today);
    if (todays.length) out.push({ key: `docday:${today}`, url: '/#qebullar', text: `Bu gün ${todays.length} qəbul var:\n${todays.map((v) => `${bakuHm(v.at)} ${v.patient ?? 'Pasiyent'}${v.reason ? ` · ${v.reason}` : ''}`).join('\n')}` });
    const fu = db.prepare('SELECT v.id, v.follow_up_on f, p.name patient FROM doc_visits v LEFT JOIN doc_patients p ON p.id = v.patient_id WHERE v.follow_up_on = ?').all(today) as { id: number; f: string; patient: string | null }[];
    for (const v of fu) out.push({ key: `docfu:${v.id}:${v.f}`, url: '/#qebullar', text: `Təkrar baxış günü: ${v.patient ?? 'Pasiyent'}` });
  }
}
