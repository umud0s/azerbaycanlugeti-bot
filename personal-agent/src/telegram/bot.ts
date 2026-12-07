import crypto from 'node:crypto';
import type { Db } from '../db/index.js';
import { parseAmount, formatAmount } from '../money/amount.js';
import { buildMorningReport } from './report.js';
import { ingestSms, undoLastSms } from '../finance/sms.js';
import { buildForecast } from '../finance/forecast.js';
import { monthlyInsights, insightsText } from '../finance/insights.js';
import { bakuMonth } from '../money/dates.js';
import { getSetting, setSetting, delSetting, TG } from './store.js';
import type { TgClient, TgUpdate } from './client.js';

const MAX_PAIR_FAILS = 5;

export function newPairCode(db: Db): string {
  const code = String(crypto.randomInt(100000, 1000000));
  setSetting(db, TG.pairCode, code);
  setSetting(db, TG.pairFails, '0');
  return code;
}

const lower = (s: string): string => s.toLocaleLowerCase('az');

const HELP = [
  'Mən Bayquşam, sizin şəxsi köməkçiniz. Bacardıqlarım:',
  '• «35 taksi» yazın: 35 ₼ xərc kimi qeyd olunur.',
  '• Bank SMS-ini bura göndərin: məbləğ avtomatik yazılır. Səhv yazılıbsa /geri deyin.',
  '• /hesabat: bugünkü hesabat. /proqnoz: növbəti 30 günün pul axını. /analiz: bu ayın xülasəsi.',
  '• Vaxtı çatan iş, görüş və ödənişləri özüm xatırladıram. Səhər hesabatı hər gün 08:30-da gəlir.',
].join('\n');

/** «35 taksi», «12,5 çörək», «40 azn market» → xərc. Hesab: ilk hesab; kateqoriya: sözlərə görə, yoxdursa «Digər». */
function quickExpense(db: Db, text: string, now: Date): string | null {
  const m = /^(\d+(?:[.,]\d{1,2})?)\s*(?:₼|azn|man|manat)?\s+(\S.*)$/iu.exec(text.trim());
  if (!m) return null;
  let q: number;
  try { q = parseAmount(m[1]); } catch { return 'Məbləğ düzgün deyil.'; }
  const note = m[2].trim().slice(0, 200);
  const account = db.prepare('SELECT id, name FROM accounts ORDER BY id LIMIT 1').get() as { id: number; name: string } | undefined;
  if (!account) return 'Xərc yazmaq üçün əvvəlcə tətbiqdə bir hesab yaradın.';
  const cats = db.prepare("SELECT id, name FROM categories WHERE kind = 'expense'").all() as { id: number; name: string }[];
  const words = lower(note).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const cat = cats.find((c) => words.some((w) => lower(c.name).startsWith(w) && w.length >= 3)) ?? cats.find((c) => c.name === 'Digər');
  db.prepare("INSERT INTO transactions(account_id, kind, amount_q, category_id, note, at, status) VALUES(?, 'expense', ?, ?, ?, ?, 'done')")
    .run(account.id, q, cat?.id ?? null, note, now.toISOString());
  return `Yazıldı: ${formatAmount(q)} · ${cat?.name ?? 'kateqoriyasız'} · ${account.name}\n«${note}»`;
}

/** Bir gələn mesajı emal edir. Sahibə aid olmayan hesablara heç cavab verilmir. */
export async function handleMessage(db: Db, client: TgClient, msg: { chat: { id: number }; text?: string }, now: Date): Promise<void> {
  const chatId = msg.chat.id;
  const text = (msg.text ?? '').trim();
  const owner = getSetting(db, TG.chatId);

  if (!owner) {
    const code = getSetting(db, TG.pairCode);
    const given = /^(?:\/start\s+)?(\d{6})$/.exec(text)?.[1];
    if (code && given === code) {
      setSetting(db, TG.chatId, String(chatId));
      delSetting(db, TG.pairCode);
      delSetting(db, TG.pairFails);
      await client.sendMessage(chatId, `Hesabınız bağlandı. İndi bütün xatırlatmalar bura gələcək.\n\n${HELP}`);
      return;
    }
    if (given || text.startsWith('/start')) {
      const fails = Number(getSetting(db, TG.pairFails) ?? '0') + 1;
      if (fails >= MAX_PAIR_FAILS) newPairCode(db); else setSetting(db, TG.pairFails, String(fails));
    }
    await client.sendMessage(chatId, 'Bu bot şəxsi istifadə üçündür. Bağlamaq üçün tətbiqin Ayarlar bölməsindəki 6 rəqəmli kodu yazın.');
    return;
  }
  if (String(chatId) !== owner) return;

  if (/^\/(start|help|kömək|komek)(@\w+)?$/i.test(text)) { await client.sendMessage(chatId, HELP); return; }
  if (/^\/(hesabat|bugun|bu_gun)(@\w+)?$/i.test(text)) { await client.sendMessage(chatId, buildMorningReport(db, now)); return; }
  if (/^\/geri(@\w+)?$/i.test(text)) { await client.sendMessage(chatId, undoLastSms(db) ? 'Son SMS əməliyyatı silindi.' : 'Silinəcək SMS əməliyyatı yoxdur.'); return; }
  if (/^\/proqnoz(@\w+)?$/i.test(text)) {
    const f = buildForecast(db, now, 30);
    const lines = [`Bu gün hesablarda ${formatAmount(f.balance_q)} var.`, `30 gün sonra təxminən ${formatAmount(f.end_balance_q)} qalacaq. Ən aşağı nöqtə: ${formatAmount(f.lowest.balance_q)} (${f.lowest.date}).`];
    if (f.first_negative) lines.push(`Diqqət: ${f.first_negative} tarixində vəsait çatmaya bilər.`);
    await client.sendMessage(chatId, lines.join('\n')); return;
  }
  if (/^\/analiz(@\w+)?$/i.test(text)) { await client.sendMessage(chatId, insightsText(monthlyInsights(db, bakuMonth(now.toISOString())))); return; }
  const sms = ingestSms(db, text, now);
  if (sms) {
    if (sms.duplicate) { await client.sendMessage(chatId, 'Bu SMS artıq yazılıb.'); return; }
    await client.sendMessage(chatId, `SMS-dən yazıldı: ${formatAmount(sms.amount_q)} · ${sms.kind === 'income' ? 'gəlir' : 'xərc'}${sms.merchant ? ' · ' + sms.merchant : ''}. Səhvdirsə /geri yazın.`);
    return;
  }
  const reply = quickExpense(db, text, now);
  await client.sendMessage(chatId, reply ?? `Bunu başa düşmədim.\n\n${HELP}`);
}

/** Yeni yeniləmələri götürür; offset yalnız emaldan sonra irəli çəkilir. */
export async function pollOnce(db: Db, client: TgClient, timeoutSec: number, now: () => Date = () => new Date()): Promise<number> {
  const offset = Number(getSetting(db, TG.offset) ?? '0');
  const updates: TgUpdate[] = await client.getUpdates(offset, timeoutSec);
  for (const u of updates) {
    if (u.message) {
      try { await handleMessage(db, client, u.message, now()); } catch (e) { console.error('Telegram mesajı emal olunmadı:', (e as Error).message); }
    }
    setSetting(db, TG.offset, String(u.update_id + 1));
  }
  return updates.length;
}
