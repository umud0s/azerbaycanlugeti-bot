import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import type { Browser } from 'playwright';
import { startServer, launch, newPhone, login } from './harness.js';

let srv: Awaited<ReturnType<typeof startServer>>;
let browser: Browser;
beforeAll(async () => { browser = await launch(); });
afterAll(async () => { await browser.close(); });
beforeEach(async () => { srv = await startServer(); });
afterEach(async () => { await srv.close(); });

describe('alt naviqasiya', () => {
  it('bütün ekranlarda var, eyni element qalır, yerindən tərpənmir, aktiv nişan bölməyə görə dəyişir', async () => {
    srv.db.prepare("INSERT INTO trips(place, status, start_date) VALUES ('Bakı','planned', date('now','+5 day'))").run();
    const { page, errors } = await newPhone(browser);
    await login(page, srv.url);
    await page.waitForSelector('.tabs');
    await page.evaluate(() => { (document.querySelector('.tabs') as HTMLElement & { __mark?: number }).__mark = 42; });
    const box = async () => page.$eval('.tabs', (e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; });
    const first = await box();
    const routes: [string, string | null][] = [['', ''], ['is', 'is'], ['tapshiriqlar', 'is'], ['maliyye', 'maliyye'], ['xercler', 'maliyye'], ['sexsi', 'sexsi'], ['seyahet/1', 'sexsi'], ['seyahet/ask', 'sexsi'], ['ayarlar', null]];
    for (const [h, active] of routes) {
      await page.evaluate((x) => { location.hash = x; }, h);
      await page.waitForTimeout(500);
      expect(await box(), h).toEqual(first);
      expect(await page.$eval('.tabs', (e) => (e as HTMLElement & { __mark?: number }).__mark), `${h}: eyni element`).toBe(42);
      expect(await page.$$eval('.tab.on', (e) => e.map((x) => (x as HTMLElement).dataset.go)), h).toEqual(active === null ? [] : [active]);
    }
    // uzun siyahını sürüşdürəndə də yerində
    await page.evaluate(() => { location.hash = 'tapshiriqlar'; });
    await page.evaluate(() => window.scrollTo(0, 400));
    expect(await box()).toEqual(first);
    expect(errors).toEqual([]);
    await page.close();
  });
  it('giriş ekranında naviqasiya görünmür', async () => {
    const { page } = await newPhone(browser);
    await page.goto(srv.url);
    await page.waitForSelector('.login');
    expect(await page.$eval('.tabs', (e) => getComputedStyle(e).display)).toBe('none');
    await page.close();
  });
});
