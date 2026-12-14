import { quietDays, followUpDraft } from '../work/sales.js';
import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../db/index.js';
import { registerCrud, text, reqText, moneyQ, type ResourceSpec } from './crud.js';
import { nextOccurrence } from '../work/recurrence.js';
import { findConflicts, buildCalendar } from '../work/calendar.js';
import { bakuDay, addDays } from '../money/dates.js';
import { isOpen, weighted } from '../finance/pipeline.js';
import { occasionView, docView, habitsFor } from '../work/life.js';

const optText = text().nullish();
const pct = z.number().int().min(0).max(100);

const dateText = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const isoText = z.string().refine((v) => !Number.isNaN(Date.parse(v)));
const refId = z.number().int().positive().nullish();
const repeatEnum = z.enum(['daily', 'weekly', 'monthly']);

const makeSpecs = (db: Db, now: () => Date): ResourceSpec[] => [
  {
    path: 'tasks', table: 'tasks', searchFields: ['title', 'assignee', 'form'], orderBy: 'id DESC',
    create: z.object({
      title: reqText(), due_at: optText, assignee: optText, form: optText,
      status: z.enum(['planned', 'doing', 'waiting', 'done', 'late']).optional(),
      remind_before_min: z.number().int().min(0).max(100000).nullish(), repeat: repeatEnum.nullish(),
      contact_id: refId, project_id: refId,
    }),
    /** Təkrarlanan tapşırıq «bitib» olanda bağlanmır: növbəti vaxta keçir. Tarixsiz təkrar mənasızdır. */
    prepare: (data, existing) => {
      const repeat = (data.repeat === undefined ? existing?.repeat : data.repeat) as string | null | undefined;
      const due = (data.due_at === undefined ? existing?.due_at : data.due_at) as string | null | undefined;
      if (repeat && !due) return { error: 'REPEAT_NEEDS_DATE' };
      if (repeat && data.status === 'done') {
        return { data: { ...data, due_at: nextOccurrence(due!, repeat as 'daily' | 'weekly' | 'monthly', now()), status: 'planned' } };
      }
      return { data };
    },
  },
  {
    path: 'meetings', table: 'meetings', searchFields: ['topic', 'with_whom', 'place', 'result'], orderBy: 'id DESC',
    create: z.object({
      topic: reqText(), at: optText, with_whom: optText, place: optText,
      status: z.enum(['planned', 'held', 'cancelled']).optional(), result: optText,
      duration_min: z.number().int().min(5).max(1440).optional(), contact_id: refId,
    }),
    /** Müştəri ilə görüş keçirilibsə, «son əlaqə» tarixi avtomatik yenilənir. */
    after: (m) => {
      if (m.status === 'held' && m.contact_id && m.at) {
        db.prepare('UPDATE contacts SET last_contact = ?, updated_at = strftime(\'%Y-%m-%dT%H:%M:%fZ\',\'now\') WHERE id = ? AND (last_contact IS NULL OR last_contact < ?)').run(bakuDay(m.at as string), m.contact_id as number, bakuDay(m.at as string));
      }
    },
  },
  {
    path: 'contacts', table: 'contacts', searchFields: ['name', 'phone', 'company', 'note'], orderBy: 'id DESC',
    create: z.object({
      name: reqText(), phone: optText, company: optText, note: optText,
      last_contact: dateText.nullish(), remind_days: z.number().int().min(0).max(365).optional(),
    }),
    decorate: (c) => {
      const one = (sql: string) => db.prepare(sql).get(c.id) as { n: number };
      const today = bakuDay(now().toISOString());
      const since = c.last_contact ? Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${c.last_contact}T00:00:00Z`)) / 86_400_000) : null;
      return {
        ...c, days_since: since,
        overdue: (c.remind_days as number) > 0 && (since === null ? false : since >= (c.remind_days as number)),
        meetings_n: one('SELECT COUNT(*) AS n FROM meetings WHERE contact_id = ?').n,
        open_tasks_n: one("SELECT COUNT(*) AS n FROM tasks WHERE contact_id = ? AND status != 'done'").n,
        paid_q: (db.prepare("SELECT COALESCE(SUM(amount_q),0) AS n FROM transactions WHERE contact_id = ? AND kind = 'income' AND status = 'done'").get(c.id) as { n: number }).n,
      };
    },
  },
  {
    path: 'proposals', table: 'proposals', searchFields: ['title', 'note'], orderBy: 'id DESC',
    create: z.object({
      title: reqText(), contact_id: refId, amount_q: moneyQ,
      status: z.enum(['sent', 'talk', 'won', 'lost']).optional(),
      sent_at: dateText.nullish(), decision_date: dateText.nullish(), followed_at: dateText.nullish(),
      lost_reason: z.enum(['budget', 'timing', 'silence', 'fit', 'other']).nullish(), note: optText,
    }),
    /** Yeni təklifin göndərilmə tarixi bu gündür; bağlananda bağlanma tarixi yazılır, açılanda silinir. */
    prepare: (data, existing) => {
      const out = { ...data };
      const today = bakuDay(now().toISOString());
      if (!existing && !out.sent_at) out.sent_at = today;
      if (out.status !== undefined && out.status !== existing?.status) {
        const closing = out.status === 'won' || out.status === 'lost';
        out.closed_at = closing ? today : null;
        if (out.status !== 'lost') out.lost_reason = null;
      }
      return { data: out };
    },
    decorate: (p) => {
      const today = bakuDay(now().toISOString());
      const open = isOpen(p.status as string);
      const c = p.contact_id ? db.prepare('SELECT name FROM contacts WHERE id = ?').get(p.contact_id) as { name: string } | undefined : undefined;
      // Bu müştəriyə əvvəl hansı qiymət deyilib: ən son qazanılmış təklif, yoxdursa ən son daxil olmuş ödəniş.
      let last_price_q: number | null = null;
      if (p.contact_id) {
        const w = db.prepare("SELECT amount_q FROM proposals WHERE contact_id = ? AND status = 'won' AND id != ? ORDER BY closed_at DESC, id DESC LIMIT 1").get(p.contact_id, p.id) as { amount_q: number } | undefined;
        const i = db.prepare("SELECT amount_q FROM transactions WHERE contact_id = ? AND kind = 'income' AND status = 'done' ORDER BY at DESC LIMIT 1").get(p.contact_id) as { amount_q: number } | undefined;
        last_price_q = w?.amount_q ?? i?.amount_q ?? null;
      }
      const dd = p.decision_date as string | null;
      const days_to_decision = open && dd ? Math.round((Date.parse(`${dd}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000) : null;
      return {
        ...p, contact_name: c?.name ?? null, weighted_q: open ? weighted(p.status as string, p.amount_q as number) : 0,
        days_to_decision, overdue: days_to_decision !== null && days_to_decision < 0, last_price_q,
        quiet_days: open ? quietDays(p as never, today) : 0,
        draft: open ? followUpDraft(c?.name ?? null, p.title as string, quietDays(p as never, today)) : null,
      };
    },
  },
  {
    path: 'projects', table: 'projects', searchFields: ['name', 'kind'], orderBy: 'id DESC',
    create: z.object({
      name: reqText(), kind: optText, status: z.enum(['active', 'waiting', 'done']).optional(),
      progress: pct.optional(), due_date: optText, budget_q: moneyQ.nullish(),
    }),
    /** Layihəyə bağlı gəlir/xərc (yalnız həyata keçmiş əməliyyatlar). */
    decorate: (p) => {
      const r = db.prepare(
        "SELECT COALESCE(SUM(CASE WHEN kind = 'income' THEN amount_q END), 0) AS inc, COALESCE(SUM(CASE WHEN kind = 'expense' THEN amount_q END), 0) AS exp FROM transactions WHERE project_id = ? AND status = 'done'",
      ).get(p.id) as { inc: number; exp: number };
      return { ...p, income_q: r.inc, expense_q: r.exp, profit_q: r.inc - r.exp };
    },
    /** Layihə silinəndə əməliyyatlar qalır, sadəcə layihədən ayrılır. */
    beforeDelete: (id) => { db.prepare('UPDATE transactions SET project_id = NULL WHERE project_id = ?').run(id); return null; },
  },
  {
    path: 'medications', table: 'medications', searchFields: ['name', 'dose'], orderBy: 'active DESC, id DESC',
    create: z.object({
      name: reqText(), dose: optText, times: z.string().trim().min(1).max(100),
      start_date: dateText.nullish(), end_date: dateText.nullish(), active: z.number().int().min(0).max(1).optional(),
      remind: z.number().int().min(0).max(1).optional(), remind_before_min: z.number().int().min(0).max(120).optional(),
    }),
    prepare: (data) => {
      if (data.times !== undefined) {
        const parts = String(data.times).split(/[,;\s]+/).filter(Boolean);
        const ok = parts.map((x) => /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(x)).every(Boolean);
        if (!parts.length || !ok) return { error: 'BAD_TIMES' };
        data = { ...data, times: [...new Set(parts.map((x) => x.padStart(5, '0')))].sort().join(', ') };
      }
      return { data };
    },
  },
  {
    path: 'health-metrics', table: 'health_metrics', searchFields: ['kind'], orderBy: 'id DESC',
    create: z.object({ kind: z.enum(['weight', 'pulse']), value: z.number().positive(), at: isoText }),
    prepare: (data, existing) => {
      const kind = (data.kind ?? existing?.kind) as string;
      const value = (data.value ?? existing?.value) as number;
      const [lo, hi] = kind === 'weight' ? [20, 400] : [20, 250];
      if (value < lo || value > hi) return { error: 'VALUE_RANGE' };
      return { data };
    },
  },
  {
    path: 'health-entries', table: 'health_entries', searchFields: ['title', 'kind'], orderBy: 'id DESC',
    create: z.object({
      title: reqText(), kind: optText, at: optText,
      status: z.enum(['planned', 'done', 'waiting']).optional(), remind_before_min: z.number().int().min(0).max(100000).nullish(),
    }),
  },
  {
    path: 'movies', table: 'movies', searchFields: ['title', 'genre'], orderBy: 'id DESC',
    create: z.object({
      title: reqText(), genre: optText, year: z.number().int().min(1888).max(2100).nullish(),
      runtime_min: z.number().int().min(1).max(1000).nullish(), where_to_watch: optText, with_whom: optText,
      status: z.enum(['to_watch', 'watched']).optional(), rating: z.number().int().min(1).max(10).nullish(),
    }),
  },
  {
    path: 'home-ideas', table: 'home_ideas', searchFields: ['title', 'room'], orderBy: 'id DESC',
    create: z.object({
      title: reqText(), room: optText, est_price_q: moneyQ.nullish(),
      priority: z.enum(['high', 'medium', 'low']).optional(), status: z.enum(['idea', 'planned', 'done']).optional(),
    }),
  },
  {
    path: 'occasions', table: 'occasions', searchFields: ['title', 'note'], orderBy: 'id DESC',
    create: z.object({
      title: reqText(), kind: z.enum(['birthday', 'anniversary', 'other']).optional(), date: dateText,
      remind_days: z.number().int().min(0).max(60).optional(), contact_id: refId, note: optText,
    }),
    decorate: (o) => ({ ...o, ...occasionView(o.date as string, bakuDay(now().toISOString())) }),
  },
  {
    path: 'documents', table: 'documents', searchFields: ['title', 'note'], orderBy: 'id DESC',
    create: z.object({ title: reqText(), expires_on: dateText, remind_days: z.number().int().min(1).max(365).optional(), note: optText }),
    decorate: (d) => ({ ...d, ...docView(d.expires_on as string, Number(d.remind_days), bakuDay(now().toISOString())) }),
  },
  {
    path: 'shopping', table: 'shopping', searchFields: ['title'], orderBy: 'id DESC',
    create: z.object({ title: reqText(), qty: optText, done: z.number().int().min(0).max(1).optional() }),
  },
  {
    path: 'habits', table: 'habits', searchFields: ['title'], orderBy: 'id DESC',
    create: z.object({ title: reqText(), active: z.number().int().min(0).max(1).optional() }),
    decorate: (h) => ({ ...h, ...(habitsFor(db, bakuDay(now().toISOString())).find((x) => x.id === h.id) ?? {}) }),
    beforeDelete: (id) => { db.prepare('DELETE FROM habit_logs WHERE habit_id = ?').run(id); return null; },
  },
];

export function registerResources(app: FastifyInstance, db: Db, now: () => Date = () => new Date()): void {
  for (const s of makeSpecs(db, now)) registerCrud(app, db, s);

  // Vərdişlər: siyahı seriya və son 7 gün ilə; bu gün və ya dünən üçün işarələmə
  app.post('/api/habits/:id/check', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const body = z.object({ done: z.boolean().optional(), day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }).safeParse(req.body ?? {});
    const today = bakuDay(now().toISOString());
    if (!body.success || !Number.isInteger(id) || !db.prepare('SELECT 1 FROM habits WHERE id = ?').get(id)) return reply.code(404).send({ error: 'NOT_FOUND' });
    const day = body.data.day ?? today;
    if (day > today || day < addDays(today, -1)) return reply.code(400).send({ error: 'VALIDATION' });
    const has = !!db.prepare('SELECT 1 FROM habit_logs WHERE habit_id = ? AND day = ?').get(id, day);
    const want = body.data.done ?? !has;
    if (want && !has) db.prepare('INSERT INTO habit_logs(habit_id, day) VALUES(?, ?)').run(id, day);
    if (!want && has) db.prepare('DELETE FROM habit_logs WHERE habit_id = ? AND day = ?').run(id, day);
    return habitsFor(db, today).find((h) => h.id === id);
  });
  app.post('/api/shopping/clear-done', async () => ({ removed: db.prepare('DELETE FROM shopping WHERE done = 1').run().changes }));

  app.get('/api/meetings/conflicts', async (req) => {
    const q = req.query as { at?: string; duration?: string; exclude?: string };
    if (!q.at || Number.isNaN(Date.parse(q.at))) return [];
    const dur = Math.min(1440, Math.max(5, Number(q.duration) || 60));
    return findConflicts(db, q.at, dur, q.exclude ? Number(q.exclude) : undefined);
  });
  app.get('/api/calendar', async (req, reply) => {
    const q = req.query as { from?: string; to?: string };
    if (!q.from || !q.to || !/^\d{4}-\d{2}-\d{2}$/.test(q.from) || !/^\d{4}-\d{2}-\d{2}$/.test(q.to) || q.to < q.from) return reply.code(400).send({ error: 'VALIDATION' });
    return buildCalendar(db, q.from, q.to);
  });
}
