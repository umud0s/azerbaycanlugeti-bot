/* eslint-disable @typescript-eslint/no-explicit-any */
import { api } from './api.js';
import { fmtDay, bakuToday } from './time.js';
import { crudForm, withBlank } from './specs-common.js';
import type { Spec, Opt } from './types.js';

const KIND: Record<string, string> = { birthday: 'Ad günü', anniversary: 'İldönümü', other: 'Digər' };
const inDays = (n: number): string => (n === 0 ? 'bu gün' : n === 1 ? 'sabah' : `${n} gün sonra`);
const contactOpts = (d: any): Opt[] => withBlank((d.contacts ?? []).map((c: any) => [String(c.id), c.name] as Opt));

export const lifeSpecs: Spec[] = [
  {
    id: 'gunler', parent: 'sexsi', title: 'Əhəmiyyətli günlər', addLabel: 'Yeni gün',
    load: async () => {
      const [rows, contacts] = await Promise.all([api<any[]>('GET', '/occasions'), api<any[]>('GET', '/contacts')]);
      return Object.assign(rows.sort((a, b) => a.days_left - b.days_left), { contacts });
    },
    homeText: (d: any[]) => { const n = d[0]; return n ? `${n.title}: ${inDays(n.days_left)}` : 'Ad günlərini yazın'; },
    tiles: (d: any[]) => [
      { k: 'Növbəti', v: d[0] ? inDays(d[0].days_left) : '—' },
      { k: 'Bu ay', v: String(d.filter((o) => o.days_left <= 30).length) },
    ],
    rows: (d: any[]) => d.map((o) => ({
      item: o, title: o.title,
      meta: [KIND[o.kind], fmtDay(o.next), o.turns ? (o.kind === 'birthday' ? `${o.turns} yaş` : `${o.turns}-ci il`) : null, o.note && `Fikir: ${o.note}`].filter(Boolean).join(' · '),
      pill: o.days_left <= 7 ? ([inDays(o.days_left), o.days_left <= 1 ? 'late' : 'wait'] as const) : ([`${o.days_left} gün`, ''] as const),
    })),
    form: crudForm('/occasions', [
      { key: 'title', label: 'Kimin / nə günü', kind: 'text', required: true, placeholder: 'Anam' },
      { key: 'kind', label: 'Növ', kind: 'select', options: Object.entries(KIND) as [string, string][] },
      { key: 'date', label: 'Tarix (il bilinirsə yaş hesablanır)', kind: 'date', required: true },
      { key: 'remind_days', label: 'Neçə gün əvvəl xatırladım', kind: 'int' },
      { key: 'contact_id', label: 'Əlaqə', kind: 'ref', options: contactOpts },
      { key: 'note', label: 'Hədiyyə fikri', kind: 'text' },
    ], 'Yeni gün', 'Günü düzəlt'),
  },
  {
    id: 'senedler', parent: 'sexsi', title: 'Sənədlər və müddətlər', addLabel: 'Yeni sənəd',
    load: async () => (await api<any[]>('GET', '/documents')).sort((a, b) => a.days_left - b.days_left),
    homeText: (d: any[]) => { const n = d[0]; return n ? (n.days_left < 0 ? `${n.title}: müddəti bitib` : `${n.title}: ${n.days_left} gün`) : 'Sənəd müddətlərini yazın'; },
    tiles: (d: any[]) => [
      { k: 'Sənəd', v: String(d.length) },
      { k: 'Yaxınlaşan', v: String(d.filter((x) => x.state === 'soon').length), alert: d.some((x) => x.state === 'soon') },
      { k: 'Bitib', v: String(d.filter((x) => x.state === 'expired').length), alert: d.some((x) => x.state === 'expired') },
    ],
    rows: (d: any[]) => d.map((x) => ({
      item: x, title: x.title,
      meta: [`Bitmə tarixi: ${fmtDay(x.expires_on)}`, x.note].filter(Boolean).join(' · '),
      pill: x.state === 'expired' ? (['Bitib', 'late'] as const) : x.state === 'soon' ? ([`${x.days_left} gün`, 'late'] as const) : ([`${x.days_left} gün`, ''] as const),
    })),
    form: crudForm('/documents', [
      { key: 'title', label: 'Sənəd', kind: 'text', required: true, placeholder: 'Pasport, sürücülük vəsiqəsi, sığorta' },
      { key: 'expires_on', label: 'Bitmə tarixi', kind: 'date', required: true },
      { key: 'remind_days', label: 'Neçə gün əvvəl xatırladım', kind: 'int' },
      { key: 'note', label: 'Qeyd', kind: 'text' },
    ], 'Yeni sənəd', 'Sənədi düzəlt'),
  },
  {
    id: 'alis', parent: 'sexsi', title: 'Alış siyahısı', addLabel: 'Yeni məhsul',
    load: () => api<any[]>('GET', '/shopping'),
    homeText: (d: any[]) => { const n = d.filter((i) => !i.done).length; return n ? `${n} məhsul alınmalıdır` : 'Siyahı boşdur'; },
    tiles: (d: any[]) => [{ k: 'Alınacaq', v: String(d.filter((i) => !i.done).length) }, { k: 'Alınıb', v: String(d.filter((i) => i.done).length) }],
    chips: [{ id: 'todo', label: 'Alınacaq' }, { id: 'done', label: 'Alınıb' }],
    defaultChip: 'todo',
    rows: (d: any[], chip) => d.filter((i) => (chip === 'done' ? i.done : !i.done)).map((i) => ({
      item: i, title: i.title, meta: i.qty ?? '', pill: i.done ? (['Alınıb', 'done'] as const) : undefined,
    })),
    topActions: [{ label: 'Alınanları sil', fields: [], run: async () => { await api('POST', '/shopping/clear-done'); } }],
    swipe: {
      right: { label: 'Alındı', hint: 'Alındı', show: (i) => !i.done, run: async (i) => { await api('PATCH', `/shopping/${i.id}`, { done: 1 }); } },
      left: { label: 'Geri qaytarıldı', hint: 'Geri', show: (i) => !!i.done, run: async (i) => { await api('PATCH', `/shopping/${i.id}`, { done: 0 }); } },
    },
    form: crudForm('/shopping', [
      { key: 'title', label: 'Nə', kind: 'text', required: true, placeholder: 'Süd' },
      { key: 'qty', label: 'Miqdar', kind: 'text', placeholder: '2 litr' },
    ], 'Yeni məhsul', 'Məhsulu düzəlt'),
  },
  {
    id: 'verdisler', parent: 'sexsi', title: 'Vərdişlər', addLabel: 'Yeni vərdiş',
    load: () => api<any[]>('GET', '/habits'),
    homeText: (d: any[]) => { const a = d.filter((h) => h.active); return a.length ? `${a.filter((h) => h.done_today).length}/${a.length} bu gün` : 'Vərdiş əlavə edin'; },
    tiles: (d: any[]) => {
      const a = d.filter((h) => h.active);
      return [
        { k: 'Bu gün', v: a.length ? `${a.filter((h) => h.done_today).length}/${a.length}` : '—' },
        { k: 'Ən uzun seriya', v: a.length ? `${Math.max(0, ...a.map((h) => h.streak))} gün` : '—' },
      ];
    },
    rows: (d: any[]) => d.map((h) => ({
      item: h, title: h.title,
      meta: `${h.week.map((x: boolean) => (x ? '●' : '○')).join(' ')} · seriya ${h.streak} gün`,
      pill: !h.active ? (['Dayandırılıb', ''] as const) : h.done_today ? (['Bu gün ✓', 'done'] as const) : (['Bu gün', 'wait'] as const),
    })),
    swipe: {
      right: { label: 'Qeyd olundu', hint: 'Etdim', show: (h) => !!h.active && !h.done_today, run: async (h) => { await api('POST', `/habits/${h.id}/check`, { done: true }); } },
      left: { label: 'Geri qaytarıldı', hint: 'Geri', show: (h) => !!h.done_today, run: async (h) => { await api('POST', `/habits/${h.id}/check`, { done: false }); } },
    },
    actions: (h) => [{
      label: h.done_today ? 'Bu günü geri qaytar' : 'Bu gün etdim', fields: [],
      run: async () => { await api('POST', `/habits/${h.id}/check`, { done: !h.done_today }); },
    }, ...(!h.done_today && h.streak === 0 ? [{ label: 'Dünən etdim', fields: [], run: async () => { const d = new Date(Date.parse(`${bakuToday()}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10); await api('POST', `/habits/${h.id}/check`, { done: true, day: d }); } }] : [])],
    form: crudForm('/habits', [
      { key: 'title', label: 'Vərdiş', kind: 'text', required: true, placeholder: 'Su içmək, gəzinti, oxumaq' },
      { key: 'active', label: 'Vəziyyət', kind: 'ref', options: [['1', 'Aktiv'], ['0', 'Dayandırılıb']] },
    ], 'Yeni vərdiş', 'Vərdişi düzəlt'),
  },
];
