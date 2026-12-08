import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Browser } from 'playwright';
import { startServer, launch, newPhone, login } from './harness.js';

let srv: Awaited<ReturnType<typeof startServer>>;
let browser: Browser;
beforeAll(async () => { srv = await startServer(); browser = await launch(); });
afterAll(async () => { await browser.close(); await srv.close(); });

async function toHome(page: import('playwright').Page) {
  await page.click('.back');
  await page.waitForSelector('.card2');
  await page.click('.back');
  await page.waitForSelector('.anote');
}

describe('full pass', () => {
  it('a fresh database through all three sections, reload and logout, with a clean console', async () => {
    const { page, errors } = await newPhone(browser);
    await login(page, srv.url);

    // İş
    await page.click('[data-go="is"]');
    await page.click('[data-go="tapshiriqlar"]');
    await page.click('[data-add]');
    await page.fill('#f_0', 'Qiymət təklifini göndər');
    await page.click('[data-sheet-save]');
    await page.waitForSelector('.item');
    await toHome(page);

    // Maliyyə
    await page.click('[data-go="maliyye"]');
    await page.click('[data-go="hesablar"]');
    await page.click('[data-add]');
    await page.fill('#f_0', 'Əsas kart');
    await page.fill('#f_2', '2180');
    await page.click('[data-sheet-save]');
    await page.waitForSelector('.item');
    await page.click('.back');
    await page.waitForSelector('.card2');
    await page.click('[data-go="xercler"]');
    await page.click('[data-add]');
    await page.fill('#f_0', 'Bazarlıq');
    await page.fill('#f_1', '37');
    await page.click('[data-sheet-save]');
    await page.waitForSelector('.item');
    await toHome(page);

    // Şəxsi
    await page.click('[data-go="sexsi"]');
    await page.click('[data-go="filmler"]');
    await page.click('[data-add]');
    await page.fill('#f_0', 'Parasite');
    await page.click('[data-sheet-save]');
    await page.waitForSelector('.item');

    // Ana səhifə real vəziyyəti göstərir
    await toHome(page);
    await page.waitForSelector('.mstrip');
    expect((await page.$eval('.mstrip', (e) => e.textContent ?? '')).replace(/\u00a0/g, ' ')).toContain('2 143'); // 2180 − 37
    await page.click('.tab[data-go="sexsi"]');
    await page.waitForSelector('.card2');
    expect(await page.$$eval('.card2 .sub', (e) => e.map((x) => x.textContent ?? '').join(' '))).toContain('1 film');

    await page.click('.tab[data-go=""]');
    await page.waitForSelector('.anote');
    await page.reload();
    await page.waitForSelector('.anote');

    await page.click('[data-logout]');
    await page.waitForSelector('#login-go');
    await page.reload();
    await page.waitForSelector('#login-go');

    expect(errors).toEqual([]);
    await page.close();
  });
});
