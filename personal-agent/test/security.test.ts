import { describe, it, expect } from 'vitest';
import { loadConfig } from '../src/config.js';
import { buildApp } from '../src/app.js';
import { openDb, migrate } from '../src/db/index.js';
import { hashPassword } from '../src/auth.js';
import { totpAt, verifyTotp, fromBase32, base32 } from '../src/security/totp.js';

const PW = 'test-parol-123';
async function setup() {
  const config = loadConfig({ SESSION_SECRET: 's'.repeat(32), OWNER_PASSWORD_HASH: await hashPassword(PW) });
  const db = openDb(':memory:'); migrate(db);
  const app = buildApp({ config, db });
  const login = (payload: unknown, ip = '10.0.0.5') => app.inject({ method: 'POST', url: '/api/login', payload: payload as never, remoteAddress: ip, headers: { 'user-agent': 'Mozilla/5.0 (Linux; Android 14) Chrome/120' } });
  const first = await login({ password: PW });
  const cookie = String(first.headers['set-cookie']).split(';')[0];
  const call = (method: 'GET' | 'POST', url: string, payload?: unknown) => app.inject({ method, url, payload: payload as never, headers: { cookie } });
  return { app, db, login, call };
}
const nowCode = (secret: string, offset = 0) => totpAt(secret, Math.floor(Date.now() / 30_000) + offset);

describe('TOTP', () => {
  it('RFC 6238 test vektoru (T=59 → ...287082) və base32 gediş-gəliş', () => {
    const secret = base32(Buffer.from('12345678901234567890'));
    expect(secret).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
    expect(totpAt(secret, 1)).toBe('287082');
    expect(fromBase32(secret).toString()).toBe('12345678901234567890');
    expect(verifyTotp(secret, '287082', 59_000)).toBe(1);
    expect(verifyTotp(secret, '287082', 59_000 + 90_000)).toBeNull();
    expect(verifyTotp(secret, 'abcdef', 59_000)).toBeNull();
  });
});

describe('iki mərhələli giriş', () => {
  async function enable() {
    const s = await setup();
    const { secret, uri } = (await s.call('POST', '/api/settings/2fa/start')).json();
    expect(uri).toContain('otpauth://totp/');
    expect((await s.call('POST', '/api/settings/2fa/enable', { code: '000000' })).statusCode).toBe(400);
    const r = await s.call('POST', '/api/settings/2fa/enable', { code: nowCode(secret) });
    expect(r.statusCode).toBe(200);
    return { ...s, secret, recovery: r.json().recovery as string[] };
  }
  it('açıq olmayanda yalnız parol kifayətdir', async () => {
    const { login } = await setup();
    expect((await login({ password: PW })).statusCode).toBe(204);
  });
  it('açıq olanda kod istənir; yanlış kod rədd, düzgün kod qəbul olunur, eyni kod ikinci dəfə keçmir', async () => {
    const { login, secret } = await enable();
    const need = await login({ password: PW }, '10.0.0.9');
    expect(need.statusCode).toBe(401);
    expect(need.json().error).toBe('CODE_REQUIRED');
    expect((await login({ password: PW, code: '111111' }, '10.0.0.9')).json().error).toBe('BAD_CODE');
    // enable zamanı istifadə olunmuş addımdan sonrakı addım (gələcək, ±1 tolerantlıq daxilində)
    const ok = await login({ password: PW, code: nowCode(secret, 1) }, '10.0.0.9');
    expect(ok.statusCode).toBe(204);
    expect((await login({ password: PW, code: nowCode(secret, 1) }, '10.0.0.9')).json().error).toBe('BAD_CODE');
  });
  it('bərpa kodu bir dəfə işləyir', async () => {
    const { login, recovery } = await enable();
    expect((await login({ password: PW, code: recovery[0] }, '10.0.0.8')).statusCode).toBe(204);
    expect((await login({ password: PW, code: recovery[0] }, '10.0.0.8')).statusCode).toBe(401);
  });
  it('yanlış parolda kod haqqında məlumat verilmir; yanlış kodlar bloklanmaya aparır', async () => {
    const { login } = await enable();
    expect((await login({ password: 'səhv', code: '123456' }, '10.0.0.7')).json().error).toBe('BAD_PASSWORD');
    for (let i = 0; i < 5; i++) await login({ password: PW, code: '111111' }, '10.0.0.6');
    expect((await login({ password: PW, code: '111111' }, '10.0.0.6')).statusCode).toBe(429);
  });
  it('söndürmək üçün kod lazımdır; jurnal cəhdləri göstərir', async () => {
    const { call, secret, login } = await enable();
    expect((await call('POST', '/api/settings/2fa/disable', { code: '111111' })).statusCode).toBe(400);
    await login({ password: 'səhv' }, '10.0.0.4');
    const sec = (await call('GET', '/api/settings/security')).json();
    expect(sec.twofa).toBe(true);
    expect(sec.recovery_left).toBe(8);
    expect(sec.logins.map((l: { outcome: string }) => l.outcome)).toContain('wrong_password');
    expect(sec.logins[0].ua).toContain('Android');
    expect((await call('POST', '/api/settings/2fa/disable', { code: nowCode(secret, 1) })).statusCode).toBe(204);
    expect((await call('GET', '/api/settings/security')).json().twofa).toBe(false);
  });
  it('qeydiyyatsız sorğu 401', async () => {
    const { app } = await setup();
    expect((await app.inject({ method: 'GET', url: '/api/settings/security' })).statusCode).toBe(401);
  });
});
