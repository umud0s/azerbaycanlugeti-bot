import { describe, it, expect } from 'vitest';
import { materializeRecurring, type Recurring } from '../../src/money/recurring.js';
import { bakuDay } from '../../src/money/dates.js';

const rec: Recurring = { id: 7, name: 'İdman zalı', amount_q: 6000, day_of_month: 31, account_id: 1, category_id: 3, ends_on: null };

describe('materializeRecurring', () => {
  it('uses the last day of a short month and marks past dates done', () => {
    const t = materializeRecurring(rec, '2027-02', [], '2027-03-01')!;
    expect(bakuDay(t.at)).toBe('2027-02-28');
    expect(t.status).toBe('done');
    expect(t).toMatchObject({ kind: 'expense', amount_q: 6000, recurring_id: 7, account_id: 1 });
  });
  it('marks future dates expected', () => {
    expect(materializeRecurring({ ...rec, day_of_month: 20 }, '2026-12', [], '2026-12-03')!.status).toBe('expected');
  });
  it('returns null when that month already has a row for this recurring id', () => {
    const existing = [{ kind: 'expense' as const, amount_q: 6000, at: '2026-12-31T08:00:00Z', status: 'expected' as const, recurring_id: 7 }];
    expect(materializeRecurring(rec, '2026-12', existing, '2026-12-03')).toBeNull();
  });
  it('returns null after ends_on', () => {
    expect(materializeRecurring({ ...rec, ends_on: '2026-11-30' }, '2026-12', [], '2026-12-03')).toBeNull();
  });
});
