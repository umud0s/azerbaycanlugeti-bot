import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../db/index.js';
import { getSetting, setSetting } from '../telegram/store.js';
import { bakuDay } from '../money/dates.js';
import { weeklyReview, weeklyText } from '../finance/weekly.js';

export type Ritual = { focus: string | null; focus_done: boolean; mood: 'good' | 'ok' | 'tired' | null };

/** Günün planı: gün üçün bir qeyd (ən vacib iş, əhval). */
export function getRitual(db: Db, day: string): Ritual {
  try {
    const r = JSON.parse(getSetting(db, `ritual_${day}`) ?? '{}') as Partial<Ritual>;
    return { focus: r.focus ?? null, focus_done: !!r.focus_done, mood: r.mood ?? null };
  } catch { return { focus: null, focus_done: false, mood: null }; }
}

/** Ixracda olmayan cədvəllər: sirlər, cihaz abunələri, giriş jurnalı və texniki qeydlər. */
const SKIP = new Set(['settings', 'push_subscriptions', 'login_events', 'sent_notifications', 'schema_version']);

export function registerExtras(app: FastifyInstance, db: Db, now: () => Date = () => new Date()): void {
  app.put('/api/ritual', async (req, reply) => {
    const p = z.object({
      focus: z.string().trim().max(200).nullable().optional(), focus_done: z.boolean().optional(), mood: z.enum(['good', 'ok', 'tired']).nullable().optional(),
    }).safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: 'VALIDATION' });
    const day = bakuDay(now().toISOString());
    const cur = getRitual(db, day);
    const next: Ritual = {
      focus: p.data.focus === undefined ? cur.focus : (p.data.focus || null),
      focus_done: p.data.focus_done ?? (p.data.focus !== undefined ? false : cur.focus_done),
      mood: p.data.mood === undefined ? cur.mood : p.data.mood,
    };
    setSetting(db, `ritual_${day}`, JSON.stringify(next));
    return next;
  });

  app.get('/api/weekly', async () => { const w = weeklyReview(db, now()); return { ...w, text: weeklyText(w) }; });

  app.get('/api/contacts/:id/history', async (req, reply) => {
    const cid = Number((req.params as { id: string }).id);
    const c = db.prepare('SELECT id, name FROM contacts WHERE id = ?').get(cid);
    if (!c) return reply.code(404).send({ error: 'NOT_FOUND' });
    return {
      meetings: db.prepare('SELECT id, topic, at, status, result FROM meetings WHERE contact_id = ? ORDER BY at DESC').all(cid),
      payments: db.prepare("SELECT id, note, amount_q, at, status FROM transactions WHERE contact_id = ? AND kind = 'income' ORDER BY at DESC").all(cid),
      tasks: db.prepare('SELECT id, title, due_at, status FROM tasks WHERE contact_id = ? ORDER BY status = \'done\', due_at').all(cid),
    };
  });
  app.get('/api/projects/:id/history', async (req, reply) => {
    const pid = Number((req.params as { id: string }).id);
    if (!db.prepare('SELECT id FROM projects WHERE id = ?').get(pid)) return reply.code(404).send({ error: 'NOT_FOUND' });
    return { tasks: db.prepare('SELECT id, title, due_at, status FROM tasks WHERE project_id = ? ORDER BY status = \'done\', due_at').all(pid) };
  });

  /** Bütün məlumat bir JSON faylda. Parollar, açarlar və cihaz məlumatları daxil edilmir. */
  app.get('/api/export', async (_req, reply) => {
    const names = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all() as { name: string }[]).map((r) => r.name).filter((n) => !SKIP.has(n));
    const tables: Record<string, unknown[]> = {};
    for (const n of names) tables[n] = db.prepare(`SELECT * FROM "${n}"`).all();
    const day = bakuDay(now().toISOString());
    reply.header('Content-Type', 'application/json; charset=utf-8');
    reply.header('Content-Disposition', `attachment; filename="bayqus-${day}.json"`);
    reply.header('Cache-Control', 'no-store');
    return JSON.stringify({ app: 'Bayquş', exported_at: now().toISOString(), tables }, null, 1);
  });
}
