/** Satış boru kəməri: açıq təkliflərin ehtimalla çəkilmiş dəyəri. Bu proqnozdur, gəlir deyil. */
export const STAGE_PROBABILITY: Record<string, number> = { sent: 0.5, talk: 0.75 };

export const isOpen = (status: string): boolean => status === 'sent' || status === 'talk';

/** Açıq təklifin ehtimalla çəkilmiş məbləği (qəpik), tam ədədə yuvarlanır. */
export function weighted(status: string, amount_q: number): number {
  return Math.round(amount_q * (STAGE_PROBABILITY[status] ?? 0));
}

/** Qazanma faizi: bağlanmış təkliflərdən neçəsi qazanılıb. Bağlanmış yoxdursa null. */
export function winRate(won: number, lost: number): number | null {
  return won + lost === 0 ? null : Math.round((won / (won + lost)) * 100);
}
