import { api } from '../api.js';
import { esc, ICON_ARROW, fmtQ, tabBar } from '../ui.js';
import { bakuToday, fmtDay } from '../time.js';

const DAYS = ['Bazar', 'Bazar ertəsi', 'Çərşənbə axşamı', 'Çərşənbə', 'Cümə axşamı', 'Cümə', 'Şənbə'];

type Item = { kind: 'task' | 'meeting' | 'med' | 'payment'; id: number | null; time: string | null; title: string; sub: string; flag: 'late' | 'conflict' | 'due' | null; go: string };
type Me = { name: string; owner: boolean };
type Today = { note: { text: string; go: string }; items: Item[]; money: { balance_q: number; end_balance_q: number; first_negative: string | null } | null };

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
  const [t, me] = await Promise.all([api<Today>('GET', '/today'), api<Me>('GET', '/me')]);
  const list = t.items.length
    ? t.items.map(row).join('')
    : '<p class="empty">Bu gün üçün heç nə yoxdur. İstirahət edə bilərsiniz.</p>';
  const money = t.money
    ? `<button class="mstrip" data-go="maliyye"><span><span class="lab">Ümumi qalıq</span><b class="num">${esc(fmtQ(t.money.balance_q))}</b></span><span class="${t.money.first_negative ? 'bad' : ''}"><span class="lab">30 gündən sonra</span><b class="num">${esc(fmtQ(t.money.end_balance_q))}</b></span>${ICON_ARROW}</button>`
    : '';
  return `<div class="screen today"><div class="hello"><img class="owl-sm" data-owl="1" src="/icons/icon-192.png" width="84" height="84" alt="Bayquş" decoding="async"><div class="hello-row"><p class="date">${esc(fmtDay(today))} · ${DAYS[dow]}</p></div><h1>Salam${me.owner ? '' : `, ${esc(me.name)}`}.</h1></div>
    <button class="anote" data-go="${esc(t.note.go)}"><span class="lab">Bayquş deyir</span><span class="atext">${esc(t.note.text)}</span></button>
    <p class="lh">Bu gün</p><div class="tlist">${list}</div>
    ${money}
    <p class="note"><button class="more" data-go="ayarlar">Ayarlar</button> &nbsp; <button class="more" data-logout="1">Çıxış</button></p></div>${tabBar('')}`;
}
