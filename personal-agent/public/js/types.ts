/* eslint-disable @typescript-eslint/no-explicit-any */
export type Opt = [string, string];
export type Field = {
  key: string;
  label: string;
  kind: 'text' | 'select' | 'money' | 'int' | 'decimal' | 'datetime' | 'date' | 'ref';
  required?: boolean;
  /** Məbləğ sahəsində 0 yazmağa icazə (başlanğıc qalıq, yığılıb). */
  allowZero?: boolean;
  options?: Opt[] | ((d: any) => Opt[]);
  placeholder?: string;
};
export type Tile = { k: string; v: string; alert?: boolean };
export type Pill = [string, '' | 'done' | 'wait' | 'late'];
export type RowView = {
  item: any; title: string; meta: string; amount?: string; late?: boolean; pill?: Pill; bar?: { pct: number; over?: boolean };
  /** Soldakı kiçik şəkil (film afişası). */
  thumb?: string;
  /** Başlıq sətri: tarix qrupunun başlığı kimi göstərilir. */
  head?: boolean;
};
export type Chip = { id: string; label: string };
export type Values = Record<string, unknown>;
export type FormDef = {
  title: (item?: any) => string;
  fields: Field[];
  initial?: (item: any | undefined, d: any) => Record<string, string>;
  submit: (values: Values, item: any | undefined, d: any) => Promise<void>;
  remove?: (item: any) => Promise<void>;
};
export type ActionDef = {
  label: string;
  fields: Field[];
  initial?: (item: any | undefined, d: any) => Record<string, string>;
  run: (values: Values, item: any | undefined, d: any) => Promise<void>;
  /** Verilsə, düymə forma açmır: bu funksiya dəyərləri hazırlayır və Yeni qeyd forması onlarla açılır (qəbz oxuma). Null: ləğv. */
  prefill?: (d: any) => Promise<Record<string, string> | null>;
};
export type Spec = {
  id: string;
  parent: string;
  title: string;
  addLabel?: string;
  load: (chip: string) => Promise<any>;
  homeText: (d: any) => string;
  tiles: (d: any) => Tile[];
  chips?: Chip[];
  reloadOnChip?: boolean;
  defaultChip?: string;
  rows: (d: any, chip: string) => RowView[];
  form?: FormDef;
  actions?: (item: any, d: any) => ActionDef[];
  /** «Tarixçə» düyməsi: bağlı qeydlərin oxunaqlı siyahısı (müştərinin görüşləri, layihənin tapşırıqları). */
  history?: (item: any, d: any) => Promise<{ sections: { h: string; lines: string[] }[] }>;
  topActions?: ActionDef[];
  /** Verilsə, sətrə toxunanda forma yox, bu ünvanlı ekran açılır (məs. səyahətin detal səhifəsi). */
  rowGo?: (item: any) => string;
  /** Sətri sağa/sola sürüşdürmək: ad (üzdə görünür), göstərilmə şərti və əməliyyat. */
  swipe?: { right?: SwipeDef; left?: SwipeDef };
  /** Siyahının yanında «Fayl yüklə» keçidi; cari süzgəcə uyğun ünvan və fayl adı. */
  download?: (chip: string) => { href: string; label: string };
  /** Çiplərdən sonra, siyahıdan əvvəl göstərilən hazır HTML (təqvim şəbəkəsi, qrafik). Mətn escape olunmuş olmalıdır. */
  extra?: (d: any, chip: string) => string;
};

export type SwipeDef = { label: string; hint?: string; show?: (item: any) => boolean; run: (item: any, d: any) => Promise<void> };
