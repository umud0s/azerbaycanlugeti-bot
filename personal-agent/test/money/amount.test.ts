import { describe, it, expect } from 'vitest';
import { parseAmount, formatAmount } from '../../src/money/amount.js';

describe('parseAmount', () => {
  it('parses decimals with comma or dot and thousand separators', () => {
    expect(parseAmount('12,50')).toBe(1250);
    expect(parseAmount('12.5')).toBe(1250);
    expect(parseAmount('1 920')).toBe(192000);
    expect(parseAmount('1 920 ₼')).toBe(192000);
    expect(parseAmount(300)).toBe(30000);
  });
  it.each(['abc', '-5', '0', '', '1.234', 'NaN'])('rejects %j', (v) => {
    expect(() => parseAmount(v)).toThrow(RangeError);
  });
  it('rejects non-finite and huge numbers', () => {
    expect(() => parseAmount(NaN)).toThrow(RangeError);
    expect(() => parseAmount(Infinity)).toThrow(RangeError);
    expect(() => parseAmount(-1)).toThrow(RangeError);
    expect(() => parseAmount('10000000000.01')).toThrow(RangeError);
  });
});

describe('formatAmount', () => {
  it('formats with thin-space thousands and manat sign', () => {
    expect(formatAmount(192000)).toBe('1 920 ₼');
    expect(formatAmount(1250)).toBe('12,50 ₼');
    expect(formatAmount(5)).toBe('0,05 ₼');
    expect(formatAmount(-6000)).toBe('−60 ₼');
  });
});
