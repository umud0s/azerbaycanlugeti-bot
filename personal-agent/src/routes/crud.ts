import type { FastifyInstance } from 'fastify';
import { z, type ZodObject, type ZodRawShape } from 'zod';
import type { Db } from '../db/index.js';

export type ResourceSpec = {
  path: string;
  table: string;
  create: ZodObject<ZodRawShape>;
  searchFields: string[];
  orderBy: string;
  /** GET və cavablarda sətrə hesablanmış sahələr əlavə edir. */
  decorate?: (row: Record<string, unknown>) => Record<string, unknown>;
  /** Silməzdən əvvəl çağırılır; sətir qaytarsa 409 verilir. */
  beforeDelete?: (id: number) => string | null;
  /** Yazıldıqdan sonra (yaradılma və dəyişiklik) çağırılır. */
  after?: (row: Record<string, unknown>) => void;
  /** Yazmazdan əvvəl sahələr arası yoxlama və hesablanmış sahələr. existing yalnız dəyişiklikdə (PATCH) verilir. */
  prepare?: (data: Record<string, unknown>, existing?: Record<string, unknown>) => { data: Record<string, unknown> } | { error: string };
};

function constraintReply(e: unknown): { code: number; error: string } | null {
  const msg = e instanceof Error ? e.message : '';
  if (msg.includes('FOREIGN KEY')) return { code: 400, error: 'INVALID_REFERENCE' };
  if (msg.includes('UNIQUE')) return { code: 409, error: 'DUPLICATE' };
  return null;
}

export const text = (max = 500) => z.string().trim().max(max);
export const reqText = (max = 500) => z.string().trim().min(1).max(max);
export const moneyQ = z.number().int().positive().max(1_000_000_000_000);

const az = (s: unknown) => String(s ?? '').toLocaleLowerCase('az');

export function registerCrud(app: FastifyInstance, db: Db, spec: ResourceSpec): void {
  const patchSchema = spec.create.partial();
  const base = `/api/${spec.path}`;
  const dec = (r: Record<string, unknown>) => (spec.decorate ? spec.decorate(r) : r);
  const get = (id: number) => {
    const r = db.prepare(`SELECT * FROM ${spec.table} WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
    return r ? dec(r) : undefined;
  };

  app.get(base, async (req) => {
    const { q, status } = req.query as { q?: string; status?: string };
    const rows = (status
      ? db.prepare(`SELECT * FROM ${spec.table} WHERE status = ? ORDER BY ${spec.orderBy}`).all(status)
      : db.prepare(`SELECT * FROM ${spec.table} ORDER BY ${spec.orderBy}`).all()) as Record<string, unknown>[];
    const out = rows.map(dec);
    if (!q) return out;
    const needle = az(q);
    return out.filter((r) => spec.searchFields.some((f) => az(r[f]).includes(needle)));
  });

  app.post(base, async (req, reply) => {
    const parsed = spec.create.safeParse(req.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: 'VALIDATION', issues: parsed.error.issues });
    const prep = spec.prepare ? spec.prepare({ ...parsed.data }) : { data: parsed.data as Record<string, unknown> };
    if ('error' in prep) return reply.code(400).send({ error: prep.error });
    const values = prep.data;
    const keys = Object.keys(values).filter((k) => values[k] !== undefined);
    const sql = keys.length
      ? `INSERT INTO ${spec.table} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`
      : `INSERT INTO ${spec.table} DEFAULT VALUES`;
    try {
      const info = db.prepare(sql).run(...keys.map((k) => values[k] as never));
      const created = get(Number(info.lastInsertRowid))!;
      spec.after?.(created);
      return reply.code(201).send(created);
    } catch (e) {
      const c = constraintReply(e);
      if (c) return reply.code(c.code).send({ error: c.error });
      throw e;
    }
  });

  app.patch(`${base}/:id`, async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const existing = get(id);
    if (!existing) return reply.code(404).send({ error: 'NOT_FOUND' });
    const parsed = patchSchema.safeParse(req.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: 'VALIDATION', issues: parsed.error.issues });
    const prep = spec.prepare ? spec.prepare({ ...parsed.data }, existing) : { data: parsed.data as Record<string, unknown> };
    if ('error' in prep) return reply.code(400).send({ error: prep.error });
    const values = prep.data;
    const keys = Object.keys(values).filter((k) => values[k] !== undefined);
    if (keys.length) {
      try {
        db.prepare(`UPDATE ${spec.table} SET ${keys.map((k) => `${k} = ?`).join(',')}, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`)
          .run(...keys.map((k) => values[k] as never), id);
      } catch (e) {
        const c = constraintReply(e);
        if (c) return reply.code(c.code).send({ error: c.error });
        throw e;
      }
    }
    const saved = get(id)!;
    spec.after?.(saved);
    return saved;
  });

  app.delete(`${base}/:id`, async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    if (!get(id)) return reply.code(404).send({ error: 'NOT_FOUND' });
    const blocked = spec.beforeDelete?.(id);
    if (blocked) return reply.code(409).send({ error: blocked });
    try {
      db.prepare(`DELETE FROM ${spec.table} WHERE id = ?`).run(id);
    } catch (e) {
      if (e instanceof Error && e.message.includes('FOREIGN KEY')) return reply.code(409).send({ error: 'IN_USE' });
      throw e;
    }
    return reply.code(204).send();
  });
}
