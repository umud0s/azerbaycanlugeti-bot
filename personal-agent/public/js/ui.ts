/* eslint-disable @typescript-eslint/no-explicit-any */
import { parseAmount } from '../../src/money/amount.js';
import { bakuLocalToIso, isoToBakuLocal, qToInput } from './time.js';
import { errorText } from './api.js';
import { play } from './sound.js';
import type { Field, Opt, Values } from './types.js';

export const esc = (s: unknown): string =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export const ICON_ARROW = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
export const ICON_BACK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>';
export const ICON_PLUS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';

export function toast(msg: string): void {
  const t = document.createElement('div');
  t.className = 'toast';
  t.setAttribute('role', 'status');
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2200);
}

function optionsOf(f: Field, d: any): Opt[] {
  return typeof f.options === 'function' ? f.options(d) : (f.options ?? []);
}

/** Forma sahələrinin xam mətnini API dəyərlərinə çevirir. Səhv olsa Error atır (mesaj istifadəçiyə göstərilir). */
export function convertValues(fields: Field[], raw: Record<string, string>, mode: 'create' | 'update'): Values {
  const out: Values = {};
  for (const f of fields) {
    const v = (raw[f.key] ?? '').trim();
    let val: unknown = null;
    if (v === '') {
      if (f.required) throw new Error(`«${f.label}» boş ola bilməz.`);
    } else if (f.kind === 'money') {
      if (f.allowZero && /^0([.,]0{1,2})?$/.test(v)) { out[f.key] = 0; continue; }
      try { val = parseAmount(v); } catch { throw new Error(`«${f.label}» düzgün məbləğ deyil.`); }
    } else if (f.kind === 'int' || f.kind === 'ref') {
      const n = Number(v);
      if (!Number.isInteger(n)) throw new Error(`«${f.label}» düzgün deyil.`);
      val = n;
    } else if (f.kind === 'decimal') {
      if (!/^\d+([.,]\d+)?$/.test(v)) throw new Error(`«${f.label}» düzgün deyil.`);
      val = Number(v.replace(',', '.'));
    } else if (f.kind === 'datetime') {
      try { val = bakuLocalToIso(v); } catch { throw new Error(`«${f.label}» düzgün deyil.`); }
    } else {
      val = v;
    }
    if (val === null && mode === 'create') continue;
    out[f.key] = val;
  }
  return out;
}

export function itemToInputs(fields: Field[], item: any): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of fields) {
    const v = item?.[f.key];
    if (v === null || v === undefined) { out[f.key] = ''; continue; }
    out[f.key] = f.kind === 'datetime' ? isoToBakuLocal(v) : f.kind === 'money' ? qToInput(v) : String(v);
  }
  return out;
}

export type SheetOpts = {
  title: string;
  fields: Field[];
  values: Record<string, string>;
  d: any;
  submitLabel?: string;
  onSubmit: (raw: Record<string, string>) => Promise<void>;
  onDelete?: () => Promise<void>;
  extra?: { label: string; run: () => void }[];
};

export function openSheet(o: SheetOpts): void {
  closeSheet(true);
  const w = document.createElement('div');
  w.id = 'sheetwrap';
  play('open');
  let html = `<div class="scrim" data-sheet-scrim="1"><div class="sheet" role="dialog" aria-label="${esc(o.title)}"><h2>${esc(o.title)}</h2>`;
  o.fields.forEach((f, i) => {
    const id = `f_${i}`;
    const val = o.values[f.key] ?? '';
    html += `<div class="field"><label for="${id}">${esc(f.label)}${f.required ? ' *' : ''}</label>`;
    if (f.kind === 'select' || f.kind === 'ref') {
      const opts = optionsOf(f, o.d);
      html += `<select id="${id}" data-key="${esc(f.key)}">${opts.map(([v, l]) => `<option value="${esc(v)}"${v === val ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
    } else {
      const type = f.kind === 'datetime' ? 'datetime-local' : f.kind === 'date' ? 'date' : 'text';
      const mode = f.kind === 'money' || f.kind === 'decimal' ? ' inputmode="decimal"' : f.kind === 'int' ? ' inputmode="numeric"' : '';
      html += `<input id="${id}" data-key="${esc(f.key)}" type="${type}"${mode} autocomplete="off" placeholder="${esc(f.placeholder ?? '')}" value="${esc(val)}">`;
    }
    html += '</div>';
  });
  html += '<div class="err" id="sheet-err" role="alert"></div>';
  html += `<div class="btns"><button class="btn alt" data-sheet-close="1">Ləğv et</button><button class="btn main" data-sheet-save="1">${esc(o.submitLabel ?? 'Yadda saxla')}</button></div>`;
  if (o.extra?.length) html += `<div class="row-actions">${o.extra.map((x, i) => `<button class="btn alt small" data-sheet-extra="${i}">${esc(x.label)}</button>`).join('')}</div>`;
  if (o.onDelete) html += '<button class="btn danger" data-sheet-delete="1">Sil</button>';
  html += '</div></div>';
  w.innerHTML = html;
  document.body.appendChild(w);

  const err = (m: string) => { const e = document.getElementById('sheet-err'); if (e) e.textContent = m; };
  const read = () => {
    const raw: Record<string, string> = {};
    w.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-key]').forEach((el) => { raw[el.dataset.key!] = el.value; });
    return raw;
  };
  let armed = false;
  w.addEventListener('click', async (e) => {
    const t = e.target as HTMLElement;
    if (t.dataset.sheetScrim || t.closest('[data-sheet-close]')) { closeSheet(); return; }
    const ex = t.closest<HTMLElement>('[data-sheet-extra]');
    if (ex) { o.extra![Number(ex.dataset.sheetExtra)].run(); return; }
    if (t.closest('[data-sheet-save]')) {
      try { await o.onSubmit(read()); closeSheet(); } catch (x) { err(errorText(x)); }
      return;
    }
    const del = t.closest<HTMLElement>('[data-sheet-delete]');
    if (del && o.onDelete) {
      if (!armed) { armed = true; del.textContent = 'Əminsən? Silmək üçün yenidən toxun'; return; }
      try { await o.onDelete(); closeSheet(); } catch (x) { err(errorText(x)); }
    }
  });
  w.querySelector<HTMLElement>('input,select')?.focus();
}

/** Yalnız oxumaq üçün pəncərə: başlıq və bölmələr. */
export function openInfo(title: string, sections: { h: string; lines: string[] }[]): void {
  closeSheet(true);
  const w = document.createElement('div');
  w.id = 'sheetwrap';
  play('open');
  w.innerHTML = `<div class="scrim" data-sheet-scrim="1"><div class="sheet" role="dialog" aria-label="${esc(title)}"><h2>${esc(title)}</h2>${sections.map((s) => `<div class="infosec"><p class="lh">${esc(s.h)}</p>${s.lines.length ? s.lines.map((l) => `<p class="infoline">${esc(l)}</p>`).join('') : '<p class="infoline mute">Hələ yoxdur.</p>'}</div>`).join('')}<button class="btn alt" data-sheet-close="1">Bağla</button></div></div>`;
  document.body.appendChild(w);
  w.addEventListener('click', (e) => { const t = e.target as HTMLElement; if (t.dataset.sheetScrim || t.closest('[data-sheet-close]')) closeSheet(); });
}

/** quiet: yeni panel açılanda köhnənin bağlanma səsi çıxmasın. */
export function closeSheet(quiet = false): void {
  const w = document.getElementById('sheetwrap');
  if (!w) return;
  w.remove();
  if (!quiet) play('close');
}

/** Qəpiklə yazılmış məbləğ → «1 234,50 ₼» (bütövdürsə qəpiksiz). */
export function fmtQ(q: number): string {
  const neg = q < 0;
  const abs = Math.abs(q);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  const w = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${neg ? '−' : ''}${w}${frac ? `,${String(frac).padStart(2, '0')}` : ''} ₼`;
}

export const ICON_GEAR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3h0a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9v0a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>';
export const ICON_LOGOUT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/></svg>';

export const TABS: { id: string; label: string }[] = [
  { id: '', label: 'Bu gün' }, { id: 'is', label: 'İş' }, { id: 'maliyye', label: 'Maliyyə' }, { id: 'sexsi', label: 'Şəxsi' },
];
const SVG = (inner: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
/** Bakı təqvimi ilə bu günün rəqəmi (1–31). */
const bakuDayNumber = (): string => String(Number(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Baku' }).slice(8, 10)));
const TAB_ICON: Record<string, () => string> = {
  randevular: () => SVG('<rect x="3.500" y="5" width="17" height="15.500" rx="3"/><path d="M8 3v4M16 3v4M3.500 10h17M12 12.500v3l2 1"/>'),
  bmusteriler: () => SVG('<circle cx="9" cy="8.500" r="3.500"/><path d="M2.800 20c.6-3.600 3-5.300 6.200-5.300s5.600 1.700 6.200 5.300"/><path d="M16 5.300a3.400 3.400 0 0 1 0 6.400M18.200 14.900c1.900.6 3.100 2.200 3.500 5.100"/>'),
  xidmetler: () => SVG('<circle cx="6.500" cy="6.500" r="2.500"/><circle cx="6.500" cy="17.500" r="2.500"/><path d="M8.500 8l11 9M8.500 16l11-9"/>'),
  sirketler: () => SVG('<rect x="4" y="8" width="9" height="12" rx="1.500"/><path d="M13 12h5a2 2 0 0 1 2 2v6h-7M7.500 12h2M7.500 16h2M8 4h1M12 4h1"/>'),
  kontent: () => SVG('<rect x="3.500" y="4" width="17" height="16" rx="3"/><path d="M3.500 9h17M9 9v11M15 9v11"/>'),
  smmisler: () => SVG('<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2"/>'),
  cekilisler: () => SVG('<path d="M4 8h3l1.500-2.500h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.500"/>'),
  fmusteriler: () => SVG('<circle cx="9" cy="8.500" r="3.500"/><path d="M2.800 20c.6-3.600 3-5.300 6.200-5.300s5.600 1.700 6.200 5.300"/><path d="M16 5.300a3.400 3.400 0 0 1 0 6.400M18.200 14.900c1.900.6 3.100 2.200 3.500 5.100"/>'),
  fgelir: () => SVG('<path d="M4 20V4M4 20h16M8 16v-4M12 16V8M16 16v-7"/>'),
  qazanc: () => SVG('<circle cx="12" cy="12" r="8.5"/><path d="M14.800 9.200c-.6-.9-1.600-1.300-2.800-1.300-1.600 0-2.800.8-2.800 2.100 0 3 5.600 1.400 5.600 4.300 0 1.300-1.200 2.200-2.900 2.200-1.300 0-2.400-.5-3-1.500M12 6.500v1.400M12 16.100v1.400"/>'),
  taxixerc: () => SVG('<path d="M6 4.500h8v16H6zM14 8h2.500a1.500 1.500 0 0 1 1.500 1.500V16a1.500 1.500 0 0 0 3 0v-5l-2.500-2.500M8.500 8h3"/>'),
  mashin: () => SVG('<path d="M5 16.500V12l1.800-4.500a2 2 0 0 1 1.900-1.300h6.600a2 2 0 0 1 1.900 1.300L19 12v4.500M5 12h14"/><circle cx="8" cy="16.500" r="1.600"/><circle cx="16" cy="16.500" r="1.600"/><path d="M5 16.500v2M19 16.500v2"/>'),
  musteriler: () => SVG('<circle cx="9" cy="8.500" r="3.500"/><path d="M2.800 20c.6-3.600 3-5.300 6.200-5.300s5.600 1.700 6.200 5.300"/><path d="M16 5.300a3.400 3.400 0 0 1 0 6.400M18.200 14.900c1.900.6 3.100 2.200 3.500 5.100"/>'),
  muddetler: () => SVG('<rect x="3.500" y="5" width="17" height="15.500" rx="3"/><path d="M8 3v4M16 3v4M3.500 10h17M9 15l2 2 4-4"/>'),
  haqlar: () => SVG('<path d="M4 8.500A3 3 0 0 1 7 5.500h11V8.500"/><rect x="3" y="8" width="18" height="12.500" rx="3"/><path d="M21 13.500h-5a1.800 1.800 0 0 0 0 3.600h5"/>'),
  qebullar: () => SVG('<path d="M7 4v6a4 4 0 0 0 8 0V4M5.500 4H8.500M13.500 4h3M11 14v2.500a4 4 0 0 0 8 0V14"/><circle cx="19" cy="12" r="2"/>'),
  pasiyentler: () => SVG('<circle cx="12" cy="8" r="4"/><path d="M4.500 20.500c.8-4 3.700-6 7.500-6s6.700 2 7.500 6M12 15.500v4M10 17.500h4"/>'),
  qebulgelir: () => SVG('<path d="M4 20V4M4 20h16M8 16v-4M12 16V8M16 16v-7"/>'),
  mode: () => SVG('<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>'),
  '': () => SVG(`<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M8 3v4M16 3v4M3.5 10h17"/><text x="12" y="17.6" text-anchor="middle" font-size="8.5" font-weight="800" fill="currentColor" stroke="none" font-family="system-ui,sans-serif">${bakuDayNumber()}</text>`),
  is: () => SVG('<rect x="3" y="7.5" width="18" height="12.5" rx="3"/><path d="M9 7.5V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1.5M3 13h18M11 13v2h2v-2"/>'),
  maliyye: () => SVG('<path d="M4 8.500A3 3 0 0 1 7 5.500h11V8.500"/><rect x="3" y="8" width="18" height="12.500" rx="3"/><path d="M21 13.500h-5a1.800 1.800 0 0 0 0 3.600h5"/><circle cx="16.400" cy="15.300" r=".5" fill="currentColor"/>'),
  sexsi: () => SVG('<circle cx="12" cy="8" r="4"/><path d="M4.500 20.500c.8-4 3.700-6 7.500-6s6.700 2 7.500 6"/>'),
};
/** Alt naviqasiya: ortada «+» düyməsi (sürətli əlavə), aktiv bölmə `active` ilə seçilir. Düymələr ikonludur. */
export function tabBar(active: string, tabs: { id: string; label: string }[] = TABS): string {
  const tab = (t: { id: string; label: string }) => `<button class="tab${t.id === active ? ' on' : ''}" data-go="${t.id}" aria-label="${t.id === '' ? `Bu gün, ${bakuDayNumber()}` : t.label}"${t.id === active ? ' aria-current="page"' : ''}>${(TAB_ICON[t.id] ?? TAB_ICON.mode)()}</button>`;
  return `<nav class="tabs" aria-label="Bölmələr">${tabs.slice(0, 2).map(tab).join('')}<button class="quick owlbtn" data-quick="1" data-owl="1" aria-label="Beynim: sürətli əlavə"><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>${tabs.slice(2).map(tab).join('')}</nav>`;
}

export const QUICK: { spec: string; label: string; hint: string }[] = [
  { spec: 'xercler', label: 'Xərc', hint: 'Nə qədər, nəyə xərclədiniz' },
  { spec: 'tapshiriqlar', label: 'Tapşırıq', hint: 'Görüləcək iş və vaxtı' },
  { spec: 'ev', label: 'Qeyd', hint: 'Fikir, xatırlatma, ev işi' },
];
/** «+» düyməsi: üç ən çox edilən əməliyyat. Seçilən bölmə açılır və yeni qeyd forması dərhal gəlir. */
export function openQuick(go: (spec: string) => void, list: { spec: string; label: string; hint: string }[] = QUICK): void {
  closeSheet(true);
  const w = document.createElement('div');
  w.id = 'sheetwrap';
  play('open');
  w.innerHTML = `<div class="scrim" data-sheet-scrim="1"><div class="sheet" role="dialog" aria-label="Sürətli əlavə"><h2>Nə əlavə edək?</h2>${list.map((q, i) => `<button class="qbtn" data-q="${i}"><b>${esc(q.label)}</b><span>${esc(q.hint)}</span></button>`).join('')}<button class="btn alt" data-sheet-close="1">Ləğv et</button></div></div>`;
  document.body.appendChild(w);
  w.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const q = t.closest<HTMLElement>('[data-q]');
    if (q) { closeSheet(true); go(list[Number(q.dataset.q)].spec); return; }
    if ((t as HTMLElement).dataset.sheetScrim || t.closest('[data-sheet-close]')) closeSheet();
  });
}

/** Qalıq proqnozu üçün kiçik xətt qrafiki (SVG yolu). */
export function sparkline(points: number[], w = 120, h = 36): string {
  if (points.length < 2) return '';
  const min = Math.min(...points); const max = Math.max(...points);
  const span = max - min || 1;
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${((i / (points.length - 1)) * w).toFixed(1)} ${(h - 3 - ((p - min) / span) * (h - 6)).toFixed(1)}`).join('');
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><path d="${d}"/></svg>`;
}
