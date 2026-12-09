import { describe, it, expect } from 'vitest';
import { loadConfig } from '../src/config.js';
import { buildApp } from '../src/app.js';
import { openDb, migrate } from '../src/db/index.js';
import { hashPassword } from '../src/auth.js';

async function setup() {
  const config = loadConfig({ SESSION_SECRET: 's'.repeat(32), OWNER_PASSWORD_HASH: await hashPassword('test-parol-123') });
  const db = openDb(':memory:'); migrate(db);
  const app = buildApp({ config, db, now: () => new Date('2026-12-08T08:00:00Z') });
  const login = await app.inject({ method: 'POST', url: '/api/login', payload: { password: 'test-parol-123' } });
  const cookie = String(login.headers['set-cookie']).split(';')[0];
  const call = (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload?: unknown) => app.inject({ method, url, payload: payload as never, headers: { cookie } });
  return { db, call };
}

describe('səyahət planı', () => {
  it('tarixləri yoxlayır və sayğacı hesablayır', async () => {
    const { call } = await setup();
    expect((await call('POST', '/api/trips', { place: 'Tbilisi', end_date: '2026-12-20' })).statusCode).toBe(400);
    expect((await call('POST', '/api/trips', { place: 'Tbilisi', start_date: '2026-12-20', end_date: '2026-12-18' })).statusCode).toBe(400);
    const t = (await call('POST', '/api/trips', { place: 'Tbilisi', start_date: '2026-12-12', end_date: '2026-12-15', budget_q: 100000 })).json();
    const list = (await call('GET', '/api/trips')).json();
    expect(list[0].days_to_start).toBe(4);
    expect(list[0].duration_days).toBe(4);
    expect(list[0].phase).toBe('upcoming');
    expect(t.id).toBeTruthy();
  });
  it('əşya, plan və xərc əlavə olunur; hazır siyahı təkrarlanmır', async () => {
    const { call } = await setup();
    const id = (await call('POST', '/api/trips', { place: 'Qəbələ', start_date: '2026-12-10', budget_q: 50000 })).json().id;
    expect((await call('POST', `/api/trips/${id}/items`, { kind: 'expense', title: 'Otel' })).statusCode).toBe(400);
    const e = (await call('POST', `/api/trips/${id}/items`, { kind: 'expense', title: 'Otel', amount_q: 30000, category: 'Yaşayış' })).json();
    await call('POST', `/api/trips/${id}/items`, { kind: 'plan', title: 'Teleferik', day: '2026-12-10', time: '14:30' });
    const a = (await call('POST', `/api/trips/${id}/pack-defaults`)).json().added;
    expect(a).toBeGreaterThan(0);
    expect((await call('POST', `/api/trips/${id}/pack-defaults`)).json().added).toBe(0);
    const first = (await call('GET', `/api/trips/${id}/detail`)).json().items.find((i: any) => i.kind === 'pack');
    await call('PATCH', `/api/trip-items/${first.id}`, { done: true });
    await call('PATCH', `/api/trip-items/${e.id}`, { done: true });
    const d = (await call('GET', `/api/trips/${id}/detail`)).json();
    expect(d.trip.pack_done).toBe(1);
    expect(d.trip.pack_total).toBe(a);
    expect(d.trip.planned_q).toBe(30000);
    expect(d.trip.spent_q).toBe(30000);
    expect((await call('DELETE', `/api/trip-items/${e.id}`)).statusCode).toBe(204);
  });
  it('yığım hədəfi yaradır, təkrar 409; Bu gün siyahısında görünür', async () => {
    const { call } = await setup();
    const id = (await call('POST', '/api/trips', { place: 'İstanbul', start_date: '2026-12-11', budget_q: 120000 })).json().id;
    const g = await call('POST', `/api/trips/${id}/savings-goal`);
    expect(g.statusCode).toBe(201);
    expect((await call('POST', `/api/trips/${id}/savings-goal`)).statusCode).toBe(409);
    const today = (await call('GET', '/api/today')).json();
    const it = JSON.stringify(today);
    expect(it).toContain('seyahet/' + id);
  });
});
