import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Browser } from 'playwright';
import { startServer, launch, newPhone, login, PASSWORD } from './harness.js';
import { totpAt } from '../../src/security/totp.js';

let srv: Awaited<ReturnType<typeof startServer>>;
let browser: Browser;
beforeAll(async () => { srv = await startServer(); browser = await launch(); });
afterAll(async () => { await browser.close(); await srv.close(); });

describe('iki mərhələli giriş (ekran)', () => {
  it('Ayarlardan qurulur, bərpa kodları göstərilir, sonra giriş kod istəyir', async () => {
    const { page, errors } = await newPhone(browser);
    await login(page, srv.url);
    await page.click('[data-go="ayarlar"]');
    await page.click('summary:has-text("İki mərhələli giriş")');
    await page.waitForSelector('[data-act="sec-start"]');
    await page.click('[data-act="sec-start"]');
    await page.waitForSelector('#sec-code');
    const secret = ((await page.textContent('.setbody .num')) ?? '').trim();
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    await page.fill('#sec-code', '000000');
    await page.click('[data-act="sec-enable"]');
    await page.waitForFunction(() => document.querySelector('#sec-err')?.textContent?.includes('Kod səhvdir'));
    await page.fill('#sec-code', totpAt(secret, Math.floor(Date.now() / 30_000)));
    await page.click('[data-act="sec-enable"]');
    await page.waitForFunction(() => document.querySelector('[data-act="sec-done"]'));
    await page.click('[data-act="sec-done"]');
    await page.waitForFunction(() => document.querySelector('[data-set="sec"] .sv')?.textContent === 'Açıq');
    expect(await page.textContent('#app')).toContain('Giriş jurnalı');
    expect(errors.filter((e) => !e.includes('status of 400'))).toEqual([]);
    await page.close();

    // yeni cihaz: parol kifayət etmir
    const fresh = await newPhone(browser);
    await fresh.page.goto(srv.url);
    await fresh.page.fill('#pw', PASSWORD);
    await fresh.page.click('#login-go');
    await fresh.page.waitForSelector('#code', { state: 'visible' });
    await fresh.page.fill('#code', totpAt(secret, Math.floor(Date.now() / 30_000) + 1));
    await fresh.page.click('#login-go');
    await fresh.page.waitForSelector('.tabs');
    await fresh.page.close();
  });
});
