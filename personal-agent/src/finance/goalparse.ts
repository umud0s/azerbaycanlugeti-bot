import { parseAmount } from '../money/amount.js';
import { addMonths, dueDayFor, daysInMonth } from '../money/dates.js';

const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avqust', 'sentyabr', 'oktyabr', 'noyabr', 'dekabr'];
const FILLER = /(?<!\p{L})(üçün|qədər|dək|kimi|yığmaq|yığım|yığ|lazımdır|hədəf|istəyirəm|ərzində)(?!\p{L})/gu;

export type ParsedGoal = { name: string; target_q: number; due_date: string | null };

/** «Noutbuk üçün 1 500 ₼, avqusta qədər» kimi sərbəst mətndən hədəf çıxarır. `today`: Bakı günü (YYYY-MM-DD). */
export function parseGoalText(input: string, today: string): ParsedGoal {
  let t = input.toLocaleLowerCase('az').replace(/\s+/g, ' ').trim();
  let due: string | null = null;

  // 1) ay adı (istəyə görə gün və il): «15 avqusta», «avqust 2027»
  const mRe = new RegExp(`(?:(\\d{1,2})\\s+)?(${MONTHS.join('|')})\\p{L}*(?:\\s+(20\\d\\d))?`, 'u');
  const m = mRe.exec(t);
  if (m) {
    const idx = MONTHS.indexOf(m[2]) + 1;
    const mm = String(idx).padStart(2, '0');
    const todayY = Number(today.slice(0, 4));
    const pick = (y: number) => {
      const month = `${y}-${mm}`;
      return dueDayFor(month, m[1] ? Number(m[1]) : daysInMonth(month));
    };
    due = m[3] ? pick(Number(m[3])) : pick(todayY);
    if (!m[3] && due <= today) due = pick(todayY + 1);
    t = t.replace(m[0], ' ');
  } else {
    // 2) nisbi müddət: «6 aya», «2 ilə»
    const r = /(\d{1,3})\s*(ay|il)(?:a|ə|dan|dən|ədək|dək)?\b/.exec(t);
    if (r) {
      const n = Number(r[1]) * (r[2] === 'il' ? 12 : 1);
      due = dueDayFor(addMonths(today.slice(0, 7), n), Number(today.slice(8)));
      t = t.replace(r[0], ' ');
    }
  }

  // 3) məbləğ: əvvəlcə valyuta işarəsi olan, yoxsa ilk ədəd
  const cur = /(\d[\d\s.,]*)\s*(?:₼|manat|azn)/.exec(t);
  const num = cur ?? /(\d[\d\s.,]*\d|\d)/.exec(t);
  if (!num) throw new Error('Məbləği tapa bilmədim. Məsələn: «Noutbuk üçün 1500 ₼, avqusta qədər».');
  let target_q: number;
  try { target_q = parseAmount(num[1].replace(/\s+/g, '').replace(/[.,]$/, '')); } catch { throw new Error('Məbləği düzgün oxuya bilmədim.'); }
  t = t.replace(num[0], ' ');

  const name = t.replace(/[₼,;:]|(?<!\p{L})(manat|azn)(?!\p{L})/gu, ' ').replace(FILLER, ' ').replace(/\s+/g, ' ').trim();
  return { name: name ? name[0].toLocaleUpperCase('az') + name.slice(1) : 'Hədəf', target_q, due_date: due };
}
