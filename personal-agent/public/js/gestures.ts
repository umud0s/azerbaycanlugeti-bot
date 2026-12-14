/* Jestlə idarə: sətri sürüşdürmək, kənardan geri, yuxarıdan çəkib yeniləmək. */

type Hooks = {
  /** Sətir sürüşdürüldü və həddi keçdi. Əməliyyat tanınıbsa true. */
  swipe(row: HTMLElement, dir: 'right' | 'left'): boolean;
  back(): void;
  refresh(): void;
};

const COMMIT = 90;      // sətri buraxanda əməliyyat işləyən məsafə
const MAX = 150;        // sətir bundan artıq sürüşmür
const LOCK = 10;        // istiqamət bu qədər hərəkətdən sonra seçilir
const EDGE = 24;        // kənar zolağının eni
const PULL = 80;        // yeniləmək üçün çəkmə məsafəsi

const buzz = (ms = 10) => { try { navigator.vibrate?.(ms); } catch { /* titrəyiş dəstəklənmir */ } };
const rowAt = (t: EventTarget | null): HTMLElement | null => (t as HTMLElement | null)?.closest?.('[data-sw-r], [data-sw-l]') ?? null;

export function initGestures(h: Hooks): void {
  let swallow = false; // sürüşdürmədən sonra gələn «klik»i udmaq üçün
  document.addEventListener('click', (e) => { if (swallow) { swallow = false; e.stopPropagation(); e.preventDefault(); } }, true);

  let g: { kind: 'row' | 'edge' | 'pull'; row?: HTMLElement; x: number; y: number; locked: boolean; id: number; fired: boolean } | null = null;
  let hint: HTMLElement | null = null;

  const reset = (row?: HTMLElement) => {
    if (!row) return;
    row.style.transition = 'transform .18s ease, opacity .18s ease';
    row.style.transform = '';
    row.style.opacity = '';
    row.classList.remove('sw-r', 'sw-l', 'sw-ok');
    delete row.dataset.sw;
    setTimeout(() => { row.style.transition = ''; }, 200);
  };
  const showHint = (on: boolean, text = '') => {
    if (!on) { hint?.remove(); hint = null; return; }
    if (!hint) { hint = document.createElement('div'); hint.className = 'ptr'; document.body.appendChild(hint); }
    hint.textContent = text;
  };

  document.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const t = e.target as HTMLElement;
    if (t.closest('#sheetwrap, input, textarea, select, .tabs')) return;
    const row = rowAt(t);
    if (row && !t.closest('.act, .dot, a')) { g = { kind: 'row', row, x: e.clientX, y: e.clientY, locked: false, id: e.pointerId, fired: false }; return; }
    if (e.pointerType === 'mouse') return;
    if (e.clientX <= EDGE) g = { kind: 'edge', x: e.clientX, y: e.clientY, locked: false, id: e.pointerId, fired: false };
    else if (window.scrollY <= 0) g = { kind: 'pull', x: e.clientX, y: e.clientY, locked: false, id: e.pointerId, fired: false };
  });

  document.addEventListener('pointermove', (e) => {
    if (!g || e.pointerId !== g.id) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (g.kind === 'row') {
      const row = g.row!;
      if (!g.locked) {
        if (Math.abs(dy) > LOCK && Math.abs(dy) > Math.abs(dx)) { g = null; return; }
        if (Math.abs(dx) > LOCK && Math.abs(dx) > Math.abs(dy) * 1.5) { g.locked = true; row.classList.add('swiping'); try { row.setPointerCapture(e.pointerId); } catch { /* ehtiyac yoxdur */ } }
        else return;
      }
      const dir = dx > 0 ? 'right' : 'left';
      const label = dir === 'right' ? row.dataset.swR : row.dataset.swL;
      const shift = label ? Math.max(-MAX, Math.min(MAX, dx)) : dx * 0.15; // əməliyyat yoxdursa yalnız yüngül qarşılıq
      row.style.transform = `translateX(${shift}px)`;
      row.classList.toggle('sw-r', !!label && dir === 'right');
      row.classList.toggle('sw-l', !!label && dir === 'left');
      row.dataset.sw = label ?? '';
      const ok = !!label && Math.abs(dx) >= COMMIT;
      if (ok !== row.classList.contains('sw-ok')) { row.classList.toggle('sw-ok', ok); if (ok) buzz(); }
      return;
    }
    if (g.kind === 'edge') {
      if (!g.fired && dx > 70 && Math.abs(dy) < 50) { g.fired = true; buzz(); h.back(); }
      return;
    }
    if (g.kind === 'pull') {
      if (!g.locked) {
        if (dy < -LOCK || Math.abs(dx) > Math.abs(dy)) { g = null; return; }
        if (dy > LOCK) g.locked = true; else return;
      }
      if (window.scrollY > 0) { showHint(false); g = null; return; }
      showHint(true, dy >= PULL ? 'Buraxın, yenilənsin' : 'Yeniləmək üçün aşağı çəkin');
      hint!.style.opacity = String(Math.min(1, dy / PULL));
      hint!.style.transform = `translate(-50%, ${Math.min(dy, PULL * 1.4) * 0.5}px)`;
    }
  });

  const end = (e: PointerEvent, cancelled = false) => {
    if (!g || e.pointerId !== g.id) return;
    const cur = g; g = null;
    if (cur.kind === 'pull') {
      const ready = cur.locked && !cancelled && e.clientY - cur.y >= PULL;
      showHint(false);
      if (ready) { buzz(); h.refresh(); }
      return;
    }
    if (cur.kind !== 'row' || !cur.locked) return;
    swallow = true; setTimeout(() => { swallow = false; }, 60);
    const row = cur.row!;
    const dx = e.clientX - cur.x;
    const dir = dx > 0 ? 'right' : 'left';
    const label = dir === 'right' ? row.dataset.swR : row.dataset.swL;
    row.classList.remove('swiping');
    if (!cancelled && label && Math.abs(dx) >= COMMIT) {
      row.style.transition = 'transform .16s ease, opacity .16s ease';
      row.style.transform = `translateX(${dir === 'right' ? 110 : -110}%)`;
      row.style.opacity = '0';
      setTimeout(() => { if (!h.swipe(row, dir)) reset(row); }, 140);
    } else reset(row);
  };
  document.addEventListener('pointerup', (e) => end(e));
  document.addEventListener('pointercancel', (e) => end(e, true));
}
