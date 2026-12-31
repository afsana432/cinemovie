import axios from 'axios';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { genres, movieGenres, movies } from '../db/schema.ts';
import { ensureCatalogSeeded } from '../db/queries.ts';

const TMDB_BASE_URL = 'https://api.themoviedb.org/3';
const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p';

let rejectedKey: string | null = null;

function isPlaceholderKey(key: string): boolean {
  const normalized = key.toLowerCase();
  return (
    normalized === 'my_tmdb_api_key' ||
    normalized === 'your_tmdb_api_key' ||
    normalized.includes('placeholder') ||
    normalized.includes('example') ||
    key.length < 16
  );
}

function getTmdbKey(): string | null {
  const key = process.env['TMDB_API_KEY']?.trim();
  if (!key || isPlaceholderKey(key)) return null;
  if (rejectedKey === key) return null;
  return key;
}

function isV4ReadAccessToken(key: string): boolean {
  return key.startsWith('eyJ') || key.split('.').length === 3 || key.length > 60;
}

async function tmdbGet<T>(
  path: string,
  params: Record<string, string | number | boolean> = {},
): Promise<T | null> {
  const key = getTmdbKey();
  if (!key) return null;

  const isBearer = isV4ReadAccessToken(key);
  try {
    const response = await axios.get<T>(`${TMDB_BASE_URL}${path}`, {
      params: isBearer ? params : { api_key: key, ...params },
      headers: isBearer ? { Authorization: `Bearer ${key}` } : undefined,
      timeout: 6000,
    });
    return response.data;
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.status === 401) {
      if (rejectedKey !== key) {
        rejectedKey = key;
        console.warn(
          'TMDB_API_KEY was rejected (HTTP 401). Falling back to the seeded PostgreSQL catalog. Verify your TMDB v3 API key or v4 Read Access Token in Settings -> Secrets.',
        );
      }
      return null;
    }
    console.warn(
      `TMDB request failed for ${path}:`,
      error instanceof Error ? error.message : error,
    );
    return null;
  }
}

export function isTmdbConfigured(): boolean {
  return getTmdbKey() !== null;
}

function formatTmdbImage(path: string | null | undefined, size: 'w500' | 'w1280'): string | null {
  if (!path) return null;
  if (path.startsWith('/src/') || path.startsWith('http://') || path.startsWith('https://')) {
    return path;
  }
  return `${TMDB_IMAGE_BASE}/${size}${path}`;
}

interface TmdbMovieSummary {
  id: number;
  title: string;
  overview?: string;
  release_date?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  vote_average?: number;
  vote_count?: number;
  popularity?: number;
  genre_ids?: number[];
}

const ACCENT_PALETTE = ['#8B5CF6', '#E11D48', '#7C3AED', '#6366F1', '#BE123C', '#9333EA'];

/**
 * Syncs movies fetched from TMDB into PostgreSQL so recommendations, watchlist,
 * favourites, and ratings all share stable internal relational IDs.
 */
async function syncTmdbMoviesToDb(
  items: TmdbMovieSummary[],
  category: 'trending' | 'popular' | 'top_rated' | 'upcoming',
): Promise<number[]> {
  await ensureCatalogSeeded();
  const genreRows = await db.select().from(genres);
  const genreByTmdbId = new Map(genreRows.map((g) => [g.tmdbGenreId, g.id]));
  const syncedIds: number[] = [];

  for (const item of items.slice(0, 16)) {
    if (!item.id || !item.title) continue;
    const accent = ACCENT_PALETTE[item.id % ACCENT_PALETTE.length]!;
    const posterPath = formatTmdbImage(item.poster_path, 'w500');
    const backdropPath = formatTmdbImage(item.backdrop_path, 'w1280');

    const [row] = await db
      .insert(movies)
      .values({
        tmdbId: item.id,
        title: item.title,
        overview: item.overview ?? '',
        releaseDate: item.release_date ?? '',
        posterPath,
        backdropPath,
        rating: Number((item.vote_average ?? 0).toFixed(1)),
        voteCount: item.vote_count ?? 0,
        popularity: Number((item.popularity ?? 0).toFixed(1)),
        category,
        paletteAccent: accent,
      })
      .onConflictDoUpdate({
        target: movies.tmdbId,
        set: {
          title: item.title,
          overview: item.overview ?? '',
          rating: Number((item.vote_average ?? 0).toFixed(1)),
          voteCount: item.vote_count ?? 0,
          popularity: Number((item.popularity ?? 0).toFixed(1)),
          ...(posterPath ? { posterPath } : {}),
          ...(backdropPath ? { backdropPath } : {}),
        },
      })
      .returning({ id: movies.id });

    if (!row) continue;
    syncedIds.push(row.id);

    if (Array.isArray(item.genre_ids) && item.genre_ids.length > 0) {
      const mgRows = item.genre_ids
        .map((gid) => genreByTmdbId.get(gid))
        .filter((internalId): internalId is number => typeof internalId === 'number')
        .map((genreId) => ({ movieId: row.id, genreId }));
      if (mgRows.length > 0) {
        await db.insert(movieGenres).values(mgRows).onConflictDoNothing();
      }
    }
  }

  return syncedIds;
}

/**
 * Fetches live TMDB category listings if TMDB_API_KEY is configured and syncs to PostgreSQL.
 * Returns internal DB movie IDs synced, or null if TMDB key is absent / invalid / unreachable.
 */
export async function syncCategoryFromTmdb(
  category: 'trending' | 'popular' | 'top_rated' | 'upcoming',
): Promise<number[] | null> {
  const endpointMap: Record<typeof category, string> = {
    trending: '/trending/movie/week',
    popular: '/movie/popular',
    top_rated: '/movie/top_rated',
    upcoming: '/movie/upcoming',
  };

  const data = await tmdbGet<{ results: TmdbMovieSummary[] }>(endpointMap[category], {
    language: 'en-US',
    page: 1,
  });
  const results = data?.results ?? [];
  if (results.length === 0) return null;
  return await syncTmdbMoviesToDb(results, category);
}

export async function searchTmdbAndSync(query: string): Promise<number[] | null> {
  if (!query.trim()) return null;

  const data = await tmdbGet<{ results: TmdbMovieSummary[] }>('/search/movie', {
    query: query.trim(),
    include_adult: false,
    page: 1,
  });
  const results = data?.results ?? [];
  if (results.length === 0) return null;
  return await syncTmdbMoviesToDb(results, 'popular');
}

interface TmdbMovieDetailsResponse {
  runtime?: number;
  credits?: {
    crew?: Array<{ job: string; name: string }>;
    cast?: Array<{ name: string; character: string }>;
  };
  videos?: {
    results?: Array<{ site: string; type: string; key: string }>;
  };
}

/**
 * Enriches a single movie record with runtime, director, cast, and trailer from TMDB if configured.
 */
export async function syncMovieDetailsFromTmdb(movieId: number): Promise<void> {
  if (!getTmdbKey()) return;

  const [movie] = await db.select().from(movies).where(eq(movies.id, movieId)).limit(1);
  if (!movie) return;
  if (movie.runtime && movie.director && movie.castList !== '[]') return;

  const data = await tmdbGet<TmdbMovieDetailsResponse>(`/movie/${movie.tmdbId}`, {
    append_to_response: 'credits,videos',
  });
  if (!data) return;

  const crew = data.credits?.crew ?? [];
  const cast = data.credits?.cast ?? [];
  const videos = data.videos?.results ?? [];

  const director = crew.find((c) => c.job === 'Director')?.name ?? movie.director ?? null;
  const topCast = cast.slice(0, 6).map((c) => ({ name: c.name, character: c.character ?? '' }));
  const trailer = videos.find((v) => v.site === 'YouTube' && v.type === 'Trailer');
  const trailerUrl = trailer ? `https://www.youtube.com/embed/${trailer.key}` : movie.trailerUrl;

  await db
    .update(movies)
    .set({
      runtime: typeof data.runtime === 'number' && data.runtime > 0 ? data.runtime : movie.runtime,
      director,
      castList: topCast.length > 0 ? JSON.stringify(topCast) : movie.castList,
      trailerUrl,
    })
    .where(eq(movies.id, movieId));
}
