import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import type { Browser } from 'playwright';
import { startServer, launch, newPhone, login } from './harness.js';

let srv: Awaited<ReturnType<typeof startServer>>;
let browser: Browser;
beforeAll(async () => { browser = await launch(); });
afterAll(async () => { await browser.close(); });
beforeEach(async () => { srv = await startServer(); });
afterEach(async () => { await srv.close(); });

const tile = (page: import('playwright').Page, label: string) =>
  page.evaluate((l) => [...document.querySelectorAll('.tile')].find((t) => t.querySelector('.k')!.textContent === l)?.querySelector('.v')?.textContent, label);

describe('dərman xatırlatması ekranı', () => {
  it('bu günün qəbulları görünür, işarələnir, geri qaytarılır; bildiriş qoşulmayıbsa xəbərdarlıq var', async () => {
    srv.db.prepare("INSERT INTO medications(name, dose, times, created_at) VALUES ('Vitamin D', '1 həb', '03:00, 23:59', '2026-01-01T00:00:00Z')").run();
    const { page, errors } = await newPhone(browser);
    await login(page, srv.url);
    await page.evaluate(() => { location.hash = 'dermanlar'; });
    await page.waitForSelector('.head3');
    expect(await page.textContent('.extra .opt b')).toContain('Xatırlatma bildirişi');
    expect(await tile(page, 'Bu gün qəbul')).toBe('0/2');
    await page.click('.extra [data-take]');
    await page.waitForFunction(() => [...document.querySelectorAll('.tile')].some((x) => x.textContent?.includes('1/2')));
    expect(await tile(page, 'Bu gün qəbul')).toBe('1/2');
    expect(await page.textContent('.extra .on ~ .tbody .ts, .extra .dot.on + .tbody .ts')).toContain('Qəbul edildi');
    await page.click('.extra .dot.on');
    await page.waitForFunction(() => [...document.querySelectorAll('.tile')].some((x) => x.textContent?.includes('0/2')));
    expect(await tile(page, 'Bu gün qəbul')).toBe('0/2');
    expect(errors).toEqual([]);
  });
  it('dərmanın xatırlatma ayarı formada açılıb-söndürülür', async () => {
    srv.db.prepare("INSERT INTO medications(name, times) VALUES ('Aspirin', '09:00')").run();
    const { page } = await newPhone(browser);
    await login(page, srv.url);
    await page.evaluate(() => { location.hash = 'dermanlar'; });
    await page.waitForSelector('.item');
    expect(await page.textContent('.item .m')).toContain('Vaxtında xatırladılır');
    await page.click('.item');
    await page.selectOption('#f_5', '0');
    await page.click('[data-sheet-save]');
    await page.waitForFunction(() => document.querySelector('.item .m')?.textContent?.includes('söndürülüb'));
  });
});
