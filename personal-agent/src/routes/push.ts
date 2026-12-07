import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../db/index.js';
import { pushToAll, listSubs, type PushSender } from '../push/index.js';

const Sub = z.object({ endpoint: z.string().url().max(1000), keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(10).max(100) }) });

export function registerPush(app: FastifyInstance, db: Db, sender: PushSender | undefined): void {
  if (!sender) return;
  app.get('/api/push', async () => ({ publicKey: sender.publicKey, devices: listSubs(db).length }));
  app.post('/api/push/subscribe', async (req, reply) => {
    const p = Sub.safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: 'VALIDATION' });
    db.prepare('INSERT INTO push_subscriptions(endpoint, p256dh, auth) VALUES(?,?,?) ON CONFLICT(endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth')
      .run(p.data.endpoint, p.data.keys.p256dh, p.data.keys.auth);
    return { devices: listSubs(db).length };
  });
  app.post('/api/push/unsubscribe', async (req, reply) => {
    const p = z.object({ endpoint: z.string() }).safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: 'VALIDATION' });
    db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(p.data.endpoint);
    return reply.code(204).send();
  });
  app.post('/api/push/test', async (_req, reply) => {
    if (!listSubs(db).length) return reply.code(409).send({ error: 'NOT_SUBSCRIBED' });
    if (!(await pushToAll(db, sender, 'Yoxlama: bildirişlər işləyir.'))) return reply.code(502).send({ error: 'SEND_FAILED' });
    return reply.code(204).send();
  });
}
