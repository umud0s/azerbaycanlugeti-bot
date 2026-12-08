import Fastify, { type FastifyInstance } from 'fastify';
import fastifyStatic from '@fastify/static';
import fs from 'node:fs';
import type { Config } from './config.js';
import type { Db } from './db/index.js';
import { registerAuth } from './auth.js';
import { registerResources } from './routes/resources.js';
import { registerFinance } from './routes/finance.js';
import { registerSettings, type TgFactory } from './routes/settings.js';
import { registerSecurity } from './routes/security.js';
import { registerMedia } from './routes/media.js';
import type { OmdbFactory } from './media/omdb.js';
import { registerPush } from './routes/push.js';
import type { PushSender } from './push/index.js';
import { registerSmart } from './routes/smart.js';
import { registerToday } from './routes/today.js';
import type { AiFactory } from './ai/anthropic.js';

export type Deps = { config: Config; db: Db; telegram?: TgFactory; ai?: AiFactory; now?: () => Date; push?: PushSender; omdb?: OmdbFactory };

export function buildApp(deps: Deps): FastifyInstance {
  const app = Fastify({ logger: false, trustProxy: true });
  registerAuth(app, deps.config, deps.db);
  registerResources(app, deps.db, deps.now);
  registerFinance(app, deps.db);
  registerSettings(app, deps.db, deps.telegram);
  registerSecurity(app, deps.db, deps.now);
  registerMedia(app, deps.db, deps.omdb);
  registerPush(app, deps.db, deps.push);
  registerSmart(app, deps.db, { ai: deps.ai, now: deps.now });
  registerToday(app, deps.db, deps.now);
  app.get('/api/health', async () => ({ ok: true }));
  if (fs.existsSync(deps.config.publicDir)) {
    app.register(fastifyStatic, { root: deps.config.publicDir });
  }
  return app;
}
