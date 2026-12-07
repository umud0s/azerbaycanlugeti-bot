import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Browser, Page } from 'playwright';
import { startServer, launch, newPhone, login } from './harness.js';
import type { AiClient } from '../../src/ai/anthropic.js';

// 1x1 şəffaf PNG
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const fake: AiClient = { async scanReceipt() { return { amount_q: 2350, merchant: 'Bravo', date: '2026-12-05', category: 'Ərzaq' }; } };
let srv: Awaited<ReturnType<typeof startServer>>;
let browser: Browser;
beforeAll(async () => { srv = await startServer(undefined, () => fake); browser = await launch(); });
afterAll(async () => { await browser.close(); await srv.close(); });

async function leaf(page: Page, id: string) {
  if (!(await page.$(`[data-go="${id}"]`))) { await page.click('[data-go="maliyye"]'); await page.waitForSelector(`[data-go="${id}"]`); }
  await page.click(`[data-go="${id}"]`);
  await page.waitForSelector('.head3');
}

describe('ağıllı maliyyə', () => {
  it('proqnoz, borc planı və analiz ekranları xətasız açılır', async () => {
    const { page, errors } = await newPhone(browser);
    await login(page, srv.url);
    await page.click('[data-go="maliyye"]');
    await page.waitForSelector('.card2');
    await leaf(page, 'proqnoz');
    expect(await page.textContent('.head3')).toContain('proqnoz');
    await page.click('.back'); await page.waitForSelector('.card2');
    await leaf(page, 'borcplani');
    expect(await page.textContent('#app')).toContain('Planlaşdırıla bilən borc yoxdur');
    await page.click('.back'); await page.waitForSelector('.card2');
    await leaf(page, 'analiz');
    await page.click('[data-chip="prev"]');
    await page.waitForFunction(() => document.querySelector('[data-chip="prev"]')?.getAttribute('aria-pressed') === 'true');
    expect(errors).toEqual([]);
    await page.close();
  });

  it('Ayarlarda SMS ünvanı görünür, qəbz açarı saxlanılır', async () => {
    const { page, errors } = await newPhone(browser);
    await login(page, srv.url);
    await page.click('[data-go="ayarlar"]');
    await page.waitForSelector('#sms-url');
    expect(await page.inputValue('#sms-url')).toContain('/api/ingest/sms?token=');
    await page.fill('#ai-key', 'yanlis');
    await page.click('[data-act="ai-save"]');
    await page.waitForFunction(() => document.querySelector('#ai-err')?.textContent?.includes('düzgün deyil'));
    await page.fill('#ai-key', 'sk-ant-api03-' + 'x'.repeat(30));
    await page.click('[data-act="ai-save"]');
    await page.waitForFunction(() => document.body.textContent?.includes('Qəbz oxuma aktivdir'));
    // yanlış açarla göndərilən sorğunun 400 cavabı gözlənilən haldır
    expect(errors.filter((e) => !e.includes('status of 400'))).toEqual([]);
    await page.close();
  });

  it('qəbz şəkli forma doldurur', async () => {
    const { page, errors } = await newPhone(browser);
    await login(page, srv.url);
    // hesab lazımdır
    await page.click('[data-go="maliyye"]'); await page.waitForSelector('.card2');
    await leaf(page, 'hesablar');
    await page.click('[data-add]');
    await page.fill('#f_0', 'Kart'); await page.fill('#f_2', '500');
    await page.click('[data-sheet-save]');
    await page.waitForFunction(() => [...document.querySelectorAll('.item .t')].some((e) => e.textContent === 'Kart'));
    await page.click('.back'); await page.waitForSelector('.card2');
    await leaf(page, 'xercler');
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-top="0"]')]);
    await chooser.setFiles({ name: 'q.png', mimeType: 'image/png', buffer: PNG });
    await page.waitForSelector('#sheetwrap .sheet');
    expect(await page.inputValue('#f_0')).toBe('Bravo');
    expect(await page.inputValue('#f_1')).toMatch(/^23[.,]5/);
    await page.click('[data-sheet-save]');
    await page.waitForFunction(() => [...document.querySelectorAll('.item .t')].some((e) => e.textContent === 'Bravo'));
    expect(errors).toEqual([]);
    await page.close();
  });
});
