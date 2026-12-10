import * as webpush from 'web-push';
import type { Db } from '../db/index.js';
import { getSetting, setSetting } from '../telegram/store.js';

export type PushSub = { endpoint: string; p256dh: string; auth: string };
export type PushSender = {
  publicKey: string;
  /** 'gone': abunəlik artıq etibarsızdır (silinməlidir). Digər xətalar atılır. */
  send(sub: PushSub, payload: string): Promise<'ok' | 'gone'>;
};

/** VAPID açarları ilk istifadədə yaranır və bazada saxlanılır. */
export function makePushSender(db: Db): PushSender {
  let pub = getSetting(db, 'push_vapid_pub');
  let priv = getSetting(db, 'push_vapid_priv');
  if (!pub || !priv) {
    const k = webpush.generateVAPIDKeys();
    pub = k.publicKey; priv = k.privateKey;
    setSetting(db, 'push_vapid_pub', pub);
    setSetting(db, 'push_vapid_priv', priv);
  }
  const opts = { vapidDetails: { subject: 'https://baygus.online', publicKey: pub, privateKey: priv }, TTL: 6 * 3600 };
  return {
    publicKey: pub,
    async send(sub, payload) {
      try {
        await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload, opts);
        return 'ok';
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) return 'gone';
        throw e;
      }
    },
  };
}

export function listSubs(db: Db): PushSub[] {
  return db.prepare('SELECT endpoint, p256dh, auth FROM push_subscriptions').all() as PushSub[];
}

/** Bütün abunə olmuş cihazlara göndərir; ən azı birinə çatıbsa true. Ölü abunəliklər silinir. */
export async function pushToAll(db: Db, sender: PushSender, body: string, title = 'Bayquş', extra: { url?: string; med?: { id: number; time: string; day: string } } = {}): Promise<boolean> {
  const payload = JSON.stringify({ title, body, url: extra.url ?? '/', med: extra.med });
  let ok = false;
  for (const s of listSubs(db)) {
    try {
      if ((await sender.send(s, payload)) === 'gone') db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(s.endpoint);
      else ok = true;
    } catch (e) { console.error('Push göndərilmədi:', (e as Error).message); }
  }
  return ok;
}
