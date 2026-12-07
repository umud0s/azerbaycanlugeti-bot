import crypto from 'node:crypto';
import type { Db } from '../db/index.js';
import { getSetting, setSetting, delSetting } from '../telegram/store.js';
import { verifyTotp } from './totp.js';

const K = { secret: 'totp_secret', pending: 'totp_pending', last: 'totp_last_step', recovery: 'totp_recovery' } as const;
const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

export const twofaEnabled = (db: Db): boolean => !!getSetting(db, K.secret);
export const pendingSecret = (db: Db): string | null => getSetting(db, K.pending);
export const setPending = (db: Db, s: string): void => setSetting(db, K.pending, s);
export const recoveryLeft = (db: Db): number => (JSON.parse(getSetting(db, K.recovery) ?? '[]') as string[]).length;

export function newRecoveryCodes(): string[] {
  return Array.from({ length: 8 }, () => `${crypto.randomBytes(3).toString('hex')}-${crypto.randomBytes(3).toString('hex')}`);
}

/** Pending kodu təsdiqləyib 2FA-nı açır; bir dəfə göstərilən bərpa kodlarını qaytarır. Yanlış kodda null. */
export function enableTwofa(db: Db, code: string, now: number): string[] | null {
  const secret = pendingSecret(db);
  if (!secret) return null;
  const step = verifyTotp(secret, code.trim(), now);
  if (step === null) return null;
  const codes = newRecoveryCodes();
  db.transaction(() => {
    setSetting(db, K.secret, secret);
    setSetting(db, K.last, String(step));
    setSetting(db, K.recovery, JSON.stringify(codes.map(sha)));
    delSetting(db, K.pending);
  })();
  return codes;
}

/** Giriş kodunu yoxlayır: ya 6 rəqəmli kod (bir kodu iki dəfə qəbul etmir), ya bir dəfəlik bərpa kodu. */
export function checkSecondFactor(db: Db, input: string, now: number): boolean {
  const secret = getSetting(db, K.secret);
  if (!secret) return true;
  const code = input.trim().toLowerCase();
  const step = verifyTotp(secret, code, now);
  if (step !== null) {
    if (step <= Number(getSetting(db, K.last) ?? 0)) return false;
    setSetting(db, K.last, String(step));
    return true;
  }
  const list = JSON.parse(getSetting(db, K.recovery) ?? '[]') as string[];
  const h = sha(code);
  const i = list.indexOf(h);
  if (i < 0) return false;
  list.splice(i, 1);
  setSetting(db, K.recovery, JSON.stringify(list));
  return true;
}

export function disableTwofa(db: Db): void {
  for (const k of Object.values(K)) delSetting(db, k);
}

export type LoginOutcome = 'ok' | 'wrong_password' | 'wrong_code' | 'locked';
export function logLogin(db: Db, ip: string, ua: string | undefined, outcome: LoginOutcome): void {
  db.prepare('INSERT INTO login_events(ip, ua, outcome) VALUES(?,?,?)').run(ip, (ua ?? '').slice(0, 160), outcome);
  db.prepare('DELETE FROM login_events WHERE id <= (SELECT MAX(id) FROM login_events) - 200').run();
}
export const recentLogins = (db: Db, n = 15) =>
  db.prepare('SELECT at, ip, ua, outcome FROM login_events ORDER BY id DESC LIMIT ?').all(n) as { at: string; ip: string; ua: string; outcome: LoginOutcome }[];
