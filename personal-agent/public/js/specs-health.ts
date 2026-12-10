/* eslint-disable @typescript-eslint/no-explicit-any */
import { medsToday } from './screens/meds.js';
import { api } from './api.js';
import { fmtDateTime, bakuNowLocal, isoToBakuLocal } from './time.js';
import { bakuDay } from '../../src/money/dates.js';
import { crudForm, pillFor } from './specs-common.js';
import type { Spec } from './types.js';

const num = (v: number) => String(Math.round(v * 10) / 10).replace('.', ',');
const UNIT: Record<string, string> = { weight: 'kq', pulse: 'döy/dəq' };
const KIND_LABEL: Record<string, string> = { weight: 'Çəki', pulse: 'Nəbz' };

function chartSvg(points: { at: string; value: number }[]): string {
  if (points.length < 2) return '<p class="m" style="color:var(--mute);font-weight:600">Qrafik üçün ən azı iki ölçü lazımdır.</p>';
  const W = 340, H = 150, P = { l: 34, r: 10, t: 12, b: 22 };
  const ts = points.map((p) => Date.parse(p.at));
  const vs = points.map((p) => p.value);
  const t0 = Math.min(...ts), t1 = Math.max(...ts);
  let lo = Math.min(...vs), hi = Math.max(...vs);
  const pad = (hi - lo || 1) * 0.15; lo -= pad; hi += pad;
  // Hamısı eyni dəqiqədədirsə (t0 = t1), nöqtələr sıra ilə bərabər paylanır.
  const same = t1 === t0;
  const x = (t: number, i = 0) => P.l + (same ? i / (points.length - 1) : (t - t0) / (t1 - t0)) * (W - P.l - P.r);
  const y = (v: number) => P.t + (1 - (v - lo) / (hi - lo)) * (H - P.t - P.b);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(Date.parse(p.at), i).toFixed(1)} ${y(p.value).toFixed(1)}`).join(' ');
  const last = points[points.length - 1];
  const ticks = [hi - pad, (hi + lo) / 2, lo + pad];
  const d0 = bakuDay(new Date(t0).toISOString()).slice(5).replace('-', '.');
  const d1 = bakuDay(new Date(t1).toISOString()).slice(5).replace('-', '.');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Ölçülərin qrafiki">
    ${ticks.map((t) => `<line class="grid" x1="${P.l}" x2="${W - P.r}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}"/><text x="${P.l - 4}" y="${(y(t) + 4).toFixed(1)}" text-anchor="end">${Math.round(t)}</text>`).join('')}
    <path class="ln" d="${path}"/>
    ${points.map((p, i) => `<circle class="dot" cx="${x(Date.parse(p.at), i).toFixed(1)}" cy="${y(p.value).toFixed(1)}" r="3"/>`).join('')}
    <circle class="dot" cx="${x(Date.parse(last.at), points.length - 1).toFixed(1)}" cy="${y(last.value).toFixed(1)}" r="5"/>
    <text x="${P.l}" y="${H - 5}">${d0}</text><text x="${W - P.r}" y="${H - 5}" text-anchor="end">${d1}</text></svg>`;
}

export const healthSpecs: Spec[] = [
  {
    id: 'dermanlar', parent: 'sexsi', title: 'Dərman cədvəli', addLabel: 'Yeni dərman',
    load: async () => { const [list, today] = await Promise.all([api<any[]>('GET', '/medications'), api<any>('GET', '/medications/today')]); return { list, today }; },
    homeText: (d: any) => `${d.list.filter((m: any) => m.active).length} aktiv dərman`,
    tiles: (d: any) => [
      { k: 'Bu gün qəbul', v: d.today.total_n ? `${d.today.taken_n}/${d.today.total_n}` : '—' },
      { k: 'Son 7 gün', v: d.today.week_pct === null ? '—' : `${d.today.week_pct}%` },
      { k: 'Aktiv', v: String(d.list.filter((m: any) => m.active).length) },
    ],
    extra: (d: any) => medsToday(d.today),
    rows: (d: any) => d.list.map((m: any) => ({
      item: m, title: m.name,
      meta: [m.times, m.dose, m.end_date && `${m.end_date} tarixinədək`, !m.remind ? 'Xatırlatma söndürülüb' : m.remind_before_min ? `${m.remind_before_min} dəq əvvəl xatırladılır` : 'Vaxtında xatırladılır'].filter(Boolean).join(' · '),
      pill: pillFor({ on: ['Aktiv', 'done'], off: ['Dayandırılıb', ''] }, m.active ? 'on' : 'off'),
    })),
    form: crudForm('/medications', [
      { key: 'name', label: 'Dərman', kind: 'text', required: true },
      { key: 'dose', label: 'Doza', kind: 'text', placeholder: '1 həb, 5 ml' },
      { key: 'times', label: 'Qəbul saatları', kind: 'text', required: true, placeholder: '08:00, 20:00' },
      { key: 'start_date', label: 'Başlanğıc tarixi', kind: 'date' },
      { key: 'end_date', label: 'Son tarix', kind: 'date' },
      { key: 'remind', label: 'Xatırlatma bildirişi', kind: 'ref', options: [['1', 'Açıqdır'], ['0', 'Söndürülüb']] },
      { key: 'remind_before_min', label: 'Əvvəlcədən xəbərdarlıq', kind: 'ref', options: [['0', 'Yalnız vaxtında'], ['5', '5 dəqiqə əvvəl'], ['10', '10 dəqiqə əvvəl'], ['15', '15 dəqiqə əvvəl'], ['30', '30 dəqiqə əvvəl']] },
      { key: 'active', label: 'Vəziyyət', kind: 'ref', options: [['1', 'Aktiv'], ['0', 'Dayandırılıb']] },
    ], 'Yeni dərman', 'Dərmanı düzəlt'),
  },
  {
    id: 'olcmeler', parent: 'sexsi', title: 'Çəki və nəbz', addLabel: 'Yeni ölçü',
    chips: [{ id: 'weight', label: 'Çəki' }, { id: 'pulse', label: 'Nəbz' }],
    defaultChip: 'weight',
    load: () => api<any[]>('GET', '/health-metrics'),
    homeText: (d: any[]) => { const w = d.find((m) => m.kind === 'weight'); return w ? `Çəki ${num(w.value)} kq` : 'Ölçü yoxdur'; },
    tiles: (d: any[]) => {
      const out: { k: string; v: string }[] = [];
      for (const kind of ['weight', 'pulse']) {
        const list = d.filter((m) => m.kind === kind);
        out.push({ k: `Son ${KIND_LABEL[kind].toLowerCase()}`, v: list.length ? `${num(list[0].value)} ${UNIT[kind]}` : '—' });
      }
      const w = d.filter((m) => m.kind === 'weight');
      if (w.length > 1) { const diff = w[0].value - w[w.length - 1].value; out.push({ k: 'Çəki fərqi', v: `${diff > 0 ? '+' : ''}${num(diff)} kq` }); }
      return out;
    },
    extra: (d: any[], chip) => chartSvg(d.filter((m) => m.kind === chip).map((m) => ({ at: m.at, value: m.value })).reverse()),
    rows: (d: any[], chip) => d.filter((m) => m.kind === chip).map((m) => ({
      item: m, title: `${num(m.value)} ${UNIT[m.kind]}`, meta: fmtDateTime(m.at),
    })),
    form: {
      title: (item) => (item ? 'Ölçünü düzəlt' : 'Yeni ölçü'),
      fields: [
        { key: 'kind', label: 'Növ', kind: 'select', required: true, options: [['weight', 'Çəki, kq'], ['pulse', 'Ürək döyüntüsü, döy/dəq']] },
        { key: 'value', label: 'Dəyər', kind: 'decimal', required: true },
        { key: 'at', label: 'Tarix və saat', kind: 'datetime', required: true },
      ],
      initial: (item): Record<string, string> => item
        ? { kind: item.kind, value: String(item.value).replace('.', ','), at: isoToBakuLocal(item.at) }
        : { kind: 'weight', at: bakuNowLocal() },
      submit: async (values, item) => {
        if (item) await api('PATCH', `/health-metrics/${item.id}`, values);
        else await api('POST', '/health-metrics', values);
      },
      remove: async (item) => { await api('DELETE', `/health-metrics/${item.id}`); },
    },
  },
];
