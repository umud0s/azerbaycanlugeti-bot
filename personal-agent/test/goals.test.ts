import { describe, it, expect } from 'vitest';
import { parseGoalText } from '../src/finance/goalparse.js';
import { goalPlan } from '../src/finance/goals.js';

const TODAY = '2026-12-08';
describe('hədəf mətnini oxuma', () => {
  it('ad, məbləğ və ay', () => {
    expect(parseGoalText('Noutbuk üçün 1 500 ₼, avqusta qədər', TODAY)).toEqual({ name: 'Noutbuk', target_q: 150000, due_date: '2027-08-31' });
  });
  it('gün və il ilə, valyutasız', () => {
    expect(parseGoalText('Səyahət 3200 15 iyun 2027', TODAY)).toEqual({ name: 'Səyahət', target_q: 320000, due_date: '2027-06-15' });
  });
  it('ay hələ gəlməyibsə həmin il, keçibsə növbəti il', () => {
    expect(parseGoalText('Velosiped 800 manat noyabra qədər', TODAY).due_date).toBe('2027-11-30'); // noyabr bu il keçib
    expect(parseGoalText('Velosiped 800 manat dekabra qədər', TODAY).due_date).toBe('2026-12-31');
  });
  it('nisbi müddət və tarixsiz', () => {
    expect(parseGoalText('Telefon 900 azn 6 aya', TODAY)).toMatchObject({ name: 'Telefon', target_q: 90000, due_date: '2027-06-08' });
    expect(parseGoalText('Təcili ehtiyat 5000', TODAY)).toEqual({ name: 'Təcili ehtiyat', target_q: 500000, due_date: null });
  });
  it('məbləğ yoxdursa aydın xəta', () => {
    expect(() => parseGoalText('Noutbuk avqusta qədər', TODAY)).toThrow(/Məbləği tapa bilmədim/);
  });
});

describe('hədəf planı', () => {
  it('aylıq lazım olan məbləğ və gedişat', () => {
    const p = goalPlan({ target_q: 150000, saved_q: 30000, due_date: '2027-08-31', monthly_q: null }, TODAY);
    expect(p).toMatchObject({ pct: 20, remaining_q: 120000, months_left: 9, need_monthly_q: 13334, status: 'ok' });
  });
  it('aylıq ödəniş azdırsa «geridə», vaxt keçibsə «gecikir», tamamdırsa «done»', () => {
    expect(goalPlan({ target_q: 150000, saved_q: 0, due_date: '2027-03-08', monthly_q: 10000 }, TODAY).status).toBe('behind');
    expect(goalPlan({ target_q: 150000, saved_q: 0, due_date: '2026-11-01', monthly_q: null }, TODAY).status).toBe('late');
    expect(goalPlan({ target_q: 150000, saved_q: 150000, due_date: null, monthly_q: null }, TODAY).status).toBe('done');
    expect(goalPlan({ target_q: 150000, saved_q: 0, due_date: null, monthly_q: 50000 }, TODAY)).toMatchObject({ status: 'open', projected_date: '2027-03-08' });
  });
});
