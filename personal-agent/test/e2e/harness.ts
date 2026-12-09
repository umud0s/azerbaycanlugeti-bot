import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import path from 'node:path';
import type { Browser, Page } from 'playwright';
import { loadConfig } from '../../src/config.js';
import { buildApp } from '../../src/app.js';
import type { TravelFactory } from '../../src/ai/travel.js';
import { openDb, migrate } from '../../src/db/index.js';
import { hashPassword } from '../../src/auth.js';
import type { TgFactory } from '../../src/routes/settings.js';
import type { AiFactory } from '../../src/ai/anthropic.js';

function loadPlaywright(): typeof import('playwright') {
  try {
    return createRequire(import.meta.url)('playwright');
  } catch {
    const root = execSync('npm root -g').toString().trim();
    return createRequire(path.join(root, 'x.js'))('playwright');
  }
}

export const PASSWORD = 'e2e-parol-123';

export async function startServer(telegram?: TgFactory, ai?: AiFactory, travel?: TravelFactory) {
  execSync('node scripts/build-web.mjs', { stdio: 'ignore' });
  const config = loadConfig({ SESSION_SECRET: 's'.repeat(32), OWNER_PASSWORD_HASH: await hashPassword(PASSWORD) });
  const db = openDb(':memory:');
  migrate(db);
  const app = buildApp({ config, db, telegram, ai, travel });
  const url = await app.listen({ port: 0, host: '127.0.0.1' });
  return { app, db, url, close: async () => { (app.server as unknown as { closeAllConnections?: () => void }).closeAllConnections?.(); await app.close(); } };
}

export async function launch(): Promise<Browser> {
  return loadPlaywright().chromium.launch();
}

export async function newPhone(browser: Browser): Promise<{ page: Page; errors: string[] }> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'az-AZ', timezoneId: 'Asia/Baku' });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/fonts\.|favicon|ERR_|status of 401/.test(m.text())) errors.push(m.text()); });
  return { page, errors };
}

export async function login(page: Page, url: string): Promise<void> {
  await page.goto(url);
  await page.fill('#pw', PASSWORD);
  await page.click('#login-go');
  await page.waitForSelector('.tabs');
}
