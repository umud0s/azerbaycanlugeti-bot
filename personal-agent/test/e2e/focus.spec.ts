import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import type { Browser } from 'playwright';
import { startServer, launch, newPhone, login } from './harness.js';

let srv: Awaited<ReturnType<typeof startServer>>;
let browser: Browser;
beforeAll(async () => { browser = await launch(); });
afterAll(async () => { await browser.close(); });
beforeEach(async () => { srv = await startServer(); });
afterEach(async () => { await srv.close(); });

describe('ana ekran: bir toxunuşluq işlər', () => {
  it('gecikən tapşırıq «Sabaha» keçir, soyuyan təklifdə «Yazdım» sayğacı sıfırlayır, mətn göstərilir', async () => {
    srv.db.prepare("INSERT INTO tasks(title, due_at) VALUES ('Köhnə iş', datetime('now','-3 day'))").run();
    srv.db.prepare("INSERT INTO contacts(name) VALUES ('Rəşid Məmmədov')").run();
    srv.db.prepare("INSERT INTO proposals(title, contact_id, amount_q, sent_at) VALUES ('Sayt', 1, 100000, date('now','-5 day'))").run();
    const { page, errors } = await newPhone(browser);
    await login(page, srv.url);
    await page.waitForSelector('.act');
    // Mətn
    await page.click('[data-hact="proposal:1:draft"]');
    await page.waitForSelector('#sheetwrap .infoline');
    expect(await page.textContent('#sheetwrap .infoline')).toContain('Salam, Rəşid!');
    await page.click('[data-sheet-close]');
    // Yazdım
    await page.click('[data-hact="proposal:1:wrote"]');
    await page.waitForFunction(() => !document.querySelector('[data-hact="proposal:1:wrote"]'));
    // Sabaha
    await page.click('[data-hact="task:1:tomorrow"]');
    await page.waitForFunction(() => !document.querySelector('[data-hact="task:1:tomorrow"]'));
    const due = srv.db.prepare('SELECT due_at FROM tasks WHERE id = 1').get() as { due_at: string };
    expect(Date.parse(due.due_at)).toBeGreaterThan(Date.now());
    expect(errors).toEqual([]);
    await page.close();
  });
});
