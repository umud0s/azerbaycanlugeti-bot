import { describe, it, expect } from 'vitest';
import { loadConfig } from '../src/config.js';
import { buildApp } from '../src/app.js';
import { openDb, migrate } from '../src/db/index.js';
import { hashPassword } from '../src/auth.js';
import type { AiClient } from '../src/ai/anthropic.js';
import { toReceipt, extractJson } from '../src/ai/anthropic.js';

async function setup(ai?: AiClient) {
  const config = loadConfig({ SESSION_SECRET: 's'.repeat(32), OWNER_PASSWORD_HASH: await hashPassword('test-parol-123') });
  const db = openDb(':memory:'); migrate(db);
  const app = buildApp({ config, db, now: () => new Date('2026-12-07T08:00:00Z'), ai: ai ? () => ai : undefined });
  const login = await app.inject({ method: 'POST', url: '/api/login', payload: { password: 'test-parol-123' } });
  const cookie = String(login.headers['set-cookie']).split(';')[0];
  const call = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: unknown) => app.inject({ method, url, payload: payload as never, headers: { cookie } });
  return { app, db, call };
}

describe('SMS qəbul endpointi', () => {
  it('tokensiz və yanlış tokenlə 401, düzgün tokenlə yazır', async () => {
    const { app, db, call } = await setup();
    db.prepare("INSERT INTO accounts (name) VALUES ('Kart')").run();
    expect((await app.inject({ method: 'POST', url: '/api/ingest/sms', payload: { text: 'x' } })).statusCode).toBe(401);
    expect((await app.inject({ method: 'POST', url: '/api/ingest/sms?token=yanlis', payload: { text: 'x' } })).statusCode).toBe(401);
    const { token } = (await call('GET', '/api/settings/sms')).json();
    const ok = await app.inject({ method: 'POST', url: '/api/ingest/sms', headers: { authorization: `Bearer ${token}`, 'content-type': 'text/plain' }, payload: 'Kart *1 odenis 7.30 AZN Bolt' });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().amount_q).toBe(730);
    const bad = await app.inject({ method: 'POST', url: `/api/ingest/sms?token=${token}`, payload: { text: 'salam' } });
    expect(bad.statusCode).toBe(422);
    const t2 = (await call('POST', '/api/settings/sms/regenerate')).json().token;
    expect(t2).not.toBe(token);
    expect((await app.inject({ method: 'POST', url: `/api/ingest/sms?token=${token}`, payload: { text: 'x' } })).statusCode).toBe(401);
  });
});

describe('qəbz oxuma', () => {
  const fake: AiClient = { async scanReceipt() { return { amount_q: 4575, merchant: 'Bravo', date: '2026-12-06', category: 'Ərzaq' }; } };
  const img = 'A'.repeat(200);
  it('açar yoxdursa 409', async () => {
    const { call } = await setup(fake);
    expect((await call('POST', '/api/receipts/scan', { image: img })).statusCode).toBe(409);
  });
  it('açar yoxlanır, maskalanır, nəticə kateqoriya id ilə qayıdır', async () => {
    const { call } = await setup(fake);
    expect((await call('PUT', '/api/settings/ai', { key: 'yanlis' })).statusCode).toBe(400);
    const put = await call('PUT', '/api/settings/ai', { key: 'sk-ant-api03-' + 'x'.repeat(30) });
    expect(put.json().masked).not.toContain('xxxxxxxx');
    const r = await call('POST', '/api/receipts/scan', { image: img });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ amount_q: 4575, merchant: 'Bravo' });
    expect(r.json().category_id).not.toBeNull();
  });
  it('toReceipt mətni və səhv cavabı idarə edir', () => {
    expect(toReceipt(extractJson('Budur: {"total":"12,50","merchant":" X ","date":"2026-01-02","category":"Yox"}'), ['Ərzaq'])).toEqual({ amount_q: 1250, merchant: 'X', date: '2026-01-02', category: null });
    expect(() => toReceipt({ total: 0 }, [])).toThrow();
  });
  it('AI xətası 502 qaytarır', async () => {
    const { call } = await setup({ async scanReceipt() { throw new Error('boom'); } });
    await call('PUT', '/api/settings/ai', { key: 'sk-ant-api03-' + 'x'.repeat(30) });
    expect((await call('POST', '/api/receipts/scan', { image: img })).statusCode).toBe(502);
  });
});

describe('proqnoz, analiz, borc planı', () => {
  it('endpointlər cavab verir', async () => {
    const { call } = await setup();
    expect((await call('GET', '/api/forecast?days=30')).json().points).toHaveLength(31);
    expect((await call('GET', '/api/insights')).json().month).toBe('2026-12');
    const plan = await call('GET', '/api/debt-plan');
    expect(plan.json().plan).toBeNull();
    expect((await call('PUT', '/api/debt-plan', { extra: '150', method: 'snowball' })).json()).toEqual({ extra_q: 15000, method: 'snowball' });
    expect((await call('PUT', '/api/debt-plan', { extra: 'abc' })).statusCode).toBe(400);
  });
  it('qeydiyyatsız sorğu 401', async () => {
    const { app } = await setup();
    expect((await app.inject({ method: 'GET', url: '/api/forecast' })).statusCode).toBe(401);
  });
});
