import crypto from 'node:crypto';
import { promisify } from 'node:util';
import fastifyCookie from '@fastify/cookie';
import type { FastifyInstance } from 'fastify';
import type { Config } from './config.js';
import type { Db } from './db/index.js';
import { twofaEnabled, checkSecondFactor, logLogin } from './security/twofa.js';

const scrypt = promisify(crypto.scrypt) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

export async function hashPassword(plain: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(plain.normalize('NFKC'), salt, 64);
  // ':' ayırıcısı seçilib ki, hash `.env` və docker compose-da `$` kimi şərh olunmasın.
  return `scrypt:${salt.toString('hex')}:${key.toString('hex')}`;
}

export async function verifyPassword(plain: string, stored: string): Promise<boolean> {
  const [tag, saltHex, keyHex] = stored.split(':');
  if (tag !== 'scrypt' || !saltHex || !keyHex) return false;
  const expected = Buffer.from(keyHex, 'hex');
  const actual = await scrypt(plain.normalize('NFKC'), Buffer.from(saltHex, 'hex'), expected.length);
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

const COOKIE = 'sid';
const SESSION_MS = 365 * 24 * 3600 * 1000;
const MAX_FAILS = 5;
const LOCK_MS = 15 * 60 * 1000;
const PUBLIC = new Set(['/api/health', '/api/login']);

function sign(secret: string, payload: string): string {
  return crypto.createHmac('sha256', secret).update(payload).digest('hex');
}
function makeToken(secret: string, now: number): string {
  const exp = String(now + SESSION_MS);
  return `${exp}.${sign(secret, exp)}`;
}
function validToken(secret: string, token: string | undefined, now: number): boolean {
  if (!token) return false;
  const [exp, sig] = token.split('.');
  if (!exp || !sig) return false;
  const good = sign(secret, exp);
  if (sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return false;
  return Number(exp) > now;
}

export function registerAuth(app: FastifyInstance, config: Config, db?: Db): void {
  app.register(fastifyCookie);
  const fails = new Map<string, { n: number; until: number }>();

  app.addHook('onRequest', async (req, reply) => {
    const path = req.url.split('?')[0];
    if (!path.startsWith('/api/') || PUBLIC.has(path)) return;
    if (!validToken(config.sessionSecret, req.cookies?.[COOKIE], Date.now())) {
      return reply.code(401).send({ error: 'UNAUTHORIZED' });
    }
  });

  app.post('/api/login', async (req, reply) => {
    const ip = req.ip;
    const ua = req.headers['user-agent'];
    const now = Date.now();
    const log = (o: Parameters<typeof logLogin>[3]) => { if (db) logLogin(db, ip, ua, o); };
    const rec = fails.get(ip);
    if (rec && rec.n >= MAX_FAILS && now < rec.until) { log('locked'); return reply.code(429).send({ error: 'TOO_MANY_ATTEMPTS' }); }
    const body = (req.body ?? {}) as { password?: unknown; code?: unknown };
    const ok = typeof body.password === 'string' && (await verifyPassword(body.password, config.ownerPasswordHash));
    const fail = (o: 'wrong_password' | 'wrong_code', error: string) => {
      const n = (rec && now < rec.until ? rec.n : 0) + 1;
      fails.set(ip, { n, until: now + LOCK_MS });
      log(o);
      return reply.code(401).send({ error });
    };
    if (!ok) return fail('wrong_password', 'BAD_PASSWORD');
    if (db && twofaEnabled(db)) {
      // Parol düzgündür, kod hələ yoxdur: bu cəhd sayılmır, istifadəçidən kod istənir.
      if (typeof body.code !== 'string' || body.code.trim() === '') return reply.code(401).send({ error: 'CODE_REQUIRED' });
      if (!checkSecondFactor(db, body.code, now)) return fail('wrong_code', 'BAD_CODE');
    }
    fails.delete(ip);
    log('ok');
    reply.setCookie(COOKIE, makeToken(config.sessionSecret, now), {
      httpOnly: true, secure: true, sameSite: 'strict', path: '/', maxAge: SESSION_MS / 1000,
    });
    return reply.code(204).send();
  });

  app.post('/api/logout', async (_req, reply) => {
    reply.clearCookie(COOKIE, { path: '/' });
    return reply.code(204).send();
  });
  app.get('/api/me', async () => ({ ok: true }));
}
