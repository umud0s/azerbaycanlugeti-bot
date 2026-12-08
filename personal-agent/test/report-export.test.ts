import { describe, it, expect } from 'vitest';
import { loadConfig } from '../src/config.js';
import { buildApp } from '../src/app.js';
import { openDb, migrate } from '../src/db/index.js';
import { hashPassword } from '../src/auth.js';

describe('/api/reports/export', () => {
  it('seçilmiş ayın əməliyyatlarını CSV kimi verir, kənar tarixləri və formul simvollarını düzgün işləyir', async () => {
    const config = loadConfig({ SESSION_SECRET: 's'.repeat(32), OWNER_PASSWORD_HASH: await hashPassword('test-parol-123') });
    const db = openDb(':memory:'); migrate(db);
    const app = buildApp({ config, db, now: () => new Date('2026-12-07T08:00:00Z') });
    const login = await app.inject({ method: 'POST', url: '/api/login', payload: { password: 'test-parol-123' } });
    const headers = { cookie: String(login.headers['set-cookie']).split(';')[0] };
    db.prepare("INSERT INTO accounts (name) VALUES ('Nağd')").run();
    db.prepare("INSERT INTO transactions (account_id, kind, amount_q, at, note) VALUES (1,'income',123450,'2026-12-03T10:00:00Z','=SUM(A1); \"maaş\"'),(1,'expense',500,'2026-11-20T10:00:00Z','köhnə')").run();
    const r = await app.inject({ method: 'GET', url: '/api/reports/export?period=month', headers });
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-disposition']).toContain('.csv');
    const lines = r.body.replace('﻿', '').split('\r\n');
    expect(lines[0]).toBe('Tarix;Növ;Kateqoriya;Hesab;Məbləğ (₼);Qeyd;Vəziyyət');
    expect(lines).toHaveLength(2);
    expect(lines[1]).toBe('2026-12-03;Gəlir;;Nağd;1234,50;"\'=SUM(A1); ""maaş""";Tamamlanıb');
    expect((await app.inject({ method: 'GET', url: '/api/reports/export?period=x', headers })).statusCode).toBe(400);
  });
});
