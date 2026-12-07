import type { Db } from '../db/index.js';
import { addMonths } from '../money/dates.js';
import { formatAmount } from '../money/amount.js';

export type Insight = { kind: 'up' | 'down' | 'save' | 'budget' | 'rate' | 'info'; text: string };
export type MonthReport = {
  month: string;
  income_q: number;
  expense_q: number;
  prev_expense_q: number;
  insights: Insight[];
};

const az = (q: number) => formatAmount(q);
const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avqust', 'sentyabr', 'oktyabr', 'noyabr', 'dekabr'];
export const monthName = (m: string) => MONTHS[Number(m.slice(5, 7)) - 1];

/** Verilmiş ayı (YYYY-MM) əvvəlki ay və son 3 ayın ortalaması ilə müqayisə edib qısa, konkret qeydlər çıxarır. */
export function monthlyInsights(db: Db, month: string): MonthReport {
  const rows = db.prepare(
    `SELECT substr(datetime(t.at,'+4 hours'),1,7) AS m, COALESCE(c.name,'Kateqoriyasız') AS cat, t.kind, SUM(t.amount_q) AS q
     FROM transactions t LEFT JOIN categories c ON c.id = t.category_id
     WHERE t.status='done' AND t.kind IN ('income','expense') GROUP BY m, cat, t.kind`,
  ).all() as { m: string; cat: string; kind: string; q: number }[];
  const sum = (m: string, kind: string, cat?: string) => rows.filter((r) => r.m === m && r.kind === kind && (!cat || r.cat === cat)).reduce((s, r) => s + r.q, 0);
  const prev = addMonths(month, -1);
  const past3 = [1, 2, 3].map((n) => addMonths(month, -n));
  const income_q = sum(month, 'income');
  const expense_q = sum(month, 'expense');
  const prev_expense_q = sum(prev, 'expense');
  const insights: Insight[] = [];
  const IGNORE = new Set(['Borc ödənişi', 'Kommunal']);

  const cats = [...new Set(rows.filter((r) => r.m === month && r.kind === 'expense').map((r) => r.cat))].filter((c) => !IGNORE.has(c));
  const ups: { cat: string; pct: number; diff: number }[] = [];
  const saves: { cat: string; diff: number }[] = [];
  for (const cat of cats) {
    const now = sum(month, 'expense', cat);
    const before = sum(prev, 'expense', cat);
    if (before > 0 && now > before) {
      const pct = Math.round(((now - before) / before) * 100);
      if (pct >= 20 && now - before >= 2000) ups.push({ cat, pct, diff: now - before });
    }
    const hist = past3.map((m) => sum(m, 'expense', cat)).filter((v) => v > 0);
    if (hist.length >= 2) {
      const avg = Math.round(hist.reduce((a, b) => a + b, 0) / hist.length);
      if (now - avg >= 3000 && now > avg * 1.15) saves.push({ cat, diff: now - avg });
    }
  }
  ups.sort((a, b) => b.diff - a.diff).slice(0, 2).forEach((u) => insights.push({ kind: 'up', text: `${u.cat} xərcləriniz keçən aydan ${u.pct}% artıb (+${az(u.diff)}).` }));
  saves.sort((a, b) => b.diff - a.diff).slice(0, 2).forEach((s) => insights.push({ kind: 'save', text: `${s.cat} üzrə adi səviyyənizə qayıtsanız, ${az(s.diff)} qənaət etmək olar.` }));

  for (const cat of cats) {
    const now = sum(month, 'expense', cat);
    const before = sum(prev, 'expense', cat);
    if (before >= 5000 && now <= before * 0.8) insights.push({ kind: 'down', text: `${cat} xərcləri keçən aydan ${Math.round(((before - now) / before) * 100)}% azalıb. Yaxşı gediş.` });
  }

  const budgets = db.prepare('SELECT b.limit_q, c.name FROM budgets b JOIN categories c ON c.id = b.category_id WHERE b.month = ?').all(month) as { limit_q: number; name: string }[];
  for (const b of budgets) {
    const spent = sum(month, 'expense', b.name);
    if (spent > b.limit_q) insights.push({ kind: 'budget', text: `${b.name} limiti aşılıb: ${az(spent)} xərclənib, limit ${az(b.limit_q)}.` });
  }

  if (income_q > 0) {
    const rate = Math.round(((income_q - expense_q) / income_q) * 100);
    if (rate < 0) insights.push({ kind: 'rate', text: `Bu ay gəlirdən ${az(expense_q - income_q)} çox xərclənib.` });
    else if (rate < 10) insights.push({ kind: 'rate', text: `Gəlirin yalnız ${rate}%-i qalıb. Hədəf ən azı 10-20% olmalıdır.` });
    else insights.push({ kind: 'rate', text: `Gəlirin ${rate}%-ni ayıra bilmisiniz.` });
  }
  if (prev_expense_q > 0 && expense_q > 0) {
    const pct = Math.round(((expense_q - prev_expense_q) / prev_expense_q) * 100);
    if (Math.abs(pct) >= 5) insights.unshift({ kind: pct > 0 ? 'up' : 'down', text: `Ümumi xərc keçən aya nisbətən ${Math.abs(pct)}% ${pct > 0 ? 'çoxdur' : 'azdır'} (${az(expense_q)} / ${az(prev_expense_q)}).` });
  }
  if (!insights.length) insights.push({ kind: 'info', text: 'Müqayisə üçün hələ kifayət qədər məlumat yoxdur. Bir neçə həftə xərcləri yazmağa davam edin.' });
  return { month, income_q, expense_q, prev_expense_q, insights };
}

export function insightsText(r: MonthReport): string {
  return [`${monthName(r.month)[0].toUpperCase()}${monthName(r.month).slice(1)} ayının xülasəsi`, ...r.insights.map((i) => `• ${i.text}`)].join('\n');
}
