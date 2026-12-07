export type MovieInfo = { imdb_id: string; imdb_rating: number | null; poster_url: string | null; year: number | null; genre: string | null; runtime_min: number | null; title: string };
export interface OmdbClient { lookup(title: string, year?: number | null): Promise<MovieInfo | null> }
export type OmdbFactory = (apiKey: string) => OmdbClient;

const na = (v: unknown): string | null => (typeof v === 'string' && v && v !== 'N/A' ? v : null);

/** OMDb (omdbapi.com) cavabını bizim formata çevirir. Tapılmayıbsa null. */
export function parseOmdb(b: Record<string, unknown>): MovieInfo | null {
  if (b.Response !== 'True' || !na(b.imdbID)) return null;
  const rating = Number(na(b.imdbRating));
  const poster = na(b.Poster);
  const runtime = Number((na(b.Runtime) ?? '').replace(/\D+.*/, ''));
  const year = Number((na(b.Year) ?? '').slice(0, 4));
  return {
    imdb_id: b.imdbID as string, title: na(b.Title) ?? '',
    imdb_rating: Number.isFinite(rating) && rating > 0 ? rating : null,
    poster_url: poster && /^https:\/\//.test(poster) ? poster : null,
    year: Number.isInteger(year) && year > 1887 ? year : null,
    genre: na(b.Genre),
    runtime_min: Number.isInteger(runtime) && runtime > 0 ? runtime : null,
  };
}

export function makeOmdbClient(apiKey: string, fetchFn: typeof fetch = fetch): OmdbClient {
  return {
    async lookup(title, year) {
      const u = new URL('https://www.omdbapi.com/');
      u.searchParams.set('apikey', apiKey);
      u.searchParams.set('t', title);
      u.searchParams.set('type', 'movie');
      if (year) u.searchParams.set('y', String(year));
      const res = await fetchFn(u, { signal: AbortSignal.timeout(10_000) });
      if (res.status === 401) throw new Error('BAD_KEY');
      if (!res.ok) throw new Error('OMDB_FAILED');
      const body = (await res.json()) as Record<string, unknown>;
      if (typeof body.Error === 'string' && /invalid api key/i.test(body.Error)) throw new Error('BAD_KEY');
      return parseOmdb(body);
    },
  };
}
