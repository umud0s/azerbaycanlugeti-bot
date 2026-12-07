import { api, errorText } from '../api.js';
import { esc, toast, ICON_BACK } from '../ui.js';
import { soundOn, setSound } from '../sound.js';
import { pushState, enablePush, disablePush } from '../push.js';

type TgStatus = { connected: boolean; bot_username: string | null; linked: boolean; pair_code: string | null };

type AiInfo = { connected: boolean; masked: string | null };

export async function settingsView(): Promise<string> {
  const [s, ai] = await Promise.all([api<TgStatus>('GET', '/settings/telegram'), api<AiInfo>('GET', '/settings/ai')]);
  const ps = await pushState();
  const pushHtml = ps === 'unsupported'
    ? `<div class="panel"><h2>Telefon bildirişləri</h2><p>Bu brauzer bildirişləri dəstəkləmir. Tətbiqi Chrome-da açıb «Ana ekrana əlavə et» ilə quraşdırın.</p></div>`
    : ps === 'denied'
      ? `<div class="panel"><h2>Telefon bildirişləri</h2><p>Bildirişlər bu sayt üçün bloklanıb. Chrome → ünvan çubuğunun solundakı işarə → İcazələr → Bildirişlər → İcazə ver.</p></div>`
      : ps === 'on'
        ? `<div class="panel"><h2>Telefon bildirişləri açıqdır</h2><p>Vaxtı çatan iş, görüş, ödəniş xatırlatmaları və hər səhər hesabat bu telefona gələcək. Telegram lazım deyil.</p>
          <div class="btns"><button class="btn main" data-act="push-test">Test bildirişi göndər</button></div>
          <div class="btns"><button class="btn danger" data-act="push-off">Söndür</button></div></div>`
        : `<div class="panel"><h2>Telefon bildirişləri</h2><p>Vaxtı çatan iş, görüş və ödənişlər, həmçinin hər səhər 08:30-da gündəlik hesabat bu telefona bildiriş kimi gəlsin. Telegram lazım deyil.</p>
          <div class="btns"><button class="btn main" data-act="push-on">Bildirişləri aç</button></div></div>`;
  const aiHtml = ai.connected
    ? `<div class="panel"><h2>Qəbz oxuma aktivdir</h2><p>Anthropic açarı: <b class="num">${esc(ai.masked ?? '')}</b>. Xərclər bölməsində «Qəbz şəkli» düyməsi ilə qəbzin şəklini çəkin, məbləğ və mağaza avtomatik doldurulsun.</p>
      <div class="btns"><button class="btn danger" data-act="ai-remove">Açarı sil</button></div></div>`
    : `<div class="panel"><h2>Qəbz oxuma</h2><p>Qəbzin şəklindən məbləğ, mağaza və kateqoriyanı oxumaq üçün Anthropic API açarı lazımdır (console.anthropic.com). Açar yalnız sizin serverinizdə saxlanılır.</p>
      <div class="field"><label for="ai-key">Anthropic açarı</label><input id="ai-key" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="sk-ant-..."></div>
      <div class="err" id="ai-err" role="alert"></div>
      <div class="btns"><button class="btn main" data-act="ai-save">Yadda saxla</button></div></div>`;
  let body: string;
  if (!s.connected) {
    body = `<div class="panel"><h2>Telegram bildirişləri</h2>
      <p>Vaxtı çatan iş, görüş və ödənişlər barədə xatırlatma və hər səhər 08:30-da gündəlik hesabat Telegramda gələcək.</p>
      <p>1. Telegramda <b>@BotFather</b>-ə yazıb <b>/newbot</b> göndərin.<br>2. Verdiyi uzun tokeni aşağıya yapışdırın.</p>
      <div class="field"><label for="tg-token">Bot tokeni</label><input id="tg-token" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="123456789:AA..."></div>
      <div class="err" id="set-err" role="alert"></div>
      <div class="btns"><button class="btn main" data-act="tg-save">Bağla</button></div></div>`;
  } else if (!s.linked) {
    body = `<div class="panel"><h2>Son addım</h2>
      <p>Telegramda <b>@${esc(s.bot_username ?? '')}</b> botunu açın və ona bu kodu yazın:</p>
      <p class="amt num" style="font-size:44px;font-weight:800;letter-spacing:.12em">${esc(s.pair_code ?? '')}</p>
      <p>Kod yalnız sizin hesabınızı bağlamaq üçündür. Bağlanandan sonra bot başqa heç kimə cavab vermir.</p>
      <div class="btns"><button class="btn main" data-act="tg-refresh">Yazdım, yoxla</button></div>
      <div class="btns"><button class="btn danger" data-act="tg-remove">Ləğv et</button></div></div>`;
  } else {
    body = `<div class="panel"><h2>Telegram bağlıdır</h2>
      <p>Bot: <b>@${esc(s.bot_username ?? '')}</b>. Xatırlatmalar və səhər hesabatı bu söhbətə gəlir.</p>
      <p>Botdan istifadə: «35 taksi» yazın, xərc kimi qeyd olunsun. <b>/hesabat</b> yazsanız, bugünkü hesabatı dərhal göndərər.</p>
      <div class="btns"><button class="btn main" data-act="tg-test">Test mesajı göndər</button></div>
      <div class="btns"><button class="btn danger" data-act="tg-remove">Telegramı ayır</button></div></div>`;
  }
  return `<div class="screen"><div class="top"><button class="back" data-go="">${ICON_BACK}Ana səhifə</button></div>
    <div class="head2"><h1>Ayarlar</h1></div>
    <div class="panel" style="margin-top:14px"><h2>Səs effektləri</h2>
      <p>Düymələrə toxunanda, yadda saxlayanda, siləndə və xəta olanda səs çıxır. Telefonun zəng səsi sönülüdürsə, səslər eşidilməz.</p>
      <div class="btns"><button class="btn ${soundOn() ? 'main' : 'alt'}" data-act="snd-toggle" aria-pressed="${soundOn()}">${soundOn() ? 'Səs açıqdır' : 'Səs bağlıdır'}</button></div></div>
    <div style="margin-top:14px">${pushHtml}</div>
    <div style="margin-top:14px">${body}</div>
    <div style="margin-top:14px;margin-bottom:24px">${aiHtml}</div></div>`;
}

/** Ayarlar ekranındakı düymələr. Tanınan düymə idisə true qaytarır. */
export function handleSettingsClick(el: HTMLElement, rerender: () => void): boolean {
  const snd = el.closest<HTMLElement>('[data-act="snd-toggle"]');
  if (snd) { setSound(!soundOn()); rerender(); return true; }
  const pu = el.closest<HTMLElement>('[data-act^="push-"]');
  if (pu) {
    const act = pu.dataset.act!;
    void (async () => {
      try {
        if (act === 'push-on') await enablePush();
        else if (act === 'push-off') await disablePush();
        else { await api('POST', '/push/test'); toast('Test bildirişi göndərildi.'); return; }
        rerender();
      } catch (e) { toast(errorText(e)); }
    })();
    return true;
  }
  const other = el.closest<HTMLElement>('[data-act^="ai-"]');
  if (other) {
    const act = other.dataset.act!;
    void (async () => {
      try {
        if (act === 'ai-save') {
          await api('PUT', '/settings/ai', { key: (document.getElementById('ai-key') as HTMLInputElement).value.trim() });
        } else if (act === 'ai-remove') {
          if (other.dataset.armed !== '1') { other.dataset.armed = '1'; other.textContent = 'Əminsiniz? Təsdiq üçün yenidən toxunun'; return; }
          await api('DELETE', '/settings/ai');
        }
        rerender();
      } catch (e) {
        const err = document.getElementById('ai-err');
        if (err && act === 'ai-save') err.textContent = errorText(e); else toast(errorText(e));
      }
    })();
    return true;
  }
  const btn = el.closest<HTMLElement>('[data-act^="tg-"]');
  if (!btn) return false;
  const act = btn.dataset.act!;
  const run = async () => {
    const err = document.getElementById('set-err');
    try {
      if (act === 'tg-save') {
        const token = (document.getElementById('tg-token') as HTMLInputElement).value.trim();
        await api('PUT', '/settings/telegram', { token });
      } else if (act === 'tg-test') {
        await api('POST', '/settings/telegram/test');
        toast('Test mesajı göndərildi.');
        return;
      } else if (act === 'tg-remove') {
        if (btn.dataset.armed !== '1') { btn.dataset.armed = '1'; btn.textContent = 'Əminsiniz? Təsdiq üçün yenidən toxunun'; return; }
        await api('DELETE', '/settings/telegram');
      }
      rerender();
    } catch (e) {
      if (err) err.textContent = errorText(e); else toast(errorText(e));
    }
  };
  void run();
  return true;
}
