/** Peşə rejimləri: hər rejim öz bölmələrini göstərir. Məlumatlar rejimdən asılı olmayaraq saxlanılır. */
export type ModeId = 'normal' | 'taxi' | 'accountant' | 'doctor' | 'barber' | 'smm' | 'photographer';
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
  {
    id: 'barber', title: 'Bərbər', who: 'Randevu ilə işləyən bərbər və gözəllik ustaları üçün', lead: 'Randevular, müştərilər və qiymət siyahısı.',
    tabs: [{ id: 'randevular', label: 'Randevular' }, { id: 'bmusteriler', label: 'Müştərilər' }, { id: 'xidmetler', label: 'Xidmətlər' }],
    quick: [
      { spec: 'randevular', label: 'Randevu', hint: 'Vaxt, müştəri, xidmət' },
      { spec: 'bmusteriler', label: 'Müştəri', hint: 'Yeni müştəri əlavə et' },
      { spec: 'xidmetler', label: 'Xidmət', hint: 'Qiymət siyahısına əlavə et' },
    ],
    tiles: { appts_today: 'Bu gün randevu', income_today: 'Bu gün qazanc', appts_tomorrow: 'Sabah randevu', income_month: 'Bu ay qazanc' },
    itemGo: { appointment: 'randevular' },
  },
  {
    id: 'smm', title: 'SMM', who: 'Bir neçə şirkətin sosial şəbəkəsini aparanlar üçün', lead: 'Hər şirkət üçün ayrıca kontent planı və işlər.',
    tabs: [{ id: 'sirketler', label: 'Şirkətlər' }, { id: 'kontent', label: 'Kontent planı' }, { id: 'smmisler', label: 'İşlər' }],
    quick: [
      { spec: 'kontent', label: 'Paylaşım', hint: 'Kontent planına əlavə et' },
      { spec: 'smmisler', label: 'İş', hint: 'Hesabat, reklam, müsabiqə' },
      { spec: 'sirketler', label: 'Şirkət', hint: 'Yeni müştəri şirkət' },
    ],
    tiles: { brands: 'Aktiv şirkət', posts_week: '7 gün ərzində paylaşım', overdue: 'Gecikmiş', ideas: 'İdeya' },
    itemGo: { post: 'kontent', task: 'smmisler' },
  },
  {
    id: 'photographer', title: 'Foto / video', who: 'Fotoqraf və videoqraflar üçün', lead: 'Çəkilişlər, montaj mərhələsi, təhvil və ödənişlər.',
    tabs: [{ id: 'cekilisler', label: 'Çəkilişlər' }, { id: 'fmusteriler', label: 'Müştərilər' }, { id: 'fgelir', label: 'Gəlir' }],
    quick: [
      { spec: 'cekilisler', label: 'Çəkiliş', hint: 'Yeni sifariş və vaxt' },
      { spec: 'fmusteriler', label: 'Müştəri', hint: 'Yeni müştəri əlavə et' },
    ],
    tiles: { shoots_week: '7 gün ərzində çəkiliş', editing: 'Montajda', owed: 'Qalan haqq', income_month: 'Bu ay gəlir' },
    itemGo: { shoot: 'cekilisler', deliver: 'cekilisler' },
  },
];
export const modeDef = (id: string): ModeDef => MODE_LIST.find((m) => m.id === id) ?? MODE_LIST[0];
export const modeOfSpec = (specId: string): ModeDef | undefined => MODE_LIST.find((m) => m.tabs.some((t) => t.id === specId));
