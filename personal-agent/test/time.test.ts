import { describe, it, expect } from 'vitest';
import { bakuLocalToIso, isoToBakuLocal, fmtDay, fmtDateTime, qToInput } from '../public/js/time.js';

describe('Baku local time conversions', () => {
  it('treats datetime-local input as Baku time (UTC+4)', () => {
    expect(bakuLocalToIso('2026-12-02T15:00')).toBe('2026-12-02T11:00:00.000Z');
    expect(bakuLocalToIso('2026-12-03T01:30')).toBe('2026-12-02T21:30:00.000Z');
  });
  it('round-trips', () => {
    expect(isoToBakuLocal('2026-12-02T11:00:00.000Z')).toBe('2026-12-02T15:00');
    expect(isoToBakuLocal(bakuLocalToIso('2027-01-01T00:05'))).toBe('2027-01-01T00:05');
  });
  it('rejects an empty or malformed value', () => {
    expect(() => bakuLocalToIso('')).toThrow(RangeError);
    expect(() => bakuLocalToIso('abc')).toThrow(RangeError);
  });
  it('formats days and times in Azerbaijani, Baku zone', () => {
    expect(fmtDay('2026-12-02')).toBe('2 dekabr');
    expect(fmtDateTime('2026-12-02T11:00:00.000Z')).toBe('2 dekabr, 15:00');
    expect(fmtDateTime('2026-12-02T20:30:00.000Z')).toBe('3 dekabr, 00:30');
  });
  it('shows money in an input-friendly way', () => {
    expect(qToInput(1250)).toBe('12,5');
    expect(qToInput(30000)).toBe('300');
    expect(qToInput(5)).toBe('0,05');
  });
});
