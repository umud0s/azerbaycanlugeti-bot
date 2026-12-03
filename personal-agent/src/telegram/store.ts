import type { Db } from '../db/index.js';

export function getSetting(db: Db, key: string): string | null {
  const r = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined;
  return r?.value ?? null;
}
export function setSetting(db: Db, key: string, value: string): void {
  db.prepare('INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
}
export function delSetting(db: Db, key: string): void {
  db.prepare('DELETE FROM settings WHERE key = ?').run(key);
}

export const TG = {
  token: 'tg_token',
  username: 'tg_username',
  chatId: 'tg_chat_id',
  pairCode: 'tg_pair_code',
  pairFails: 'tg_pair_fails',
  offset: 'tg_offset',
  reportDay: 'tg_report_day',
} as const;
