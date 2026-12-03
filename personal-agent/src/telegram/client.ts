export type TgMessage = { chat: { id: number }; text?: string };
export type TgUpdate = { update_id: number; message?: TgMessage };

/** Botun işlətdiyi Telegram əməliyyatları; testlərdə əvəz olunur. */
export interface TgClient {
  getMe(): Promise<{ username: string }>;
  sendMessage(chatId: number, text: string): Promise<void>;
  getUpdates(offset: number, timeoutSec: number): Promise<TgUpdate[]>;
}

export class TelegramError extends Error {
  constructor(public code: number, message: string) {
    super(message);
  }
}

export function makeTelegramClient(token: string, fetchFn: typeof fetch = fetch): TgClient {
  async function call<T>(method: string, params: Record<string, unknown>, timeoutMs: number): Promise<T> {
    // Token xəta mesajlarına və jurnala düşməsin deyə URL heç yerdə yazılmır.
    const res = await fetchFn(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(params),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const data = (await res.json().catch(() => null)) as { ok?: boolean; result?: T; error_code?: number; description?: string } | null;
    if (!data?.ok) throw new TelegramError(data?.error_code ?? res.status, data?.description ?? 'Telegram cavab vermədi');
    return data.result as T;
  }
  return {
    getMe: () => call<{ username: string }>('getMe', {}, 15_000),
    async sendMessage(chatId, text) {
      await call('sendMessage', { chat_id: chatId, text, disable_web_page_preview: true }, 15_000);
    },
    getUpdates: (offset, timeoutSec) =>
      call<TgUpdate[]>('getUpdates', { offset, timeout: timeoutSec, allowed_updates: ['message'] }, (timeoutSec + 15) * 1000),
  };
}
