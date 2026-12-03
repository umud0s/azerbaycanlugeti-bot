const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avqust', 'sentyabr', 'oktyabr', 'noyabr', 'dekabr'];
const BAKU_OFFSET_H = 4;

const parts = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Baku', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
function bakuParts(iso: string) {
  const o: Record<string, string> = {};
  for (const p of parts.formatToParts(new Date(iso))) o[p.type] = p.value;
  return o;
}

/** <input type="datetime-local"> dəyəri (Bakı vaxtı) → UTC ISO. */
export function bakuLocalToIso(local: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local);
  if (!m) throw new RangeError('Tarix və saat düzgün deyil');
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  return new Date(Date.UTC(y, mo - 1, d, h - BAKU_OFFSET_H, mi)).toISOString();
}
export function isoToBakuLocal(iso: string): string {
  const p = bakuParts(iso);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
export function fmtDay(day: string): string {
  const [, m, d] = day.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]}`;
}
export function fmtDateTime(iso: string): string {
  const p = bakuParts(iso);
  return `${fmtDay(`${p.year}-${p.month}-${p.day}`)}, ${p.hour}:${p.minute}`;
}
export function bakuToday(now = new Date()): string {
  const p = bakuParts(now.toISOString());
  return `${p.year}-${p.month}-${p.day}`;
}
export function bakuNowLocal(now = new Date()): string {
  return isoToBakuLocal(now.toISOString());
}
/** Qəpik → forma sahəsi üçün "12,5" kimi mətn. */
export function qToInput(q: number): string {
  const whole = Math.floor(q / 100);
  const frac = q % 100;
  if (frac === 0) return String(whole);
  return `${whole},${String(frac).padStart(2, '0').replace(/0$/, '')}`;
}
