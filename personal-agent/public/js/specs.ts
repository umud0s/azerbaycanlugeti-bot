import { workSpecs } from './specs-work.js';
import { financeSpecs } from './specs-finance.js';
import { smartSpecs } from './specs-smart.js';
import { calendarSpec } from './specs-calendar.js';
import { healthSpecs } from './specs-health.js';
import { lifeSpecs } from './specs-life.js';
import { modeSpecs } from './specs-modes.js';
import { moreModeSpecs } from './specs-more.js';
import type { Spec } from './types.js';

export const SPECS: Spec[] = [...workSpecs, ...financeSpecs, ...smartSpecs, calendarSpec, ...healthSpecs, ...lifeSpecs, ...modeSpecs, ...moreModeSpecs];
export const specById = (id: string): Spec | undefined => SPECS.find((s) => s.id === id);

export type Section = { id: string; title: string; cls: string; lead: string; kids: string[] };
export const SECTIONS: Section[] = [
  { id: 'is', title: 'İş', cls: 'c-dark', lead: 'Tapşırıqlar, görüşlər, əlaqələr və layihələr bir yerdə.', kids: ['tapshiriqlar', 'gorushler', 'elaqeler', 'teklifler', 'musteriqazanc', 'teqvim', 'layiheler'] },
  {
    id: 'maliyye', title: 'Maliyyə', cls: 'c-accent', lead: 'Gəlir, xərc, borc, hesab və öhdəliklərin tam uçotu.',
    kids: ['hesablar', 'gelirler', 'xercler', 'borclar', 'kommunal', 'daimi', 'budce', 'yigim', 'hesabatlar', 'proqnoz', 'borcplani', 'analiz'],
  },
  { id: 'sexsi', title: 'Şəxsi', cls: 'c-soft', lead: 'Sağlamlıq, vərdişlər, əhəmiyyətli günlər, sənədlər, ev və səyahət.', kids: ['saglamliq', 'filmler', 'dermanlar', 'olcmeler', 'verdisler', 'alis', 'gunler', 'senedler', 'ev', 'seyahet'] },
];
export const sectionById = (id: string): Section | undefined => SECTIONS.find((s) => s.id === id);
