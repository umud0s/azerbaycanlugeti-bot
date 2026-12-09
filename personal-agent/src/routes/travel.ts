import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../db/index.js';
import { makeTravelAgentFor, Proposal, type TravelFactory, type TravelProvider } from '../ai/travel.js';
import { getSetting } from '../telegram/store.js';
import { SMART } from './smart.js';
import { bakuDay } from '../money/dates.js';

const q = (azn: number): number => Math.round(azn * 100);

const ERRORS: Record<string, string> = {
  BAD_KEY: 'Açar qəbul olunmadı. Ayarlar bölməsində açarı yoxlayın.',
  QUOTA: 'Pulsuz gündəlik limit bitib. Bir az sonra və ya sabah yenidən cəhd edin.',
  SEARCH_UNAVAILABLE: 'Veb axtarış bu açar üçün qoşulmayıb. Anthropic konsolunda Settings → Privacy bölməsində «Web search»i aktiv edin.',
  NO_PROPOSAL: 'Araşdırma başa çatdı, amma nəticə oxuna bilmədi. Tapşırığı bir az dəqiqləşdirib yenidən yazın.',
  AI_FAILED: 'Araşdırma alınmadı. Bir azdan yenidən cəhd edin.',
  INTERRUPTED: 'Araşdırma yarımçıq qaldı (server yenidən başladı). Yenidən göndərin.',
};

type Row = { id: number; prompt: string; status: string; proposal: string | null; error: string | null; trip_id: number | null; created_at: string };

export function registerTravel(app: FastifyInstance, db: Db, opts: { travel?: TravelFactory; now?: () => Date } = {}): void {
  const now = opts.now ?? (() => new Date());
  const agent = opts.travel ?? makeTravelAgentFor;

  /** Bu proses hazırda işlədən tapşırıqlar. Serverin yenidən başlamasından qalan «pending» sətirləri sonradan təmizlənir. */
  const inflight = new Set<string>();
  const sweep = (): void => {
    const rows = db.prepare("SELECT id, created_at FROM trip_requests WHERE status = 'pending'").all() as { id: number; created_at: string }[];
    for (const r of rows) if (!inflight.has(`${r.id}@${r.created_at}`)) db.prepare("UPDATE trip_requests SET status = 'failed', error = 'INTERRUPTED' WHERE id = ?").run(r.id);
  };

  const view = (r: Row) => ({
    id: r.id, prompt: r.prompt, status: r.status, created_at: r.created_at, trip_id: r.trip_id,
    proposal: r.proposal ? (JSON.parse(r.proposal) as Proposal) : null,
    error: r.error ? (ERRORS[r.error] ?? r.error) : null,
  });

  async function run(id: number, key: TravelProvider, prompt: string): Promise<void> {
    try {
      const p = await agent(key).plan(prompt, bakuDay(now().toISOString()));
      db.prepare("UPDATE trip_requests SET status = 'done', proposal = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").run(JSON.stringify(p), id);
    } catch (e) {
      const m = (e as Error).message;
      db.prepare("UPDATE trip_requests SET status = 'failed', error = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").run(m in ERRORS ? m : 'AI_FAILED', id);
    }
  }

  app.post('/api/trip-requests', async (req, reply) => {
    const p = z.object({ prompt: z.string().trim().min(8).max(2000) }).safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: 'VALIDATION' });
    // Pulsuz Gemini açarı varsa o seçilir; yoxdursa Anthropic.
    const gem = getSetting(db, SMART.geminiKey);
    const ant = getSetting(db, SMART.aiKey);
    const key: TravelProvider | null = gem ? { provider: 'gemini', key: gem } : ant ? { provider: 'anthropic', key: ant } : null;
    if (!key) return reply.code(409).send({ error: 'NO_TRAVEL_KEY' });
    sweep();
    if ((db.prepare("SELECT COUNT(*) AS n FROM trip_requests WHERE status = 'pending'").get() as { n: number }).n >= 3) return reply.code(429).send({ error: 'TOO_MANY' });
    const id = Number(db.prepare('INSERT INTO trip_requests(prompt) VALUES (?)').run(p.data.prompt).lastInsertRowid);
    const stamp = `${id}@${(db.prepare('SELECT created_at FROM trip_requests WHERE id = ?').get(id) as { created_at: string }).created_at}`;
    inflight.add(stamp);
    void run(id, key, p.data.prompt).finally(() => inflight.delete(stamp));
    return reply.code(201).send({ id });
  });

  app.get('/api/trip-requests', async () => {
    sweep();
    const rows = db.prepare('SELECT * FROM trip_requests ORDER BY id DESC LIMIT 20').all() as Row[];
    return rows.map((r) => { const v = view(r); return { id: v.id, prompt: v.prompt, status: v.status, created_at: v.created_at, trip_id: v.trip_id, title: v.proposal?.title ?? null }; });
  });

  app.get('/api/trip-requests/:id', async (req, reply) => {
    sweep();
    const r = db.prepare('SELECT * FROM trip_requests WHERE id = ?').get(Number((req.params as { id: string }).id)) as Row | undefined;
    return r ? view(r) : reply.code(404).send({ error: 'NOT_FOUND' });
  });

  app.delete('/api/trip-requests/:id', async (req, reply) => {
    db.prepare('DELETE FROM trip_requests WHERE id = ?').run(Number((req.params as { id: string }).id));
    return reply.code(204).send();
  });

  /** Bəyənilən variantı real səyahətə çevirir: tarixlər, büdcə, plan, xərclər, götürüləcəklər. */
  app.post('/api/trip-requests/:id/accept', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const p = z.object({ option: z.number().int().min(0) }).safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: 'VALIDATION' });
    const r = db.prepare('SELECT * FROM trip_requests WHERE id = ?').get(id) as Row | undefined;
    if (!r) return reply.code(404).send({ error: 'NOT_FOUND' });
    if (r.status !== 'done' || !r.proposal) return reply.code(409).send({ error: 'NOT_READY' });
    if (r.trip_id) return reply.code(409).send({ error: 'ALREADY_ACCEPTED', trip_id: r.trip_id });
    const pr = JSON.parse(r.proposal) as Proposal;
    const opt = pr.options[p.data.option];
    if (!opt) return reply.code(400).send({ error: 'VALIDATION' });
    const start = pr.start_date;
    const end = start && pr.end_date && pr.end_date >= start ? pr.end_date : null;
    const note = [pr.summary, `Seçilən variant: ${opt.label}. ${opt.summary}`, pr.assumptions.length ? `Fərziyyələr: ${pr.assumptions.join(' ')}` : '', pr.warnings.length ? `Nəzərə alın: ${pr.warnings.join(' ')}` : ''].filter(Boolean).join('\n\n');
    const tripId = db.transaction(() => {
      const t = Number(db.prepare("INSERT INTO trips(place, budget_q, status, start_date, end_date, note) VALUES (?,?,'planned',?,?,?)")
        .run(pr.place, opt.total_azn ? q(opt.total_azn) : null, start, end, note).lastInsertRowid);
      const item = db.prepare('INSERT INTO trip_items(trip_id, kind, title, day, time, amount_q, category) VALUES (?,?,?,?,?,?,?)');
      for (const f of opt.flights) if (f.price_azn) item.run(t, 'expense', `Uçuş: ${f.leg}${f.airline ? ` (${f.airline})` : ''}`, null, null, q(f.price_azn), 'Bilet');
      if (opt.stay?.price_azn) item.run(t, 'expense', `Yaşayış: ${opt.stay.name}`, null, null, q(opt.stay.price_azn), 'Yaşayış');
      for (const e of pr.expenses) if (e.category !== 'Bilet' && e.category !== 'Yaşayış') item.run(t, 'expense', e.title, null, null, q(e.amount_azn), e.category ?? 'Digər');
      for (const x of pr.plan) item.run(t, 'plan', x.title, x.day, x.time, null, null);
      for (const k of pr.pack) item.run(t, 'pack', k, null, null, null, null);
      db.prepare('UPDATE trip_requests SET trip_id = ? WHERE id = ?').run(t, id);
      return t;
    })();
    return reply.code(201).send({ trip_id: tripId });
  });
}
