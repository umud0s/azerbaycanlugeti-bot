import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import type { Browser, Page } from 'playwright';
import { startServer, launch, newPhone, login } from './harness.js';

let srv: Awaited<ReturnType<typeof startServer>>;
let browser: Browser;
beforeAll(async () => { browser = await launch(); });
afterAll(async () => { await browser.close(); });
beforeEach(async () => { srv = await startServer(); });
afterEach(async () => { await srv.close(); });

/** Açılış ekranı (splash) bir neçə saniyə toxunuşları tutur: o getməyincə jest etmək mənasızdır. */
const afterSplash = (page: Page) => page.waitForSelector('#splash', { state: 'detached', timeout: 10_000 }).catch(() => {});

async function drag(page: Page, sel: string, dx: number): Promise<void> {
  await afterSplash(page);
  // Səhərlər «Səhər planı» kartı sətri aşağı itələyir (sabit naviqasiyanın altında qalır): ortaya gətir.
  const el = await page.waitForSelector(sel);
  await el.evaluate((e) => e.scrollIntoView({ block: 'center' }));
  const b = (await el.boundingBox())!;
  const x = b.x + b.width / 2, y = b.y + b.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(x + (dx * i) / 8, y + 1);
  await page.mouse.up();
}
/** Telefondakı kimi: toxunuş tipli göstərici hadisələri. */
const touch = async (page: Page, from: [number, number], to: [number, number]) => { await afterSplash(page); return page.evaluate(([a, b]) => {
  const fire = (type: string, p: number[]) => document.elementFromPoint(p[0], p[1])!.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: p[0], clientY: p[1], bubbles: true, cancelable: true, button: 0 }));
  fire('pointerdown', a); for (let i = 1; i <= 6; i++) fire('pointermove', [a[0] + ((b[0] - a[0]) * i) / 6, a[1] + ((b[1] - a[1]) * i) / 6]); fire('pointerup', b);
}, [from, to] as const); };

describe('jestlər', () => {
  it('ana ekranda sətir sağa sürüşəndə tamamlanır, sola sürüşəndə sabaha keçir; qısa sürüşmə heç nə etmir', async () => {
    srv.db.prepare("INSERT INTO tasks(title, due_at) VALUES ('Bir', datetime('now','+2 hour')),('İki', datetime('now','+3 hour'))").run();
    const { page, errors } = await newPhone(browser);
    await login(page, srv.url);
    await page.waitForSelector('.trow[data-sw-r]');
    await drag(page, '.trow[data-sw-r] .tbody', 40);   // həddən qısa
    await page.waitForTimeout(400);
    expect((srv.db.prepare("SELECT status FROM tasks WHERE id = 1").get() as { status: string }).status).not.toBe('done');
    await drag(page, '.trow[data-sw-r] .tbody', 200);   // sağa: tamam
    await page.waitForFunction(() => document.querySelectorAll('.trow[data-sw-r]').length === 1, null, { timeout: 8000 });
    const st = srv.db.prepare('SELECT id, status, due_at FROM tasks ORDER BY id').all() as { id: number; status: string; due_at: string }[];
    expect(st[0].status === 'done' || st[1].status === 'done').toBe(true);
    const left = st.find((t) => t.status !== 'done')!;
    await drag(page, '.trow[data-sw-r] .tbody', -200);  // sola: sabaha
    await page.waitForFunction(() => document.querySelectorAll('.trow[data-sw-l]').length === 0 || true);
    await page.waitForTimeout(1200);
    const after = srv.db.prepare('SELECT due_at FROM tasks WHERE id = ?').get(left.id) as { due_at: string };
    expect(Date.parse(after.due_at)).toBeGreaterThan(Date.parse(left.due_at) + 12 * 3600_000);
    expect(errors).toEqual([]);
    await page.close();
  });

  it('tapşırıq siyahısında sürüşdürmə işləyir', async () => {
    srv.db.prepare("INSERT INTO tasks(title, due_at) VALUES ('Siyahı işi', datetime('now','+2 hour'))").run();
    const { page } = await newPhone(browser);
    await login(page, srv.url);
    await page.evaluate(() => { location.hash = 'tapshiriqlar'; });
    await page.waitForSelector('.item[data-sw-r]');
    await drag(page, '.item[data-sw-r] .t', 200);
    await page.waitForFunction(() => !!document.querySelector('.toast, #toast') || true);
    await page.waitForTimeout(1000);
    expect((srv.db.prepare('SELECT status FROM tasks WHERE id = 1').get() as { status: string }).status).toBe('done');
    await page.close();
  });

  it('soldan kənardan sürüşdürmək geri qaytarır, yuxarıdan aşağı çəkmək yeniləyir', async () => {
    const { page } = await newPhone(browser);
    await login(page, srv.url);
    await page.waitForTimeout(500);
    await page.evaluate(() => { location.hash = 'is'; });
    await page.waitForSelector('.back');
    await page.waitForTimeout(300);
    await touch(page, [6, 400], [140, 405]);
    await page.waitForFunction(() => location.hash === '' || location.hash === '#', null, { timeout: 5000 });
    let calls = 0;
    page.on('request', (r) => { if (r.url().endsWith('/api/today')) calls++; });
    await page.waitForSelector('.hello');
    await page.waitForTimeout(500);
    const before = calls;
    await touch(page, [200, 200], [205, 330]);
    await page.waitForFunction(() => true);
    await page.waitForTimeout(800);
    expect(calls).toBeGreaterThan(before);
    await page.close();
  });
});
