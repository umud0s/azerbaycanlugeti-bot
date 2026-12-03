import { api, errorText } from '../api.js';
import { esc } from '../ui.js';

export function showLogin(root: HTMLElement, onDone: () => void): void {
  root.innerHTML = `<div class="screen login">
    <img class="owl" src="/icons/icon-512.png" width="132" height="132" alt="" decoding="async">
    <h1>Bayquş</h1><p>Davam etmək üçün parolu yazın.</p>
    <div class="field"><label for="pw">Parol</label><input id="pw" type="password" autocomplete="current-password"></div>
    <div class="err" id="login-err" role="alert"></div>
    <button class="btn main" id="login-go">Daxil ol</button></div>`;
  const pw = root.querySelector<HTMLInputElement>('#pw')!;
  const err = root.querySelector<HTMLElement>('#login-err')!;
  const go = async () => {
    err.textContent = '';
    try { await api('POST', '/login', { password: pw.value }); onDone(); } catch (e) { err.innerHTML = esc(errorText(e)); }
  };
  root.querySelector('#login-go')!.addEventListener('click', go);
  pw.addEventListener('keydown', (e) => { if (e.key === 'Enter') void go(); });
  pw.focus();
}
