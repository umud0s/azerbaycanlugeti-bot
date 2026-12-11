/* eslint-disable @typescript-eslint/no-explicit-any */
import { api, errorText } from '../api.js';
import { convertValues, esc, fmtQ, ICON_BACK, itemToInputs, openSheet, tabBar, toast, closeSheet } from '../ui.js';
import { fmtDay } from '../time.js';
import { formatAmount } from '../../../src/money/amount.js';
import { TRIP_FIELDS, countdown } from '../trip-fields.js';
import type { Field } from '../types.js';

type Detail = { trip: any; items: any[]; categories: string[] };
let cur: Detail | null = null;
let again: () => void = () => {};

const PACK: Field[] = [{ key: 'title', label: 'Əşya', kind: 'text', required: true, placeholder: 'məs. Günəş eynəyi' }];
const PLAN: Field[] = [
  { key: 'title', label: 'Nə edəcəksiniz', kind: 'text', required: true, placeholder: 'məs. Köhnə şəhəri gəzmək' },
  { key: 'day', label: 'Gün', kind: 'date' },
  { key: 'time', label: 'Saat', kind: 'text', placeholder: '14:30' },
];
const expenseFields = (cats: string[]): Field[] => [
  { key: 'title', label: 'Xərc', kind: 'text', required: true, placeholder: 'məs. Qatar bileti' },
  { key: 'amount_q', label: 'Məbləğ, ₼', kind: 'money', required: true },
  { key: 'category', label: 'Kateqoriya', kind: 'select', options: cats.map((c) => [c, c] as [string, string]) },
];

const range = (t: any): string => {
  if (!t.start_date) return t.dates_text ?? 'Tarix qoyulmayıb';
  const y = (t.end_date ?? t.start_date).slice(0, 4);
  return `${fmtDay(t.start_date)}${t.end_date ? ` – ${fmtDay(t.end_date)}` : ''} ${y}${t.duration_days ? ` · ${t.duration_days} gün` : ''}`;
};

const row = (i: any, sub: string, right = ''): string =>
  `<div class="trow"><button class="dot done${i.done ? ' on' : ''}" data-titem="toggle:${i.id}" aria-pressed="${i.done}" aria-label="${i.done ? 'Geri qaytar' : 'Hazırdır'}: ${esc(i.title)}"></button>` +
  `<button class="tbody" data-titem="edit:${i.id}"><span class="tt">${esc(i.title)}</span>${sub ? `<span class="ts">${esc(sub)}</span>` : ''}</button>${right}</div>`;

export async function tripView(id: number, rerender: () => void): Promise<string> {
  again = rerender;
  const d = await api<Detail>('GET', `/trips/${id}/detail`);
  cur = d;
  const t = d.trip;
  const pack = d.items.filter((i) => i.kind === 'pack');
  const plan = d.items.filter((i) => i.kind === 'plan');
  const exp = d.items.filter((i) => i.kind === 'expense');
  const cd = countdown(t);
  const over = !!t.budget_q && t.planned_q > t.budget_q;
  let h = `<div class="screen"><div class="top"><button class="back" data-go="seyahet">${ICON_BACK}Səyahətlər</button></div>`;
  h += `<div class="head3"><h1>${esc(t.place)}</h1><p class="note" style="margin:6px 0 0">${esc(range(t))}${cd ? ` · <b>${esc(cd)}</b>` : ''}</p></div>`;
  h += `<div class="tiles" style="margin-top:12px"><div class="tile"><div class="k">Büdcə</div><div class="v num">${t.budget_q ? esc(fmtQ(t.budget_q)) : '—'}</div></div>`
    + `<div class="tile${over ? ' alert' : ''}"><div class="k">Planlaşdırılan</div><div class="v num">${esc(fmtQ(t.planned_q))}</div></div>`
    + `<div class="tile"><div class="k">Xərclənib</div><div class="v num">${esc(fmtQ(t.spent_q))}</div></div></div>`;
  if (t.budget_q) h += `<div class="bar${over ? ' over' : ''}"><i style="width:${Math.min(100, Math.round((t.planned_q / t.budget_q) * 100))}%"></i></div>`
    + `<p class="note" style="margin:6px 0 0">${over ? `Büdcəni ${esc(fmtQ(t.planned_q - t.budget_q))} aşır` : `Büdcədən ${esc(fmtQ(t.budget_q - t.planned_q))} qalır`}</p>`;
  h += `<div class="top-actions"><button class="btn alt small" data-trip="edit">Düzəliş</button>${t.budget_q && t.start_date ? '<button class="btn alt small" data-trip="goal">Yığım hədəfi yarat</button>' : ''}</div>`;
  if (t.note) h += `<p class="note">${esc(t.note)}</p>`;

  h += `<p class="lh">Hazırlıq${pack.length ? ` · ${t.pack_done}/${t.pack_total}` : ''}</p>`;
  if (pack.length) h += `<div class="bar"><i style="width:${t.progress_auto}%"></i></div><div class="tlist">${pack.map((i) => row(i, '')).join('')}</div>`;
  else h += '<p class="empty">Götürüləcək əşyaları yazın, hazır olanları işarələyin.</p>';
  h += `<div class="top-actions"><button class="btn alt small" data-trip="add:pack">Əşya əlavə et</button><button class="btn alt small" data-trip="defaults">Hazır siyahı</button></div>`;

  h += '<p class="lh">Gün-gün plan</p>';
  if (plan.length) {
    let lastDay = '#';
    h += `<div class="tline">${plan.map((i) => {
      const head = i.day !== lastDay ? `<div class="tdh"><span></span><span class="tl"></span><b>${i.day ? esc(fmtDay(i.day)) : 'Günü seçilməyib'}</b></div>` : '';
      lastDay = i.day;
      return head + `<div class="tev"><span class="tm num">${esc(i.time ?? '')}</span><span class="tl"><button class="dot done${i.done ? ' on' : ''}" data-titem="toggle:${i.id}" aria-pressed="${i.done}" aria-label="${i.done ? 'Geri qaytar' : 'Hazırdır'}: ${esc(i.title)}"></button></span><button class="tbody" data-titem="edit:${i.id}"><span class="tt">${esc(i.title)}</span></button></div>`;
    }).join('')}</div>`;
  } else h += '<p class="empty">Hər gün üçün nə edəcəyinizi yazın.</p>';
  h += '<div class="top-actions"><button class="btn alt small" data-trip="add:plan">Plan əlavə et</button></div>';

  h += `<p class="lh">Xərclər${exp.length ? ` · ${exp.filter((i) => i.done).length}/${exp.length} ödənilib` : ''}</p>`;
  if (exp.length) h += `<div class="tlist">${exp.map((i) => row(i, i.category ?? '', `<span class="amt num">${esc(formatAmount(i.amount_q))}</span>`)).join('')}</div>`;
  else h += '<p class="empty">Bilet, yaşayış, yemək kimi xərcləri əvvəlcədən yazın, büdcə ilə müqayisə edək.</p>';
  h += '<div class="top-actions"><button class="btn alt small" data-trip="add:expense">Xərc əlavə et</button></div>';
  return h + `<div class="spacer"></div></div>${tabBar('sexsi')}`;
}

async function saved(msg: string): Promise<void> { toast(msg); again(); }

function openItem(kind: 'pack' | 'plan' | 'expense', item?: any): void {
  if (!cur) return;
  const id = cur.trip.id;
  const fields = kind === 'pack' ? PACK : kind === 'plan' ? PLAN : expenseFields(cur.categories);
  const titles = { pack: ['Yeni əşya', 'Əşyanı düzəlt'], plan: ['Yeni plan', 'Planı düzəlt'], expense: ['Yeni xərc', 'Xərci düzəlt'] }[kind];
  openSheet({
    title: item ? titles[1] : titles[0], fields, d: cur,
    values: item ? itemToInputs(fields, item) : (kind === 'expense' ? { category: cur.categories[0] } : kind === 'plan' ? { day: cur.trip.start_date ?? '' } : {}),
    onSubmit: async (raw) => {
      const v = convertValues(fields, raw, item ? 'update' : 'create');
      if (item) await api('PATCH', `/trip-items/${item.id}`, v); else await api('POST', `/trips/${id}/items`, { ...v, kind });
      await saved('Yadda saxlanıldı');
    },
    onDelete: item ? async () => { await api('DELETE', `/trip-items/${item.id}`); await saved('Silindi'); } : undefined,
  });
}

function openTripForm(): void {
  if (!cur) return;
  const t = cur.trip;
  openSheet({
    title: 'Səyahəti düzəlt', fields: TRIP_FIELDS, d: cur, values: itemToInputs(TRIP_FIELDS, t),
    onSubmit: async (raw) => { await api('PATCH', `/trips/${t.id}`, convertValues(TRIP_FIELDS, raw, 'update')); await saved('Yadda saxlanıldı'); },
    onDelete: async () => { await api('DELETE', `/trips/${t.id}`); toast('Silindi'); location.hash = 'seyahet'; },
  });
}

/** Səyahət ekranındakı toxunuşlar. Aid deyilsə false qaytarır. */
export function handleTripClick(el: HTMLElement): boolean {
  const it = el.closest<HTMLElement>('[data-titem]');
  if (it && cur) {
    const [act, sid] = it.dataset.titem!.split(':');
    const item = cur.items.find((x) => x.id === Number(sid));
    if (!item) return true;
    if (act === 'toggle') void api('PATCH', `/trip-items/${item.id}`, { done: !item.done }).then(() => again(), (e) => toast(errorText(e)));
    else openItem(item.kind, item);
    return true;
  }
  const tr = el.closest<HTMLElement>('[data-trip]');
  if (!tr || !cur) return false;
  const [act, arg] = tr.dataset.trip!.split(':');
  const id = cur.trip.id;
  if (act === 'edit') openTripForm();
  else if (act === 'add') openItem(arg as 'pack' | 'plan' | 'expense');
  else if (act === 'defaults') void api<{ added: number }>('POST', `/trips/${id}/pack-defaults`).then((r) => { toast(r.added ? `${r.added} əşya əlavə olundu` : 'Hamısı artıq siyahıdadır'); again(); }, (e) => toast(errorText(e)));
  else if (act === 'goal') void api<any>('POST', `/trips/${id}/savings-goal`).then((g) => { closeSheet(); toast(g.need_monthly_q ? `Yığım hədəfi yaradıldı. Ayda ${formatAmount(g.need_monthly_q)} ayırmaq lazımdır` : 'Yığım hədəfi yaradıldı'); }, (e) => toast(errorText(e)));
  return true;
}
