import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Browser } from 'playwright';
import { startServer, launch, newPhone, login, PASSWORD } from './harness.js';

let srv: Awaited<ReturnType<typeof startServer>>;
let browser: Browser;
beforeAll(async () => { srv = await startServer(); browser = await launch(); });
afterAll(async () => { await browser.close(); await srv.close(); });

describe('app shell', () => {
  it('shows the login page and rejects a wrong password', async () => {
    const { page } = await newPhone(browser);
    await page.goto(srv.url);
    await page.fill('#pw', 'yanlis');
    await page.click('#login-go');
    await page.waitForFunction(() => document.querySelector('#login-err')?.textContent?.includes('Parol səhvdir'));
    await page.close();
  });
  it('after login shows exactly three big cards', async () => {
    const { page, errors } = await newPhone(browser);
    await login(page, srv.url);
    const titles = await page.$$eval('.card1 h2', (els) => els.map((e) => e.textContent));
    expect(titles).toEqual(['İş', 'Maliyyə', 'Şəxsi']);
    expect(errors).toEqual([]);
    await page.close();
  });
  it('uses League Spartan with Azerbaijani letters and has no horizontal scroll', async () => {
    const { page } = await newPhone(browser);
    await login(page, srv.url);
    const ok = await page.evaluate(async () => { await document.fonts.ready; return document.fonts.check('700 20px "League Spartan"', 'Əəİış'); });
    expect(ok).toBe(true);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await page.close();
  });
  it('Maliyyə has twelve sub cards laid out in two columns', async () => {
    const { page } = await newPhone(browser);
    await login(page, srv.url);
    await page.click('[data-go="maliyye"]');
    await page.waitForSelector('.card2');
    expect(await page.$$eval('.card2', (e) => e.length)).toBe(12);
    const lefts = await page.$$eval('.card2', (els) => els.map((e) => Math.round(e.getBoundingClientRect().left)));
    expect(new Set(lefts).size).toBe(2);
    const last = await page.$$eval('.card2', (els) => { const r = els[11].getBoundingClientRect(); return r.width; });
    expect(last).toBeGreaterThan(140);
    await page.close();
  });
  it('colors are emerald and ivory', async () => {
    const { page } = await newPhone(browser);
    await login(page, srv.url);
    const c = await page.evaluate(() => ({ bg: getComputedStyle(document.body).backgroundColor, card: getComputedStyle(document.querySelector('.card1')!).backgroundImage }));
    expect(c.bg).toBe('rgb(251, 248, 236)');
    expect(c.card).toContain('rgb(10, 63, 48)'); // düymənin gövdə rəngi (gradientin ortası)
    await page.close();
  });
  it('big card is a pressed key before it opens', async () => {
    const { page } = await newPhone(browser);
    await login(page, srv.url);
    const before = await page.evaluate(() => getComputedStyle(document.querySelector('.card1')!).transform);
    await page.click('.card1');
    expect(await page.evaluate(() => document.querySelector('.card1')?.classList.contains('pressed'))).toBe(true);
    await page.waitForSelector('.card2');
    expect(before).not.toBe('none'); // havada duran düymə (üçölçülü meyil)
    await page.close();
  });
  it('login shows the owl above the title, centered', async () => {
    const { page } = await newPhone(browser);
    await page.goto(srv.url);
    await page.waitForSelector('.owl');
    const r = await page.evaluate(() => {
      const o = document.querySelector('.owl')!.getBoundingClientRect();
      const h = document.querySelector('.login h1')!.getBoundingClientRect();
      return { centered: Math.abs(o.left + o.width / 2 - innerWidth / 2), above: o.bottom <= h.top, title: document.title, h1: document.querySelector('.login h1')!.textContent };
    });
    expect(r.centered).toBeLessThan(2);
    expect(r.above).toBe(true);
    expect(r.title).toBe('Bayquş');
    expect(r.h1).toBe('Bayquş');
    await page.close();
  });
  it('session persists across reload', async () => {
    const { page } = await newPhone(browser);
    await login(page, srv.url);
    await page.reload();
    await page.waitForSelector('.card1');
    expect(PASSWORD.length).toBeGreaterThan(5);
    await page.close();
  });
});
