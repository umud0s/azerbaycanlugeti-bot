import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../db/index.js';
import { makeOmdbClient, type OmdbFactory } from '../media/omdb.js';
import { getSetting, setSetting, delSetting } from '../telegram/store.js';

const KEY = 'omdb_key';

export function registerMedia(app: FastifyInstance, db: Db, factory: OmdbFactory = (k) => makeOmdbClient(k)): void {
  app.get('/api/settings/omdb', async () => ({ connected: !!getSetting(db, KEY) }));
  app.put('/api/settings/omdb', async (req, reply) => {
    const p = z.object({ key: z.string().trim().regex(/^[A-Za-z0-9]{6,16}$/) }).safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: 'BAD_OMDB_KEY' });
    setSetting(db, KEY, p.data.key);
    return { connected: true };
  });
  app.delete('/api/settings/omdb', async (_req, reply) => { delSetting(db, KEY); return reply.code(204).send(); });

  /** Filmin IMDb reytinqini, afişasını və boş qalan məlumatları (il, janr, müddət) gətirir. */
  app.post('/api/movies/:id/lookup', async (req, reply) => {
    const key = getSetting(db, KEY);
    if (!key) return reply.code(409).send({ error: 'NO_OMDB_KEY' });
    const id = Number((req.params as { id: string }).id);
    const m = db.prepare('SELECT * FROM movies WHERE id = ?').get(id) as { id: number; title: string; year: number | null; genre: string | null; runtime_min: number | null } | undefined;
    if (!m) return reply.code(404).send({ error: 'NOT_FOUND' });
    try {
      const info = await factory(key).lookup(m.title, m.year);
      if (!info) return reply.code(404).send({ error: 'MOVIE_NOT_FOUND' });
      db.prepare(
        "UPDATE movies SET imdb_id = ?, imdb_rating = ?, poster_url = ?, year = COALESCE(year, ?), genre = COALESCE(genre, ?), runtime_min = COALESCE(runtime_min, ?), updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?",
      ).run(info.imdb_id, info.imdb_rating, info.poster_url, info.year, info.genre, info.runtime_min, id);
      return db.prepare('SELECT * FROM movies WHERE id = ?').get(id);
    } catch (e) {
      if ((e as Error).message === 'BAD_KEY') return reply.code(400).send({ error: 'BAD_OMDB_KEY' });
      return reply.code(502).send({ error: 'LOOKUP_FAILED' });
    }
  });
}
