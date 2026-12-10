import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../db/index.js';
import { addDays, bakuDay } from '../money/dates.js';
import { bakuToIso } from '../work/recurrence.js';
import { listSubs } from '../push/index.js';
import { getSetting } from '../telegram/store.js';
import { TG } from '../telegram/store.js';

type Med = { id: number; name: string; dose: string | null; times: string; start_date: string | null; end_date: string | null; remind: number; remind_before_min: number; created_at?: string };
export type Slot = { med_id: number; name: string; dose: string | null; time: string; taken: boolean };

const timesOf = (m: Med): string[] => m.times.split(',').map((x) => x.trim()).filter(Boolean);
const activeOn = (m: Med, day: string): boolean => !((m.start_date && day < m.start_date) || (m.end_date && day > m.end_date));

/** Verilən gün üçün bütün qəbul vaxtları və qəbul edilib-edilmədiyi. */
export function slotsFor(db: Db, day: string): Slot[] {
  const meds = db.prepare('SELECT id, name, dose, times, start_date, end_date, remind, remind_before_min, created_at FROM medications WHERE active = 1 ORDER BY name').all() as Med[];
  const taken = new Set((db.prepare('SELECT med_id, time FROM med_intakes WHERE day = ?').all(day) as { med_id: number; time: string }[]).map((r) => `${r.med_id}|${r.time}`));
  const out: Slot[] = [];
  for (const m of meds) {
    if (!activeOn(m, day) || (m.created_at && bakuDay(m.created_at) > day)) continue; // dərman əlavə olunmamışdan əvvəlki günlər hesaba düşmür
    for (const t of timesOf(m)) out.push({ med_id: m.id, name: m.name, dose: m.dose, time: t, taken: taken.has(`${m.id}|${t}`) });
  }
  return out.sort((a, b) => a.time.localeCompare(b.time) || a.name.localeCompare(b.name));
}

export function registerMeds(app: FastifyInstance, db: Db, now: () => Date = () => new Date()): void {
  app.get('/api/medications/today', async () => {
    const nowDate = now();
    const today = bakuDay(nowDate.toISOString());
    const slots = slotsFor(db, today);
    // Son 7 gün (bu gün yalnız vaxtı keçmiş qəbullar): qəbul faizi
    let planned = 0; let done = 0;
    for (let i = 0; i < 7; i++) {
      const day = addDays(today, -i);
      for (const s of slotsFor(db, day)) {
        if (i === 0 && Date.parse(bakuToIso(day, s.time)) > nowDate.getTime()) continue;
        planned++; if (s.taken) done++;
      }
    }
    return {
      day: today, slots,
      taken_n: slots.filter((s) => s.taken).length, total_n: slots.length,
      week_pct: planned ? Math.round((done / planned) * 100) : null,
      channels: { push: listSubs(db).length > 0, telegram: !!getSetting(db, TG.chatId) },
    };
  });

  app.post('/api/medications/:id/intake', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const p = z.object({ time: z.string().regex(/^\d{2}:\d{2}$/), taken: z.boolean().default(true), day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }).safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: 'VALIDATION' });
    const m = db.prepare('SELECT id, name, dose, times, start_date, end_date, remind, remind_before_min FROM medications WHERE id = ?').get(id) as Med | undefined;
    if (!m) return reply.code(404).send({ error: 'NOT_FOUND' });
    const today = bakuDay(now().toISOString());
    const day = p.data.day ?? today;
    // Yalnız bu gün və dünən: köhnə günləri sonradan dəyişmək hesabatı pozar.
    if (day !== today && day !== addDays(today, -1)) return reply.code(400).send({ error: 'VALIDATION' });
    if (!timesOf(m).includes(p.data.time)) return reply.code(400).send({ error: 'BAD_TIMES' });
    if (p.data.taken) db.prepare('INSERT OR IGNORE INTO med_intakes(med_id, day, time) VALUES (?,?,?)').run(id, day, p.data.time);
    else db.prepare('DELETE FROM med_intakes WHERE med_id = ? AND day = ? AND time = ?').run(id, day, p.data.time);
    return { ok: true };
  });
}
