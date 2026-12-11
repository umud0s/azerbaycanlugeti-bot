import { api, errorText } from '../api.js';
import { esc, toast, ICON_ARROW, ICON_GEAR, ICON_LOGOUT, fmtQ, tabBar } from '../ui.js';
import { bakuToday, fmtDay } from '../time.js';

const DAYS = ['Bazar', 'Bazar ertəsi', 'Çərşənbə axşamı', 'Çərşənbə', 'Cümə axşamı', 'Cümə', 'Şənbə'];

type Item = { kind: 'task' | 'meeting' | 'med' | 'payment' | 'contact' | 'proposal' | 'trip'; id: number | null; time: string | null; title: string; sub: string; flag: 'late' | 'conflict' | 'due' | null; go: string };
type Ritual = { focus: string | null; focus_done: boolean; mood: 'good' | 'ok' | 'tired' | null };
type Today = {
  period: 'morning' | 'day' | 'evening';
  ritual: Ritual;
  plan: { daily_spend_q: number; budget: { name: string; pct: number; over: boolean } | null; meds_today: number; weight: number | null };
  tomorrow: { items: { time: string | null; title: string; kind: string }[]; total: number; carry: number };
  summary: { tasks_done: number; meetings_held: number; spent_q: number; spent_n: number }; note: { text: string; go: string }; items: Item[]; money: { balance_q: number; end_balance_q: number; first_negative: string | null } | null };

const PERIOD = { morning: 'Səhər', day: 'Gündüz', evening: 'Axşam' } as const;
const FLAG: Record<string, string> = { late: 'Gecikir', conflict: 'Üst-üstə', due: 'Yaxındır' };

function row(i: Item, big = false): string {
  const dot = i.kind === 'task'
    ? `<button class="dot done" data-done="${i.id}" aria-label="Tamamlandı: ${esc(i.title)}"></button>`
    : i.kind === 'med' && i.time
      ? `<button class="dot done" data-take="${i.id}:${esc(i.time)}" aria-label="Qəbul etdim: ${esc(i.title)}"></button>`
      : `<span class="dot k-${i.kind}" aria-hidden="true"></span>`;
  const pill = i.flag ? `<span class="pill ${i.flag}">${FLAG[i.flag]}</span>` : '';
  return `<div class="trow${big ? ' nextup' : ''}">${dot}<button class="tbody" data-go="${i.go}"><span class="tt">${i.time ? `<b class="num">${esc(i.time)}</b> ` : ''}${esc(i.title)}</span><span class="ts">${esc(i.sub)}</span></button>${pill}</div>`;
}

const MOODS: [Ritual['mood'], string][] = [['good', 'Yaxşı'], ['ok', 'Normal'], ['tired', 'Yorğun']];

/** Səhər planı: üç qısa sual. Cavablar gün üçün saxlanılır. */
function morningRitual(t: Today): string {
  const r = t.ritual;
  const focus = r.focus
    ? `<button class="rfocus${r.focus_done ? ' done' : ''}" data-rt="focus-toggle"><span class="box"></span><span>${esc(r.focus)}</span></button><button class="more" data-rt="focus-edit">Dəyiş</button>`
    : '<div class="rin"><input id="rt-focus" maxlength="200" autocomplete="off" placeholder="Məsələn: təklifi göndərmək"><button class="btn main small" data-rt="focus-save">Yaz</button></div>';
  const pl = t.plan;
  const money = [pl.daily_spend_q ? `Orta gündəlik xərc: ${fmtQ(pl.daily_spend_q)}.` : 'Bu gün üçün xərc həddi hələ bəlli deyil.', pl.budget ? `Ən dolu büdcə: ${pl.budget.name}, ${pl.budget.pct}%${pl.budget.over ? ' (aşılıb)' : ''}.` : ''].filter(Boolean).join(' ');
  const health = [pl.meds_today ? `Bu gün ${pl.meds_today} dərman vaxtı var.` : 'Bu gün dərman vaxtı yoxdur.', pl.weight ? `Son çəki: ${String(pl.weight).replace('.', ',')} kq.` : ''].filter(Boolean).join(' ');
  const mood = `<div class="moods">${MOODS.map(([k, l]) => `<button class="mood${r.mood === k ? ' on' : ''}" data-rt="mood:${k}" aria-pressed="${r.mood === k}">${l}</button>`).join('')}</div>`;
  return `<p class="lh">Səhər planı</p><div class="ritual">
    <div class="rq"><span class="rn">1</span><div><b>Bu gün ən vacib iş?</b>${focus}</div></div>
    <div class="rq"><span class="rn">2</span><div><b>Büdcə?</b><p>${esc(money)}</p></div></div>
    <div class="rq"><span class="rn">3</span><div><b>Sağlamlıq?</b><p>${esc(health)}</p>${mood}</div></div></div>`;
}

/** Axşam: nə alındı, sabaha nə qalır. */
function eveningRitual(t: Today, did: string[]): string {
  const r = t.ritual;
  const got = [...(r.focus ? [`${r.focus_done ? '✓' : '○'} Ən vacib iş: ${r.focus}`] : []), ...did];
  const tm = t.tomorrow;
  const next = [
    ...tm.items.map((i) => `${i.time ? `${i.time} · ` : ''}${i.title}`),
    ...(tm.total > tm.items.length ? [`və daha ${tm.total - tm.items.length}`] : []),
    ...(t.tomorrow.carry ? [`Bu gündən qalan açıq iş: ${t.tomorrow.carry}`] : []),
  ];
  return `<p class="lh">Nə alındı</p><div class="did">${got.length ? got.map((x) => `<p>${esc(x)}</p>`).join('') : '<p class="mute">Bu gün qeyd olunan iş və xərc yoxdur.</p>'}</div>
    <p class="lh">Sabaha nə qalır</p><div class="did">${next.length ? next.map((x) => `<p>${esc(x)}</p>`).join('') : '<p class="mute">Sabah üçün planlaşdırılmış iş yoxdur.</p>'}</div>`;
}

/** Plan düymələri. Tanınan düymə idisə true. */
export function handleHomeClick(el: HTMLElement, rerender: () => void): boolean {
  const b = el.closest<HTMLElement>('[data-rt]');
  if (!b) return false;
  const act = b.dataset.rt!;
  const put = async (body: Record<string, unknown>) => { try { await api('PUT', '/ritual', body); rerender(); } catch (e) { toast(errorText(e)); } };
  if (act === 'focus-save') { const v = (document.getElementById('rt-focus') as HTMLInputElement | null)?.value.trim(); if (v) void put({ focus: v }); }
  else if (act === 'focus-edit') void put({ focus: null });
  else if (act === 'focus-toggle') void put({ focus_done: !b.classList.contains('done') });
  else if (act.startsWith('mood:')) void put({ mood: act.slice(5) });
  return true;
}

/** Bakı vaxtı ilə indiki saat, «SS:DD». */
const nowHm = (): string => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Baku', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());

export async function homeView(): Promise<string> {
  const today = bakuToday();
  const dow = new Date(`${today}T12:00:00Z`).getUTCDay();
  const t = await api<Today>('GET', '/today');
  // Ən yaxın vaxtlı iş böyük göstərilir, qalanı «Sonra» siyahısındadır.
  const now = nowHm();
  const next = t.items.find((i) => i.time && i.time >= now && i.flag !== 'late') ?? null;
  const rest = next ? t.items.filter((i) => i !== next) : t.items;
  const nextHtml = next ? `<p class="lh first">Növbəti</p><div class="tlist">${row(next, true)}</div>` : '';
  const list = t.items.length
    ? (rest.map((i) => row(i)).join('') || '<p class="empty" style="margin:0;padding:8px 0">Başqa iş yoxdur.</p>')
    : '<div class="empty2"><img src="/icons/icon-192.png" width="64" height="64" alt="" decoding="async"><p>Bu gün üçün heç nə yoxdur. İstirahət edə bilərsiniz.</p></div>';
  const sm = t.summary;
  const did = [
    sm.tasks_done ? `${sm.tasks_done} tapşırıq tamamlandı` : '',
    sm.meetings_held ? `${sm.meetings_held} görüş keçirildi` : '',
    sm.spent_n ? `${fmtQ(sm.spent_q)} xərc (${sm.spent_n} əməliyyat)` : '',
  ].filter(Boolean);
  const evening = t.period === 'evening' ? eveningRitual(t, did) : '';
  const morning = t.period === 'morning' ? morningRitual(t) : '';
  // Gün ərzində (səhər və axşamdan başqa) seçilmiş ən vacib iş yadda qalsın.
  const focusStrip = t.period === 'day' && t.ritual.focus
    ? `<p class="lh">Ən vacib iş</p><div class="ritual"><div class="rq"><div><button class="rfocus${t.ritual.focus_done ? ' done' : ''}" data-rt="focus-toggle"><span class="box"></span><span>${esc(t.ritual.focus)}</span></button></div></div></div>`
    : '';
  const money = t.money
    ? `<button class="mstrip" data-go="maliyye"><span><span class="lab">Ümumi qalıq</span><b class="num">${esc(fmtQ(t.money.balance_q))}</b></span><span class="${t.money.first_negative ? 'bad' : ''}"><span class="lab">30 gündən sonra</span><b class="num">${esc(fmtQ(t.money.end_balance_q))}</b></span>${ICON_ARROW}</button>`
    : '';
  return `<div class="screen today"><div class="hello dp-${t.period}"><div class="topbar"><button class="iconbtn" data-go="ayarlar" aria-label="Ayarlar" title="Ayarlar">${ICON_GEAR}</button><button class="iconbtn" data-logout="1" aria-label="Çıxış" title="Çıxış">${ICON_LOGOUT}</button></div><p class="date2"><span class="per">${PERIOD[t.period]}</span><b>${esc(fmtDay(today))} ${today.slice(0, 4)}</b><span>${DAYS[dow]}</span></p></div>
    <button class="anote" data-go="${esc(t.note.go)}"><span class="lab">Bayquş deyir</span><span class="atext">${esc(t.note.text)}</span></button>
    ${morning}${focusStrip}${evening}${nextHtml}<p class="lh">${next ? 'Sonra' : 'Bu gün'}</p><div class="tlist">${list}</div>
    ${money}</div>${tabBar('')}`;
}
