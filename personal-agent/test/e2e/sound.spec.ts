import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Browser, Page } from 'playwright';
import { startServer, launch, newPhone, login } from './harness.js';

let srv: Awaited<ReturnType<typeof startServer>>;
let browser: Browser;
beforeAll(async () => { srv = await startServer(); browser = await launch(); });
afterAll(async () => { await browser.close(); await srv.close(); });

/** Hər yaradılan osilyator bir səs hadisəsidir; saymaqla səsin çıxıb-çıxmadığını görürük. */
async function spyAudio(page: Page) {
  await page.addInitScript(() => {
    (window as unknown as { __osc: number }).__osc = 0;
    const proto = AudioContext.prototype;
    const orig = proto.createOscillator;
    proto.createOscillator = function (this: AudioContext) { (window as unknown as { __osc: number }).__osc++; return orig.call(this); };
  });
}
const count = (page: Page) => page.evaluate(() => (window as unknown as { __osc: number }).__osc);

describe('səs effektləri', () => {
  it('böyük düymə, geri, yadda saxla və silmə səs verir; xəta da', async () => {
    const { page, errors } = await newPhone(browser);
    await spyAudio(page);
    await login(page, srv.url);
    const afterLogin = await count(page);
    expect(afterLogin).toBeGreaterThan(0); // giriş: bayquş səsi

    let n = afterLogin;
    const grew = async (label: string) => { const c = await count(page); expect(c, label).toBeGreaterThan(n); n = c; };

    await page.click('.card1'); await page.waitForSelector('.card2'); await grew('böyük düymə');
    await page.click('.card2'); await page.waitForSelector('[data-add]'); await grew('kiçik kart');
    await page.click('[data-add]'); await page.waitForSelector('#sheetwrap .sheet'); await grew('panel açılır');
    await page.fill('[data-key="title"]', 'Səs yoxlaması');
    await page.click('[data-sheet-save]'); await page.waitForSelector('#sheetwrap', { state: 'detached' }); await grew('yadda saxla');
    await page.click('[data-row]'); await page.waitForSelector('#sheetwrap .sheet'); await grew('qeydi aç');
    await page.click('[data-sheet-delete]'); await page.click('[data-sheet-delete]'); await page.waitForSelector('#sheetwrap', { state: 'detached' }); await grew('sil');
    await page.click('.back'); await grew('geri');
    expect(errors).toEqual([]);
    await page.close();
  });

  it('ana səhifədə bayquş var, toxunanda səslənir; Ayarlarda səs söndürülür', async () => {
    const { page } = await newPhone(browser);
    await spyAudio(page);
    await login(page, srv.url);
    await page.waitForSelector('.owl-sm');
    const before = await count(page);
    await page.click('.owl-sm');
    expect(await count(page)).toBeGreaterThan(before);

    await page.click('[data-go="ayarlar"]');
    await page.waitForSelector('[data-act="snd-toggle"]');
    await page.click('[data-act="snd-toggle"]');
    await page.waitForFunction(() => document.querySelector('[data-act="snd-toggle"]')?.textContent?.includes('bağlıdır'));
    const muted = await count(page);
    await page.click('.back');
    await page.waitForSelector('.card1');
    await page.click('.owl-sm');
    await page.click('.card1');
    await page.waitForSelector('.card2');
    expect(await count(page)).toBe(muted); // söndürülmüşdür: heç bir yeni səs yoxdur
    // seçim yadda qalır
    expect(await page.evaluate(() => localStorage.getItem('bayqush.sound'))).toBe('off');
    await page.close();
  });

  it('bayquş ana səhifədə yuxarıda mərkəzdədir; böyük kart basılanda və buraxılanda klaviatura səsi çıxır', async () => {
    const { page } = await newPhone(browser);
    await spyAudio(page);
    await login(page, srv.url);
    await page.waitForSelector('.owl-sm');
    const r = await page.evaluate(() => {
      const o = document.querySelector('.owl-sm')!.getBoundingClientRect();
      const c = document.querySelector('.card1')!.getBoundingClientRect();
      return { off: Math.abs(o.left + o.width / 2 - innerWidth / 2), above: o.bottom <= c.top, top: o.top };
    });
    expect(r.off).toBeLessThan(2);
    expect(r.above).toBe(true);
    expect(r.top).toBeLessThan(200);

    const box = (await (await page.$('.card1'))!.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    const n0 = await count(page);
    await page.mouse.down();
    const n1 = await count(page);
    expect(n1).toBeGreaterThan(n0); // basılma: «klak»
    await page.mouse.up();
    expect(await count(page)).toBeGreaterThan(n1); // buraxılma: «tık»
    await page.waitForSelector('.card2');
    await page.close();
  });
  it('İş sözündəki nöqtə kəsilmir: başlığın qutusu nöqtəni də əhatə edir', async () => {
    const { page } = await newPhone(browser);
    await login(page, srv.url);
    const r = await page.evaluate(() => {
      const h = document.querySelector('.card1 h2')!;
      const cs = getComputedStyle(h);
      return { text: h.textContent, pad: parseFloat(cs.paddingTop), size: parseFloat(cs.fontSize) };
    });
    expect(r.text).toBe('İş');
    expect(r.pad / r.size).toBeGreaterThanOrEqual(0.15);
    await page.close();
  });
});
