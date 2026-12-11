import { sectionById, specById } from '../specs.js';
import { api } from '../api.js';
import { esc, ICON_ARROW, ICON_BACK, fmtQ, sparkline, tabBar } from '../ui.js';

type Panel = {
  balance_q: number;
  forecast: { points: number[]; end_balance_q: number; first_negative: string | null };
  month: { expense_q: number; prev_expense_q: number; change_pct: number | null };
  budget: { name: string; pct: number; over: boolean } | null;
  debt: { total_q: number; months: number | null } | null;
  next: { date: string; label: string; amount_q: number } | null;
  project: { name: string; profit_q: number } | null;
};

async function bento(): Promise<string> {
  let p: Panel;
  try { p = await api<Panel>('GET', '/finance/panel'); } catch { return ''; }
  const dm = (d: string) => `${d.slice(8)}.${d.slice(5, 7)}`;
  const empty = p.balance_q === 0 && p.month.expense_q === 0 && !p.budget && !p.debt && !p.next && !p.project;
  if (empty) return '<div class="startnote"><b>Buradan başlayın</b><p>Əvvəlcə bir hesab əlavə edin. Qalıq, proqnoz və xərc xülasəsi ondan sonra burada görünəcək.</p><button class="btn alt small" data-go="hesablar">Hesab əlavə et</button></div>';
  const tiles: string[] = [];
  tiles.push(`<button class="tile wide inv" data-go="hesablar"><span class="lab">Ümumi qalıq</span><b class="big num ${p.balance_q < 0 ? 'bad' : ''}">${esc(fmtQ(p.balance_q))}</b></button>`);
  tiles.push(`<button class="tile wide" data-go="proqnoz"><span class="lab">30 günlük proqnoz</span><span class="trend"><b class="num ${p.forecast.first_negative ? 'bad' : ''}">${esc(fmtQ(p.forecast.end_balance_q))}</b>${sparkline(p.forecast.points)}</span>${p.forecast.first_negative ? `<span class="ts bad">${dm(p.forecast.first_negative)} tarixində çatmaya bilər</span>` : ''}</button>`);
  const ch = p.month.change_pct;
  tiles.push(`<button class="tile" data-go="xercler"><span class="lab">Bu ay xərc</span><b class="num">${esc(fmtQ(p.month.expense_q))}</b>${ch === null ? '' : `<span class="ts ${ch > 0 ? 'bad' : ''}">${ch > 0 ? '▲' : ch < 0 ? '▼' : ''} ${Math.abs(ch)}% keçən aya görə</span>`}</button>`);
  if (p.budget) tiles.push(`<button class="tile" data-go="budce"><span class="lab">Büdcə</span><b class="num ${p.budget.over ? 'bad' : ''}">${p.budget.pct}%</b><span class="ts">${esc(p.budget.name)}</span></button>`);
  if (p.debt) tiles.push(`<button class="tile" data-go="borcplani"><span class="lab">Borc planı</span><b class="num">${esc(fmtQ(p.debt.total_q))}</b><span class="ts">${p.debt.months ? `${p.debt.months} aya bağlanır` : 'plan qurun'}</span></button>`);
  if (p.next) tiles.push(`<button class="tile" data-go="proqnoz"><span class="lab">Növbəti ödəniş</span><b class="num">${esc(fmtQ(p.next.amount_q))}</b><span class="ts">${esc(p.next.label)} · ${dm(p.next.date)}</span></button>`);
  if (p.project) tiles.push(`<button class="tile" data-go="layiheler"><span class="lab">Layihə mənfəəti</span><b class="num">${esc(fmtQ(p.project.profit_q))}</b><span class="ts">${esc(p.project.name)}</span></button>`);
  return `<div class="bento">${tiles.join('')}</div>`;
}

export async function sectionView(id: string): Promise<string> {
  const s = sectionById(id)!;
  const cards = await Promise.all(s.kids.map(async (k) => {
    const spec = specById(k)!;
    let sub = '';
    try { sub = spec.homeText(await spec.load(spec.defaultChip ?? '')); } catch { sub = ''; }
    return `<button class="card2" data-go="${spec.id}"><h3>${esc(spec.title)}</h3><div class="foot"><div class="sub num">${esc(sub)}</div>${ICON_ARROW}</div></button>`;
  }));
  const panel = id === 'maliyye' ? await bento() : '';
  return `<div class="screen"><div class="top"><button class="back" data-go="">${ICON_BACK}Ana səhifə</button></div>
    <div class="head2"><h1>${esc(s.title)}</h1><p>${esc(s.lead)}</p></div>
    ${panel}<div class="list2" style="margin-top:14px">${cards.join('')}</div></div>${tabBar(id)}`;
}
