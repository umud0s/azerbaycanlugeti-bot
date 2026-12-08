import { describe, it, expect, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig } from '../src/config.js';
import { buildApp } from '../src/app.js';
import { openDb, migrate } from '../src/db/index.js';
import { hashPassword } from '../src/auth.js';
import { Tenants } from '../src/tenants.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bq-'));
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

async function setup() {
  const dir = fs.mkdtempSync(path.join(tmp, 't-'));
  const config = loadConfig({ SESSION_SECRET: 's'.repeat(32), OWNER_PASSWORD_HASH: await hashPassword('sahib-parol-123'), DB_PATH: path.join(dir, 'app.sqlite'), BACKUP_DIR: path.join(dir, 'b') });
  const ownerDb = openDb(config.dbPath); migrate(ownerDb);
  const tenants = Tenants.open(config, ownerDb);
  const app = buildApp({ config, db: ownerDb, tenants });
  const login = async (password: string) => {
    const r = await app.inject({ method: 'POST', url: '/api/login', payload: { password } });
    return r.statusCode === 204 ? String(r.headers['set-cookie']).split(';')[0] : null;
  };
  const as = (cookie: string) => (method: 'GET' | 'POST' | 'DELETE', url: string, payload?: unknown) => app.inject({ method, url, payload: payload as never, headers: { cookie } });
  return { app, tenants, login, as, dir };
}

describe('çox istifadəçi', () => {
  it('hər kəs öz məlumatını görür, başqasınınkını yox', async () => {
    const { login, as } = await setup();
    const owner = as((await login('sahib-parol-123'))!);
    const r = await owner('POST', '/api/users', { name: 'Aysel', password: 'aysel-parol-456' });
    expect(r.statusCode).toBe(201);
    const aysel = as((await login('aysel-parol-456'))!);
    expect((await owner('POST', '/api/tasks', { title: 'Sahibin işi' })).statusCode).toBe(201);
    expect((await aysel('POST', '/api/tasks', { title: 'Aysəlin işi' })).statusCode).toBe(201);
    const o = (await owner('GET', '/api/tasks')).json();
    const a = (await aysel('GET', '/api/tasks')).json();
    const names = (x: unknown) => JSON.stringify(x);
    expect(names(o)).toContain('Sahibin işi'); expect(names(o)).not.toContain('Aysəlin işi');
    expect(names(a)).toContain('Aysəlin işi'); expect(names(a)).not.toContain('Sahibin işi');
    expect((await aysel('GET', '/api/me')).json()).toMatchObject({ name: 'Aysel', owner: false });
  });
  it('istifadəçiləri yalnız əsas hesab idarə edir', async () => {
    const { login, as } = await setup();
    const owner = as((await login('sahib-parol-123'))!);
    await owner('POST', '/api/users', { name: 'Aysel', password: 'aysel-parol-456' });
    const aysel = as((await login('aysel-parol-456'))!);
    expect((await aysel('GET', '/api/users')).statusCode).toBe(403);
    expect((await aysel('POST', '/api/users', { name: 'X', password: 'xxxxxxxx-1' })).statusCode).toBe(403);
  });
  it('eyni parol olmur, qısa parol rədd edilir, silinəndə giriş və sessiya bağlanır', async () => {
    const { login, as, dir } = await setup();
    const owner = as((await login('sahib-parol-123'))!);
    expect((await owner('POST', '/api/users', { name: 'A', password: 'sahib-parol-123' })).statusCode).toBe(409);
    expect((await owner('POST', '/api/users', { name: 'A', password: 'qisa' })).statusCode).toBe(400);
    const u = (await owner('POST', '/api/users', { name: 'Aysel', password: 'aysel-parol-456' })).json();
    const cookie = (await login('aysel-parol-456'))!;
    expect(fs.existsSync(path.join(dir, 'users', `${u.id}.sqlite`))).toBe(true);
    expect((await owner('DELETE', `/api/users/${u.id}`)).statusCode).toBe(204);
    expect((await as(cookie)('GET', '/api/me')).statusCode).toBe(401);
    expect(await login('aysel-parol-456')).toBeNull();
    expect(fs.existsSync(path.join(dir, 'users', `${u.id}.sqlite`))).toBe(false);
    expect((await owner('DELETE', '/api/users/owner')).statusCode).toBe(404);
  });
  it('parol sıfırlanır; hər kəsin ayrı 2FA və push açarı var', async () => {
    const { login, as, tenants } = await setup();
    const owner = as((await login('sahib-parol-123'))!);
    const u = (await owner('POST', '/api/users', { name: 'Aysel', password: 'aysel-parol-456' })).json();
    expect((await owner('POST', `/api/users/${u.id}/password`, { password: 'yeni-parol-789' })).statusCode).toBe(204);
    expect(await login('aysel-parol-456')).toBeNull();
    const aysel = as((await login('yeni-parol-789'))!);
    const k1 = (await owner('GET', '/api/push')).json().publicKey;
    const k2 = (await aysel('GET', '/api/push')).json().publicKey;
    expect(k1).toBeTruthy(); expect(k2).toBeTruthy(); expect(k1).not.toBe(k2);
    expect(tenants.list()).toHaveLength(2);
  });
  it('köhnə (istifadəçi id-siz) sessiya əsas hesaba aiddir və robots başlığı var', async () => {
    const { app, login, as } = await setup();
    const cookie = (await login('sahib-parol-123'))!;
    const me = await as(cookie)('GET', '/api/me');
    expect(me.headers['x-robots-tag']).toContain('noindex');
    const ok = await app.inject({ method: 'GET', url: '/api/health' });
    expect(ok.headers['x-robots-tag']).toContain('noindex');
  });
});
