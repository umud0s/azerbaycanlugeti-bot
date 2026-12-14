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

describe('qeydiyyat (ekran)', () => {
  it('yeni istifadəçi özü hesab açır, boş hesaba düşür, parolu dəyişir və hesabı silir', async () => {
    const { page, errors } = await newPhone(browser);
    await page.goto(url);
    await page.click('#login-mode');
    await page.fill('#nm', 'Leyla');
    await page.fill('#em', 'leyla@example.com');
    await page.fill('#pw', 'qisa');
    await page.click('#login-go');
    await page.waitForFunction(() => document.querySelector('#login-err')?.textContent?.includes('10 simvol'));
    await page.fill('#pw', 'sakit-dəniz-2024');
    await page.click('#login-go');
    await page.waitForSelector('.tabs');
    await page.click('[data-go="ayarlar"]');
    await page.click('summary:has-text("Hesab")');
    await page.waitForSelector('[data-act="acc-pw"]');
    expect(await page.textContent('.setbody')).toBeTruthy();
    await page.fill('#acc-cur', 'sakit-dəniz-2024');
    await page.fill('#acc-new', 'yeni-sakit-dəniz-77');
    await page.click('[data-act="acc-pw"]');
    await page.waitForFunction(() => document.body.textContent?.includes('Parol dəyişdirildi'));
    // Silmək: iki toxunuş, hazırkı parol lazımdır
    await page.waitForSelector('[data-act="acc-del"]');
    await page.fill('#acc-cur', 'yeni-sakit-dəniz-77');
    await page.click('[data-act="acc-del"]');
    await page.click('[data-act="acc-del"]');
    await page.waitForSelector('#login-go');
    // Silinən hesabla giriş olmur
    await page.fill('#em', 'leyla@example.com');
    await page.fill('#pw', 'yeni-sakit-dəniz-77');
    await page.click('#login-go');
    await page.waitForFunction(() => document.querySelector('#login-err')?.textContent?.includes('səhvdir'));
    expect(errors.filter((e) => !/status of 40[019]/.test(e))).toEqual([]);
    await page.close();
  });
});
