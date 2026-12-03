import { describe, it, expect } from 'vitest';
import { makeApp } from './helpers.js';
import { openDb, migrate } from '../src/db/index.js';
import { addMonths, nextDueDate } from '../src/money/dates.js';
import { dueReminders, markSent } from '../src/telegram/reminders.js';
import { buildMorningReport } from '../src/telegram/report.js';
import { DEBT_CATEGORIES, DEBT_CATEGORY_LABELS, PAY_TYPE_LABELS } from '../src/debts.js';

const flat = (s: string) => s.replace(/[  ]/g, ' ');
const base = { person: 'Kapital Bank', direction: 'i_owe', principal_q: 1_200_00, due_date: '2026-12-31' };

describe('tarix hesabı', () => {
  it('addMonths ili keçir', () => {
    expect(addMonths('2026-11', 1)).toBe('2026-12');
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
  });
  it('ayın 31-i fevralda 28-ə düşür, martda yenə 31 olur (sürüşmə yoxdur)', () => {
    const feb = nextDueDate('2027-01-31', 'monthly', 31);
    expect(feb).toBe('2027-02-28');
    expect(nextDueDate(feb, 'monthly', 31)).toBe('2027-03-31');
  });
  it('illik: bir il sonra, 29 fevral kəbisəsiz ildə 28 fevral', () => {
    expect(nextDueDate('2027-06-15', 'yearly', 15)).toBe('2028-06-15');
    expect(nextDueDate('2028-02-29', 'yearly', 29)).toBe('2029-02-28');
  });
  it('birdəfəlik dəyişmir; son tarixdən sonraya keçmir', () => {
    expect(nextDueDate('2026-12-10', 'once', 10)).toBe('2026-12-10');
    expect(nextDueDate('2026-12-10', 'monthly', 10, '2026-12-25')).toBe('2026-12-25');
    expect(nextDueDate('2026-12-25', 'monthly', 25, '2026-12-25')).toBe('2026-12-25');
  });
});

describe('borc: kateqoriya və ödəniş növü', () => {
  it('doqquz kateqoriya və üç ödəniş növü Azərbaycan dilində adlanır', () => {
    expect(DEBT_CATEGORIES).toHaveLength(9);
    for (const c of ['bank', 'lombard', 'leasing', 'friend', 'home']) expect(DEBT_CATEGORIES).toContain(c);
    expect(DEBT_CATEGORY_LABELS.leasing).toBe('Lizinq');
    expect(Object.values(PAY_TYPE_LABELS)).toEqual(['Aylıq', 'İllik', 'Birdəfəlik']);
  });
  it('kateqoriya və növ saxlanır; verilməsə «Digər» və «Birdəfəlik»', async () => {
    const { call } = await makeApp();
    const a = (await call('POST', '/api/debts', { ...base, category: 'lombard', pay_type: 'monthly', installment_q: 100_00, rate_pct: 18.5 })).json();
    expect(a).toMatchObject({ category: 'lombard', pay_type: 'monthly', installment_q: 10000, rate_pct: 18.5, due_day: 31 });
    const b = (await call('POST', '/api/debts', base)).json();
    expect(b).toMatchObject({ category: 'other', pay_type: 'once' });
  });
  it('yanlış kateqoriya və ya növ rədd olunur', async () => {
    const { call } = await makeApp();
    expect((await call('POST', '/api/debts', { ...base, category: 'casino' })).statusCode).toBe(400);
    expect((await call('POST', '/api/debts', { ...base, pay_type: 'weekly' })).statusCode).toBe(400);
  });
  it('hər borcun ödəniş müddəti (tarixi) məcburidir və real tarix olmalıdır', async () => {
    const { call } = await makeApp();
    const { due_date: _omit, ...noDate } = base;
    expect((await call('POST', '/api/debts', noDate)).statusCode).toBe(400);
    expect((await call('POST', '/api/debts', { ...base, due_date: null })).statusCode).toBe(400);
    expect((await call('POST', '/api/debts', { ...base, due_date: '2026-02-30' })).statusCode).toBe(400);
    const id = (await call('POST', '/api/debts', base)).json().id;
    expect((await call('PATCH', `/api/debts/${id}`, { due_date: null })).statusCode).toBe(400);
  });
  it('aylıq və illik borcda ödəniş məbləği məcburidir; məbləğ borcdan çox ola bilməz; son tarix əvvəl ola bilməz', async () => {
    const { call } = await makeApp();
    const r = await call('POST', '/api/debts', { ...base, pay_type: 'monthly' });
    expect(r.statusCode).toBe(400);
    expect(r.json()).toEqual({ error: 'INSTALLMENT_REQUIRED' });
    expect((await call('POST', '/api/debts', { ...base, pay_type: 'yearly', installment_q: 2_000_00 })).json()).toEqual({ error: 'INSTALLMENT_TOO_BIG' });
    expect((await call('POST', '/api/debts', { ...base, end_date: '2026-12-01' })).json()).toEqual({ error: 'END_BEFORE_DUE' });
  });
  it('dəyişdirəndə də qaydalar yoxlanır və tarix dəyişəndə ayın günü yenilənir', async () => {
    const { call } = await makeApp();
    const id = (await call('POST', '/api/debts', base)).json().id;
    expect((await call('PATCH', `/api/debts/${id}`, { pay_type: 'monthly' })).json()).toEqual({ error: 'INSTALLMENT_REQUIRED' });
    const ok = await call('PATCH', `/api/debts/${id}`, { pay_type: 'monthly', installment_q: 100_00, due_date: '2027-01-15' });
    expect(ok.json()).toMatchObject({ pay_type: 'monthly', due_date: '2027-01-15', due_day: 15 });
  });
});

describe('ödəniş növbəti tarixi irəli çəkir', () => {
  async function setup(extra: Record<string, unknown>) {
    const m = await makeApp();
    const acc = (await m.call('POST', '/api/accounts', { name: 'Nağd', opening_balance_q: 10_000_00 })).json().id as number;
    const debt = (await m.call('POST', '/api/debts', { ...base, due_date: '2027-01-31', ...extra })).json().id as number;
    const pay = (amount_q: number) => m.call('POST', `/api/debts/${debt}/payments`, { amount_q, account_id: acc, at: '2027-01-30T08:00:00Z' });
    const get = async () => (await m.call('GET', '/api/debts')).json().find((d: { id: number }) => d.id === debt) as { due_date: string; remaining_q: number };
    return { ...m, pay, get };
  }
  it('aylıq: tam taksit → bir ay sonra, ayın günü qaçmır', async () => {
    const s = await setup({ pay_type: 'monthly', installment_q: 100_00 });
    await s.pay(100_00);
    expect((await s.get()).due_date).toBe('2027-02-28');
    await s.pay(100_00);
    expect((await s.get()).due_date).toBe('2027-03-31');
  });
  it('illik: tam ödəniş → bir il sonra', async () => {
    const s = await setup({ pay_type: 'yearly', installment_q: 400_00, due_date: '2027-06-15' });
    await s.pay(400_00);
    expect((await s.get()).due_date).toBe('2028-06-15');
  });
  it('taksitdən az ödəniş tarixi dəyişmir; birdəfəlik də dəyişmir', async () => {
    const s = await setup({ pay_type: 'monthly', installment_q: 100_00 });
    await s.pay(40_00);
    expect((await s.get()).due_date).toBe('2027-01-31');
    const o = await setup({ pay_type: 'once' });
    await o.pay(100_00);
    expect((await o.get()).due_date).toBe('2027-01-31');
  });
  it('borc tam bağlananda tarix irəli çəkilmir', async () => {
    const s = await setup({ pay_type: 'monthly', installment_q: 1_200_00 });
    await s.pay(1_200_00);
    const d = await s.get();
    expect(d.remaining_q).toBe(0);
    expect(d.due_date).toBe('2027-01-31');
  });
  it('son tarixdən sonraya keçmir', async () => {
    const s = await setup({ pay_type: 'monthly', installment_q: 100_00, end_date: '2027-02-10' });
    await s.pay(100_00);
    expect((await s.get()).due_date).toBe('2027-02-10');
  });
});

describe('ödənişdən 1 gün əvvəl xatırlatma', () => {
  function db() { const d = openDb(':memory:'); migrate(d); return d; }
  const insert = (d: ReturnType<typeof db>, o: Record<string, unknown> = {}) => {
    const r = { person: 'Kapital Bank', direction: 'i_owe', principal_q: 120000, due_date: '2026-12-11', category: 'bank', pay_type: 'monthly', installment_q: 10000, ...o };
    d.prepare('INSERT INTO debts(person, direction, principal_q, due_date, category, pay_type, installment_q) VALUES(?,?,?,?,?,?,?)')
      .run(r.person, r.direction, r.principal_q, r.due_date, r.category, r.pay_type, r.installment_q);
  };
  it('ödənişdən bir gün əvvəl Bakı vaxtı ilə 09:00-da gəlir, ondan əvvəl gəlmir', () => {
    const d = db(); insert(d);
    expect(dueReminders(d, new Date('2026-12-10T04:59:00Z'))).toHaveLength(0); // 08:59 Bakı
    const r = dueReminders(d, new Date('2026-12-10T05:00:00Z'));          // 09:00 Bakı
    expect(r).toHaveLength(1);
    const t = flat(r[0].text);
    expect(t).toContain('Sabah ödəniş günüdür: Kapital Bank');
    expect(t).toContain('100 ₼');
    expect(t).toContain('Bank krediti · Aylıq');
  });
  it('gün ərzində təkrarlanmır; ödəniş günü hələ gəlməyibsə «Bu gün» deyir; gün keçəndən sonra susur', () => {
    const d = db(); insert(d);
    const [first] = dueReminders(d, new Date('2026-12-10T05:00:00Z'));
    markSent(d, first.key);
    expect(dueReminders(d, new Date('2026-12-10T12:00:00Z'))).toHaveLength(0);
    const late = db(); insert(late);
    expect(flat(dueReminders(late, new Date('2026-12-11T06:00:00Z'))[0].text)).toContain('Bu gün ödəniş günüdür');
    expect(dueReminders(late, new Date('2026-12-11T20:00:00Z'))).toHaveLength(0); // 00:00 Bakı, gün bitib
  });
  it('tarix növbəti dövrə keçəndə yeni xatırlatma yaranır', () => {
    const d = db(); insert(d);
    markSent(d, dueReminders(d, new Date('2026-12-10T05:00:00Z'))[0].key);
    d.prepare("UPDATE debts SET due_date = '2027-01-11'").run();
    expect(dueReminders(d, new Date('2027-01-10T05:00:00Z'))).toHaveLength(1);
  });
  it('ödənilmiş borc üçün xatırlatma yoxdur; mənə borclu olan üçün ayrı mətn', () => {
    const d = db(); insert(d, { principal_q: 10000 });
    d.prepare("INSERT INTO debt_payments(debt_id, amount_q, at) VALUES(1, 10000, '2026-12-01T10:00:00.000Z')").run();
    expect(dueReminders(d, new Date('2026-12-10T05:00:00Z'))).toHaveLength(0);
    const e = db(); insert(e, { direction: 'owed_to_me', person: 'Tural', category: 'friend', pay_type: 'once', installment_q: null, principal_q: 45000 });
    const t = flat(dueReminders(e, new Date('2026-12-10T05:00:00Z'))[0].text);
    expect(t).toContain('Sabah Tural sizə ödəniş etməlidir');
    expect(t).toContain('450 ₼');
    expect(t).toContain('Dost · Birdəfəlik');
  });
  it('kommunal ödəniş üçün də bir gün əvvəl', () => {
    const d = db();
    d.prepare("INSERT INTO bills(service, amount_q, due_date) VALUES('İşıq', 4550, '2026-12-11')").run();
    d.prepare("INSERT INTO bills(service, amount_q, due_date, status) VALUES('Su', 1000, '2026-12-11', 'paid')").run();
    const r = dueReminders(d, new Date('2026-12-10T05:00:00Z'));
    expect(r).toHaveLength(1);
    expect(flat(r[0].text)).toContain('Sabah kommunal ödəniş günüdür: İşıq');
  });
  it('səhər hesabatında borc sətri kateqoriya, növ və ödəniləcək məbləği göstərir', () => {
    const d = db(); insert(d);
    const t = flat(buildMorningReport(d, new Date('2026-12-10T04:30:00Z')));
    expect(t).toMatch(/Borcum · Kapital Bank: 100 ₼ · sabah · Bank krediti, aylıq/);
  });
});

describe('ümumi məbləği olmayan davamlı öhdəlik', () => {
  const rent = { person: 'Mənzil icarəsi', direction: 'i_owe', category: 'other', pay_type: 'monthly', installment_q: 500_00, due_date: '2027-01-05' };

  it('ümumi məbləğ olmadan yaradılır; qalıq yoxdur, hər ödənişin məbləği var', async () => {
    const { call } = await makeApp();
    const r = await call('POST', '/api/debts', rent);
    expect(r.statusCode).toBe(201);
    expect(r.json()).toMatchObject({ principal_q: null, remaining_q: null, installment_q: 50000, pay_type: 'monthly' });
  });
  it('ümumi məbləğ də, aylıq/illik də yoxdursa rədd olunur; aylıq olub taksit yoxdursa da', async () => {
    const { call } = await makeApp();
    const noTotalOnce = await call('POST', '/api/debts', { ...rent, pay_type: 'once' });
    expect(noTotalOnce.json()).toEqual({ error: 'PRINCIPAL_OR_RECURRING' });
    const { installment_q: _i, ...noInst } = rent;
    expect((await call('POST', '/api/debts', noInst)).json()).toEqual({ error: 'INSTALLMENT_REQUIRED' });
  });
  it('ümumi məbləği sonradan boşaltmaq və yazmaq olur', async () => {
    const { call } = await makeApp();
    const id = (await call('POST', '/api/debts', { ...rent, principal_q: 6000_00 })).json().id;
    expect((await call('PATCH', `/api/debts/${id}`, { principal_q: null })).json()).toMatchObject({ principal_q: null, remaining_q: null });
    expect((await call('PATCH', `/api/debts/${id}`, { principal_q: 6000_00 })).json()).toMatchObject({ principal_q: 600000, remaining_q: 600000 });
  });
  it('ödəniş həddsizdir (artıq ödəniş xətası yoxdur), hər tam taksit tarixi bir ay irəli çəkir, heç vaxt bağlanmır', async () => {
    const { call } = await makeApp();
    const acc = (await call('POST', '/api/accounts', { name: 'Nağd', opening_balance_q: 100_000_00 })).json().id;
    const id = (await call('POST', '/api/debts', rent)).json().id;
    const pay = (a: number) => call('POST', `/api/debts/${id}/payments`, { amount_q: a, account_id: acc, at: '2027-01-04T08:00:00Z' });
    expect((await pay(500_00)).statusCode).toBe(201);
    expect((await pay(500_00)).statusCode).toBe(201);
    const d = (await call('GET', '/api/debts')).json()[0];
    expect(d).toMatchObject({ due_date: '2027-03-05', paid_q: 100000, remaining_q: null });
    expect((await pay(200_00)).statusCode).toBe(201); // taksitdən az: tarix dəyişmir
    expect((await call('GET', '/api/debts')).json()[0].due_date).toBe('2027-03-05');
  });
  it('xatırlatma və hesabat məbləği taksitdən götürür; ödənilmiş sayılmır', () => {
    const d = openDb(':memory:'); migrate(d);
    d.prepare("INSERT INTO debts(person, direction, principal_q, due_date, category, pay_type, installment_q) VALUES('İcarə','i_owe',NULL,'2026-12-11','other','monthly',50000)").run();
    const r = dueReminders(d, new Date('2026-12-10T05:00:00Z'));
    expect(r).toHaveLength(1);
    expect(flat(r[0].text)).toContain('500 ₼');
    expect(flat(buildMorningReport(d, new Date('2026-12-10T04:30:00Z')))).toMatch(/Borcum · İcarə: 500 ₼ · sabah/);
  });
});

describe('miqrasiya 004: mövcud borclar və ödənişlər qorunur', () => {
  it('köhnə sxemdəki borc, ödəniş və aralarındakı bağ dəyişməz qalır; sonra məbləğsiz öhdəlik yaratmaq olur', () => {
    const d = openDb(':memory:');
    migrate(d, 3);
    d.prepare("INSERT INTO accounts(name) VALUES('Nağd')").run();
    d.prepare("INSERT INTO debts(person, direction, principal_q, due_date, category, pay_type, installment_q, due_day) VALUES('Bank','i_owe',120000,'2026-12-31','bank','monthly',10000,31)").run();
    d.prepare("INSERT INTO debt_payments(debt_id, amount_q, at, account_id) VALUES(1, 10000, '2026-12-01T10:00:00.000Z', 1)").run();
    d.prepare("INSERT INTO debt_payments(debt_id, amount_q, at, account_id) VALUES(1, 10000, '2026-12-02T10:00:00.000Z', 1)").run();

    migrate(d);

    expect(d.prepare('SELECT person, principal_q, category, pay_type, installment_q, due_day FROM debts').all())
      .toEqual([{ person: 'Bank', principal_q: 120000, category: 'bank', pay_type: 'monthly', installment_q: 10000, due_day: 31 }]);
    expect(d.prepare('SELECT COUNT(*) n FROM debt_payments WHERE debt_id = 1').get()).toEqual({ n: 2 });
    expect(d.pragma('foreign_key_check')).toEqual([]);
    expect(d.pragma('foreign_keys', { simple: true })).toBe(1); // yenidən işə salınıb

    d.prepare("INSERT INTO debts(person, direction, principal_q, due_date, pay_type, installment_q) VALUES('İcarə','i_owe',NULL,'2027-01-05','monthly',50000)").run();
    expect(() => d.prepare("INSERT INTO debts(person, direction, principal_q) VALUES('X','i_owe',0)").run()).toThrow(); // CHECK qalır
    // xarici açar yenə işləyir: borc silinəndə ödənişləri də silinir, mövcud olmayan borca ödəniş yazılmır
    expect(() => d.prepare("INSERT INTO debt_payments(debt_id, amount_q, at) VALUES(999, 100, '2026-12-01T10:00:00.000Z')").run()).toThrow();
    d.prepare('DELETE FROM debts WHERE id = 1').run();
    expect(d.prepare('SELECT COUNT(*) n FROM debt_payments').get()).toEqual({ n: 0 });
  });
});
