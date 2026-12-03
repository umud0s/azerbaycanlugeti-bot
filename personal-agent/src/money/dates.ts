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
