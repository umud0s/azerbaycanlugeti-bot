import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import type { Browser } from 'playwright';
import { startServer, launch, newPhone, login } from './harness.js';

let srv: Awaited<ReturnType<typeof startServer>>;
let browser: Browser;
beforeAll(async () => { browser = await launch(); });
afterAll(async () => { await browser.close(); });
beforeEach(async () => { srv = await startServer(); });
afterEach(async () => { await srv.close(); });

describe('peşə rejimləri (ekran)', () => {
  it('taksi rejiminə keç, qazanc yaz, adi rejimə qayıt: məlumat qalır, naviqasiya dəyişir', async () => {
    srv.db.prepare("INSERT INTO tasks(title) VALUES ('Adi tapşırıq')").run();
    const { page, errors } = await newPhone(browser);
    await login(page, srv.url);
    await page.waitForSelector('.tabs');
    expect(await page.$$eval('.tab', (e) => e.map((x) => (x as HTMLElement).dataset.go))).toEqual(['', 'is', 'maliyye', 'sexsi']);
    await page.click('.modelink');
    await page.waitForSelector('[data-mode="taxi"]');
    await page.click('[data-mode="taxi"]');
    await page.waitForSelector('.modehome');
    expect(await page.$$eval('.tab', (e) => e.map((x) => (x as HTMLElement).dataset.go))).toEqual(['', 'qazanc', 'taxixerc', 'mashin']);
    // adi bölmələr bağlıdır
    await page.evaluate(() => { location.hash = 'tapshiriqlar'; });
    await page.waitForSelector('.modehome');
    // qazanc yaz
    await page.click('.tab[data-go="qazanc"]');
    await page.waitForSelector('.fab');
    await page.click('.fab');
    await page.fill('#f_1', '85');
    await page.click('[data-sheet-save]');
    await page.waitForSelector('.item .amt');
    expect(await page.textContent('.item .amt')).toContain('85');
    // «+» düyməsi rejimin əməliyyatlarını göstərir
    await page.click('[data-quick]');
    expect(await page.textContent('.sheet')).toContain('Maşın xidməti');
    await page.click('[data-sheet-close]');
    // adi rejimə qayıt
    await page.click('.tab[data-go=""]');
    await page.waitForSelector('[data-mode="normal"]');
    await page.click('[data-mode="normal"]');
    await page.waitForSelector('.tab[data-go="is"]');
    expect(await page.$$eval('.tab', (e) => e.map((x) => (x as HTMLElement).dataset.go))).toEqual(['', 'is', 'maliyye', 'sexsi']);
    expect((srv.db.prepare('SELECT COUNT(*) n FROM taxi_earnings').get() as { n: number }).n).toBe(1);
    expect((srv.db.prepare('SELECT COUNT(*) n FROM tasks').get() as { n: number }).n).toBe(1);
    expect(errors).toEqual([]);
    await page.close();
  });

  it('bərbər: randevu yazılır, eyni vaxta ikinci randevu rədd olunur', async () => {
    const { page, errors } = await newPhone(browser);
    await login(page, srv.url);
    await page.waitForSelector('.tabs');
    await page.evaluate(() => { location.hash = 'rejimler'; });
    await page.waitForSelector('[data-mode="barber"]');
    await page.click('[data-mode="barber"]');
    await page.waitForSelector('.modehome');
    expect(await page.$$eval('.tab', (e) => e.map((x) => (x as HTMLElement).dataset.go))).toEqual(['', 'randevular', 'bmusteriler', 'xidmetler']);
    await page.click('.tab[data-go="randevular"]');
    await page.waitForSelector('.fab');
    for (let i = 0; i < 2; i++) {
      await page.click('.fab');
      await page.fill('#f_4', '20');
      await page.click('[data-sheet-save]');
      if (i === 0) await page.waitForSelector('.item .amt');
    }
    await page.waitForFunction(() => document.getElementById('sheet-err')?.textContent?.includes('başqa randevu'));
    expect(errors.filter((e) => !e.includes('400'))).toEqual([]);
    await page.close();
  });
});
