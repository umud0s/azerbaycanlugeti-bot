import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../db/index.js';
import { getSetting, setSetting } from '../telegram/store.js';
import { bakuDay, addDays as addDaysLocal } from '../money/dates.js';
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

  /** Müştəri üzrə qazanc: ödənişlərin cəmi və son fəaliyyətdən keçən gün (üç ay sakitlik = «sakit»). */
  app.get('/api/reports/customers', async (req) => {
    const period = (req.query as { period?: string }).period;
    const today = bakuDay(now().toISOString());
    const from = period === 'year' ? `${today.slice(0, 4)}-01-01` : period === '90' ? addDaysLocal(today, -90) : '0000-00-00';
    const contacts = db.prepare('SELECT id, name, company, last_contact, created_at FROM contacts').all() as { id: number; name: string; company: string | null; last_contact: string | null; created_at: string }[];
    const pays = db.prepare("SELECT contact_id, amount_q, at FROM transactions WHERE contact_id IS NOT NULL AND kind = 'income' AND status = 'done'").all() as { contact_id: number; amount_q: number; at: string }[];
    const meets = db.prepare("SELECT contact_id, at FROM meetings WHERE contact_id IS NOT NULL AND at IS NOT NULL AND status != 'cancelled'").all() as { contact_id: number; at: string }[];
    const days = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
    const rows = contacts.map((c) => {
      const mine = pays.filter((p) => p.contact_id === c.id);
      const inRange = mine.filter((p) => bakuDay(p.at) >= from);
      const dates = [c.last_contact, ...mine.map((p) => bakuDay(p.at)), ...meets.filter((m) => m.contact_id === c.id).map((m) => bakuDay(m.at)).filter((d) => d <= today)].filter(Boolean) as string[];
      const last = dates.sort().pop() ?? null;
      const quiet_days = days(last ?? bakuDay(c.created_at), today);
      return { id: c.id, name: c.name, company: c.company, total_q: inRange.reduce((s, p) => s + p.amount_q, 0), payments_n: inRange.length, last_activity: last, quiet_days, quiet: quiet_days >= 90 };
    }).sort((a, b) => b.total_q - a.total_q || a.name.localeCompare(b.name, 'az'));
    const total_q = rows.reduce((s, r) => s + r.total_q, 0);
    return { total_q, paying: rows.filter((r) => r.total_q > 0).length, quiet_n: rows.filter((r) => r.quiet).length, rows: rows.map((r) => ({ ...r, share_pct: total_q ? Math.round((r.total_q / total_q) * 100) : 0 })) };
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
