import { describe, it, expect } from 'vitest';
import { loadConfig } from '../src/config.js';
import { buildApp } from '../src/app.js';
import { openDb, migrate } from '../src/db/index.js';
import { hashPassword } from '../src/auth.js';
import { nextOccurrence, bakuToIso } from '../src/work/recurrence.js';
import { dueReminders } from '../src/telegram/reminders.js';
import { parseOmdb, type OmdbClient } from '../src/media/omdb.js';

const NOW = new Date('2026-12-07T08:00:00Z'); // bazar ertəsi, Bakı 12:00
async function setup(omdb?: OmdbClient) {
  const config = loadConfig({ SESSION_SECRET: 's'.repeat(32), OWNER_PASSWORD_HASH: await hashPassword('test-parol-123') });
  const db = openDb(':memory:'); migrate(db);
  const app = buildApp({ config, db, now: () => NOW, omdb: omdb ? () => omdb : undefined });
  const login = await app.inject({ method: 'POST', url: '/api/login', payload: { password: 'test-parol-123' } });
  const cookie = String(login.headers['set-cookie']).split(';')[0];
  const call = (method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string, payload?: unknown) => app.inject({ method, url, payload: payload as never, headers: { cookie } });
  return { db, call };
}

describe('təkrarlanma', () => {
  it('həftəlik: eyni gün və saat, gələcəkdə; gecikmiş tapşırıq keçmişə düşmür', () => {
    const due = bakuToIso('2026-11-02', '14:00'); // bazar ertəsi, 5 həftə əvvəl
    expect(nextOccurrence(due, 'weekly', NOW)).toBe(bakuToIso('2026-12-07', '14:00')); // bu gün saat 14:00 hələ gəlməyib
    expect(nextOccurrence(bakuToIso('2026-12-07', '10:30'), 'weekly', NOW)).toBe(bakuToIso('2026-12-14', '10:30')); // bu günün 10:30-u keçib
  });
  it('aylıq: ayın 31-i fevralda 28-ə düşür, sonra yenə 31', () => {
    const jan31 = bakuToIso('2027-01-31', '09:00');
    const feb = nextOccurrence(jan31, 'monthly', new Date('2027-01-31T10:00:00Z'));
    expect(feb).toBe(bakuToIso('2027-02-28', '09:00'));
    expect(nextOccurrence(bakuToIso('2027-01-31', '09:00'), 'monthly', new Date('2027-03-01T00:00:00Z'))).toBe(bakuToIso('2027-03-31', '09:00'));
  });
  it('API: «bitib» təkrarlanan tapşırığı növbəti vaxta keçirir; tarixsiz təkrar rədd olunur', async () => {
    const { call } = await setup();
    expect((await call('POST', '/api/tasks', { title: 'X', repeat: 'weekly' })).json().error).toBe('REPEAT_NEEDS_DATE');
    const t = (await call('POST', '/api/tasks', { title: 'Həftəlik hesabat', due_at: bakuToIso('2026-12-07', '14:00'), repeat: 'weekly' })).json();
    const done = (await call('PATCH', `/api/tasks/${t.id}`, { status: 'done' })).json();
    expect(done.status).toBe('planned');
    expect(done.due_at).toBe(bakuToIso('2026-12-14', '14:00'));
    const once = (await call('POST', '/api/tasks', { title: 'Birdəfəlik', due_at: bakuToIso('2026-12-08', '14:00') })).json();
    expect((await call('PATCH', `/api/tasks/${once.id}`, { status: 'done' })).json().status).toBe('done');
  });
});

describe('təqvim və toqquşma', () => {
  it('üst-üstə düşən görüşlər işarələnir, ləğv olunan sayılmır, yeni görüş üçün xəbərdarlıq gəlir', async () => {
    const { call } = await setup();
    const a = (await call('POST', '/api/meetings', { topic: 'A', at: bakuToIso('2026-12-08', '10:00'), duration_min: 60 })).json();
    const b = (await call('POST', '/api/meetings', { topic: 'B', at: bakuToIso('2026-12-08', '10:30'), duration_min: 30 })).json();
    const c = (await call('POST', '/api/meetings', { topic: 'C', at: bakuToIso('2026-12-08', '11:00') })).json();
    const cal = (await call('GET', '/api/calendar?from=2026-12-07&to=2026-12-13')).json();
    expect(cal.conflicts).toEqual([{ a: a.id, b: b.id }]);
    expect(cal.items.find((i: { id: number; kind: string }) => i.id === c.id && i.kind === 'meeting').conflict).toBe(false);
    const warn = (await call('GET', `/api/meetings/conflicts?at=${encodeURIComponent(bakuToIso('2026-12-08', '10:45'))}&duration=10`)).json();
    expect(warn.map((x: { topic: string }) => x.topic).sort()).toEqual(['A', 'B']);
    await call('PATCH', `/api/meetings/${b.id}`, { status: 'cancelled' });
    expect((await call('GET', '/api/calendar?from=2026-12-07&to=2026-12-13')).json().conflicts).toEqual([]);
    expect((await call('GET', '/api/calendar?from=bad&to=x')).statusCode).toBe(400);
  });
});

describe('layihə maliyyəsi', () => {
  it('gəlir, xərc və mənfəət layihəyə görə hesablanır; layihə silinəndə əməliyyat qalır', async () => {
    const { call, db } = await setup();
    db.prepare("INSERT INTO accounts(name) VALUES('Kart')").run();
    const p = (await call('POST', '/api/projects', { name: 'Sayt' })).json();
    await call('POST', '/api/transactions', { account_id: 1, kind: 'income', amount_q: 500000, project_id: p.id });
    await call('POST', '/api/transactions', { account_id: 1, kind: 'expense', amount_q: 120000, project_id: p.id });
    await call('POST', '/api/transactions', { account_id: 1, kind: 'expense', amount_q: 9900 });
    const got = (await call('GET', '/api/projects')).json()[0];
    expect([got.income_q, got.expense_q, got.profit_q]).toEqual([500000, 120000, 380000]);
    expect((await call('GET', `/api/transactions?project=${p.id}`)).json()).toHaveLength(2);
    expect((await call('DELETE', `/api/projects/${p.id}`)).statusCode).toBe(204);
    expect((await call('GET', '/api/transactions')).json()).toHaveLength(3);
  });
});

describe('sağlamlıq', () => {
  it('dərman vaxtları normallaşır, səhv vaxt rədd olunur; vaxtı çatanda xatırladılır', async () => {
    const { call, db } = await setup();
    expect((await call('POST', '/api/medications', { name: 'X', times: '25:00' })).json().error).toBe('BAD_TIMES');
    const m = (await call('POST', '/api/medications', { name: 'Vitamin D', dose: '1 həb', times: '20:00, 8:30' })).json();
    expect(m.times).toBe('08:30, 20:00');
    const early = dueReminders(db, new Date(bakuToIso('2026-12-07', '08:00')));
    expect(early.filter((r) => r.key.startsWith('med:'))).toHaveLength(0);
    const at = dueReminders(db, new Date(bakuToIso('2026-12-07', '08:31'))).filter((r) => r.key.startsWith('med:'));
    expect(at).toHaveLength(1);
    expect(at[0].text).toContain('Vitamin D');
    const late = dueReminders(db, new Date(bakuToIso('2026-12-07', '11:00'))).filter((r) => r.key.startsWith('med:'));
    expect(late).toHaveLength(0);
  });
  it('ölçü diapazonu yoxlanır', async () => {
    const { call } = await setup();
    expect((await call('POST', '/api/health-metrics', { kind: 'weight', value: 5, at: NOW.toISOString() })).json().error).toBe('VALUE_RANGE');
    expect((await call('POST', '/api/health-metrics', { kind: 'pulse', value: 72, at: NOW.toISOString() })).statusCode).toBe(201);
  });
});

describe('film məlumatı (OMDb)', () => {
  const fake: OmdbClient = { async lookup() { return { imdb_id: 'tt0111161', imdb_rating: 9.3, poster_url: 'https://img.example/p.jpg', year: 1994, genre: 'Drama', runtime_min: 142, title: 'X' }; } };
  it('açar yoxdursa 409; varsa reytinq, afişa və boş sahələr dolur', async () => {
    const { call } = await setup(fake);
    const m = (await call('POST', '/api/movies', { title: 'The Shawshank Redemption', genre: 'Cinayət' })).json();
    expect((await call('POST', `/api/movies/${m.id}/lookup`)).statusCode).toBe(409);
    expect((await call('PUT', '/api/settings/omdb', { key: '!' })).statusCode).toBe(400);
    await call('PUT', '/api/settings/omdb', { key: 'abc12345' });
    const r = (await call('POST', `/api/movies/${m.id}/lookup`)).json();
    expect(r).toMatchObject({ imdb_rating: 9.3, poster_url: 'https://img.example/p.jpg', year: 1994, runtime_min: 142, genre: 'Cinayət' });
  });
  it('parseOmdb: N/A və tapılmayan cavabı idarə edir', () => {
    expect(parseOmdb({ Response: 'False', Error: 'Movie not found!' })).toBeNull();
    expect(parseOmdb({ Response: 'True', imdbID: 'tt1', imdbRating: 'N/A', Poster: 'N/A', Runtime: 'N/A', Year: '2020–2022', Genre: 'Drama' }))
      .toMatchObject({ imdb_rating: null, poster_url: null, runtime_min: null, year: 2020 });
  });
});

describe('səhər hesabatı', () => {
  it('bu gün üst-üstə düşən görüşlər xəbərdarlıq kimi yazılır', async () => {
    const { call, db } = await setup();
    await call('POST', '/api/meetings', { topic: 'Müştəri zəngi', at: bakuToIso('2026-12-07', '15:00'), duration_min: 60 });
    await call('POST', '/api/meetings', { topic: 'Komanda toplantısı', at: bakuToIso('2026-12-07', '15:30') });
    const { buildMorningReport } = await import('../src/telegram/report.js');
    const text = buildMorningReport(db, NOW);
    expect(text).toContain('üst-üstə düşür');
    expect(text).toContain('Müştəri zəngi və Komanda toplantısı');
  });
});
