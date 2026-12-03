import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../db/index.js';
import { makeTelegramClient, type TgClient } from '../telegram/client.js';
import { newPairCode } from '../telegram/bot.js';
import { getSetting, setSetting, delSetting, TG } from '../telegram/store.js';

export type TgFactory = (token: string) => TgClient;

function status(db: Db) {
  const token = getSetting(db, TG.token);
  return {
    connected: !!token,
    bot_username: token ? getSetting(db, TG.username) : null,
    linked: !!getSetting(db, TG.chatId),
    pair_code: getSetting(db, TG.chatId) ? null : getSetting(db, TG.pairCode),
  };
}

export function registerSettings(app: FastifyInstance, db: Db, factory: TgFactory = makeTelegramClient): void {
  app.get('/api/settings/telegram', async () => status(db));

  app.put('/api/settings/telegram', async (req, reply) => {
    const p = z.object({ token: z.string().trim().regex(/^\d{5,}:[A-Za-z0-9_-]{30,}$/) }).safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: 'BAD_TOKEN' });
    let username: string;
    try { username = (await factory(p.data.token).getMe()).username; } catch { return reply.code(400).send({ error: 'BAD_TOKEN' }); }
    db.transaction(() => {
      setSetting(db, TG.token, p.data.token);
      setSetting(db, TG.username, username);
      delSetting(db, TG.chatId);
      delSetting(db, TG.offset);
      delSetting(db, TG.reportDay);
      newPairCode(db);
    })();
    return status(db);
  });

  app.post('/api/settings/telegram/test', async (_req, reply) => {
    const token = getSetting(db, TG.token);
    const chat = getSetting(db, TG.chatId);
    if (!token || !chat) return reply.code(409).send({ error: 'NOT_LINKED' });
    try { await factory(token).sendMessage(Number(chat), 'Yoxlama: bağlantı işləyir.'); } catch { return reply.code(502).send({ error: 'SEND_FAILED' }); }
    return reply.code(204).send();
  });

  app.delete('/api/settings/telegram', async (_req, reply) => {
    for (const k of Object.values(TG)) delSetting(db, k);
    return reply.code(204).send();
  });
}
