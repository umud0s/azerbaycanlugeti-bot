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
  it('after login shows the Today screen with four tabs', async () => {
    const { page, errors } = await newPhone(browser);
    await login(page, srv.url);
    const tabs = await page.$$eval('.tab', (els) => els.map((e) => e.getAttribute('aria-label')));
    expect(tabs.map((x) => x?.replace(/, \d+$/, ''))).toEqual(['Bu gün', 'İş', 'Maliyyə', 'Şəxsi']);
    expect(await page.$eval('.tab[data-go=""] svg text', (e) => e.textContent)).toMatch(/^\d{1,2}$/);
    expect(await page.$eval('.tab.on', (e) => e.getAttribute('aria-label'))).toMatch(/^Bu gün, \d+$/);
    expect(await page.$eval('.anote .atext', (e) => e.textContent)).toContain('heç nə');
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
  it('Maliyyə has twelve sub rows laid out as a single-column list', async () => {
    const { page } = await newPhone(browser);
    await login(page, srv.url);
    await page.click('[data-go="maliyye"]');
    await page.waitForSelector('.card2');
    expect(await page.$$eval('.card2', (e) => e.length)).toBe(12);
    const lefts = await page.$$eval('.card2', (els) => els.map((e) => Math.round(e.getBoundingClientRect().left)));
    expect(new Set(lefts).size).toBe(1);
    const last = await page.$$eval('.card2', (els) => els[11].getBoundingClientRect().width);
    expect(last).toBeGreaterThan(300);
    await page.close();
  });
  it('fon tünd göydür, bayquş qeydi düz yarımşəffaf kartdır', async () => {
    const { page } = await newPhone(browser);
    await login(page, srv.url);
    const c = await page.evaluate(() => ({ bg: getComputedStyle(document.documentElement).backgroundColor, note: getComputedStyle(document.querySelector('.anote')!).backgroundColor }));
    expect(c.bg).toBe('rgb(11, 22, 48)');
    expect(c.note).toBe('rgba(12, 24, 50, 0.5)');
    await page.close();
  });
  it('Maliyyə shows the bento panel above the sub cards', async () => {
    const { page } = await newPhone(browser);
    await login(page, srv.url);
    await page.click('.tab[data-go="maliyye"]');
    await page.waitForSelector('.startnote');
    expect(await page.textContent('.startnote')).toContain('hesab əlavə edin');
    srv.db.prepare("INSERT INTO accounts (name, opening_balance_q) VALUES ('Nağd', 250000)").run();
    await page.click('.tab[data-go=""]');
    await page.click('.tab[data-go="maliyye"]');
    await page.waitForSelector('.bento');
    expect(await page.$$eval('.bento .tile', (e) => e.length)).toBeGreaterThanOrEqual(3);
    expect(await page.$eval('.tab.on', (e) => e.getAttribute('aria-label'))).toBe('Maliyyə');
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
    expect(r.title).toBe('Beynim');
    expect(r.h1).toBe('Beynim');
    await page.close();
  });
  it('session persists across reload', async () => {
    const { page } = await newPhone(browser);
    await login(page, srv.url);
    await page.reload();
    await page.waitForSelector('.tabs');
    expect(PASSWORD.length).toBeGreaterThan(5);
    await page.close();
  });
});

describe('görünüş və sürətli əlavə', () => {
  it('tətbiq həm açıq, həm tünd sistem rejimində eyni tünd göy görünür', async () => {
    for (const colorScheme of ['dark', 'light'] as const) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme });
      const page = await ctx.newPage();
      await login(page, srv.url);
      expect(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)).toBe('rgb(11, 22, 48)');
      await ctx.close();
    }
  });
  it('ortadakı «+» üç seçim açır, Xərc seçiləndə yeni qeyd forması dərhal gəlir', async () => {
    const { page, errors } = await newPhone(browser);
    await login(page, srv.url);
    await page.click('.quick');
    await page.waitForSelector('.qbtn');
    expect(await page.$$eval('.qbtn b', (e) => e.map((x) => x.textContent))).toEqual(['Xərc', 'Tapşırıq', 'Qeyd']);
    await page.click('.qbtn >> text=Tapşırıq');
    await page.waitForSelector('#sheetwrap .sheet #f_0');
    await page.fill('#f_0', 'Sürətli tapşırıq');
    await page.click('[data-sheet-save]');
    await page.waitForSelector('.item');
    expect(await page.textContent('.item .t')).toBe('Sürətli tapşırıq');
    expect(errors).toEqual([]);
    await page.close();
  });
  it('ana ekranın yuxarısı gün dövrünə görə rənglənir', async () => {
    const { page } = await newPhone(browser);
    await login(page, srv.url);
    expect(await page.$eval('.hello', (e) => /dp-(morning|day|evening)/.test(e.className))).toBe(true);
    await page.close();
  });
});

describe('məcburi yenilənmə', () => {
  it('server yeni versiya bildirəndə ekran bağlanır və «Yenilə» düyməsi çıxır', async () => {
    const { page, errors } = await newPhone(browser);
    await login(page, srv.url);
    await page.waitForTimeout(300);
    expect(await page.$('#updwall')).toBeNull(); // eyni versiya: heç nə çıxmır
    await page.route('**/api/health', (r) => r.fulfill({ json: { ok: true, version: 'yeni-versiya' } }));
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.waitForSelector('#updwall #upd-go');
    expect(await page.textContent('#updwall h2')).toBe('Yeni versiya hazırdır');
    expect(errors).toEqual([]);
    await page.close();
  });
  it('keşdən açılan köhnə səhifə (HTML-dəki versiya fərqlidir) dərhal yenilənmə istəyir', async () => {
    const { page } = await newPhone(browser);
    await page.route('**/', async (r) => {
      const resp = await r.fetch();
      await r.fulfill({ response: resp, body: (await resp.text()).replace(/(name="app-version" content=")[^"]+/, '$1kohne-versiya') });
    });
    await page.goto(srv.url);
    await page.waitForSelector('#updwall #upd-go', { timeout: 10000 });
    await page.close();
  });
});
