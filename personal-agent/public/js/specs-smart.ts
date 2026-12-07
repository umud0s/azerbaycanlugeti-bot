/* eslint-disable @typescript-eslint/no-explicit-any */
import { api } from './api.js';
import { formatAmount } from '../../src/money/amount.js';
import { addMonths } from '../../src/money/dates.js';
import { bakuToday, fmtDay, qToInput } from './time.js';
import type { Spec } from './types.js';

const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avqust', 'sentyabr', 'oktyabr', 'noyabr', 'dekabr'];
const monthLabel = (ym: string) => `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
const KIND_LABEL: Record<string, string> = { up: 'Artım', down: 'Azalma', save: 'Qənaət imkanı', budget: 'Büdcə', rate: 'Yığım', info: 'Qeyd' };
const SOURCE_LABEL: Record<string, string> = { expected: 'Gözlənilən', recurring: 'Daimi ödəniş', bill: 'Kommunal', debt: 'Borc ödənişi', income_pattern: 'Gəlir (təxmin)' };

export const smartSpecs: Spec[] = [
  {
    id: 'proqnoz', parent: 'maliyye', title: 'Pul axını proqnozu',
    chips: [{ id: '30', label: '30 gün' }, { id: '60', label: '60 gün' }, { id: '90', label: '90 gün' }],
    defaultChip: '60', reloadOnChip: true,
    load: (chip) => api<any>('GET', `/forecast?days=${chip || '60'}`),
    homeText: (d) => (d.first_negative ? `Çatışmazlıq: ${fmtDay(d.first_negative)}` : `Sonda ${formatAmount(d.end_balance_q)}`),
    tiles: (d) => [
      { k: 'Bu gün', v: formatAmount(d.balance_q) },
      { k: `${d.days} gün sonra`, v: formatAmount(d.end_balance_q), alert: d.end_balance_q < 0 },
      { k: 'Ən aşağı', v: formatAmount(d.lowest.balance_q), alert: d.lowest.balance_q < 0 },
    ],
    rows: (d) => {
      const at = (day: string) => d.points.find((p: any) => p.date === day)?.balance_q;
      const rows: any[] = [];
      rows.push(d.first_negative
        ? { item: null, title: `${fmtDay(d.first_negative)} tarixində vəsait çatmayacaq`, meta: 'Gözlənilən xərclərə görə hesab mənfiyə düşür. Öncədən gəlir və ya ödəniş vaxtını nəzərdən keçirin.', late: true }
        : { item: null, title: 'Bu müddətdə hesab mənfiyə düşmür', meta: `Ən aşağı nöqtə ${fmtDay(d.lowest.date)}: ${formatAmount(d.lowest.balance_q)}` });
      rows.push({ item: null, title: 'Gündəlik adi xərc', meta: 'Son 60 günün orta göstəricisi (daimi və kommunal ödənişlər çıxılıb)', amount: formatAmount(d.daily_spend_q) });
      for (const e of d.events) {
        rows.push({
          item: null, title: e.label,
          meta: `${fmtDay(e.date)} · ${SOURCE_LABEL[e.source] ?? ''} · o gün qalıq ${formatAmount(at(e.date) ?? 0)}`,
          amount: `${e.kind === 'income' ? '+' : '−'}${formatAmount(e.amount_q)}`,
        });
      }
      return rows;
    },
  },
  {
    id: 'borcplani', parent: 'maliyye', title: 'Borc ödəmə planı',
    chips: [{ id: 'avalanche', label: 'Faiz üzrə' }, { id: 'snowball', label: 'Kiçik borc əvvəl' }],
    defaultChip: 'avalanche',
    load: () => api<any>('GET', '/debt-plan'),
    homeText: (d) => (d.plan?.months ? `${d.plan.months} aya bağlanır` : d.debts.length ? 'Plan qurula bilmir' : 'Plan üçün borc yoxdur'),
    tiles: (d) => d.plan ? [
      { k: 'Aylıq ayrılan', v: formatAmount(d.plan.monthly_budget_q) },
      { k: 'Bağlanma', v: d.plan.months ? `${d.plan.months} ay` : 'bitmir', alert: !d.plan.months },
      { k: 'Faiz qənaəti', v: formatAmount(d.plan.saved_interest_q) },
    ] : [],
    topActions: [{
      label: 'Aylıq əlavə məbləğ',
      fields: [{ key: 'extra', label: 'Minimumdan əlavə ayda neçə ₼ ayıra bilərsiniz?', kind: 'money', allowZero: true }],
      initial: (_i, d) => ({ extra: qToInput(d.extra_q) }),
      run: async (v) => { await api('PUT', '/debt-plan', { extra: typeof v.extra === 'number' ? qToInput(v.extra) : '0' }); },
    }],
    rows: (d, chip) => {
      if (!d.plan) return [{ item: null, title: 'Planlaşdırıla bilən borc yoxdur', meta: 'Ümumi məbləği və aylıq ödənişi olan borc əlavə edin. Ümumi məbləği olmayan öhdəliklər plana düşmür.' }];
      const plan = d.method === chip ? d.plan : d.other;
      const start = bakuToday().slice(0, 7);
      const rows: any[] = [];
      if (!plan.months) rows.push({ item: null, title: 'Bu ödənişlərlə borclar bitmir', meta: 'Aylıq ödəniş faizi örtmür. Əlavə məbləğ ayırmaq və ya faizi aşağı salmaq lazımdır.', late: true });
      else rows.push({ item: null, title: `Hamısı ${monthLabel(addMonths(start, plan.months))} ayında bağlanır`, meta: `${plan.months} ay, ümumi faiz ${formatAmount(plan.total_interest_q)}` });
      if (plan.baseline_months && plan.months && plan.baseline_months > plan.months) rows.push({ item: null, title: 'Əlavə ödəniş nə qazandırır', meta: `Yalnız minimumla ${plan.baseline_months} ay çəkərdi. ${plan.baseline_months - plan.months} ay tez bitir.` });
      plan.order.forEach((o: any, i: number) => {
        const debt = d.debts.find((x: any) => x.id === o.id);
        rows.push({ item: null, title: `${i + 1}. ${o.person}`, meta: `${o.month}. ayda bağlanır${debt?.rate_pct != null ? ` · illik ${debt.rate_pct}%` : ''}`, amount: debt ? formatAmount(debt.remaining_q) : undefined });
      });
      const first = d.debts.find((x: any) => x.id === plan.order[0]?.id);
      if (first) rows.push({ item: null, title: `Əvvəlcə «${first.person}» borcuna yönəldin`, meta: chip === 'avalanche' ? 'Ən yüksək faizli borcu əvvəl bağlamaq ümumi faiz xərcini ən çox azaldır.' : 'Ən kiçik borcu əvvəl bağlamaq tez nəticə verir və minimum ödənişi azad edir.' });
      return rows;
    },
  },
  {
    id: 'analiz', parent: 'maliyye', title: 'Aylıq analiz',
    chips: [{ id: 'cur', label: 'Bu ay' }, { id: 'prev', label: 'Keçən ay' }],
    defaultChip: 'cur', reloadOnChip: true,
    load: (chip) => {
      const cur = bakuToday().slice(0, 7);
      return api<any>('GET', `/insights?month=${chip === 'prev' ? addMonths(cur, -1) : cur}`);
    },
    homeText: (d) => (d.insights[0]?.text ?? 'Məlumat toplanır').slice(0, 48),
    tiles: (d) => [
      { k: 'Gəlir', v: formatAmount(d.income_q) },
      { k: 'Xərc', v: formatAmount(d.expense_q) },
      { k: 'Keçən ay xərc', v: formatAmount(d.prev_expense_q) },
    ],
    rows: (d) => d.insights.map((i: any) => ({ item: null, title: i.text, meta: KIND_LABEL[i.kind] ?? 'Qeyd', late: i.kind === 'budget' })),
  },
];
