import Fastify, { type FastifyInstance } from 'fastify';
import fastifyStatic from '@fastify/static';
import fs from 'node:fs';
import type { Config } from './config.js';
import type { Db } from './db/index.js';
import { registerAuth } from './auth.js';
import type { GoogleKeys } from './security/google.js';
import { registerResources } from './routes/resources.js';
import { registerModes } from './modes/index.js';
import { registerFinance } from './routes/finance.js';
import { registerTrips } from './routes/trips.js';
import { registerSettings, type TgFactory } from './routes/settings.js';
import { registerSecurity } from './routes/security.js';
import { registerMedia } from './routes/media.js';
import type { OmdbFactory } from './media/omdb.js';
import { registerPush } from './routes/push.js';
import type { PushSender } from './push/index.js';
import { registerSmart } from './routes/smart.js';
import { Tenants } from './tenants.js';
import { registerUsers } from './routes/users.js';
import { webVersion } from './version.js';
import { registerExtras } from './routes/extras.js';
import { registerToday } from './routes/today.js';
import type { AiFactory } from './ai/anthropic.js';
import type { TravelFactory } from './ai/travel.js';
import { registerTravel } from './routes/travel.js';
import { registerMeds } from './routes/meds.js';

export type Deps = { config: Config; db: Db; tenants?: Tenants; telegram?: TgFactory; ai?: AiFactory; travel?: TravelFactory; now?: () => Date; push?: PushSender; omdb?: OmdbFactory; googleKeys?: GoogleKeys };

export function buildApp(deps: Deps): FastifyInstance {
  const app = Fastify({ logger: false, trustProxy: true });
  const tenants = deps.tenants ?? Tenants.single(deps.config, deps.db);
  const db = tenants.db;
  const push = deps.push ?? tenants.push;
  // Axtarış sistemləri heç nəyi indekslməsin.
  app.addHook('onSend', async (_req, reply) => { reply.header('X-Robots-Tag', 'noindex, nofollow, noarchive, nosnippet'); });
  registerAuth(app, deps.config, tenants, deps.googleKeys);
  registerUsers(app, tenants);
  registerResources(app, db, deps.now);
  registerModes(app, db, deps.now);
  registerFinance(app, db, deps.now);
  registerTrips(app, db, deps.now);
  registerMeds(app, db, deps.now);
  registerTravel(app, db, { travel: deps.travel, now: deps.now });
  registerSettings(app, db, deps.telegram);
  registerSecurity(app, db, deps.now);
  registerMedia(app, db, deps.omdb);
  registerPush(app, db, push);
  registerSmart(app, db, { ai: deps.ai, now: deps.now });
  registerToday(app, db, deps.now);
  registerExtras(app, db, deps.now);
  const version = webVersion(deps.config.publicDir);
  app.get('/api/health', async () => ({ ok: true, version }));
  if (fs.existsSync(deps.config.publicDir)) {
    // Ana səhifə həmişə təzə gəlir və öz versiyasını daşıyır: köhnə keşdən açılan səhifə serverdəki versiya ilə fərqini bilir.
    const indexFile = `${deps.config.publicDir}/index.html`;
    const sendIndex = async (_req: unknown, reply: import('fastify').FastifyReply) => {
      const html = fs.readFileSync(indexFile, 'utf8').replace('</head>', `<meta name="app-version" content="${version}">\n</head>`);
      return reply.header('cache-control', 'no-store').type('text/html; charset=utf-8').send(html);
    };
    // Məxfilik siyasəti və istifadə şərtləri: giriş tələb etmir (Google və mağaza bu ünvanı yoxlayır).
    for (const page of ['privacy', 'terms']) {
      const file = `${deps.config.publicDir}/${page}.html`;
      if (!fs.existsSync(file)) continue;
      app.get(`/${page}`, async (_req, reply) => {
        const mail = deps.config.contactEmail;
        const html = fs.readFileSync(file, 'utf8').replace(/<!--MAIL-->/g, mail ? `<a href="mailto:${mail}">${mail}</a>` : '');
        return reply.type('text/html; charset=utf-8').send(html);
      });
    }
    app.get('/', sendIndex);
    app.get('/index.html', sendIndex);
    app.register(fastifyStatic, { root: deps.config.publicDir });
  }
  return app;
}
