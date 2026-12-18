import { api } from '../api.js';
import { esc, ICON_ARROW, ICON_BACK, ICON_GEAR, fmtQ } from '../ui.js';
import { fmtDay, fmtDateTime } from '../time.js';
import { MODE_LIST, modeDef, type ModeId } from '../modes.js';

let current: ModeId = 'normal';
export const getMode = (): ModeId => current;

export async function loadMode(): Promise<ModeId> {
  try { current = (await api<{ mode: ModeId }>('GET', '/mode')).mode; } catch { current = 'normal'; }
  return current;
}
export async function switchMode(id: ModeId): Promise<void> {
  current = (await api<{ mode: ModeId }>('PUT', '/mode', { mode: id })).mode;
}

type Summary = { mode: ModeId; tiles: { id: string; q?: number; n?: number; alert?: boolean }[]; items: { kind: string; id: number; title: string; sub: string; at: string; late?: boolean }[] };

/** Rejim seçimi: hər rejimin nə üçün olduğunu göstərir, adi rejimə qayıtmaq üçün düymə də buradadır. */
export function modesView(): string {
  const card = (m: (typeof MODE_LIST)[number]) => {
    const on = m.id === current;
    const btn = on ? '<span class="pill done">Aktiv</span>' : `<button class="btn ${m.id === 'normal' ? 'alt' : 'main'} small" data-mode="${m.id}">${m.id === 'normal' ? 'Adi rejimə qayıt' : 'Bu rejimə keç'}</button>`;
    return `<div class="panel modecard${on ? ' on' : ''}"><h2>${esc(m.title)}</h2><p><b>${esc(m.who)}.</b> ${esc(m.lead)}</p><div class="btns">${btn}</div></div>`;
  };
  return `<div class="screen"><div class="top"><button class="back" data-go="">${ICON_BACK}${current === 'normal' ? 'Ana səhifə' : 'Bu gün'}</button></div>
    <div class="head2"><h1>Rejimlər</h1><p>Rejim seçəndə yalnız peşənizə aid bölmələr qalır. Digər rejimin məlumatları silinmir, qayıdanda olduğu kimi gözləyir.</p></div>
    <div class="modes">${MODE_LIST.map(card).join('')}</div></div>`;
}

const fmtTile = (t: Summary['tiles'][number]): string => (t.q !== undefined ? fmtQ(t.q) : String(t.n ?? 0));

/** Rejimin ana səhifəsi: bu günün rəqəmləri, diqqət tələb edənlər və bölmələrə keçidlər. */
export async function modeHomeView(): Promise<string> {
  const def = modeDef(current);
  const s = await api<Summary>('GET', '/mode/summary');
  const tiles = s.tiles.map((t) => `<div class="tile${t.alert ? ' alert' : ''}"><div class="k">${esc(def.tiles[t.id] ?? t.id)}</div><div class="v num">${esc(fmtTile(t))}</div></div>`).join('');
  const items = s.items.map((i) => {
    const when = i.kind === 'visit' ? fmtDateTime(i.at) : fmtDay(i.at);
    return `<button class="item" data-go="${esc(def.itemGo[i.kind] ?? '')}"><div class="l"><div class="t">${esc(i.title)}</div><div class="m num">${esc([when, i.sub].filter(Boolean).join(' · '))}</div></div>${i.late ? '<div class="r"><span class="pill late">Gecikib</span></div>' : ''}</button>`;
  }).join('');
  const cards = def.tabs.map((t) => `<button class="card2" data-go="${t.id}"><h3>${esc(t.label)}</h3><div class="foot"><div class="sub"></div>${ICON_ARROW}</div></button>`).join('');
  return `<div class="screen today modehome"><div class="hello dp-day"><div class="topbar"><button class="iconbtn" data-go="ayarlar" aria-label="Ayarlar" title="Ayarlar">${ICON_GEAR}</button></div>
    <p class="date">${esc(def.title)} rejimi</p><h1>${esc(def.lead)}</h1>
    <div class="btns" style="margin-top:12px"><button class="btn alt small" data-mode="normal">Adi rejimə qayıt</button><button class="btn alt small" data-go="rejimler">Rejimlər</button></div></div>
    <div class="tiles" style="margin-top:12px">${tiles}</div>
    ${items ? `<p class="lh">Diqqət</p><div class="tlist">${items}</div>` : ''}
    <p class="lh">Bölmələr</p><div class="list2">${cards}</div></div>`;
}
