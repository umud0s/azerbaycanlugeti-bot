import { describe, it, expect } from 'vitest';
import { bakuDay, bakuMonth, dueDayFor, addDays } from '../../src/money/dates.js';

describe('Baku time', () => {
  it('23:30 UTC belongs to the next Baku day', () => {
    expect(bakuDay('2026-12-02T20:30:00Z')).toBe('2026-12-03');
    expect(bakuDay('2026-12-02T19:59:00Z')).toBe('2026-12-02');
  });
  it('month rolls over at Baku midnight', () => {
    expect(bakuMonth('2026-11-30T20:00:00Z')).toBe('2026-12');
  });
});
describe('dueDayFor', () => {
  it('clamps to the last day of the month', () => {
    expect(dueDayFor('2027-02', 31)).toBe('2027-02-28');
    expect(dueDayFor('2028-02', 31)).toBe('2028-02-29');
    expect(dueDayFor('2026-04', 31)).toBe('2026-04-30');
    expect(dueDayFor('2026-12', 5)).toBe('2026-12-05');
  });
});
describe('addDays', () => {
  it('adds across month ends', () => {
    expect(addDays('2026-12-20', 30)).toBe('2027-01-19');
  });
});
