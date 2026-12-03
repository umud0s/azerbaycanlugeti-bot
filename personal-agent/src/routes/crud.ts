import type { FastifyInstance } from 'fastify';
import { z, type ZodObject, type ZodRawShape } from 'zod';
import type { Db } from '../db/index.js';

export type ResourceSpec = {
  path: string;
  table: string;
  create: ZodObject<ZodRawShape>;
  searchFields: string[];
  orderBy: string;
};

export const text = (max = 500) => z.string().trim().max(max);
export const reqText = (max = 500) => z.string().trim().min(1).max(max);
export const moneyQ = z.number().int().positive().max(1_000_000_000_000);

const az = (s: unknown) => String(s ?? '').toLocaleLowerCase('az');

export function registerCrud(app: FastifyInstance, db: Db, spec: ResourceSpec): void {
  const patchSchema = spec.create.partial();
  const base = `/api/${spec.path}`;
  const get = (id: number) => db.prepare(`SELECT * FROM ${spec.table} WHERE id = ?`).get(id);

  app.get(base, async (req) => {
    const { q, status } = req.query as { q?: string; status?: string };
    const rows = (status
      ? db.prepare(`SELECT * FROM ${spec.table} WHERE status = ? ORDER BY ${spec.orderBy}`).all(status)
      : db.prepare(`SELECT * FROM ${spec.table} ORDER BY ${spec.orderBy}`).all()) as Record<string, unknown>[];
    if (!q) return rows;
    const needle = az(q);
    return rows.filter((r) => spec.searchFields.some((f) => az(r[f]).includes(needle)));
  });

  app.post(base, async (req, reply) => {
    const parsed = spec.create.safeParse(req.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: 'VALIDATION', issues: parsed.error.issues });
    const keys = Object.keys(parsed.data).filter((k) => parsed.data[k] !== undefined);
    const sql = keys.length
      ? `INSERT INTO ${spec.table} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`
      : `INSERT INTO ${spec.table} DEFAULT VALUES`;
    const info = db.prepare(sql).run(...keys.map((k) => parsed.data[k] as never));
    return reply.code(201).send(get(Number(info.lastInsertRowid)));
  });

  app.patch(`${base}/:id`, async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    if (!get(id)) return reply.code(404).send({ error: 'NOT_FOUND' });
    const parsed = patchSchema.safeParse(req.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: 'VALIDATION', issues: parsed.error.issues });
    const keys = Object.keys(parsed.data).filter((k) => parsed.data[k] !== undefined);
    if (keys.length) {
      db.prepare(`UPDATE ${spec.table} SET ${keys.map((k) => `${k} = ?`).join(',')}, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`)
        .run(...keys.map((k) => parsed.data[k] as never), id);
    }
    return get(id);
  });

  app.delete(`${base}/:id`, async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const info = db.prepare(`DELETE FROM ${spec.table} WHERE id = ?`).run(id);
    return info.changes ? reply.code(204).send() : reply.code(404).send({ error: 'NOT_FOUND' });
  });
}
