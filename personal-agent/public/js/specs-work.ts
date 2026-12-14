/* eslint-disable @typescript-eslint/no-explicit-any */
import { api } from './api.js';
import { formatAmount } from '../../src/money/amount.js';
import { bakuDay, periodRange } from '../../src/money/dates.js';
import { fmtDateTime, fmtDay, bakuToday, bakuLocalToIso } from './time.js';
import { crudForm, withBlank, pillFor, sum } from './specs-common.js';
import { toast, openInfo } from './ui.js';
import type { Spec, Field, Opt } from './types.js';
import { TRIP_FIELDS, TRIP_STATUS, countdown } from './trip-fields.js';

/** Əsas siyahıya bağlı seçimlər (müştəri, layihə) əlavə yüklənir: formadakı seçim siyahıları üçün. */
const loadLinked = async (path: string, want: ('contacts' | 'projects')[]): Promise<any> => {
  const [rows, contacts, projects] = await Promise.all([api<any[]>('GET', path), want.includes('contacts') ? api<any[]>('GET', '/contacts') : [], want.includes('projects') ? api<any[]>('GET', '/projects') : []]);
  return Object.assign(rows, { contacts, projects });
};
const contactOpts = (d: any): Opt[] => withBlank((d.contacts ?? []).map((c: any) => [String(c.id), c.name] as Opt));
const projectOpts = (d: any): Opt[] => withBlank((d.projects ?? []).filter((p: any) => p.status !== 'done').map((p: any) => [String(p.id), p.name] as Opt));
const nameOf = (list: any[] | undefined, id: number | null | undefined): string => (id ? (list ?? []).find((x) => x.id === id)?.name ?? '' : '');

const TASK_STATUS: Record<string, [string, '' | 'done' | 'wait' | 'late']> = {
  planned: ['Planlanıb', 'wait'], doing: ['Davam edir', ''], waiting: ['Gözləyir', 'wait'], done: ['Tamamlanıb', 'done'], late: ['Gecikib', 'late'],
};
const REPEAT_TEXT: Record<string, string> = { daily: 'hər gün', weekly: 'hər həftə', monthly: 'hər ay' };
const isOverdue = (t: any): boolean => t.status !== 'done' && !!t.due_at && t.due_at < new Date().toISOString();
const isLate = (t: any): boolean => t.status === 'late' || isOverdue(t);

const taskFields: Field[] = [
  { key: 'title', label: 'Başlıq', kind: 'text', required: true },
  { key: 'due_at', label: 'Tarix və saat', kind: 'datetime' },
  { key: 'assignee', label: 'Təyinat', kind: 'text', placeholder: 'Kim görəcək' },
  { key: 'form', label: 'Forma', kind: 'select', options: withBlank([['E-poçt', 'E-poçt'], ['Sənəd', 'Sənəd'], ['Zəng', 'Zəng'], ['Yerində', 'Yerində'], ['Onlayn', 'Onlayn']]) },
  { key: 'status', label: 'Status', kind: 'select', options: Object.entries(TASK_STATUS).filter(([k]) => k !== 'late').map(([k, v]) => [k, v[0]] as [string, string]) },
  { key: 'remind_before_min', label: 'Xatırlatma', kind: 'int', options: [], },
];
// xatırlatma üçün select kimi göstərilir, dəyər tam ədəd kimi oxunur
taskFields.splice(5, 0, { key: 'repeat', label: 'Təkrar', kind: 'select', options: [['', 'Təkrarlanmır'], ['daily', 'Hər gün'], ['weekly', 'Hər həftə (eyni gün)'], ['monthly', 'Hər ay (eyni gün)']] });
taskFields.push({ key: 'contact_id', label: 'Müştəri', kind: 'ref', options: contactOpts }, { key: 'project_id', label: 'Layihə', kind: 'ref', options: projectOpts });
taskFields[6] = { key: 'remind_before_min', label: 'Xatırlatma', kind: 'ref', options: [['', 'Yoxdur'], ['0', 'Vaxtında'], ['60', '1 saat əvvəl'], ['1440', '1 gün əvvəl']] };

const LOST_REASON: Record<string, string> = { budget: 'Büdcə çatmadı', timing: 'Vaxtı uyğun gəlmədi', silence: 'Cavab vermədilər', fit: 'Uyğun gəlmədi', other: 'Başqa səbəb' };
const PROP_PILL: Record<string, [string, '' | 'done' | 'wait' | 'late']> = { sent: ['Gözlənilir', 'wait'], talk: ['Danışıqda', ''], won: ['Qazanıldı', 'done'], lost: ['İtirildi', ''] };
const MEET_STATUS: Record<string, [string, '' | 'done' | 'wait' | 'late']> = { planned: ['Planlanıb', 'wait'], held: ['Keçirilib', 'done'], cancelled: ['Ləğv', ''] };
const PROJ_STATUS: Record<string, [string, '' | 'done' | 'wait' | 'late']> = { active: ['Aktiv', ''], waiting: ['Gözləyir', 'wait'], done: ['Bitib', 'done'] };
const MOVIE_STATUS: Record<string, [string, '' | 'done' | 'wait' | 'late']> = { to_watch: ['Baxılacaq', 'wait'], watched: ['Baxılıb', 'done'] };
const HEALTH_STATUS: Record<string, [string, '' | 'done' | 'wait' | 'late']> = { planned: ['Planlanıb', 'wait'], waiting: ['Gözləyir', 'wait'], done: ['Edilib', 'done'] };
const PRIORITY: Record<string, string> = { high: 'Yüksək', medium: 'Orta', low: 'Aşağı' };

const selOpts = (m: Record<string, [string, string]>) => Object.entries(m).map(([k, v]) => [k, v[0]] as [string, string]);

export const workSpecs: Spec[] = [
  {
    id: 'tapshiriqlar', parent: 'is', title: 'Tapşırıqlar', addLabel: 'Yeni tapşırıq',
    load: () => loadLinked('/tasks', ['contacts', 'projects']),
    homeText: (d: any[]) => { const open = d.filter((t) => t.status !== 'done'); return `${open.length} açıq, ${open.filter(isLate).length} gecikən`; },
    tiles: (d: any[]) => {
      const open = d.filter((t) => t.status !== 'done');
      const today = bakuToday();
      return [
        { k: 'Açıq', v: String(open.length) },
        { k: 'Bu gün', v: String(open.filter((t) => t.due_at && bakuDay(t.due_at) === today).length) },
        { k: 'Gecikən', v: String(open.filter(isLate).length), alert: open.some(isLate) },
      ];
    },
    chips: [{ id: '', label: 'Hamısı' }, { id: 'today', label: 'Bu gün' }, { id: 'late', label: 'Gecikən' }, { id: 'done', label: 'Bitən' }],
    rows: (d: any, chip) => d
      .filter((t: any) => chip === '' ? true : chip === 'done' ? t.status === 'done' : chip === 'late' ? t.status !== 'done' && isLate(t) : t.status !== 'done' && t.due_at && bakuDay(t.due_at) === bakuToday())
      .map((t: any) => ({
        item: t, title: t.title,
        meta: [t.due_at ? fmtDateTime(t.due_at) : 'Tarixsiz', t.assignee && `Təyinat: ${t.assignee}`, t.form && `Forma: ${t.form}`, t.repeat && `↻ ${REPEAT_TEXT[t.repeat]}`, nameOf(d.contacts, t.contact_id) && `Müştəri: ${nameOf(d.contacts, t.contact_id)}`, nameOf(d.projects, t.project_id) && `Layihə: ${nameOf(d.projects, t.project_id)}`].filter(Boolean).join(' · '),
        pill: t.status !== 'done' && isLate(t) ? (['Gecikib', 'late'] as const) : pillFor(TASK_STATUS, t.status),
      })),
    swipe: {
      right: { label: 'Tamamlandı', hint: 'Tamam', show: (t) => t.status !== 'done', run: async (t) => { await api('PATCH', `/tasks/${t.id}`, { status: 'done' }); } },
      left: {
        label: 'Sabaha keçirildi', hint: 'Sabaha', show: (t) => t.status !== 'done',
        run: async (t) => {
          const hm = t.due_at ? fmtDateTime(t.due_at).slice(-5) : '09:00';
          const tm = new Date(Date.parse(`${bakuToday()}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
          await api('PATCH', `/tasks/${t.id}`, { due_at: bakuLocalToIso(`${tm}T${/^\d\d:\d\d$/.test(hm) ? hm : '09:00'}`) });
        },
      },
    },
    form: crudForm('/tasks', taskFields, 'Yeni tapşırıq', 'Tapşırığı düzəlt'),
  },
  {
    id: 'gorushler', parent: 'is', title: 'Görüşlər', addLabel: 'Yeni görüş',
    load: () => loadLinked('/meetings', ['contacts']),
    homeText: (d: any[]) => { const w = periodRange('week', bakuToday()); return `Bu həftə ${d.filter((m) => m.at && bakuDay(m.at) >= w.from && bakuDay(m.at) <= w.to).length} görüş`; },
    tiles: (d: any[]) => {
      const w = periodRange('week', bakuToday());
      const noResult = d.filter((m) => m.status === 'held' && !m.result).length;
      return [
        { k: 'Bu həftə', v: String(d.filter((m) => m.at && bakuDay(m.at) >= w.from && bakuDay(m.at) <= w.to).length) },
        { k: 'Nəticəsi yazılmayıb', v: String(noResult), alert: noResult > 0 },
      ];
    },
    chips: [{ id: '', label: 'Hamısı' }, { id: 'planned', label: 'Planlanıb' }, { id: 'held', label: 'Keçirilib' }, { id: 'cancelled', label: 'Ləğv' }],
    rows: (d: any, chip) => d.filter((m: any) => !chip || m.status === chip).map((m: any) => ({
      item: m, title: m.topic,
      meta: [m.at ? fmtDateTime(m.at) : 'Tarixsiz', m.with_whom && `Kiminlə: ${m.with_whom}`, nameOf(d.contacts, m.contact_id) && `Müştəri: ${nameOf(d.contacts, m.contact_id)}`, m.place && m.place, m.status === 'held' && (m.result ? `Nəticə: ${m.result}` : 'Nəticə yazılmayıb')].filter(Boolean).join(' · '),
      pill: m.status === 'held' && !m.result ? (['Nəticə yoxdur', 'late'] as const) : pillFor(MEET_STATUS, m.status),
    })),
    form: {
      ...crudForm('/meetings', [
        { key: 'topic', label: 'Mövzu', kind: 'text', required: true },
        { key: 'at', label: 'Tarix və saat', kind: 'datetime' },
        { key: 'duration_min', label: 'Müddət', kind: 'ref', options: [['30', '30 dəqiqə'], ['45', '45 dəqiqə'], ['60', '1 saat'], ['90', '1,5 saat'], ['120', '2 saat'], ['180', '3 saat']] },
        { key: 'with_whom', label: 'Kiminlə', kind: 'text' },
        { key: 'place', label: 'Yer', kind: 'text' },
        { key: 'status', label: 'Status', kind: 'select', options: selOpts(MEET_STATUS) },
        { key: 'result', label: 'Nəticə', kind: 'text' },
        { key: 'contact_id', label: 'Müştəri', kind: 'ref', options: contactOpts },
      ], 'Yeni görüş', 'Görüşü düzəlt'),
      initial: (item): Record<string, string> => ({ duration_min: String(item?.duration_min ?? 60) }),
      submit: async (values, item) => {
        const saved: any = item ? await api('PATCH', `/meetings/${item.id}`, values) : await api('POST', '/meetings', values);
        if (saved.status === 'planned' && saved.at) {
          const hits = await api<any[]>('GET', `/meetings/conflicts?at=${encodeURIComponent(saved.at)}&duration=${saved.duration_min}&exclude=${saved.id}`);
          if (hits.length) setTimeout(() => toast(`Diqqət: bu vaxt başqa görüşlə üst-üstə düşür: ${hits.map((h: any) => h.topic).join(', ')}`), 700);
        }
      },
    },
  },
  {
    id: 'elaqeler', parent: 'is', title: 'Əlaqələr', addLabel: 'Yeni əlaqə',
    load: () => api<any[]>('GET', '/contacts'),
    homeText: (d: any[]) => `${d.length} əlaqə`,
    tiles: (d: any[]) => [
      { k: 'Cəmi', v: String(d.length) },
      { k: 'Yazmaq vaxtı', v: String(d.filter((c) => c.overdue).length), alert: d.some((c) => c.overdue) },
    ],
    chips: [{ id: '', label: 'Hamısı' }, { id: 'due', label: 'Yazmaq vaxtı' }],
    rows: (d: any[], chip) => d.filter((c) => !chip || c.overdue).map((c) => ({
      item: c, title: c.name,
      meta: [
        c.company, c.phone,
        c.last_contact ? `Son əlaqə: ${fmtDay(c.last_contact)} (${c.days_since === 0 ? 'bu gün' : `${c.days_since} gün əvvəl`})` : 'Əlaqə qeyd olunmayıb',
        c.meetings_n ? `${c.meetings_n} görüş` : null, c.paid_q ? `Ödəniş ${formatAmount(c.paid_q)}` : null, c.open_tasks_n ? `${c.open_tasks_n} açıq tapşırıq` : null,
      ].filter(Boolean).join(' · '),
      pill: c.overdue ? (['Yazmaq vaxtı', 'late'] as const) : undefined,
    })),
    form: crudForm('/contacts', [
      { key: 'name', label: 'Ad', kind: 'text', required: true },
      { key: 'phone', label: 'Telefon', kind: 'text', placeholder: '+994 50 000 00 00' },
      { key: 'company', label: 'Şirkət', kind: 'text' },
      { key: 'last_contact', label: 'Son əlaqə', kind: 'date' },
      { key: 'remind_days', label: 'Yazılmayanda xatırlat', kind: 'ref', options: [['0', 'Xatırlatma yoxdur'], ['14', '2 həftədən sonra'], ['30', '1 aydan sonra'], ['60', '2 aydan sonra'], ['90', '3 aydan sonra']] },
      { key: 'note', label: 'Qeyd', kind: 'text' },
    ], 'Yeni əlaqə', 'Əlaqəni düzəlt'),
    actions: (c) => [{
      label: 'Əlaqə saxladım', fields: [],
      run: async () => { await api('PATCH', `/contacts/${c.id}`, { last_contact: bakuToday() }); },
    }],
    history: async (c) => {
      const h = await api<{ meetings: any[]; payments: any[]; tasks: any[] }>('GET', `/contacts/${c.id}/history`);
      return { sections: [
        { h: 'Görüşlər', lines: h.meetings.map((m) => `${m.at ? fmtDateTime(m.at) : 'Tarixsiz'} · ${m.topic}${m.status === 'held' ? '' : m.status === 'cancelled' ? ' (ləğv)' : ' (planlanıb)'}${m.result ? ` — ${m.result}` : ''}`) },
        { h: 'Ödənişlər', lines: h.payments.map((p) => `${fmtDateTime(p.at)} · ${formatAmount(p.amount_q)}${p.note ? ` · ${p.note}` : ''}${p.status === 'expected' ? ' (gözlənilir)' : ''}`) },
        { h: 'Tapşırıqlar', lines: h.tasks.map((t) => `${t.status === 'done' ? '✓' : '○'} ${t.title}${t.due_at ? ` · ${fmtDateTime(t.due_at)}` : ''}`) },
      ] };
    },
  },
  {
    id: 'musteriqazanc', parent: 'is', title: 'Müştəri üzrə qazanc',
    reloadOnChip: true, defaultChip: 'all',
    chips: [{ id: 'all', label: 'Hamısı' }, { id: 'year', label: 'Bu il' }, { id: 'quiet', label: 'Sakit olanlar' }],
    load: (chip) => api<any>('GET', `/reports/customers?period=${chip === 'year' ? 'year' : 'all'}`),
    homeText: (d: any) => d.total_q ? `${formatAmount(d.total_q)} · ${d.paying} müştəri` : 'Hələ ödəniş yoxdur',
    tiles: (d: any) => [
      { k: 'Gətirilən', v: formatAmount(d.total_q) },
      { k: 'Ödəyən müştəri', v: String(d.paying) },
      { k: 'Sakit (3 ay+)', v: String(d.quiet_n), alert: d.quiet_n > 0 },
    ],
    rows: (d: any, chip) => d.rows.filter((r: any) => chip !== 'quiet' || r.quiet).map((r: any) => ({
      item: r, title: r.name,
      meta: [
        r.company,
        r.payments_n ? `${r.payments_n} ödəniş` : 'Hələ ödəniş yoxdur',
        r.last_activity ? (r.quiet_days === 0 ? 'Son əlaqə: bu gün' : `Son fəaliyyət: ${r.quiet_days} gün əvvəl`) : 'Fəaliyyət qeyd olunmayıb',
      ].filter(Boolean).join(' · '),
      amount: r.total_q ? formatAmount(r.total_q) : undefined,
      bar: r.total_q ? { pct: r.share_pct } : undefined,
      pill: r.quiet ? (['Sakit', 'late'] as const) : undefined,
    })),
  },
  {
    id: 'teklifler', parent: 'is', title: 'Təkliflər', addLabel: 'Yeni təklif',
    load: () => loadLinked('/proposals', ['contacts']),
    homeText: (d: any[]) => { const n = d.filter((p) => p.status === 'sent' || p.status === 'talk').length; return n ? `${n} açıq təklif` : 'Açıq təklif yoxdur'; },
    tiles: (d: any[]) => {
      const open = d.filter((p) => p.status === 'sent' || p.status === 'talk');
      const won = d.filter((p) => p.status === 'won').length, lost = d.filter((p) => p.status === 'lost').length;
      return [
        { k: 'Açıq', v: formatAmount(sum(open.map((p) => p.amount_q))) },
        { k: 'Ehtimalla', v: formatAmount(sum(open.map((p) => p.weighted_q))) },
        { k: 'Qazanma', v: won + lost ? `${Math.round((won / (won + lost)) * 100)}%` : '—' },
      ];
    },
    chips: [{ id: 'open', label: 'Açıq' }, { id: 'won', label: 'Qazanılıb' }, { id: 'lost', label: 'İtirilib' }],
    defaultChip: 'open',
    rows: (d: any[], chip) => d.filter((p) => chip === 'won' ? p.status === 'won' : chip === 'lost' ? p.status === 'lost' : p.status === 'sent' || p.status === 'talk').map((p) => ({
      item: p, title: p.title,
      meta: [
        p.contact_name && `Müştəri: ${p.contact_name}`,
        p.status === 'lost' && p.lost_reason && `Səbəb: ${LOST_REASON[p.lost_reason]}`,
        (p.status === 'sent' || p.status === 'talk') && p.quiet_days >= 3 && `${p.quiet_days} gündür sakitlik`,
        (p.status === 'sent' || p.status === 'talk') && p.decision_date && `Cavab günü: ${fmtDay(p.decision_date)}`,
        p.last_price_q && p.status !== 'won' ? `Bu müştəriyə əvvəl: ${formatAmount(p.last_price_q)}` : null,
      ].filter(Boolean).join(' · ') || 'Cavab günü qoyulmayıb',
      amount: formatAmount(p.amount_q),
      pill: p.overdue ? (['Cavab gecikir', 'late'] as const) : (p.quiet_days >= 3 && (p.status === 'sent' || p.status === 'talk')) ? (['Yazmaq vaxtı', 'late'] as const) : PROP_PILL[p.status],
    })),
    form: crudForm('/proposals', [
      { key: 'title', label: 'Təklif', kind: 'text', required: true, placeholder: 'Sayt hazırlanması' },
      { key: 'amount_q', label: 'Qiymət, ₼', kind: 'money', required: true },
      { key: 'contact_id', label: 'Müştəri', kind: 'ref', options: contactOpts },
      { key: 'decision_date', label: 'Cavab gözlənilən gün', kind: 'date' },
      { key: 'status', label: 'Vəziyyət', kind: 'select', options: [['sent', 'Cavab gözlənilir'], ['talk', 'Danışıqdadır'], ['won', 'Qazanıldı'], ['lost', 'İtirildi']] },
      { key: 'note', label: 'Qeyd', kind: 'text' },
    ], 'Yeni təklif', 'Təklifi düzəlt'),
    actions: (p) => (p.status === 'won' || p.status === 'lost') ? [{
      label: 'Yenidən aç', fields: [],
      run: async () => { await api('PATCH', `/proposals/${p.id}`, { status: 'sent' }); },
    }] : [
      {
        label: 'Mesaj mətni', fields: [],
        run: async () => {
          try { await navigator.clipboard.writeText(p.draft); toast('Mətn köçürüldü'); } catch { /* köçürmək mümkün olmadı */ }
          openInfo(p.title, [{ h: 'Müştəriyə yazın', lines: [p.draft] }]);
        },
      },
      { label: 'Yazdım', fields: [], run: async () => { await api('PATCH', `/proposals/${p.id}`, { followed_at: bakuToday() }); toast('Qeyd olundu, sayğac sıfırlandı'); } },
      ...(p.status === 'sent' ? [{ label: 'Danışıqdadır', fields: [], run: async () => { await api('PATCH', `/proposals/${p.id}`, { status: 'talk' }); } }] : []),
      { label: 'Qazanıldı', fields: [], run: async () => { await api('PATCH', `/proposals/${p.id}`, { status: 'won' }); } },
      {
        label: 'İtirildi',
        fields: [{ key: 'lost_reason', label: 'Səbəb', kind: 'select', required: true, options: Object.entries(LOST_REASON) as [string, string][] }],
        run: async (v) => { await api('PATCH', `/proposals/${p.id}`, { status: 'lost', lost_reason: v.lost_reason }); },
      },
    ],
  },
  {
    id: 'layiheler', parent: 'is', title: 'Layihələr', addLabel: 'Yeni layihə',
    load: () => api<any[]>('GET', '/projects'),
    homeText: (d: any[]) => `${d.filter((p) => p.status === 'active').length} aktiv layihə`,
    tiles: (d: any[]) => {
      const inc = sum(d.map((p) => p.income_q)); const exp = sum(d.map((p) => p.expense_q));
      return [
        { k: 'Aktiv', v: String(d.filter((p) => p.status === 'active').length) },
        { k: 'Gəlir', v: formatAmount(inc) },
        { k: 'Mənfəət', v: `${inc - exp > 0 ? '+' : ''}${formatAmount(inc - exp)}`, alert: inc - exp < 0 },
      ];
    },
    chips: [{ id: '', label: 'Hamısı' }, { id: 'active', label: 'Aktiv' }, { id: 'waiting', label: 'Gözləyən' }, { id: 'done', label: 'Bitmiş' }],
    rows: (d: any[], chip) => d.filter((p) => !chip || p.status === chip).map((p) => ({
      item: p, title: p.name,
      meta: [
        p.kind && `Növ: ${p.kind}`, p.due_date && `Son tarix: ${p.due_date}`,
        (p.income_q || p.expense_q) ? `Gəlir ${formatAmount(p.income_q)} · Xərc ${formatAmount(p.expense_q)}` : null,
        p.budget_q && `Büdcə: ${formatAmount(p.budget_q)}${p.expense_q > p.budget_q ? ' (aşılıb)' : ''}`,
      ].filter(Boolean).join(' · '),
      amount: (p.income_q || p.expense_q) ? `${p.profit_q > 0 ? '+' : ''}${formatAmount(p.profit_q)}` : undefined,
      late: p.profit_q < 0 || (p.budget_q && p.expense_q > p.budget_q),
      pill: pillFor(PROJ_STATUS, p.status), bar: { pct: p.progress },
    })),
    history: async (p) => {
      const h = await api<{ tasks: any[] }>('GET', `/projects/${p.id}/history`);
      return { sections: [{ h: 'Bağlı tapşırıqlar', lines: h.tasks.map((t) => `${t.status === 'done' ? '✓' : '○'} ${t.title}${t.due_at ? ` · ${fmtDateTime(t.due_at)}` : ''}`) }] };
    },
    form: crudForm('/projects', [
      { key: 'name', label: 'Ad', kind: 'text', required: true },
      { key: 'kind', label: 'Növ', kind: 'select', options: withBlank(['Veb', 'Məhsul', 'Daxili', 'Əməliyyat', 'Satış'].map((x) => [x, x] as [string, string])) },
      { key: 'status', label: 'Status', kind: 'select', options: selOpts(PROJ_STATUS) },
      { key: 'progress', label: 'Hazırlıq, %', kind: 'int' },
      { key: 'due_date', label: 'Son tarix', kind: 'date' },
      { key: 'budget_q', label: 'Büdcə, ₼', kind: 'money' },
    ], 'Yeni layihə', 'Layihəni düzəlt'),
  },
  {
    id: 'saglamliq', parent: 'sexsi', title: 'Sağlamlıq', addLabel: 'Yeni qeyd',
    load: () => api<any[]>('GET', '/health-entries'),
    homeText: (d: any[]) => `${d.filter((h) => h.status !== 'done').length} qeyd gözləyir`,
    tiles: (d: any[]) => {
      const today = bakuToday();
      return [
        { k: 'Gözləyən', v: String(d.filter((h) => h.status !== 'done').length) },
        { k: 'Bu gün', v: String(d.filter((h) => h.at && bakuDay(h.at) === today).length) },
      ];
    },
    chips: [{ id: '', label: 'Hamısı' }, ...['Dərman', 'Həkim', 'Analiz', 'İdman', 'Ölçü'].map((x) => ({ id: x, label: x }))],
    rows: (d: any[], chip) => d.filter((h) => !chip || h.kind === chip).map((h) => ({
      item: h, title: h.title, meta: [h.kind, h.at && fmtDateTime(h.at)].filter(Boolean).join(' · '), pill: pillFor(HEALTH_STATUS, h.status),
    })),
    form: crudForm('/health-entries', [
      { key: 'title', label: 'Nə', kind: 'text', required: true },
      { key: 'kind', label: 'Növ', kind: 'select', options: withBlank(['Dərman', 'Həkim', 'Analiz', 'İdman', 'Ölçü'].map((x) => [x, x] as [string, string])) },
      { key: 'at', label: 'Tarix və saat', kind: 'datetime' },
      { key: 'status', label: 'Status', kind: 'select', options: selOpts(HEALTH_STATUS) },
      { key: 'remind_before_min', label: 'Xatırlatma', kind: 'ref', options: [['', 'Yoxdur'], ['0', 'Vaxtında'], ['60', '1 saat əvvəl'], ['1440', '1 gün əvvəl']] },
    ], 'Yeni qeyd', 'Qeydi düzəlt'),
  },
  {
    id: 'filmler', parent: 'sexsi', title: 'Baxılacaq filmlər', addLabel: 'Yeni film',
    load: () => api<any[]>('GET', '/movies'),
    homeText: (d: any[]) => `${d.filter((m) => m.status === 'to_watch').length} film gözləyir`,
    tiles: (d: any[]) => [
      { k: 'Gözləyən', v: String(d.filter((m) => m.status === 'to_watch').length) },
      { k: 'Baxılıb', v: String(d.filter((m) => m.status === 'watched').length) },
    ],
    chips: [{ id: '', label: 'Hamısı' }, { id: 'to_watch', label: 'Baxılacaq' }, { id: 'watched', label: 'Baxılıb' }],
    rows: (d: any[], chip) => d.filter((m) => !chip || m.status === chip).map((m) => ({
      item: m, title: m.title,
      meta: [m.imdb_rating && `IMDb ${String(m.imdb_rating).replace('.', ',')}`, m.genre, m.year, m.runtime_min && `${m.runtime_min} dəq`, m.where_to_watch && `Harada: ${m.where_to_watch}`].filter(Boolean).join(' · '),
      thumb: m.poster_url ?? undefined,
      pill: m.status === 'watched' && m.rating ? ([`Baxılıb · ${m.rating}/10`, 'done'] as const) : pillFor(MOVIE_STATUS, m.status),
    })),
    actions: (item: any) => [{ label: 'IMDb məlumatını yenilə', fields: [], run: async () => { await api('POST', `/movies/${item.id}/lookup`); } }],
    form: {
      ...crudForm('/movies', [
      { key: 'title', label: 'Film adı', kind: 'text', required: true },
      { key: 'genre', label: 'Janr', kind: 'text' },
      { key: 'year', label: 'İl', kind: 'int' },
      { key: 'runtime_min', label: 'Müddət, dəqiqə', kind: 'int' },
      { key: 'where_to_watch', label: 'Harada baxmaq olar', kind: 'text' },
      { key: 'with_whom', label: 'Kiminlə', kind: 'text' },
      { key: 'status', label: 'Status', kind: 'select', options: selOpts(MOVIE_STATUS) },
      { key: 'rating', label: 'Qiymət, 1–10', kind: 'int' },
    ], 'Yeni film', 'Filmi düzəlt'),
      /** Yeni film əlavə olunanda OMDb açarı varsa, IMDb reytinqi və afişa avtomatik gəlir. */
      submit: async (values, item) => {
        if (item) { await api('PATCH', `/movies/${item.id}`, values); return; }
        const created = await api<any>('POST', '/movies', values);
        const { connected } = await api<{ connected: boolean }>('GET', '/settings/omdb');
        if (connected) { try { await api('POST', `/movies/${created.id}/lookup`); } catch { /* tapılmadısa film adı ilə qalır */ } }
      },
    },
  },
  {
    id: 'ev', parent: 'sexsi', title: 'Ev üçün fikirlər', addLabel: 'Yeni fikir',
    load: () => api<any[]>('GET', '/home-ideas'),
    homeText: (d: any[]) => `${d.filter((i) => i.status !== 'done').length} fikir, ${formatAmount(sum(d.filter((i) => i.status !== 'done').map((i) => i.est_price_q ?? 0)))}`,
    tiles: (d: any[]) => [
      { k: 'Fikir', v: String(d.filter((i) => i.status !== 'done').length) },
      { k: 'Təxmini cəmi', v: formatAmount(sum(d.filter((i) => i.status !== 'done').map((i) => i.est_price_q ?? 0))) },
    ],
    chips: [{ id: '', label: 'Hamısı' }, { id: 'high', label: 'Təcili' }, { id: 'later', label: 'Sonra' }],
    rows: (d: any[], chip) => d.filter((i) => !chip || (chip === 'high' ? i.priority === 'high' : i.priority !== 'high')).map((i) => ({
      item: i, title: i.title, meta: [i.room, `Prioritet: ${PRIORITY[i.priority] ?? i.priority}`].filter(Boolean).join(' · '),
      amount: i.est_price_q ? formatAmount(i.est_price_q) : undefined,
      pill: i.status === 'done' ? (['Edilib', 'done'] as const) : undefined,
    })),
    form: crudForm('/home-ideas', [
      { key: 'title', label: 'Nə', kind: 'text', required: true },
      { key: 'room', label: 'Hansı otaq', kind: 'select', options: withBlank(['Mətbəx', 'Qonaq otağı', 'Yataq otağı', 'Hamam otağı', 'Dəhliz', 'Balkon'].map((x) => [x, x] as [string, string])) },
      { key: 'est_price_q', label: 'Təxmini qiymət, ₼', kind: 'money' },
      { key: 'priority', label: 'Prioritet', kind: 'select', options: [['high', 'Yüksək'], ['medium', 'Orta'], ['low', 'Aşağı']] },
      { key: 'status', label: 'Status', kind: 'select', options: [['idea', 'Fikir'], ['planned', 'Planlanıb'], ['done', 'Edilib']] },
    ], 'Yeni fikir', 'Fikri düzəlt'),
  },
  {
    id: 'seyahet', parent: 'sexsi', title: 'Səyahət planları', addLabel: 'Yeni səyahət',
    load: () => api<any[]>('GET', '/trips'),
    rowGo: (t) => `seyahet/${t.id}`,
    homeText: (d: any[]) => {
      const next = d.filter((t) => t.phase === 'upcoming').sort((a, b) => a.days_to_start - b.days_to_start)[0];
      return next ? `${next.place}: ${countdown(next)}` : `${d.filter((t) => t.status !== 'done').length} plan`;
    },
    tiles: (d: any[]) => {
      const live = d.filter((t) => t.status !== 'done' && t.phase !== 'past');
      const next = live.filter((t) => t.phase === 'upcoming').sort((a, b) => a.days_to_start - b.days_to_start)[0];
      return [
        { k: 'Yaxın səyahət', v: next ? countdown(next)! : '—' },
        { k: 'Planlar', v: String(live.length) },
        { k: 'Büdcə cəmi', v: formatAmount(sum(live.map((t) => t.budget_q ?? 0))) },
      ];
    },
    chips: [{ id: 'soon', label: 'Gələcək' }, { id: 'past', label: 'Keçmiş' }, { id: '', label: 'Hamısı' }],
    defaultChip: 'soon',
    rows: (d: any[], chip) => d.filter((t) => chip === 'past' ? (t.phase === 'past' || t.status === 'done') : chip === 'soon' ? (t.phase !== 'past' && t.status !== 'done') : true).map((t) => ({
      item: t, title: t.place,
      meta: [
        t.start_date ? `${fmtDay(t.start_date)}${t.end_date ? ` – ${fmtDay(t.end_date)}` : ''} ${(t.end_date ?? t.start_date).slice(0, 4)}` : t.dates_text,
        t.duration_days && `${t.duration_days} gün`,
        t.pack_total ? `Əşyalar ${t.pack_done}/${t.pack_total}` : null,
        t.budget_q ? `Büdcə ${formatAmount(t.budget_q)}` : null,
      ].filter(Boolean).join(' · ') || 'Tarix qoyulmayıb',
      amount: t.spent_q ? formatAmount(t.spent_q) : undefined,
      pill: t.phase ? ([countdown(t)!, t.phase === 'ongoing' ? 'done' : t.phase === 'past' ? 'done' : t.days_to_start <= 3 ? 'late' : 'wait'] as const) : pillFor(TRIP_STATUS, t.status),
      bar: t.progress_auto ? { pct: t.progress_auto } : undefined,
    })),
    topActions: [{ label: 'Beynimə tapşır', fields: [], run: async () => {}, prefill: async () => { location.hash = 'seyahet/ask'; return null; } }],
    form: crudForm('/trips', TRIP_FIELDS, 'Yeni səyahət', 'Səyahəti düzəlt'),
  },
];
