import { describe, it, expect } from 'vitest';
import Database from 'better-sqlite3';
import { openDb, migrate } from '../src/db/index.js';
import { buildForecast } from '../src/finance/forecast.js';
import { planDebts } from '../src/finance/debtplan.js';
import { monthlyInsights } from '../src/finance/insights.js';
import { parseBankSms, ingestSms, undoLastSms } from '../src/finance/sms.js';

function mem() { const db = openDb(':memory:'); migrate(db); return db; }
const NOW = new Date('2026-12-07T08:00:00Z');
void Database;

describe('pul axını proqnozu', () => {
  it('qalıq, daimi ödəniş və borc taksiti hesaba alınır', () => {
    const db = mem();
    db.prepare("INSERT INTO accounts (name, opening_balance_q) VALUES ('Kart', 1000000)").run();
    db.prepare("INSERT INTO recurring (name, amount_q, day_of_month, account_id) VALUES ('İcarə', 30000, 10, 1)").run();
    db.prepare("INSERT INTO debts (person, direction, principal_q, due_date, pay_type, installment_q, due_day) VALUES ('Bank','i_owe',100000,'2026-12-15','monthly',20000,15)").run();
    const f = buildForecast(db, NOW, 30);
    expect(f.balance_q).toBe(1000000);
    expect(f.events.some((e) => e.label === 'İcarə' && e.date === '2026-12-10')).toBe(true);
    expect(f.events.some((e) => e.label === 'Bank' && e.date === '2026-12-15')).toBe(true);
    const at = (d: string) => f.points.find((p) => p.date === d)!.balance_q;
    expect(at('2026-12-09')).toBe(1000000);
    expect(at('2026-12-10')).toBe(970000);
    expect(f.first_negative).toBeNull();
  });
  it('mənfiyə düşəcəyi ilk günü göstərir', () => {
    const db = mem();
    db.prepare("INSERT INTO accounts (name, opening_balance_q) VALUES ('Kart', 10000)").run();
    db.prepare("INSERT INTO recurring (name, amount_q, day_of_month, account_id) VALUES ('İcarə', 30000, 10, 1)").run();
    const f = buildForecast(db, NOW, 30);
    expect(f.first_negative).toBe('2026-12-10');
    expect(f.lowest.balance_q).toBeLessThan(0);
  });
});

describe('borc planı', () => {
  const debts = [
    { id: 1, person: 'Kredit kartı', remaining_q: 100000, rate_pct: 30, min_q: 5000 },
    { id: 2, person: 'Bank krediti', remaining_q: 300000, rate_pct: 12, min_q: 10000 },
  ];
  it('əlavə pul faiz xərcini azaldır, uçqun ən yüksək faizi əvvəl bağlayır', () => {
    const r = planDebts(debts, 20000, 'avalanche');
    expect(r.order[0].id).toBe(1);
    expect(r.saved_interest_q).toBeGreaterThan(0);
    expect(r.months!).toBeLessThan(r.baseline_months!);
  });
  it('qar topu ən kiçik qalığı əvvəl bağlayır', () => {
    expect(planDebts(debts, 20000, 'snowball').order[0].id).toBe(1);
    const flip = [{ ...debts[0], remaining_q: 500000 }, debts[1]];
    expect(planDebts(flip, 20000, 'snowball').order[0].id).toBe(2);
  });
  it('minimum faizi ödəməyəndə bitməyən kimi qeyd edir', () => {
    const r = planDebts([{ id: 1, person: 'X', remaining_q: 1000000, rate_pct: 36, min_q: 1000 }], 0, 'avalanche');
    expect(r.baseline_months).toBeNull();
  });
});

describe('SMS oxuma', () => {
  it('xərc', () => {
    const p = parseBankSms('Kart *1234 ödəniş 12.50 AZN BRAVO. Qaliq: 450.00 AZN');
    expect(p).toMatchObject({ kind: 'expense', amount_q: 1250 });
  });
  it('mədaxil', () => {
    const p = parseBankSms('Hesabiniza 1500.00 AZN medaxil olundu. Balans: 1700.00 AZN');
    expect(p).toMatchObject({ kind: 'income', amount_q: 150000 });
  });
  it('təsdiq kodu mesajını əməliyyat saymır', () => {
    expect(parseBankSms('Odenis 25.00 AZN BOLT. Tesdiq kodu: 4821')).toBeNull();
  });
  it('əlaqəsiz mətni rədd edir', () => {
    expect(parseBankSms('Salam, bu gün görüşək')).toBeNull();
    expect(parseBankSms('Balans: 450.00 AZN')).toBeNull();
  });
  it('yazır, təkrarı keçir, geri alır', () => {
    const db = mem();
    db.prepare("INSERT INTO accounts (name) VALUES ('Kart')").run();
    const sms = 'Kart *1234 odenis 12.50 AZN BRAVO';
    const a = ingestSms(db, sms, NOW);
    expect(a && 'id' in a).toBe(true);
    expect(ingestSms(db, sms, new Date(NOW.getTime() + 30_000))).toEqual({ duplicate: true });
    expect((db.prepare('SELECT COUNT(*) c FROM transactions').get() as { c: number }).c).toBe(1);
    expect(undoLastSms(db)).toBe(true);
    expect((db.prepare('SELECT COUNT(*) c FROM transactions').get() as { c: number }).c).toBe(0);
  });
});

describe('aylıq analiz', () => {
  it('kafe artımını və qənaət imkanını tapır', () => {
    const db = mem();
    db.prepare("INSERT INTO accounts (name) VALUES ('Kart')").run();
    const cat = (db.prepare("SELECT id FROM categories WHERE name='Kafe' AND kind='expense'").get() as { id: number }).id;
    const add = (at: string, q: number) => db.prepare("INSERT INTO transactions (account_id, kind, amount_q, category_id, at) VALUES (1,'expense',?,?,?)").run(q, cat, at);
    add('2026-09-10T10:00:00Z', 10000); add('2026-10-10T10:00:00Z', 10000);
    add('2026-11-10T10:00:00Z', 10000); add('2026-12-05T10:00:00Z', 14000);
    const r = monthlyInsights(db, '2026-12');
    expect(r.insights.some((i) => i.text.includes('Kafe') && i.text.includes('40%'))).toBe(true);
  });
});
