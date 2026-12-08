/* eslint-disable @typescript-eslint/no-explicit-any */
import { api } from './api.js';
import { formatAmount } from '../../src/money/amount.js';
import { bakuDay } from '../../src/money/dates.js';
import { fmtDateTime, fmtDay, bakuToday, bakuNowLocal, isoToBakuLocal as bakuLocal, qToInput } from './time.js';
import { scanReceiptToForm } from './receipt.js';
import { crudForm, pillFor, sum, withBlank } from './specs-common.js';
import { DEBT_CATEGORIES, DEBT_CATEGORY_LABELS, PAY_TYPES, PAY_TYPE_LABELS, categoryLabel, payTypeLabel } from '../../src/debts.js';
import type { ActionDef, Field, Opt, Pill, Spec } from './types.js';
import { parseGoalText } from '../../src/finance/goalparse.js';

const GOAL_PILL: Record<string, Pill | undefined> = { done: ['Tamamlandı', 'done'], late: ['Gecikir', 'late'], behind: ['Geridəsiniz', 'late'], ok: ['Yolundadır', 'wait'] };
const fullDay = (day: string): string => `${fmtDay(day)} ${day.slice(0, 4)}`;
const month = () => bakuToday().slice(0, 7);
const KIND: Record<string, string> = { cash: 'Nağd', card: 'Kart', savings: 'Əmanət', credit: 'Kredit kartı' };
const accOpts = (d: any): Opt[] => d.accounts.map((a: any) => [String(a.id), a.name] as Opt);
const catOpts = (kind: 'income' | 'expense') => (d: any): Opt[] => withBlank(d.categories.filter((c: any) => c.kind === kind).map((c: any) => [String(c.id), c.name] as Opt));
const accName = (d: any, id: number) => d.accounts.find((a: any) => a.id === id)?.name ?? '';
const loadBase = async () => {
  const [accounts, categories, projects, contacts] = await Promise.all([api<any[]>('GET', '/accounts'), api<any[]>('GET', '/categories'), api<any[]>('GET', '/projects'), api<any[]>('GET', '/contacts')]);
  return { accounts, categories, projects, contacts };
};
const firstAccount = (d: any) => String(d.accounts[0]?.id ?? '');

/** Borcun qalığı: ümumi məbləği olmayan öhdəlikdə yoxdur (null), cəmlərə 0 kimi daxil olur. */
const left = (x: any): number => x.remaining_q ?? 0;
const isOpen = (x: any): boolean => x.remaining_q === null || x.remaining_q > 0;
/** Növbəti ödənişin məbləği: taksit, qalıqdan çox olmamaqla. */
const nextPay = (x: any): number => (x.remaining_q === null ? (x.installment_q ?? 0) : Math.min(x.installment_q ?? x.remaining_q, x.remaining_q));

const accountField = (): Field => ({ key: 'account_id', label: 'Hesab', kind: 'ref', required: true, options: accOpts });

function txSpec(kind: 'income' | 'expense'): Spec {
  const income = kind === 'income';
  const fields: Field[] = [
    { key: 'note', label: income ? 'Mənbə' : 'Nəyə', kind: 'text', required: true },
    { key: 'amount_q', label: 'Məbləğ, ₼', kind: 'money', required: true },
    { key: 'category_id', label: 'Kateqoriya', kind: 'ref', options: catOpts(kind) },
    accountField(),
    { key: 'project_id', label: 'Layihə', kind: 'ref', options: (d: any): Opt[] => withBlank((d.projects ?? []).filter((p: any) => p.status !== 'done').map((p: any) => [String(p.id), p.name] as Opt)) },
    { key: 'at', label: 'Tarix və saat', kind: 'datetime', required: true },
    ...(income ? [{ key: 'contact_id', label: 'Müştəri', kind: 'ref', options: (d: any): Opt[] => withBlank((d.contacts ?? []).map((c: any) => [String(c.id), c.name] as Opt)) } as Field] : []),
  ];
  const sign = income ? '+' : '−';
  return {
    id: income ? 'gelirler' : 'xercler', parent: 'maliyye', title: income ? 'Gəlirlər' : 'Xərclər', addLabel: income ? 'Yeni gəlir' : 'Yeni xərc',
    load: async () => ({ ...(await loadBase()), txs: await api<any[]>('GET', `/transactions?kind=${kind}`) }),
    homeText: (d) => `Bu ay ${formatAmount(sum(d.txs.filter((t: any) => t.status === 'done' && bakuDay(t.at).slice(0, 7) === month()).map((t: any) => t.amount_q)))}`,
    tiles: (d) => {
      const done = d.txs.filter((t: any) => t.status === 'done');
      const m = sum(done.filter((t: any) => bakuDay(t.at).slice(0, 7) === month()).map((t: any) => t.amount_q));
      if (income) return [{ k: 'Bu ay', v: formatAmount(m) }, { k: 'Gözlənilən', v: formatAmount(sum(d.txs.filter((t: any) => t.status === 'expected').map((t: any) => t.amount_q))) }];
      const day = Number(bakuToday().slice(8));
      return [
        { k: 'Bu ay', v: formatAmount(m) },
        { k: 'Bu gün', v: formatAmount(sum(done.filter((t: any) => bakuDay(t.at) === bakuToday()).map((t: any) => t.amount_q))) },
        { k: 'Gündəlik orta', v: formatAmount(Math.round(m / day)) },
      ];
    },
    chips: undefined,
    topActions: income ? undefined : [{ label: 'Qəbz şəkli', fields: [], run: async () => {}, prefill: (d) => scanReceiptToForm(d) }],
    rows: (d, chip) => d.txs.filter((t: any) => !chip || String(t.category_id) === chip || (chip === 'expected' && t.status === 'expected')).map((t: any) => ({
      item: t, title: t.note || t.category_name || (income ? 'Gəlir' : 'Xərc'),
      meta: [fmtDateTime(t.at), t.category_name, t.project_name && `Layihə: ${t.project_name}`, t.contact_name && `Müştəri: ${t.contact_name}`, accName(d, t.account_id)].filter(Boolean).join(' · '),
      amount: `${sign}${formatAmount(t.amount_q)}`,
      pill: t.status === 'expected' ? (['Gözlənilir', 'wait'] as const) : undefined,
    })),
    form: {
      title: (item) => (item ? (income ? 'Gəliri düzəlt' : 'Xərci düzəlt') : income ? 'Yeni gəlir' : 'Yeni xərc'),
      fields,
      initial: (item, d): Record<string, string> => item ? { note: item.note ?? '', amount_q: qToInput(item.amount_q), category_id: String(item.category_id ?? ''), project_id: String(item.project_id ?? ''), contact_id: String(item.contact_id ?? ''), account_id: String(item.account_id), at: bakuLocal(item.at) } : { account_id: firstAccount(d), at: bakuNowLocal() },
      submit: async (values, item) => {
        if (item) await api('PATCH', `/transactions/${item.id}`, values);
        else await api('POST', '/transactions', { ...values, kind });
      },
      remove: async (item) => { await api('DELETE', `/transactions/${item.id}`); },
    },
  };
}

const transferAction: ActionDef = {
  label: 'Köçürmə',
  fields: [
    { key: 'from', label: 'Haradan', kind: 'ref', required: true, options: accOpts },
    { key: 'to', label: 'Hara', kind: 'ref', required: true, options: accOpts },
    { key: 'amount_q', label: 'Məbləğ, ₼', kind: 'money', required: true },
    { key: 'at', label: 'Tarix və saat', kind: 'datetime', required: true },
  ],
  initial: (_i, d) => ({ from: String(d.accounts[0]?.id ?? ''), to: String(d.accounts[1]?.id ?? d.accounts[0]?.id ?? ''), at: bakuNowLocal() }),
  run: async (v) => { await api('POST', '/transfers', v); },
};

export const financeSpecs: Spec[] = [
  {
    id: 'hesablar', parent: 'maliyye', title: 'Hesablar və qalıqlar', addLabel: 'Yeni hesab',
    load: () => loadBase(),
    homeText: (d) => `${formatAmount(sum(d.accounts.map((a: any) => a.balance_q)))} cəmi`,
    tiles: (d) => [
      { k: 'Cəmi qalıq', v: formatAmount(sum(d.accounts.map((a: any) => a.balance_q))) },
      { k: 'Nağd', v: formatAmount(sum(d.accounts.filter((a: any) => a.kind === 'cash').map((a: any) => a.balance_q))) },
      { k: 'Kartlarda', v: formatAmount(sum(d.accounts.filter((a: any) => a.kind === 'card').map((a: any) => a.balance_q))) },
    ],
    rows: (d) => d.accounts.map((a: any) => ({ item: a, title: a.name, meta: KIND[a.kind] ?? a.kind, amount: formatAmount(a.balance_q), late: a.balance_q < 0 })),
    form: crudForm('/accounts', [
      { key: 'name', label: 'Hesab adı', kind: 'text', required: true },
      { key: 'kind', label: 'Növ', kind: 'select', options: Object.entries(KIND) as Opt[] },
      { key: 'opening_balance_q', label: 'Başlanğıc qalıq, ₼', kind: 'money', allowZero: true },
    ], 'Yeni hesab', 'Hesabı düzəlt'),
    topActions: [transferAction],
  },
  txSpec('income'),
  txSpec('expense'),
  {
    id: 'borclar', parent: 'maliyye', title: 'Borclar', addLabel: 'Yeni borc',
    load: async () => ({ ...(await loadBase()), debts: await api<any[]>('GET', '/debts') }),
    homeText: (d) => `Mən ${formatAmount(sum(d.debts.filter((x: any) => x.direction === 'i_owe').map(left)))} borcluyam`,
    tiles: (d) => {
      const open = d.debts.filter((x: any) => x.direction === 'i_owe' && isOpen(x));
      // aylıq yük: aylıq taksitlər + illik taksitlərin on ikidə biri (ümumi məbləği olmayan öhdəliklər də daxildir)
      const load = sum(open.map((x: any) => {
        const pay = nextPay(x);
        return x.pay_type === 'monthly' ? pay : x.pay_type === 'yearly' ? Math.round(pay / 12) : 0;
      }));
      return [
        { k: 'Mənim borcum', v: formatAmount(sum(open.map(left))), alert: open.length > 0 },
        { k: 'Mənə borclular', v: formatAmount(sum(d.debts.filter((x: any) => x.direction === 'owed_to_me').map(left))) },
        { k: 'Aylıq yük', v: formatAmount(load) },
      ];
    },
    chips: [
      { id: '', label: 'Hamısı' }, { id: 'i_owe', label: 'Borcum' }, { id: 'owed_to_me', label: 'Mənə borclular' },
      ...DEBT_CATEGORIES.map((c) => ({ id: `cat:${c}`, label: DEBT_CATEGORY_LABELS[c] })),
    ],
    rows: (d, chip) => d.debts
      .filter((x: any) => !chip || (chip.startsWith('cat:') ? x.category === chip.slice(4) : x.direction === chip))
      .map((x: any) => {
        const open = isOpen(x);
        const ongoing = x.remaining_q === null; // ümumi məbləği olmayan davamlı öhdəlik
        const days = x.due_date ? Math.round((Date.parse(`${x.due_date}T00:00:00Z`) - Date.parse(`${bakuToday()}T00:00:00Z`)) / 86_400_000) : null;
        const late = open && days !== null && days < 0;
        // Aylıq/illik öhdəlik bu dövrdə ödənilib və növbəti tarix artıq gələn dövrdədir
        const span = x.pay_type === 'yearly' ? 4 : 7;
        const paidNow = open && x.pay_type !== 'once' && !!x.last_paid_at && x.last_paid_at.slice(0, span) === bakuToday().slice(0, span) && !!x.due_date && x.due_date.slice(0, span) > bakuToday().slice(0, span);
        const near = open && days !== null && days >= 0 && days <= 1;
        const pay = !ongoing && x.pay_type !== 'once' && x.installment_q ? `hər dəfə ${formatAmount(x.installment_q)}` : null;
        return {
          item: x, title: x.person,
          meta: [
            ongoing ? 'Davamlı öhdəlik' : null,
            `${categoryLabel(x.category)} · ${payTypeLabel(x.pay_type)}`,
            x.direction === 'i_owe' ? 'Mən borcluyam' : 'Mənə borcludur',
            pay,
            open && x.due_date && `${x.pay_type === 'once' ? 'Ödəniş tarixi' : 'Növbəti ödəniş'}: ${fmtDay(x.due_date)}`,
            x.end_date && `Son ödəniş: ${fmtDay(x.end_date)}`,
            x.last_paid_at && `Ödənilib: ${fmtDay(x.last_paid_at)}`,
            x.rate_pct != null && `Faiz: ${x.rate_pct}%`,
            x.plan_note,
          ].filter(Boolean).join(' · '),
          amount: ongoing ? `${formatAmount(x.installment_q)} / ${x.pay_type === 'yearly' ? 'il' : 'ay'}` : formatAmount(x.remaining_q), late: x.direction === 'i_owe' && late,
          pill: !open ? (['Bağlanıb', 'done'] as const) : late ? (['Gecikib', 'late'] as const) : paidNow ? ([x.pay_type === 'yearly' ? 'Bu il ödənilib' : 'Bu ay ödənilib', 'done'] as const) : near ? ([days === 0 ? 'Bu gün' : 'Sabah', 'wait'] as const) : undefined,
        };
      }),
    form: {
      ...crudForm('/debts', [
      { key: 'person', label: 'Kimə / hansı qurum', kind: 'text', required: true, placeholder: 'məs. Kapital Bank, Elçin' },
      { key: 'category', label: 'Kateqoriya', kind: 'select', options: DEBT_CATEGORIES.map((c) => [c, DEBT_CATEGORY_LABELS[c]] as Opt) },
      { key: 'direction', label: 'İstiqamət', kind: 'select', options: [['i_owe', 'Mən borcluyam'], ['owed_to_me', 'Mənə borcludur']] },
      { key: 'principal_q', label: 'Ümumi məbləğ, ₼', kind: 'money', placeholder: 'bütöv məbləğ yoxdursa boş buraxın' },
      { key: 'pay_type', label: 'Ödəniş növü', kind: 'select', options: PAY_TYPES.map((p) => [p, PAY_TYPE_LABELS[p]] as Opt) },
      { key: 'installment_q', label: 'Hər ödənişin məbləği, ₼', kind: 'money', placeholder: 'aylıq və illik üçün məcburidir' },
      { key: 'due_date', label: 'Növbəti ödəniş tarixi (1 gün əvvəl xatırladılır)', kind: 'date', required: true },
      { key: 'end_date', label: 'Son ödəniş tarixi', kind: 'date' },
      { key: 'rate_pct', label: 'İllik faiz, %', kind: 'decimal' },
      { key: 'plan_note', label: 'Qeyd', kind: 'text' },
    ], 'Yeni borc', 'Borcu düzəlt'),
      initial: (item): Record<string, string> => (item ? {} : { category: 'bank', direction: 'i_owe', pay_type: 'monthly' }),
    },
    actions: (item) => isOpen(item) ? [{
      label: item.pay_type === 'monthly' ? 'Bu ay ödənildi' : item.pay_type === 'yearly' ? 'Bu il ödənildi' : 'Ödənildi',
      fields: [
        { key: 'account_id', label: 'Hansı hesabdan çıxsın? (boş qalsa, yalnız ödənilmiş kimi işarələnir)', kind: 'ref', options: (d: any) => withBlank(accOpts(d)) },
        { key: 'at', label: 'Nə vaxt ödəmisiniz', kind: 'datetime', required: true },
      ],
      initial: () => ({ account_id: '', at: bakuNowLocal() }),
      run: async (v) => { await api('POST', `/debts/${item.id}/mark-paid`, v); },
    }, {
      label: 'Ödəniş yaz',
      fields: [
        { key: 'amount_q', label: 'Məbləğ, ₼', kind: 'money', required: true },
        accountField(),
        { key: 'at', label: 'Tarix və saat', kind: 'datetime', required: true },
      ],
      initial: (_i, d) => ({ account_id: firstAccount(d), at: bakuNowLocal(), amount_q: qToInput(nextPay(item)) }),
      run: async (v) => { await api('POST', `/debts/${item.id}/payments`, v); },
    }] : [],
  },
  {
    id: 'kommunal', parent: 'maliyye', title: 'Kommunal ödənişlər', addLabel: 'Yeni ödəniş',
    load: async () => ({ ...(await loadBase()), bills: await api<any[]>('GET', '/bills') }),
    homeText: (d) => `${d.bills.filter((b: any) => b.status !== 'paid').length} ödəniş gözləyir`,
    tiles: (d) => [
      { k: 'Cəmi', v: formatAmount(sum(d.bills.map((b: any) => b.amount_q))) },
      { k: 'Gözləyən', v: formatAmount(sum(d.bills.filter((b: any) => b.status !== 'paid').map((b: any) => b.amount_q))) },
      { k: 'Ödənilib', v: formatAmount(sum(d.bills.filter((b: any) => b.status === 'paid').map((b: any) => b.amount_q))) },
    ],
    rows: (d) => d.bills.map((b: any) => {
      const late = b.status !== 'paid' && (b.status === 'late' || (b.due_date && b.due_date < bakuToday()));
      return {
        item: b, title: b.service,
        meta: [b.due_date && `Son tarix: ${fmtDay(b.due_date)}`, b.meter_reading && `Sayğac: ${b.meter_reading}`].filter(Boolean).join(' · '),
        amount: formatAmount(b.amount_q),
        pill: late ? (['Gecikib', 'late'] as const) : pillFor({ waiting: ['Gözləyir', 'wait'], paid: ['Ödənilib', 'done'] }, b.status),
      };
    }),
    form: crudForm('/bills', [
      { key: 'service', label: 'Xidmət', kind: 'select', required: true, options: ['İşıq', 'Qaz', 'Su', 'İnternet', 'Mobil', 'Mənzil xidməti'].map((x) => [x, x] as Opt) },
      { key: 'amount_q', label: 'Məbləğ, ₼', kind: 'money', required: true },
      { key: 'due_date', label: 'Ödəniş tarixi (1 gün əvvəl xatırladılır)', kind: 'date', required: true },
      { key: 'meter_reading', label: 'Sayğac göstəricisi', kind: 'text' },
    ], 'Yeni ödəniş', 'Ödənişi düzəlt'),
    actions: (item) => item.status === 'paid' ? [] : [{
      label: 'Ödə',
      fields: [accountField(), { key: 'at', label: 'Tarix və saat', kind: 'datetime', required: true }],
      initial: (_i, d) => ({ account_id: firstAccount(d), at: bakuNowLocal() }),
      run: async (v) => { await api('POST', `/bills/${item.id}/pay`, v); },
    }],
  },
  {
    id: 'daimi', parent: 'maliyye', title: 'Daimi ödənişlər', addLabel: 'Yeni daimi ödəniş',
    load: async () => ({ ...(await loadBase()), recurring: await api<any[]>('GET', '/recurring') }),
    homeText: (d) => `Ayda ${formatAmount(sum(d.recurring.map((r: any) => r.amount_q)))}`,
    tiles: (d) => [
      { k: 'Aylıq cəmi', v: formatAmount(sum(d.recurring.map((r: any) => r.amount_q))) },
      { k: 'İllik cəmi', v: formatAmount(sum(d.recurring.map((r: any) => r.amount_q)) * 12) },
    ],
    rows: (d) => d.recurring.map((r: any) => ({
      item: r, title: r.name, meta: [`Hər ayın ${r.day_of_month}-i`, accName(d, r.account_id), r.ends_on && `Bitir: ${fmtDay(r.ends_on)}`].filter(Boolean).join(' · '),
      amount: formatAmount(r.amount_q),
    })),
    form: crudForm('/recurring', [
      { key: 'name', label: 'Ad', kind: 'text', required: true },
      { key: 'amount_q', label: 'Məbləğ, ₼', kind: 'money', required: true },
      { key: 'day_of_month', label: 'Hər ayın neçəsi (1–31)', kind: 'int', required: true },
      { ...accountField(), required: true },
      { key: 'category_id', label: 'Kateqoriya', kind: 'ref', options: catOpts('expense') },
      { key: 'ends_on', label: 'Bitmə tarixi', kind: 'date' },
    ], 'Yeni daimi ödəniş', 'Daimi ödənişi düzəlt'),
    topActions: [{
      label: 'Bu ayı yarat', fields: [], run: async () => { await api('POST', '/recurring/run'); },
    }],
  },
  {
    id: 'budce', parent: 'maliyye', title: 'Büdcə', addLabel: 'Limit təyin et',
    load: async () => ({ ...(await loadBase()), budgets: await api<any[]>('GET', `/budgets?month=${month()}`) }),
    homeText: (d) => { const l = sum(d.budgets.map((b: any) => b.limit_q)); return l ? `${Math.round((sum(d.budgets.map((b: any) => b.spent_q)) / l) * 100)}% istifadə olunub` : 'Limit qoyulmayıb'; },
    tiles: (d) => {
      const l = sum(d.budgets.map((b: any) => b.limit_q)); const s = sum(d.budgets.map((b: any) => b.spent_q));
      return [{ k: 'Plan', v: formatAmount(l) }, { k: 'Xərclənib', v: formatAmount(s) }, { k: 'Qalıb', v: formatAmount(l - s), alert: l - s < 0 }];
    },
    rows: (d) => d.budgets.map((b: any) => ({
      item: b, title: b.name, meta: `Limit ${formatAmount(b.limit_q)}`, amount: formatAmount(b.spent_q), late: b.over, bar: { pct: b.pct, over: b.over },
    })),
    form: {
      title: (item) => (item ? 'Limiti düzəlt' : 'Limit təyin et'),
      fields: [
        { key: 'category_id', label: 'Kateqoriya', kind: 'ref', required: true, options: (d) => d.categories.filter((c: any) => c.kind === 'expense').map((c: any) => [String(c.id), c.name] as Opt) },
        { key: 'limit_q', label: 'Aylıq limit, ₼', kind: 'money', required: true },
      ],
      initial: (item): Record<string, string> => (item ? { category_id: String(item.category_id), limit_q: qToInput(item.limit_q) } : {}),
      submit: async (v) => { await api('PUT', '/budgets', { month: month(), ...v }); },
    },
  },
  {
    id: 'yigim', parent: 'maliyye', title: 'Yığım hədəfləri', addLabel: 'Yeni hədəf',
    load: () => api<any[]>('GET', '/savings-goals'),
    homeText: (d: any[]) => `${d.length} hədəf`,
    tiles: (d: any[]) => [
      { k: 'Yığılıb', v: formatAmount(sum(d.map((g) => g.saved_q))) },
      { k: 'Hədəf', v: formatAmount(sum(d.map((g) => g.target_q))) },
      { k: 'Ayda lazım', v: formatAmount(sum(d.filter((g) => g.need_monthly_q && g.status !== 'late').map((g) => g.need_monthly_q))) },
    ],
    topActions: [{
      label: 'Tez yaz',
      fields: [{ key: 'text', label: 'Hədəfi bir cümlə ilə yazın', kind: 'text', required: true, placeholder: 'Noutbuk üçün 1500 ₼, avqusta qədər' }],
      run: async (v) => {
        const p = parseGoalText(String(v.text), bakuToday());
        await api('POST', '/savings-goals', { name: p.name, target_q: p.target_q, due_date: p.due_date });
      },
    }],
    rows: (d: any[]) => d.map((g) => ({
      item: g, title: g.name,
      meta: g.status === 'done' ? 'Hədəfə çatılıb' : [
        g.due_date && `Son tarix: ${fullDay(g.due_date)}${g.months_left ? ` (${g.months_left} ay qalıb)` : ''}`,
        g.need_monthly_q && g.status !== 'late' && `Ayda ${formatAmount(g.need_monthly_q)} ayırmaq lazımdır`,
        g.projected_date && `Ayda ${formatAmount(g.monthly_q)} ayırsanız, ${fullDay(g.projected_date)} tarixində çatır`,
      ].filter(Boolean).join(' · ') || 'Son tarix qoyulmayıb',
      amount: `${formatAmount(g.saved_q)} / ${formatAmount(g.target_q)}`,
      bar: { pct: g.pct, over: g.status === 'late' || g.status === 'behind' },
      pill: GOAL_PILL[g.status],
    })),
    form: crudForm('/savings-goals', [
      { key: 'name', label: 'Hədəf', kind: 'text', required: true },
      { key: 'target_q', label: 'Məbləğ, ₼', kind: 'money', required: true },
      { key: 'saved_q', label: 'Yığılıb, ₼', kind: 'money', allowZero: true },
      { key: 'due_date', label: 'Son tarix', kind: 'date' },
      { key: 'monthly_q', label: 'Aylıq ayrılan, ₼', kind: 'money' },
    ], 'Yeni hədəf', 'Hədəfi düzəlt'),
    actions: (g) => g.status === 'done' ? [] : [{
      label: 'Pul əlavə et',
      fields: [{ key: 'amount_q', label: 'Məbləğ, ₼', kind: 'money', required: true }],
      run: async (v) => { await api('POST', `/savings-goals/${g.id}/deposit`, { amount_q: v.amount_q }); },
    }],
  },
  {
    id: 'hesabatlar', parent: 'maliyye', title: 'Hesabatlar',
    reloadOnChip: true, defaultChip: 'month',
    chips: [{ id: 'week', label: 'Həftə' }, { id: 'month', label: 'Ay' }, { id: 'year', label: 'İl' }],
    load: (chip) => api<any>('GET', `/reports/summary?period=${chip || 'month'}`),
    download: (chip) => ({ href: `/api/reports/export?period=${chip || 'month'}`, label: 'Excel faylı yüklə' }),
    homeText: (d) => `Bu ay xalis ${d.net_q >= 0 ? '+' : ''}${formatAmount(d.net_q)}`,
    tiles: (d) => [
      { k: 'Gəlir', v: formatAmount(d.income_q) }, { k: 'Xərc', v: formatAmount(d.expense_q) },
      { k: 'Xalis', v: `${d.net_q > 0 ? '+' : ''}${formatAmount(d.net_q)}`, alert: d.net_q < 0 },
    ],
    rows: (d) => [
      ...(d.pipeline && (d.pipeline.confirmed_q || d.pipeline.open_n) ? [
        { item: null, title: 'Təsdiqlənmiş gözlənilən gəlir', meta: 'Hesabda «gözlənilir» yazılmış gəlirlər', amount: formatAmount(d.pipeline.confirmed_q) },
        { item: null, title: 'Təkliflərdən ehtimal olunan', meta: `${d.pipeline.open_n} açıq təklif, mərhələyə görə çəkilib. Bu proqnozdur, gəlir deyil`, amount: formatAmount(d.pipeline.weighted_q) },
      ] : []),
      { item: null, title: 'Yığım norması', meta: 'Gəlirin neçə faizi qalır', amount: d.savingsRate === null ? '—' : `${d.savingsRate}%` },
      { item: null, title: 'Cari qalıq', meta: 'Bütün hesablar', amount: formatAmount(d.balance_q) },
      { item: null, title: 'Növbəti 30 gün üçün proqnoz', meta: 'Gözlənilən gəlir, xərc və ödənişlər nəzərə alınıb', amount: formatAmount(d.forecast30_q) },
      ...d.byCategory.map((c: any) => ({ item: null, title: c.category, meta: 'Xərc kateqoriyası', amount: formatAmount(c.amount_q) })),
    ],
  },
];
