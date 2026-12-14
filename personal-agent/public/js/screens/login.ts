import { api, errorText, ApiError } from '../api.js';
import { esc } from '../ui.js';

/** Giriş və qeydiyyat bir ekranda: «Qeydiyyat» düyməsi formu dəyişir. */
export function showLogin(root: HTMLElement, onDone: () => void): void {
  let mode: 'in' | 'up' = 'in';
  const draw = () => {
    const up = mode === 'up';
    root.innerHTML = `<div class="screen login">
    <img class="owl" src="/owl.svg" width="132" height="132" alt="" decoding="async">
    <h1>Beynim</h1><p id="login-lead">${up ? 'Hesab açın: məlumatınız yalnız sizə məxsus ayrı yerdə saxlanılır.' : 'Davam etmək üçün daxil olun.'}</p>
    ${up ? '<div class="field"><label for="nm">Adınız</label><input id="nm" autocomplete="given-name" maxlength="40"></div>' : ''}
    <div class="field"><label for="em">E-poçt</label><input id="em" type="email" inputmode="email" autocomplete="${up ? 'email' : 'username'}" autocapitalize="off" spellcheck="false"></div>
    <div class="field"><label for="pw">Parol${up ? ' (ən azı 10 simvol)' : ''}</label><input id="pw" type="password" autocomplete="${up ? 'new-password' : 'current-password'}"></div>
    <div class="field" id="code-field" hidden><label for="code">Təsdiq kodu</label><input id="code" inputmode="numeric" autocomplete="one-time-code" autocapitalize="off" spellcheck="false" placeholder="6 rəqəm və ya bərpa kodu"></div>
    <div class="err" id="login-err" role="alert"></div>
    <button class="btn main" id="login-go">${up ? 'Hesab aç' : 'Daxil ol'}</button>
    <p class="note" style="text-align:center;margin-top:14px"><button class="more" id="login-mode">${up ? 'Hesabım var, daxil olmaq istəyirəm' : 'Hesabınız yoxdur? Qeydiyyatdan keçin'}</button></p></div>`;
    const q = <T extends HTMLElement>(s: string) => root.querySelector<T>(s)!;
    const em = q<HTMLInputElement>('#em'), pw = q<HTMLInputElement>('#pw'), code = q<HTMLInputElement>('#code'), err = q<HTMLElement>('#login-err');
    const go = async () => {
      err.textContent = '';
      try {
        if (up) await api('POST', '/register', { email: em.value, name: q<HTMLInputElement>('#nm').value, password: pw.value });
        else await api('POST', '/login', { email: em.value.trim(), password: pw.value, code: code.value });
        onDone();
      } catch (e) {
        if (e instanceof ApiError && e.code === 'CODE_REQUIRED') {
          q('#code-field').hidden = false;
          q('#login-lead').textContent = 'Parol düzgündür. İndi doğrulama tətbiqindəki 6 rəqəmli kodu yazın.';
          code.focus();
          return;
        }
        err.innerHTML = esc(errorText(e));
      }
    };
    q('#login-go').addEventListener('click', go);
    q('#login-mode').addEventListener('click', () => { mode = up ? 'in' : 'up'; draw(); });
    for (const el of [em, pw, code]) el.addEventListener('keydown', (e) => { if ((e as KeyboardEvent).key === 'Enter') void go(); });
    (up ? q<HTMLInputElement>('#nm') : em).focus();
  };
  draw();
}
