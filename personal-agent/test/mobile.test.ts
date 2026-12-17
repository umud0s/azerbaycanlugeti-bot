import { describe, it, expect, afterAll } from 'vitest';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig } from '../src/config.js';
import { buildApp } from '../src/app.js';
import { openDb, migrate } from '../src/db/index.js';
import { hashPassword } from '../src/auth.js';
import { Tenants } from '../src/tenants.js';
import { totpAt } from '../src/security/totp.js';
import { verifyGoogleIdToken, type Jwk } from '../src/security/google.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bq-mob-'));
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

const AUD = 'test-client.apps.googleusercontent.com';
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256' } as unknown as Jwk;
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
function googleToken(over: Record<string, unknown> = {}, key = privateKey, kid = 'k1'): string {
  const head = b64({ alg: 'RS256', kid, typ: 'JWT' });
  const body = b64({ iss: 'https://accounts.google.com', aud: AUD, sub: '1234', email: 'Gul@Gmail.com', email_verified: true, name: 'Gül', exp: Math.floor(Date.now() / 1000) + 600, ...over });
  const sig = crypto.sign('RSA-SHA256', Buffer.from(`${head}.${body}`), key).toString('base64url');
  return `${head}.${body}.${sig}`;
}

async function setup(env: Record<string, string> = {}) {
  const dir = fs.mkdtempSync(path.join(tmp, 't-'));
  const config = loadConfig({ SESSION_SECRET: 's'.repeat(32), OWNER_PASSWORD_HASH: await hashPassword('sahib-parol-123'), DB_PATH: path.join(dir, 'app.sqlite'), BACKUP_DIR: path.join(dir, 'b'), GOOGLE_CLIENT_IDS: AUD, ...env });
  const ownerDb = openDb(config.dbPath); migrate(ownerDb);
  const tenants = Tenants.open(config, ownerDb);
  const app = buildApp({ config, db: ownerDb, tenants, googleKeys: async () => [jwk] });
  let n = 0;
  const post = (url: string, payload: unknown, headers: Record<string, string> = {}) => app.inject({ method: 'POST', url, payload: payload as never, headers, remoteAddress: `10.2.0.${++n}` });
  const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
  return { app, tenants, post, bearer };
}
const dev = { name: 'Pixel 8', platform: 'android' };
const creds = { email: 'leyla@example.com', name: 'Leyla', password: 'sakit-dəniz-2024' };

describe('mobil giriş', () => {
  it('qeydiyyat → access token ilə API → refresh dəyişir → köhnə refresh işləmir və cihaz bağlanır', async () => {
    const { app, post, bearer } = await setup();
    const r = await post('/api/mobile/register', { ...creds, device: dev });
    expect(r.statusCode).toBe(201);
    const t = r.json();
    const me = await app.inject({ method: 'GET', url: '/api/me', headers: bearer(t.accessToken) });
    expect(me.json()).toMatchObject({ name: 'Leyla', email: 'leyla@example.com' });
    expect((await app.inject({ method: 'POST', url: '/api/tasks', payload: { title: 'Mobil iş' }, headers: bearer(t.accessToken) })).statusCode).toBe(201);
    const r2 = (await post('/api/mobile/refresh', { refreshToken: t.refreshToken })).json();
    expect(r2.refreshToken).not.toBe(t.refreshToken);
    expect((await app.inject({ method: 'GET', url: '/api/me', headers: bearer(r2.accessToken) })).statusCode).toBe(200);
    // Köhnə refresh təkrar işlədilir: oğurlanma ehtimalı, cihaz tam ləğv edilir
    expect((await post('/api/mobile/refresh', { refreshToken: t.refreshToken })).statusCode).toBe(401);
    expect((await post('/api/mobile/refresh', { refreshToken: r2.refreshToken })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/api/me', headers: bearer(r2.accessToken) })).statusCode).toBe(401);
  });
  it('yanlış, saxta və vaxtı keçmiş tokenlər rədd edilir', async () => {
    const { app, post, bearer } = await setup();
    const t = (await post('/api/mobile/register', { ...creds, device: dev })).json();
    const tampered = t.accessToken.slice(0, -3) + 'abc';
    expect((await app.inject({ method: 'GET', url: '/api/me', headers: bearer(tampered) })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/api/me', headers: bearer('b.owner.d1.9999999999999.00') })).statusCode).toBe(401);
    expect((await post('/api/mobile/refresh', { refreshToken: 'uydurma' })).statusCode).toBe(401);
  });
  it('e-poçt ilə giriş, cihaz siyahısı və cihazı ləğv etmək; çıxış cihazı bağlayır', async () => {
    const { app, post, bearer } = await setup();
    await post('/api/mobile/register', { ...creds, device: dev });
    expect((await post('/api/mobile/login', { email: creds.email, password: 'yanlis-parol-1', device: dev })).statusCode).toBe(401);
    const a = (await post('/api/mobile/login', { email: creds.email, password: creds.password, device: { name: 'iPhone', platform: 'ios' } })).json();
    const list = (await app.inject({ method: 'GET', url: '/api/account/devices', headers: bearer(a.accessToken) })).json().devices as { id: string; name: string; current: boolean }[];
    expect(list.map((d) => d.name).sort()).toEqual(['Pixel 8', 'iPhone']);
    const other = list.find((d) => !d.current)!;
    expect((await app.inject({ method: 'DELETE', url: `/api/account/devices/${other.id}`, headers: bearer(a.accessToken) })).statusCode).toBe(204);
    expect((await app.inject({ method: 'GET', url: '/api/account/devices', headers: bearer(a.accessToken) })).json().devices).toHaveLength(1);
    expect((await app.inject({ method: 'POST', url: '/api/mobile/logout', headers: bearer(a.accessToken) })).statusCode).toBe(204);
    expect((await app.inject({ method: 'GET', url: '/api/me', headers: bearer(a.accessToken) })).statusCode).toBe(401);
  });
  it('parol dəyişəndə bütün mobil cihazlar bağlanır; 2FA kodu mobil girişdə də tələb olunur', async () => {
    const { app, post, bearer } = await setup();
    const t = (await post('/api/mobile/register', { ...creds, device: dev })).json();
    const start = (await app.inject({ method: 'POST', url: '/api/settings/2fa/start', headers: bearer(t.accessToken) })).json();
    expect(start.secret).toBeTruthy();
    const code = totpAt(start.secret, Math.floor(Date.now() / 30_000));
    expect((await app.inject({ method: 'POST', url: '/api/settings/2fa/enable', payload: { code }, headers: bearer(t.accessToken) })).statusCode).toBe(200);
    const need = await post('/api/mobile/login', { email: creds.email, password: creds.password, device: dev });
    expect(need.json()).toEqual({ error: 'CODE_REQUIRED' });
    expect((await post('/api/mobile/login', { email: creds.email, password: creds.password, code: '000000', device: dev })).json()).toEqual({ error: 'BAD_CODE' });
    const ch = await app.inject({ method: 'POST', url: '/api/account/password', payload: { current: creds.password, next: 'yeni-sakit-dəniz-55' }, headers: bearer(t.accessToken) });
    expect(ch.statusCode).toBe(204);
    expect((await app.inject({ method: 'GET', url: '/api/me', headers: bearer(t.accessToken) })).statusCode).toBe(401);
  });
});

describe('Google ilə giriş', () => {
  it('token yoxlanışı: imza, auditoriya, vaxt, e-poçt təsdiqi', async () => {
    const keys = async () => [jwk];
    expect(await verifyGoogleIdToken(googleToken(), [AUD], keys)).toMatchObject({ email: 'gul@gmail.com', name: 'Gül' });
    expect(await verifyGoogleIdToken(googleToken({ aud: 'basqa' }), [AUD], keys)).toBeNull();
    expect(await verifyGoogleIdToken(googleToken({ exp: 1 }), [AUD], keys)).toBeNull();
    expect(await verifyGoogleIdToken(googleToken({ email_verified: false }), [AUD], keys)).toBeNull();
    expect(await verifyGoogleIdToken(googleToken({ iss: 'https://evil.example' }), [AUD], keys)).toBeNull();
    const other = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
    expect(await verifyGoogleIdToken(googleToken({}, other), [AUD], keys)).toBeNull();
    expect(await verifyGoogleIdToken(googleToken({}, privateKey, 'yoxdur'), [AUD], keys)).toBeNull();
    expect(await verifyGoogleIdToken(googleToken(), [], keys)).toBeNull();
  });
  it('yeni istifadəçi hesab alır, eyni e-poçt təkrar girir, parolsuz hesaba parol təyin olunur', async () => {
    const { app, post, bearer } = await setup();
    const g = await post('/api/mobile/google', { idToken: googleToken(), device: dev });
    expect(g.statusCode).toBe(200);
    const t = g.json();
    expect(t.user).toMatchObject({ name: 'Gül', email: 'gul@gmail.com', owner: false });
    const again = (await post('/api/mobile/google', { idToken: googleToken(), device: dev })).json();
    expect(again.user.id).toBe(t.user.id);
    // parolsuz hesab: e-poçt + boş parol ilə girmək olmur
    expect((await post('/api/mobile/login', { email: 'gul@gmail.com', password: '', device: dev })).statusCode).toBe(401);
    expect((await app.inject({ method: 'POST', url: '/api/account/password', payload: { next: 'google-sonra-parol-77' }, headers: bearer(t.accessToken) })).statusCode).toBe(204);
    expect((await post('/api/mobile/login', { email: 'gul@gmail.com', password: 'google-sonra-parol-77', device: dev })).statusCode).toBe(200);
  });
  it('saxta token, bağlı Google və hesabı silmək üçün yenidən təsdiq', async () => {
    const { app, post, bearer } = await setup();
    expect((await post('/api/mobile/google', { idToken: 'saxta', device: dev })).json()).toEqual({ error: 'BAD_GOOGLE_TOKEN' });
    const off = await setup({ GOOGLE_CLIENT_IDS: '' });
    expect((await off.post('/api/mobile/google', { idToken: googleToken(), device: dev })).json()).toEqual({ error: 'GOOGLE_DISABLED' });
    const t = (await post('/api/mobile/google', { idToken: googleToken(), device: dev })).json();
    const del = (body: unknown) => app.inject({ method: 'DELETE', url: '/api/account', payload: body as never, headers: bearer(t.accessToken) });
    expect((await del({ idToken: googleToken({ email: 'basqa@gmail.com' }) })).statusCode).toBe(401);
    expect((await del({})).statusCode).toBe(401);
    expect((await del({ idToken: googleToken() })).statusCode).toBe(204);
    expect((await app.inject({ method: 'GET', url: '/api/me', headers: bearer(t.accessToken) })).statusCode).toBe(401);
  });
  it('qeydiyyat bağlıdırsa Google ilə yeni hesab açılmır', async () => {
    const { post } = await setup({ REGISTRATION: 'closed' });
    expect((await post('/api/mobile/google', { idToken: googleToken(), device: dev })).json()).toEqual({ error: 'REGISTRATION_CLOSED' });
  });
});
