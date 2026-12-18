import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../db/index.js';
import { registerCrud, text, reqText, moneyQ, type ResourceSpec } from '../routes/crud.js';
import { bakuDay, addDays } from '../money/dates.js';

/** Bərbər, SMM və foto/video rejimlərinin resursları, xülasəsi və xatırlatmaları. */
const optText = text().nullish();
const dateText = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const isoText = z.string().refine((v) => !Number.isNaN(Date.parse(v)));
const refId = z.number().int().positive().nullish();
const flag = z.number().int().min(0).max(1);
const daysBetween = (a: string, b: string): number => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);
const nameOf = (db: Db, table: string, id: unknown): string | null => (id ? ((db.prepare(`SELECT ${table === 'smm_brands' ? 'name' : table === 'bar_services' ? 'title' : 'name'} v FROM ${table} WHERE id = ?`).get(id as number) as { v: string } | undefined)?.v ?? null) : null);

export const moreSpecs = (db: Db, now: () => Date): ResourceSpec[] => [
  { path: 'bar/clients', table: 'bar_clients', searchFields: ['name', 'phone', 'note'], orderBy: 'name COLLATE NOCASE',
    create: z.object({ name: reqText(), phone: optText, note: optText }),
    decorate: (c) => {
      const v = db.prepare("SELECT COUNT(*) n, MAX(at) last FROM bar_appointments WHERE client_id = ? AND status = 'done'").get(c.id as number) as { n: number; last: string | null };
      return { ...c, visits: v.n, last_visit: v.last ? bakuDay(v.last) : null };
    } },
  { path: 'bar/services', table: 'bar_services', searchFields: ['title'], orderBy: 'title COLLATE NOCASE',
    create: z.object({ title: reqText(), price_q: moneyQ, duration_min: z.number().int().min(5).max(600).optional() }) },
  { path: 'bar/appointments', table: 'bar_appointments', searchFields: ['note'], orderBy: 'at ASC',
    create: z.object({
      client_id: refId, service_id: refId, at: isoText, duration_min: z.number().int().min(5).max(600).optional(), price_q: moneyQ.nullish(),
      paid: flag.optional(), status: z.enum(['scheduled', 'done', 'cancelled', 'no_show']).optional(), note: optText,
    }),
    decorate: (a) => ({ ...a, client_name: nameOf(db, 'bar_clients', a.client_id), service_title: nameOf(db, 'bar_services', a.service_id), day: bakuDay(String(a.at)) }),
    /** Xidmət seçilibsə, müddət və qiymət ondan götürülür (əl ilə yazılıbsa, o qalır). Vaxtı başqa randevu ilə üst-üstə düşən yazılmır. */
    prepare: (data, existing) => {
      const out = { ...data };
      if (data.service_id) {
        const s = db.prepare('SELECT price_q, duration_min FROM bar_services WHERE id = ?').get(data.service_id as number) as { price_q: number; duration_min: number } | undefined;
        if (s) { if (out.duration_min === undefined) out.duration_min = s.duration_min; if (out.price_q === undefined) out.price_q = s.price_q; }
      }
      const status = String(out.status ?? existing?.status ?? 'scheduled');
      const at = String(out.at ?? existing?.at ?? '');
      const dur = Number(out.duration_min ?? existing?.duration_min ?? 30);
      if (status === 'scheduled' && at) {
        const start = Date.parse(at); const end = start + dur * 60_000;
        const rows = db.prepare("SELECT id, at, duration_min FROM bar_appointments WHERE status = 'scheduled'").all() as { id: number; at: string; duration_min: number }[];
        if (rows.some((r) => r.id !== (existing?.id as number | undefined) && Date.parse(r.at) < end && Date.parse(r.at) + r.duration_min * 60_000 > start)) return { error: 'TIME_TAKEN' };
      }
      return { data: out };
    } },

  { path: 'smm/brands', table: 'smm_brands', searchFields: ['name', 'platforms', 'contact', 'note'], orderBy: 'active DESC, name COLLATE NOCASE',
    create: z.object({ name: reqText(), platforms: optText, monthly_fee_q: moneyQ.nullish(), contact: optText, note: optText, active: flag.optional() }),
    decorate: (b) => {
      const month = bakuDay(now().toISOString()).slice(0, 7);
      const p = db.prepare("SELECT COUNT(*) n FROM smm_posts WHERE brand_id = ? AND status != 'published' AND publish_on IS NOT NULL AND publish_on >= ?").get(b.id as number, `${month}-01`) as { n: number };
      const t = db.prepare("SELECT COUNT(*) n FROM smm_tasks WHERE brand_id = ? AND status = 'open'").get(b.id as number) as { n: number };
      const m = db.prepare("SELECT COUNT(*) n FROM smm_posts WHERE brand_id = ? AND substr(publish_on,1,7) = ?").get(b.id as number, month) as { n: number };
      return { ...b, planned: p.n, open_tasks: t.n, month_posts: m.n };
    } },
  { path: 'smm/posts', table: 'smm_posts', searchFields: ['title', 'caption', 'platform', 'note'], orderBy: 'publish_on IS NULL, publish_on ASC, id DESC',
    create: z.object({
      brand_id: z.number().int().positive(), title: reqText(), platform: optText, publish_on: dateText.nullish(),
      format: z.enum(['post', 'reels', 'story', 'carousel', 'video', 'other']).optional(),
      status: z.enum(['idea', 'draft', 'approved', 'published']).optional(), caption: text(5000).nullish(), note: optText,
    }),
    decorate: (p) => ({ ...p, brand_name: nameOf(db, 'smm_brands', p.brand_id) }) },
  { path: 'smm/tasks', table: 'smm_tasks', searchFields: ['title', 'note'], orderBy: "status ASC, due_on IS NULL, due_on ASC",
    create: z.object({ brand_id: refId, title: reqText(), due_on: dateText.nullish(), status: z.enum(['open', 'done']).optional(), note: optText }),
    decorate: (t) => ({ ...t, brand_name: nameOf(db, 'smm_brands', t.brand_id), days_left: t.due_on ? daysBetween(bakuDay(now().toISOString()), String(t.due_on)) : null }) },

  { path: 'ph/clients', table: 'ph_clients', searchFields: ['name', 'phone', 'note'], orderBy: 'name COLLATE NOCASE',
    create: z.object({ name: reqText(), phone: optText, note: optText }),
    decorate: (c) => {
      const j = db.prepare("SELECT COUNT(*) n, COALESCE(SUM(price_q - paid_q),0) owed FROM ph_jobs WHERE client_id = ? AND status != 'cancelled' AND price_q IS NOT NULL").get(c.id as number) as { n: number; owed: number };
      return { ...c, jobs: j.n, owed_q: Math.max(0, j.owed) };
    } },
  { path: 'ph/jobs', table: 'ph_jobs', searchFields: ['title', 'place', 'note'], orderBy: 'shoot_at IS NULL, shoot_at DESC',
    create: z.object({
      client_id: refId, title: reqText(), kind: z.enum(['photo', 'video', 'both']).optional(), shoot_at: isoText.nullish(), place: optText,
      price_q: moneyQ.nullish(), paid_q: z.number().int().min(0).max(1_000_000_000_000).optional(), deliver_by: dateText.nullish(),
      status: z.enum(['booked', 'shot', 'editing', 'delivered', 'cancelled']).optional(), note: optText,
    }),
    decorate: (j) => ({ ...j, client_name: nameOf(db, 'ph_clients', j.client_id), owed_q: j.price_q ? Math.max(0, (j.price_q as number) - (j.paid_q as number)) : 0,
      days_to_deliver: j.deliver_by ? daysBetween(bakuDay(now().toISOString()), String(j.deliver_by)) : null }) },
];

type Tile = { id: string; q?: number; n?: number; alert?: boolean };
type Item = { kind: string; id: number; title: string; sub: string; at: string; late?: boolean };

export function moreSummary(db: Db, mode: string, today: string): { tiles: Tile[]; items: Item[] } | null {
  const month = today.slice(0, 7);
  const sum = (sql: string, ...a: unknown[]): number => (db.prepare(sql).get(...(a as never[])) as { s: number }).s;
  if (mode === 'barber') {
    const rows = db.prepare("SELECT a.id, a.at, a.status, a.price_q, a.paid, c.name client, s.title service FROM bar_appointments a LEFT JOIN bar_clients c ON c.id = a.client_id LEFT JOIN bar_services s ON s.id = a.service_id ORDER BY a.at").all() as { id: number; at: string; status: string; price_q: number | null; paid: number; client: string | null; service: string | null }[];
    const todays = rows.filter((r) => bakuDay(r.at) === today && r.status !== 'cancelled');
    const tomorrow = rows.filter((r) => bakuDay(r.at) === addDays(today, 1) && r.status === 'scheduled').length;
    const earned = sum("SELECT COALESCE(SUM(price_q),0) s FROM bar_appointments WHERE status = 'done' AND substr(at,1,7) = ?", month);
    const earnedToday = todays.filter((r) => r.status === 'done').reduce((a, r) => a + (r.price_q ?? 0), 0);
    return { tiles: [{ id: 'appts_today', n: todays.length }, { id: 'income_today', q: earnedToday }, { id: 'appts_tomorrow', n: tomorrow }, { id: 'income_month', q: earned }],
      items: todays.map((r) => ({ kind: 'appointment', id: r.id, title: r.client ?? 'Müştəri', sub: r.service ?? '', at: r.at })) };
  }
  if (mode === 'smm') {
    const open = db.prepare("SELECT t.id, t.title, t.due_on, b.name brand FROM smm_tasks t LEFT JOIN smm_brands b ON b.id = t.brand_id WHERE t.status = 'open' AND t.due_on IS NOT NULL AND t.due_on <= ? ORDER BY t.due_on").all(addDays(today, 3)) as { id: number; title: string; due_on: string; brand: string | null }[];
    const posts = db.prepare("SELECT p.id, p.title, p.publish_on, p.status, b.name brand FROM smm_posts p JOIN smm_brands b ON b.id = p.brand_id WHERE p.status != 'published' AND p.publish_on IS NOT NULL AND p.publish_on <= ? ORDER BY p.publish_on").all(addDays(today, 3)) as { id: number; title: string; publish_on: string; status: string; brand: string }[];
    const lateTasks = open.filter((t) => t.due_on < today).length;
    const lateFeed = posts.filter((p) => p.publish_on < today).length;
    return { tiles: [
      { id: 'brands', n: sum('SELECT COUNT(*) s FROM smm_brands WHERE active = 1') },
      { id: 'posts_week', n: sum("SELECT COUNT(*) s FROM smm_posts WHERE status != 'published' AND publish_on >= ? AND publish_on <= ?", today, addDays(today, 7)) },
      { id: 'overdue', n: lateTasks + lateFeed, alert: lateTasks + lateFeed > 0 },
      { id: 'ideas', n: sum("SELECT COUNT(*) s FROM smm_posts WHERE status = 'idea'") },
    ], items: [
      ...posts.map((p) => ({ kind: 'post', id: p.id, title: p.title, sub: p.brand, at: p.publish_on, late: p.publish_on < today })),
      ...open.map((t) => ({ kind: 'task', id: t.id, title: t.title, sub: t.brand ?? '', at: t.due_on, late: t.due_on < today })),
    ].sort((a, b) => a.at.localeCompare(b.at)) };
  }
  if (mode === 'photographer') {
    const jobs = db.prepare("SELECT j.id, j.title, j.shoot_at, j.deliver_by, j.status, j.price_q, j.paid_q, c.name client FROM ph_jobs j LEFT JOIN ph_clients c ON c.id = j.client_id WHERE j.status != 'cancelled'").all() as { id: number; title: string; shoot_at: string | null; deliver_by: string | null; status: string; price_q: number | null; paid_q: number; client: string | null }[];
    const shoots = jobs.filter((j) => j.status === 'booked' && j.shoot_at && bakuDay(j.shoot_at) >= today && bakuDay(j.shoot_at) <= addDays(today, 7));
    const deliver = jobs.filter((j) => (j.status === 'shot' || j.status === 'editing') && j.deliver_by && j.deliver_by <= addDays(today, 3));
    const owed = jobs.reduce((a, j) => a + (j.price_q ? Math.max(0, j.price_q - j.paid_q) : 0), 0);
    const earned = sum("SELECT COALESCE(SUM(paid_q),0) s FROM ph_jobs WHERE status != 'cancelled' AND substr(COALESCE(shoot_at, created_at),1,7) = ?", month);
    return { tiles: [
      { id: 'shoots_week', n: shoots.length }, { id: 'editing', n: jobs.filter((j) => j.status === 'shot' || j.status === 'editing').length },
      { id: 'owed', q: owed, alert: owed > 0 }, { id: 'income_month', q: earned },
    ], items: [
      ...shoots.map((j) => ({ kind: 'shoot', id: j.id, title: j.title, sub: j.client ?? '', at: j.shoot_at! })),
      ...deliver.map((j) => ({ kind: 'deliver', id: j.id, title: j.title, sub: j.client ?? '', at: j.deliver_by!, late: j.deliver_by! < today })),
    ].sort((a, b) => a.at.localeCompare(b.at)) };
  }
  return null;
}

export function registerMore(app: FastifyInstance, db: Db, now: () => Date = () => new Date()): void {
  for (const s of moreSpecs(db, now)) registerCrud(app, db, s);
  /** Müştərinin bu ayki haqqını göstərir: şirkət üzrə plan və aylıq haqq. */
  app.get('/api/ph/income', async () => db.prepare(
    `SELECT substr(COALESCE(shoot_at, created_at),1,7) month, COUNT(*) jobs, COALESCE(SUM(paid_q),0) paid_q,
            COALESCE(SUM(CASE WHEN price_q IS NOT NULL THEN MAX(price_q - paid_q, 0) END),0) owed_q
     FROM ph_jobs WHERE status != 'cancelled' GROUP BY 1 ORDER BY 1 DESC LIMIT 24`,
  ).all());
}

type Rem = { key: string; text: string; url?: string };
export function moreReminders(db: Db, mode: string, today: string, hour: number, bakuHm: (iso: string) => string, out: Rem[]): void {
  if (mode === 'barber' && hour >= 8) {
    const rows = db.prepare("SELECT a.id, a.at, c.name client, s.title service FROM bar_appointments a LEFT JOIN bar_clients c ON c.id = a.client_id LEFT JOIN bar_services s ON s.id = a.service_id WHERE a.status = 'scheduled' ORDER BY a.at").all() as { id: number; at: string; client: string | null; service: string | null }[];
    const t = rows.filter((r) => bakuDay(r.at) === today);
    if (t.length) out.push({ key: `bardays:${today}`, url: '/#randevular', text: `Bu gün ${t.length} randevu var:\n${t.map((r) => `${bakuHm(r.at)} ${r.client ?? 'Müştəri'}${r.service ? ` · ${r.service}` : ''}`).join('\n')}` });
  }
  if (mode === 'smm' && hour >= 9) {
    const posts = db.prepare("SELECT p.id, p.title, p.publish_on, p.status, b.name brand FROM smm_posts p JOIN smm_brands b ON b.id = p.brand_id WHERE p.status != 'published' AND p.publish_on IS NOT NULL AND p.publish_on <= ?").all(addDays(today, 1)) as { id: number; title: string; publish_on: string; status: string; brand: string }[];
    for (const p of posts) {
      const left = daysBetween(today, p.publish_on);
      const step = left < 0 ? 'x' : String(left);
      out.push({ key: `smmpost:${p.id}:${p.publish_on}:${step}`, url: '/#kontent', text: left < 0 ? `${p.brand}: «${p.title}» paylaşımı ${-left} gün gecikir.` : left === 0 ? `${p.brand}: bu gün paylaşım var: «${p.title}»${p.status === 'approved' ? '' : ` (vəziyyət: ${p.status === 'idea' ? 'ideya' : p.status === 'draft' ? 'qaralama' : p.status})`}` : `${p.brand}: sabah paylaşım: «${p.title}»` });
    }
    const tasks = db.prepare("SELECT t.id, t.title, t.due_on, b.name brand FROM smm_tasks t LEFT JOIN smm_brands b ON b.id = t.brand_id WHERE t.status = 'open' AND t.due_on IS NOT NULL AND t.due_on <= ?").all(addDays(today, 1)) as { id: number; title: string; due_on: string; brand: string | null }[];
    for (const t of tasks) out.push({ key: `smmtask:${t.id}:${t.due_on}:${t.due_on < today ? 'x' : t.due_on === today ? '0' : '1'}`, url: '/#smmisler', text: `${t.brand ? `${t.brand}: ` : ''}${t.title} (${t.due_on < today ? 'gecikib' : t.due_on === today ? 'bu gün' : 'sabah'})` });
  }
  if (mode === 'photographer' && hour >= 9) {
    const jobs = db.prepare("SELECT j.id, j.title, j.shoot_at, j.deliver_by, j.status, c.name client FROM ph_jobs j LEFT JOIN ph_clients c ON c.id = j.client_id WHERE j.status IN ('booked','shot','editing')").all() as { id: number; title: string; shoot_at: string | null; deliver_by: string | null; status: string; client: string | null }[];
    for (const j of jobs) {
      if (j.status === 'booked' && j.shoot_at) {
        const left = daysBetween(today, bakuDay(j.shoot_at));
        if (left === 0 || left === 1) out.push({ key: `phshoot:${j.id}:${left}`, url: '/#cekilisler', text: `${left === 0 ? 'Bu gün' : 'Sabah'} çəkiliş: ${j.title}${j.client ? ` (${j.client})` : ''}\nSaat ${bakuHm(j.shoot_at)}. Avadanlığı yoxlayın.` });
      }
      if ((j.status === 'shot' || j.status === 'editing') && j.deliver_by) {
        const left = daysBetween(today, j.deliver_by);
        if (left <= 3) out.push({ key: `phdel:${j.id}:${j.deliver_by}:${left < 0 ? 'x' : left}`, url: '/#cekilisler', text: left < 0 ? `${j.title}: təhvil müddəti ${-left} gün əvvəl keçib.` : left === 0 ? `${j.title}: bu gün təhvil verməlisiniz.` : `${j.title}: təhvilə ${left} gün qalıb.` });
      }
    }
  }
}
