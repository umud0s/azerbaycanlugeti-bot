import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../db/index.js';
import { newSecret, otpauthUri } from '../security/totp.js';
import { twofaEnabled, pendingSecret, setPending, enableTwofa, checkSecondFactor, disableTwofa, recoveryLeft, recentLogins } from '../security/twofa.js';

export function registerSecurity(app: FastifyInstance, db: Db, nowFn: () => Date = () => new Date()): void {
  app.get('/api/settings/security', async () => ({
    twofa: twofaEnabled(db),
    recovery_left: twofaEnabled(db) ? recoveryLeft(db) : 0,
    logins: recentLogins(db),
  }));

  app.post('/api/settings/2fa/start', async (_req, reply) => {
    if (twofaEnabled(db)) return reply.code(409).send({ error: 'ALREADY_ENABLED' });
    const secret = pendingSecret(db) ?? newSecret();
    setPending(db, secret);
    return { secret, uri: otpauthUri(secret, 'baygus.online') };
  });

  const Code = z.object({ code: z.string().trim().min(6).max(20) });
  app.post('/api/settings/2fa/enable', async (req, reply) => {
    const p = Code.safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: 'VALIDATION' });
    const codes = enableTwofa(db, p.data.code, nowFn().getTime());
    if (!codes) return reply.code(400).send({ error: 'BAD_CODE' });
    return { recovery: codes };
  });

  app.post('/api/settings/2fa/disable', async (req, reply) => {
    const p = Code.safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: 'VALIDATION' });
    if (!twofaEnabled(db)) return reply.code(204).send();
    if (!checkSecondFactor(db, p.data.code, nowFn().getTime())) return reply.code(400).send({ error: 'BAD_CODE' });
    disableTwofa(db);
    return reply.code(204).send();
  });
}
