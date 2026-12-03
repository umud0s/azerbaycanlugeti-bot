import { sectionById, specById } from '../specs.js';
import { esc, ICON_ARROW, ICON_BACK } from '../ui.js';

export async function sectionView(id: string): Promise<string> {
  const s = sectionById(id)!;
  const cards = await Promise.all(s.kids.map(async (k) => {
    const spec = specById(k)!;
    let sub = '';
    try { sub = spec.homeText(await spec.load(spec.defaultChip ?? '')); } catch { sub = ''; }
    return `<button class="card2" data-go="${spec.id}"><h3>${esc(spec.title)}</h3><div class="foot"><div class="sub num">${esc(sub)}</div>${ICON_ARROW}</div></button>`;
  }));
  return `<div class="screen"><div class="top"><button class="back" data-go="">${ICON_BACK}Ana səhifə</button></div>
    <div class="head2"><h1>${esc(s.title)}</h1><p>${esc(s.lead)}</p></div>
    <div class="list2" style="margin-top:14px">${cards.join('')}</div></div>`;
}
