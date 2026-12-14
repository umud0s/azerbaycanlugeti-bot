import { describe, it, expect } from 'vitest';
import { loadConfig } from '../src/config.js';
import { buildApp } from '../src/app.js';
import { openDb, migrate } from '../src/db/index.js';
import { hashPassword } from '../src/auth.js';
import { nextAnnual, occasionView, docView, streak } from '../src/work/life.js';
import { dueReminders } from '../src/telegram/reminders.js';
import { safeToday } from '../src/routes/today.js';

const NOW = new Date('2026-12-14T08:00:00Z'); // Bakı 12:00
async function setup(now = NOW) {
  const config = loadConfig({ SESSION_SECRET: 's'.repeat(32), OWNER_PASSWORD_HASH: await hashPassword('test-parol-123') });
  const db = openDb(':memory:'); migrate(db);
  const app = buildApp({ config, db, now: () => now });
  const login = await app.inject({ method: 'POST', url: '/api/login', payload: { password: 'test-parol-123' } });
  const cookie = String(login.headers['set-cookie']).split(';')[0];
  const call = (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload?: unknown) => app.inject({ method, url, payload: payload as never, headers: { cookie } });
  return { db, call };
}

describe('tarix hesabları', () => {
  it('hər il təkrarlanan gün: bu il keçibsə gələn il; 29 fevral', () => {
    expect(nextAnnual('1990-12-20', '2026-12-14')).toBe('2026-12-20');
    expect(nextAnnual('1990-12-14', '2026-12-14')).toBe('2026-12-14');
    expect(nextAnnual('1990-03-02', '2026-12-14')).toBe('2027-03-02');
    expect(nextAnnual('2000-02-29', '2026-12-14')).toBe('2027-02-28');
    expect(nextAnnual('2000-02-29', '2027-12-14')).toBe('2028-02-29');
    expect(occasionView('1990-12-20', '2026-12-14')).toEqual({ next: '2026-12-20', days_left: 6, turns: 36 });
  });
  it('sənəd vəziyyəti', () => {
    expect(docView('2026-12-10', 30, '2026-12-14').state).toBe('expired');
    expect(docView('2027-01-05', 30, '2026-12-14').state).toBe('soon');
    expect(docView('2027-06-05', 30, '2026-12-14').state).toBe('ok');
  });
  it('seriya: bu gün hələ yoxlanmayıbsa dünəndən sayılır, boşluq seriyanı qırır', () => {
    expect(streak(new Set(['2026-12-13', '2026-12-12']), '2026-12-14')).toBe(2);
    expect(streak(new Set(['2026-12-14', '2026-12-13']), '2026-12-14')).toBe(2);
    expect(streak(new Set(['2026-12-12']), '2026-12-14')).toBe(0);
  });
});

describe('yeni resurslar', () => {
  it('əhəmiyyətli gün, sənəd və alış siyahısı yaradılır, hesablanmış sahələrlə qayıdır, ən yeni birinci', async () => {
    const { call } = await setup();
    await call('POST', '/api/occasions', { title: 'Anam', kind: 'birthday', date: '1965-12-20', note: 'Şərf' });
    await call('POST', '/api/occasions', { title: 'Dostum', date: '1990-12-15' });
    const occ = (await call('GET', '/api/occasions')).json();
    expect(occ.map((o: { title: string }) => o.title)).toEqual(['Dostum', 'Anam']);
    expect(occ[1]).toMatchObject({ days_left: 6, turns: 61 });
    await call('POST', '/api/documents', { title: 'Pasport', expires_on: '2026-12-30', remind_days: 30 });
    expect((await call('GET', '/api/documents')).json()[0]).toMatchObject({ days_left: 16, state: 'soon' });
    await call('POST', '/api/shopping', { title: 'Süd', qty: '2 l' });
    await call('POST', '/api/shopping', { title: 'Çörək' });
    await call('PATCH', '/api/shopping/1', { done: 1 });
    expect((await call('POST', '/api/shopping/clear-done')).json()).toEqual({ removed: 1 });
    expect((await call('GET', '/api/shopping')).json()).toHaveLength(1);
  });
  it('vərdiş: işarələmə, geri qaytarma, seriya, yalnız bu gün və dünən', async () => {
    const { call } = await setup();
    await call('POST', '/api/habits', { title: 'Su içmək' });
    expect((await call('POST', '/api/habits/1/check', { day: '2026-12-13' })).json()).toMatchObject({ streak: 1, done_today: false });
    const r = (await call('POST', '/api/habits/1/check', {})).json();
    expect(r).toMatchObject({ done_today: true, streak: 2, week_n: 2 });
    expect((await call('POST', '/api/habits/1/check', { done: false })).json().done_today).toBe(false);
    expect((await call('POST', '/api/habits/1/check', { day: '2026-12-10' })).statusCode).toBe(400);
    expect((await call('POST', '/api/habits/99/check', {})).statusCode).toBe(404);
    expect((await call('GET', '/api/habits')).json()[0]).toHaveProperty('streak');
    expect((await call('DELETE', '/api/habits/1')).statusCode).toBeLessThan(300);
  });
});

describe('yeni xatırlatmalar və ana ekran', () => {
  it('ad günü: 3 gün əvvəl və günündə, sənəd müddəti, vərdiş seriyası (axşam)', async () => {
    const { db, call } = await setup();
    await call('POST', '/api/occasions', { title: 'Anam', kind: 'birthday', date: '1965-12-17', remind_days: 3, note: 'Şərf' });
    await call('POST', '/api/documents', { title: 'Pasport', expires_on: '2026-12-15', remind_days: 30 });
    const noon = dueReminders(db, NOW);
    expect(noon.find((r) => r.key.startsWith('occ:'))!.text).toContain('3 gün sonra Anam ad günü (61 yaş)');
    expect(noon.find((r) => r.key.startsWith('occ:'))!.text).toContain('Şərf');
    expect(noon.find((r) => r.key.startsWith('doc:'))!.text).toContain('1 gün qalıb');
    const day = dueReminders(db, new Date('2026-12-17T07:00:00Z')).find((r) => r.key.startsWith('occ:'))!;
    expect(day.text).toContain('Bu gün Anam ad günü');
    await call('POST', '/api/habits', { title: 'Gəzinti' });
    await call('POST', '/api/habits/1/check', { day: '2026-12-13' });
    expect(dueReminders(db, NOW).some((r) => r.key.startsWith('habit:'))).toBe(false); // gündüz susur
    // axşam 21:00 Bakı
    expect(dueReminders(db, new Date('2026-12-14T17:00:00Z')).some((r) => r.key.startsWith('habit:'))).toBe(false); // seriya 1: hələ xatırlatma yoxdur
    db.prepare("INSERT INTO habit_logs(habit_id, day) VALUES (1, '2026-12-12')").run();
    expect(dueReminders(db, new Date('2026-12-14T17:00:00Z')).find((r) => r.key.startsWith('habit:'))!.text).toContain('2 gündür');
  });
  it('bu günün siyahısında: yaxın ad günü, bitən sənəd, vərdişlər; qalıqda təhlükəsiz xərc', async () => {
    const { db, call } = await setup();
    await call('POST', '/api/occasions', { title: 'Anam', date: '1965-12-15' });
    await call('POST', '/api/documents', { title: 'Pasport', expires_on: '2026-12-10' });
    await call('POST', '/api/habits', { title: 'Su içmək' });
    db.prepare("INSERT INTO accounts (name, opening_balance_q) VALUES ('Nağd', 180000)").run();
    const t = (await call('GET', '/api/today')).json();
    const kinds = t.items.map((i: { kind: string }) => i.kind);
    expect(kinds).toEqual(expect.arrayContaining(['occasion', 'document', 'habit']));
    expect(t.items.find((i: { kind: string }) => i.kind === 'document').flag).toBe('late');
    // 1800 ₼, ayın qalan günü: 14..31 dekabr = 18 gün → 100 ₼ (10000 qəpik)
    expect(t.money.safe_q).toBe(10000);
    expect(safeToday(db, NOW)).toBe(10000);
  });
});
