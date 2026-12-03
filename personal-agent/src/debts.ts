/** Borc kateqoriyaları və ödəniş növləri: server, hesabat və tətbiq eyni siyahıdan istifadə edir. */
export const DEBT_CATEGORIES = ['bank', 'lombard', 'leasing', 'card', 'installment', 'friend', 'family', 'home', 'other'] as const;
export type DebtCategory = (typeof DEBT_CATEGORIES)[number];
export const DEBT_CATEGORY_LABELS: Record<DebtCategory, string> = {
  bank: 'Bank krediti',
  lombard: 'Lombard',
  leasing: 'Lizinq',
  card: 'Kredit kartı',
  installment: 'Taksit (mağaza)',
  friend: 'Dost',
  family: 'Ailə və qohum',
  home: 'Ev və ipoteka',
  other: 'Digər',
};

export const PAY_TYPES = ['monthly', 'yearly', 'once'] as const;
export type PayType = (typeof PAY_TYPES)[number];
export const PAY_TYPE_LABELS: Record<PayType, string> = { monthly: 'Aylıq', yearly: 'İllik', once: 'Birdəfəlik' };

export const categoryLabel = (c: unknown): string => DEBT_CATEGORY_LABELS[c as DebtCategory] ?? DEBT_CATEGORY_LABELS.other;
export const payTypeLabel = (p: unknown): string => PAY_TYPE_LABELS[p as PayType] ?? PAY_TYPE_LABELS.once;
