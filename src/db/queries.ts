import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  favourites,
  genres,
  movieGenres,
  movies,
  ratings,
  userPreferences,
  users,
  watchHistory,
  watchlist,
} from './schema.ts';
import { SEED_GENRES, SEED_MOVIES } from './seedData.ts';

let seedPromise: Promise<void> | null = null;

/**
 * Ensures the canonical 12 genres and initial curated movie catalog exist in PostgreSQL.
 * Runs lazily on first request so server startup never makes eager DB probes.
 */
export async function ensureCatalogSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = (async () => {
      try {
        const existingMovies = await db.select({ count: sql<number>`count(*)::int` }).from(movies);
        const existingGenres = await db.select({ count: sql<number>`count(*)::int` }).from(genres);

        if ((existingGenres[0]?.count ?? 0) === 0) {
          await db.insert(genres).values(SEED_GENRES).onConflictDoNothing();
        }

        const genreRows = await db.select().from(genres);
        const genreByName = new Map(genreRows.map((g) => [g.name.toLowerCase(), g.id]));

        if ((existingMovies[0]?.count ?? 0) === 0) {
          for (const m of SEED_MOVIES) {
            const [inserted] = await db
              .insert(movies)
              .values({
                tmdbId: m.tmdbId,
                title: m.title,
                overview: m.overview,
                releaseDate: m.releaseDate,
                posterPath: m.posterPath,
                backdropPath: m.backdropPath,
                rating: m.rating,
                voteCount: m.voteCount,
                popularity: m.popularity,
                runtime: m.runtime,
                director: m.director,
                castList: JSON.stringify(m.cast),
                trailerUrl: m.trailerUrl,
                category: m.category,
                paletteAccent: m.paletteAccent,
              })
              .onConflictDoNothing({ target: movies.tmdbId })
              .returning({ id: movies.id });

            const movieId = inserted?.id;
            if (!movieId) continue;

            const mgRows = m.genreNames
              .map((name) => genreByName.get(name.toLowerCase()))
              .filter((gid): gid is number => typeof gid === 'number')
              .map((genreId) => ({ movieId, genreId }));

            if (mgRows.length > 0) {
              await db.insert(movieGenres).values(mgRows).onConflictDoNothing();
            }
          }
        }
      } catch (error) {
        seedPromise = null;
        console.error('Catalog seed failed:', error);
        throw new Error('Unable to initialize movie catalog. Please try again later.', { cause: error });
      }
    })();
  }
  return seedPromise;
}

function buildDefaultUsername(email: string, uid: string): string {
  const local = email.split('@')[0]?.replace(/[^a-zA-Z0-9_]/g, '').toLowerCase() || 'viewer';
  const suffix = uid.slice(0, 5).toLowerCase();
  return `${local}_${suffix}`;
}

/**
 * Atomically retrieves or creates a PostgreSQL user record for a verified Firebase Auth UID.
 */
export async function getOrCreateUser(uid: string, email: string, displayName?: string) {
  try {
    const existing = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (existing[0]) {
      if (existing[0].email !== email && email) {
        const [updated] = await db
          .update(users)
          .set({ email })
          .where(eq(users.id, existing[0].id))
          .returning();
        return updated;
      }
      return existing[0];
    }

    const fallbackName = displayName?.trim() || email.split('@')[0] || 'CineMatch Viewer';
    const username = buildDefaultUsername(email, uid);

    const [created] = await db
      .insert(users)
      .values({
        uid,
        email,
        fullName: fallbackName,
        username,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email },
      })
      .returning();

    return created;
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export interface MovieDTO {
  id: number;
  tmdbId: number;
  title: string;
  overview: string;
  releaseDate: string;
  releaseYear: string;
  posterPath: string | null;
  backdropPath: string | null;
  rating: number;
  voteCount: number;
  popularity: number;
  runtime: number | null;
  director: string | null;
  cast: Array<{ name: string; character: string }>;
  trailerUrl: string | null;
  category: string;
  paletteAccent: string;
  genres: Array<{ id: number; name: string }>;
  inWatchlist?: boolean;
  watchlistStatus?: string | null;
  isFavourite?: boolean;
  isWatched?: boolean;
  userRating?: number | null;
  avgUserRating?: number | null;
  userReviewCount?: number;
}

export async function getAllGenres() {
  try {
    await ensureCatalogSeeded();
    return await db.select().from(genres).orderBy(genres.name);
  } catch (error) {
    console.error('Failed to fetch genres:', error);
    throw new Error('Failed to load movie genres.', { cause: error });
  }
}

/**
 * Enriches raw movie rows with genre names, average user rating, and optional user state.
 */
export async function enrichMovies(
  movieRows: Array<typeof movies.$inferSelect>,
  userId?: number,
): Promise<MovieDTO[]> {
  if (movieRows.length === 0) return [];
  const ids = movieRows.map((m) => m.id);

  try {
    const mgData = await db
      .select({
        movieId: movieGenres.movieId,
        genreId: genres.id,
        genreName: genres.name,
      })
      .from(movieGenres)
      .innerJoin(genres, eq(movieGenres.genreId, genres.id))
      .where(inArray(movieGenres.movieId, ids));

    const genreMap = new Map<number, Array<{ id: number; name: string }>>();
    for (const row of mgData) {
      const list = genreMap.get(row.movieId) ?? [];
      list.push({ id: row.genreId, name: row.genreName });
      genreMap.set(row.movieId, list);
    }

    const avgRows = await db
      .select({
        movieId: ratings.movieId,
        avg: sql<number>`avg(${ratings.ratingValue})::float`,
        cnt: sql<number>`count(*)::int`,
      })
      .from(ratings)
      .where(inArray(ratings.movieId, ids))
      .groupBy(ratings.movieId);

    const avgMap = new Map(avgRows.map((r) => [r.movieId, { avg: Number(r.avg.toFixed(1)), cnt: r.cnt }]));

    const watchlistMap = new Map<number, string>();
    const favSet = new Set<number>();
    const watchedSet = new Set<number>();
    const userRatingMap = new Map<number, number>();

    if (userId) {
      const [wlRows, favRows, whRows, urRows] = await Promise.all([
        db
          .select({ movieId: watchlist.movieId, status: watchlist.status })
          .from(watchlist)
          .where(and(eq(watchlist.userId, userId), inArray(watchlist.movieId, ids))),
        db
          .select({ movieId: favourites.movieId })
          .from(favourites)
          .where(and(eq(favourites.userId, userId), inArray(favourites.movieId, ids))),
        db
          .select({ movieId: watchHistory.movieId })
          .from(watchHistory)
          .where(and(eq(watchHistory.userId, userId), inArray(watchHistory.movieId, ids))),
        db
          .select({ movieId: ratings.movieId, ratingValue: ratings.ratingValue })
          .from(ratings)
          .where(and(eq(ratings.userId, userId), inArray(ratings.movieId, ids))),
      ]);

      for (const r of wlRows) watchlistMap.set(r.movieId, r.status);
      for (const r of favRows) favSet.add(r.movieId);
      for (const r of whRows) watchedSet.add(r.movieId);
      for (const r of urRows) userRatingMap.set(r.movieId, r.ratingValue);
    }

    return movieRows.map((m) => {
      let parsedCast: Array<{ name: string; character: string }> = [];
      try {
        const raw = JSON.parse(m.castList);
        if (Array.isArray(raw)) parsedCast = raw;
      } catch {
        parsedCast = [];
      }

      const stats = avgMap.get(m.id);
      return {
        id: m.id,
        tmdbId: m.tmdbId,
        title: m.title,
        overview: m.overview,
        releaseDate: m.releaseDate,
        releaseYear: m.releaseDate ? m.releaseDate.slice(0, 4) : 'TBA',
        posterPath: m.posterPath,
        backdropPath: m.backdropPath,
        rating: Number(m.rating.toFixed(1)),
        voteCount: m.voteCount,
        popularity: Number(m.popularity.toFixed(1)),
        runtime: m.runtime,
        director: m.director,
        cast: parsedCast,
        trailerUrl: m.trailerUrl,
        category: m.category,
        paletteAccent: m.paletteAccent,
        genres: genreMap.get(m.id) ?? [],
        inWatchlist: watchlistMap.has(m.id),
        watchlistStatus: watchlistMap.get(m.id) ?? null,
        isFavourite: favSet.has(m.id),
        isWatched: watchedSet.has(m.id),
        userRating: userRatingMap.get(m.id) ?? null,
        avgUserRating: stats?.avg ?? null,
        userReviewCount: stats?.cnt ?? 0,
      };
    });
  } catch (error) {
    console.error('Failed to enrich movies:', error);
    throw new Error('Failed to load movie metadata.', { cause: error });
  }
}

export async function getUserDashboardStats(userId: number) {
  try {
    await ensureCatalogSeeded();
    const [
      watchedCountRes,
      wlCountRes,
      favCountRes,
      reviewCountRes,
      prefRows,
      recentWatchedRows,
      recentRatedRows,
      allUserRatings,
      allUserHistory,
    ] = await Promise.all([
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(watchHistory)
        .where(eq(watchHistory.userId, userId)),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(watchlist)
        .where(and(eq(watchlist.userId, userId), eq(watchlist.status, 'planned'))),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(favourites)
        .where(eq(favourites.userId, userId)),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(ratings)
        .where(eq(ratings.userId, userId)),
      db
        .select({ id: genres.id, name: genres.name })
        .from(userPreferences)
        .innerJoin(genres, eq(userPreferences.genreId, genres.id))
        .where(eq(userPreferences.userId, userId)),
      db
        .select({
          movie: movies,
          watchedAt: watchHistory.watchedAt,
        })
        .from(watchHistory)
        .innerJoin(movies, eq(watchHistory.movieId, movies.id))
        .where(eq(watchHistory.userId, userId))
        .orderBy(desc(watchHistory.watchedAt))
        .limit(6),
      db
        .select({
          ratingId: ratings.id,
          ratingValue: ratings.ratingValue,
          review: ratings.review,
          updatedAt: ratings.updatedAt,
          movie: movies,
        })
        .from(ratings)
        .innerJoin(movies, eq(ratings.movieId, movies.id))
        .where(eq(ratings.userId, userId))
        .orderBy(desc(ratings.updatedAt))
        .limit(6),
      db
        .select({
          ratingValue: ratings.ratingValue,
          movieId: ratings.movieId,
        })
        .from(ratings)
        .where(eq(ratings.userId, userId)),
      db
        .select({
          watchedAt: watchHistory.watchedAt,
          movieId: watchHistory.movieId,
        })
        .from(watchHistory)
        .where(eq(watchHistory.userId, userId)),
    ]);

    // Build rating distribution (1 to 5 stars)
    const distCounts = new Map<number, number>([
      [1, 0],
      [2, 0],
      [3, 0],
      [4, 0],
      [5, 0],
    ]);
    for (const r of allUserRatings) {
      distCounts.set(r.ratingValue, (distCounts.get(r.ratingValue) ?? 0) + 1);
    }
    const ratingDistribution = [1, 2, 3, 4, 5].map((star) => ({
      rating: `${star} Star${star > 1 ? 's' : ''}`,
      count: distCounts.get(star) ?? 0,
    }));

    // Build genre affinity chart from preferences + watched + rated movies
    const genreScores = new Map<string, number>();
    for (const pref of prefRows) {
      genreScores.set(pref.name, (genreScores.get(pref.name) ?? 0) + 3);
    }

    const engagedMovieIds = Array.from(
      new Set([
        ...allUserRatings.map((r) => r.movieId),
        ...allUserHistory.map((h) => h.movieId),
      ]),
    );
    if (engagedMovieIds.length > 0) {
      const mgRows = await db
        .select({ movieId: movieGenres.movieId, name: genres.name })
        .from(movieGenres)
        .innerJoin(genres, eq(movieGenres.genreId, genres.id))
        .where(inArray(movieGenres.movieId, engagedMovieIds));

      const ratingByMovie = new Map(allUserRatings.map((r) => [r.movieId, r.ratingValue]));
      for (const mg of mgRows) {
        const bonus = ratingByMovie.has(mg.movieId) ? ratingByMovie.get(mg.movieId)! : 1.5;
        genreScores.set(mg.name, (genreScores.get(mg.name) ?? 0) + bonus);
      }
    }

    const genrePreferencesChart = Array.from(genreScores.entries())
      .map(([genre, score]) => ({ genre, score: Number(score.toFixed(1)) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 8);

    // Build monthly watched movies chart (last 6 months)
    const now = new Date();
    const months: Array<{ key: string; label: string; count: number }> = [];
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleString('en-US', { month: 'short' });
      months.push({ key, label, count: 0 });
    }
    const monthMap = new Map(months.map((m) => [m.key, m]));
    for (const h of allUserHistory) {
      const d = new Date(h.watchedAt);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const slot = monthMap.get(key);
      if (slot) slot.count += 1;
    }

    const enrichedWatched = await enrichMovies(
      recentWatchedRows.map((r) => r.movie),
      userId,
    );
    const enrichedRated = await enrichMovies(
      recentRatedRows.map((r) => r.movie),
      userId,
    );

    return {
      totals: {
        watched: watchedCountRes[0]?.count ?? 0,
        watchlist: wlCountRes[0]?.count ?? 0,
        favourites: favCountRes[0]?.count ?? 0,
        reviews: reviewCountRes[0]?.count ?? 0,
      },
      favouriteGenres: prefRows,
      genrePreferencesChart,
      ratingDistribution,
      monthlyWatched: months.map(({ label, count }) => ({ month: label, count })),
      recentlyWatched: enrichedWatched.map((m, idx) => ({
        ...m,
        watchedAt: recentWatchedRows[idx]?.watchedAt,
      })),
      recentlyRated: enrichedRated.map((m, idx) => ({
        ...m,
        ratingId: recentRatedRows[idx]?.ratingId,
        ratingValue: recentRatedRows[idx]?.ratingValue,
        review: recentRatedRows[idx]?.review,
        updatedAt: recentRatedRows[idx]?.updatedAt,
      })),
    };
  } catch (error) {
    console.error('Failed to compute dashboard stats:', error);
    throw new Error('Failed to load dashboard statistics.', { cause: error });
  }
}
