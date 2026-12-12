/* Serverdə yeni versiya çıxanda açıq qalmış tətbiq köhnəlir: ekranı bağlayıb «Yenilə» düyməsi göstəririk. */
import { toast } from './ui.js';

/** Səhifə yüklənəndə server tərəfindən HTML-ə yazılmış versiya: keşdən açılan köhnə səhifə burada fərqlənir. */
let loaded = document.querySelector<HTMLMetaElement>('meta[name="app-version"]')?.content ?? '';
let shown = false;

async function serverVersion(): Promise<string> {
  try {
    const r = await fetch('/api/health', { cache: 'no-store' });
    if (!r.ok) return '';
    return ((await r.json()) as { version?: string }).version ?? '';
  } catch { return ''; }
}

function showUpdate(): void {
  if (shown) return;
  shown = true;
  const w = document.createElement('div');
  w.id = 'updwall';
  w.setAttribute('role', 'alertdialog');
  w.setAttribute('aria-label', 'Yeni versiya');
  w.innerHTML = '<div class="updcard"><img src="/owl.svg" width="96" height="96" alt=""><h2>Yeni versiya hazırdır</h2><p>Tətbiq yeniləndi. Davam etmək üçün ekranı yeniləyin.</p><button class="btn main" id="upd-go">Yenilə</button></div>';
  document.body.appendChild(w);
  document.getElementById('upd-go')!.addEventListener('click', () => location.reload());
}

async function check(): Promise<void> {
  const v = await serverVersion();
  if (!v) return;
  if (!loaded) loaded = v;
  if (v !== loaded) { showUpdate(); return; }
  announce(v);
}

/** Tətbiq bağlı ikən yenilənibsə, növbəti açılışda bir dəfə sakit xəbər verir. */
function announce(v: string): void {
  try {
    const seen = localStorage.getItem('bq_version');
    localStorage.setItem('bq_version', v);
    if (seen && seen !== v) toast('Bayquş yeniləndi, yeni versiya aktivdir');
  } catch { /* yaddaş əlçatmazdırsa xəbər verilmir */ }
}

export function watchUpdates(): void {
  void check();
  setInterval(() => void check(), 60_000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void check(); });
  window.addEventListener('focus', () => void check());
  window.addEventListener('pageshow', () => void check());
}
