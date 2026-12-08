import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Browser } from 'playwright';
import { startServer, launch, newPhone, login } from './harness.js';
import { getSetting, setSetting, TG } from '../../src/telegram/store.js';
import type { TgClient } from '../../src/telegram/client.js';

const GOOD = '123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw0';
const sent: string[] = [];
const fake: TgClient = {
  async getMe() { return { username: 'umud_bot' }; },
  async sendMessage(_c, t) { sent.push(t); },
  async getUpdates() { return []; },
};
let srv: Awaited<ReturnType<typeof startServer>>;
let browser: Browser;
beforeAll(async () => {
  srv = await startServer((token) => {
    if (token !== GOOD) throw new Error('rədd');
    return fake;
  });
  browser = await launch();
});
afterAll(async () => { await browser.close(); await srv.close(); });

describe('Ayarlar: Telegram', () => {
  it('ana ekrandan açılır, yanlış token səhv göstərir, düzgün token kodu göstərir, bağlandıqdan sonra test mesajı gedir', async () => {
    const { page, errors } = await newPhone(browser);
    await login(page, srv.url);
    await page.click('[data-go="ayarlar"]');
    await page.click('summary:has-text("Telegram")');
    await page.waitForSelector('#tg-token');

    await page.fill('#tg-token', 'yanlis');
    await page.click('[data-act="tg-save"]');
    await page.waitForFunction(() => document.querySelector('#set-err')?.textContent?.includes('Token düzgün deyil'));

    await page.fill('#tg-token', GOOD);
    await page.click('[data-act="tg-save"]');
    await page.waitForSelector('.amt');
    const code = (await page.textContent('.amt'))!.trim();
    expect(code).toMatch(/^\d{6}$/);
    expect(await page.textContent('#app')).toContain('@umud_bot');
    expect(await page.content()).not.toContain(GOOD);

    setSetting(srv.db, TG.chatId, '55'); // bot kodu qəbul etmiş kimi
    await page.click('[data-act="tg-refresh"]');
    await page.waitForSelector('[data-act="tg-test"]');
    await page.click('[data-act="tg-test"]');
    await page.waitForFunction(() => document.querySelector('.toast')?.textContent?.includes('göndərildi'));
    expect(sent).toContain('Yoxlama: bağlantı işləyir.');

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    expect(errors.filter((e) => !/status of 400/.test(e))).toEqual([]); // yanlış tokenə gözlənilən 400

    await page.click('[data-act="tg-remove"]');
    await page.click('[data-act="tg-remove"]'); // iki toxunuş: təsdiq
    await page.waitForSelector('#tg-token');
    expect(getSetting(srv.db, TG.token)).toBeNull();
    await page.close();
  });
});
