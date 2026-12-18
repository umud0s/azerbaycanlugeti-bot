import { api, errorText } from '../api.js';
import { esc, toast, ICON_BACK } from '../ui.js';
import { soundOn, setSound } from '../sound.js';
import { fmtDateTime } from '../time.js';
import { pushState, enablePush, disablePush } from '../push.js';

type TgStatus = { connected: boolean; bot_username: string | null; linked: boolean; pair_code: string | null };

type SecInfo = { twofa: boolean; recovery_left: number; logins: { at: string; ip: string; ua: string; outcome: string }[] };
/** 2FA qurulumunun ara vəziyyəti: sirr göstərilir, ya da bərpa kodları bir dəfə göstərilir. */
let sec: { secret: string; uri: string } | { recovery: string[] } | null = null;
const OUTCOME: Record<string, string> = { ok: 'Giriş', wrong_password: 'Yanlış parol', wrong_code: 'Yanlış kod', locked: 'Bloklandı' };
const device = (ua: string): string => {
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iPhone' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'Naməlum cihaz';
  const br = /Edg\//.test(ua) ? 'Edge' : /Firefox/.test(ua) ? 'Firefox' : /Chrome/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : '';
  return `${os}${br ? ' · ' + br : ''}`;
};
type UserRow = { id: string; name: string; owner: boolean };
type AiInfo = { connected: boolean; masked: string | null };

/** Açıq qalan bölmələr yenidən çəkiləndə də açıq qalsın. */
const openSet = new Set<string>();
document.addEventListener('toggle', (e) => {
  const d = e.target as HTMLElement;
  if (d instanceof HTMLDetailsElement && d.dataset.set) { if (d.open) openSet.add(d.dataset.set); else openSet.delete(d.dataset.set); }
}, true);

/** Köhnə «panel» mətnini sakit, qatlanan sətrə çevirir: başlıq + vəziyyət, toxunanda açılır. */
function fold(id: string, title: string, status: string, panel: string, forceOpen = false): string {
  const inner = panel.replace(/^<div class="panel[^"]*"[^>]*><h2>[\s\S]*?<\/h2>/, '').replace(/<\/div>\s*$/, '');
  const open = forceOpen || openSet.has(id);
  return `<details class="set" data-set="${id}"${open ? ' open' : ''}><summary><span class="st">${esc(title)}</span><span class="sv">${esc(status)}</span></summary><div class="setbody">${inner}</div></details>`;
}

export async function settingsView(): Promise<string> {
  const [s, ai, si, om, gm] = await Promise.all([api<TgStatus>('GET', '/settings/telegram'), api<AiInfo>('GET', '/settings/ai'), api<SecInfo>('GET', '/settings/security'), api<{ connected: boolean }>('GET', '/settings/omdb'), api<AiInfo>('GET', '/settings/gemini')]);
  const omHtml = om.connected
    ? `<div class="panel"><h2>Film məlumatı aktivdir</h2><p>Yeni film əlavə edəndə IMDb reytinqi və afişa avtomatik gəlir.</p><div class="btns"><button class="btn danger" data-act="om-remove">Açarı sil</button></div></div>`
    : `<div class="panel"><h2>Film reytinqi və afişa</h2><p>IMDb reytinqi və afişanın avtomatik gəlməsi üçün pulsuz OMDb açarı lazımdır (omdbapi.com → API Key, gündə 1000 sorğu). Açarı e-poçta göndərirlər.</p>
      <div class="field"><label for="om-key">OMDb açarı</label><input id="om-key" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="a1b2c3d4"></div>
      <div class="err" id="om-err" role="alert"></div>
      <div class="btns"><button class="btn main" data-act="om-save">Yadda saxla</button></div></div>`;
  let secHtml: string;
  if (sec && 'recovery' in sec) {
    secHtml = `<div class="panel"><h2>Bərpa kodları</h2><p>Telefonu itirsəniz, bu kodlarla girə bilərsiniz. Hər biri <b>bir dəfə</b> işləyir. İndi başqa yerə yazın, bir daha göstərilməyəcək.</p>
      <p class="num" style="font-size:18px;line-height:1.9;font-weight:700">${sec.recovery.map(esc).join('<br>')}</p>
      <div class="btns"><button class="btn main" data-act="sec-done">Yazdım</button></div></div>`;
  } else if (sec) {
    secHtml = `<div class="panel"><h2>İki mərhələli girişi qur</h2>
      <p>1. Telefonda Google Authenticator, Microsoft Authenticator və ya Aegis kimi tətbiq qurulu olmalıdır.<br>2. <a href="${esc(sec.uri)}">Doğrulama tətbiqində aç</a> düyməsinə toxunun. Açılmasa, tətbiqdə «açarı əl ilə yaz» seçib bu açarı yazın:</p>
      <p class="num" style="font-size:17px;font-weight:700;word-break:break-all;letter-spacing:.06em">${esc(sec.secret)}</p>
      <div class="field"><label for="sec-code">Tətbiqdəki 6 rəqəmli kod</label><input id="sec-code" inputmode="numeric" autocomplete="off" placeholder="123456"></div>
      <div class="err" id="sec-err" role="alert"></div>
      <div class="btns"><button class="btn main" data-act="sec-enable">Təsdiqlə və aç</button></div>
      <div class="btns"><button class="btn alt" data-act="sec-cancel">Ləğv et</button></div></div>`;
  } else if (si.twofa) {
    secHtml = `<div class="panel"><h2>İki mərhələli giriş açıqdır</h2><p>Girişdə parola əlavə olaraq tətbiqdəki kod istənir. Qalan bərpa kodu: <b>${si.recovery_left}</b>.</p>
      <div class="field"><label for="sec-code">Söndürmək üçün cari kod</label><input id="sec-code" inputmode="numeric" autocomplete="off" placeholder="6 rəqəm və ya bərpa kodu"></div>
      <div class="err" id="sec-err" role="alert"></div>
      <div class="btns"><button class="btn danger" data-act="sec-disable">Söndür</button></div></div>`;
  } else {
    secHtml = `<div class="panel"><h2>İki mərhələli giriş</h2><p>Maliyyə məlumatlarınız var. Parol ələ keçsə belə, telefonunuzdakı kod olmadan heç kim girə bilməz.</p>
      <div class="btns"><button class="btn main" data-act="sec-start">Qur</button></div></div>`;
  }
  const me = await api<{ owner: boolean; email?: string }>('GET', '/me');
  let usersHtml = '';
  if (me.owner) {
    const { users } = await api<{ users: UserRow[] }>('GET', '/users');
    usersHtml = `<div class="panel"><h2>İstifadəçilər</h2><p>Hər kəsin öz parolu və tam ayrı məlumatı var: bir-birinin işini, pulunu görmür. Siz hamını idarə edirsiniz, amma onların məlumatını görə bilməzsiniz.</p>
      ${users.map((u) => `<p style="margin:.6em 0;display:flex;justify-content:space-between;gap:8px;align-items:center"><b>${esc(u.name)}</b>${u.owner ? '<span class="num">siz</span>' : `<span><button class="more" data-act="usr-pw" data-id="${esc(u.id)}">Parolu dəyiş</button> &nbsp; <button class="more" data-act="usr-del" data-id="${esc(u.id)}">Sil</button></span>`}</p>`).join('')}
      <div class="field"><label for="usr-name">Yeni istifadəçinin adı</label><input id="usr-name" autocomplete="off" maxlength="40" placeholder="Məsələn: Aysel"></div>
      <div class="field"><label for="usr-pw">Ona verəcəyiniz parol (ən azı 8 simvol)</label><input id="usr-pw" type="text" autocomplete="off" autocapitalize="off" spellcheck="false"></div>
      <div class="err" id="usr-err" role="alert"></div>
      <div class="btns"><button class="btn main" data-act="usr-add">İstifadəçi əlavə et</button></div></div>`;
  }
  const accHtml = me.owner ? '' : `<div class="panel"><h2>Hesab</h2><p>${me.email ? `Giriş e-poçtunuz: <b class="num">${esc(me.email)}</b>.` : ''} Məlumatınız yalnız sizə məxsus ayrı yerdə saxlanılır.</p>
      <div class="field"><label for="acc-cur">Hazırkı parol</label><input id="acc-cur" type="password" autocomplete="current-password"></div>
      <div class="field"><label for="acc-new">Yeni parol (ən azı 10 simvol)</label><input id="acc-new" type="password" autocomplete="new-password"></div>
      <div class="err" id="acc-err" role="alert"></div>
      <div class="btns"><button class="btn main" data-act="acc-pw">Parolu dəyiş</button></div>
      <div class="btns"><button class="btn alt" data-act="acc-out">Bütün cihazlardan çıx</button></div>
      <div class="btns"><button class="btn danger" data-act="acc-del">Hesabı və bütün məlumatı sil</button></div></div>`;
  const logHtml = `<div class="panel"><h2>Giriş jurnalı</h2>${si.logins.length ? si.logins.map((l) => `<p style="margin:.5em 0"><b${l.outcome === 'ok' ? '' : ' style="color:#b3261e"'}>${esc(OUTCOME[l.outcome] ?? l.outcome)}</b> · ${esc(fmtDateTime(l.at))}<br><span class="num">${esc(device(l.ua))} · ${esc(l.ip)}</span></p>`).join('') : '<p>Hələ qeyd yoxdur.</p>'}
    <p>Tanımadığınız uğurlu giriş görsəniz, parolu dəyişin.</p></div>`;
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
    ? `<div class="panel"><h2>Qəbz oxuma aktivdir</h2><p>Anthropic açarı: <b class="num">${esc(ai.masked ?? '')}</b>. Xərclər bölməsində «Qəbz şəkli» düyməsi ilə qəbzin şəklini çəkin, məbləğ və mağaza avtomatik doldurulsun. Anthropic ödənişlidir; səyahət köməkçisi üçün pulsuz Google açarı kifayətdir.</p>
      <div class="btns"><button class="btn danger" data-act="ai-remove">Açarı sil</button></div></div>`
    : `<div class="panel"><h2>Qəbz oxuma</h2><p>Qəbzin şəklindən məbləğ, mağaza və kateqoriyanı oxumaq üçün Anthropic API açarı lazımdır (console.anthropic.com, ödənişlidir). Bu ixtiyaridir. Açar yalnız sizin serverinizdə saxlanılır.</p>
      <div class="field"><label for="ai-key">Anthropic açarı</label><input id="ai-key" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="sk-ant-..."></div>
      <div class="err" id="ai-err" role="alert"></div>
      <div class="btns"><button class="btn main" data-act="ai-save">Yadda saxla</button></div></div>`;
  const gmHtml = gm.connected
    ? `<div class="panel"><h2>Səyahət köməkçisi aktivdir</h2><p>Google açarı: <b class="num">${esc(gm.masked ?? '')}</b>. Şəxsi → Səyahət planları → «Beynimə tapşır» ilə səyahət tapşırığı yaza bilərsiniz.</p>
      <div class="btns"><button class="btn danger" data-act="gm-remove">Açarı sil</button></div></div>`
    : `<div class="panel"><h2>Səyahət köməkçisi (pulsuz)</h2><p>1. aistudio.google.com/apikey ünvanına Google hesabınızla daxil olun. 2. «Create API key» basın. 3. Açarı (AIza... və ya AQ. ilə başlayır) kopyalayıb bura yazın. Kart tələb olunmur, ödəniş yoxdur. Açar yalnız sizin serverinizdə saxlanılır.</p>
      <div class="field"><label for="gm-key">Google açarı</label><input id="gm-key" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="AQ. və ya AIza ilə başlayan açar"></div>
      <div class="err" id="gm-err" role="alert"></div>
      <div class="btns"><button class="btn main" data-act="gm-save">Yadda saxla</button></div></div>`;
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
  const group = (label: string, rows: string[]) => `<p class="lh">${label}</p><div class="setgroup">${rows.filter(Boolean).join('')}</div>`;
  const lastLogin = si.logins[0];
  const soundRow = `<div class="setrow"><span class="st">Səs effektləri</span><button class="swt${soundOn() ? ' on' : ''}" data-act="snd-toggle" aria-pressed="${soundOn()}">${soundOn() ? 'Səs açıqdır' : 'Səs bağlıdır'}</button></div>`;
  return `<div class="screen settings"><div class="top"><button class="back" data-go="">${ICON_BACK}Ana səhifə</button></div>
    <div class="head2"><h1>Ayarlar</h1></div>
    ${group('Ümumi', [soundRow, '<button class="setrow" data-go="rejimler"><span class="st">Peşə rejimi</span><span class="ss">Taksi, mühasib, həkim</span></button>', fold('push', 'Telefon bildirişləri', ps === 'on' ? 'Açıq' : ps === 'unsupported' ? 'Dəstəklənmir' : ps === 'denied' ? 'Bloklanıb' : 'Bağlı', pushHtml)])}
    ${group('Təhlükəsizlik', [fold('sec', 'İki mərhələli giriş', si.twofa ? 'Açıq' : 'Bağlı', secHtml, !!sec), accHtml ? fold('acc', 'Hesab', me.email ?? '', accHtml) : '', usersHtml ? fold('usr', 'İstifadəçilər', '', usersHtml) : '', fold('log', 'Giriş jurnalı', lastLogin ? fmtDateTime(lastLogin.at) : '', logHtml)])}
    ${group('Bağlantılar', [fold('tg', 'Telegram', s.connected && s.linked ? 'Bağlı' : s.connected ? 'Son addım' : 'Bağlı deyil', body), fold('ai', 'Qəbz oxuma', ai.connected ? 'Aktiv' : 'Açar yoxdur', aiHtml), fold('gm', 'Səyahət köməkçisi', gm.connected ? 'Aktiv' : 'Açar yoxdur', gmHtml), fold('om', 'Film reytinqi', om.connected ? 'Aktiv' : 'Açar yoxdur', omHtml)])}
    <div style="height:24px"></div></div>`;
}

/** Ayarlar ekranındakı düymələr. Tanınan düymə idisə true qaytarır. */
export function handleSettingsClick(el: HTMLElement, rerender: () => void): boolean {
  const snd = el.closest<HTMLElement>('[data-act="snd-toggle"]');
  if (snd) { setSound(!soundOn()); rerender(); return true; }
  const se = el.closest<HTMLElement>('[data-act^="sec-"]');
  if (se) {
    const act = se.dataset.act!;
    void (async () => {
      const codeVal = () => (document.getElementById('sec-code') as HTMLInputElement | null)?.value.trim() ?? '';
      try {
        if (act === 'sec-start') sec = await api<{ secret: string; uri: string }>('POST', '/settings/2fa/start');
        else if (act === 'sec-cancel' || act === 'sec-done') sec = null;
        else if (act === 'sec-enable') sec = await api<{ recovery: string[] }>('POST', '/settings/2fa/enable', { code: codeVal() });
        else if (act === 'sec-disable') await api('POST', '/settings/2fa/disable', { code: codeVal() });
        rerender();
      } catch (e) {
        const err = document.getElementById('sec-err');
        if (err) err.textContent = errorText(e); else toast(errorText(e));
      }
    })();
    return true;
  }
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
  const ac = el.closest<HTMLElement>('[data-act^="acc-"]');
  if (ac) {
    const act = ac.dataset.act!;
    const val = (id: string) => (document.getElementById(id) as HTMLInputElement | null)?.value ?? '';
    void (async () => {
      try {
        if (act === 'acc-pw') {
          await api('POST', '/account/password', { current: val('acc-cur'), next: val('acc-new') });
          toast('Parol dəyişdirildi. Digər cihazlardan çıxış edildi.');
          rerender();
        } else if (act === 'acc-out') {
          await api('POST', '/account/logout-all');
          location.reload();
        } else if (act === 'acc-del') {
          if (ac.dataset.armed !== '1') { ac.dataset.armed = '1'; ac.textContent = 'Geri qaytarmaq olmaz. Təsdiq üçün hazırkı parolu yazıb yenidən toxunun'; return; }
          await api('DELETE', '/account', { password: val('acc-cur') });
          location.reload();
        }
      } catch (e) {
        const err = document.getElementById('acc-err');
        if (err) err.textContent = errorText(e); else toast(errorText(e));
      }
    })();
    return true;
  }
  const us = el.closest<HTMLElement>('[data-act^="usr-"]');
  if (us) {
    const act = us.dataset.act!;
    void (async () => {
      try {
        if (act === 'usr-add') {
          await api('POST', '/users', { name: (document.getElementById('usr-name') as HTMLInputElement).value.trim(), password: (document.getElementById('usr-pw') as HTMLInputElement).value });
          toast('İstifadəçi əlavə olundu. Parolu ona özünüz verin.');
        } else if (act === 'usr-del') {
          if (us.dataset.armed !== '1') { us.dataset.armed = '1'; us.textContent = 'Bütün məlumatı silinəcək. Təsdiq üçün yenidən toxunun'; return; }
          await api('DELETE', `/users/${us.dataset.id}`);
        } else if (act === 'usr-pw') {
          const pw = prompt('Yeni parol (ən azı 8 simvol):');
          if (!pw) return;
          await api('POST', `/users/${us.dataset.id}/password`, { password: pw });
          toast('Parol dəyişdirildi.');
          return;
        }
        rerender();
      } catch (e) {
        const err = document.getElementById('usr-err');
        if (err && act === 'usr-add') err.textContent = errorText(e); else toast(errorText(e));
      }
    })();
    return true;
  }
  const other = el.closest<HTMLElement>('[data-act^="ai-"],[data-act^="om-"],[data-act^="gm-"]');
  if (other) {
    const act = other.dataset.act!;
    void (async () => {
      try {
        if (act === 'ai-save') {
          await api('PUT', '/settings/ai', { key: (document.getElementById('ai-key') as HTMLInputElement).value.trim() });
        } else if (act === 'gm-save') {
          await api('PUT', '/settings/gemini', { key: (document.getElementById('gm-key') as HTMLInputElement).value.trim() });
        } else if (act === 'gm-remove') {
          if (other.dataset.armed !== '1') { other.dataset.armed = '1'; other.textContent = 'Əminsiniz? Təsdiq üçün yenidən toxunun'; return; }
          await api('DELETE', '/settings/gemini');
        } else if (act === 'om-save') {
          await api('PUT', '/settings/omdb', { key: (document.getElementById('om-key') as HTMLInputElement).value.trim() });
        } else if (act === 'om-remove') {
          if (other.dataset.armed !== '1') { other.dataset.armed = '1'; other.textContent = 'Əminsiniz? Təsdiq üçün yenidən toxunun'; return; }
          await api('DELETE', '/settings/omdb');
        } else if (act === 'ai-remove') {
          if (other.dataset.armed !== '1') { other.dataset.armed = '1'; other.textContent = 'Əminsiniz? Təsdiq üçün yenidən toxunun'; return; }
          await api('DELETE', '/settings/ai');
        }
        rerender();
      } catch (e) {
        const err = document.getElementById(act.startsWith('om-') ? 'om-err' : act.startsWith('gm-') ? 'gm-err' : 'ai-err');
        if (err && (act === 'ai-save' || act === 'om-save' || act === 'gm-save')) err.textContent = errorText(e); else toast(errorText(e));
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
