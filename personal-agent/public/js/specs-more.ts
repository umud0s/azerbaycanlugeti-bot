/* eslint-disable @typescript-eslint/no-explicit-any */
import { api } from './api.js';
import { fmtDay, fmtDateTime, bakuToday, bakuNowLocal } from './time.js';
import { fmtQ } from './ui.js';
import { crudForm, withBlank } from './specs-common.js';
import type { Spec, Opt, FormDef } from './types.js';

/** Bərbər, SMM və foto/video rejimlərinin ekranları. */
const PARENT = 'mode';
const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);
const month = (): string => bakuToday().slice(0, 7);
const left = (n: number): string => (n < 0 ? `${-n} gün keçib` : n === 0 ? 'bu gün' : n === 1 ? 'sabah' : `${n} gün`);
const withInit = (f: FormDef, key: string, value: () => string): FormDef => ({ ...f, initial: (item) => (item ? {} : { [key]: value() }) });
const opts = (list: any[] | undefined, label = 'name'): Opt[] => (list ?? []).map((x) => [String(x.id), x[label]] as Opt);

const APPT: Record<string, string> = { scheduled: 'Gözlənilir', done: 'Bitib', cancelled: 'Ləğv edilib', no_show: 'Gəlmədi' };
const FORMAT: Record<string, string> = { post: 'Post', reels: 'Reels', story: 'Story', carousel: 'Karusel', video: 'Video', other: 'Digər' };
const POST_ST: Record<string, string> = { idea: 'İdeya', draft: 'Qaralama', approved: 'Təsdiqlənib', published: 'Paylaşılıb' };
const POST_NEXT: Record<string, string> = { idea: 'draft', draft: 'approved', approved: 'published' };
const JOB_KIND: Record<string, string> = { photo: 'Foto', video: 'Video', both: 'Foto və video' };
const JOB_ST: Record<string, string> = { booked: 'Planlanıb', shot: 'Çəkilib', editing: 'Montaj/redaktə', delivered: 'Təhvil verilib', cancelled: 'Ləğv edilib' };
const JOB_NEXT: Record<string, string> = { booked: 'shot', shot: 'editing', editing: 'delivered' };
const sel = (m: Record<string, string>): Opt[] => Object.entries(m) as Opt[];

export const moreModeSpecs: Spec[] = [
  // ───────── Bərbər ─────────
  {
    id: 'randevular', parent: PARENT, title: 'Randevular', addLabel: 'Yeni randevu',
    load: async () => Object.assign(await api<any[]>('GET', '/bar/appointments'), { clients: await api<any[]>('GET', '/bar/clients'), services: await api<any[]>('GET', '/bar/services') }),
    homeText: (d: any[]) => { const n = d.filter((a) => a.day === bakuToday() && a.status !== 'cancelled').length; return n ? `${n} randevu bu gün` : 'Bu gün randevu yoxdur'; },
    tiles: (d: any[]) => [
      { k: 'Bu gün', v: String(d.filter((a) => a.day === bakuToday() && a.status !== 'cancelled').length) },
      { k: 'Gözlənilir', v: String(d.filter((a) => a.status === 'scheduled').length) },
      { k: 'Bu gün qazanc', v: fmtQ(sum(d.filter((a) => a.day === bakuToday() && a.status === 'done').map((a) => a.price_q ?? 0))) },
    ],
    chips: [{ id: 'today', label: 'Bu gün' }, { id: 'next', label: 'Gələcək' }, { id: 'past', label: 'Keçmiş' }], defaultChip: 'today',
    rows: (d: any[], chip) => {
      const t = bakuToday();
      const pick = d.filter((a) => (chip === 'today' ? a.day === t : chip === 'next' ? a.day > t : a.day < t));
      pick.sort((a, b) => (chip === 'past' ? b.at.localeCompare(a.at) : a.at.localeCompare(b.at)));
      return pick.map((a) => ({
        item: a, title: `${chip === 'today' ? fmtDateTime(a.at).slice(-5) : fmtDateTime(a.at)} · ${a.client_name ?? 'Müştəri'}`,
        meta: [a.service_title, `${a.duration_min} dəq`, a.note].filter(Boolean).join(' · '), amount: a.price_q ? fmtQ(a.price_q) : undefined,
        pill: a.status === 'done' ? (['Bitib', 'done'] as const) : a.status === 'scheduled' ? undefined : ([APPT[a.status], 'late'] as const),
      }));
    },
    swipe: {
      right: { label: 'Bitdi, ödənildi', hint: 'Bitdi', show: (i) => i.status === 'scheduled', run: async (i) => { await api('PATCH', `/bar/appointments/${i.id}`, { status: 'done', paid: 1 }); } },
      left: { label: 'Gəlmədi', hint: 'Gəlmədi', show: (i) => i.status === 'scheduled', run: async (i) => { await api('PATCH', `/bar/appointments/${i.id}`, { status: 'no_show' }); } },
    },
    form: withInit(crudForm('/bar/appointments', [
      { key: 'client_id', label: 'Müştəri', kind: 'ref', options: (d: any) => withBlank(opts(d.clients)) },
      { key: 'service_id', label: 'Xidmət (qiymət və müddət avtomatik)', kind: 'ref', options: (d: any) => withBlank(opts(d.services, 'title')) },
      { key: 'at', label: 'Vaxt', kind: 'datetime', required: true },
      { key: 'duration_min', label: 'Müddət, dəq', kind: 'int' },
      { key: 'price_q', label: 'Qiymət, ₼', kind: 'money' },
      { key: 'status', label: 'Vəziyyət', kind: 'select', options: sel(APPT) },
      { key: 'paid', label: 'Ödəniş', kind: 'ref', options: [['0', 'Ödənilməyib'], ['1', 'Ödənilib']] },
      { key: 'note', label: 'Qeyd', kind: 'text' },
    ], 'Yeni randevu', 'Randevunu düzəlt'), 'at', bakuNowLocal),
  },
  {
    id: 'bmusteriler', parent: PARENT, title: 'Müştərilər', addLabel: 'Yeni müştəri',
    load: () => api<any[]>('GET', '/bar/clients'),
    homeText: (d: any[]) => `${d.length} müştəri`,
    tiles: (d: any[]) => [{ k: 'Müştəri', v: String(d.length) }],
    rows: (d: any[]) => d.map((c) => ({ item: c, title: c.name, meta: [c.phone, c.visits ? `${c.visits} dəfə gəlib` : null, c.last_visit ? `son: ${fmtDay(c.last_visit)}` : null, c.note].filter(Boolean).join(' · ') })),
    form: crudForm('/bar/clients', [
      { key: 'name', label: 'Ad', kind: 'text', required: true },
      { key: 'phone', label: 'Telefon', kind: 'text' },
      { key: 'note', label: 'Qeyd (üslub, həssaslıq)', kind: 'text' },
    ], 'Yeni müştəri', 'Müştərini düzəlt'),
  },
  {
    id: 'xidmetler', parent: PARENT, title: 'Xidmətlər', addLabel: 'Yeni xidmət',
    load: () => api<any[]>('GET', '/bar/services'),
    homeText: (d: any[]) => (d.length ? `${d.length} xidmət` : 'Qiymət siyahısını yazın'),
    tiles: (d: any[]) => [{ k: 'Xidmət', v: String(d.length) }],
    rows: (d: any[]) => d.map((s) => ({ item: s, title: s.title, meta: `${s.duration_min} dəq`, amount: fmtQ(s.price_q) })),
    form: crudForm('/bar/services', [
      { key: 'title', label: 'Xidmət', kind: 'text', required: true, placeholder: 'Saç, saqqal, ikisi birlikdə' },
      { key: 'price_q', label: 'Qiymət, ₼', kind: 'money', required: true },
      { key: 'duration_min', label: 'Müddət, dəq', kind: 'int' },
    ], 'Yeni xidmət', 'Xidməti düzəlt'),
  },

  // ───────── SMM ─────────
  {
    id: 'sirketler', parent: PARENT, title: 'Şirkətlər', addLabel: 'Yeni şirkət',
    load: () => api<any[]>('GET', '/smm/brands'),
    homeText: (d: any[]) => `${d.filter((b) => b.active).length} aktiv şirkət`,
    tiles: (d: any[]) => [
      { k: 'Aktiv', v: String(d.filter((b) => b.active).length) },
      { k: 'Aylıq gəlir', v: fmtQ(sum(d.filter((b) => b.active).map((b) => b.monthly_fee_q ?? 0))) },
    ],
    rows: (d: any[]) => d.map((b) => ({
      item: b, title: b.name,
      meta: [b.platforms, b.monthly_fee_q ? `${fmtQ(b.monthly_fee_q)} / ay` : null, `${b.month_posts} paylaşım bu ay`, b.open_tasks ? `${b.open_tasks} açıq iş` : null].filter(Boolean).join(' · '),
      pill: b.active ? undefined : (['Passiv', ''] as const),
    })),
    history: async (b: any) => {
      const [posts, tasks] = await Promise.all([api<any[]>('GET', '/smm/posts'), api<any[]>('GET', '/smm/tasks')]);
      return { sections: [
        { h: 'Kontent planı', lines: posts.filter((p) => p.brand_id === b.id).map((p) => `${p.publish_on ? fmtDay(p.publish_on) : 'tarixsiz'} · ${p.title} · ${POST_ST[p.status]}`) },
        { h: 'Açıq işlər', lines: tasks.filter((t) => t.brand_id === b.id && t.status === 'open').map((t) => `${t.due_on ? fmtDay(t.due_on) : 'tarixsiz'} · ${t.title}`) },
      ] };
    },
    form: crudForm('/smm/brands', [
      { key: 'name', label: 'Şirkət', kind: 'text', required: true },
      { key: 'platforms', label: 'Platformalar', kind: 'text', placeholder: 'Instagram, TikTok, Facebook' },
      { key: 'monthly_fee_q', label: 'Aylıq haqq, ₼', kind: 'money' },
      { key: 'contact', label: 'Əlaqə şəxsi', kind: 'text' },
      { key: 'active', label: 'Vəziyyət', kind: 'ref', options: [['1', 'Aktiv'], ['0', 'Passiv']] },
      { key: 'note', label: 'Qeyd (üslub, qadağalar)', kind: 'text' },
    ], 'Yeni şirkət', 'Şirkəti düzəlt'),
  },
  {
    id: 'kontent', parent: PARENT, title: 'Kontent planı', addLabel: 'Yeni paylaşım',
    load: async () => Object.assign(await api<any[]>('GET', '/smm/posts'), { brands: await api<any[]>('GET', '/smm/brands') }),
    homeText: (d: any[]) => { const n = d.filter((p) => p.status !== 'published' && p.publish_on && p.publish_on >= bakuToday() && p.publish_on <= bakuToday().slice(0, 8) + '31').length; return n ? `${n} paylaşım planlıdır` : 'İlk paylaşımı planlayın'; },
    tiles: (d: any[]) => [
      { k: 'Planlı', v: String(d.filter((p) => p.status !== 'published' && p.status !== 'idea').length) },
      { k: 'İdeya', v: String(d.filter((p) => p.status === 'idea').length) },
      { k: 'Gecikmiş', v: String(d.filter((p) => p.status !== 'published' && p.publish_on && p.publish_on < bakuToday()).length), alert: d.some((p) => p.status !== 'published' && p.publish_on && p.publish_on < bakuToday()) },
    ],
    chips: [{ id: 'plan', label: 'Plan' }, { id: 'idea', label: 'İdeyalar' }, { id: 'done', label: 'Paylaşılıb' }], defaultChip: 'plan',
    rows: (d: any[], chip) => {
      const pick = d.filter((p) => (chip === 'done' ? p.status === 'published' : chip === 'idea' ? p.status === 'idea' : p.status !== 'published' && p.status !== 'idea'));
      const by = new Map<string, any[]>();
      for (const p of pick) by.set(p.brand_name ?? '—', [...(by.get(p.brand_name ?? '—') ?? []), p]);
      const rows: any[] = [];
      for (const [brand, ps] of [...by.entries()].sort((a, b) => a[0].localeCompare(b[0], 'az'))) {
        rows.push({ item: null, head: true, title: brand, meta: String(ps.length) });
        for (const p of ps) rows.push({
          item: p, title: p.title,
          meta: [p.publish_on ? fmtDay(p.publish_on) : 'tarixsiz', FORMAT[p.format], p.platform].filter(Boolean).join(' · '),
          pill: p.status === 'published' ? ['Paylaşılıb', 'done'] : p.publish_on && p.publish_on < bakuToday() ? ['Gecikib', 'late'] : [POST_ST[p.status], p.status === 'approved' ? 'done' : 'wait'],
        });
      }
      return rows;
    },
    swipe: { right: { label: 'Növbəti mərhələ', hint: 'Növbəti mərhələ', show: (i) => !!POST_NEXT[i.status], run: async (i) => { await api('PATCH', `/smm/posts/${i.id}`, { status: POST_NEXT[i.status] }); } } },
    form: crudForm('/smm/posts', [
      { key: 'brand_id', label: 'Şirkət', kind: 'ref', required: true, options: (d: any) => opts(d.brands) },
      { key: 'title', label: 'Mövzu', kind: 'text', required: true },
      { key: 'publish_on', label: 'Paylaşım günü', kind: 'date' },
      { key: 'format', label: 'Format', kind: 'select', options: sel(FORMAT) },
      { key: 'platform', label: 'Platforma', kind: 'text', placeholder: 'Instagram' },
      { key: 'status', label: 'Mərhələ', kind: 'select', options: sel(POST_ST) },
      { key: 'caption', label: 'Mətn (caption)', kind: 'text' },
      { key: 'note', label: 'Qeyd', kind: 'text' },
    ], 'Yeni paylaşım', 'Paylaşımı düzəlt'),
  },
  {
    id: 'smmisler', parent: PARENT, title: 'İşlər', addLabel: 'Yeni iş',
    load: async () => Object.assign(await api<any[]>('GET', '/smm/tasks'), { brands: await api<any[]>('GET', '/smm/brands') }),
    homeText: (d: any[]) => { const n = d.filter((t) => t.status === 'open').length; return n ? `${n} açıq iş` : 'Açıq iş yoxdur'; },
    tiles: (d: any[]) => [{ k: 'Açıq', v: String(d.filter((t) => t.status === 'open').length) }, { k: 'Gecikmiş', v: String(d.filter((t) => t.status === 'open' && t.days_left !== null && t.days_left < 0).length), alert: d.some((t) => t.status === 'open' && t.days_left !== null && t.days_left < 0) }],
    chips: [{ id: 'open', label: 'Açıq' }, { id: 'done', label: 'Bitib' }], defaultChip: 'open',
    rows: (d: any[], chip) => d.filter((t) => t.status === chip).map((t) => ({
      item: t, title: t.title, meta: [t.brand_name, t.due_on ? fmtDay(t.due_on) : null, t.note].filter(Boolean).join(' · '),
      pill: t.status === 'done' ? (['Bitib', 'done'] as const) : t.days_left !== null ? ([left(t.days_left), t.days_left < 0 ? 'late' : t.days_left <= 1 ? 'wait' : ''] as const) : undefined,
    })),
    swipe: { right: { label: 'Bitdi', hint: 'Bitdi', show: (i) => i.status === 'open', run: async (i) => { await api('PATCH', `/smm/tasks/${i.id}`, { status: 'done' }); } } },
    form: crudForm('/smm/tasks', [
      { key: 'title', label: 'İş', kind: 'text', required: true, placeholder: 'Hesabat göndər, reklam qur, müsabiqə keçir' },
      { key: 'brand_id', label: 'Şirkət', kind: 'ref', options: (d: any) => withBlank(opts(d.brands)) },
      { key: 'due_on', label: 'Son gün', kind: 'date' },
      { key: 'note', label: 'Qeyd', kind: 'text' },
    ], 'Yeni iş', 'İşi düzəlt'),
  },

  // ───────── Foto / video ─────────
  {
    id: 'cekilisler', parent: PARENT, title: 'Çəkilişlər', addLabel: 'Yeni çəkiliş',
    load: async () => Object.assign(await api<any[]>('GET', '/ph/jobs'), { clients: await api<any[]>('GET', '/ph/clients') }),
    homeText: (d: any[]) => { const n = d.filter((j) => j.status === 'booked').length; return n ? `${n} çəkiliş gözlənilir` : 'Çəkilişləri yazın'; },
    tiles: (d: any[]) => [
      { k: 'Gözlənilir', v: String(d.filter((j) => j.status === 'booked').length) },
      { k: 'İş prosesində', v: String(d.filter((j) => j.status === 'shot' || j.status === 'editing').length) },
      { k: 'Qalan haqq', v: fmtQ(sum(d.filter((j) => j.status !== 'cancelled').map((j) => j.owed_q))), alert: d.some((j) => j.status !== 'cancelled' && j.owed_q > 0) },
    ],
    chips: [{ id: 'booked', label: 'Gələcək' }, { id: 'work', label: 'Montaj' }, { id: 'delivered', label: 'Təhvil verilib' }], defaultChip: 'booked',
    rows: (d: any[], chip) => {
      const pick = d.filter((j) => (chip === 'work' ? j.status === 'shot' || j.status === 'editing' : j.status === chip));
      if (chip === 'booked') pick.sort((a, b) => String(a.shoot_at ?? '9').localeCompare(String(b.shoot_at ?? '9')));
      return pick.map((j) => ({
        item: j, title: j.title,
        meta: [j.client_name, j.shoot_at ? fmtDateTime(j.shoot_at) : null, j.place, JOB_KIND[j.kind], j.deliver_by ? `təhvil: ${fmtDay(j.deliver_by)}` : null].filter(Boolean).join(' · '),
        amount: j.price_q ? fmtQ(j.price_q) : undefined,
        pill: j.owed_q > 0 && j.status === 'delivered' ? ([`${fmtQ(j.owed_q)} qalıb`, 'late'] as const) : j.days_to_deliver !== null && (j.status === 'shot' || j.status === 'editing') ? ([`təhvil: ${left(j.days_to_deliver)}`, j.days_to_deliver < 0 ? 'late' : j.days_to_deliver <= 3 ? 'wait' : ''] as const) : undefined,
      }));
    },
    swipe: { right: { label: 'Növbəti mərhələ', hint: 'Növbəti mərhələ', show: (i) => !!JOB_NEXT[i.status], run: async (i) => { await api('PATCH', `/ph/jobs/${i.id}`, { status: JOB_NEXT[i.status] }); } } },
    form: withInit(crudForm('/ph/jobs', [
      { key: 'title', label: 'Çəkiliş', kind: 'text', required: true, placeholder: 'Toy, reklam çəkilişi, portret' },
      { key: 'client_id', label: 'Müştəri', kind: 'ref', options: (d: any) => withBlank(opts(d.clients)) },
      { key: 'kind', label: 'Növ', kind: 'select', options: sel(JOB_KIND) },
      { key: 'shoot_at', label: 'Çəkiliş vaxtı', kind: 'datetime' },
      { key: 'place', label: 'Yer', kind: 'text' },
      { key: 'price_q', label: 'Qiymət, ₼', kind: 'money' },
      { key: 'paid_q', label: 'Ödənilib (avans daxil), ₼', kind: 'money', allowZero: true },
      { key: 'deliver_by', label: 'Təhvil tarixi', kind: 'date' },
      { key: 'status', label: 'Mərhələ', kind: 'select', options: sel(JOB_ST) },
      { key: 'note', label: 'Qeyd', kind: 'text' },
    ], 'Yeni çəkiliş', 'Çəkilişi düzəlt'), 'status', () => 'booked'),
  },
  {
    id: 'fmusteriler', parent: PARENT, title: 'Müştərilər', addLabel: 'Yeni müştəri',
    load: () => api<any[]>('GET', '/ph/clients'),
    homeText: (d: any[]) => `${d.length} müştəri`,
    tiles: (d: any[]) => [{ k: 'Müştəri', v: String(d.length) }, { k: 'Qalan haqq', v: fmtQ(sum(d.map((c) => c.owed_q))), alert: d.some((c) => c.owed_q > 0) }],
    rows: (d: any[]) => d.map((c) => ({
      item: c, title: c.name, meta: [c.phone, c.jobs ? `${c.jobs} çəkiliş` : null, c.note].filter(Boolean).join(' · '),
      pill: c.owed_q > 0 ? ([`${fmtQ(c.owed_q)} qalıb`, 'wait'] as const) : undefined,
    })),
    form: crudForm('/ph/clients', [
      { key: 'name', label: 'Ad', kind: 'text', required: true },
      { key: 'phone', label: 'Telefon', kind: 'text' },
      { key: 'note', label: 'Qeyd', kind: 'text' },
    ], 'Yeni müştəri', 'Müştərini düzəlt'),
  },
  {
    id: 'fgelir', parent: PARENT, title: 'Gəlir', 
    load: () => api<any[]>('GET', '/ph/income'),
    homeText: (d: any[]) => (d[0] ? `${fmtQ(d[0].paid_q)} (${d[0].month})` : 'Gəlir burada görünəcək'),
    tiles: (d: any[]) => [{ k: 'Bu ay', v: fmtQ(d.find((m) => m.month === month())?.paid_q ?? 0) }, { k: 'Qalan haqq', v: fmtQ(sum(d.map((m) => m.owed_q))) }],
    rows: (d: any[]) => d.map((m) => ({ item: null, title: m.month, meta: `${m.jobs} çəkiliş${m.owed_q ? ` · ${fmtQ(m.owed_q)} qalıb` : ''}`, amount: fmtQ(m.paid_q) })),
  },
];
