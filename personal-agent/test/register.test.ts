import { describe, it, expect, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig } from '../src/config.js';
import { buildApp } from '../src/app.js';
import { openDb, migrate } from '../src/db/index.js';
import { hashPassword } from '../src/auth.js';
import { Tenants } from '../src/tenants.js';
import { checkPassword } from '../src/security/password.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bq-reg-'));
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

async function setup(env: Record<string, string> = {}) {
  const dir = fs.mkdtempSync(path.join(tmp, 't-'));
  const config = loadConfig({ SESSION_SECRET: 's'.repeat(32), OWNER_PASSWORD_HASH: await hashPassword('sahib-parol-123'), DB_PATH: path.join(dir, 'app.sqlite'), BACKUP_DIR: path.join(dir, 'b'), ...env });
  const ownerDb = openDb(config.dbPath); migrate(ownerDb);
  const tenants = Tenants.open(config, ownerDb);
  const app = buildApp({ config, db: ownerDb, tenants });
  const cookieOf = (r: { headers: Record<string, unknown> }) => String(r.headers['set-cookie']).split(';')[0];
  const reg = (payload: unknown, ip = '10.0.0.1') => app.inject({ method: 'POST', url: '/api/register', payload: payload as never, remoteAddress: ip });
  const login = (payload: unknown, ip = '10.0.0.2') => app.inject({ method: 'POST', url: '/api/login', payload: payload as never, remoteAddress: ip });
  const as = (cookie: string) => (method: 'GET' | 'POST' | 'DELETE', url: string, payload?: unknown) => app.inject({ method, url, payload: payload as never, headers: { cookie } });
  return { app, tenants, reg, login, as, cookieOf, dir };
}
const good = { email: 'Aysel@Example.com', name: 'Aysel', password: 'sakit-dəniz-2024' };

describe('açıq qeydiyyat', () => {
  it('qeydiyyatdan keçən öz bazasını alır, e-poçtla girir, başqasının məlumatını görmür', async () => {
    const { reg, login, as, cookieOf, dir } = await setup();
    const r = await reg(good);
    expect(r.statusCode).toBe(201);
    const aysel = as(cookieOf(r));
    expect((await aysel('GET', '/api/me')).json()).toMatchObject({ name: 'Aysel', owner: false, email: 'aysel@example.com', registered: true });
    expect((await aysel('POST', '/api/tasks', { title: 'Aysəlin işi' })).statusCode).toBe(201);
    const second = await reg({ email: 'nigar@example.com', name: 'Nigar', password: 'gunes-batir-7788' }, '10.0.0.3');
    const nigar = as(cookieOf(second));
    expect(JSON.stringify((await nigar('GET', '/api/tasks')).json())).not.toContain('Aysəlin');
    const again = await login({ email: 'AYSEL@example.com', password: good.password });
    expect(again.statusCode).toBe(204);
    expect(fs.readdirSync(path.join(dir, 'users')).filter((f) => f.endsWith('.sqlite') && f !== 'accounts.sqlite')).toHaveLength(2);
  });
  it('e-poçt təkrar ola bilmir, yanlış e-poçt və zəif parol rədd edilir', async () => {
    const { reg } = await setup();
    expect((await reg(good)).statusCode).toBe(201);
    expect((await reg({ ...good, email: 'aysel@EXAMPLE.com' }, '10.0.0.4')).json()).toEqual({ error: 'EMAIL_TAKEN' });
    expect((await reg({ ...good, email: 'yanlis' }, '10.0.0.5')).json()).toEqual({ error: 'BAD_EMAIL' });
    expect((await reg({ ...good, email: 'a@b.az', password: 'qisa123' }, '10.0.0.6')).json()).toEqual({ error: 'PASSWORD_SHORT' });
    expect((await reg({ ...good, email: 'c@b.az', password: 'qwertyuiop' }, '10.0.0.7')).json()).toEqual({ error: 'PASSWORD_COMMON' });
    expect((await reg({ ...good, email: 'd@b.az', password: 'aysel-aysel-1' }, '10.0.0.8')).json()).toEqual({ error: 'PASSWORD_PERSONAL' });
  });
  it('bir IP-dən saatda 5 qeydiyyat, ümumi limit və bağlı rejim', async () => {
    const a = await setup();
    for (let i = 0; i < 5; i++) expect((await a.reg({ email: `u${i}@x.az`, name: 'U', password: `uzun-parol-${i}${i}${i}` })).statusCode).toBe(201);
    expect((await a.reg({ email: 'u9@x.az', name: 'U', password: 'uzun-parol-999' })).statusCode).toBe(429);
    const b = await setup({ MAX_ACCOUNTS: '1' });
    expect((await b.reg(good)).statusCode).toBe(201);
    expect((await b.reg({ ...good, email: 'x@y.az' }, '10.0.0.9')).statusCode).toBe(503);
    const c = await setup({ REGISTRATION: 'closed' });
    expect((await c.reg(good)).statusCode).toBe(403);
  });
  it('yanlış parol bloklanır; əsas hesab köhnə qaydada (e-poçtsuz) girir', async () => {
    const { reg, login } = await setup();
    await reg(good);
    for (let i = 0; i < 8; i++) expect((await login({ email: good.email, password: 'yanlis-parol-1' }, `10.1.0.${i}`)).statusCode).toBe(401);
    // doğru parol belə, bu hesaba hücum zamanı bloklanıb
    expect((await login({ email: good.email, password: good.password }, '10.1.1.1')).statusCode).toBe(429);
    expect((await login({ password: 'sahib-parol-123' }, '10.1.1.2')).statusCode).toBe(204);
    expect((await login({ email: 'yoxdur@x.az', password: 'sahib-parol-123' }, '10.1.1.3')).statusCode).toBe(401);
  });
  it('parol dəyişəndə köhnə sessiyalar bağlanır; hər yerdən çıxış; hesabı silmək', async () => {
    const { reg, login, as, cookieOf, dir, tenants } = await setup();
    const first = cookieOf(await reg(good));
    const second = cookieOf(await login({ email: good.email, password: good.password }));
    const me = as(first);
    expect((await me('POST', '/api/account/password', { current: 'yanlis-parol-1', next: 'yeni-parol-98765' })).statusCode).toBe(401);
    expect((await me('POST', '/api/account/password', { current: good.password, next: 'qisa' })).statusCode).toBe(400);
    const ch = await me('POST', '/api/account/password', { current: good.password, next: 'yeni-parol-98765' });
    expect(ch.statusCode).toBe(204);
    expect((await as(second)('GET', '/api/me')).statusCode).toBe(401);
    expect((await as(first)('GET', '/api/me')).statusCode).toBe(401);
    const fresh = cookieOf(ch);
    expect((await as(fresh)('GET', '/api/me')).statusCode).toBe(200);
    expect((await as(fresh)('POST', '/api/account/logout-all')).statusCode).toBe(204);
    expect((await as(fresh)('GET', '/api/me')).statusCode).toBe(401);
    const again = cookieOf(await login({ email: good.email, password: 'yeni-parol-98765' }));
    const id = (await as(again)('GET', '/api/me')).json().id as string;
    expect((await as(again)('DELETE', '/api/account', { password: 'yanlis' })).statusCode).toBe(401);
    expect((await as(again)('DELETE', '/api/account', { password: 'yeni-parol-98765' })).statusCode).toBe(204);
    expect((await as(again)('GET', '/api/me')).statusCode).toBe(401);
    expect(tenants.has(id)).toBe(false);
    expect(fs.existsSync(path.join(dir, 'users', `${id}.sqlite`))).toBe(false);
    expect((await login({ email: good.email, password: 'yeni-parol-98765' })).statusCode).toBe(401);
  });
  it('əsas hesab hesab əməliyyatlarını işlədə bilmir; başqa saytdan gələn sorğu rədd edilir', async () => {
    const { app, login, as, cookieOf } = await setup();
    const owner = as(cookieOf(await login({ password: 'sahib-parol-123' })));
    expect((await owner('DELETE', '/api/account', { password: 'sahib-parol-123' })).statusCode).toBe(403);
    const r = await app.inject({ method: 'POST', url: '/api/tasks', payload: { title: 'x' }, headers: { cookie: cookieOf(await login({ password: 'sahib-parol-123' })), origin: 'https://evil.example', host: 'beynim.test' } });
    expect(r.statusCode).toBe(403);
    const ok = await app.inject({ method: 'POST', url: '/api/tasks', payload: { title: 'x' }, headers: { cookie: cookieOf(await login({ password: 'sahib-parol-123' })), origin: 'https://beynim.test', host: 'beynim.test' } });
    expect(ok.statusCode).toBe(201);
  });
  it('parol qaydaları', () => {
    expect(checkPassword('Kiçik-1')).toBe('PASSWORD_SHORT');
    expect(checkPassword('aaaaaaaaaaaa')).toBe('PASSWORD_COMMON');
    expect(checkPassword('Sakit-dəniz-2024', 'x@y.az')).toBeNull();
  });
});

describe('hüquqi səhifələr', () => {
  it('/privacy və /terms girişsiz açılır, əlaqə e-poçtu yalnız təyin olunanda göstərilir', async () => {
    const dir = fs.mkdtempSync(path.join(tmp, 'p-'));
    const mk = async (extra: Record<string, string>) => {
      const config = loadConfig({ SESSION_SECRET: 's'.repeat(32), OWNER_PASSWORD_HASH: await hashPassword('x-parol-12345'), DB_PATH: path.join(dir, 'app.sqlite'), PUBLIC_DIR: path.resolve('public'), ...extra });
      const db = openDb(':memory:'); migrate(db);
      return buildApp({ config, db });
    };
    const a = await mk({});
    const r = await a.inject({ method: 'GET', url: '/privacy' });
    expect(r.statusCode).toBe(200);
    expect(r.body).toContain('Məxfilik siyasəti');
    expect(r.body).not.toContain('mailto:');
    expect((await a.inject({ method: 'GET', url: '/terms' })).statusCode).toBe(200);
    const b = await mk({ CONTACT_EMAIL: 'salam@beynim.az' });
    expect((await b.inject({ method: 'GET', url: '/privacy' })).body).toContain('mailto:salam@beynim.az');
    const bad = await mk({ CONTACT_EMAIL: 'x"><script>@y.az' });
    expect((await bad.inject({ method: 'GET', url: '/privacy' })).body).not.toContain('<script>');
  });
});
