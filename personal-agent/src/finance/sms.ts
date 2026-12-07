import type { Db } from '../db/index.js';
import { parseAmount } from '../money/amount.js';
import { getSetting, setSetting } from '../telegram/store.js';

export type ParsedSms = { kind: 'income' | 'expense'; amount_q: number; merchant: string | null };

const NUM = String.raw`(\d{1,3}(?:[ .]\d{3})*(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)`;
const AMT = new RegExp(String.raw`${NUM}\s*(?:AZN|₼|man\.?|manat)`, 'gi');
const EXPENSE = /(odenis|ödəniş|xerc|xərc|çıxarış|cixaris|nagd|nağd|alis-veris|alış-veriş|purchase|payment|debit|withdraw|\bpos\b|\batm\b|silindi|ödənildi|odenildi|\bmedaxil olmadi)/i;
const INCOME = /(medaxil|mədaxil|daxil oldu|köçürmə alındı|kocurme alindi|credit|deposit|maaş|maas|refund|geri qaytar)/i;
const OTP = /\b(otp|kod|kodu|code|şifrə|sifre|parol|3d\s*secure|təsdiq|tesdiq)\b/i;
const BALANCE = /(qaliq|qalıq|balans|balance|available)/i;

function toQ(raw: string): number | null {
  let s = raw.replace(/\s/g, '');
  const lastDot = s.lastIndexOf('.');
  const lastComma = s.lastIndexOf(',');
  const dec = Math.max(lastDot, lastComma);
  if (dec >= 0 && s.length - dec - 1 <= 2) s = s.slice(0, dec).replace(/[.,]/g, '') + '.' + s.slice(dec + 1);
  else s = s.replace(/[.,]/g, '');
  try { return parseAmount(s); } catch { return null; }
}

/** Bank SMS-indən məbləği, istiqaməti və satıcını çıxarır. Tanımadıqda null qaytarır. */
export function parseBankSms(text: string): ParsedSms | null {
  const t = text.trim();
  if (!t || t.length > 400) return null;
  // birdəfəlik təsdiq kodu (OTP) mesajları əməliyyat deyil
  if (OTP.test(t)) return null;
  const hits: { q: number; idx: number; before: string }[] = [];
  for (const m of t.matchAll(AMT)) {
    const q = toQ(m[1]);
    if (q) hits.push({ q, idx: m.index ?? 0, before: t.slice(Math.max(0, (m.index ?? 0) - 18), m.index ?? 0) });
  }
  const real = hits.filter((h) => !BALANCE.test(h.before));
  if (!real.length) return null;
  const hit = real[0];
  const isIncome = INCOME.test(t) && !(EXPENSE.test(t) && !/medaxil|mədaxil|daxil oldu/i.test(t));
  const isExpense = EXPENSE.test(t);
  if (!isIncome && !isExpense) return null;
  let merchant: string | null = null;
  const mm = t.match(/(?:@|\bat\b|\bmagaza\b|\bmağaza\b|\bmerchant\b|\bterminal\b)[:\s]+([A-Za-zƏəİıÖöÜüŞşÇçĞğ0-9 &'._*-]{2,32})/i)
    ?? t.match(/(?:AZN|₼|manat)\s*[-–:,]?\s*([A-Z][A-Za-z0-9 &'._*-]{2,32})(?:[.,;]|\s{2}|$)/);
  if (mm) merchant = mm[1].trim().replace(/\s+/g, ' ');
  return { kind: isIncome && !isExpense ? 'income' : 'expense', amount_q: hit.q, merchant };
}

const KEYWORDS: [RegExp, string][] = [
  [/bravo|araz|rahat|market|supermarket|bazarstore|neptun/i, 'Ərzaq'],
  [/mcdonald|kfc|burger|cafe|kafe|restoran|restaurant|pizza|coffee|starbucks|papa/i, 'Kafe'],
  [/bolt|uber|taxi|taksi|yandex|metro|bakubus|benzin|socar|azpetrol|lukoil/i, 'Nəqliyyat'],
  [/apteka|pharm|aptek|klinika|clinic/i, 'Sağlamlıq'],
  [/azercell|bakcell|nar |azerconnect|internet|kontakt/i, 'Rabitə'],
];

function categoryFor(db: Db, kind: 'income' | 'expense', merchant: string | null): number | null {
  if (merchant) {
    const row = db.prepare("SELECT category_id FROM transactions WHERE kind=? AND category_id IS NOT NULL AND note LIKE ? ORDER BY at DESC LIMIT 1").get(kind, `%${merchant}%`) as { category_id: number } | undefined;
    if (row) return row.category_id;
    const kw = KEYWORDS.find(([re]) => re.test(merchant));
    if (kw) {
      const c = db.prepare('SELECT id FROM categories WHERE kind=? AND name=?').get(kind, kw[1]) as { id: number } | undefined;
      if (c) return c.id;
    }
  }
  return null;
}

export type IngestResult = { duplicate: false; id: number; kind: 'income' | 'expense'; amount_q: number; merchant: string | null } | { duplicate: true };

const LAST = 'sms_last_tx';

/** SMS mətnini əməliyyat kimi yazır. Eyni məbləğ 2 dəqiqə ərzində təkrar gəlsə, ikiqat yazmır. */
export function ingestSms(db: Db, text: string, now: Date): IngestResult | null {
  const p = parseBankSms(text);
  if (!p) return null;
  const pref = getSetting(db, 'sms_account_id');
  const acc = (pref && db.prepare('SELECT id FROM accounts WHERE id=?').get(Number(pref))) || db.prepare('SELECT id FROM accounts ORDER BY id LIMIT 1').get();
  if (!acc) return null;
  const accountId = (acc as { id: number }).id;
  const since = new Date(now.getTime() - 120_000).toISOString();
  const dup = db.prepare("SELECT id FROM transactions WHERE account_id=? AND kind=? AND amount_q=? AND at>=? AND note LIKE 'SMS%' LIMIT 1").get(accountId, p.kind, p.amount_q, since);
  if (dup) return { duplicate: true };
  const note = `SMS${p.merchant ? ': ' + p.merchant : ''}`;
  const r = db.prepare("INSERT INTO transactions (account_id, kind, amount_q, category_id, note, at, status) VALUES (?,?,?,?,?,?,'done')")
    .run(accountId, p.kind, p.amount_q, categoryFor(db, p.kind, p.merchant), note, now.toISOString());
  const id = Number(r.lastInsertRowid);
  setSetting(db, LAST, String(id));
  return { duplicate: false, id, kind: p.kind, amount_q: p.amount_q, merchant: p.merchant };
}

/** Son avtomatik yazılan SMS əməliyyatını silir. */
export function undoLastSms(db: Db): boolean {
  const id = getSetting(db, LAST);
  if (!id) return false;
  const r = db.prepare("DELETE FROM transactions WHERE id=? AND note LIKE 'SMS%'").run(Number(id));
  setSetting(db, LAST, '');
  return r.changes > 0;
}
