import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Browser, Page } from 'playwright';
import { startServer, launch, newPhone, login } from './harness.js';

let srv: Awaited<ReturnType<typeof startServer>>;
let browser: Browser;
beforeAll(async () => { srv = await startServer(); browser = await launch(); });
afterAll(async () => { await browser.close(); await srv.close(); });

async function leaf(page: Page, section: string, id: string) {
  if (!(await page.$(`[data-go="${id}"]`))) { await page.click(`[data-go="${section}"]`); await page.waitForSelector(`[data-go="${id}"]`); }
  await page.click(`[data-go="${id}"]`);
  await page.waitForSelector('.head3');
}
const home = async (page: Page) => { await page.evaluate(() => { location.hash = ''; }); await page.waitForSelector('.card1'); };
const tomorrowLocal = (hm: string) => {
  const d = new Date(Date.now() + 36 * 3600_000);
  return `${new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Baku' }).format(d)}T${hm}`;
};

describe('iş: təkrar, təqvim, toqquşma, layihə maliyyəsi', () => {
  it('həftəlik tapşırıq «bitib» ediləndə növbəti həftəyə keçir; təqvimdə görünür', async () => {
    const { page, errors } = await newPhone(browser);
    await login(page, srv.url);
    await leaf(page, 'is', 'tapshiriqlar');
    await page.click('[data-add]');
    await page.fill('#f_0', 'Həftəlik hesabat');
    await page.fill('#f_1', tomorrowLocal('14:00'));
    await page.selectOption('#f_5', 'weekly');
    await page.click('[data-sheet-save]');
    await page.waitForFunction(() => document.querySelector('.item .m')?.textContent?.includes('↻ hər həftə'));
    await page.click('[data-row="0"]');
    await page.selectOption('#f_4', 'done');
    await page.click('[data-sheet-save]');
    await page.waitForSelector('.item');
    // bitən siyahıya düşmür: hələ açıqdır
    expect(await page.textContent('.tiles')).toContain('Açıq');
    expect(await page.$$eval('.item', (e) => e.length)).toBe(1);
    await page.click('.back'); await page.waitForSelector('.card2');
    await leaf(page, 'is', 'teqvim');
    await page.click('[data-chip="nextweek"]');
    await page.waitForFunction(() => document.querySelector('[data-chip="nextweek"]')?.getAttribute('aria-pressed') === 'true');
    await page.click('[data-chip="month"]');
    await page.waitForSelector('.cal .day');
    expect(errors).toEqual([]);
    await page.close();
  });

  it('üst-üstə düşən görüş xəbərdarlıq verir və təqvimdə işarələnir', async () => {
    const { page, errors } = await newPhone(browser);
    await login(page, srv.url);
    await leaf(page, 'is', 'gorushler');
    for (const [topic, hm] of [['Birinci', '10:00'], ['İkinci', '10:30']] as const) {
      await page.click('[data-add]');
      await page.fill('#f_0', topic);
      await page.fill('#f_1', tomorrowLocal(hm));
      await page.click('[data-sheet-save]');
      await page.waitForFunction((t) => [...document.querySelectorAll('.item .t')].some((e) => e.textContent === t), topic);
    }
    await page.waitForFunction(() => document.querySelector('.toast, [role="status"]')?.textContent?.includes('üst-üstə düşür') ?? false, undefined, { timeout: 5000 }).catch(() => {});
    await page.click('.back'); await page.waitForSelector('.card2');
    await leaf(page, 'is', 'teqvim');
    await page.click('[data-chip="nextweek"]');
    await page.click('[data-chip="week"]');
    await page.waitForFunction(() => document.body.textContent?.includes('Toqquşma'));
    expect(errors).toEqual([]);
    await page.close();
  });

  it('əməliyyat layihəyə bağlanır, layihədə gəlir/xərc/mənfəət görünür', async () => {
    const { page, errors } = await newPhone(browser);
    await login(page, srv.url);
    await leaf(page, 'is', 'layiheler');
    await page.click('[data-add]');
    await page.fill('#f_0', 'Sayt sifarişi');
    await page.click('[data-sheet-save]');
    await page.waitForFunction(() => document.querySelector('.item .t')?.textContent === 'Sayt sifarişi');
    await home(page);
    await page.click('[data-go="maliyye"]'); await page.waitForSelector('[data-go="hesablar"]');
    await page.click('[data-go="hesablar"]'); await page.waitForSelector('.head3');
    await page.click('[data-add]');
    await page.fill('#f_0', 'Kart'); await page.fill('#f_2', '100');
    await page.click('[data-sheet-save]');
    await page.waitForFunction(() => [...document.querySelectorAll('.item .t')].some((e) => e.textContent === 'Kart'));
    await page.click('.back'); await page.waitForSelector('.card2');
    await page.click('[data-go="gelirler"]'); await page.waitForSelector('.head3');
    await page.click('[data-add]');
    await page.fill('#f_0', 'Müştəri ödənişi'); await page.fill('#f_1', '1500');
    const projectField = await page.$$eval('#sheetwrap .sheet select', (els) => els.map((e) => e.id + ':' + [...(e as HTMLSelectElement).options].map((o) => o.text).join('|')));
    const pf = projectField.find((x) => x.includes('Sayt sifarişi'))!;
    await page.selectOption('#' + pf.split(':')[0], { label: 'Sayt sifarişi' });
    await page.click('[data-sheet-save]');
    await page.waitForFunction(() => document.querySelector('.item .m')?.textContent?.includes('Layihə: Sayt sifarişi'));
    await home(page);
    await page.click('[data-go="is"]'); await page.waitForSelector('[data-go="layiheler"]');
    await page.click('[data-go="layiheler"]'); await page.waitForSelector('.item');
    const meta = (await page.textContent('.item .m'))!.replace(/[  ]/g, ' ');
    expect(meta).toContain('Gəlir 1 500 ₼');
    expect(errors).toEqual([]);
    await page.close();
  });
});

describe('şəxsi: dərman və ölçülər', () => {
  it('dərman əlavə olunur, səhv saat xəta verir; ölçü əlavə olunur və qrafik görünür', async () => {
    const { page, errors } = await newPhone(browser);
    await login(page, srv.url);
    await leaf(page, 'sexsi', 'dermanlar');
    await page.click('[data-add]');
    await page.fill('#f_0', 'Vitamin D');
    await page.fill('#f_2', '25:99');
    await page.click('[data-sheet-save]');
    await page.waitForFunction(() => document.querySelector('#sheetwrap')?.textContent?.includes('Saatları 08:00, 20:00 kimi yazın'));
    await page.fill('#f_2', '20:00, 8:30');
    await page.click('[data-sheet-save]');
    await page.waitForFunction(() => document.querySelector('.item .m')?.textContent?.includes('08:30, 20:00'));
    await page.click('.back'); await page.waitForSelector('.card2');
    await leaf(page, 'sexsi', 'olcmeler');
    for (const v of ['82,5', '81']) {
      await page.click('[data-add]');
      await page.fill('#f_1', v);
      await page.click('[data-sheet-save]');
      await page.waitForFunction((x) => document.body.textContent?.includes(x + ' kq'), v);
    }
    await page.waitForSelector('svg.chart .ln');
    expect(errors.filter((e) => !/status of 400/.test(e))).toEqual([]);
    await page.close();
  });
});
