import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Browser, Page } from 'playwright';
import { startServer, launch, newPhone, login } from './harness.js';

let srv: Awaited<ReturnType<typeof startServer>>;
let browser: Browser;
beforeAll(async () => { srv = await startServer(); browser = await launch(); });
afterAll(async () => { await browser.close(); await srv.close(); });

async function openLeaf(page: Page, section: string, leaf: string) {
  await page.click(`[data-go="${section}"]`);
  await page.waitForSelector(`[data-go="${leaf}"]`);
  await page.click(`[data-go="${leaf}"]`);
  await page.waitForSelector('.head3');
}
const tile = (page: Page, label: string) =>
  page.evaluate((l) => [...document.querySelectorAll('.tile')].find((t) => t.querySelector('.k')!.textContent === l)?.querySelector('.v')?.textContent, label);
const rowTitles = (page: Page) => page.$$eval('.item .t', (e) => e.map((x) => x.textContent));

describe('work screens', () => {
  it('creates a task, keeps it after reload, edits it and deletes it', async () => {
    const { page, errors } = await newPhone(browser);
    await login(page, srv.url);
    await openLeaf(page, 'is', 'tapshiriqlar');
    expect(await page.textContent('.empty')).toContain('Burada hələ heç nə yoxdur');

    await page.click('[data-add]');
    await page.fill('#f_0', 'Hesabatı hazırla');
    await page.fill('#f_2', 'mən');
    await page.click('[data-sheet-save]');
    await page.waitForFunction(() => document.querySelector('.item .t')?.textContent === 'Hesabatı hazırla');

    await page.reload();
    await page.waitForSelector('.item');
    expect(await rowTitles(page)).toEqual(['Hesabatı hazırla']);
    expect(await tile(page, 'Açıq')).toBe('1');

    await page.click('.item');
    await page.selectOption('#f_4', 'done');
    await page.click('[data-sheet-save]');
    await page.waitForFunction(() => [...document.querySelectorAll('.tile')].find((t) => t.querySelector('.k')!.textContent === 'Açıq')?.querySelector('.v')?.textContent === '0');

    await page.click('.item');
    await page.click('[data-sheet-delete]');
    expect(await page.textContent('[data-sheet-delete]')).toContain('Əminsən');
    await page.click('[data-sheet-delete]');
    await page.waitForSelector('.empty');
    expect(errors).toEqual([]);
    await page.close();
  });

  it('an overdue open task shows as late and appears under the Gecikən chip', async () => {
    const { page } = await newPhone(browser);
    await login(page, srv.url);
    await openLeaf(page, 'is', 'tapshiriqlar');
    await page.click('[data-add]');
    await page.fill('#f_0', 'Köhnə iş');
    await page.fill('#f_1', '2020-01-01T10:00');
    await page.click('[data-sheet-save]');
    await page.waitForSelector('.item');
    expect(await tile(page, 'Gecikən')).toBe('1');
    await page.click('[data-chip="late"]');
    await page.waitForSelector('.item .pill.late');
    await page.click('[data-chip="done"]');
    await page.waitForSelector('.empty');
    await page.close();
  });

  it('requires a title and shows the error inside the sheet', async () => {
    const { page } = await newPhone(browser);
    await login(page, srv.url);
    await openLeaf(page, 'is', 'tapshiriqlar');
    await page.click('[data-add]');
    await page.click('[data-sheet-save]');
    await page.waitForFunction(() => document.querySelector('#sheet-err')?.textContent?.includes('boş ola bilməz'));
    await page.close();
  });

  it('meeting without a result is flagged after it is marked held', async () => {
    const { page } = await newPhone(browser);
    await login(page, srv.url);
    await openLeaf(page, 'is', 'gorushler');
    await page.click('[data-add]');
    await page.fill('#f_0', 'Bankla kredit görüşü');
    await page.selectOption('#f_5', 'held');
    await page.click('[data-sheet-save]');
    await page.waitForSelector('.item .pill.late');
    expect(await tile(page, 'Nəticəsi yazılmayıb')).toBe('1');
    await page.close();
  });

  it('projects show a progress bar', async () => {
    const { page } = await newPhone(browser);
    await login(page, srv.url);
    await openLeaf(page, 'is', 'layiheler');
    await page.click('[data-add]');
    await page.fill('#f_0', 'Onlayn mağaza');
    await page.fill('#f_3', '68');
    await page.click('[data-sheet-save]');
    await page.waitForSelector('.bar > i');
    expect(await page.$eval('.bar > i', (e) => (e as HTMLElement).style.width)).toBe('68%');
    await page.close();
  });
});

describe('personal screens', () => {
  it('movie, home idea with a manat amount, and trip can be added', async () => {
    const { page, errors } = await newPhone(browser);
    await login(page, srv.url);
    await openLeaf(page, 'sexsi', 'filmler');
    await page.click('[data-add]');
    await page.fill('#f_0', 'Interstellar');
    await page.click('[data-sheet-save]');
    await page.waitForFunction(() => document.querySelector('.item .t')?.textContent === 'Interstellar');

    await page.click('.back');
    await page.waitForSelector('[data-go="ev"]');
    await page.click('[data-go="ev"]');
    await page.waitForSelector('.head3');
    await page.click('[data-add]');
    await page.fill('#f_0', 'Mətbəxə davlumbaz');
    await page.fill('#f_2', '320,50');
    await page.click('[data-sheet-save]');
    await page.waitForFunction(() => document.querySelector('.item .amt')?.textContent?.includes('320,50'));
    await page.click('.item');
    expect(await page.inputValue('#f_2')).toBe('320,5');
    await page.click('[data-sheet-close]');

    await page.fill('#f_2', 'abc').catch(() => {});
    await page.click('.back');
    await page.waitForSelector('[data-go="seyahet"]');
    await page.click('[data-go="seyahet"]');
    await page.waitForSelector('.head3');
    await page.click('[data-add]');
    await page.fill('#f_0', 'Tbilisi');
    await page.fill('#f_2', 'abc');
    await page.click('[data-sheet-save]');
    await page.waitForFunction(() => document.querySelector('#sheet-err')?.textContent?.includes('düzgün məbləğ deyil'));
    await page.fill('#f_2', '1500');
    await page.click('[data-sheet-save]');
    await page.waitForFunction(() => document.querySelector('.item .amt')?.textContent?.includes('1 500'));
    expect(errors).toEqual([]);
    await page.close();
  });

  it('health entries and Azerbaijani search characters render correctly', async () => {
    const { page } = await newPhone(browser);
    await login(page, srv.url);
    await openLeaf(page, 'sexsi', 'saglamliq');
    await page.click('[data-add]');
    await page.fill('#f_0', 'İşığa çıxma, şəfəq ğ ə');
    await page.click('[data-sheet-save]');
    await page.waitForFunction(() => document.querySelector('.item .t')?.textContent === 'İşığa çıxma, şəfəq ğ ə');
    await page.close();
  });
});
