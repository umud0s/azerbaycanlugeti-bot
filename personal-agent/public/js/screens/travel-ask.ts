/* eslint-disable @typescript-eslint/no-explicit-any */
import { api, errorText } from '../api.js';
import { esc, ICON_BACK, tabBar, toast } from '../ui.js';
import { fmtDay } from '../time.js';
import { formatAmount } from '../../../src/money/amount.js';

const azn = (n: number | null | undefined): string => (n ? formatAmount(Math.round(n * 100)) : 'qiymət tapılmadı');
const link = (u?: string | null, text = 'Bax'): string => (u && /^https?:\/\//.test(u) ? `<a class="ext" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(text)}</a>` : '');
const EXAMPLES = [
  'İstanbula 5 dekabr – 5 fevral arası ən ucuz səyahət planı hazırla. Bakıdan aktarmasız uçuş olsun, yaşayışı da tap.',
  'Mart ayında Tbilisiyə 4 günlük səyahət: ucuz otel, gəzməli yerlər, ümumi büdcə 600 ₼-dən çox olmasın.',
  'Dubaya 10 gün, ən ucuz aktarmalı və aktarmasız reysləri müqayisə et.',
];

export async function askView(): Promise<string> {
  const [list, gm, an] = await Promise.all([api<any[]>('GET', '/trip-requests'), api<{ connected: boolean }>('GET', '/settings/gemini'), api<{ connected: boolean }>('GET', '/settings/ai')]);
  const pill = (r: any) => r.status === 'pending' ? ['Araşdırılır', 'wait'] : r.status === 'failed' ? ['Alınmadı', 'late'] : r.trip_id ? ['Plan var', 'done'] : ['Hazırdır', 'done'];
  let h = `<div class="screen"><div class="top"><button class="back" data-go="seyahet">${ICON_BACK}Səyahətlər</button></div>`;
  h += '<div class="head3"><h1>Səyahət köməkçisi</h1><p class="note" style="margin:6px 0 0">Nə istədiyinizi sadə cümlə ilə yazın: tarix, büdcə, aktarma, şərtlər. Bayquş qiymətləri axtarıb təklif hazırlayacaq. Sifariş və ödəniş həmişə sizdə qalır.</p></div>';
  if (!gm.connected && !an.connected) h += '<div class="opt"><b>Əvvəlcə pulsuz açarı qoşun</b><p class="note" style="margin:6px 0 0">Köməkçinin internetdə axtarması üçün Google-un pulsuz açarı lazımdır. Kart və ödəniş tələb olunmur, bir dəqiqə çəkir.</p><div class="top-actions"><button class="btn alt small" data-go="ayarlar">Ayarlara keç</button></div></div>';
  h += `<label class="lh" for="ask_prompt">Tapşırıq</label><textarea id="ask_prompt" class="askbox" rows="5" maxlength="2000" placeholder="Məs. 5 dekabr – 5 fevral arası mənə ən ucuz səyahət planı hazırla. Biletləri aktarmasız seç."></textarea>`;
  h += `<div class="top-actions"><button class="btn" data-ask="send">Araşdır</button></div>`;
  h += `<p class="lh">Nümunələr</p><div class="exlist">${EXAMPLES.map((e, i) => `<button class="ex" data-ask="ex:${i}">${esc(e)}</button>`).join('')}</div>`;
  if (list.length) {
    h += '<p class="lh">Son tapşırıqlar</p><div class="tlist">';
    for (const r of list) {
      const [p, k] = pill(r);
      h += `<button class="trow reqrow" data-go="seyahet/ask/${r.id}"><span class="tbody"><span class="tt">${esc(r.title ?? r.prompt)}</span><span class="ts">${esc(r.title ? r.prompt : fmtDay(r.created_at.slice(0, 10)))}</span></span><span class="pill ${k}">${p}</span></button>`;
    }
    h += '</div>';
  }
  return h + `<div class="spacer"></div></div>${tabBar('sexsi')}`;
}

let pollFor = '';

export async function askResultView(id: number, rerender: () => void): Promise<string> {
  const r = await api<any>('GET', `/trip-requests/${id}`);
  const hash = `seyahet/ask/${id}`;
  let h = `<div class="screen"><div class="top"><button class="back" data-go="seyahet/ask">${ICON_BACK}Köməkçi</button></div>`;
  h += `<p class="note askq">${esc(r.prompt)}</p>`;
  if (r.status === 'pending') {
    pollFor = hash;
    setTimeout(() => { if (pollFor === hash && location.hash.replace('#', '') === hash) rerender(); }, 4000);
    h += '<div class="opt working"><div class="spin" aria-hidden="true"></div><div><b>Araşdırıram</b><p class="note" style="margin:4px 0 0">Uçuşlara, yaşayışa və gəzməli yerlərə baxıram. Bu bir-iki dəqiqə çəkə bilər. Ekranı bağlaya bilərsiniz: nəticə «Son tapşırıqlar»da gözləyəcək.</p></div></div>';
  } else if (r.status === 'failed') {
    h += `<div class="opt"><b>Alınmadı</b><p class="note" style="margin:6px 0 0">${esc(r.error ?? 'Naməlum xəta.')}</p><div class="top-actions"><button class="btn alt small" data-ask="again:${id}">Tapşırığı düzəldib yenidən göndər</button></div></div>`;
  } else {
    pollFor = '';
    const p = r.proposal;
    h += `<div class="head3"><h1>${esc(p.title)}</h1><p class="note" style="margin:6px 0 0">${esc(p.summary)}</p></div>`;
    if (p.start_date) h += `<p class="note">${esc(fmtDay(p.start_date))}${p.end_date ? ` – ${esc(fmtDay(p.end_date))}` : ''}</p>`;
    if (p.assumptions.length) h += `<p class="lh">Nəyi fərz etdim</p><ul class="bul">${p.assumptions.map((a: string) => `<li>${esc(a)}</li>`).join('')}</ul>`;
    p.options.forEach((o: any, i: number) => {
      h += `<div class="opt${i === p.recommended ? ' best' : ''}"><div class="orow"><b>${esc(o.label)}</b>${i === p.recommended ? '<span class="pill done">Tövsiyə</span>' : ''}</div>`;
      h += `<div class="otot num">${esc(azn(o.total_azn))}</div><p class="note" style="margin:0 0 8px">${esc(o.summary)}</p>`;
      for (const f of o.flights) h += `<div class="orow2"><span>${esc(f.leg)}${f.date ? ` · ${esc(fmtDay(f.date))}` : ''}<small>${esc([f.airline, f.stops === 0 ? 'aktarmasız' : f.stops ? `${f.stops} aktarma` : '', f.duration].filter(Boolean).join(' · '))}</small></span><span class="num">${esc(azn(f.price_azn))} ${link(f.link)}</span></div>`;
      if (o.stay) h += `<div class="orow2"><span>${esc(o.stay.name)}${o.stay.nights ? `<small>${o.stay.nights} gecə</small>` : ''}</span><span class="num">${esc(azn(o.stay.price_azn))} ${link(o.stay.link)}</span></div>`;
      if (o.pros.length) h += `<ul class="bul good">${o.pros.map((x: string) => `<li>${esc(x)}</li>`).join('')}</ul>`;
      if (o.cons.length) h += `<ul class="bul bad">${o.cons.map((x: string) => `<li>${esc(x)}</li>`).join('')}</ul>`;
      if (o.sources.length) h += `<p class="src">Mənbələr: ${o.sources.map((s: any) => link(s.url, s.title)).join(' · ')}</p>`;
      h += r.trip_id ? '' : `<div class="top-actions"><button class="btn small" data-ask="accept:${id}:${i}">Bu variantla plan yarat</button></div>`;
      h += '</div>';
    });
    if (r.trip_id) h += `<div class="top-actions"><button class="btn" data-go="seyahet/${r.trip_id}">Yaradılan planı aç</button></div>`;
    const q = encodeURIComponent;
    const dates = p.start_date ? ` on ${p.start_date}${p.end_date ? ` through ${p.end_date}` : ''}` : '';
    const stay = p.start_date && p.end_date ? `&checkin=${p.start_date}&checkout=${p.end_date}` : '';
    h += `<p class="lh">Özünüz yoxlayın</p><div class="top-actions">${link(`https://www.google.com/travel/flights?q=${q(`Flights from Baku to ${p.place}${dates}`)}`, 'Uçuşlar (Google Flights)')}${link(`https://www.booking.com/searchresults.html?ss=${q(p.place)}${stay}`, 'Yaşayış (Booking)')}</div>`;
    if (p.warnings.length) h += `<p class="lh">Nəzərə alın</p><ul class="bul bad">${p.warnings.map((a: string) => `<li>${esc(a)}</li>`).join('')}</ul>`;
    h += '<p class="note">Qiymətlər araşdırma anındakı göstəricidir. Sifarişdən əvvəl keçidlərdən yoxlayın.</p>';
  }
  return h + `<div class="spacer"></div></div>${tabBar('sexsi')}`;
}

export function handleAskClick(el: HTMLElement): boolean {
  const b = el.closest<HTMLElement>('[data-ask]');
  if (!b) return false;
  const [act, a, c] = b.dataset.ask!.split(':');
  const box = document.getElementById('ask_prompt') as HTMLTextAreaElement | null;
  if (act === 'ex' && box) { box.value = EXAMPLES[Number(a)]; box.focus(); }
  else if (act === 'send' && box) {
    const prompt = box.value.trim();
    if (prompt.length < 8) { toast('Tapşırığı bir az ətraflı yazın'); return true; }
    b.setAttribute('disabled', '');
    void api<{ id: number }>('POST', '/trip-requests', { prompt }).then((r) => { location.hash = `seyahet/ask/${r.id}`; }, (e) => { b.removeAttribute('disabled'); toast(errorText(e)); });
  } else if (act === 'accept') {
    b.setAttribute('disabled', '');
    void api<{ trip_id: number }>('POST', `/trip-requests/${a}/accept`, { option: Number(c) }).then((r) => { toast('Plan yaradıldı'); location.hash = `seyahet/${r.trip_id}`; }, (e) => { b.removeAttribute('disabled'); toast(errorText(e)); });
  } else if (act === 'again') {
    void api<any>('GET', `/trip-requests/${a}`).then((r) => { try { sessionStorage.setItem('ask_draft', r.prompt); } catch { /* yaddaş bağlıdır */ } location.hash = 'seyahet/ask'; });
  }
  return true;
}

/** «Yenidən göndər» ilə gələn mətni qutuya qoyur. */
export function restoreDraft(): void {
  const box = document.getElementById('ask_prompt') as HTMLTextAreaElement | null;
  if (!box) return;
  try { const d = sessionStorage.getItem('ask_draft'); if (d) { box.value = d; sessionStorage.removeItem('ask_draft'); } } catch { /* yaddaş bağlıdır */ }
}
