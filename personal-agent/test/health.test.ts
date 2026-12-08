import { describe, it, expect } from 'vitest';
import { loadConfig } from '../src/config.js';
import { buildApp } from '../src/app.js';

const env = { SESSION_SECRET: 'x'.repeat(32), OWNER_PASSWORD_HASH: 'scrypt$a$b' };

describe('config', () => {
  it('throws naming the missing SESSION_SECRET', () => {
    expect(() => loadConfig({})).toThrow(/SESSION_SECRET/);
  });
  it('throws naming the missing OWNER_PASSWORD_HASH', () => {
    expect(() => loadConfig({ SESSION_SECRET: 'x'.repeat(32) })).toThrow(/OWNER_PASSWORD_HASH/);
  });
  it('applies defaults', () => {
    const c = loadConfig(env);
    expect(c.port).toBe(3000);
    expect(c.tz).toBe('Asia/Baku');
  });
});

describe('GET /api/health', () => {
  it('returns ok without auth', async () => {
    const app = buildApp({ config: loadConfig(env), db: null as never });
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ ok: true });
    expect(typeof res.json().version).toBe('string');
  });
});
