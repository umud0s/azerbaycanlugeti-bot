import { api, errorText, ApiError } from '../api.js';
import { esc } from '../ui.js';

export function showLogin(root: HTMLElement, onDone: () => void): void {
  root.innerHTML = `<div class="screen login">
    <img class="owl" src="/icons/icon-512.png" width="132" height="132" alt="" decoding="async">
    <h1>Bayquş</h1><p id="login-lead">Davam etmək üçün parolu yazın.</p>
    <div class="field"><label for="pw">Parol</label><input id="pw" type="password" autocomplete="current-password"></div>
    <div class="field" id="code-field" hidden><label for="code">Təsdiq kodu</label><input id="code" inputmode="numeric" autocomplete="one-time-code" autocapitalize="off" spellcheck="false" placeholder="6 rəqəm və ya bərpa kodu"></div>
    <div class="err" id="login-err" role="alert"></div>
    <button class="btn main" id="login-go">Daxil ol</button></div>`;
  const pw = root.querySelector<HTMLInputElement>('#pw')!;
  const code = root.querySelector<HTMLInputElement>('#code')!;
  const codeField = root.querySelector<HTMLElement>('#code-field')!;
  const err = root.querySelector<HTMLElement>('#login-err')!;
  const go = async () => {
    err.textContent = '';
    try {
      await api('POST', '/login', { password: pw.value, code: code.value });
      onDone();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'CODE_REQUIRED') {
        codeField.hidden = false;
        root.querySelector('#login-lead')!.textContent = 'Parol düzgündür. İndi doğrulama tətbiqindəki 6 rəqəmli kodu yazın.';
        code.focus();
        return;
      }
      err.innerHTML = esc(errorText(e));
    }
  };
  root.querySelector('#login-go')!.addEventListener('click', go);
  for (const el of [pw, code]) el.addEventListener('keydown', (e) => { if (e.key === 'Enter') void go(); });
  pw.focus();
}
