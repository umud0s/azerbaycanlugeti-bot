import Fastify, { type FastifyInstance } from 'fastify';
import fastifyStatic from '@fastify/static';
import fs from 'node:fs';
import type { Config } from './config.js';
import type { Db } from './db/index.js';
import { registerAuth } from './auth.js';
import { registerResources } from './routes/resources.js';
import { registerFinance } from './routes/finance.js';

export type Deps = { config: Config; db: Db };

export function buildApp(deps: Deps): FastifyInstance {
  const app = Fastify({ logger: false, trustProxy: true });
  registerAuth(app, deps.config);
  registerResources(app, deps.db);
  registerFinance(app, deps.db);
  app.get('/api/health', async () => ({ ok: true }));
  if (fs.existsSync(deps.config.publicDir)) {
    app.register(fastifyStatic, { root: deps.config.publicDir });
  }
  return app;
}
