import crypto from 'node:crypto';

export type GoogleIdentity = { sub: string; email: string; name: string };
export type Jwk = { kid: string; kty: string; n: string; e: string; alg?: string };
export type GoogleKeys = () => Promise<Jwk[]>;

const ISSUERS = new Set(['https://accounts.google.com', 'accounts.google.com']);

let cache: { at: number; keys: Jwk[] } | null = null;
/** Google-un açıq açarları (1 saat yadda saxlanır). */
export const fetchGoogleKeys: GoogleKeys = async () => {
  if (cache && Date.now() - cache.at < 3600_000) return cache.keys;
  const res = await fetch('https://www.googleapis.com/oauth2/v3/certs');
  if (!res.ok) throw new Error('GOOGLE_KEYS_UNAVAILABLE');
  const keys = ((await res.json()) as { keys: Jwk[] }).keys;
  cache = { at: Date.now(), keys };
  return keys;
};

const b64 = (s: string) => Buffer.from(s, 'base64url');

/**
 * Google ID tokenini yoxlayır: imza (RS256), buraxan (iss), tətbiq (aud), vaxt (exp) və təsdiqlənmiş e-poçt.
 * Uğursuz olanda səbəbi olmadan `null` qaytarır.
 */
export async function verifyGoogleIdToken(idToken: string, audiences: string[], keys: GoogleKeys, nowMs = Date.now()): Promise<GoogleIdentity | null> {
  try {
    const parts = idToken.split('.');
    if (parts.length !== 3 || audiences.length === 0) return null;
    const header = JSON.parse(b64(parts[0]).toString('utf8')) as { alg?: string; kid?: string };
    if (header.alg !== 'RS256' || !header.kid) return null;
    const jwk = (await keys()).find((k) => k.kid === header.kid);
    if (!jwk) return null;
    const ok = crypto.verify('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`), crypto.createPublicKey({ key: jwk as never, format: 'jwk' }), b64(parts[2]));
    if (!ok) return null;
    const c = JSON.parse(b64(parts[1]).toString('utf8')) as { iss?: string; aud?: string; exp?: number; sub?: string; email?: string; email_verified?: boolean | string; name?: string };
    if (!c.iss || !ISSUERS.has(c.iss) || !c.aud || !audiences.includes(c.aud)) return null;
    if (typeof c.exp !== 'number' || c.exp * 1000 <= nowMs) return null;
    if (!c.sub || !c.email || !(c.email_verified === true || c.email_verified === 'true')) return null;
    return { sub: c.sub, email: c.email.toLowerCase(), name: (c.name ?? c.email.split('@')[0]).slice(0, 40) };
  } catch {
    return null;
  }
}
