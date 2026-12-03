import { SECTIONS, specById } from '../specs.js';
import { esc, ICON_ARROW } from '../ui.js';
import { bakuToday, fmtDay } from '../time.js';

const DAYS = ['Bazar', 'Bazar ertəsi', 'Çərşənbə axşamı', 'Çərşənbə', 'Cümə axşamı', 'Cümə', 'Şənbə'];

export async function homeView(): Promise<string> {
  const today = bakuToday();
  const dow = new Date(`${today}T12:00:00Z`).getUTCDay();
  const cards = await Promise.all(SECTIONS.map(async (s) => {
    const texts = await Promise.all(s.kids.slice(0, s.id === 'maliyye' ? 1 : 2).map(async (k) => {
      const spec = specById(k)!;
      try { return spec.homeText(await spec.load(spec.defaultChip ?? '')); } catch { return ''; }
    }));
    return `<button class="card1 ${s.cls}" data-go="${s.id}"><h2>${esc(s.title)}</h2><div class="row"><span class="sub num">${esc(texts.filter(Boolean).join(' · '))}</span>${ICON_ARROW}</div></button>`;
  }));
  return `<div class="screen"><div class="hello"><div class="hello-row"><p class="date">${esc(fmtDay(today))} · ${DAYS[dow]}</p><img class="owl-sm" data-owl="1" src="/icons/icon-192.png" width="56" height="56" alt="Bayquş" decoding="async"></div><h1>Salam. Bu günün xülasəsi hazırdır.</h1></div><div class="home">${cards.join('')}</div><p class="note"><button class="more" data-go="ayarlar">Ayarlar</button> &nbsp; <button class="more" data-logout="1">Çıxış</button></p></div>`;
}
