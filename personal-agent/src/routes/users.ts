import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import { type Tenants, OWNER_ID, MAX_USERS } from '../tenants.js';

const body = z.object({ name: z.string().trim().min(1).max(40), password: z.string().min(8).max(200) });

/** İstifadəçiləri yalnız əsas hesab idarə edir. */
export function registerUsers(app: FastifyInstance, tenants: Tenants): void {
  app.addHook('preValidation', async (req, reply) => {
    if (req.url.split('?')[0].startsWith('/api/users') && req.tenantId !== OWNER_ID) return reply.code(403).send({ error: 'FORBIDDEN' });
  });
  const fail = (reply: import('fastify').FastifyReply, e: unknown) => {
    const m = (e as Error).message;
    if (m === 'PASSWORD_TAKEN') return reply.code(409).send({ error: 'PASSWORD_TAKEN' });
    if (m === 'LIMIT') return reply.code(409).send({ error: 'LIMIT' });
    throw e;
  };
  app.get('/api/users', async () => ({ users: tenants.legacy(), max: MAX_USERS, registered: tenants.accounts?.count() ?? 0 }));
  app.post('/api/users', async (req, reply) => {
    const p = body.safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: 'VALIDATION' });
    try { return reply.code(201).send(await tenants.add(p.data.name, p.data.password)); } catch (e) { return fail(reply, e); }
  });
  app.post('/api/users/:id/password', async (req, reply) => {
    const { id } = req.params as { id: string };
    const p = z.object({ password: z.string().min(8).max(200) }).safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: 'VALIDATION' });
    if (id === OWNER_ID || !tenants.has(id)) return reply.code(404).send({ error: 'NOT_FOUND' });
    try { await tenants.setPassword(id, p.data.password); return reply.code(204).send(); } catch (e) { return fail(reply, e); }
  });
  app.delete('/api/users/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (id === OWNER_ID || !tenants.remove(id)) return reply.code(404).send({ error: 'NOT_FOUND' });
    return reply.code(204).send();
  });
}
