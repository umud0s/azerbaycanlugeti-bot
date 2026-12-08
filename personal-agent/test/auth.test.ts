import { describe, it, expect, beforeAll } from 'vitest';
import { loadConfig } from '../src/config.js';
import { buildApp } from '../src/app.js';
import { hashPassword, verifyPassword } from '../src/auth.js';
import { openDb, migrate } from '../src/db/index.js';

let hash = '';
beforeAll(async () => { hash = await hashPassword('düzgün-parol-123'); });

function mk() {
  const config = loadConfig({ SESSION_SECRET: 's'.repeat(32), OWNER_PASSWORD_HASH: hash });
  const db = openDb(':memory:'); migrate(db);
  return buildApp({ config, db });
}
const login = (app: ReturnType<typeof mk>, password: string, ip = '10.0.0.1') =>
  app.inject({ method: 'POST', url: '/api/login', payload: { password }, remoteAddress: ip });

describe('password hashing', () => {
  it('verifies the right password and rejects the wrong one', async () => {
    expect(await verifyPassword('düzgün-parol-123', hash)).toBe(true);
    expect(await verifyPassword('səhv', hash)).toBe(false);
    expect(hash.startsWith('scrypt:')).toBe(true);
  });
});

describe('login', () => {
  it('rejects a wrong password with 401', async () => {
    expect((await login(mk(), 'səhv')).statusCode).toBe(401);
  });
  it('accepts the right password, sets a session cookie, and /api/me works with it', async () => {
    const app = mk();
    const res = await login(app, 'düzgün-parol-123');
    expect(res.statusCode).toBe(204);
    const raw = String(res.headers['set-cookie']);
    expect(raw).toMatch(/HttpOnly/i);
    expect(raw).toMatch(/SameSite=Strict/i);
    const cookie = raw.split(';')[0];
    const me = await app.inject({ method: 'GET', url: '/api/me', headers: { cookie } });
    expect(me.statusCode).toBe(200);
  });
  it('/api/me without a cookie is 401', async () => {
    expect((await mk().inject({ method: 'GET', url: '/api/me' })).statusCode).toBe(401);
  });
  it('a tampered cookie is 401', async () => {
    const app = mk();
    const raw = String((await login(app, 'düzgün-parol-123')).headers['set-cookie']);
    const cookie = raw.split(';')[0] + 'x';
    expect((await app.inject({ method: 'GET', url: '/api/me', headers: { cookie } })).statusCode).toBe(401);
  });
  it('blocks the 6th attempt with 429 even with the right password', async () => {
    const app = mk();
    for (let i = 0; i < 5; i++) expect((await login(app, 'səhv', '10.0.0.9')).statusCode).toBe(401);
    expect((await login(app, 'düzgün-parol-123', '10.0.0.9')).statusCode).toBe(429);
  });
  it('rate limit follows the client address from X-Forwarded-For (behind Caddy)', async () => {
    const app = mk();
    const attempt = (xff: string, password: string) =>
      app.inject({ method: 'POST', url: '/api/login', payload: { password }, remoteAddress: '172.18.0.2', headers: { 'x-forwarded-for': xff } });
    for (let i = 0; i < 5; i++) await attempt('203.0.113.7', 'səhv');
    expect((await attempt('203.0.113.7', 'düzgün-parol-123')).statusCode).toBe(429);
    expect((await attempt('198.51.100.9', 'düzgün-parol-123')).statusCode).toBe(204);
  });
  it('health stays public', async () => {
    expect((await mk().inject({ method: 'GET', url: '/api/health' })).statusCode).toBe(200);
  });
});
