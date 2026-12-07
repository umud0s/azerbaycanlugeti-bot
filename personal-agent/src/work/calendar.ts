import type { Db } from '../db/index.js';
import { bakuDay } from '../money/dates.js';

export type CalItem = {
  kind: 'task' | 'meeting'; id: number; title: string; at: string; end: string | null; status: string;
  repeat: string | null; conflict: boolean;
};

type MeetRow = { id: number; topic: string; at: string; duration_min: number; status: string };
const endOf = (m: { at: string; duration_min: number }): number => Date.parse(m.at) + m.duration_min * 60_000;

/** `at`–`at+duration` aralığı ilə kəsişən planlı görüşlər (exclude: özünü saymamaq üçün). */
export function findConflicts(db: Db, at: string, durationMin: number, excludeId?: number): { id: number; topic: string; at: string }[] {
  const start = Date.parse(at);
  const end = start + durationMin * 60_000;
  const rows = db.prepare("SELECT id, topic, at, duration_min, status FROM meetings WHERE at IS NOT NULL AND status = 'planned'").all() as MeetRow[];
  return rows
    .filter((m) => m.id !== excludeId && Date.parse(m.at) < end && endOf(m) > start)
    .map((m) => ({ id: m.id, topic: m.topic, at: m.at }));
}

/** [from, to] (Bakı günləri, daxil) arası tapşırıq və görüşlər; üst-üstə düşən görüşlər `conflict: true` olur. */
export function buildCalendar(db: Db, from: string, to: string): { items: CalItem[]; conflicts: { a: number; b: number }[] } {
  const items: CalItem[] = [];
  const meets = (db.prepare("SELECT id, topic, at, duration_min, status FROM meetings WHERE at IS NOT NULL AND status != 'cancelled'").all() as MeetRow[])
    .filter((m) => bakuDay(m.at) >= from && bakuDay(m.at) <= to);
  const conflictIds = new Set<number>();
  const conflicts: { a: number; b: number }[] = [];
  const planned = meets.filter((m) => m.status === 'planned').sort((x, y) => x.at.localeCompare(y.at));
  for (let i = 0; i < planned.length; i++) {
    for (let j = i + 1; j < planned.length; j++) {
      if (Date.parse(planned[j].at) >= endOf(planned[i])) break;
      conflicts.push({ a: planned[i].id, b: planned[j].id });
      conflictIds.add(planned[i].id); conflictIds.add(planned[j].id);
    }
  }
  for (const m of meets) items.push({ kind: 'meeting', id: m.id, title: m.topic, at: m.at, end: new Date(endOf(m)).toISOString(), status: m.status, repeat: null, conflict: conflictIds.has(m.id) });
  const tasks = (db.prepare("SELECT id, title, due_at, status, repeat FROM tasks WHERE due_at IS NOT NULL AND status != 'done'").all() as { id: number; title: string; due_at: string; status: string; repeat: string | null }[])
    .filter((t) => bakuDay(t.due_at) >= from && bakuDay(t.due_at) <= to);
  for (const t of tasks) items.push({ kind: 'task', id: t.id, title: t.title, at: t.due_at, end: null, status: t.status, repeat: t.repeat, conflict: false });
  items.sort((a, b) => a.at.localeCompare(b.at));
  return { items, conflicts };
}
