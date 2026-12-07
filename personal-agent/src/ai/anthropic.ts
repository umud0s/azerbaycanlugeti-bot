import { z } from 'zod';

export type ReceiptScan = { amount_q: number; merchant: string | null; date: string | null; category: string | null };
export interface AiClient {
  scanReceipt(base64: string, mediaType: string, categories: string[]): Promise<ReceiptScan>;
}
export type AiFactory = (apiKey: string) => AiClient;

export const RECEIPT_MODEL = 'claude-haiku-5-5';

const Reply = z.object({
  total: z.union([z.number(), z.string()]),
  merchant: z.string().nullish(),
  date: z.string().nullish(),
  category: z.string().nullish(),
});

/** Cavabdan ilk JSON obyektini çıxarır (model bəzən ətrafına mətn əlavə edir). */
export function extractJson(text: string): unknown {
  const a = text.indexOf('{');
  const b = text.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('NO_JSON');
  return JSON.parse(text.slice(a, b + 1));
}

export function toReceipt(raw: unknown, categories: string[]): ReceiptScan {
  const r = Reply.parse(raw);
  const n = typeof r.total === 'number' ? r.total : Number(String(r.total).replace(/[^\d.,]/g, '').replace(',', '.'));
  const amount_q = Math.round(n * 100);
  if (!Number.isFinite(amount_q) || amount_q <= 0) throw new Error('NO_AMOUNT');
  const date = r.date && /^\d{4}-\d{2}-\d{2}$/.test(r.date) ? r.date : null;
  const category = r.category && categories.includes(r.category) ? r.category : null;
  return { amount_q, merchant: r.merchant?.trim() || null, date, category };
}

export function makeAnthropicClient(apiKey: string, fetchFn: typeof fetch = fetch): AiClient {
  return {
    async scanReceipt(base64, mediaType, categories) {
      const prompt = `Bu bir mağaza qəbzidir. Yalnız JSON qaytar, başqa heç nə yazma: {"total": ümumi ödənilən məbləğ (ədəd, manatla), "merchant": mağaza və ya şirkətin adı, "date": "YYYY-MM-DD" və ya null, "category": bu siyahıdan biri və ya null: ${categories.join(', ')}}. Ümumi məbləğ ən aşağıdakı yekun ödəniş olmalıdır, ayrıca sətir qiyməti yox.`;
      const res = await fetchFn('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({
          model: RECEIPT_MODEL, max_tokens: 300,
          messages: [{ role: 'user', content: [
            { type: 'image', source: { type: 'base64', media_type: mediaType, data: base64 } },
            { type: 'text', text: prompt },
          ] }],
        }),
      });
      if (res.status === 401 || res.status === 403) throw new Error('BAD_KEY');
      if (!res.ok) throw new Error('AI_FAILED');
      const body = (await res.json()) as { content?: { type: string; text?: string }[] };
      const text = (body.content ?? []).filter((c) => c.type === 'text').map((c) => c.text ?? '').join('');
      return toReceipt(extractJson(text), categories);
    },
  };
}
