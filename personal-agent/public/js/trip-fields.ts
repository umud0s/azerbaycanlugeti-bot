import type { Field } from './types.js';

export type TripPill = [string, '' | 'done' | 'wait' | 'late'];
export const TRIP_STATUS: Record<string, TripPill> = { idea: ['Fikir', ''], planned: ['Planlanıb', 'wait'], booked: ['Bilet alınıb', 'wait'], done: ['Bitib', 'done'] };

export const TRIP_FIELDS: Field[] = [
  { key: 'place', label: 'Məkan', kind: 'text', required: true, placeholder: 'məs. Tbilisi' },
  { key: 'start_date', label: 'Gediş tarixi', kind: 'date' },
  { key: 'end_date', label: 'Qayıdış tarixi', kind: 'date' },
  { key: 'budget_q', label: 'Büdcə, ₼', kind: 'money' },
  { key: 'status', label: 'Vəziyyət', kind: 'select', options: Object.entries(TRIP_STATUS).map(([k, v]) => [k, v[0]] as [string, string]) },
  { key: 'note', label: 'Qeyd', kind: 'text' },
];

/** Səyahətə qədər qalan günün oxunaqlı yazısı. */
export function countdown(t: { days_to_start: number | null; phase: string | null }): string | null {
  if (t.days_to_start === null) return null;
  if (t.phase === 'ongoing') return 'Davam edir';
  if (t.phase === 'past') return 'Bitib';
  return t.days_to_start === 0 ? 'Bu gün' : t.days_to_start === 1 ? 'Sabah' : `${t.days_to_start} gün qalıb`;
}
