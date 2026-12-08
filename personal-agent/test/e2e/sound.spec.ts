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

    await page.click('.tab[data-go="is"]'); await page.waitForSelector('.card2'); await grew('alt naviqasiya');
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

  it('alt paneldə bayquş düyməsi var, toxunanda səslənir; Ayarlarda səs söndürülür', async () => {
    const { page } = await newPhone(browser);
    await spyAudio(page);
    await login(page, srv.url);
    await page.waitForSelector('.owlbtn');
    const before = await count(page);
    await page.click('.owlbtn');
    expect(await count(page)).toBeGreaterThan(before);
    await page.click('[data-sheet-close]');

    await page.click('[data-go="ayarlar"]');
    await page.waitForSelector('[data-act="snd-toggle"]');
    await page.click('[data-act="snd-toggle"]');
    await page.waitForFunction(() => document.querySelector('[data-act="snd-toggle"]')?.textContent?.includes('bağlıdır'));
    const muted = await count(page);
    await page.click('.back');
    await page.waitForSelector('.tabs');
    await page.click('.tab[data-go="is"]');
    await page.waitForSelector('.card2');
    expect(await count(page)).toBe(muted); // söndürülmüşdür: heç bir yeni səs yoxdur
    // seçim yadda qalır
    expect(await page.evaluate(() => localStorage.getItem('bayqush.sound'))).toBe('off');
    await page.close();
  });

  it('bayquş düyməsi alt panelin ortasındadır və sürətli əlavəni açır', async () => {
    const { page } = await newPhone(browser);
    await login(page, srv.url);
    await page.waitForSelector('.owlbtn');
    const r = await page.evaluate(() => {
      const o = document.querySelector('.owlbtn')!.getBoundingClientRect();
      return { off: Math.abs(o.left + o.width / 2 - innerWidth / 2), w: o.width, h: o.height, nav: !!document.querySelector('.tabs .owlbtn'), plus: !!document.querySelector('.quick svg') };
    });
    expect(r.off).toBeLessThan(2);
    expect(r.w).toBe(r.h);
    expect(r.nav).toBe(true);
    expect(r.plus).toBe(false);
    await page.click('.owlbtn');
    await page.waitForSelector('.qbtn');
    await page.close();
  });
});
