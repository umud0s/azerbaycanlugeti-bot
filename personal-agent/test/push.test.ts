import { describe, it, expect } from 'vitest';
import { loadConfig } from '../src/config.js';
import { buildApp } from '../src/app.js';
import { openDb, migrate } from '../src/db/index.js';
import { hashPassword } from '../src/auth.js';
import { runTick } from '../src/telegram/scheduler.js';
import type { PushSender, PushSub } from '../src/push/index.js';

function fakeSender(gone: string[] = []) {
  const sent: { sub: PushSub; payload: any }[] = [];
  const sender: PushSender = { publicKey: 'PUB', async send(sub, payload) { if (gone.includes(sub.endpoint)) return 'gone'; sent.push({ sub, payload: JSON.parse(payload) }); return 'ok'; } };
  return { sender, sent };
}
const SUB = { endpoint: 'https://push.example/abc', keys: { p256dh: 'p'.repeat(20), auth: 'a'.repeat(12) } };

async function setup(sender: PushSender) {
  const config = loadConfig({ SESSION_SECRET: 's'.repeat(32), OWNER_PASSWORD_HASH: await hashPassword('test-parol-123') });
  const db = openDb(':memory:'); migrate(db);
  const app = buildApp({ config, db, push: sender });
  const login = await app.inject({ method: 'POST', url: '/api/login', payload: { password: 'test-parol-123' } });
  const cookie = String(login.headers['set-cookie']).split(';')[0];
  const call = (method: 'GET' | 'POST', url: string, payload?: unknown) => app.inject({ method, url, payload: payload as never, headers: { cookie } });
  return { app, db, call };
}

describe('telefon bildirişləri', () => {
  it('abunə, test və giriş tələbi', async () => {
    const { sender, sent } = fakeSender();
    const { app, call } = await setup(sender);
    expect((await app.inject({ method: 'GET', url: '/api/push' })).statusCode).toBe(401);
    expect((await call('GET', '/api/push')).json()).toEqual({ publicKey: 'PUB', devices: 0 });
    expect((await call('POST', '/api/push/test')).statusCode).toBe(409);
    expect((await call('POST', '/api/push/subscribe', { endpoint: 'x' })).statusCode).toBe(400);
    expect((await call('POST', '/api/push/subscribe', SUB)).json().devices).toBe(1);
    expect((await call('POST', '/api/push/subscribe', SUB)).json().devices).toBe(1);
    expect((await call('POST', '/api/push/test')).statusCode).toBe(204);
    expect(sent).toHaveLength(1);
    expect(sent[0].payload.title).toBe('Bayquş');
  });
  it('Telegram olmadan xatırlatma və səhər hesabatı push ilə gəlir, təkrar göndərilmir', async () => {
    const { sender, sent } = fakeSender();
    const { db, call } = await setup(sender);
    await call('POST', '/api/push/subscribe', SUB);
    db.prepare("INSERT INTO tasks(title, due_at) VALUES('Hesabat göndər', '2026-12-10T10:00:00.000Z')").run();
    await runTick(db, null, new Date('2026-12-10T10:01:00Z'), sender);
    const texts = sent.map((s) => s.payload.body as string);
    expect(texts.some((t) => t.includes('Hesabat göndər') && t.includes('Saat'))).toBe(true);
    expect(texts.some((t) => t.startsWith('Sabahınız xeyir'))).toBe(true);
    const n = sent.length;
    await runTick(db, null, new Date('2026-12-10T10:02:00Z'), sender);
    expect(sent).toHaveLength(n);
  });
  it('abunəlik yoxdursa heç nə göndərilmir; ölü abunəlik silinir', async () => {
    const { sender, sent } = fakeSender(['https://push.example/abc']);
    const { db, call } = await setup(sender);
    db.prepare("INSERT INTO tasks(title, due_at) VALUES('A', '2026-12-10T10:00:00.000Z')").run();
    await runTick(db, null, new Date('2026-12-10T10:01:00Z'), sender);
    expect(sent).toHaveLength(0);
    await call('POST', '/api/push/subscribe', SUB);
    await runTick(db, null, new Date('2026-12-10T10:01:00Z'), sender);
    expect((await call('GET', '/api/push')).json().devices).toBe(0);
  });
});

describe('real web-push kitabxanası', () => {
  it('vitest-dən kənar, adi Node-da yüklənir və VAPID açarı yaradır (server başlaya bilsin)', async () => {
    const { execFileSync } = await import('node:child_process');
    const out = execFileSync(process.execPath, ['--import', 'tsx', '-e',
      "const { openDb, migrate } = await import('./src/db/index.ts'); const { makePushSender } = await import('./src/push/index.ts'); const db = openDb(':memory:'); migrate(db); console.log(makePushSender(db).publicKey.length);"],
      { encoding: 'utf8', cwd: process.cwd() }).trim();
    expect(Number(out)).toBeGreaterThan(40);
  });
});
