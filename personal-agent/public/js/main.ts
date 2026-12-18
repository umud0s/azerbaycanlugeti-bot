import { api, setAuthHandler, errorText } from './api.js';
import { SECTIONS, SPECS } from './specs.js';
import { showLogin } from './screens/login.js';
import { homeView, handleHomeClick, handleActClick } from './screens/home.js';
import { sectionView } from './screens/section.js';
import { leafView, handleLeafClick, handleLeafSwipe, openAddForm } from './screens/leaf.js';
import { settingsView, handleSettingsClick } from './screens/settings.js';
import { handleMedClick } from './screens/meds.js';
import { tripView, handleTripClick } from './screens/trip.js';
import { askView, askResultView, handleAskClick, restoreDraft } from './screens/travel-ask.js';
import { closeSheet, esc, toast, openQuick, tabBar } from './ui.js';
import { play, unlockAudio } from './sound.js';
import { registerWorker } from './push.js';
import { watchUpdates } from './update.js';
import { initGestures } from './gestures.js';
import { modesView, modeHomeView, loadMode, switchMode, getMode } from './screens/modes.js';
import { modeDef, modeOfSpec, type ModeId } from './modes.js';

void registerWorker();
watchUpdates();

const app = document.getElementById('app')!;
let renderToken = 0;

// Açılış ekranı: animasiyalı bayquş. İlk ekran hazır olandan sonra (sözü oxumaq üçün ən azı 3,8 san.) yavaşca itir.
const splash = document.getElementById('splash');
const splashStart = performance.now();
let splashDone = false;
function hideSplash(): void {
  if (!splash || splashDone) return;
  splashDone = true;
  const el = splash;
  const run = () => { el.classList.add('gone'); setTimeout(() => el.remove(), 600); };
  if (document.documentElement.classList.contains('nosplash')) { el.remove(); return; }
  setTimeout(run, Math.max(0, (document.getElementById('splash-quote')?.textContent ? 3800 : 1300) - (performance.now() - splashStart)));
}
let pendingAdd = '';

/* Alt naviqasiya bir dəfə qurulur və heç vaxt yenidən çəkilmir: ekranlar dəyişəndə yerində qalır, yalnız aktiv nişan dəyişir. */
const navTabs = () => (getMode() === 'normal' ? undefined : [{ id: '', label: 'Bu gün' }, ...modeDef(getMode()).tabs]);
document.body.insertAdjacentHTML('beforeend', tabBar(''));
let nav = document.querySelector<HTMLElement>('.tabs')!;
nav.hidden = true;
/** Rejim dəyişəndə naviqasiya həmin rejimin bölmələri ilə yenidən qurulur. */
function rebuildNav(): void {
  nav.remove();
  document.body.insertAdjacentHTML('beforeend', tabBar('', navTabs()));
  nav = document.querySelector<HTMLElement>('.tabs')!;
  nav.hidden = true;
}
const SECTION_OF = (h: string): string | null => {
  if (h === '') return '';
  if (h === 'ayarlar' || h === 'rejimler') return null;
  if (getMode() !== 'normal') return modeDef(getMode()).tabs.some((t) => t.id === h) ? h : '';
  if (SECTIONS.some((s) => s.id === h)) return h;
  if (h.startsWith('seyahet')) return 'sexsi';
  return SPECS.find((s) => s.id === h)?.parent ?? '';
};
function syncNav(): void {
  const active = SECTION_OF(location.hash.replace('#', ''));
  nav.querySelectorAll<HTMLElement>('.tab').forEach((t) => {
    const on = t.dataset.go === active;
    t.classList.toggle('on', on);
    if (on) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
  });
  nav.hidden = false;
}
const hideNav = () => { nav.hidden = true; };

async function render(): Promise<void> {
  const token = ++renderToken;
  const h = location.hash.replace('#', '');
  try {
    let html: string;
    // Rejimdə yalnız həmin rejimin bölmələri açılır; qalan ünvanlar ana səhifəyə qaytarır.
    const m = getMode();
    const modeSpec = modeOfSpec(h);
    if (h !== '' && h !== 'ayarlar' && h !== 'rejimler' && ((m !== 'normal' && modeSpec?.id !== m) || (m === 'normal' && modeSpec))) { location.hash = ''; return; }
    if (h === 'rejimler') html = modesView();
    else if (h === 'ayarlar') html = await settingsView();
    else if (SECTIONS.some((s) => s.id === h)) html = await sectionView(h);
    else if (h === 'seyahet/ask') html = await askView();
    else if (/^seyahet\/ask\/\d+$/.test(h)) html = await askResultView(Number(h.slice(12)), () => void render());
    else if (/^seyahet\/\d+$/.test(h)) html = await tripView(Number(h.slice(8)), () => void render());
    else if (SPECS.some((s) => s.id === h)) html = await leafView(h, () => void render());
    else html = m === 'normal' ? await homeView() : await modeHomeView();
    if (token !== renderToken) return;
    const y = window.scrollY;
    app.innerHTML = html;
    window.scrollTo(0, location.hash === lastHash ? y : 0);
    lastHash = location.hash;
    syncNav();
    hideSplash();
    if (h === 'seyahet/ask') restoreDraft();
    if (pendingAdd && pendingAdd === h) { const id = pendingAdd; pendingAdd = ''; openAddForm(id); }
  } catch (e) {
    if (token === renderToken) { app.innerHTML = `<div class="screen"><p class="err">${esc(errorText(e))}</p></div>`; hideSplash(); }
  }
}
let lastHash = '';

function start(): void {
  void loadMode().then((m) => { if (m !== 'normal') rebuildNav(); return render(); });
}

setAuthHandler(() => { closeSheet(); hideNav(); showLogin(app, start); hideSplash(); });
window.addEventListener('hashchange', () => { closeSheet(); void render(); });
document.addEventListener('keydown', (e) => {
  const t = e.target as HTMLElement;
  if ((e.key === 'Enter' || e.key === ' ') && t.matches?.('[data-row]')) { e.preventDefault(); t.click(); }
});
// Böyük kart klaviatura düyməsi kimi: basılanda «klak», qalxanda «tık». Qalan toxunuşlar klikdə.
let keyHeld = false;
document.addEventListener('pointerdown', (e) => {
  unlockAudio();
  if ((e.target as HTMLElement).closest?.('.card1')) { keyHeld = true; play('key'); }
});
const keyRelease = () => { if (keyHeld) { keyHeld = false; play('keyup'); } };
document.addEventListener('pointerup', keyRelease);
document.addEventListener('pointercancel', keyRelease);
function clickSound(el: HTMLElement): void {
  if (el.closest('.card1, [data-done], [data-take], [data-hact], [data-row], [data-add], [data-top], [data-logout]')) return; // öz səsi var
  if (el.closest('[data-owl]')) play('hoot');
  else if (el.closest('.back')) play('back');
  else if (el.closest('[data-chip]')) play('tick');
  else if (el.closest('button, [data-go]')) play('tap');
}
document.addEventListener('click', (e) => {
  const el = e.target as HTMLElement;
  if (el.closest('#sheetwrap')) return;
  clickSound(el);
  if (el.closest('[data-logout]')) { void api('POST', '/logout').then(() => { hideNav(); showLogin(app, start); }); return; }
  if (el.closest('[data-quick]')) {
    const mq = getMode() === 'normal' ? undefined : modeDef(getMode()).quick;
    openQuick((spec) => { pendingAdd = spec; if (location.hash.replace('#', '') === spec) void render(); else location.hash = spec; }, mq);
    return;
  }
  const sw = el.closest<HTMLElement>('[data-mode]');
  if (sw) {
    const id = sw.dataset.mode as ModeId;
    void switchMode(id).then(() => {
      rebuildNav();
      toast(id === 'normal' ? 'Adi rejimə qayıtdınız. Rejimdəki məlumatlar saxlanıldı.' : `${modeDef(id).title} rejimi açıldı. Adi rejimdəki məlumatlar saxlanılır.`);
      if (location.hash === '' || location.hash === '#') void render(); else location.hash = '';
    }, (e) => toast(errorText(e)));
    return;
  }
  const done = el.closest<HTMLElement>('[data-done]');
  if (done) {
    done.classList.add('on');
    void api('PATCH', `/tasks/${done.dataset.done}`, { status: 'done' }).then(() => render(), (e) => toast(errorText(e)));
    return;
  }
  const go = el.closest<HTMLElement>('[data-go]');
  if (go?.classList.contains('card1')) {
    // Böyük kart düymə kimi basılır, sonra açılır.
    if (go.classList.contains('pressed')) return;
    go.classList.add('pressed');
    const to = go.dataset.go!;
    setTimeout(() => { location.hash = to; }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 220);
    return;
  }
  if (go) { location.hash = go.dataset.go!; return; }
  if (handleHomeClick(el, () => void render())) return;
  if (handleActClick(el, () => void render())) return;
  if (handleSettingsClick(el, () => void render())) return;
  if (handleMedClick(el, () => void render())) return;
  if (handleTripClick(el)) return;
  if (handleAskClick(el)) return;
  if (!handleLeafClick(el)) return;
});

api('GET', '/me').then(start).catch(() => { /* auth handler shows login */ });
window.addEventListener('unhandledrejection', (e) => { toast(errorText(e.reason)); });

// Jestlər: sətri sürüşdür (sağa — tamam, sola — sabaha), soldan kənardan geri, yuxarıdan çəkib yenilə.
initGestures({
  swipe(row, dir) {
    if (row.dataset.row !== undefined) return handleLeafSwipe(row, dir);
    const btn = dir === 'right'
      ? row.querySelector<HTMLElement>('[data-done], [data-take]')
      : row.querySelector<HTMLElement>('[data-hact$=":tomorrow"]');
    if (!btn) return false;
    btn.click();
    return true;
  },
  back() { document.querySelector<HTMLElement>('.back')?.click(); },
  refresh() { void render(); },
});
