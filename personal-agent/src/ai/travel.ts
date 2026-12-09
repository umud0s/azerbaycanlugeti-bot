import { z } from 'zod';
import { extractJson } from './anthropic.js';

/** Səyahət köməkçisi: yazılı tapşırığı veb axtarışla araşdırıb təklif qaytarır. Heç nə sifariş etmir, heç nə ödəmir. */
export const TRAVEL_MODEL = 'claude-sonnet-5-5';

const money = z.number().nonnegative().nullish().catch(null);
const str = z.string().trim().min(1);
const iso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish().catch(null);
const hhmm = z.string().regex(/^\d{2}:\d{2}$/).nullish().catch(null);

const Flight = z.object({
  leg: str, date: iso, airline: z.string().nullish().catch(null), stops: z.number().int().nonnegative().nullish().catch(null),
  duration: z.string().nullish().catch(null), price_azn: money, link: z.string().nullish().catch(null),
});
const Stay = z.object({ name: str, nights: z.number().int().positive().nullish().catch(null), price_azn: money, link: z.string().nullish().catch(null) });
const Option = z.object({
  label: str,
  summary: str,
  total_azn: money,
  flights: z.array(Flight).catch([]),
  stay: Stay.nullish().catch(null),
  pros: z.array(z.string()).catch([]),
  cons: z.array(z.string()).catch([]),
  sources: z.array(z.object({ title: str, url: str })).catch([]),
});
export const Proposal = z.object({
  title: str,
  place: str,
  start_date: iso,
  end_date: iso,
  summary: str,
  assumptions: z.array(z.string()).catch([]),
  options: z.array(Option).min(1),
  recommended: z.number().int().nonnegative().catch(0),
  plan: z.array(z.object({ day: iso, time: hhmm, title: str })).catch([]),
  expenses: z.array(z.object({ title: str, category: z.string().nullish().catch(null), amount_azn: z.number().positive() })).catch([]),
  pack: z.array(z.string()).catch([]),
  warnings: z.array(z.string()).catch([]),
});
export type Proposal = z.infer<typeof Proposal>;

export interface TravelAgent { plan(prompt: string, today: string): Promise<Proposal>; }
export type TravelProvider = { provider: 'anthropic' | 'gemini'; key: string };
export type TravelFactory = (p: TravelProvider) => TravelAgent;

const norm = (u: string): string => u.replace(/#.*$/, '').replace(/\/$/, '');

/** Modelin uydurduğu keçidləri atır: yalnız axtarış nəticəsində həqiqətən görünən ünvanlar qalır. */
export function keepSeenLinks(p: Proposal, seen: Set<string>): Proposal {
  const ok = (u?: string | null): string | null => (u && seen.has(norm(u)) ? u : null);
  return {
    ...p,
    options: p.options.map((o) => ({
      ...o,
      flights: o.flights.map((f) => ({ ...f, link: ok(f.link) })),
      stay: o.stay ? { ...o.stay, link: ok(o.stay.link) } : null,
      sources: o.sources.filter((s) => ok(s.url)),
    })),
  };
}

const SYSTEM = `Sən Bayquşsan: sahibinin şəxsi köməkçisi və katibəsi. Sahibin Azərbaycandadır, valyuta manatdır (AZN), başqa göstəriş olmasa uçuş Bakıdan (GYD) başlayır. İstifadəçi səyahət istəyini sərbəst cümlə ilə yazır; sən onun yerinə araşdırıb hazır təklif gətirirsən.

Qaydalar:
- Mütləq veb axtarışdan istifadə et: uçuş qiymətləri, aviaşirkətlər, aktarmalar, yaşayış, gəzməli yerlər, viza və ya giriş qaydaları. Qiyməti heç vaxt uydurma. Tapa bilmədiyin rəqəmi null yaz və xəbərdarlıqda bunu açıq de.
- İstifadəçinin şərtlərinə sadiq qal (ən ucuz, aktarmasız, tarix aralığı və s.). Şərtlər bir-birinə zidd olsa, bunu xəbərdarlıqda göstər.
- Tarixlər natamamdırsa (il yoxdur) bugünkü tarixə görə ən yaxın gələcək tarixləri götür və bunu fərziyyələrdə yaz.
- Bir-birindən fərqli 2-3 variant ver: ən ucuz, balanslı, rahat. Hər birinin ümumi qiymətini manatla hesabla və məzənnəni fərziyyələrdə qeyd et.
- Qiymətlər axtarış anındakı göstəricidir və dəyişə bilər; bunu xəbərdarlıqda yaz. Heç nə sifariş etmə, ödəniş etmə.
- Keçid (link) yalnız axtarış nəticəsində gördüyün həqiqi ünvan ola bilər, yoxdursa null.
- Mətn Azərbaycan dilində, aydın və qısa olsun. Reklam tonu, şablon ifadə və emoji olmasın.
- Gün-gün plan real və yığcam olsun: hər gün 2-4 iş, saatlarla.

Cavabı yalnız bu formada JSON obyekti kimi ver, başqa heç nə yazma:
{"title": str, "place": str, "start_date": "YYYY-MM-DD"|null, "end_date": "YYYY-MM-DD"|null, "summary": str, "assumptions": [str], "options": [{"label": str, "summary": str, "total_azn": ədəd|null, "flights": [{"leg": "Bakı → İstanbul", "date": "YYYY-MM-DD"|null, "airline": str|null, "stops": ədəd|null, "duration": str|null, "price_azn": ədəd|null, "link": str|null}], "stay": {"name": str, "nights": ədəd, "price_azn": ədəd|null, "link": str|null}|null, "pros": [str], "cons": [str], "sources": [{"title": str, "url": str}]}], "recommended": variantin sıra nömrəsi (0-dan), "plan": [{"day": "YYYY-MM-DD"|null, "time": "HH:MM"|null, "title": str}], "expenses": [{"title": str, "category": "Yemək"|"Nəqliyyat"|"Əyləncə"|"Alış-veriş"|"Digər", "amount_azn": ədəd}], "pack": [str], "warnings": [str]}`;

type Block = { type: string; text?: string; content?: unknown; [k: string]: unknown };

export function makeTravelAgent(apiKey: string, fetchFn: typeof fetch = fetch): TravelAgent {
  return {
    async plan(prompt, today) {
      const messages: { role: 'user' | 'assistant'; content: unknown }[] = [{ role: 'user', content: `Bugünkü tarix: ${today}.\n\nTapşırıq: ${prompt}` }];
      const seen = new Set<string>();
      let text = '';
      for (let turn = 0; turn < 6; turn++) {
        const res = await fetchFn('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
          body: JSON.stringify({
            model: TRAVEL_MODEL, max_tokens: 8000, system: SYSTEM, messages,
            tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 10 }],
          }),
          signal: AbortSignal.timeout(280_000),
        });
        if (res.status === 401 || res.status === 403) throw new Error('BAD_KEY');
        if (!res.ok) {
          const t = await res.text().catch(() => '');
          throw new Error(/web.?search/i.test(t) ? 'SEARCH_UNAVAILABLE' : 'AI_FAILED');
        }
        const body = (await res.json()) as { content?: Block[]; stop_reason?: string };
        const content = body.content ?? [];
        for (const b of content) {
          if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) {
            for (const r of b.content as { url?: string }[]) if (r.url) seen.add(norm(r.url));
          }
        }
        text += content.filter((b) => b.type === 'text').map((b) => b.text ?? '').join('');
        if (body.stop_reason === 'pause_turn') { messages.push({ role: 'assistant', content }); text = ''; continue; }
        break;
      }
      let json: unknown;
      try { json = extractJson(text); } catch { throw new Error('NO_PROPOSAL'); }
      const parsed = Proposal.safeParse(json);
      if (!parsed.success) throw new Error('NO_PROPOSAL');
      return keepSeenLinks(parsed.data, seen);
    },
  };
}


export const GEMINI_MODEL = 'gemini-2.5-flash';

const NO_SEARCH_NOTE = 'Canlı qiymət axtarışı bu dəfə alınmadı. Aşağıdakı məbləğlər yoxdur, plan yalnız ümumi istiqamətdir. Qiymətləri keçidlərdən özünüz yoxlayın.';

/** Pulsuz Google Gemini ilə eyni iş. Axtarış (grounding) alınmasa, qiymətsiz plan qaytarır və bunu açıq yazır. */
export function makeGeminiAgent(apiKey: string, fetchFn: typeof fetch = fetch): TravelAgent {
  const call = async (prompt: string, today: string, search: boolean) => {
    const sys = search ? SYSTEM : `${SYSTEM}\n\nDİQQƏT: bu sorğuda veb axtarış yoxdur. Heç bir qiymət yazma: bütün price_azn, total_azn və amount_azn null/boş olsun, expenses boş massiv olsun. Yalnız marşrut, gün-gün plan və götürüləcəklər.`;
    const res = await fetchFn(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`, {
      method: 'POST',
      headers: { 'x-goog-api-key': apiKey, 'content-type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: sys }] },
        contents: [{ role: 'user', parts: [{ text: `Bugünkü tarix: ${today}.\n\nTapşırıq: ${prompt}` }] }],
        ...(search ? { tools: [{ google_search: {} }] } : {}),
      }),
      signal: AbortSignal.timeout(240_000),
    });
    if (!res.ok) {
      const t = await res.text().catch(() => '');
      if (/API key|API_KEY/i.test(t)) throw new Error('BAD_KEY');
      throw Object.assign(new Error(res.status === 429 ? 'QUOTA' : 'AI_FAILED'), { status: res.status });
    }
    const body = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] }; groundingMetadata?: { groundingChunks?: { web?: { uri?: string; title?: string } }[] } }[] };
    const c = body.candidates?.[0];
    const text = (c?.content?.parts ?? []).map((p) => p.text ?? '').join('');
    const sources = (c?.groundingMetadata?.groundingChunks ?? []).flatMap((g) => (g.web?.uri ? [{ title: g.web.title || 'Mənbə', url: g.web.uri }] : []));
    return { text, sources };
  };
  return {
    async plan(prompt, today) {
      let r: { text: string; sources: { title: string; url: string }[] };
      let searched = true;
      try { r = await call(prompt, today, true); }
      catch (e) {
        const s = (e as { status?: number }).status;
        if (e instanceof Error && e.message === 'BAD_KEY') throw e;
        if (s === 429 || s === 400 || s === 403 || s === 404) { searched = false; r = await call(prompt, today, false); }
        else throw e;
      }
      let json: unknown;
      try { json = extractJson(r.text); } catch { throw new Error('NO_PROPOSAL'); }
      const parsed = Proposal.safeParse(json);
      if (!parsed.success) throw new Error('NO_PROPOSAL');
      const p = parsed.data;
      // Gemini keçidləri yönləndirmə ünvanıdır; modelin yazdığı keçidlər yoxlanıla bilmir. Yalnız axtarışın verdiyi mənbələr qalır.
      const options = p.options.map((o) => ({
        ...o,
        flights: o.flights.map((f) => ({ ...f, link: null, price_azn: searched ? f.price_azn : null })),
        stay: o.stay ? { ...o.stay, link: null, price_azn: searched ? o.stay.price_azn : null } : null,
        total_azn: searched ? o.total_azn : null,
        sources: searched ? r.sources.slice(0, 5) : [],
      }));
      return { ...p, options, expenses: searched ? p.expenses : [], warnings: searched ? p.warnings : [NO_SEARCH_NOTE, ...p.warnings] };
    },
  };
}

export function makeTravelAgentFor(p: TravelProvider): TravelAgent {
  return p.provider === 'gemini' ? makeGeminiAgent(p.key) : makeTravelAgent(p.key);
}
