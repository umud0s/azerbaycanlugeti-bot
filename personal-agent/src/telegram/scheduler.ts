import type { Db } from '../db/index.js';
import { bakuDay, bakuMonth } from '../money/dates.js';
import { makeTelegramClient, type TgClient } from './client.js';
import { dueReminders, markSent } from './reminders.js';
import { buildMorningReport } from './report.js';
import { monthlyInsights, insightsText } from '../finance/insights.js';
import { addMonths } from '../money/dates.js';
import { pushToAll, listSubs, type PushSender } from '../push/index.js';
import { weeklyReview, weeklyText } from '../finance/weekly.js';
import { pollOnce } from './bot.js';
import { getSetting, setSetting, TG } from './store.js';

const REPORT_FROM_MIN = 8 * 60 + 30;
const REPORT_UNTIL_MIN = 22 * 60;

function bakuMinutes(now: Date): number {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Baku', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  const n = (t: string) => Number(p.find((x) => x.type === t)!.value);
  return n('hour') * 60 + n('minute');
}

/** Dəqiqədə bir çağırılır: vaxtı gələn xatırlatmaları və günün hesabatını bütün kanallara (Telegram, telefon bildirişi) göndərir. */
export async function runTick(db: Db, client: TgClient | null, now: Date, push?: PushSender): Promise<void> {
  const chat = getSetting(db, TG.chatId);
  const tg = client && chat ? { client, chatId: Number(chat) } : null;
  const hasPush = !!push && listSubs(db).length > 0;
  if (!tg && !hasPush) return;
  /** Ən azı bir kanala çatıbsa true. */
  const deliver = async (text: string, extra: { url?: string; med?: { id: number; time: string; day: string } } = {}): Promise<boolean> => {
    let ok = false;
    if (tg) { try { await tg.client.sendMessage(tg.chatId, text); ok = true; } catch (e) { console.error('Telegram mesajı göndərilmədi:', (e as Error).message); } }
    if (hasPush && (await pushToAll(db, push!, text, 'Bayquş', extra))) ok = true;
    return ok;
  };
  for (const r of dueReminders(db, now)) {
    if (await deliver(r.text, { url: r.url, med: r.med })) markSent(db, r.key);
  }
  const today = bakuDay(now.toISOString());
  const mins = bakuMinutes(now);
  if (getSetting(db, TG.reportDay) !== today && mins >= REPORT_FROM_MIN && mins < REPORT_UNTIL_MIN) {
    if (await deliver(buildMorningReport(db, now))) setSetting(db, TG.reportDay, today);
  }
  // Bazar günü axşam (19:00-dan sonra) həftənin xülasəsi
  const dow = new Date(`${today}T12:00:00Z`).getUTCDay();
  if (dow === 0 && mins >= 19 * 60 && mins < REPORT_UNTIL_MIN && getSetting(db, 'tg_week_review') !== today) {
    if (await deliver(weeklyText(weeklyReview(db, now)))) setSetting(db, 'tg_week_review', today);
  }
  // Ayın 1-də (09:00-dan sonra) keçən ayın xülasəsi
  const insightKey = 'tg_insight_month';
  const month = bakuMonth(now.toISOString());
  if (today.endsWith('-01') && mins >= 9 * 60 && mins < REPORT_UNTIL_MIN && getSetting(db, insightKey) !== month) {
    if (await deliver(insightsText(monthlyInsights(db, addMonths(month, -1))))) setSetting(db, insightKey, month);
  }
}

export type TelegramRunner = { stop(): void };

/** Token Ayarlar səhifəsində verildiyi anda (yenidən başlatmadan) işə düşür. */
export function startTelegram(db: Db, factory: (token: string) => TgClient = makeTelegramClient, push?: PushSender): TelegramRunner {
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
    void runTick(db, token ? factory(token) : null, new Date(), push).catch((e) => console.error('Xatırlatma dövrü xətası:', (e as Error).message));
  }, 60_000);

  return { stop() { stopped = true; clearInterval(tickTimer); if (timer) clearTimeout(timer); } };
}
