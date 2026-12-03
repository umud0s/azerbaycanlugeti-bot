import type { Db } from '../db/index.js';
import { bakuDay } from '../money/dates.js';
import { makeTelegramClient, type TgClient } from './client.js';
import { dueReminders, markSent } from './reminders.js';
import { buildMorningReport } from './report.js';
import { pollOnce } from './bot.js';
import { getSetting, setSetting, TG } from './store.js';

const REPORT_FROM_MIN = 8 * 60 + 30;
const REPORT_UNTIL_MIN = 22 * 60;

function bakuMinutes(now: Date): number {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Baku', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  const n = (t: string) => Number(p.find((x) => x.type === t)!.value);
  return n('hour') * 60 + n('minute');
}

/** Dəqiqədə bir çağırılır: vaxtı gələn xatırlatmaları və günün hesabatını göndərir. */
export async function runTick(db: Db, client: TgClient, now: Date): Promise<void> {
  const chat = getSetting(db, TG.chatId);
  if (!chat) return;
  const chatId = Number(chat);
  for (const r of dueReminders(db, now)) {
    try { await client.sendMessage(chatId, r.text); markSent(db, r.key); } catch (e) { console.error('Xatırlatma göndərilmədi:', (e as Error).message); }
  }
  const today = bakuDay(now.toISOString());
  const mins = bakuMinutes(now);
  if (getSetting(db, TG.reportDay) !== today && mins >= REPORT_FROM_MIN && mins < REPORT_UNTIL_MIN) {
    try { await client.sendMessage(chatId, buildMorningReport(db, now)); setSetting(db, TG.reportDay, today); } catch (e) { console.error('Hesabat göndərilmədi:', (e as Error).message); }
  }
}

export type TelegramRunner = { stop(): void };

/** Token Ayarlar səhifəsində verildiyi anda (yenidən başlatmadan) işə düşür. */
export function startTelegram(db: Db, factory: (token: string) => TgClient = makeTelegramClient): TelegramRunner {
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  const sleep = (ms: number) => new Promise<void>((r) => { timer = setTimeout(r, ms); });

  void (async () => {
    while (!stopped) {
      const token = getSetting(db, TG.token);
      if (!token) { await sleep(5000); continue; }
      try { await pollOnce(db, factory(token), 25); } catch (e) { console.error('Telegram sorğusu uğursuz oldu:', (e as Error).message); await sleep(10_000); }
    }
  })();

  const tickTimer = setInterval(() => {
    const token = getSetting(db, TG.token);
    if (token) void runTick(db, factory(token), new Date()).catch((e) => console.error('Xatırlatma dövrü xətası:', (e as Error).message));
  }, 60_000);

  return { stop() { stopped = true; clearInterval(tickTimer); if (timer) clearTimeout(timer); } };
}
