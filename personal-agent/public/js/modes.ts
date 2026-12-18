/** Peşə rejimləri: hər rejim öz bölmələrini göstərir. Məlumatlar rejimdən asılı olmayaraq saxlanılır. */
export type ModeId = 'normal' | 'taxi' | 'accountant' | 'doctor';
export type ModeDef = {
  id: ModeId; title: string; who: string; lead: string;
  /** Alt naviqasiyada «Bu gün»dən sonra gələn üç bölmə (spec id). */
  tabs: { id: string; label: string }[];
  quick: { spec: string; label: string; hint: string }[];
  tiles: Record<string, string>;
  itemGo: Record<string, string>;
};

export const MODE_LIST: ModeDef[] = [
  {
    id: 'normal', title: 'Adi rejim', who: 'Şəxsi və iş həyatı bir yerdə', lead: 'Tapşırıqlar, maliyyə və şəxsi bölmələr.',
    tabs: [], quick: [], tiles: {}, itemGo: {},
  },
  {
    id: 'taxi', title: 'Taksi', who: 'Sürücülər üçün', lead: 'Gündəlik qazanc, xərc və maşının növbəti xidməti.',
    tabs: [{ id: 'qazanc', label: 'Qazanc' }, { id: 'taxixerc', label: 'Xərclər' }, { id: 'mashin', label: 'Maşın' }],
    quick: [
      { spec: 'qazanc', label: 'Qazanc', hint: 'Bu gün nə qədər qazandınız' },
      { spec: 'taxixerc', label: 'Xərc', hint: 'Yanacaq, yuma, təmir' },
      { spec: 'mashin', label: 'Maşın xidməti', hint: 'Texniki baxış, yağ, sığorta' },
    ],
    tiles: { income_today: 'Bu gün gəlir', costs_today: 'Bu gün xərc', net_today: 'Bu gün xalis', trips_today: 'Gəzinti', net_month: 'Ayın xalisi' },
    itemGo: { service: 'mashin' },
  },
  {
    id: 'accountant', title: 'Mühasib', who: 'Müştəriləri olan mühasiblər üçün', lead: 'Müştərilər, bəyannamə müddətləri və xidmət haqları.',
    tabs: [{ id: 'musteriler', label: 'Müştərilər' }, { id: 'muddetler', label: 'Müddətlər' }, { id: 'haqlar', label: 'Haqlar' }],
    quick: [
      { spec: 'muddetler', label: 'Müddət', hint: 'Bəyannamə və hesabatın son günü' },
      { spec: 'haqlar', label: 'Haqq', hint: 'Müştərinin xidmət haqqı' },
      { spec: 'musteriler', label: 'Müştəri', hint: 'Yeni müştəri əlavə et' },
    ],
    tiles: { overdue: 'Gecikmiş', this_week: '7 gün ərzində', unpaid_fees: 'Ödənilməyib', clients: 'Aktiv müştəri' },
    itemGo: { deadline: 'muddetler' },
  },
  {
    id: 'doctor', title: 'Həkim', who: 'Pasiyent qəbul edənlər üçün', lead: 'Qəbullar, pasiyentlər və gəlir.',
    tabs: [{ id: 'qebullar', label: 'Qəbullar' }, { id: 'pasiyentler', label: 'Pasiyentlər' }, { id: 'qebulgelir', label: 'Gəlir' }],
    quick: [
      { spec: 'qebullar', label: 'Qəbul', hint: 'Yeni görüş yaz' },
      { spec: 'pasiyentler', label: 'Pasiyent', hint: 'Yeni pasiyent əlavə et' },
    ],
    tiles: { visits_today: 'Bu gün qəbul', income_month: 'Bu ay gəlir', unpaid: 'Ödənilməyib', follow_ups: 'Təkrar baxış' },
    itemGo: { visit: 'qebullar' },
  },
];
export const modeDef = (id: string): ModeDef => MODE_LIST.find((m) => m.id === id) ?? MODE_LIST[0];
export const modeOfSpec = (specId: string): ModeDef | undefined => MODE_LIST.find((m) => m.tabs.some((t) => t.id === specId));
