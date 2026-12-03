import { loadConfig } from '../src/config.js';
import { buildApp } from '../src/app.js';
import { openDb, migrate } from '../src/db/index.js';
import { hashPassword } from '../src/auth.js';

let cachedHash: string | undefined;

export async function makeApp() {
  cachedHash ??= await hashPassword('test-parol-123');
  const config = loadConfig({ SESSION_SECRET: 's'.repeat(32), OWNER_PASSWORD_HASH: cachedHash });
  const db = openDb(':memory:');
  migrate(db);
  const app = buildApp({ config, db });
  const res = await app.inject({ method: 'POST', url: '/api/login', payload: { password: 'test-parol-123' } });
  const cookie = String(res.headers['set-cookie']).split(';')[0];
  const call = (method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string, payload?: unknown) =>
    app.inject({ method, url, payload: payload as never, headers: { cookie } });
  return { app, db, call, cookie };
}
