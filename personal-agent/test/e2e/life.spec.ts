import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import type { Browser } from 'playwright';
import { startServer, launch, newPhone, login } from './harness.js';

let srv: Awaited<ReturnType<typeof startServer>>;
let browser: Browser;
beforeAll(async () => { browser = await launch(); });
afterAll(async () => { await browser.close(); });
beforeEach(async () => { srv = await startServer(); });
afterEach(async () => { await srv.close(); });

describe('yeni Şəxsi bölmələr', () => {
  it('alış siyahısı: əlavə et, sağa sürüşdür → alındı; vərdiş: sürüşdür → bu gün ✓ və seriya; sənəd və gün əlavə olunur', async () => {
    const { page, errors } = await newPhone(browser);
    await login(page, srv.url);
    // Alış siyahısı
    await page.evaluate(() => { location.hash = 'alis'; });
    await page.waitForSelector('.fab');
    await page.click('[data-add]');
    await page.fill('#f_0', 'Süd'); await page.fill('#f_1', '2 litr');
    await page.click('[data-sheet-save]');
    await page.waitForSelector('.item[data-sw-r]');
    const b = (await (await page.$('.item[data-sw-r] .t'))!.boundingBox())!;
    await page.mouse.move(b.x + 20, b.y + 5); await page.mouse.down();
    for (let i = 1; i <= 8; i++) await page.mouse.move(b.x + 20 + 25 * i, b.y + 6);
    await page.mouse.up();
    await page.waitForFunction(() => !document.querySelector('.item[data-sw-r]'), null, { timeout: 8000 });
    expect((srv.db.prepare('SELECT done FROM shopping WHERE id = 1').get() as { done: number }).done).toBe(1);
    // Vərdiş
    srv.db.prepare("INSERT INTO habits(title) VALUES ('Gəzinti')").run();
    await page.evaluate(() => { location.hash = 'verdisler'; });
    await page.waitForSelector('.item');
    await page.click('.item');
    await page.click('[data-sheet-extra="0"]');
    await page.waitForFunction(() => document.querySelector('.item .pill')?.textContent?.includes('✓'), null, { timeout: 8000 });
    expect(await page.textContent('.item .m')).toContain('seriya 1 gün');
    // Sənəd
    await page.evaluate(() => { location.hash = 'senedler'; });
    await page.waitForSelector('[data-add]');
    await page.click('[data-add]');
    await page.fill('#f_0', 'Pasport');
    await page.fill('#f_1', new Date(Date.now() + 10 * 86400_000).toISOString().slice(0, 10));
    await page.click('[data-sheet-save]');
    await page.waitForSelector('.item');
    expect(await page.textContent('.item .pill')).toContain('gün');
    // Əhəmiyyətli gün
    await page.evaluate(() => { location.hash = 'gunler'; });
    await page.waitForSelector('[data-add]');
    await page.click('[data-add]');
    await page.fill('#f_0', 'Anam'); await page.fill('#f_2', '1965-06-15');
    await page.click('[data-sheet-save]');
    await page.waitForSelector('.item');
    expect(await page.textContent('.item .m')).toContain('yaş');
    expect(errors).toEqual([]);
    await page.close();
  });
});
