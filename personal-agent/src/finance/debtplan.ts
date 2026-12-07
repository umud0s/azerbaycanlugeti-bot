/** Borcları bağlama planı: «uçqun» (ən yüksək faiz əvvəl) və «qar topu» (ən kiçik qalıq əvvəl). Pul qəpikdir. */
export type PlanDebt = {
  id: number;
  person: string;
  remaining_q: number;
  rate_pct: number | null;
  /** Aylıq minimum ödəniş (qəpik). */
  min_q: number;
};
export type PlanMethod = 'avalanche' | 'snowball';
export type PlanResult = {
  method: PlanMethod;
  monthly_budget_q: number;
  months: number | null;
  total_interest_q: number;
  /** Heç bir əlavə vəsait olmadan, yalnız minimum ödənişlərlə. */
  baseline_months: number | null;
  baseline_interest_q: number;
  saved_interest_q: number;
  order: { id: number; person: string; month: number }[];
};

const MAX_MONTHS = 600;

function simulate(debts: PlanDebt[], budget: number, method: PlanMethod, rollover: boolean) {
  const st = debts.map((d) => ({ ...d, bal: d.remaining_q, done: false, month: 0 }));
  let interest = 0;
  let month = 0;
  const order: { id: number; person: string; month: number }[] = [];
  const priority = () => {
    const open = st.filter((d) => !d.done);
    return open.sort((a, b) => method === 'avalanche' ? (b.rate_pct ?? 0) - (a.rate_pct ?? 0) || a.bal - b.bal : a.bal - b.bal || (b.rate_pct ?? 0) - (a.rate_pct ?? 0));
  };
  while (st.some((d) => !d.done) && month < MAX_MONTHS) {
    month++;
    for (const d of st) if (!d.done) { const i = d.bal * ((d.rate_pct ?? 0) / 1200); d.bal += i; interest += i; }
    let pool = rollover ? budget : st.filter((d) => !d.done).reduce((s, d) => s + d.min_q, 0);
    // əvvəlcə hər borcun minimumu
    for (const d of st) if (!d.done) { const pay = Math.min(d.min_q, d.bal, pool); d.bal -= pay; pool -= pay; }
    // artıq pul prioritet borca
    if (rollover) for (const d of priority()) { if (pool <= 0) break; const pay = Math.min(pool, d.bal); d.bal -= pay; pool -= pay; }
    for (const d of st) if (!d.done && d.bal < 1) { d.done = true; d.bal = 0; order.push({ id: d.id, person: d.person, month }); }
  }
  const finished = st.every((d) => d.done);
  return { months: finished ? month : null, interest: Math.round(interest), order };
}

export function planDebts(debts: PlanDebt[], extra_q: number, method: PlanMethod): PlanResult {
  const open = debts.filter((d) => d.remaining_q > 0);
  const budget = open.reduce((s, d) => s + d.min_q, 0) + Math.max(0, extra_q);
  const base = simulate(open, budget, method, false);
  const plan = simulate(open, budget, method, true);
  return {
    method, monthly_budget_q: budget,
    months: plan.months, total_interest_q: plan.interest,
    baseline_months: base.months, baseline_interest_q: base.interest,
    saved_interest_q: base.months === null ? 0 : Math.max(0, base.interest - plan.interest),
    order: plan.order,
  };
}
