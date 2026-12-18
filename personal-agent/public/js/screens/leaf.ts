/* eslint-disable @typescript-eslint/no-explicit-any */
import { sectionById, specById } from '../specs.js';
import { convertValues, esc, ICON_BACK, ICON_PLUS, itemToInputs, openSheet, openInfo, toast, closeSheet } from '../ui.js';
import { errorText } from '../api.js';
import type { ActionDef, RowView, Spec } from '../types.js';

type State = { spec: Spec; d: any; chip: string; rows: RowView[] };
let state: State | null = null;
let rerender: () => void = () => {};

function rowHtml(r: RowView, i: number, spec?: Spec): string {
  const right = [
    r.amount ? `<span class="amt num${r.late ? ' late' : ''}">${esc(r.amount)}</span>` : '',
    r.pill ? `<span class="pill ${r.pill[1]}">${esc(r.pill[0])}</span>` : '',
  ].join('');
  const bar = r.bar ? `<div class="bar${r.bar.over ? ' over' : ''}"><i style="width:${Math.min(100, Math.max(0, r.bar.pct))}%"></i></div>` : '';
  const sw = (k: 'right' | 'left', a: string) => { const d = spec?.swipe?.[k]; return r.item && d && (!d.show || d.show(r.item)) ? ` ${a}="${esc(d.hint ?? d.label)}"` : ''; };
  const attrs = r.item ? ` data-row="${i}" role="button" tabindex="0"${sw('right', 'data-sw-r')}${sw('left', 'data-sw-l')}` : '';
  if (r.head) return `<div class="dayhead"><span>${esc(r.title)}</span><span class="num">${esc(r.meta)}</span></div>`;
  const thumb = r.thumb ? `<img class="thumb" src="${esc(r.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer" width="46" height="68">` : '';
  return `<div class="item"${attrs}>${thumb}<div class="l"><div class="t">${esc(r.title)}</div><div class="m num">${esc(r.meta)}</div>${bar}</div><div class="r">${right}</div></div>`;
}

const EMPTY: Record<string, string> = {
  hesablar: 'İlk hesabı əlavə edin, qalıq görünsün.',
  gelirler: 'İlk gəliri yazın, ay üzrə cəm burada toplanacaq.',
  xercler: 'İlk xərci yazın, hara getdiyi aydın olsun.',
  borclar: 'Borc varsa əlavə edin, ödəniş günü xatırladım.',
  kommunal: 'Kommunal ödənişi əlavə edin, vaxtından əvvəl xəbər verim.',
  daimi: 'Hər ay təkrarlanan ödənişi bir dəfə yazın, qalanını mən izləyim.',
  budce: 'Bir kateqoriya üçün limit qoyun, aşanda deyim.',
  gunler: 'Ad günlərini və ildönümlərini yazın, vaxtından əvvəl xatırladım.',
  senedler: 'Pasport, sığorta, vəsiqə: bitmə tarixini yazın, yeniləmək vaxtı gələndə deyim.',
  alis: 'Alınacaq şeyi yazın. Alanda sağa sürüşdürün.',
  verdisler: 'Hər gün etmək istədiyiniz bir vərdiş əlavə edin, seriyanı mən sayım.',
  tapshiriqlar: 'İlk tapşırığı yazın, vaxtı çatanda xatırladım.',
  gorushler: 'Görüşü əlavə edin, üst-üstə düşsə xəbər verim.',
  layiheler: 'Layihə açın, gəlir və xərcini ona bağlayın.',
  saglamliq: 'Həkim və ya analiz qeydini əlavə edin.',
  dermanlar: 'Dərmanı və saatlarını yazın, vaxtı çatanda xatırladım.',
  olcmeler: 'İlk çəki və ya nəbz ölçünüzü yazın, qrafik özü qurulsun.',
  filmler: 'Baxmaq istədiyiniz filmi yazın, reytinqi özüm gətirim.',
  ev: 'Ev üçün ilk fikri yazın.',
  seyahet: 'Getmək istədiyiniz yeri yazın, plan sonra gəlsin.',
};
const emptyHtml = (spec: Spec, chip: string): string => {
  const first = spec.chips?.[0]?.id ?? '';
  const text = spec.chips && chip !== first ? 'Bu süzgəcə uyğun heç nə yoxdur.' : (EMPTY[spec.id] ?? 'Burada hələ heç nə yoxdur. İlk qeydi əlavə edin.');
  const add = spec.form && (!spec.chips || chip === first) ? `<button class="btn alt small" data-add>${esc(spec.addLabel ?? 'Əlavə et')}</button>` : '';
  return `<div class="empty2"><p>${esc(text)}</p>${add}</div>`;
};

/** «+» düyməsindən gələndə yeni qeyd formasını dərhal açır. */
export function openAddForm(specId: string): void { if (state?.spec.id === specId) openForm(); }

export async function leafView(id: string, onChange: () => void): Promise<string> {
  const spec = specById(id)!;
  rerender = onChange;
  const chip = state && state.spec.id === id ? state.chip : (spec.defaultChip ?? spec.chips?.[0]?.id ?? '');
  const d = await spec.load(chip);
  const rows = spec.rows(d, chip);
  state = { spec, d, chip, rows };
  const par = sectionById(spec.parent) ?? { id: '', title: 'Bu gün' };
  let h = `<div class="screen"><div class="top"><button class="back" data-go="${par.id}">${ICON_BACK}${esc(par.title)}</button></div>`;
  h += `<div class="head3"><h1>${esc(spec.title)}</h1></div>`;
  const tiles = spec.tiles(d);
  if (tiles.length) h += `<div class="tiles" style="margin-top:12px">${tiles.map((t) => `<div class="tile${t.alert ? ' alert' : ''}"><div class="k">${esc(t.k)}</div><div class="v num">${esc(t.v)}</div></div>`).join('')}</div>`;
  if (spec.topActions?.length || spec.download) {
    const dl = spec.download?.(chip);
    h += `<div class="top-actions">${(spec.topActions ?? []).map((a, i) => `<button class="btn alt small" data-top="${i}">${esc(a.label)}</button>`).join('')}${dl ? `<a class="btn alt small" href="${esc(dl.href)}" download>${esc(dl.label)}</a>` : ''}</div>`;
  }
  if (spec.chips) {
    h += `<div class="chips" style="margin-top:14px" role="group" aria-label="Süzgəc">${spec.chips.map((c) => `<button class="chip" data-chip="${esc(c.id)}" aria-pressed="${c.id === chip}">${esc(c.label)}</button>`).join('')}</div>`;
  }
  if (spec.extra) h += `<div class="extra" style="margin-top:12px">${spec.extra(d, chip)}</div>`;
  h += '<div class="rows" style="margin-top:12px">';
  h += rows.length ? rows.map((r, i) => rowHtml(r, i, spec)).join('') : emptyHtml(spec, chip);
  h += '</div>';
  if (spec.form) h += `<div class="spacer"></div><button class="fab" data-add="1">${ICON_PLUS}${esc(spec.addLabel ?? 'Əlavə et')}</button>`;
  return h + '</div>';
}

async function done(msg: string): Promise<void> {
  toast(msg);
  rerender();
}

function openAction(a: ActionDef, item: any | undefined): void {
  if (!state) return;
  const { d } = state;
  openSheet({
    title: a.label, fields: a.fields, d, submitLabel: a.label,
    values: a.initial ? a.initial(item, d) : {},
    onSubmit: async (raw) => { await a.run(convertValues(a.fields, raw, 'create'), item, d); await done('Hazırdır'); },
  });
}

function openForm(item?: any, preset?: Record<string, string>): void {
  if (!state?.spec.form) return;
  const { spec, d } = state;
  const f = spec.form!;
  openSheet({
    title: f.title(item), fields: f.fields, d,
    values: { ...itemToInputs(f.fields, item), ...(f.initial ? f.initial(item, d) : {}), ...(preset ?? {}) },
    onSubmit: async (raw) => { await f.submit(convertValues(f.fields, raw, item ? 'update' : 'create'), item, d); await done('Yadda saxlanıldı'); },
    onDelete: item && f.remove ? async () => { await f.remove!(item); await done('Silindi'); } : undefined,
    extra: item && (spec.actions || spec.history) ? [
      ...(spec.history ? [{ label: 'Tarixçə', run: () => { void spec.history!(item, d).then((h) => { closeSheet(); openInfo(f.title(item), h.sections); }).catch((e) => toast(errorText(e))); } }] : []),
      ...(spec.actions ? spec.actions(item, d).map((a) => ({ label: a.label, run: () => { closeSheet(); if (a.fields.length) openAction(a, item); else void a.run({}, item, d).then(() => done('Hazırdır')).catch((e) => toast(errorText(e))); } })) : []),
    ] : undefined,
  });
}

/** Sətri sürüşdürmə ilə idarə: sağa — əsas əməliyyat, sola — ikinci. */
export function handleLeafSwipe(row: HTMLElement, dir: 'right' | 'left'): boolean {
  if (!state) return false;
  const r = state.rows[Number(row.dataset.row)];
  const def = state.spec.swipe?.[dir];
  if (!r?.item || !def || (def.show && !def.show(r.item))) return false;
  void def.run(r.item, state.d).then(() => done(def.label), (e) => { toast(errorText(e)); rerender(); });
  return true;
}

export function handleLeafClick(el: HTMLElement): boolean {
  if (!state) return false;
  const row = el.closest<HTMLElement>('[data-row]');
  if (row) { const r = state.rows[Number(row.dataset.row)]; if (r?.item) { if (state.spec.rowGo) location.hash = state.spec.rowGo(r.item); else openForm(r.item); } return true; }
  if (el.closest('[data-add]')) { openForm(); return true; }
  const top = el.closest<HTMLElement>('[data-top]');
  if (top) { const a = state.spec.topActions![Number(top.dataset.top)];
    if (a.prefill) { void a.prefill(state.d).then((v) => { if (v) openForm(undefined, v); }).catch((e) => toast(errorText(e))); return true; }
    if (a.fields.length) openAction(a, undefined); else void a.run({}, undefined, state.d).then(() => done('Hazırdır')).catch((e) => toast(errorText(e))); return true; }
  const chip = el.closest<HTMLElement>('[data-chip]');
  if (chip) { state.chip = chip.dataset.chip!; rerender(); return true; }
  return false;
}
