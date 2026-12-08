import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Browser } from 'playwright';
import { launch, newPhone, login, PASSWORD } from './harness.js';
import { loadConfig } from '../../src/config.js';
import { buildApp } from '../../src/app.js';
import { openDb, migrate } from '../../src/db/index.js';
import { hashPassword } from '../../src/auth.js';
import { Tenants } from '../../src/tenants.js';
import { execSync } from 'node:child_process';

let browser: Browser; let url = ''; let close = async () => {}; let dir = '';
beforeAll(async () => {
  execSync('node scripts/build-web.mjs', { stdio: 'ignore' });
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bq-e2e-'));
  const config = loadConfig({ SESSION_SECRET: 's'.repeat(32), OWNER_PASSWORD_HASH: await hashPassword(PASSWORD), DB_PATH: path.join(dir, 'app.sqlite') });
  const db = openDb(config.dbPath); migrate(db);
  const app = buildApp({ config, db, tenants: Tenants.open(config, db) });
  url = await app.listen({ port: 0, host: '127.0.0.1' });
  close = async () => { (app.server as unknown as { closeAllConnections?: () => void }).closeAllConnections?.(); await app.close(); };
  browser = await launch();
});
afterAll(async () => { await browser.close(); await close(); fs.rmSync(dir, { recursive: true, force: true }); });

describe('istifadəçilər (ekran)', () => {
  it('əsas hesab istifadəçi əlavə edir, o öz boş hesabına girir və Ayarlarda idarəetmə görmür', async () => {
    const o = await newPhone(browser);
    await login(o.page, url);
    await o.page.click('[data-go="ayarlar"]');
    await o.page.click('summary:has-text("İstifadəçilər")');
    await o.page.waitForSelector('#usr-name');
    await o.page.fill('#usr-name', 'Aysel');
    await o.page.fill('#usr-pw', 'aysel-parol-456');
    await o.page.click('[data-act="usr-add"]');
    await o.page.waitForFunction(() => document.body.textContent?.includes('Aysel'));

    const a = await newPhone(browser);
    await a.page.goto(url);
    await a.page.fill('#pw', 'aysel-parol-456');
    await a.page.click('#login-go');
    await a.page.waitForSelector('.anote');
    expect(await a.page.textContent('.date2')).toContain('2026');
    await a.page.click('[data-go="ayarlar"]');
    await a.page.click('summary:has-text("İki mərhələli giriş")');
    await a.page.waitForSelector('[data-act="sec-start"]');
    expect(await a.page.$('#usr-name')).toBeNull();
    expect(a.errors).toEqual([]);
    await o.page.close(); await a.page.close();
  });
});
