import { describe, it, expect } from 'vitest';
import { loadConfig } from '../src/config.js';
import { buildApp } from '../src/app.js';
import { openDb, migrate } from '../src/db/index.js';
import { hashPassword } from '../src/auth.js';
import { Proposal, keepSeenLinks, makeTravelAgent, type TravelFactory } from '../src/ai/travel.js';

const proposal = {
  title: 'İstanbul, 5 dekabr – 5 fevral', place: 'İstanbul', start_date: '2027-12-05', end_date: '2028-02-05',
  summary: 'Aktarmasız uçuşla ən ucuz variant.', assumptions: ['1 € ≈ 2 ₼ götürüldü.'],
  options: [
    { label: 'Ən ucuz', summary: 'Səhər reysi, mərkəzdən kənar mənzil.', total_azn: 2400, flights: [{ leg: 'Bakı → İstanbul', date: '2027-12-05', airline: 'AZAL', stops: 0, duration: '3s 10d', price_azn: 400, link: null }], stay: { name: 'Mənzil, Kadıköy', nights: 62, price_azn: 1800, link: null }, pros: ['Ucuz'], cons: [], sources: [] },
    { label: 'Rahat', summary: 'Mərkəzdə otel.', total_azn: 4100, flights: [], stay: null, pros: [], cons: [], sources: [] },
  ],
  recommended: 0,
  plan: [{ day: '2027-12-05', time: '09:30', title: 'Təyyarəyə minmə' }],
  expenses: [{ title: 'Metro kartı', category: 'Nəqliyyat', amount_azn: 60 }, { title: 'Dublikat bilet', category: 'Bilet', amount_azn: 999 }],
  pack: ['Pasport', 'Adapter'], warnings: ['Qiymətlər dəyişə bilər.'],
};

async function setup(travel: TravelFactory) {
  const config = loadConfig({ SESSION_SECRET: 's'.repeat(32), OWNER_PASSWORD_HASH: await hashPassword('test-parol-123') });
  const db = openDb(':memory:'); migrate(db);
  const app = buildApp({ config, db, now: () => new Date('2026-12-08T08:00:00Z'), travel });
  const login = await app.inject({ method: 'POST', url: '/api/login', payload: { password: 'test-parol-123' } });
  const cookie = String(login.headers['set-cookie']).split(';')[0];
  const call = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: unknown) => app.inject({ method, url, payload: payload as never, headers: { cookie } });
  return { db, call };
}
const wait = async (call: (m: 'GET', u: string) => Promise<{ json(): any }>, id: number) => {
  for (let i = 0; i < 50; i++) { const r = (await call('GET', `/api/trip-requests/${id}`)).json(); if (r.status !== 'pending') return r; await new Promise((s) => setTimeout(s, 10)); }
  throw new Error('timeout');
};

describe('səyahət köməkçisi', () => {
  it('açar yoxdursa 409; qısa tapşırıq 400', async () => {
    const { call } = await setup(() => ({ plan: async () => Proposal.parse(proposal) }));
    expect((await call('POST', '/api/trip-requests', { prompt: 'İstanbul gedək' })).statusCode).toBe(409);
    await call('PUT', '/api/settings/ai', { key: 'sk-ant-' + 'a'.repeat(30) });
    expect((await call('POST', '/api/trip-requests', { prompt: 'qısa' })).statusCode).toBe(400);
  });
  it('tapşırıq araşdırılır, təklif gəlir, qəbul edəndə səyahət yaranır', async () => {
    let got = '';
    const { call, db } = await setup(() => ({ plan: async (p, today) => { got = `${p}|${today}`; return Proposal.parse(proposal); } }));
    await call('PUT', '/api/settings/ai', { key: 'sk-ant-' + 'a'.repeat(30) });
    const id = (await call('POST', '/api/trip-requests', { prompt: '5 dekabr - 5 fevral ən ucuz, aktarmasız' })).json().id;
    const r = await wait(call as never, id);
    expect(got).toContain('2026-12-08');
    expect(r.status).toBe('done');
    expect(r.proposal.options).toHaveLength(2);
    expect((await call('POST', `/api/trip-requests/${id}/accept`, { option: 5 })).statusCode).toBe(400);
    const a = await call('POST', `/api/trip-requests/${id}/accept`, { option: 0 });
    expect(a.statusCode).toBe(201);
    const t = (await call('GET', `/api/trips/${a.json().trip_id}/detail`)).json();
    expect(t.trip.place).toBe('İstanbul');
    expect(t.trip.budget_q).toBe(240000);
    expect(t.trip.start_date).toBe('2027-12-05');
    expect(t.trip.pack_total).toBe(2);
    expect(t.trip.plan_n).toBe(1);
    // uçuş + yaşayış + metro; «Bilet» kateqoriyalı dublikat düşür
    expect(t.items.filter((i: any) => i.kind === 'expense').map((i: any) => i.amount_q).sort((x: number, y: number) => x - y)).toEqual([6000, 40000, 180000]);
    expect((await call('POST', `/api/trip-requests/${id}/accept`, { option: 0 })).statusCode).toBe(409);
    expect(db.prepare('SELECT COUNT(*) AS n FROM trips').get()).toEqual({ n: 1 });
  });
  it('xəta olanda səbəbi Azərbaycan dilində göstərir', async () => {
    const { call } = await setup(() => ({ plan: async () => { throw new Error('SEARCH_UNAVAILABLE'); } }));
    await call('PUT', '/api/settings/ai', { key: 'sk-ant-' + 'a'.repeat(30) });
    const id = (await call('POST', '/api/trip-requests', { prompt: 'Tbilisi üçün plan hazırla' })).json().id;
    const r = await wait(call as never, id);
    expect(r.status).toBe('failed');
    expect(r.error).toContain('Web search');
  });
  it('uydurma keçidləri atır, axtarışda görünənləri saxlayır', () => {
    const p = Proposal.parse({ ...proposal, options: [{ ...proposal.options[0], flights: [{ ...proposal.options[0].flights[0], link: 'https://x.com/a/' }, { ...proposal.options[0].flights[0], link: 'https://fake.com/b' }], sources: [{ title: 'A', url: 'https://x.com/a' }, { title: 'B', url: 'https://fake.com/b' }] }] });
    const k = keepSeenLinks(p, new Set(['https://x.com/a']));
    expect(k.options[0].flights.map((f) => f.link)).toEqual(['https://x.com/a/', null]);
    expect(k.options[0].sources).toHaveLength(1);
  });
  it('Anthropic çağırışı: pause_turn davam etdirilir, axtarış nəticəsindəki keçid saxlanır', async () => {
    const calls: any[] = [];
    const fetchFn = (async (_u: string, init: any) => {
      const body = JSON.parse(init.body); calls.push(body);
      const first = calls.length === 1;
      return new Response(JSON.stringify(first
        ? { stop_reason: 'pause_turn', content: [{ type: 'web_search_tool_result', content: [{ url: 'https://x.com/a' }] }] }
        : { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Budur: ' + JSON.stringify({ ...proposal, options: [{ ...proposal.options[0], sources: [{ title: 'A', url: 'https://x.com/a' }, { title: 'B', url: 'https://fake.com' }] }] }) }] }), { status: 200 });
    }) as unknown as typeof fetch;
    const p = await makeTravelAgent('k', fetchFn).plan('test', '2026-12-08');
    expect(calls).toHaveLength(2);
    expect(calls[0].tools[0].type).toBe('web_search_20250305');
    expect(p.options[0].sources.map((s) => s.url)).toEqual(['https://x.com/a']);
  });
});

describe('pulsuz Gemini ilə köməkçi', () => {
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  const gem = (obj: unknown, sources: { uri: string; title: string }[] = []) => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] }, groundingMetadata: { groundingChunks: sources.map((s) => ({ web: s })) } }] });
  it('google_search ilə sorğu göndərir, mənbələri axtarışdan götürür, modelin keçidlərini atır', async () => {
    const { makeGeminiAgent } = await import('../src/ai/travel.js');
    const seen: any[] = [];
    const f = (async (u: string, init: any) => { seen.push({ u, h: init.headers, b: JSON.parse(init.body) }); return reply(gem({ ...proposal, options: [{ ...proposal.options[0], flights: [{ ...proposal.options[0].flights[0], link: 'https://fake.com' }] }] }, [{ uri: 'https://g/r1', title: 'kayak.com' }])); }) as unknown as typeof fetch;
    const p = await makeGeminiAgent('AIza' + 'x'.repeat(35), f).plan('test', '2026-12-08');
    expect(seen[0].u).toContain('generativelanguage.googleapis.com');
    expect(seen[0].h['x-goog-api-key']).toMatch(/^AIza/);
    expect(seen[0].b.tools[0]).toEqual({ google_search: {} });
    expect(p.options[0].flights[0].link).toBeNull();
    expect(p.options[0].sources).toEqual([{ title: 'kayak.com', url: 'https://g/r1' }]);
    expect(p.options[0].total_azn).toBe(2400);
  });
  it('limit bitəndə axtarışsız plan qaytarır, qiymətləri silir və xəbərdarlıq yazır', async () => {
    const { makeGeminiAgent } = await import('../src/ai/travel.js');
    let n = 0;
    const f = (async (_u: string, init: any) => { n++; return JSON.parse(init.body).tools ? reply({ error: { message: 'quota' } }, 429) : reply(gem(proposal)); }) as unknown as typeof fetch;
    const p = await makeGeminiAgent('k', f).plan('test', '2026-12-08');
    expect(n).toBe(2);
    expect(p.options.every((o) => o.total_azn === null)).toBe(true);
    expect(p.expenses).toEqual([]);
    expect(p.warnings[0]).toContain('axtarışı');
  });
  it('səhv açar BAD_KEY olur; tapşırıq Gemini açarı varsa onunla göndərilir', async () => {
    const { makeGeminiAgent } = await import('../src/ai/travel.js');
    const f = (async () => reply({ error: { message: 'API key not valid' } }, 400)) as unknown as typeof fetch;
    await expect(makeGeminiAgent('k', f).plan('t', '2026-12-08')).rejects.toThrow('BAD_KEY');
    let used = '';
    const { call } = await setup((p) => ({ plan: async () => { used = p.provider; return Proposal.parse(proposal); } }));
    await call('PUT', '/api/settings/ai', { key: 'sk-ant-' + 'a'.repeat(30) });
    expect((await call('PUT', '/api/settings/gemini', { key: 'bad' })).statusCode).toBe(400);
    expect((await call('PUT', '/api/settings/gemini', { key: 'AQ.' + 'c'.repeat(40) })).statusCode).toBe(200);
    expect((await call('PUT', '/api/settings/gemini', { key: 'AIza' + 'b'.repeat(35) })).statusCode).toBe(200);
    const id = (await call('POST', '/api/trip-requests', { prompt: 'Tbilisi üçün plan hazırla' })).json().id;
    await wait(call as never, id);
    expect(used).toBe('gemini');
  });
});
