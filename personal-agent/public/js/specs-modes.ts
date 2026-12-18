/* eslint-disable @typescript-eslint/no-explicit-any */
import { api } from './api.js';
import { fmtDay, fmtDateTime, bakuToday, bakuNowLocal } from './time.js';
import { fmtQ } from './ui.js';
import { crudForm, withBlank } from './specs-common.js';
import type { Spec, Opt, FormDef } from './types.js';

/** Peşə rejimlərinin siyahı ekranları. Hər rejimin üç bölməsi var; digər rejimlərin datası toxunulmaz qalır. */
const PARENT = 'mode';
const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);
const month = (): string => bakuToday().slice(0, 7);
const left = (n: number): string => (n < 0 ? `${-n} gün keçib` : n === 0 ? 'bu gün' : n === 1 ? 'sabah' : `${n} gün`);
const withToday = (f: FormDef, key: string, value: () => string): FormDef => ({ ...f, initial: (item) => (item ? {} : { [key]: value() }) });

const COST_KIND: Record<string, string> = { fuel: 'Yanacaq', wash: 'Yuma', repair: 'Təmir', fine: 'Cərimə', commission: 'Komissiya', other: 'Digər' };
const REPEAT: Record<string, string> = { none: 'Təkrarlanmır', monthly: 'Hər ay', quarterly: 'Hər rüb', yearly: 'Hər il' };
const VISIT: Record<string, string> = { scheduled: 'Gözlənilir', done: 'Keçirilib', cancelled: 'Ləğv edilib', no_show: 'Gəlmədi' };

const clientOpts = (d: any): Opt[] => (d.clients ?? []).map((c: any) => [String(c.id), c.name] as Opt);
const patientOpts = (d: any): Opt[] => withBlank((d.patients ?? []).map((p: any) => [String(p.id), p.name] as Opt));

export const modeSpecs: Spec[] = [
  // ───────── Taksi ─────────
  {
    id: 'qazanc', parent: PARENT, title: 'Qazanc', addLabel: 'Qazanc yaz',
    load: () => api<any[]>('GET', '/taxi/earnings'),
    homeText: (d: any[]) => `${fmtQ(sum(d.filter((e) => e.day === bakuToday()).map((e) => e.amount_q)))} bu gün`,
    tiles: (d: any[]) => [
      { k: 'Bu gün', v: fmtQ(sum(d.filter((e) => e.day === bakuToday()).map((e) => e.amount_q))) },
      { k: 'Bu ay', v: fmtQ(sum(d.filter((e) => e.day.startsWith(month())).map((e) => e.amount_q))) },
      { k: 'Gəzinti (bu gün)', v: String(sum(d.filter((e) => e.day === bakuToday()).map((e) => e.trips))) },
    ],
    rows: (d: any[]) => d.map((e) => ({
      item: e, title: e.platform || 'Qazanc',
      meta: [fmtDay(e.day), e.trips ? `${e.trips} gəzinti` : null, e.km ? `${e.km} km` : null, e.note].filter(Boolean).join(' · '), amount: fmtQ(e.amount_q),
    })),
    form: withToday(crudForm('/taxi/earnings', [
      { key: 'day', label: 'Gün', kind: 'date', required: true },
      { key: 'amount_q', label: 'Məbləğ, ₼', kind: 'money', required: true },
      { key: 'platform', label: 'Platforma', kind: 'text', placeholder: 'Bolt, Yandex, nağd' },
      { key: 'trips', label: 'Gəzinti sayı', kind: 'int' },
      { key: 'km', label: 'Yürüş, km', kind: 'int' },
      { key: 'note', label: 'Qeyd', kind: 'text' },
    ], 'Qazanc yaz', 'Qazancı düzəlt'), 'day', bakuToday),
  },
  {
    id: 'taxixerc', parent: PARENT, title: 'Xərclər', addLabel: 'Xərc yaz',
    load: () => api<any[]>('GET', '/taxi/costs'),
    homeText: (d: any[]) => `${fmtQ(sum(d.filter((e) => e.day === bakuToday()).map((e) => e.amount_q)))} bu gün`,
    tiles: (d: any[]) => [
      { k: 'Bu gün', v: fmtQ(sum(d.filter((e) => e.day === bakuToday()).map((e) => e.amount_q))) },
      { k: 'Bu ay', v: fmtQ(sum(d.filter((e) => e.day.startsWith(month())).map((e) => e.amount_q))) },
    ],
    rows: (d: any[]) => d.map((e) => ({ item: e, title: COST_KIND[e.kind] ?? e.kind, meta: [fmtDay(e.day), e.note].filter(Boolean).join(' · '), amount: fmtQ(e.amount_q) })),
    form: withToday(crudForm('/taxi/costs', [
      { key: 'day', label: 'Gün', kind: 'date', required: true },
      { key: 'kind', label: 'Növ', kind: 'select', options: Object.entries(COST_KIND) as Opt[] },
      { key: 'amount_q', label: 'Məbləğ, ₼', kind: 'money', required: true },
      { key: 'note', label: 'Qeyd', kind: 'text' },
    ], 'Xərc yaz', 'Xərci düzəlt'), 'day', bakuToday),
  },
  {
    id: 'mashin', parent: PARENT, title: 'Maşın', addLabel: 'Yeni xidmət vaxtı',
    load: () => api<any[]>('GET', '/taxi/services'),
    homeText: (d: any[]) => (d[0] ? `${d[0].title}: ${left(d[0].days_left)}` : 'Texniki baxış, yağ, sığorta'),
    tiles: (d: any[]) => [{ k: 'Qeyd olunub', v: String(d.length) }, { k: 'Yaxınlaşan', v: String(d.filter((s) => s.days_left <= s.remind_days).length), alert: d.some((s) => s.days_left <= s.remind_days) }],
    rows: (d: any[]) => d.map((s) => ({
      item: s, title: s.title, meta: [fmtDay(s.due_on), s.note].filter(Boolean).join(' · '),
      pill: s.days_left < 0 ? ([left(s.days_left), 'late'] as const) : s.days_left <= s.remind_days ? ([left(s.days_left), 'wait'] as const) : ([left(s.days_left), ''] as const),
    })),
    form: crudForm('/taxi/services', [
      { key: 'title', label: 'Nə', kind: 'text', required: true, placeholder: 'Yağ dəyişimi, texniki baxış, sığorta' },
      { key: 'due_on', label: 'Tarix', kind: 'date', required: true },
      { key: 'remind_days', label: 'Neçə gün əvvəl xatırladım', kind: 'int' },
      { key: 'note', label: 'Qeyd', kind: 'text' },
    ], 'Yeni xidmət vaxtı', 'Xidməti düzəlt'),
  },

  // ───────── Mühasib ─────────
  {
    id: 'musteriler', parent: PARENT, title: 'Müştərilər', addLabel: 'Yeni müştəri',
    load: () => api<any[]>('GET', '/acc/clients'),
    homeText: (d: any[]) => `${d.filter((c) => c.active).length} aktiv müştəri`,
    tiles: (d: any[]) => [
      { k: 'Aktiv', v: String(d.filter((c) => c.active).length) },
      { k: 'Aylıq haqq', v: fmtQ(sum(d.filter((c) => c.active).map((c) => c.monthly_fee_q ?? 0))) },
      { k: 'Borc', v: fmtQ(sum(d.map((c) => c.unpaid_q))), alert: d.some((c) => c.unpaid_q > 0) },
    ],
    rows: (d: any[]) => d.map((c) => ({
      item: c, title: c.name,
      meta: [c.tax_id && `VÖEN ${c.tax_id}`, c.phone, c.monthly_fee_q ? `${fmtQ(c.monthly_fee_q)} / ay` : null, c.open_deadlines ? `${c.open_deadlines} açıq müddət` : null].filter(Boolean).join(' · '),
      pill: !c.active ? (['Passiv', ''] as const) : c.unpaid_q > 0 ? ([`${fmtQ(c.unpaid_q)} borc`, 'late'] as const) : undefined,
    })),
    form: crudForm('/acc/clients', [
      { key: 'name', label: 'Ad', kind: 'text', required: true },
      { key: 'tax_id', label: 'VÖEN', kind: 'text' },
      { key: 'phone', label: 'Telefon', kind: 'text' },
      { key: 'monthly_fee_q', label: 'Aylıq xidmət haqqı, ₼', kind: 'money' },
      { key: 'active', label: 'Vəziyyət', kind: 'ref', options: [['1', 'Aktiv'], ['0', 'Passiv']] },
      { key: 'note', label: 'Qeyd', kind: 'text' },
    ], 'Yeni müştəri', 'Müştərini düzəlt'),
  },
  {
    id: 'muddetler', parent: PARENT, title: 'Müddətlər', addLabel: 'Yeni müddət',
    load: async () => Object.assign(await api<any[]>('GET', '/acc/deadlines'), { clients: await api<any[]>('GET', '/acc/clients') }),
    homeText: (d: any[]) => { const n = d.find((x) => x.status === 'open'); return n ? `${n.title}: ${left(n.days_left)}` : 'Bəyannamə və hesabat müddətləri'; },
    tiles: (d: any[]) => {
      const open = d.filter((x) => x.status === 'open');
      return [{ k: 'Açıq', v: String(open.length) }, { k: 'Gecikmiş', v: String(open.filter((x) => x.days_left < 0).length), alert: open.some((x) => x.days_left < 0) }, { k: '7 gün ərzində', v: String(open.filter((x) => x.days_left >= 0 && x.days_left <= 7).length) }];
    },
    chips: [{ id: 'open', label: 'Açıq' }, { id: 'done', label: 'Bitib' }], defaultChip: 'open',
    rows: (d: any[], chip) => d.filter((x) => (chip === 'done' ? x.status === 'done' : x.status === 'open')).map((x) => ({
      item: x, title: x.title,
      meta: [x.client_name, fmtDay(x.due_on), x.repeat !== 'none' ? REPEAT[x.repeat] : null, x.note].filter(Boolean).join(' · '),
      pill: x.status === 'done' ? (['Bitib', 'done'] as const) : x.days_left < 0 ? ([left(x.days_left), 'late'] as const) : x.days_left <= x.remind_days ? ([left(x.days_left), 'wait'] as const) : ([left(x.days_left), ''] as const),
    })),
    swipe: { right: { label: 'Bitdi', hint: 'Bitdi', show: (i) => i.status === 'open', run: async (i) => { await api('PATCH', `/acc/deadlines/${i.id}`, { status: 'done' }); } } },
    form: crudForm('/acc/deadlines', [
      { key: 'title', label: 'Nə', kind: 'text', required: true, placeholder: 'ƏDV bəyannaməsi, əmək haqqı hesabatı' },
      { key: 'client_id', label: 'Müştəri', kind: 'ref', options: (d: any) => withBlank(clientOpts(d)) },
      { key: 'due_on', label: 'Son gün', kind: 'date', required: true },
      { key: 'repeat', label: 'Təkrar', kind: 'select', options: Object.entries(REPEAT) as Opt[] },
      { key: 'remind_days', label: 'Neçə gün əvvəl xatırladım', kind: 'int' },
      { key: 'note', label: 'Qeyd', kind: 'text' },
    ], 'Yeni müddət', 'Müddəti düzəlt'),
  },
  {
    id: 'haqlar', parent: PARENT, title: 'Haqlar', addLabel: 'Haqq yaz',
    load: async () => Object.assign(await api<any[]>('GET', '/acc/fees'), { clients: await api<any[]>('GET', '/acc/clients') }),
    homeText: (d: any[]) => { const n = sum(d.filter((f) => !f.paid_on).map((f) => f.amount_q)); return n ? `${fmtQ(n)} ödənilməyib` : 'Hamısı ödənilib'; },
    tiles: (d: any[]) => [
      { k: 'Ödənilməyib', v: fmtQ(sum(d.filter((f) => !f.paid_on).map((f) => f.amount_q))), alert: d.some((f) => !f.paid_on) },
      { k: 'Bu ay yığılıb', v: fmtQ(sum(d.filter((f) => f.paid_on && f.paid_on.startsWith(month())).map((f) => f.amount_q))) },
    ],
    chips: [{ id: 'unpaid', label: 'Ödənilməyib' }, { id: 'paid', label: 'Ödənilib' }], defaultChip: 'unpaid',
    rows: (d: any[], chip) => d.filter((f) => (chip === 'paid' ? f.paid_on : !f.paid_on)).map((f) => ({
      item: f, title: f.client_name ?? 'Müştəri', meta: [f.month, f.paid_on ? `ödənib ${fmtDay(f.paid_on)}` : null, f.note].filter(Boolean).join(' · '), amount: fmtQ(f.amount_q),
    })),
    topActions: [{ label: 'Bu ay hamıya yaz', fields: [], run: async () => { await api('POST', '/acc/fees/generate', { month: month() }); } }],
    swipe: { right: { label: 'Ödənildi', hint: 'Ödənildi', show: (i) => !i.paid_on, run: async (i) => { await api('POST', `/acc/fees/${i.id}/pay`); } } },
    form: withToday(crudForm('/acc/fees', [
      { key: 'client_id', label: 'Müştəri', kind: 'ref', required: true, options: clientOpts },
      { key: 'month', label: 'Ay (YYYY-AA)', kind: 'text', required: true, placeholder: month() },
      { key: 'amount_q', label: 'Məbləğ, ₼', kind: 'money', required: true },
      { key: 'paid_on', label: 'Ödəniş günü (ödənibsə)', kind: 'date' },
      { key: 'note', label: 'Qeyd', kind: 'text' },
    ], 'Haqq yaz', 'Haqqı düzəlt'), 'month', month),
  },

  // ───────── Həkim ─────────
  {
    id: 'qebullar', parent: PARENT, title: 'Qəbullar', addLabel: 'Yeni qəbul',
    load: async () => Object.assign(await api<any[]>('GET', '/doc/visits'), { patients: await api<any[]>('GET', '/doc/patients') }),
    homeText: (d: any[]) => { const n = d.filter((v) => v.day === bakuToday() && v.status !== 'cancelled').length; return n ? `${n} qəbul bu gün` : 'Bu gün qəbul yoxdur'; },
    tiles: (d: any[]) => [
      { k: 'Bu gün', v: String(d.filter((v) => v.day === bakuToday() && v.status !== 'cancelled').length) },
      { k: 'Gözlənilir', v: String(d.filter((v) => v.status === 'scheduled').length) },
      { k: 'Ödənilməyib', v: fmtQ(sum(d.filter((v) => v.status === 'done' && !v.paid && v.fee_q).map((v) => v.fee_q))), alert: d.some((v) => v.status === 'done' && !v.paid && v.fee_q) },
    ],
    chips: [{ id: 'today', label: 'Bu gün' }, { id: 'next', label: 'Gələcək' }, { id: 'past', label: 'Keçmiş' }], defaultChip: 'today',
    rows: (d: any[], chip) => {
      const t = bakuToday();
      const pick = d.filter((v) => (chip === 'today' ? v.day === t : chip === 'next' ? v.day > t : v.day < t));
      pick.sort((a, b) => (chip === 'past' ? b.at.localeCompare(a.at) : a.at.localeCompare(b.at)));
      return pick.map((v) => ({
        item: v, title: v.patient_name ?? 'Pasiyent',
        meta: [fmtDateTime(v.at), v.reason, v.fee_q ? `${fmtQ(v.fee_q)}${v.paid ? ' · ödənib' : ''}` : null].filter(Boolean).join(' · '),
        pill: v.status === 'done' ? (v.fee_q && !v.paid ? (['Ödənilməyib', 'wait'] as const) : (['Keçirilib', 'done'] as const)) : v.status === 'scheduled' ? undefined : ([VISIT[v.status], 'late'] as const),
      }));
    },
    swipe: {
      right: { label: 'Keçirildi', hint: 'Keçirildi', show: (i) => i.status === 'scheduled', run: async (i) => { await api('PATCH', `/doc/visits/${i.id}`, { status: 'done' }); } },
      left: { label: 'Ödənildi', hint: 'Ödənildi', show: (i) => i.status === 'done' && !i.paid, run: async (i) => { await api('PATCH', `/doc/visits/${i.id}`, { paid: 1 }); } },
    },
    form: withToday(crudForm('/doc/visits', [
      { key: 'patient_id', label: 'Pasiyent', kind: 'ref', options: patientOpts },
      { key: 'at', label: 'Vaxt', kind: 'datetime', required: true },
      { key: 'reason', label: 'Səbəb', kind: 'text' },
      { key: 'fee_q', label: 'Qəbul haqqı, ₼', kind: 'money' },
      { key: 'status', label: 'Vəziyyət', kind: 'select', options: Object.entries(VISIT) as Opt[] },
      { key: 'paid', label: 'Ödəniş', kind: 'ref', options: [['0', 'Ödənilməyib'], ['1', 'Ödənilib']] },
      { key: 'follow_up_on', label: 'Təkrar baxış günü', kind: 'date' },
      { key: 'note', label: 'Qeyd', kind: 'text' },
    ], 'Yeni qəbul', 'Qəbulu düzəlt'), 'at', bakuNowLocal),
  },
  {
    id: 'pasiyentler', parent: PARENT, title: 'Pasiyentlər', addLabel: 'Yeni pasiyent',
    load: () => api<any[]>('GET', '/doc/patients'),
    homeText: (d: any[]) => `${d.length} pasiyent`,
    tiles: (d: any[]) => [{ k: 'Pasiyent', v: String(d.length) }],
    rows: (d: any[]) => d.map((p) => ({
      item: p, title: p.name,
      meta: [p.phone, p.visits ? `${p.visits} qəbul` : null, p.last_visit ? `son: ${fmtDay(p.last_visit)}` : null, p.note].filter(Boolean).join(' · '),
    })),
    form: crudForm('/doc/patients', [
      { key: 'name', label: 'Ad, soyad', kind: 'text', required: true },
      { key: 'phone', label: 'Telefon', kind: 'text' },
      { key: 'birth_date', label: 'Doğum tarixi', kind: 'date' },
      { key: 'note', label: 'Qeyd', kind: 'text' },
    ], 'Yeni pasiyent', 'Pasiyenti düzəlt'),
  },
  {
    id: 'qebulgelir', parent: PARENT, title: 'Gəlir',
    load: () => api<any[]>('GET', '/doc/income'),
    homeText: (d: any[]) => (d[0] ? `${fmtQ(d[0].paid_q)} (${d[0].month})` : 'Gəlir burada görünəcək'),
    tiles: (d: any[]) => [{ k: 'Bu ay', v: fmtQ(d.find((m) => m.month === month())?.paid_q ?? 0) }, { k: 'Ödənilməyib', v: fmtQ(sum(d.map((m) => m.unpaid_q))) }],
    rows: (d: any[]) => d.map((m) => ({ item: null, title: m.month, meta: `${m.visits} qəbul${m.unpaid_q ? ` · ${fmtQ(m.unpaid_q)} ödənilməyib` : ''}`, amount: fmtQ(m.paid_q) })),
  },
];
