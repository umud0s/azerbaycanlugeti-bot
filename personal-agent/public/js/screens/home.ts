import { api } from '../api.js';
import { esc, ICON_ARROW, ICON_GEAR, ICON_LOGOUT, fmtQ, tabBar } from '../ui.js';
import { bakuToday, fmtDay } from '../time.js';

const DAYS = ['Bazar', 'Bazar ertəsi', 'Çərşənbə axşamı', 'Çərşənbə', 'Cümə axşamı', 'Cümə', 'Şənbə'];

type Item = { kind: 'task' | 'meeting' | 'med' | 'payment'; id: number | null; time: string | null; title: string; sub: string; flag: 'late' | 'conflict' | 'due' | null; go: string };
type Today = {
  period: 'morning' | 'day' | 'evening';
  summary: { tasks_done: number; meetings_held: number; spent_q: number; spent_n: number }; note: { text: string; go: string }; items: Item[]; money: { balance_q: number; end_balance_q: number; first_negative: string | null } | null };

const PERIOD = { morning: 'Səhər', day: 'Gündüz', evening: 'Axşam' } as const;
const FLAG: Record<string, string> = { late: 'Gecikir', conflict: 'Üst-üstə', due: 'Yaxındır' };

function row(i: Item): string {
  const dot = i.kind === 'task'
    ? `<button class="dot done" data-done="${i.id}" aria-label="Tamamlandı: ${esc(i.title)}"></button>`
    : `<span class="dot k-${i.kind}" aria-hidden="true"></span>`;
  const pill = i.flag ? `<span class="pill ${i.flag}">${FLAG[i.flag]}</span>` : '';
  return `<div class="trow">${dot}<button class="tbody" data-go="${i.go}"><span class="tt">${i.time ? `<b class="num">${esc(i.time)}</b> ` : ''}${esc(i.title)}</span><span class="ts">${esc(i.sub)}</span></button>${pill}</div>`;
}

export async function homeView(): Promise<string> {
  const today = bakuToday();
  const dow = new Date(`${today}T12:00:00Z`).getUTCDay();
  const t = await api<Today>('GET', '/today');
  const list = t.items.length
    ? t.items.map(row).join('')
    : '<div class="empty2"><img src="/icons/icon-192.png" width="64" height="64" alt="" decoding="async"><p>Bu gün üçün heç nə yoxdur. İstirahət edə bilərsiniz.</p></div>';
  const sm = t.summary;
  const did = [
    sm.tasks_done ? `${sm.tasks_done} tapşırıq tamamlandı` : '',
    sm.meetings_held ? `${sm.meetings_held} görüş keçirildi` : '',
    sm.spent_n ? `${fmtQ(sm.spent_q)} xərc (${sm.spent_n} əməliyyat)` : '',
  ].filter(Boolean);
  const evening = t.period === 'evening'
    ? `<p class="lh">Bu gün nə etdim</p><div class="did">${did.length ? did.map((x) => `<p>${esc(x)}</p>`).join('') : '<p class="mute">Bu gün qeyd olunan iş və xərc yoxdur.</p>'}</div>`
    : '';
  const money = t.money
    ? `<button class="mstrip" data-go="maliyye"><span><span class="lab">Ümumi qalıq</span><b class="num">${esc(fmtQ(t.money.balance_q))}</b></span><span class="${t.money.first_negative ? 'bad' : ''}"><span class="lab">30 gündən sonra</span><b class="num">${esc(fmtQ(t.money.end_balance_q))}</b></span>${ICON_ARROW}</button>`
    : '';
  return `<div class="screen today"><div class="hello dp-${t.period}"><div class="topbar"><button class="iconbtn" data-go="ayarlar" aria-label="Ayarlar" title="Ayarlar">${ICON_GEAR}</button><button class="iconbtn" data-logout="1" aria-label="Çıxış" title="Çıxış">${ICON_LOGOUT}</button></div><img class="owl-sm" data-owl="1" src="/owl.svg" width="84" height="84" alt="Bayquş" decoding="async"><p class="date2"><span class="per">${PERIOD[t.period]}</span><b>${esc(fmtDay(today))} ${today.slice(0, 4)}</b><span>${DAYS[dow]}</span></p></div>
    <button class="anote" data-go="${esc(t.note.go)}"><span class="lab">Bayquş deyir</span><span class="atext">${esc(t.note.text)}</span></button>
    ${evening}<p class="lh">Bu gün</p><div class="tlist">${list}</div>
    ${money}</div>${tabBar('')}`;
}
