import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../db/index.js';
import { registerCrud, text, reqText, moneyQ } from './crud.js';
import { bakuDay } from '../money/dates.js';
import { goalPlan } from '../finance/goals.js';

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const diffDays = (from: string, to: string): number => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

export const PACK_DEFAULTS = ['Pasport / şəxsiyyət vəsiqəsi', 'Bilet və rezervasiyalar', 'Pul və bank kartı', 'Telefon şarj cihazı', 'Dərmanlar', 'Geyim', 'Gigiyena vasitələri', 'Sığorta və sənədlər'];
export const EXPENSE_CATEGORIES = ['Bilet', 'Yaşayış', 'Yemək', 'Nəqliyyat', 'Əyləncə', 'Alış-veriş', 'Digər'];

type TripRow = Record<string, unknown> & { id: number; start_date: string | null; end_date: string | null; progress: number };

export function tripPhase(start: string | null, end: string | null, today: string): 'upcoming' | 'ongoing' | 'past' | null {
  if (!start) return null;
  if (today < start) return 'upcoming';
  return today <= (end ?? start) ? 'ongoing' : 'past';
}

export function registerTrips(app: FastifyInstance, db: Db, now: () => Date = () => new Date()): void {
  const todayDay = () => bakuDay(now().toISOString());
  const one = <T = Record<string, unknown>>(sql: string, ...p: unknown[]) => db.prepare(sql).get(...(p as never[])) as T | undefined;
  const all = <T = Record<string, unknown>>(sql: string, ...p: unknown[]) => db.prepare(sql).all(...(p as never[])) as T[];

  const decorate = (t: TripRow): Record<string, unknown> => {
    const today = todayDay();
    const s = one<{ pack_total: number; pack_done: number; plan_n: number; planned_q: number; spent_q: number }>(
      `SELECT COALESCE(SUM(kind='pack'),0) AS pack_total, COALESCE(SUM(kind='pack' AND done=1),0) AS pack_done, COALESCE(SUM(kind='plan'),0) AS plan_n,
              COALESCE(SUM(CASE WHEN kind='expense' THEN amount_q END),0) AS planned_q, COALESCE(SUM(CASE WHEN kind='expense' AND done=1 THEN amount_q END),0) AS spent_q
       FROM trip_items WHERE trip_id = ?`, t.id)!;
    return {
      ...t, ...s,
      days_to_start: t.start_date ? diffDays(today, t.start_date) : null,
      duration_days: t.start_date && t.end_date ? diffDays(t.start_date, t.end_date) + 1 : null,
      phase: tripPhase(t.start_date, t.end_date, today),
      progress_auto: s.pack_total ? Math.round((s.pack_done / s.pack_total) * 100) : t.progress,
    };
  };

  registerCrud(app, db, {
    path: 'trips', table: 'trips', searchFields: ['place', 'note'], orderBy: 'start_date IS NULL, start_date, id DESC',
    create: z.object({
      place: reqText(), dates_text: text().nullish(), budget_q: moneyQ.nullish(),
      status: z.enum(['idea', 'planned', 'booked', 'done']).optional(), progress: z.number().int().min(0).max(100).optional(),
      start_date: day.nullish(), end_date: day.nullish(), note: text(2000).nullish(),
    }),
    prepare: (data, existing) => {
      const m = { ...existing, ...data } as Record<string, unknown>;
      if (m.end_date && !m.start_date) return { error: 'END_WITHOUT_START' };
      if (m.start_date && m.end_date && (m.end_date as string) < (m.start_date as string)) return { error: 'END_BEFORE_START' };
      return { data };
    },
    decorate: (t) => decorate(t as TripRow),
  });

  const itemSchema = z.object({
    kind: z.enum(['pack', 'plan', 'expense']), title: reqText(200), done: z.boolean().optional(),
    day: day.nullish(), time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullish(), amount_q: moneyQ.nullish(), category: text(60).nullish(),
  });
  const toRow = (r: Record<string, unknown>) => ({ ...r, done: !!r.done });

  /** Səyahət və onun bütün siyahıları bir cavabda. */
  app.get('/api/trips/:id/detail', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const t = one<TripRow>('SELECT * FROM trips WHERE id = ?', id);
    if (!t) return reply.code(404).send({ error: 'NOT_FOUND' });
    const items = all('SELECT * FROM trip_items WHERE trip_id = ? ORDER BY day IS NULL, day, time IS NULL, time, id', id).map(toRow);
    return { trip: decorate(t), items, categories: EXPENSE_CATEGORIES };
  });

  app.post('/api/trips/:id/items', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    if (!one('SELECT id FROM trips WHERE id = ?', id)) return reply.code(404).send({ error: 'NOT_FOUND' });
    const p = itemSchema.safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: 'VALIDATION', issues: p.error.issues });
    const v = p.data;
    if (v.kind === 'expense' && !v.amount_q) return reply.code(400).send({ error: 'AMOUNT_REQUIRED' });
    const info = db.prepare('INSERT INTO trip_items(trip_id, kind, title, done, day, time, amount_q, category) VALUES (?,?,?,?,?,?,?,?)')
      .run(id, v.kind, v.title, v.done ? 1 : 0, v.day ?? null, v.time ?? null, v.kind === 'pack' || v.kind === 'plan' ? null : v.amount_q ?? null, v.category ?? null);
    return reply.code(201).send(toRow(one('SELECT * FROM trip_items WHERE id = ?', Number(info.lastInsertRowid))!));
  });

  app.patch('/api/trip-items/:id', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const cur = one<{ kind: string }>('SELECT * FROM trip_items WHERE id = ?', id);
    if (!cur) return reply.code(404).send({ error: 'NOT_FOUND' });
    const p = itemSchema.omit({ kind: true }).partial().safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: 'VALIDATION', issues: p.error.issues });
    const sets: string[] = []; const vals: unknown[] = [];
    for (const [k, v] of Object.entries(p.data)) { if (v === undefined) continue; sets.push(`${k} = ?`); vals.push(k === 'done' ? (v ? 1 : 0) : v); }
    if (sets.length) db.prepare(`UPDATE trip_items SET ${sets.join(', ')}, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`).run(...(vals as never[]), id);
    return toRow(one('SELECT * FROM trip_items WHERE id = ?', id)!);
  });

  app.delete('/api/trip-items/:id', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    if (!one('SELECT id FROM trip_items WHERE id = ?', id)) return reply.code(404).send({ error: 'NOT_FOUND' });
    db.prepare('DELETE FROM trip_items WHERE id = ?').run(id);
    return reply.code(204).send();
  });

  /** Hazır əşya siyahısını əlavə edir; olanları təkrarlamır. */
  app.post('/api/trips/:id/pack-defaults', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    if (!one('SELECT id FROM trips WHERE id = ?', id)) return reply.code(404).send({ error: 'NOT_FOUND' });
    const have = new Set(all<{ title: string }>("SELECT title FROM trip_items WHERE trip_id = ? AND kind = 'pack'", id).map((r) => r.title));
    const ins = db.prepare("INSERT INTO trip_items(trip_id, kind, title) VALUES (?, 'pack', ?)");
    let added = 0;
    for (const t of PACK_DEFAULTS) if (!have.has(t)) { ins.run(id, t); added++; }
    return reply.code(201).send({ added });
  });

  /** Səyahət büdcəsi üçün yığım hədəfi: məbləğ büdcədir, son tarix səyahətin başlanğıcıdır. */
  app.post('/api/trips/:id/savings-goal', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const t = one<{ place: string; budget_q: number | null; start_date: string | null }>('SELECT * FROM trips WHERE id = ?', id);
    if (!t) return reply.code(404).send({ error: 'NOT_FOUND' });
    if (!t.budget_q || !t.start_date) return reply.code(400).send({ error: 'BUDGET_AND_DATE_REQUIRED' });
    const name = `Səyahət: ${t.place}`.slice(0, 120);
    if (one('SELECT id FROM savings_goals WHERE name = ?', name)) return reply.code(409).send({ error: 'ALREADY_EXISTS' });
    const info = db.prepare('INSERT INTO savings_goals(name, target_q, due_date) VALUES (?,?,?)').run(name, t.budget_q, t.start_date);
    const g = one<Record<string, unknown>>('SELECT * FROM savings_goals WHERE id = ?', Number(info.lastInsertRowid))!;
    return reply.code(201).send({ ...g, ...goalPlan(g as never, todayDay()) });
  });
}
