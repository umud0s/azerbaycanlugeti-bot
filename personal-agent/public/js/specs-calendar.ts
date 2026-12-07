/* eslint-disable @typescript-eslint/no-explicit-any */
import { api } from './api.js';
import { addDays, addMonths, bakuDay, daysInMonth, periodRange } from '../../src/money/dates.js';
import { fmtDay, bakuToday } from './time.js';
import { esc } from './ui.js';
import type { RowView, Spec } from './types.js';

const WEEKDAYS = ['Bazar', 'Bazar ertəsi', 'Çərşənbə axşamı', 'Çərşənbə', 'Cümə axşamı', 'Cümə', 'Şənbə'];
const SHORT = ['B.e', 'Ç.a', 'Çər', 'C.a', 'Cüm', 'Şən', 'Baz'];
const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avqust', 'sentyabr', 'oktyabr', 'noyabr', 'dekabr'];
const dow = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay();
const hm = (iso: string) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Baku', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
const REPEAT: Record<string, string> = { daily: 'hər gün', weekly: 'hər həftə', monthly: 'hər ay' };

/** Chip → göstərilən günlərin aralığı. */
function range(chip: string): { from: string; to: string; month: string | null } {
  const today = bakuToday();
  if (chip === 'week' || chip === 'nextweek') {
    const w = periodRange('week', chip === 'week' ? today : addDays(today, 7));
    return { ...w, month: null };
  }
  const month = chip === 'nextmonth' ? addMonths(today.slice(0, 7), 1) : today.slice(0, 7);
  return { from: `${month}-01`, to: `${month}-${String(daysInMonth(month)).padStart(2, '0')}`, month };
}

export const calendarSpec: Spec = {
  id: 'teqvim', parent: 'is', title: 'Təqvim',
  chips: [{ id: 'week', label: 'Bu həftə' }, { id: 'nextweek', label: 'Növbəti həftə' }, { id: 'month', label: 'Bu ay' }, { id: 'nextmonth', label: 'Növbəti ay' }],
  defaultChip: 'week', reloadOnChip: true,
  load: async (chip) => {
    const r = range(chip || 'week');
    const cal = await api<any>('GET', `/calendar?from=${r.from}&to=${r.to}`);
    return { ...cal, ...r, chip: chip || 'week' };
  },
  homeText: (d) => `${d.items.length} qeyd${d.conflicts.length ? `, ${d.conflicts.length} toqquşma` : ''}`,
  tiles: (d) => {
    const today = bakuToday();
    return [
      { k: 'Bu gün', v: String(d.items.filter((i: any) => bakuDay(i.at) === today).length) },
      { k: 'Bu aralıqda', v: String(d.items.length) },
      { k: 'Toqquşma', v: String(d.conflicts.length), alert: d.conflicts.length > 0 },
    ];
  },
  extra: (d) => {
    if (!d.month) return '';
    const counts = new Map<string, { n: number; clash: boolean }>();
    for (const i of d.items) {
      const day = bakuDay(i.at);
      const c = counts.get(day) ?? { n: 0, clash: false };
      c.n++; c.clash = c.clash || i.conflict;
      counts.set(day, c);
    }
    const first = `${d.month}-01`;
    const lead = (dow(first) + 6) % 7;
    const total = daysInMonth(d.month);
    const today = bakuToday();
    let h = `<div class="cal" aria-label="${esc(MONTHS[Number(d.month.slice(5, 7)) - 1])} ${esc(d.month.slice(0, 4))}">`;
    h += [1, 2, 3, 4, 5, 6, 0].map((i) => `<div class="dow">${SHORT[i]}</div>`).join('');
    for (let i = 0; i < lead; i++) h += '<div class="day out"></div>';
    for (let n = 1; n <= total; n++) {
      const day = `${d.month}-${String(n).padStart(2, '0')}`;
      const c = counts.get(day);
      h += `<div class="day${day === today ? ' today' : ''}${c?.clash ? ' clash' : ''}">${n}${c ? `<i>${c.clash ? '⚠' : '•'}${c.n}</i>` : ''}</div>`;
    }
    return `${h}</div>`;
  },
  rows: (d) => {
    const rows: RowView[] = [];
    const byDay = new Map<string, any[]>();
    for (const i of d.items) byDay.set(bakuDay(i.at), [...(byDay.get(bakuDay(i.at)) ?? []), i]);
    const week = d.chip === 'week' || d.chip === 'nextweek';
    const days = week ? Array.from({ length: 7 }, (_, k) => addDays(d.from, k)) : [...byDay.keys()].sort();
    const today = bakuToday();
    for (const day of days) {
      const list = byDay.get(day) ?? [];
      rows.push({ item: null, head: true, title: `${WEEKDAYS[dow(day)]}, ${fmtDay(day)}${day === today ? ' · bu gün' : ''}`, meta: list.length ? `${list.length} qeyd` : 'Boş', late: false });
      for (const i of list) {
        const time = i.kind === 'meeting' ? `${hm(i.at)}–${hm(i.end)}` : hm(i.at);
        rows.push({
          item: null, title: `${i.kind === 'meeting' ? 'Görüş' : 'Tapşırıq'}: ${i.title}`,
          meta: [time, i.repeat && `↻ ${REPEAT[i.repeat]}`].filter(Boolean).join(' · '),
          pill: i.conflict ? ['Toqquşma', 'late'] : i.kind === 'meeting' ? ['Görüş', 'wait'] : undefined,
        });
      }
    }
    return rows;
  },
};
