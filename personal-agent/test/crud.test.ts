import { describe, it, expect } from 'vitest';
import { makeApp } from './helpers.js';

describe('tasks CRUD', () => {
  it('creates, lists, patches and deletes', async () => {
    const { call } = await makeApp();
    const created = await call('POST', '/api/tasks', { title: 'Hesabat', due_at: '2026-12-02T13:00:00Z', assignee: 'mən', form: 'sənəd' });
    expect(created.statusCode).toBe(201);
    const id = created.json().id as number;
    expect(typeof id).toBe('number');

    const patched = await call('PATCH', `/api/tasks/${id}`, { status: 'done' });
    expect(patched.statusCode).toBe(200);
    expect(patched.json().status).toBe('done');

    expect((await call('GET', '/api/tasks')).json()).toHaveLength(1);
    expect((await call('DELETE', `/api/tasks/${id}`)).statusCode).toBe(204);
    expect((await call('GET', '/api/tasks')).json()).toHaveLength(0);
  });
  it('filters by status', async () => {
    const { call } = await makeApp();
    await call('POST', '/api/tasks', { title: 'a', status: 'late' });
    await call('POST', '/api/tasks', { title: 'b', status: 'planned' });
    const r = (await call('GET', '/api/tasks?status=late')).json() as { title: string }[];
    expect(r.map((x) => x.title)).toEqual(['a']);
  });
  it('rejects an empty title and an unknown status with 400', async () => {
    const { call } = await makeApp();
    expect((await call('POST', '/api/tasks', { title: '   ' })).statusCode).toBe(400);
    expect((await call('POST', '/api/tasks', { title: 'x', status: 'nope' })).statusCode).toBe(400);
  });
  it('returns 404 for a missing id', async () => {
    const { call } = await makeApp();
    expect((await call('PATCH', '/api/tasks/999', { status: 'done' })).statusCode).toBe(404);
    expect((await call('DELETE', '/api/tasks/999')).statusCode).toBe(404);
  });
  it('requires login', async () => {
    const { app } = await makeApp();
    expect((await app.inject({ method: 'GET', url: '/api/tasks' })).statusCode).toBe(401);
  });
  it('searches with Azerbaijani case rules (İ/ı)', async () => {
    const { call } = await makeApp();
    await call('POST', '/api/tasks', { title: 'iş planı hazırla' });
    await call('POST', '/api/tasks', { title: 'Başqa' });
    expect(((await call('GET', '/api/tasks?q=İŞ')).json() as unknown[]).length).toBe(1);
    expect(((await call('GET', '/api/tasks?q=HAZIRLA')).json() as unknown[]).length).toBe(1);
  });
});

describe('other resources', () => {
  it.each([
    ['meetings', { topic: 'Görüş' }],
    ['projects', { name: 'Layihə', kind: 'veb', progress: 40 }],
    ['health-entries', { title: 'D vitamini', kind: 'dərman' }],
    ['movies', { title: 'Interstellar', year: 2014 }],
    ['home-ideas', { title: 'Davlumbaz', est_price_q: 32000 }],
    ['trips', { place: 'Tbilisi', budget_q: 150000 }],
  ])('%s: create then list', async (path, body) => {
    const { call } = await makeApp();
    expect((await call('POST', `/api/${path}`, body)).statusCode).toBe(201);
    expect((await call('GET', `/api/${path}`)).json()).toHaveLength(1);
  });
  it('rejects a bad money amount and out-of-range progress', async () => {
    const { call } = await makeApp();
    expect((await call('POST', '/api/home-ideas', { title: 'x', est_price_q: -5 })).statusCode).toBe(400);
    expect((await call('POST', '/api/home-ideas', { title: 'x', est_price_q: 1.5 })).statusCode).toBe(400);
    expect((await call('POST', '/api/projects', { name: 'x', progress: 150 })).statusCode).toBe(400);
  });
});
