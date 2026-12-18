import { describe, it, expect } from 'vitest';
import { loadConfig } from '../src/config.js';
import { buildApp } from '../src/app.js';
import { openDb, migrate } from '../src/db/index.js';
import { hashPassword } from '../src/auth.js';
import { nextDeadline } from '../src/modes/index.js';
import { dueReminders } from '../src/telegram/reminders.js';

const NOW = new Date('2026-12-14T08:00:00Z'); // Bakı 12:00
async function setup() {
  const config = loadConfig({ SESSION_SECRET: 's'.repeat(32), OWNER_PASSWORD_HASH: await hashPassword('test-parol-123') });
  const db = openDb(':memory:'); migrate(db);
  const app = buildApp({ config, db, now: () => NOW });
  const login = await app.inject({ method: 'POST', url: '/api/login', payload: { password: 'test-parol-123' } });
  const cookie = String(login.headers['set-cookie']).split(';')[0];
  const call = (method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string, payload?: unknown) => app.inject({ method, url, payload: payload as never, headers: { cookie } });
  return { db, call };
}

describe('rejimlər', () => {
  it('standart rejim normaldır; dəyişir; yanlış ad qəbul olunmur', async () => {
    const { call } = await setup();
    expect((await call('GET', '/api/mode')).json().mode).toBe('normal');
    expect((await call('PUT', '/api/mode', { mode: 'taxi' })).json().mode).toBe('taxi');
    expect((await call('GET', '/api/mode')).json().mode).toBe('taxi');
    expect((await call('PUT', '/api/mode', { mode: 'pilot' })).statusCode).toBe(400);
  });

  it('rejimə keçib qayıdanda heç bir məlumat silinmir', async () => {
    const { call } = await setup();
    await call('POST', '/api/tasks', { title: 'Adi tapşırıq' });
    await call('PUT', '/api/mode', { mode: 'taxi' });
    await call('POST', '/api/taxi/earnings', { day: '2026-12-14', platform: 'Bolt', amount_q: 8000, trips: 5 });
    await call('PUT', '/api/mode', { mode: 'normal' });
    expect((await call('GET', '/api/tasks')).json()).toHaveLength(1);
    expect((await call('GET', '/api/taxi/earnings')).json()).toHaveLength(1);
    await call('PUT', '/api/mode', { mode: 'taxi' });
    expect((await call('GET', '/api/taxi/earnings')).json()[0].amount_q).toBe(8000);
  });

  it('taksi: bu günün xülasəsi', async () => {
    const { call } = await setup();
    await call('PUT', '/api/mode', { mode: 'taxi' });
    await call('POST', '/api/taxi/earnings', { day: '2026-12-14', amount_q: 12000, trips: 7, km: 90 });
    await call('POST', '/api/taxi/costs', { day: '2026-12-14', kind: 'fuel', amount_q: 3000 });
    await call('POST', '/api/taxi/services', { title: 'Yağ dəyişimi', due_on: '2026-12-18', remind_days: 7 });
    const s = (await call('GET', '/api/mode/summary')).json();
    const t = Object.fromEntries(s.tiles.map((x: { id: string; q?: number; n?: number }) => [x.id, x.q ?? x.n]));
    expect(t).toMatchObject({ income_today: 12000, costs_today: 3000, net_today: 9000, trips_today: 7, net_month: 9000 });
    expect(s.items[0]).toMatchObject({ kind: 'service', title: 'Yağ dəyişimi' });
  });

  it('mühasib: təkrarlanan müddət «bitdi» olanda növbəti aya keçir; haqlar bir dəfə yazılır', async () => {
    expect(nextDeadline('2026-12-31', 'monthly')).toBe('2027-01-31');
    expect(nextDeadline('2027-01-31', 'monthly')).toBe('2027-02-28');
    expect(nextDeadline('2026-12-20', 'quarterly')).toBe('2027-03-20');
    expect(nextDeadline('2026-12-20', 'none')).toBeNull();
    const { call } = await setup();
    await call('PUT', '/api/mode', { mode: 'accountant' });
    const c = (await call('POST', '/api/acc/clients', { name: 'Araz MMC', monthly_fee_q: 15000 })).json();
    await call('POST', '/api/acc/clients', { name: 'Mehdi sahibkar' });
    const d = (await call('POST', '/api/acc/deadlines', { client_id: c.id, title: 'ƏDV bəyannaməsi', due_on: '2026-12-20', repeat: 'monthly' })).json();
    const done = (await call('PATCH', `/api/acc/deadlines/${d.id}`, { status: 'done' })).json();
    expect(done).toMatchObject({ due_on: '2027-01-20', status: 'open', client_name: 'Araz MMC' });
    expect((await call('POST', '/api/acc/fees/generate', { month: '2026-12' })).json().created).toBe(1);
    expect((await call('POST', '/api/acc/fees/generate', { month: '2026-12' })).json().created).toBe(0);
    const fee = (await call('GET', '/api/acc/fees')).json()[0];
    expect((await call('GET', '/api/mode/summary')).json().tiles.find((x: { id: string }) => x.id === 'unpaid_fees').q).toBe(15000);
    await call('POST', `/api/acc/fees/${fee.id}/pay`);
    expect((await call('GET', '/api/mode/summary')).json().tiles.find((x: { id: string }) => x.id === 'unpaid_fees').q).toBe(0);
  });

  it('həkim: bu günkü qəbullar və aylıq gəlir', async () => {
    const { call } = await setup();
    await call('PUT', '/api/mode', { mode: 'doctor' });
    const p = (await call('POST', '/api/doc/patients', { name: 'Leyla H.' })).json();
    await call('POST', '/api/doc/visits', { patient_id: p.id, at: '2026-12-14T09:00:00.000Z', reason: 'Baxış', fee_q: 5000, status: 'done', paid: 1 });
    await call('POST', '/api/doc/visits', { patient_id: p.id, at: '2026-12-14T11:00:00.000Z', reason: 'Nəticə', fee_q: 3000, status: 'scheduled' });
    const s = (await call('GET', '/api/mode/summary')).json();
    const t = Object.fromEntries(s.tiles.map((x: { id: string; q?: number; n?: number }) => [x.id, x.q ?? x.n]));
    expect(t).toMatchObject({ visits_today: 2, income_month: 5000 });
    expect((await call('GET', '/api/doc/patients')).json()[0]).toMatchObject({ visits: 1 });
    expect((await call('GET', '/api/doc/income')).json()[0]).toMatchObject({ month: '2026-12', paid_q: 5000 });
  });

  it('xatırlatmalar yalnız seçilmiş rejimdə gəlir', async () => {
    const { db, call } = await setup();
    await call('POST', '/api/acc/deadlines', { title: 'Vergi', due_on: '2026-12-15' });
    expect(dueReminders(db, NOW).some((r) => r.key.startsWith('accdl:'))).toBe(false);
    await call('PUT', '/api/mode', { mode: 'accountant' });
    const r = dueReminders(db, NOW).filter((x) => x.key.startsWith('accdl:'));
    expect(r).toHaveLength(1);
    expect(r[0].text).toContain('Sabah');
  });

  it('bərbər: xidmətdən qiymət və müddət gəlir, üst-üstə düşən randevu qəbul olunmur', async () => {
    const { call } = await setup();
    await call('PUT', '/api/mode', { mode: 'barber' });
    const sv = (await call('POST', '/api/bar/services', { title: 'Saç', price_q: 2000, duration_min: 45 })).json();
    const c = (await call('POST', '/api/bar/clients', { name: 'Elvin' })).json();
    const a = await call('POST', '/api/bar/appointments', { client_id: c.id, service_id: sv.id, at: '2026-12-14T10:00:00.000Z' });
    expect(a.statusCode).toBe(201);
    expect(a.json()).toMatchObject({ duration_min: 45, price_q: 2000, client_name: 'Elvin', service_title: 'Saç' });
    expect((await call('POST', '/api/bar/appointments', { at: '2026-12-14T10:30:00.000Z' })).json().error).toBe('TIME_TAKEN');
    expect((await call('POST', '/api/bar/appointments', { at: '2026-12-14T10:45:00.000Z' })).statusCode).toBe(201);
    await call('PATCH', `/api/bar/appointments/${a.json().id}`, { status: 'done', paid: 1 });
    const t = Object.fromEntries((await call('GET', '/api/mode/summary')).json().tiles.map((x: { id: string; q?: number; n?: number }) => [x.id, x.q ?? x.n]));
    expect(t).toMatchObject({ appts_today: 2, income_today: 2000 });
  });

  it('SMM: şirkət üzrə kontent planı və gecikmiş işlər', async () => {
    const { db, call } = await setup();
    await call('PUT', '/api/mode', { mode: 'smm' });
    const b1 = (await call('POST', '/api/smm/brands', { name: 'Kafe A', monthly_fee_q: 30000 })).json();
    const b2 = (await call('POST', '/api/smm/brands', { name: 'Salon B' })).json();
    await call('POST', '/api/smm/posts', { brand_id: b1.id, title: 'Yeni menyu', publish_on: '2026-12-15', status: 'approved' });
    await call('POST', '/api/smm/posts', { brand_id: b2.id, title: 'Aksiya', publish_on: '2026-12-10' });
    await call('POST', '/api/smm/tasks', { brand_id: b1.id, title: 'Aylıq hesabat', due_on: '2026-12-12' });
    expect((await call('POST', '/api/smm/posts', { brand_id: 999, title: 'x' })).statusCode).toBe(400);
    const posts = (await call('GET', '/api/smm/posts')).json();
    expect(posts.map((p: { brand_name: string }) => p.brand_name).sort()).toEqual(['Kafe A', 'Salon B']);
    const t = Object.fromEntries((await call('GET', '/api/mode/summary')).json().tiles.map((x: { id: string; n?: number }) => [x.id, x.n]));
    expect(t).toMatchObject({ brands: 2, overdue: 2 });
    expect(dueReminders(db, NOW).filter((r) => r.key.startsWith('smm')).length).toBe(3);
    await call('DELETE', `/api/smm/brands/${b2.id}`);
    expect((await call('GET', '/api/smm/posts')).json()).toHaveLength(1);
  });

  it('foto/video: qalan haqq, montaj və təhvil xatırlatması', async () => {
    const { db, call } = await setup();
    await call('PUT', '/api/mode', { mode: 'photographer' });
    const c = (await call('POST', '/api/ph/clients', { name: 'Aysel' })).json();
    await call('POST', '/api/ph/jobs', { client_id: c.id, title: 'Toy', kind: 'both', shoot_at: '2026-12-15T10:00:00.000Z', price_q: 100000, paid_q: 30000 });
    await call('POST', '/api/ph/jobs', { title: 'Portret', status: 'editing', price_q: 20000, deliver_by: '2026-12-16' });
    expect((await call('GET', '/api/ph/clients')).json()[0]).toMatchObject({ jobs: 1, owed_q: 70000 });
    const t = Object.fromEntries((await call('GET', '/api/mode/summary')).json().tiles.map((x: { id: string; q?: number; n?: number }) => [x.id, x.q ?? x.n]));
    expect(t).toMatchObject({ shoots_week: 1, editing: 1, owed: 90000 });
    const keys = dueReminders(db, NOW).map((r) => r.key).filter((k) => k.startsWith('ph'));
    expect(keys.some((k) => k.startsWith('phshoot'))).toBe(true);
    expect(keys.some((k) => k.startsWith('phdel'))).toBe(true);
    expect((await call('GET', '/api/ph/income')).json()[0]).toMatchObject({ month: '2026-12' });
  });
});
