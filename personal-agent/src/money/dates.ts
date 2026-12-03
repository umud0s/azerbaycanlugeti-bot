const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Baku', year: 'numeric', month: '2-digit', day: '2-digit' });

/** UTC ISO → Bakı vaxtı ilə 'YYYY-MM-DD'. */
export function bakuDay(utcIso: string): string {
  return fmt.format(new Date(utcIso));
}
export function bakuMonth(utcIso: string): string {
  return bakuDay(utcIso).slice(0, 7);
}
export function daysInMonth(month: string): number {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}
/** Ayın N-ci günü; ay qısadırsa son günə qısaldır. */
export function dueDayFor(month: string, dayOfMonth: number): string {
  const d = Math.min(dayOfMonth, daysInMonth(month));
  return `${month}-${String(d).padStart(2, '0')}`;
}
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
/** 'YYYY-MM-DD' günü Bakı günorta vaxtına (UTC ISO) çevirir. */
export function bakuNoonIso(day: string): string {
  return `${day}T08:00:00.000Z`;
}

export type Period = 'week' | 'month' | 'year';
/** Verilən gün daxil olan həftənin (bazar ertəsi–bazar), ayın və ya ilin ilk və son günü. */
export function periodRange(period: Period, day: string): { from: string; to: string } {
  const [y, m, d] = day.split('-').map(Number);
  if (period === 'year') return { from: `${y}-01-01`, to: `${y}-12-31` };
  if (period === 'month') {
    const month = day.slice(0, 7);
    return { from: `${month}-01`, to: `${month}-${String(daysInMonth(month)).padStart(2, '0')}` };
  }
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const from = addDays(day, -((dow + 6) % 7));
  return { from, to: addDays(from, 6) };
}

/** 'YYYY-MM' ayına n ay əlavə edir (mənfi də ola bilər). */
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}

/**
 * Növbəti ödəniş tarixi. Aylıq: +1 ay, illik: +12 ay; gün həmişə ilkin gündür (31 → fevralda 28, martda yenə 31).
 * Son tarix (endDate) varsa, ondan sonraya keçmir.
 */
export function nextDueDate(due: string, payType: 'monthly' | 'yearly' | 'once', dueDay: number, endDate?: string | null): string {
  if (payType === 'once') return due;
  const next = dueDayFor(addMonths(due.slice(0, 7), payType === 'monthly' ? 1 : 12), dueDay);
  if (endDate && next > endDate) return endDate > due ? endDate : due;
  return next;
}
