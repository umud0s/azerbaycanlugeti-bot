import type { Db } from '../db/index.js';

export type Reminder = { key: string; text: string };

const MIN = 60_000;
/** Vaxtı keçəndən sonra bu qədər müddət ərzində xatırlatma hələ də göndərilir (server dayanıbsa). */
const GRACE_MS = 6 * 60 * MIN;
const MEETING_LEAD_MIN = 30;

const hm = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Baku', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
export const bakuHm = (iso: string): string => hm.format(new Date(iso));

function leftText(ms: number): string {
  const min = Math.round(ms / MIN);
  if (min <= 0) return 'vaxtı çatıb';
  if (min < 60) return `${min} dəqiqə qalıb`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m === 0 ? `${h} saat qalıb` : `${h} saat ${m} dəqiqə qalıb`;
}

type Row = { id: number; title: string; at: string; before: number | null };

function collect(rows: Row[], kind: string, label: string, now: number, defaultBefore: number | null, out: Reminder[]): void {
  for (const r of rows) {
    const at = Date.parse(r.at);
    if (Number.isNaN(at)) continue;
    const lead = (r.before ?? defaultBefore ?? 0) * MIN;
    if (now < at - lead || now > at + GRACE_MS) continue;
    out.push({
      key: `${kind}:${r.id}:${r.at}:${r.before ?? ''}`,
      text: `${label}: ${r.title}\nSaat ${bakuHm(r.at)} · ${leftText(at - now)}`,
    });
  }
}

/** Vaxtı gəlmiş, hələ göndərilməmiş xatırlatmalar. Göndərilənlərin qeydi çağıran tərəfdədir. */
export function dueReminders(db: Db, nowDate: Date): Reminder[] {
  const now = nowDate.getTime();
  const out: Reminder[] = [];
  const tasks = db.prepare(
    "SELECT id, title, due_at AS at, remind_before_min AS before FROM tasks WHERE due_at IS NOT NULL AND status NOT IN ('done')",
  ).all() as Row[];
  collect(tasks, 'task', 'Tapşırıq', now, null, out);
  const meetings = db.prepare(
    "SELECT id, topic AS title, at, NULL AS before FROM meetings WHERE at IS NOT NULL AND status = 'planned'",
  ).all() as Row[];
  collect(meetings, 'meeting', 'Görüş', now, MEETING_LEAD_MIN, out);
  const health = db.prepare(
    "SELECT id, title, at, remind_before_min AS before FROM health_entries WHERE at IS NOT NULL AND status = 'planned'",
  ).all() as Row[];
  collect(health, 'health', 'Sağlamlıq', now, null, out);
  const sent = db.prepare('SELECT 1 FROM sent_notifications WHERE key = ?');
  return out.filter((r) => !sent.get(r.key));
}

export function markSent(db: Db, key: string): void {
  db.prepare('INSERT OR IGNORE INTO sent_notifications(key) VALUES(?)').run(key);
}
