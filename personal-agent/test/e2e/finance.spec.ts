import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import type { Browser, Page } from 'playwright';
import { startServer, launch, newPhone, login } from './harness.js';

let srv: Awaited<ReturnType<typeof startServer>>;
let browser: Browser;
beforeAll(async () => { browser = await launch(); });
afterAll(async () => { await browser.close(); });
beforeEach(async () => { srv = await startServer(); });
afterEach(async () => { await srv.close(); });

async function openLeaf(page: Page, leaf: string) {
  if (!(await page.$(`[data-go="${leaf}"]`))) {
    await page.click('[data-go="maliyye"]');
    await page.waitForSelector(`[data-go="${leaf}"]`);
  }
  await page.click(`[data-go="${leaf}"]`);
  await page.waitForSelector('.head3');
}
const tile = (page: Page, label: string) =>
  page.evaluate((l) => [...document.querySelectorAll('.tile')].find((t) => t.querySelector('.k')!.textContent === l)?.querySelector('.v')?.textContent, label);
const back = async (page: Page) => { await page.click('.back'); await page.waitForSelector('.card2'); };

async function addAccount(page: Page, name: string, opening: string) {
  await openLeaf(page, 'hesablar');
  await page.click('[data-add]');
  await page.fill('#f_0', name);
  await page.fill('#f_2', opening);
  await page.click('[data-sheet-save]');
  await page.waitForFunction((n) => [...document.querySelectorAll('.item .t')].some((e) => e.textContent === n), name);
  await back(page);
}
const nbsp = (s: string) => s.replace(/ /g, ' ').replace(/ ₼/g, ' ₼');

describe('finance screens', () => {
  it('account, expense and balance flow', async () => {
    const { page, errors } = await newPhone(browser);
    await login(page, srv.url);
    await addAccount(page, 'Əsas kart', '1000');
    await openLeaf(page, 'xercler');
    await page.click('[data-add]');
    await page.fill('#f_0', 'Bazarlıq');
    await page.fill('#f_1', '50');
    await page.click('[data-sheet-save]');
    await page.waitForSelector('.item .amt');
    expect(await page.textContent('.item .amt')).toBe('−50 ₼');
    await back(page);
    await openLeaf(page, 'hesablar');
    expect(await page.textContent('.item .amt')).toBe('950\u00a0₼');
    expect(errors).toEqual([]);
    await page.close();
  });

  it('transfer changes both balances and is not income or expense in Hesabatlar', async () => {
    const { page } = await newPhone(browser);
    await login(page, srv.url);
    await addAccount(page, 'A', '1000');
    await addAccount(page, 'B', '0');
    await openLeaf(page, 'hesablar');
    await page.click('[data-top="0"]');
    await page.selectOption('#f_0', { label: 'A' });
    await page.selectOption('#f_1', { label: 'B' });
    await page.fill('#f_2', '250');
    await page.click('[data-sheet-save]');
    await page.waitForFunction(() => [...document.querySelectorAll('.item .amt')].map((e) => e.textContent).includes('250 ₼'));
    const amts = await page.$$eval('.item .amt', (e) => e.map((x) => x.textContent));
    expect(amts).toEqual(['250 ₼', '750 ₼']); // sonuncu əlavə olunan hesab (B) birinci
    await back(page);
    await openLeaf(page, 'hesabatlar');
    expect(await tile(page, 'Gəlir')).toBe('0 ₼');
    expect(await tile(page, 'Xərc')).toBe('0 ₼');
    await page.close();
  });

  it('a zero or negative amount is rejected in the form', async () => {
    const { page } = await newPhone(browser);
    await login(page, srv.url);
    await addAccount(page, 'A', '10');
    await openLeaf(page, 'xercler');
    for (const bad of ['0', '-5']) {
      await page.click('[data-add]');
      await page.fill('#f_0', 'x');
      await page.fill('#f_1', bad);
      await page.click('[data-sheet-save]');
      await page.waitForFunction(() => document.querySelector('#sheet-err')?.textContent?.includes('düzgün məbləğ deyil'));
      await page.click('[data-sheet-close]');
    }
    expect(await page.$('.item')).toBeNull();
    await page.close();
  });

  it('paying a bill marks it paid and creates an expense', async () => {
    const { page } = await newPhone(browser);
    await login(page, srv.url);
    await addAccount(page, 'A', '100');
    await openLeaf(page, 'kommunal');
    await page.click('[data-add]');
    await page.selectOption('#f_0', 'İşıq');
    await page.fill('#f_1', '58');
    await page.fill('#f_2', '2027-01-20');
    await page.click('[data-sheet-save]');
    await page.waitForSelector('.item .pill');
    await page.click('.item');
    await page.click('[data-sheet-extra="0"]');
    await page.click('[data-sheet-save]');
    await page.waitForFunction(() => document.querySelector('.item .pill')?.textContent === 'Ödənilib');
    await back(page);
    await openLeaf(page, 'xercler');
    expect(await page.textContent('.item .amt')).toBe('−58 ₼');
    await page.close();
  });

  it('a debt has a category and a pay type; monthly needs an amount; a full installment moves the next date', async () => {
    const { page } = await newPhone(browser);
    await login(page, srv.url);
    await addAccount(page, 'A', '1000');
    await openLeaf(page, 'borclar');
    await page.click('[data-add]');
    // yeni borcda ağlabatan seçimlər hazır gəlir
    expect(await page.inputValue('#f_1')).toBe('bank');
    expect(await page.inputValue('#f_4')).toBe('monthly');
    const cats = await page.$$eval('#f_1 option', (o) => o.map((x) => x.textContent));
    expect(cats).toEqual(expect.arrayContaining(['Bank krediti', 'Lombard', 'Lizinq', 'Dost', 'Ev və ipoteka']));
    expect(await page.$$eval('#f_4 option', (o) => o.map((x) => x.textContent))).toEqual(['Aylıq', 'İllik', 'Birdəfəlik']);

    await page.fill('#f_0', 'Kapital Bank');
    await page.fill('#f_3', '1200');
    await page.fill('#f_6', '2027-01-31');
    await page.click('[data-sheet-save]'); // hər ödənişin məbləği yoxdur
    await page.waitForFunction(() => document.getElementById('sheet-err')?.textContent?.includes('hər ödənişin məbləğini'));
    await page.fill('#f_5', '100');
    await page.click('[data-sheet-save]');
    await page.waitForSelector('.item .amt');
    const meta = await page.textContent('.item .m');
    expect(meta).toContain('Bank krediti · Aylıq');
    expect(meta).toMatch(/hər dəfə 100\s₼/);
    expect(meta).toContain('Növbəti ödəniş: 31 yan');

    // kateqoriya süzgəci
    await page.click('[data-chip="cat:lombard"]');
    await page.waitForSelector('.empty2');
    await page.click('[data-chip="cat:bank"]');
    await page.waitForSelector('.item');

    // tam taksit ödənəndə növbəti tarix bir ay irəli keçir
    await page.click('.item');
    await page.click('[data-sheet-extra="1"]');
    await page.fill('#f_0', '100');
    await page.click('[data-sheet-save]');
    await page.waitForFunction(() => document.querySelector('.item .m')?.textContent?.includes('Növbəti ödəniş: 28 fev'));
    await page.close();
  });

  it('an obligation without a total (e.g. monthly rent) can be saved, shows the monthly amount and never closes', async () => {
    const { page } = await newPhone(browser);
    await login(page, srv.url);
    await addAccount(page, 'A', '5000');
    await openLeaf(page, 'borclar');
    await page.click('[data-add]');
    await page.fill('#f_0', 'Mənzil icarəsi');
    // «Ümumi məbləğ» məcburi deyil, boş qalır
    expect(await page.$eval('#f_3', (el) => (el as HTMLInputElement).value)).toBe('');
    expect(await page.textContent('label[for="f_3"]')).not.toContain('*');
    await page.selectOption('#f_4', 'once');
    await page.fill('#f_5', '500');
    await page.fill('#f_6', '2027-01-05');
    await page.click('[data-sheet-save]'); // ümumi məbləğ yox + birdəfəlik = mənasızdır
    await page.waitForFunction(() => document.getElementById('sheet-err')?.textContent?.includes('aylıq və ya illik'));
    await page.selectOption('#f_4', 'monthly');
    await page.click('[data-sheet-save]');
    await page.waitForSelector('.item .amt');
    expect((await page.textContent('.item .amt'))!.replace(/\s/g, ' ')).toBe('500 ₼ / ay');
    expect(await page.textContent('.item .m')).toContain('Davamlı öhdəlik');
    expect(await tile(page, 'Aylıq yük')).toMatch(/^500\s₼$/);
    await page.click('.item');
    await page.click('[data-sheet-extra="1"]');
    expect(await page.inputValue('#f_0')).toBe('500'); // ödənişin məbləği taksitdən gəlir
    await page.click('[data-sheet-save]');
    await page.waitForFunction(() => document.querySelector('.item .m')?.textContent?.includes('Növbəti ödəniş: 5 fevral'));
    expect(await page.textContent('.item .pill')).toBe('Bu ay ödənilib'); // bağlanmır, yalnız bu ay ödənilmiş işarəsi var
    await page.close();
  });

  it('a debt payment lowers the remaining amount', async () => {
    const { page } = await newPhone(browser);
    await login(page, srv.url);
    await addAccount(page, 'A', '500');
    await openLeaf(page, 'borclar');
    await page.click('[data-add]');
    await page.fill('#f_0', 'Elçin');
    await page.selectOption('#f_1', 'friend');
    await page.fill('#f_3', '200');
    await page.selectOption('#f_4', 'once');
    await page.fill('#f_6', '2027-01-20');
    await page.click('[data-sheet-save]');
    await page.waitForSelector('.item .amt');
    await page.click('.item');
    await page.click('[data-sheet-extra="1"]');
    await page.fill('#f_0', '50');
    await page.click('[data-sheet-save]');
    await page.waitForFunction(() => document.querySelector('.item .amt')?.textContent === '150 ₼');
    await page.close();
  });

  it('budget over the limit turns red; recurring and savings can be added', async () => {
    const { page } = await newPhone(browser);
    await login(page, srv.url);
    await addAccount(page, 'A', '1000');
    await openLeaf(page, 'xercler');
    await page.click('[data-add]');
    await page.fill('#f_0', 'Kafe');
    await page.fill('#f_1', '210');
    await page.selectOption('#f_2', { label: 'Kafe' });
    await page.click('[data-sheet-save]');
    await page.waitForSelector('.item');
    await back(page);
    await openLeaf(page, 'budce');
    await page.click('[data-add]');
    await page.selectOption('#f_0', { label: 'Kafe' });
    await page.fill('#f_1', '200');
    await page.click('[data-sheet-save]');
    await page.waitForSelector('.bar.over');
    await back(page);

    await openLeaf(page, 'daimi');
    await page.click('[data-add]');
    await page.fill('#f_0', 'İdman zalı');
    await page.fill('#f_1', '60');
    await page.fill('#f_2', '31');
    await page.click('[data-sheet-save]');
    await page.waitForFunction(() => document.querySelector('.item .t')?.textContent === 'İdman zalı');
    expect(await tile(page, 'Aylıq cəmi')).toBe('60 ₼');
    await back(page);

    await openLeaf(page, 'yigim');
    await page.click('[data-add]');
    await page.fill('#f_0', 'Noutbuk');
    await page.fill('#f_1', '3000');
    await page.fill('#f_2', '300');
    await page.click('[data-sheet-save]');
    await page.waitForSelector('.bar > i');
    expect(await page.$eval('.bar > i', (e) => (e as HTMLElement).style.width)).toBe('10%');
    await page.close();
  });

  it('reports switch period and show the savings rate', async () => {
    const { page } = await newPhone(browser);
    await login(page, srv.url);
    await addAccount(page, 'A', '0');
    await openLeaf(page, 'gelirler');
    await page.click('[data-add]');
    await page.fill('#f_0', 'Maaş');
    await page.fill('#f_1', '1000');
    await page.click('[data-sheet-save]');
    await page.waitForSelector('.item');
    await back(page);
    await openLeaf(page, 'hesabatlar');
    expect(await tile(page, 'Gəlir')).toBe('1 000 ₼');
    await page.click('[data-chip="year"]');
    await page.waitForFunction(() => document.querySelector('.chip[data-chip="year"]')?.getAttribute('aria-pressed') === 'true');
    expect(await page.textContent('.rows .item .amt')).toBe('100%');
    await page.close();
  });
});
