import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../db/index.js';
import { registerCrud, text, reqText, moneyQ, type ResourceSpec } from '../routes/crud.js';
import { getSetting, setSetting } from '../telegram/store.js';
import { bakuDay, addDays, addMonths, dueDayFor } from '../money/dates.js';
import { moreSpecs, moreSummary, registerMore } from './more.js';

/** Rejimlər: «normal» hamının əsas rejimidir, qalanları peşəyə görədir. Yeni rejim əlavə etmək üçün yalnız bu siyahı və öz cədvəlləri lazımdır. */
export const MODES = ['normal', 'taxi', 'accountant', 'doctor', 'barber', 'smm', 'photographer'] as const;
export type Mode = (typeof MODES)[number];
const MODE_KEY = 'app_mode';

export function currentMode(db: Db): Mode {
  const v = getSetting(db, MODE_KEY);
  return (MODES as readonly string[]).includes(v ?? '') ? (v as Mode) : 'normal';
}

const optText = text().nullish();
const dateText = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const isoText = z.string().refine((v) => !Number.isNaN(Date.parse(v)));
const refId = z.number().int().positive().nullish();
const daysBetween = (a: string, b: string): number => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);

/** Müddət «bitdi» olanda təkrarlanırsa, bağlanmır: növbəti tarixə keçir. */
export function nextDeadline(due: string, repeat: string): string | null {
  const step = repeat === 'monthly' ? 1 : repeat === 'quarterly' ? 3 : repeat === 'yearly' ? 12 : 0;
  if (!step) return null;
  return dueDayFor(addMonths(due.slice(0, 7), step), Number(due.slice(8, 10)));
}

const makeSpecs = (db: Db, now: () => Date): ResourceSpec[] => [
  {
    path: 'taxi/earnings', table: 'taxi_earnings', searchFields: ['platform', 'note'], orderBy: 'day DESC, id DESC',
    create: z.object({ day: dateText, platform: optText, amount_q: moneyQ, trips: z.number().int().min(0).max(1000).nullish(), km: z.number().int().min(0).max(5000).nullish(), note: optText }),
    prepare: (data) => ({ data: data.trips === null ? { ...data, trips: 0 } : data }),
  },
  {
    path: 'taxi/costs', table: 'taxi_costs', searchFields: ['note', 'kind'], orderBy: 'day DESC, id DESC',
    create: z.object({ day: dateText, kind: z.enum(['fuel', 'wash', 'repair', 'fine', 'commission', 'other']).optional(), amount_q: moneyQ, note: optText }),
  },
  {
    path: 'taxi/services', table: 'taxi_services', searchFields: ['title', 'note'], orderBy: 'due_on ASC',
    create: z.object({ title: reqText(), due_on: dateText, remind_days: z.number().int().min(0).max(120).optional(), note: optText }),
    decorate: (s) => ({ ...s, days_left: daysBetween(bakuDay(now().toISOString()), String(s.due_on)) }),
  },
  {
    path: 'acc/clients', table: 'acc_clients', searchFields: ['name', 'tax_id', 'phone', 'note'], orderBy: 'active DESC, name COLLATE NOCASE',
    create: z.object({ name: reqText(), tax_id: optText, phone: optText, monthly_fee_q: moneyQ.nullish(), note: optText, active: z.number().int().min(0).max(1).optional() }),
    decorate: (c) => {
      const open = db.prepare("SELECT COUNT(*) n FROM acc_deadlines WHERE client_id = ? AND status = 'open'").get(c.id as number) as { n: number };
      const debt = db.prepare('SELECT COALESCE(SUM(amount_q),0) s FROM acc_fees WHERE client_id = ? AND paid_on IS NULL').get(c.id as number) as { s: number };
      return { ...c, open_deadlines: open.n, unpaid_q: debt.s };
    },
    beforeDelete: (id) => { db.prepare('DELETE FROM acc_fees WHERE client_id = ?').run(id); return null; },
  },
  {
    path: 'acc/deadlines', table: 'acc_deadlines', searchFields: ['title', 'note'], orderBy: "status ASC, due_on ASC",
    create: z.object({
      client_id: refId, title: reqText(), due_on: dateText, status: z.enum(['open', 'done']).optional(),
      repeat: z.enum(['none', 'monthly', 'quarterly', 'yearly']).optional(), remind_days: z.number().int().min(0).max(60).optional(), note: optText,
    }),
    decorate: (d) => {
      const client = d.client_id ? (db.prepare('SELECT name FROM acc_clients WHERE id = ?').get(d.client_id as number) as { name: string } | undefined) : undefined;
      return { ...d, client_name: client?.name ?? null, days_left: daysBetween(bakuDay(now().toISOString()), String(d.due_on)) };
    },
    prepare: (data, existing) => {
      const repeat = String(data.repeat ?? existing?.repeat ?? 'none');
      const due = String(data.due_on ?? existing?.due_on ?? '');
      if (data.status === 'done' && repeat !== 'none') {
        const next = nextDeadline(due, repeat);
        if (next) return { data: { ...data, due_on: next, status: 'open' } };
      }
      return { data };
    },
  },
  {
    path: 'acc/fees', table: 'acc_fees', searchFields: ['month', 'note'], orderBy: 'month DESC, id DESC',
    create: z.object({ client_id: z.number().int().positive(), month: z.string().regex(/^\d{4}-\d{2}$/), amount_q: moneyQ, paid_on: dateText.nullish(), note: optText }),
    decorate: (f) => {
      const c = db.prepare('SELECT name FROM acc_clients WHERE id = ?').get(f.client_id as number) as { name: string } | undefined;
      return { ...f, client_name: c?.name ?? null };
    },
  },
  {
    path: 'doc/patients', table: 'doc_patients', searchFields: ['name', 'phone', 'note'], orderBy: 'name COLLATE NOCASE',
    create: z.object({ name: reqText(), phone: optText, birth_date: dateText.nullish(), note: optText }),
    decorate: (p) => {
      const v = db.prepare("SELECT COUNT(*) n, MAX(at) last FROM doc_visits WHERE patient_id = ? AND status = 'done'").get(p.id as number) as { n: number; last: string | null };
      return { ...p, visits: v.n, last_visit: v.last ? bakuDay(v.last) : null };
    },
  },
  {
    path: 'doc/visits', table: 'doc_visits', searchFields: ['reason', 'note'], orderBy: 'at DESC',
    create: z.object({
      patient_id: refId, at: isoText, reason: optText, fee_q: moneyQ.nullish(), paid: z.number().int().min(0).max(1).optional(),
      status: z.enum(['scheduled', 'done', 'cancelled', 'no_show']).optional(), follow_up_on: dateText.nullish(), note: optText,
    }),
    decorate: (v) => {
      const p = v.patient_id ? (db.prepare('SELECT name FROM doc_patients WHERE id = ?').get(v.patient_id as number) as { name: string } | undefined) : undefined;
      return { ...v, patient_name: p?.name ?? null, day: bakuDay(String(v.at)) };
    },
  },
];

type Tile = { id: string; q?: number; n?: number; alert?: boolean };
type Item = { kind: string; id: number; title: string; sub: string; at: string; late?: boolean };
export type ModeSummary = { mode: Mode; tiles: Tile[]; items: Item[] };

export function modeSummary(db: Db, nowDate: Date): ModeSummary {
  const mode = currentMode(db);
  const today = bakuDay(nowDate.toISOString());
  const month = today.slice(0, 7);
  const sum = (sql: string, ...a: unknown[]): number => (db.prepare(sql).get(...(a as never[])) as { s: number }).s;
  if (mode === 'taxi') {
    const inc = sum('SELECT COALESCE(SUM(amount_q),0) s FROM taxi_earnings WHERE day = ?', today);
    const cost = sum('SELECT COALESCE(SUM(amount_q),0) s FROM taxi_costs WHERE day = ?', today);
    const trips = sum('SELECT COALESCE(SUM(trips),0) s FROM taxi_earnings WHERE day = ?', today);
    const mInc = sum("SELECT COALESCE(SUM(amount_q),0) s FROM taxi_earnings WHERE substr(day,1,7) = ?", month);
    const mCost = sum("SELECT COALESCE(SUM(amount_q),0) s FROM taxi_costs WHERE substr(day,1,7) = ?", month);
    const svc = db.prepare('SELECT id, title, due_on, remind_days FROM taxi_services ORDER BY due_on').all() as { id: number; title: string; due_on: string; remind_days: number }[];
    const soon = svc.filter((s) => daysBetween(today, s.due_on) <= s.remind_days);
    return {
      mode,
      tiles: [{ id: 'income_today', q: inc }, { id: 'costs_today', q: cost }, { id: 'net_today', q: inc - cost }, { id: 'trips_today', n: trips }, { id: 'net_month', q: mInc - mCost }],
      items: soon.map((s) => ({ kind: 'service', id: s.id, title: s.title, sub: s.due_on, at: s.due_on, late: s.due_on < today })),
    };
  }
  if (mode === 'accountant') {
    const open = db.prepare("SELECT d.id, d.title, d.due_on, c.name client FROM acc_deadlines d LEFT JOIN acc_clients c ON c.id = d.client_id WHERE d.status = 'open' ORDER BY d.due_on").all() as { id: number; title: string; due_on: string; client: string | null }[];
    const late = open.filter((d) => d.due_on < today);
    const week = open.filter((d) => d.due_on >= today && d.due_on <= addDays(today, 7));
    const unpaid = sum('SELECT COALESCE(SUM(amount_q),0) s FROM acc_fees WHERE paid_on IS NULL');
    const clients = sum('SELECT COUNT(*) s FROM acc_clients WHERE active = 1');
    return {
      mode,
      tiles: [{ id: 'overdue', n: late.length, alert: late.length > 0 }, { id: 'this_week', n: week.length }, { id: 'unpaid_fees', q: unpaid, alert: unpaid > 0 }, { id: 'clients', n: clients }],
      items: [...late, ...week].map((d) => ({ kind: 'deadline', id: d.id, title: d.title, sub: d.client ?? '', at: d.due_on, late: d.due_on < today })),
    };
  }
  if (mode === 'doctor') {
    const visits = db.prepare("SELECT v.id, v.at, v.reason, v.status, p.name patient FROM doc_visits v LEFT JOIN doc_patients p ON p.id = v.patient_id ORDER BY v.at").all() as { id: number; at: string; reason: string | null; status: string; patient: string | null }[];
    const todays = visits.filter((v) => bakuDay(v.at) === today && v.status !== 'cancelled');
    const earned = sum("SELECT COALESCE(SUM(fee_q),0) s FROM doc_visits WHERE status = 'done' AND paid = 1 AND substr(at,1,7) = ?", month);
    const unpaid = sum("SELECT COALESCE(SUM(fee_q),0) s FROM doc_visits WHERE status = 'done' AND paid = 0 AND fee_q IS NOT NULL");
    const follow = sum('SELECT COUNT(*) s FROM doc_visits WHERE follow_up_on IS NOT NULL AND follow_up_on <= ?', addDays(today, 7)) ;
    return {
      mode,
      tiles: [{ id: 'visits_today', n: todays.length }, { id: 'income_month', q: earned }, { id: 'unpaid', q: unpaid, alert: unpaid > 0 }, { id: 'follow_ups', n: follow }],
      items: todays.map((v) => ({ kind: 'visit', id: v.id, title: v.patient ?? 'Pasiyent', sub: v.reason ?? '', at: v.at })),
    };
  }
  const more = moreSummary(db, mode, today);
  return { mode, tiles: more?.tiles ?? [], items: more?.items ?? [] };
}

export function registerModes(app: FastifyInstance, db: Db, now: () => Date = () => new Date()): void {
  for (const s of makeSpecs(db, now)) registerCrud(app, db, s);
  registerMore(app, db, now);

  app.get('/api/mode', async () => ({ mode: currentMode(db), modes: MODES }));
  /** Rejim yalnız göstərilən bölmələri dəyişir. Heç bir məlumat silinmir: hər rejimin öz cədvəli var. */
  app.put('/api/mode', async (req, reply) => {
    const body = z.object({ mode: z.enum(MODES) }).safeParse(req.body ?? {});
    if (!body.success) return reply.code(400).send({ error: 'VALIDATION' });
    setSetting(db, MODE_KEY, body.data.mode);
    return { mode: body.data.mode, modes: MODES };
  });
  app.get('/api/mode/summary', async () => modeSummary(db, now()));

  /** Mühasib: aktiv müştərilərin aylıq haqqını bir kliklə yazır (olanı təkrar yazmır). */
  app.post('/api/acc/fees/generate', async (req, reply) => {
    const body = z.object({ month: z.string().regex(/^\d{4}-\d{2}$/).optional() }).safeParse(req.body ?? {});
    if (!body.success) return reply.code(400).send({ error: 'VALIDATION' });
    const month = body.data.month ?? bakuDay(now().toISOString()).slice(0, 7);
    const r = db.prepare(
      "INSERT OR IGNORE INTO acc_fees(client_id, month, amount_q) SELECT id, ?, monthly_fee_q FROM acc_clients WHERE active = 1 AND monthly_fee_q IS NOT NULL",
    ).run(month);
    return { month, created: r.changes };
  });
  app.post('/api/acc/fees/:id/pay', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const r = db.prepare("UPDATE acc_fees SET paid_on = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").run(bakuDay(now().toISOString()), id);
    return r.changes ? { ok: true } : reply.code(404).send({ error: 'NOT_FOUND' });
  });

  /** Həkim: aylar üzrə gəlir (ödənilmiş qəbullar) və ödənilməmiş qalıq. */
  app.get('/api/doc/income', async () => db.prepare(
    `SELECT substr(at,1,7) month, COUNT(*) visits,
            COALESCE(SUM(CASE WHEN paid = 1 THEN fee_q END),0) paid_q,
            COALESCE(SUM(CASE WHEN paid = 0 THEN fee_q END),0) unpaid_q
     FROM doc_visits WHERE status = 'done' GROUP BY substr(at,1,7) ORDER BY month DESC LIMIT 24`,
  ).all());

  /** Taksi: günlər üzrə xalis qazanc (son 31 gün). */
  app.get('/api/taxi/days', async () => db.prepare(
    `SELECT day, SUM(inc) income_q, SUM(cost) cost_q, SUM(trips) trips FROM (
       SELECT day, amount_q inc, 0 cost, trips FROM taxi_earnings
       UNION ALL SELECT day, 0, amount_q, 0 FROM taxi_costs
     ) GROUP BY day ORDER BY day DESC LIMIT 31`,
  ).all());
}
