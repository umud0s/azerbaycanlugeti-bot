const MAX_Q = 1_000_000_000_000;

/** Daxil edilən məbləği tam ədəd qəpiyə çevirir. Sıfır, mənfi və yanlış formatı rədd edir. */
export function parseAmount(input: string | number): number {
  let s: string;
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) throw new RangeError('Məbləğ düzgün deyil');
    s = String(input);
  } else {
    s = input.replace(/[\s  ]/g, '').replace(/₼|AZN/gi, '').replace(',', '.');
  }
  if (!/^\d+(\.\d{1,2})?$/.test(s)) throw new RangeError('Məbləğ düzgün deyil');
  const [whole, frac = ''] = s.split('.');
  const q = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  if (!(q > 0)) throw new RangeError('Məbləğ sıfırdan böyük olmalıdır');
  if (q > MAX_Q) throw new RangeError('Məbləğ çox böyükdür');
  return q;
}

/** 192000 → "1 920 ₼" (nazik boşluq mində, sonra sıxışmayan boşluq). */
export function formatAmount(q: number): string {
  const neg = q < 0;
  const abs = Math.abs(q);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  const w = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const body = frac === 0 ? w : `${w},${String(frac).padStart(2, '0')}`;
  return `${neg ? '−' : ''}${body} ₼`;
}
