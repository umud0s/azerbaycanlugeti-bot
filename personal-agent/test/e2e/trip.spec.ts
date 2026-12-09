import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import type { Browser } from 'playwright';
import { Proposal } from '../../src/ai/travel.js';
import { startServer, launch, newPhone, login } from './harness.js';

let srv: Awaited<ReturnType<typeof startServer>>;
let browser: Browser;
beforeAll(async () => { browser = await launch(); });
afterAll(async () => { await browser.close(); });
beforeEach(async () => { srv = await startServer(); });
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

  it('köməkçiyə cümlə yazılır, təklif gəlir, variant planə çevrilir', async () => {
    await srv.close();
    const proposal = Proposal.parse({
      title: 'İstanbul, ən ucuz', place: 'İstanbul', start_date: '2027-03-01', end_date: '2027-03-05', summary: 'Aktarmasız ucuz reys.', assumptions: ['1 € ≈ 2 ₼'],
      options: [{ label: 'Ən ucuz', summary: 'Səhər reysi.', total_azn: 900, flights: [{ leg: 'Bakı → İstanbul', date: '2027-03-01', airline: 'AZAL', stops: 0, duration: '3s', price_azn: 300, link: null }], stay: { name: 'Kadıköy mənzil', nights: 4, price_azn: 400, link: null }, pros: ['Ucuz'], cons: ['Erkən qalxış'], sources: [] }],
      recommended: 0, plan: [{ day: '2027-03-01', time: '10:00', title: 'Köhnə şəhər' }], expenses: [], pack: ['Pasport'], warnings: ['Qiymətlər dəyişə bilər.'],
    });
    srv = await startServer(undefined, undefined, () => ({ plan: async () => proposal }));
    srv.db.prepare("INSERT INTO settings(key, value) VALUES ('ai_key', 'sk-ant-" + 'a'.repeat(30) + "')").run();
    const { page, errors } = await newPhone(browser);
    await login(page, srv.url);
    await page.evaluate(() => { location.hash = 'seyahet'; });
    await page.waitForSelector('[data-top="0"]');
    await page.click('[data-top="0"]');
    await page.waitForSelector('#ask_prompt');
    await page.click('[data-ask="ex:0"]');
    await page.click('[data-ask="send"]');
    await page.waitForSelector('.opt.best');
    expect(await page.textContent('.otot')).toContain('900');
    await page.click('[data-ask^="accept"]');
    await page.waitForSelector('[data-trip="defaults"]');
    expect(await page.textContent('h1')).toBe('İstanbul');
    expect(await page.$$eval('.trow', (r) => r.length)).toBeGreaterThan(2);
    expect(errors).toEqual([]);
  });
});
