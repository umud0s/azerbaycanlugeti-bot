import crypto from 'node:crypto';
import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../db/index.js';
import { registerCrud, text, reqText, moneyQ } from './crud.js';
import { accountBalance, budgetStatus, forecast30, type Tx } from '../money/balances.js';
import { bakuDay, bakuMonth, periodRange, nextDueDate, type Period } from '../money/dates.js';
import { DEBT_CATEGORIES, PAY_TYPES, type PayType } from '../debts.js';
import { materializeRecurring, type Recurring } from '../money/recurring.js';
import { goalPlan } from '../finance/goals.js';
import { weighted } from '../finance/pipeline.js';
import { rangeSummary, expenseByCategory } from '../money/reports.js';

type Row = Record<string, unknown>;
const nowIso = () => new Date().toISOString();
const isoAt = z.string().datetime({ offset: true });
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((v) => {
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v);
}, 'Tarix mövcud deyil');
const monthRe = /^\d{4}-\d{2}$/;
const signedQ = z.number().int().min(-1_000_000_000_000).max(1_000_000_000_000);
const id = z.number().int().positive();

export function registerFinance(app: FastifyInstance, db: Db, now: () => Date = () => new Date()): void {
  const nowIso = (): string => now().toISOString();
  const one = <T = Row>(sql: string, ...p: unknown[]) => db.prepare(sql).get(...(p as never[])) as T | undefined;
  const all = <T = Row>(sql: string, ...p: unknown[]) => db.prepare(sql).all(...(p as never[])) as T[];
  const categoryId = (name: string, kind: 'income' | 'expense') =>
    one<{ id: number }>('SELECT id FROM categories WHERE name = ? AND kind = ?', name, kind)?.id ?? null;
  const addTx = (t: { account_id: number; kind: Tx['kind']; amount_q: number; category_id?: number | null; note?: string | null; at: string; status?: string; recurring_id?: number | null; transfer_group_id?: string | null; project_id?: number | null; contact_id?: number | null }) =>
    Number(db.prepare(
      'INSERT INTO transactions(account_id,kind,amount_q,category_id,note,at,status,recurring_id,transfer_group_id,project_id,contact_id) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
    ).run(t.account_id, t.kind, t.amount_q, t.category_id ?? null, t.note ?? null, t.at, t.status ?? 'done', t.recurring_id ?? null, t.transfer_group_id ?? null, t.project_id ?? null, t.contact_id ?? null).lastInsertRowid);

  // ---- hesablar ----
  registerCrud(app, db, {
    path: 'accounts', table: 'accounts', searchFields: ['name'], orderBy: 'id',
    create: z.object({
      name: reqText(), kind: z.enum(['cash', 'card', 'savings', 'credit']).optional(), opening_balance_q: signedQ.optional(),
    }),
    decorate: (a) => {
      const txs = all<Tx>('SELECT kind, amount_q, at, status FROM transactions WHERE account_id = ?', a.id);
      return { ...a, balance_q: accountBalance(a.opening_balance_q as number, txs) };
    },
    beforeDelete: (aid) =>
      one<{ n: number }>('SELECT (SELECT COUNT(*) FROM transactions WHERE account_id = ?) + (SELECT COUNT(*) FROM debt_payments WHERE account_id = ?) AS n', aid, aid)!.n > 0
        ? 'ACCOUNT_HAS_TRANSACTIONS' : null,
  });

  registerCrud(app, db, {
    path: 'categories', table: 'categories', searchFields: ['name'], orderBy: 'kind, name',
    create: z.object({ name: reqText(100), kind: z.enum(['income', 'expense']) }),
  });

  // ---- əməliyyatlar ----
  const txCreate = z.object({
    account_id: id, kind: z.enum(['income', 'expense']), amount_q: moneyQ, category_id: id.nullish(),
    note: text().nullish(), at: isoAt.optional(), status: z.enum(['done', 'expected']).optional(), project_id: id.nullish(), contact_id: id.nullish(),
  });
  app.get('/api/transactions', async (req) => {
    const q = req.query as { month?: string; category?: string; account?: string; kind?: string; project?: string };
    let rows = all(
      `SELECT t.*, c.name AS category_name, p.name AS project_name, k.name AS contact_name FROM transactions t LEFT JOIN categories c ON c.id = t.category_id LEFT JOIN projects p ON p.id = t.project_id LEFT JOIN contacts k ON k.id = t.contact_id ORDER BY t.at DESC, t.id DESC`,
    );
    if (q.month) rows = rows.filter((r) => bakuMonth(r.at as string) === q.month);
    if (q.category) rows = rows.filter((r) => String(r.category_id) === q.category);
    if (q.account) rows = rows.filter((r) => String(r.account_id) === q.account);
    if (q.kind) rows = rows.filter((r) => r.kind === q.kind);
    if (q.project) rows = rows.filter((r) => String(r.project_id) === q.project);
    return rows;
  });
  app.post('/api/transactions', async (req, reply) => {
    const p = txCreate.safeParse(req.body ?? {});
    if (!p.success) return reply.code(400).send({ error: 'VALIDATION', issues: p.error.issues });
    try {
      const newId = addTx({ ...p.data, at: p.data.at ?? nowIso() });
      return reply.code(201).send(one('SELECT * FROM transactions WHERE id = ?', newId));
    } catch (e) {
      if (e instanceof Error && e.message.includes('FOREIGN KEY')) return reply.code(400).send({ error: 'INVALID_REFERENCE' });
      throw e;
    }
  });
  app.patch('/api/transactions/:id', async (req, reply) => {
    const tid = Number((req.params as { id: string }).id);
    const cur = one<{ kind: string }>('SELECT kind FROM transactions WHERE id = ?', tid);
    if (!cur) return reply.code(404).send({ error: 'NOT_FOUND' });
    if (cur.kind.startsWith('transfer')) return reply.code(400).send({ error: 'TRANSFER_NOT_EDITABLE' });
    const p = txCreate.partial().safeParse(req.body ?? {});
    if (!p.success) return reply.code(400).send({ error: 'VALIDATION', issues: p.error.issues });
    const keys = Object.keys(p.data).filter((k) => (p.data as Row)[k] !== undefined);
    if (keys.length) {
      db.prepare(`UPDATE transactions SET ${keys.map((k) => `${k} = ?`).join(',')}, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`)
        .run(...keys.map((k) => (p.data as Row)[k] as never), tid);
    }
    return one('SELECT * FROM transactions WHERE id = ?', tid);
  });
  app.delete('/api/transactions/:id', async (req, reply) => {
    const tid = Number((req.params as { id: string }).id);
    const cur = one<{ transfer_group_id: string | null }>('SELECT transfer_group_id FROM transactions WHERE id = ?', tid);
    if (!cur) return reply.code(404).send({ error: 'NOT_FOUND' });
    db.transaction(() => {
      db.prepare('UPDATE bills SET paid_tx_id = NULL WHERE paid_tx_id = ?').run(tid);
      if (cur.transfer_group_id) db.prepare('DELETE FROM transactions WHERE transfer_group_id = ?').run(cur.transfer_group_id);
      else db.prepare('DELETE FROM transactions WHERE id = ?').run(tid);
    })();
    return reply.code(204).send();
  });

  app.post('/api/transfers', async (req, reply) => {
    const p = z.object({ from: id, to: id, amount_q: moneyQ, at: isoAt.optional(), note: text().nullish() }).safeParse(req.body ?? {});
    if (!p.success) return reply.code(400).send({ error: 'VALIDATION', issues: p.error.issues });
    const { from, to, amount_q, note } = p.data;
    if (from === to) return reply.code(400).send({ error: 'SAME_ACCOUNT' });
    if (!one('SELECT id FROM accounts WHERE id = ?', from) || !one('SELECT id FROM accounts WHERE id = ?', to)) {
      return reply.code(404).send({ error: 'ACCOUNT_NOT_FOUND' });
    }
    const group = crypto.randomUUID();
    const at = p.data.at ?? nowIso();
    db.transaction(() => {
      addTx({ account_id: from, kind: 'transfer_out', amount_q, note, at, transfer_group_id: group });
      addTx({ account_id: to, kind: 'transfer_in', amount_q, note, at, transfer_group_id: group });
    })();
    return reply.code(201).send({ transfer_group_id: group });
  });

  // ---- borclar ----
  registerCrud(app, db, {
    path: 'debts', table: 'debts', searchFields: ['person', 'plan_note'], orderBy: 'due_date IS NULL, due_date, id',
    create: z.object({
      person: reqText(), direction: z.enum(['i_owe', 'owed_to_me']), principal_q: moneyQ.nullish(),
      category: z.enum(DEBT_CATEGORIES).optional(), pay_type: z.enum(PAY_TYPES).optional(),
      installment_q: moneyQ.nullish(), rate_pct: z.number().min(0).max(1000).nullish(),
      due_date: day, end_date: day.nullish(), plan_note: text().nullish(),
    }),
    prepare: (data, existing) => {
      const m = { ...existing, ...data } as Record<string, unknown>;
      const payType = (m.pay_type as string | undefined) ?? 'once';
      // Ümumi məbləğ yoxdursa, bu davamlı öhdəlikdir: aylıq və ya illik olmalı, hər ödənişin məbləği yazılmalıdır.
      if (m.principal_q == null && payType === 'once') return { error: 'PRINCIPAL_OR_RECURRING' };
      if (payType !== 'once' && !m.installment_q) return { error: 'INSTALLMENT_REQUIRED' };
      if (m.installment_q && m.principal_q && (m.installment_q as number) > (m.principal_q as number)) return { error: 'INSTALLMENT_TOO_BIG' };
      if (m.end_date && m.due_date && (m.end_date as string) < (m.due_date as string)) return { error: 'END_BEFORE_DUE' };
      if (typeof data.due_date === 'string') data.due_day = Number(data.due_date.slice(8, 10));
      return { data };
    },
    decorate: (d) => {
      const paid = one<{ s: number }>('SELECT COALESCE(SUM(amount_q),0) AS s FROM debt_payments WHERE debt_id = ?', d.id)!.s;
      const last = one<{ at: string }>('SELECT at FROM debt_payments WHERE debt_id = ? ORDER BY at DESC, id DESC LIMIT 1', d.id);
      return { ...d, paid_q: paid, remaining_q: d.principal_q == null ? null : (d.principal_q as number) - paid, last_paid_at: last ? bakuDay(last.at) : null };
    },
  });
  type DebtRow = { id: number; person: string; direction: string; principal_q: number | null; pay_type: PayType; installment_q: number | null; due_date: string | null; due_day: number | null; end_date: string | null };
  const paidOf = (did: number) => one<{ s: number }>('SELECT COALESCE(SUM(amount_q),0) AS s FROM debt_payments WHERE debt_id = ?', did)!.s;
  /** Ödənişi yazır. accountId boşdursa hesabdan pul çıxmır: öhdəlik yalnız ödənilmiş kimi işarələnir. */
  const recordDebtPayment = (debt: DebtRow, amount_q: number, accountId: number | null, at: string): number => db.transaction(() => {
    const paid = paidOf(debt.id);
    if (accountId !== null) {
      const owe = debt.direction === 'i_owe';
      addTx({
        account_id: accountId, kind: owe ? 'expense' : 'income', amount_q, at,
        category_id: owe ? categoryId('Borc ödənişi', 'expense') : categoryId('Digər', 'income'),
        note: owe ? `Borc ödənişi: ${debt.person}` : `Borc qaytarıldı: ${debt.person}`,
      });
    }
    const info = db.prepare('INSERT INTO debt_payments(debt_id, amount_q, at, account_id) VALUES(?,?,?,?)').run(debt.id, amount_q, at, accountId);
    // Aylıq və illik borcda tam taksit ödənəndə növbəti ödəniş tarixi irəli keçir; qalıq qalmayıbsa, dəyişmir.
    const left = debt.principal_q == null ? null : debt.principal_q - paid - amount_q; // null: ümumi məbləği olmayan öhdəlik
    if (debt.pay_type !== 'once' && debt.due_date && (left === null || left > 0) && amount_q >= (debt.installment_q ?? Infinity)) {
      const next = nextDueDate(debt.due_date, debt.pay_type, debt.due_day ?? Number(debt.due_date.slice(8, 10)), debt.end_date);
      db.prepare("UPDATE debts SET due_date = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").run(next, debt.id);
    }
    return Number(info.lastInsertRowid);
  })();
  app.post('/api/debts/:id/payments', async (req, reply) => {
    const did = Number((req.params as { id: string }).id);
    const debt = one<DebtRow>('SELECT * FROM debts WHERE id = ?', did);
    if (!debt) return reply.code(404).send({ error: 'NOT_FOUND' });
    const p = z.object({ amount_q: moneyQ, account_id: id, at: isoAt.optional() }).safeParse(req.body ?? {});
    if (!p.success) return reply.code(400).send({ error: 'VALIDATION', issues: p.error.issues });
    if (!one('SELECT id FROM accounts WHERE id = ?', p.data.account_id)) return reply.code(400).send({ error: 'INVALID_REFERENCE' });
    if (debt.principal_q != null && p.data.amount_q > debt.principal_q - paidOf(did)) return reply.code(400).send({ error: 'OVERPAYMENT' });
    const pid = recordDebtPayment(debt, p.data.amount_q, p.data.account_id, p.data.at ?? nowIso());
    return reply.code(201).send(one('SELECT * FROM debt_payments WHERE id = ?', pid));
  });
  /** «Bu ay ödənildi»: bir toxunuşla növbəti taksit ödənilmiş kimi işarələnir. Hesab seçilməsə, pul hərəkəti yazılmır. */
  app.post('/api/debts/:id/mark-paid', async (req, reply) => {
    const did = Number((req.params as { id: string }).id);
    const debt = one<DebtRow>('SELECT * FROM debts WHERE id = ?', did);
    if (!debt) return reply.code(404).send({ error: 'NOT_FOUND' });
    const p = z.object({ account_id: id.nullish(), at: isoAt.optional() }).safeParse(req.body ?? {});
    if (!p.success) return reply.code(400).send({ error: 'VALIDATION', issues: p.error.issues });
    const accountId = p.data.account_id ?? null;
    if (accountId !== null && !one('SELECT id FROM accounts WHERE id = ?', accountId)) return reply.code(400).send({ error: 'INVALID_REFERENCE' });
    const left = debt.principal_q == null ? null : debt.principal_q - paidOf(did);
    if (left !== null && left <= 0) return reply.code(409).send({ error: 'ALREADY_CLOSED' });
    const amount = Math.min(debt.installment_q ?? left ?? Infinity, left ?? Infinity);
    if (!Number.isFinite(amount) || amount <= 0) return reply.code(400).send({ error: 'AMOUNT_UNKNOWN' });
    const pid = recordDebtPayment(debt, amount, accountId, p.data.at ?? nowIso());
    return reply.code(201).send({ payment: one('SELECT * FROM debt_payments WHERE id = ?', pid), debt: one('SELECT * FROM debts WHERE id = ?', did) });
  });

  // ---- kommunal ----
  registerCrud(app, db, {
    path: 'bills', table: 'bills', searchFields: ['service'], orderBy: 'due_date IS NULL, due_date, id',
    create: z.object({
      service: reqText(), amount_q: moneyQ, due_date: day,
      status: z.enum(['waiting', 'paid', 'late']).optional(), meter_reading: text().nullish(),
    }),
  });
  app.post('/api/bills/:id/pay', async (req, reply) => {
    const bid = Number((req.params as { id: string }).id);
    const bill = one<{ service: string; amount_q: number; status: string }>('SELECT * FROM bills WHERE id = ?', bid);
    if (!bill) return reply.code(404).send({ error: 'NOT_FOUND' });
    if (bill.status === 'paid') return reply.code(409).send({ error: 'ALREADY_PAID' });
    const p = z.object({ account_id: id, at: isoAt.optional() }).safeParse(req.body ?? {});
    if (!p.success) return reply.code(400).send({ error: 'VALIDATION', issues: p.error.issues });
    if (!one('SELECT id FROM accounts WHERE id = ?', p.data.account_id)) return reply.code(400).send({ error: 'INVALID_REFERENCE' });
    db.transaction(() => {
      const tid = addTx({
        account_id: p.data.account_id, kind: 'expense', amount_q: bill.amount_q, at: p.data.at ?? nowIso(),
        category_id: categoryId('Kommunal', 'expense'), note: bill.service,
      });
      db.prepare("UPDATE bills SET status='paid', paid_tx_id=?, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").run(tid, bid);
    })();
    return one('SELECT * FROM bills WHERE id = ?', bid);
  });

  // ---- daimi ödənişlər ----
  registerCrud(app, db, {
    path: 'recurring', table: 'recurring', searchFields: ['name'], orderBy: 'day_of_month, id',
    create: z.object({
      name: reqText(), amount_q: moneyQ, day_of_month: z.number().int().min(1).max(31),
      account_id: id.nullish(), category_id: id.nullish(), ends_on: day.nullish(),
    }),
  });
  app.post('/api/recurring/run', async (req, reply) => {
    const month = (req.query as { month?: string }).month ?? bakuMonth(nowIso());
    if (!monthRe.test(month)) return reply.code(400).send({ error: 'VALIDATION' });
    const today = bakuDay(nowIso());
    let created = 0;
    db.transaction(() => {
      for (const rec of all<Recurring>('SELECT * FROM recurring')) {
        if (rec.account_id == null) continue;
        const existing = all<Tx>('SELECT kind, amount_q, at, status, recurring_id FROM transactions WHERE recurring_id = ?', rec.id);
        const t = materializeRecurring(rec, month, existing, today);
        if (!t || t.account_id == null) continue;
        addTx({ ...t, account_id: t.account_id });
        created++;
      }
    })();
    return { created };
  });

  // ---- büdcə ----
  app.get('/api/budgets', async (req, reply) => {
    const month = (req.query as { month?: string }).month ?? bakuMonth(nowIso());
    if (!monthRe.test(month)) return reply.code(400).send({ error: 'VALIDATION' });
    const budgets = all<{ id: number; category_id: number; name: string; limit_q: number }>(
      'SELECT b.id, b.category_id, c.name, b.limit_q FROM budgets b JOIN categories c ON c.id = b.category_id WHERE b.month = ? ORDER BY c.name', month,
    );
    const spent = all<{ category_id: number; amount_q: number; at: string }>(
      "SELECT category_id, amount_q, at FROM transactions WHERE kind = 'expense' AND status = 'done' AND category_id IS NOT NULL",
    ).filter((t) => bakuMonth(t.at) === month);
    return budgets.map((b) => {
      const spent_q = spent.filter((t) => t.category_id === b.category_id).reduce((s, t) => s + t.amount_q, 0);
      return { ...b, month, spent_q, ...budgetStatus(b.limit_q, spent_q) };
    });
  });
  app.put('/api/budgets', async (req, reply) => {
    const p = z.object({ month: z.string().regex(monthRe), category_id: id, limit_q: moneyQ }).safeParse(req.body ?? {});
    if (!p.success) return reply.code(400).send({ error: 'VALIDATION', issues: p.error.issues });
    try {
      db.prepare(
        `INSERT INTO budgets(category_id, month, limit_q) VALUES(?,?,?)
         ON CONFLICT(category_id, month) DO UPDATE SET limit_q = excluded.limit_q, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')`,
      ).run(p.data.category_id, p.data.month, p.data.limit_q);
    } catch (e) {
      if (e instanceof Error && e.message.includes('FOREIGN KEY')) return reply.code(400).send({ error: 'INVALID_REFERENCE' });
      throw e;
    }
    return reply.code(204).send();
  });

  // ---- yığım ----
  registerCrud(app, db, {
    path: 'savings-goals', table: 'savings_goals', searchFields: ['name'], orderBy: 'id',
    create: z.object({
      name: reqText(), target_q: moneyQ, saved_q: z.number().int().min(0).max(1_000_000_000_000).optional(),
      due_date: day.nullish(), monthly_q: moneyQ.nullish(),
    }),
    decorate: (g) => ({ ...g, ...goalPlan(g as never, bakuDay(now().toISOString())) }),
  });
  /** Hədəfə pul əlavə et. */
  app.post('/api/savings-goals/:id/deposit', async (req, reply) => {
    const gid = Number((req.params as { id: string }).id);
    const p = z.object({ amount_q: moneyQ }).safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: 'VALIDATION' });
    if (!one('SELECT id FROM savings_goals WHERE id = ?', gid)) return reply.code(404).send({ error: 'NOT_FOUND' });
    db.prepare("UPDATE savings_goals SET saved_q = saved_q + ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").run(p.data.amount_q, gid);
    const g = one<Row>('SELECT * FROM savings_goals WHERE id = ?', gid)!;
    return { ...g, ...goalPlan(g as never, bakuDay(now().toISOString())) };
  });

  // ---- hesabatlar ----
  /** Təsdiqlənmiş gözlənilən gəlir ilə açıq təkliflərin ehtimalla çəkilmiş dəyəri ayrı göstərilir. */
  const pipelineSummary = () => {
    const confirmed = one<{ n: number }>("SELECT COALESCE(SUM(amount_q),0) AS n FROM transactions WHERE kind = 'income' AND status = 'expected'")!.n;
    const open = all<{ status: string; amount_q: number }>("SELECT status, amount_q FROM proposals WHERE status IN ('sent','talk')");
    return { confirmed_q: confirmed, weighted_q: open.reduce((s, p) => s + weighted(p.status, p.amount_q), 0), open_n: open.length };
  };
  /** Seçilmiş dövrün əməliyyatları Excel-də açılan CSV faylı kimi. */
  app.get('/api/reports/export', async (req, reply) => {
    const q = req.query as { period?: string };
    const period = (q.period ?? 'month') as Period;
    if (!['week', 'month', 'year'].includes(period)) return reply.code(400).send({ error: 'VALIDATION' });
    const today = bakuDay(nowIso());
    const { from, to } = periodRange(period, today);
    const KIND: Record<string, string> = { income: 'Gəlir', expense: 'Xərc', transfer_out: 'Köçürmə (çıxış)', transfer_in: 'Köçürmə (giriş)' };
    const rows = all<{ at: string; kind: string; amount_q: number; note: string | null; status: string; category: string | null; account: string }>(
      `SELECT t.at, t.kind, t.amount_q, t.note, t.status, c.name AS category, a.name AS account
       FROM transactions t LEFT JOIN categories c ON c.id = t.category_id JOIN accounts a ON a.id = t.account_id ORDER BY t.at`)
      .filter((r) => { const d = bakuDay(r.at); return d >= from && d <= to; });
    const cell = (v: string): string => {
      const s = /^[=+\-@]/.test(v) ? `'${v}` : v;
      return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [['Tarix', 'Növ', 'Kateqoriya', 'Hesab', 'Məbləğ (₼)', 'Qeyd', 'Vəziyyət'].join(';')];
    for (const r of rows) {
      lines.push([bakuDay(r.at), KIND[r.kind] ?? r.kind, r.category ?? '', r.account, (r.amount_q / 100).toFixed(2).replace('.', ','), r.note ?? '', r.status === 'expected' ? 'Gözlənilir' : 'Tamamlanıb'].map(cell).join(';'));
    }
    reply.header('Content-Type', 'text/csv; charset=utf-8');
    reply.header('Content-Disposition', `attachment; filename="hesabat-${period}-${from}_${to}.csv"`);
    reply.header('Cache-Control', 'no-store');
    return '\ufeff' + lines.join('\r\n');
  });

  app.get('/api/reports/summary', async (req, reply) => {
    const q = req.query as { period?: string; date?: string };
    const period = (q.period ?? 'month') as Period;
    if (!['week', 'month', 'year'].includes(period)) return reply.code(400).send({ error: 'VALIDATION' });
    const today = bakuDay(nowIso());
    const date = q.date ?? today;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return reply.code(400).send({ error: 'VALIDATION' });
    const { from, to } = periodRange(period, date);
    const txs = all<Tx & { category_name: string | null }>(
      'SELECT t.kind, t.amount_q, t.at, t.status, t.recurring_id, c.name AS category_name FROM transactions t LEFT JOIN categories c ON c.id = t.category_id',
    );
    const balance_q = (all<{ id: number; opening_balance_q: number }>('SELECT id, opening_balance_q FROM accounts')).reduce(
      (s, a) => s + accountBalance(a.opening_balance_q, all<Tx>('SELECT kind, amount_q, at, status FROM transactions WHERE account_id = ?', a.id)), 0);
    const upcoming = [
      ...all<{ kind: Tx['kind']; amount_q: number; at: string }>("SELECT kind, amount_q, at FROM transactions WHERE status = 'expected'")
        .map((t) => ({ due: bakuDay(t.at), amount_q: t.amount_q, sign: (t.kind === 'income' || t.kind === 'transfer_in' ? 1 : -1) as 1 | -1 })),
      ...all<{ amount_q: number; due_date: string }>("SELECT amount_q, due_date FROM bills WHERE status != 'paid' AND due_date IS NOT NULL")
        .map((b) => ({ due: b.due_date, amount_q: b.amount_q, sign: -1 as const })),
    ];
    return {
      period, from, to, ...rangeSummary(txs, from, to),
      byCategory: expenseByCategory(txs, from, to), balance_q, forecast30_q: forecast30(today, balance_q, upcoming),
      pipeline: pipelineSummary(),
    };
  });
}
