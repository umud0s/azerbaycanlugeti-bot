import crypto from 'node:crypto';
import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../db/index.js';
import { buildForecast } from '../finance/forecast.js';
import { monthlyInsights, insightsText } from '../finance/insights.js';
import { planDebts, type PlanDebt } from '../finance/debtplan.js';
import { ingestSms } from '../finance/sms.js';
import { makeAnthropicClient, type AiFactory } from '../ai/anthropic.js';
import { getSetting, setSetting, delSetting } from '../telegram/store.js';
import { bakuMonth, bakuDay } from '../money/dates.js';
import { parseAmount } from '../money/amount.js';

export const SMART = { aiKey: 'ai_key', smsToken: 'sms_token', smsAccount: 'sms_account_id', planExtra: 'plan_extra_q', planMethod: 'plan_method' } as const;

/** Qalan borc və aylıq minimum ödəniş; faizsiz və ya aylıq ödənişi olmayan öhdəliklər planda yoxdur. */
export function planInputs(db: Db, now: Date): PlanDebt[] {
  const today = bakuDay(now.toISOString());
  const rows = db.prepare(
    `SELECT d.id, d.person, d.principal_q, d.rate_pct, d.pay_type, d.installment_q, d.due_date,
            COALESCE((SELECT SUM(amount_q) FROM debt_payments p WHERE p.debt_id = d.id), 0) AS paid_q
     FROM debts d WHERE d.direction = 'i_owe' AND d.principal_q IS NOT NULL`,
  ).all() as { id: number; person: string; principal_q: number; rate_pct: number | null; pay_type: string; installment_q: number | null; due_date: string | null; paid_q: number }[];
  const out: PlanDebt[] = [];
  for (const r of rows) {
    const remaining_q = r.principal_q - r.paid_q;
    if (remaining_q <= 0) continue;
    let min_q: number;
    if (r.pay_type === 'monthly') min_q = r.installment_q ?? 0;
    else if (r.pay_type === 'yearly') min_q = Math.round((r.installment_q ?? 0) / 12);
    else {
      const months = r.due_date ? Math.max(1, Math.ceil((Date.parse(`${r.due_date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / (30.4 * 86_400_000))) : 12;
      min_q = Math.ceil(remaining_q / months);
    }
    if (min_q <= 0) continue;
    out.push({ id: r.id, person: r.person, remaining_q, rate_pct: r.rate_pct, min_q });
  }
  return out;
}

export function smsToken(db: Db): string {
  let t = getSetting(db, SMART.smsToken);
  if (!t) { t = crypto.randomBytes(24).toString('hex'); setSetting(db, SMART.smsToken, t); }
  return t;
}

function safeEq(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

const mask = (k: string) => `${k.slice(0, 7)}…${k.slice(-4)}`;

export function registerSmart(app: FastifyInstance, db: Db, opts: { ai?: AiFactory; now?: () => Date } = {}): void {
  const now = opts.now ?? (() => new Date());
  const ai = opts.ai ?? ((k: string) => makeAnthropicClient(k));

  app.get('/api/forecast', async (req) => {
    const days = z.coerce.number().int().min(7).max(180).catch(60).parse((req.query as { days?: string }).days);
    return buildForecast(db, now(), days);
  });

  app.get('/api/insights', async (req) => {
    const m = (req.query as { month?: string }).month;
    const month = m && /^\d{4}-\d{2}$/.test(m) ? m : bakuMonth(now().toISOString());
    const r = monthlyInsights(db, month);
    return { ...r, text: insightsText(r) };
  });

  const planSettings = () => ({
    extra_q: Number(getSetting(db, SMART.planExtra) ?? 0) || 0,
    method: (getSetting(db, SMART.planMethod) === 'snowball' ? 'snowball' : 'avalanche') as 'avalanche' | 'snowball',
  });
  app.get('/api/debt-plan', async () => {
    const s = planSettings();
    const debts = planInputs(db, now());
    return { ...s, debts, plan: debts.length ? planDebts(debts, s.extra_q, s.method) : null, other: debts.length ? planDebts(debts, s.extra_q, s.method === 'avalanche' ? 'snowball' : 'avalanche') : null };
  });
  app.put('/api/debt-plan', async (req, reply) => {
    const p = z.object({ extra: z.union([z.string(), z.number()]).optional(), method: z.enum(['avalanche', 'snowball']).optional() }).safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: 'VALIDATION' });
    if (p.data.method) setSetting(db, SMART.planMethod, p.data.method);
    if (p.data.extra !== undefined) {
      const raw = String(p.data.extra).trim();
      if (raw === '' || raw === '0') setSetting(db, SMART.planExtra, '0');
      else { try { setSetting(db, SMART.planExtra, String(parseAmount(raw))); } catch { return reply.code(400).send({ error: 'VALIDATION' }); } }
    }
    return planSettings();
  });

  // --- bank SMS qəbulu (telefon avtomatlaşdırması): ayrıca token ilə qorunur, sessiya kukisi tələb olunmur
  app.post('/api/ingest/sms', async (req, reply) => {
    const auth = String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, '') || String((req.query as { token?: string }).token ?? '');
    if (!auth || !safeEq(auth, smsToken(db))) return reply.code(401).send({ error: 'UNAUTHORIZED' });
    const body = req.body as unknown;
    const text = typeof body === 'string' ? body : typeof (body as { text?: unknown })?.text === 'string' ? (body as { text: string }).text : '';
    const r = ingestSms(db, text, now());
    if (!r) return reply.code(422).send({ error: 'NOT_RECOGNIZED' });
    return r;
  });
  app.addContentTypeParser('text/plain', { parseAs: 'string' }, (_r, body, done) => done(null, body));
  app.get('/api/settings/sms', async () => ({
    token: smsToken(db),
    account_id: Number(getSetting(db, SMART.smsAccount) ?? 0) || null,
  }));
  app.post('/api/settings/sms/regenerate', async () => {
    delSetting(db, SMART.smsToken);
    return { token: smsToken(db) };
  });

  // --- Anthropic açarı və qəbz oxuma
  app.get('/api/settings/ai', async () => {
    const k = getSetting(db, SMART.aiKey);
    return { connected: !!k, masked: k ? mask(k) : null };
  });
  app.put('/api/settings/ai', async (req, reply) => {
    const p = z.object({ key: z.string().trim().regex(/^sk-ant-[A-Za-z0-9_-]{20,}$/) }).safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: 'BAD_AI_KEY' });
    setSetting(db, SMART.aiKey, p.data.key);
    return { connected: true, masked: mask(p.data.key) };
  });
  app.delete('/api/settings/ai', async (_req, reply) => { delSetting(db, SMART.aiKey); return reply.code(204).send(); });

  app.post('/api/receipts/scan', { bodyLimit: 8 * 1024 * 1024 }, async (req, reply) => {
    const key = getSetting(db, SMART.aiKey);
    if (!key) return reply.code(409).send({ error: 'NO_AI_KEY' });
    const p = z.object({ image: z.string().min(100), media_type: z.enum(['image/jpeg', 'image/png', 'image/webp']).default('image/jpeg') }).safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: 'VALIDATION' });
    const cats = (db.prepare("SELECT id, name FROM categories WHERE kind = 'expense' ORDER BY name").all() as { id: number; name: string }[]);
    try {
      const r = await ai(key).scanReceipt(p.data.image.replace(/^data:[^,]+,/, ''), p.data.media_type, cats.map((c) => c.name));
      return { ...r, category_id: cats.find((c) => c.name === r.category)?.id ?? null };
    } catch (e) {
      const msg = (e as Error).message;
      if (msg === 'BAD_KEY') return reply.code(400).send({ error: 'BAD_AI_KEY' });
      return reply.code(502).send({ error: 'SCAN_FAILED' });
    }
  });
}
