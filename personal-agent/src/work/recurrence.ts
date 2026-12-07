import { bakuDay, addDays, addMonths, dueDayFor } from '../money/dates.js';

export type Repeat = 'daily' | 'weekly' | 'monthly';
export const REPEAT_LABELS: Record<Repeat, string> = { daily: 'Hər gün', weekly: 'Hər həftə', monthly: 'Hər ay' };

const hmFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Baku', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** Bakı günü + saatı (UTC+4) → UTC ISO. */
export function bakuToIso(day: string, hm: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const [h, mi] = hm.split(':').map(Number);
  return new Date(Date.UTC(y, m - 1, d, h - 4, mi)).toISOString();
}

/**
 * Təkrarlanan tapşırığın növbəti vaxtı: eyni saat, həftənin eyni günü / ayın eyni günü.
 * Həmişə `now`-dan sonrakı ilk uyğun vaxtı qaytarır (gecikmiş tapşırıq keçmişə düşmür).
 */
export function nextOccurrence(dueIso: string, repeat: Repeat, now: Date): string {
  const hm = hmFmt.format(new Date(dueIso));
  const day0 = bakuDay(dueIso);
  const anchorDay = Number(day0.slice(8, 10));
  let day = day0;
  for (let i = 0; i < 5000; i++) {
    day = repeat === 'daily' ? addDays(day, 1)
      : repeat === 'weekly' ? addDays(day, 7)
      : dueDayFor(addMonths(day.slice(0, 7), 1), anchorDay);
    const iso = bakuToIso(day, hm);
    if (Date.parse(iso) > now.getTime()) return iso;
  }
  throw new Error('nextOccurrence');
}
