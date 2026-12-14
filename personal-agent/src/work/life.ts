import type { Db } from '../db/index.js';
import { addDays, bakuDay } from '../money/dates.js';

const diff = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** Hər il təkrarlanan tarixin bu gündən sonrakı (və ya bu günkü) növbəti günü. 29 fevral qeyri-kəbisə ilində 28 fevrala düşür. */
export function nextAnnual(date: string, today: string): string {
  const [, m, d] = date.split('-');
  const at = (y: number) => {
    const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
    return `${y}-${m}-${m === '02' && d === '29' && !leap ? '28' : d}`;
  };
  const y = Number(today.slice(0, 4));
  return at(y) >= today ? at(y) : at(y + 1);
}

export type OccasionView = { next: string; days_left: number; turns: number | null };
export function occasionView(date: string, today: string): OccasionView {
  const next = nextAnnual(date, today);
  const birthYear = Number(date.slice(0, 4));
  return { next, days_left: diff(today, next), turns: birthYear > 1900 ? Number(next.slice(0, 4)) - birthYear : null };
}

export type DocView = { days_left: number; state: 'expired' | 'soon' | 'ok' };
export function docView(expires: string, remind: number, today: string): DocView {
  const days_left = diff(today, expires);
  return { days_left, state: days_left < 0 ? 'expired' : days_left <= remind ? 'soon' : 'ok' };
}

/** Ardıcıl neçə gündür (bu gün yoxlanmayıbsa dünəndən başlayaraq) vərdiş edilib. */
export function streak(days: Set<string>, today: string): number {
  let cur = days.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (days.has(cur)) { n++; cur = addDays(cur, -1); }
  return n;
}

export type HabitView = { id: number; title: string; active: number; done_today: boolean; streak: number; week: boolean[]; week_n: number };
export function habitsFor(db: Db, today: string, onlyActive = false): HabitView[] {
  const hs = db.prepare(`SELECT id, title, active FROM habits ${onlyActive ? 'WHERE active = 1' : ''} ORDER BY id DESC`).all() as { id: number; title: string; active: number }[];
  const logs = db.prepare('SELECT habit_id, day FROM habit_logs WHERE day >= ?').all(addDays(today, -400)) as { habit_id: number; day: string }[];
  return hs.map((h) => {
    const set = new Set(logs.filter((l) => l.habit_id === h.id).map((l) => l.day));
    const week = Array.from({ length: 7 }, (_, i) => set.has(addDays(today, i - 6)));
    return { ...h, done_today: set.has(today), streak: streak(set, today), week, week_n: week.filter(Boolean).length };
  });
}

export const todayOf = (now: Date): string => bakuDay(now.toISOString());
