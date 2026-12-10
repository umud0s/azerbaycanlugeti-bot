/* eslint-disable @typescript-eslint/no-explicit-any */
import { api, errorText } from '../api.js';
import { esc, toast } from '../ui.js';

/** «Bu gün» bölməsi: hər qəbul vaxtı bir sətir, toxunanda qəbul edildi kimi işarələnir. */
export function medsToday(t: any): string {
  let h = '';
  if (!t.channels.push && !t.channels.telegram) {
    h += '<div class="opt"><b>Xatırlatma bildirişi hələ çatmayacaq</b><p class="note" style="margin:6px 0 0">Dərman vaxtı telefona xəbər gəlməsi üçün Ayarlar bölməsində telefon bildirişlərini və ya Telegram-ı qoşun.</p><div class="top-actions"><button class="btn alt small" data-go="ayarlar">Ayarlara keç</button></div></div>';
  }
  if (!t.slots.length) return h + '<p class="empty">Bu gün üçün dərman vaxtı yoxdur.</p>';
  h += '<p class="lh">Bu gün</p><div class="tlist">';
  for (const s of t.slots) {
    h += `<div class="trow"><button class="dot done${s.taken ? ' on' : ''}" data-take="${s.med_id}:${esc(s.time)}" data-undo="${s.taken ? 1 : 0}" aria-pressed="${s.taken}" aria-label="${s.taken ? 'Geri qaytar' : 'Qəbul etdim'}: ${esc(s.name)}"></button>`
      + `<div class="tbody"><span class="tt"><b class="num">${esc(s.time)}</b> ${esc(s.name)}</span><span class="ts">${esc([s.dose, s.taken ? 'Qəbul edildi' : ''].filter(Boolean).join(' · '))}</span></div></div>`;
  }
  return h + '</div>';
}

export function handleMedClick(el: HTMLElement, rerender: () => void): boolean {
  const b = el.closest<HTMLElement>('[data-take]');
  if (!b) return false;
  const raw = b.dataset.take!;
  const cut = raw.indexOf(':');
  const id = raw.slice(0, cut);
  const time = raw.slice(cut + 1);
  const taken = b.dataset.undo !== '1';
  b.classList.toggle('on', taken);
  void api('POST', `/medications/${id}/intake`, { time, taken }).then(() => { if (taken) toast('Qəbul edildi'); rerender(); }, (e) => { toast(errorText(e)); rerender(); });
  return true;
}
