import crypto from 'node:crypto';
import { promisify } from 'node:util';
import fastifyCookie from '@fastify/cookie';
import type { FastifyInstance } from 'fastify';
import type { Config } from './config.js';
import { twofaEnabled, checkSecondFactor, logLogin } from './security/twofa.js';
import { OWNER_ID, type Tenants } from './tenants.js';
import { checkPassword } from './security/password.js';
import { verifyGoogleIdToken, fetchGoogleKeys, type GoogleKeys, type GoogleIdentity } from './security/google.js';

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
const PUBLIC = new Set(['/api/health', '/api/login', '/api/register', '/api/mobile/login', '/api/mobile/register', '/api/mobile/google', '/api/mobile/refresh']);
const ACCESS_MS = 15 * 60 * 1000;
const REFRESH_MS = 90 * 24 * 3600 * 1000;
const REG_PER_HOUR = 5;
const ACCOUNT_FAILS = 8;
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@.]{2,}$/;

function sign(secret: string, payload: string): string {
  return crypto.createHmac('sha256', secret).update(payload).digest('hex');
}
/** Qeydiyyatlı hesabın tokeni sessiya nömrəsini (sv) də daşıyır: parol dəyişəndə köhnə tokenlər işləmir. */
function makeToken(secret: string, id: string, now: number, sv: number): string {
  const exp = String(now + SESSION_MS);
  if (sv === 0) return `${id}.${exp}.${sign(secret, `${id}.${exp}`)}`;
  return `${id}.${exp}.${sv}.${sign(secret, `${id}.${exp}.${sv}`)}`;
}
/** İstifadəçi id-sini qaytarır. Köhnə (id-siz) sessiyalar əsas hesaba aiddir. */
function readToken(secret: string, token: string | undefined, now: number, versionOf: (id: string) => number): string | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length < 2 || parts.length > 4) return null;
  const sv = parts.length === 4 ? Number(parts[2]) : 0;
  const [id, exp, sig] = parts.length === 2 ? [OWNER_ID, parts[0], parts[1]] : parts.length === 3 ? parts : [parts[0], parts[1], parts[3]];
  if (!id || !exp || !sig) return null;
  const good = sign(secret, parts.length === 2 ? exp : parts.length === 3 ? `${id}.${exp}` : `${id}.${exp}.${parts[2]}`);
  if (sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return null;
  if (!(Number(exp) > now)) return null;
  return sv === versionOf(id) ? id : null;
}

/** Mobil giriş tokeni (qısa ömürlü): b.<hesab>.<cihaz>.<bitmə>.<imza>. */
function makeAccessToken(secret: string, id: string, deviceId: string, now: number): { token: string; expiresAt: number } {
  const exp = now + ACCESS_MS;
  const body = `b.${id}.${deviceId}.${exp}`;
  return { token: `${body}.${sign(secret, body)}`, expiresAt: exp };
}
function readAccessToken(secret: string, token: string, now: number): { id: string; deviceId: string } | null {
  const p = token.split('.');
  if (p.length !== 5 || p[0] !== 'b') return null;
  const good = sign(secret, p.slice(0, 4).join('.'));
  if (p[4].length !== good.length || !crypto.timingSafeEqual(Buffer.from(p[4]), Buffer.from(good))) return null;
  return Number(p[3]) > now ? { id: p[1], deviceId: p[2] } : null;
}

export function registerAuth(app: FastifyInstance, config: Config, tenants: Tenants, googleKeys: GoogleKeys = fetchGoogleKeys): void {
  app.register(fastifyCookie);
  app.decorateRequest('tenantId', '');
  app.decorateRequest('deviceId', undefined);
  const fails = new Map<string, { n: number; until: number }>();

  app.addHook('onRequest', async (req, reply) => {
    const path = req.url.split('?')[0];
    if (!path.startsWith('/api/') || PUBLIC.has(path)) return;
    const now = Date.now();
    const bearer = /^Bearer (.+)$/.exec(String(req.headers.authorization ?? ''))?.[1];
    let id: string | null = null;
    if (bearer) {
      const t = readAccessToken(config.sessionSecret, bearer, now);
      if (t && tenants.accounts?.deviceActive(t.deviceId, t.id, now)) { id = t.id; req.deviceId = t.deviceId; }
    } else {
      id = readToken(config.sessionSecret, req.cookies?.[COOKIE], now, (i) => tenants.sessionVersion(i));
    }
    if (!id || !tenants.has(id)) return reply.code(401).send({ error: 'UNAUTHORIZED' });
    req.tenantId = id;
  });
  // Gövdə oxunandan sonra: bundan sonrakı hər şey (route-lar) bu istifadəçinin bazası ilə işləyir.
  app.addHook('preHandler', (req, _reply, done) => {
    if (req.tenantId) tenants.enter(req.tenantId, done); else done();
  });

  // Başqa saytdan gələn dəyişdirici sorğuları rədd et (cookie SameSite=strict ilə birlikdə ikinci qat).
  app.addHook('onRequest', async (req, reply) => {
    if (req.method === 'GET' || req.method === 'HEAD' || !req.url.startsWith('/api/')) return;
    const origin = req.headers.origin;
    if (!origin) return;
    let host = '';
    try { host = new URL(origin).host; } catch { /* aşağıda rədd edilir */ }
    if (host !== req.headers.host) return reply.code(403).send({ error: 'BAD_ORIGIN' });
  });

  const emailFails = new Map<string, { n: number; until: number }>();
  const regLog = new Map<string, number[]>();
  const setSession = (reply: import('fastify').FastifyReply, id: string, now: number) =>
    reply.setCookie(COOKIE, makeToken(config.sessionSecret, id, now, tenants.sessionVersion(id)), {
      httpOnly: true, secure: true, sameSite: 'strict', path: '/', maxAge: SESSION_MS / 1000,
    });

  type Outcome = { user: import('./tenants.js').User } | { status: number; error: string };
  type FastifyReq = import('fastify').FastifyRequest;

  /** Qeydiyyat sürəti: bir IP-dən saatda REG_PER_HOUR hesab. */
  const regAllowed = (ip: string, now: number): boolean => {
    const recent = (regLog.get(ip) ?? []).filter((t) => now - t < 3600_000);
    if (recent.length >= REG_PER_HOUR) return false;
    recent.push(now); regLog.set(ip, recent);
    return true;
  };
  const canCreateAccount = () => !!config.registration && !!tenants.accounts && tenants.accounts.count() < config.maxAccounts;

  /** Parol (və ya Google ilə təsdiqlənmiş şəxs) + 2FA yoxlaması, cəhd limitləri və jurnal. Cookie və mobil giriş eyni qaydadan keçir. */
  async function authenticate(req: FastifyReq, body: { email?: unknown; password?: unknown; code?: unknown }, google: GoogleIdentity | null): Promise<Outcome> {
    const ip = req.ip;
    const ua = req.headers['user-agent'];
    const now = Date.now();
    let logDb = tenants.dbOf(OWNER_ID);
    const log = (o: Parameters<typeof logLogin>[3]) => logLogin(logDb, ip, ua, o);
    const email = google ? google.email : typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const rec = fails.get(ip);
    const erec = email ? emailFails.get(email) : undefined;
    if ((rec && rec.n >= MAX_FAILS && now < rec.until) || (erec && erec.n >= ACCOUNT_FAILS && now < erec.until)) {
      log('locked');
      return { status: 429, error: 'TOO_MANY_ATTEMPTS' };
    }
    let user: import('./tenants.js').User | null = null;
    if (google) {
      const existed = !!tenants.accounts?.byEmail(google.email);
      if (!existed && !regAllowed(ip, now)) return { status: 429, error: 'TOO_MANY_ATTEMPTS' };
      user = await tenants.signInWithGoogle(google.email, google.name, canCreateAccount);
      if (!user) return { status: 403, error: config.registration ? 'REGISTRATION_FULL' : 'REGISTRATION_CLOSED' };
    } else {
      // E-poçt yazılıbsa qeydiyyatlı hesab axtarılır; boşdursa əsas hesab və köhnə tip (parolla girən) hesablar.
      const pw = typeof body.password === 'string' ? body.password : null;
      user = pw === null ? null : email ? await tenants.findByEmail(email, pw) : await tenants.findByPassword(pw);
    }
    if (user) logDb = tenants.dbOf(user.id);
    const fail = (o: 'wrong_password' | 'wrong_code', error: string): Outcome => {
      const n = (rec && now < rec.until ? rec.n : 0) + 1;
      fails.set(ip, { n, until: now + LOCK_MS });
      if (email) emailFails.set(email, { n: (erec && now < erec.until ? erec.n : 0) + 1, until: now + LOCK_MS });
      log(o);
      return { status: 401, error };
    };
    if (!user) return fail('wrong_password', 'BAD_PASSWORD');
    if (twofaEnabled(logDb)) {
      // Giriş məlumatı düzgündür, kod hələ yoxdur: bu cəhd sayılmır, istifadəçidən kod istənir.
      if (typeof body.code !== 'string' || body.code.trim() === '') return { status: 401, error: 'CODE_REQUIRED' };
      if (!checkSecondFactor(logDb, body.code, now)) return fail('wrong_code', 'BAD_CODE');
    }
    fails.delete(ip);
    if (email) emailFails.delete(email);
    log('ok');
    return { user };
  }

  /** E-poçt + ad + parol ilə yeni hesab. */
  async function signUp(req: FastifyReq, b: { email?: unknown; name?: unknown; password?: unknown }): Promise<Outcome> {
    const now = Date.now();
    if (!config.registration || !tenants.accounts) return { status: 403, error: 'REGISTRATION_CLOSED' };
    if (!regAllowed(req.ip, now)) return { status: 429, error: 'TOO_MANY_ATTEMPTS' };
    const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
    const name = typeof b.name === 'string' ? b.name.trim().replace(/\s+/g, ' ') : '';
    const pw = typeof b.password === 'string' ? b.password : '';
    if (!EMAIL_RE.test(email)) return { status: 400, error: 'BAD_EMAIL' };
    if (name.length < 1 || name.length > 40) return { status: 400, error: 'BAD_NAME' };
    const problem = checkPassword(pw, email, name);
    if (problem) return { status: 400, error: problem };
    if (tenants.accounts.count() >= config.maxAccounts) return { status: 503, error: 'REGISTRATION_FULL' };
    try {
      const user = await tenants.register(email, name, pw);
      logLogin(tenants.dbOf(user.id), req.ip, req.headers['user-agent'], 'ok');
      return { user };
    } catch (e) {
      if ((e as Error).message === 'EMAIL_TAKEN') return { status: 409, error: 'EMAIL_TAKEN' };
      throw e;
    }
  }

  const send = (reply: import('fastify').FastifyReply, o: { status: number; error: string }) => reply.code(o.status).send({ error: o.error });

  app.post('/api/login', async (req, reply) => {
    const o = await authenticate(req, (req.body ?? {}) as never, null);
    if ('error' in o) return send(reply, o);
    setSession(reply, o.user.id, Date.now());
    return reply.code(204).send();
  });
  /** Açıq qeydiyyat: hər kəs özü hesab açır, hesabın ayrı bazası yaranır. */
  app.post('/api/register', async (req, reply) => {
    const o = await signUp(req, (req.body ?? {}) as never);
    if ('error' in o) return send(reply, o);
    setSession(reply, o.user.id, Date.now());
    return reply.code(201).send({ ok: true });
  });

  // ---------------- Mobil tətbiq: cookie əvəzinə Bearer token + cihaz başına yenilənmə tokeni ----------------
  type DeviceInfo = { name: string; platform: string };
  const deviceOf = (b: unknown): DeviceInfo => {
    const d = ((b ?? {}) as { device?: { name?: unknown; platform?: unknown } }).device ?? {};
    return { name: typeof d.name === 'string' && d.name.trim() ? d.name.trim() : 'Mobile', platform: typeof d.platform === 'string' ? d.platform : 'unknown' };
  };
  const issue = (user: import('./tenants.js').User, dev: DeviceInfo) => {
    const now = Date.now();
    const accounts = tenants.accounts!;
    const d = accounts.createDevice(user.id, dev.name, dev.platform, now, REFRESH_MS);
    const access = makeAccessToken(config.sessionSecret, user.id, d.id, now);
    return { accessToken: access.token, accessExpiresAt: access.expiresAt, refreshToken: d.refresh, user: { id: user.id, name: user.name, email: user.email ?? null, owner: user.owner } };
  };
  const mobileReady = (reply: import('fastify').FastifyReply): boolean => {
    if (tenants.accounts) return true;
    reply.code(503).send({ error: 'MOBILE_DISABLED' });
    return false;
  };

  app.post('/api/mobile/login', async (req, reply) => {
    if (!mobileReady(reply)) return;
    const o = await authenticate(req, (req.body ?? {}) as never, null);
    if ('error' in o) return send(reply, o);
    return issue(o.user, deviceOf(req.body));
  });
  app.post('/api/mobile/register', async (req, reply) => {
    if (!mobileReady(reply)) return;
    const o = await signUp(req, (req.body ?? {}) as never);
    if ('error' in o) return send(reply, o);
    return reply.code(201).send(issue(o.user, deviceOf(req.body)));
  });
  app.post('/api/mobile/google', async (req, reply) => {
    if (!mobileReady(reply)) return;
    if (config.googleClientIds.length === 0) return reply.code(503).send({ error: 'GOOGLE_DISABLED' });
    const b = (req.body ?? {}) as { idToken?: unknown; code?: unknown };
    const id = typeof b.idToken === 'string' ? await verifyGoogleIdToken(b.idToken, config.googleClientIds, googleKeys) : null;
    if (!id) return reply.code(401).send({ error: 'BAD_GOOGLE_TOKEN' });
    const o = await authenticate(req, { code: b.code }, id);
    if ('error' in o) return send(reply, o);
    return issue(o.user, deviceOf(req.body));
  });
  app.post('/api/mobile/refresh', async (req, reply) => {
    if (!mobileReady(reply)) return;
    const b = (req.body ?? {}) as { refreshToken?: unknown };
    if (typeof b.refreshToken !== 'string') return reply.code(401).send({ error: 'UNAUTHORIZED' });
    const now = Date.now();
    const r = tenants.accounts!.rotate(b.refreshToken, now, REFRESH_MS);
    if (!r || r === 'reuse' || !tenants.has(r.tenantId)) return reply.code(401).send({ error: 'UNAUTHORIZED' });
    const access = makeAccessToken(config.sessionSecret, r.tenantId, r.id, now);
    return { accessToken: access.token, accessExpiresAt: access.expiresAt, refreshToken: r.refresh };
  });
  app.post('/api/mobile/logout', async (req, reply) => {
    if (req.deviceId) tenants.accounts?.revokeDevice(req.tenantId, req.deviceId);
    return reply.code(204).send();
  });
  /** Hesaba girmiş cihazlar (mobil). Hər birini ayrıca ləğv etmək olar. */
  app.get('/api/account/devices', async (req) => ({
    devices: (tenants.accounts?.devices(req.tenantId) ?? []).map((d) => ({ id: d.id, name: d.name, platform: d.platform, created_at: d.created_at, last_seen_at: d.last_seen_at, current: d.id === req.deviceId })),
  }));
  app.delete('/api/account/devices/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!tenants.accounts?.revokeDevice(req.tenantId, id)) return reply.code(404).send({ error: 'NOT_FOUND' });
    return reply.code(204).send();
  });

  app.post('/api/logout', async (_req, reply) => {
    reply.clearCookie(COOKIE, { path: '/' });
    return reply.code(204).send();
  });
  app.get('/api/me', async (req) => ({ ok: true, ...tenants.get(req.tenantId)! }));

  // Hesabın öz əməliyyatları (əsas hesab parolunu .env-dən idarə edir, buradan dəyişmir).
  const notOwner = (id: string) => id !== OWNER_ID;
  app.post('/api/account/password', async (req, reply) => {
    const b = (req.body ?? {}) as { current?: unknown; next?: unknown };
    const id = req.tenantId;
    if (!notOwner(id)) return reply.code(403).send({ error: 'FORBIDDEN' });
    if (typeof b.next !== 'string') return reply.code(400).send({ error: 'VALIDATION' });
    const me = tenants.get(id)!;
    // Google ilə açılmış hesabın parolu yoxdur: ilk parol cari parolsuz təyin olunur.
    if (tenants.accounts?.hasPassword(id) !== false) {
      if (typeof b.current !== 'string' || !(await tenants.checkPassword(id, b.current))) return reply.code(401).send({ error: 'BAD_PASSWORD' });
    }
    const problem = checkPassword(b.next, me.email ?? '', me.name);
    if (problem) return reply.code(400).send({ error: problem });
    try { await tenants.setPassword(id, b.next); } catch (e) { if ((e as Error).message === 'PASSWORD_TAKEN') return reply.code(409).send({ error: 'PASSWORD_TAKEN' }); throw e; }
    setSession(reply, id, Date.now());
    return reply.code(204).send();
  });
  app.post('/api/account/logout-all', async (req, reply) => {
    const id = req.tenantId;
    if (!notOwner(id) || !tenants.accounts?.byId(id)) return reply.code(403).send({ error: 'FORBIDDEN' });
    tenants.accounts.revokeSessions(id);
    reply.clearCookie(COOKIE, { path: '/' });
    return reply.code(204).send();
  });
  /** Hesabı və bütün məlumatı birdəfəlik silir (mağaza qaydaları da bunu tələb edir). */
  app.delete('/api/account', async (req, reply) => {
    const id = req.tenantId;
    const b = (req.body ?? {}) as { password?: unknown; idToken?: unknown };
    if (!notOwner(id)) return reply.code(403).send({ error: 'FORBIDDEN' });
    if (tenants.accounts?.hasPassword(id) === false) {
      // Parolsuz (Google) hesab: eyni Google hesabı ilə yenidən təsdiq tələb olunur.
      const g = typeof b.idToken === 'string' ? await verifyGoogleIdToken(b.idToken, config.googleClientIds, googleKeys) : null;
      if (!g || g.email !== tenants.get(id)?.email) return reply.code(401).send({ error: 'BAD_GOOGLE_TOKEN' });
    } else if (typeof b.password !== 'string' || !(await tenants.checkPassword(id, b.password))) return reply.code(401).send({ error: 'BAD_PASSWORD' });
    tenants.remove(id);
    reply.clearCookie(COOKIE, { path: '/' });
    return reply.code(204).send();
  });
}

declare module 'fastify' { interface FastifyRequest { tenantId: string; deviceId?: string } }
