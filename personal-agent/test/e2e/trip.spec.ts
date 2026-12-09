import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import type { Browser } from 'playwright';
import { startServer, launch, newPhone, login } from './harness.js';

let srv: Awaited<ReturnType<typeof startServer>>;
let browser: Browser;
beforeAll(async () => { browser = await launch(); });
afterAll(async () => { await browser.close(); });
beforeEach(async () => { srv = await startServer(new Date().toISOString()); });
afterEach(async () => { await srv.close(); });

describe('səyahət planı ekranı', () => {
  it('səyahət yaradılır, detalda hazırlıq və xərc işləyir', async () => {
    const { page, errors } = await newPhone(browser);
    await login(page, srv.url);
    await page.evaluate(() => { location.hash = 'seyahet'; });
    await page.waitForSelector('.head3');
    await page.click('[data-add]');
    await page.fill('#f_0', 'Qəbələ');
    await page.fill('#f_3', '500');
    await page.click('[data-sheet-save]');
    await page.waitForSelector('.item');
    await page.click('.item');
    await page.waitForSelector('[data-trip="defaults"]');
    expect(await page.textContent('h1')).toBe('Qəbələ');
    await page.click('[data-trip="defaults"]');
    await page.waitForSelector('.trow');
    const n = await page.$$eval('.trow', (r) => r.length);
    expect(n).toBeGreaterThan(3);
    await page.click('.trow .dot');
    await page.waitForSelector('.trow .dot.on');
    await page.click('[data-trip="add:expense"]');
    await page.fill('#f_0', 'Otel');
    await page.fill('#f_1', '200');
    await page.click('[data-sheet-save]');
    await page.waitForFunction(() => [...document.querySelectorAll('.trow .amt')].length === 1);
    expect(errors).toEqual([]);
  });
});
