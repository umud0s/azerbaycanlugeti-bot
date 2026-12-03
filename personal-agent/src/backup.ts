import fs from 'node:fs';
import path from 'node:path';
import type { Db } from './db/index.js';
import { bakuDay, addDays } from './money/dates.js';

const NAME = /^backup-(\d{4}-\d{2}-\d{2})\.sqlite$/;

/** Bazanın gündəlik nüsxəsini yazır, `keepDays`-dən köhnələrini silir. Fayl yolunu qaytarır. */
export async function runBackup(db: Db, dir: string, now: Date, keepDays = 14): Promise<string> {
  fs.mkdirSync(dir, { recursive: true });
  const today = bakuDay(now.toISOString());
  const file = path.join(dir, `backup-${today}.sqlite`);
  await db.backup(file);
  const oldest = addDays(today, -keepDays);
  for (const f of fs.readdirSync(dir)) {
    const m = NAME.exec(f);
    if (m && m[1] < oldest) fs.unlinkSync(path.join(dir, f));
  }
  return file;
}

/** Hər 30 dəqiqədən bir yoxlayır; Bakı vaxtı ilə 03:00-dan sonra bugünkü nüsxə yoxdursa yazır. */
export function startBackupSchedule(db: Db, dir: string): NodeJS.Timeout {
  const tick = async () => {
    const now = new Date();
    const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Baku', hour: '2-digit', hourCycle: 'h23' }).format(now));
    const target = path.join(dir, `backup-${bakuDay(now.toISOString())}.sqlite`);
    if (hour >= 3 && !fs.existsSync(target)) {
      try { await runBackup(db, dir, now); console.log('Ehtiyat nüsxə yazıldı:', target); } catch (e) { console.error('Ehtiyat nüsxə xətası:', e); }
    }
  };
  void tick();
  return setInterval(tick, 30 * 60 * 1000);
}
