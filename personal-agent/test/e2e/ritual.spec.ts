import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execSync } from 'node:child_process';
import type { Browser } from 'playwright';
import { launch, newPhone, login, PASSWORD } from './harness.js';
import { loadConfig } from '../../src/config.js';
import { buildApp } from '../../src/app.js';
import { openDb, migrate } from '../../src/db/index.js';
import { hashPassword } from '../../src/auth.js';

let browser: Browser;
const servers: (() => Promise<void>)[] = [];
async function server(nowIso: string) {
  execSync('node scripts/build-web.mjs', { stdio: 'ignore' });
  const config = loadConfig({ SESSION_SECRET: 's'.repeat(32), OWNER_PASSWORD_HASH: await hashPassword(PASSWORD) });
  const db = openDb(':memory:'); migrate(db);
  const app = buildApp({ config, db, now: () => new Date(nowIso) });
  const url = await app.listen({ port: 0, host: '127.0.0.1' });
  servers.push(async () => { (app.server as unknown as { closeAllConnections?: () => void }).closeAllConnections?.(); await app.close(); });
  return { url, db };
}
beforeAll(async () => { browser = await launch(); });
afterAll(async () => { await browser.close(); for (const c of servers) await c(); });

describe('gündəlik plan', () => {
  it('səhər üç sual göstərilir; ən vacib iş yazılır, tamamlanır, əhval seçilir', async () => {
    const { url } = await server('2026-12-08T05:00:00Z'); // 09:00 Bakı
    const { page, errors } = await newPhone(browser);
    await login(page, url);
    await page.waitForSelector('.ritual');
    expect(await page.$$eval('.rq b', (e) => e.map((x) => x.textContent))).toEqual(['Bu gün ən vacib iş?', 'Büdcə?', 'Sağlamlıq?']);
    await page.fill('#rt-focus', 'Təklifi göndərmək');
    await page.click('[data-rt="focus-save"]');
    await page.waitForSelector('.rfocus');
    await page.click('[data-rt="focus-toggle"]');
    await page.waitForSelector('.rfocus.done');
    await page.click('[data-rt="mood:good"]');
    await page.waitForSelector('.mood.on');
    await page.reload();
    await page.waitForSelector('.rfocus.done');
    expect(await page.textContent('.mood.on')).toBe('Yaxşı');
    expect(errors).toEqual([]);
    await page.close();
  });
  it('axşam «Nə alındı» və «Sabaha nə qalır» bölmələri çıxır', async () => {
    const { url, db } = await server('2026-12-08T17:00:00Z'); // 21:00 Bakı
    db.prepare("INSERT INTO tasks (title, due_at) VALUES ('Sabahkı iş','2026-12-09T06:00:00Z')").run();
    const { page } = await newPhone(browser);
    await login(page, url);
    await page.waitForFunction(() => [...document.querySelectorAll('.lh')].some((e) => e.textContent === 'Sabaha nə qalır'));
    expect(await page.evaluate(() => document.querySelectorAll('.did')[1]?.textContent)).toContain('Sabahkı iş');
    expect(await page.$('.ritual')).toBeNull();
    await page.close();
  });
});

describe('əlaqələr', () => {
  it('əlaqə yaradılır, tapşırıq ona bağlanır, tarixçədə görünür, «Əlaqə saxladım» tarixi yeniləyir', async () => {
    const { url } = await server(new Date().toISOString());
    const { page, errors } = await newPhone(browser);
    await login(page, url);
    await page.click('.tab[data-go="is"]');
    await page.click('[data-go="elaqeler"]');
    await page.click('[data-add]');
    await page.fill('#f_0', 'Ələsgər Quliyev');
    await page.fill('#f_1', '+994501112233');
    await page.click('[data-sheet-save]');
    await page.waitForSelector('.item');
    expect(await page.textContent('.item .m')).toContain('Əlaqə qeyd olunmayıb');

    // tapşırıq bu müştəriyə bağlanır
    await page.click('.back'); await page.waitForSelector('.card2');
    await page.click('[data-go="tapshiriqlar"]');
    await page.click('[data-add]');
    await page.fill('#f_0', 'Qiymət təklifi');
    await page.selectOption('select[data-key="contact_id"]', { label: 'Ələsgər Quliyev' });
    await page.click('[data-sheet-save]');
    await page.waitForSelector('.item');
    expect(await page.textContent('.item .m')).toContain('Müştəri: Ələsgər Quliyev');

    // müştərinin tarixçəsi
    await page.click('.back'); await page.waitForSelector('.card2');
    await page.click('[data-go="elaqeler"]');
    await page.click('.item');
    await page.click('[data-sheet-extra="0"]');
    await page.waitForSelector('.infosec');
    expect(await page.textContent('.sheet')).toContain('Qiymət təklifi');
    await page.click('[data-sheet-close]');

    await page.click('.item');
    await page.click('[data-sheet-extra="1"]');
    await page.click('[data-sheet-save]');
    await page.waitForFunction(() => document.querySelector('.item .m')?.textContent?.includes('bu gün'));
    expect(errors).toEqual([]);
    await page.close();
  });
});

describe('açılış sözü', () => {
  it('açılış ekranında gündəlik söz var', async () => {
    const { url } = await server('2026-12-08T08:00:00Z');
    const { page } = await newPhone(browser);
    await page.goto(url);
    const q = await page.textContent('#splash-quote');
    expect((q ?? '').length).toBeGreaterThan(20);
    await page.fill('#pw', PASSWORD);
    await page.click('#login-go');
    await page.waitForSelector('.anote');
    await page.close();
  });
});

describe('müştəri qazancı və məqsədli yığım', () => {
  it('müştəri hesabatı gətirilən məbləği və sakit müştəriləri göstərir', async () => {
    const { url, db } = await server('2026-12-08T08:00:00Z');
    db.prepare("INSERT INTO accounts (name, kind, opening_balance_q) VALUES ('Nağd','cash',0)").run();
    db.prepare("INSERT INTO contacts (name, company) VALUES ('Aygün','Mavi MMC'),('Rəşad',NULL)").run();
    db.prepare("UPDATE contacts SET created_at='2026-06-01T00:00:00Z' WHERE name='Rəşad'").run();
    db.prepare("INSERT INTO transactions (account_id, kind, amount_q, at, contact_id) VALUES (1,'income',250000,'2026-12-01T10:00:00Z',1)").run();
    const { page, errors } = await newPhone(browser);
    await login(page, url);
    await page.goto(`${url}/#musteriqazanc`);
    await page.waitForSelector('.item');
    const titles = await page.$$eval('.item .t', (e) => e.map((x) => x.textContent));
    expect(titles).toEqual(['Aygün', 'Rəşad']);
    expect(await page.textContent('.pill')).toContain('Sakit');
    await page.click('[data-chip="quiet"]');
    await page.waitForFunction(() => document.querySelectorAll('.item').length === 1);
    expect(await page.textContent('.item .t')).toBe('Rəşad');
    expect(errors).toEqual([]);
    await page.close();
  });

  it('«Tez yaz» hədəfi cümlədən yaradır, «Pul əlavə et» yığılanı artırır', async () => {
    const { url } = await server('2026-12-08T08:00:00Z');
    const { page, errors } = await newPhone(browser);
    await login(page, url);
    await page.goto(`${url}/#yigim`);
    await page.waitForSelector('[data-top]');
    await page.click('[data-top]');
    await page.fill('#f_0', 'Noutbuk üçün 1500 ₼, avqusta qədər');
    await page.click('[data-sheet-save]');
    await page.waitForSelector('.item');
    expect(await page.textContent('.item .t')).toBe('Noutbuk');
    expect(await page.textContent('.item .m')).toContain('Ayda');
    expect(await page.$('.bar > i')).not.toBeNull();
    await page.click('.item');
    await page.click('[data-sheet-extra="0"]');
    await page.fill('#f_0', '300');
    await page.click('[data-sheet-save]');
    await page.waitForFunction(() => document.querySelector('.item .r')?.textContent?.includes('300'));
    expect(errors).toEqual([]);
    await page.close();
  });
});

describe('təkliflər', () => {
  it('təklif yaradılır, əvvəlki qiymət görünür, itirmə səbəbi yazılır, qazanılan ayrı süzgəcdə olur', async () => {
    const { url, db } = await server('2026-12-08T08:00:00Z');
    db.prepare("INSERT INTO accounts (name) VALUES ('Nağd')").run();
    db.prepare("INSERT INTO contacts (name) VALUES ('Aygün')").run();
    db.prepare("INSERT INTO transactions (account_id, kind, amount_q, at, contact_id) VALUES (1,'income',90000,'2026-11-01T10:00:00Z',1)").run();
    const { page, errors } = await newPhone(browser);
    await login(page, url);
    await page.goto(`${url}#teklifler`);
    await page.waitForSelector('[data-add]');
    await page.click('[data-add]');
    await page.fill('#f_0', 'Sayt hazırlanması');
    await page.fill('#f_1', '1500');
    await page.selectOption('#f_2', { label: 'Aygün' });
    await page.click('[data-sheet-save]');
    await page.waitForSelector('.item');
    expect(await page.textContent('.item .m')).toContain('Bu müştəriyə əvvəl: 900');
    await page.click('.item');
    await page.click('[data-sheet-extra="2"]');
    await page.selectOption('#f_0', 'budget');
    await page.click('[data-sheet-save]');
    await page.waitForFunction(() => !document.querySelector('.item'));
    await page.click('[data-chip="lost"]');
    await page.waitForSelector('.item');
    expect(await page.textContent('.item .m')).toContain('Səbəb: Büdcə çatmadı');
    expect(errors).toEqual([]);
    await page.close();
  });
});

describe('aylıq öhdəlik', () => {
  it('«Bu ay ödənildi» bir toxunuşla işarələyir: növbəti tarix irəli keçir, siyahıda «Bu ay ödənilib» görünür', async () => {
    const nowIso = new Date().toISOString();
    const { url, db } = await server(nowIso);
    const today = new Date(Date.parse(nowIso) + 4 * 3_600_000).toISOString().slice(0, 10);
    db.prepare("INSERT INTO debts (person, direction, principal_q, pay_type, installment_q, due_date, due_day, category) VALUES ('Kirayə mənzil','i_owe',NULL,'monthly',65000,?,?, 'home')").run(today, Number(today.slice(8, 10)));
    const { page, errors } = await newPhone(browser);
    await login(page, url);
    await page.goto(`${url}#borclar`);
    await page.waitForSelector('.item');
    await page.click('.item');
    expect(await page.textContent('[data-sheet-extra="0"]')).toContain('Bu ay ödənildi');
    await page.click('[data-sheet-extra="0"]');
    await page.click('[data-sheet-save]');
    await page.waitForFunction(() => document.querySelector('.item .pill')?.textContent?.includes('Bu ay ödənilib'));
    expect(await page.textContent('.item .m')).toContain('Ödənilib:');
    expect(errors).toEqual([]);
    await page.close();
  });
});
