import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  favourites,
  genres,
  movieGenres,
  movies,
  ratings,
  userPreferences,
  watchHistory,
} from '../db/schema.ts';
import { enrichMovies, ensureCatalogSeeded, type MovieDTO } from '../db/queries.ts';

export interface ScoreBreakdown {
  genreMatch: number; // 0..100
  ratingPreference: number; // 0..100
  popularityScore: number; // 0..100
  recencyScore: number; // 0..100
  totalScore: number; // 0..100 weighted final score
}

export interface RecommendedMovieDTO extends MovieDTO {
  recommendationScore: number;
  scoreBreakdown: ScoreBreakdown;
  reason: string;
}

const CURRENT_YEAR = new Date().getFullYear();

function computeRecencyScore(releaseDate: string): number {
  const year = Number(releaseDate.slice(0, 4));
  if (!Number.isFinite(year) || year < 1950) return 50;
  const age = Math.max(0, CURRENT_YEAR - year);
  // Smooth decay from 100 (current/upcoming) down to a floor of 35 for timeless classics
  return Math.round(Math.max(35, 100 - age * 2.5));
}

/**
 * Generates transparent, personalized movie recommendations using:
 *   Recommendation Score =
 *     (Genre Match × 0.45) +
 *     (User Rating Preference × 0.25) +
 *     (Popularity Score × 0.15) +
 *     (Recency Score × 0.15)
 *
 * Excludes movies already watched or rated by the user.
 */
export async function getPersonalizedRecommendations(
  userId: number,
  limit = 12,
): Promise<{
  isColdStart: boolean;
  weights: { genreMatch: number; ratingPreference: number; popularity: number; recency: number };
  recommendations: RecommendedMovieDTO[];
}> {
  await ensureCatalogSeeded();

  const [allMovies, allMG, allGenres, prefRows, userRatingsRows, userHistoryRows, userFavRows] =
    await Promise.all([
      db.select().from(movies),
      db.select().from(movieGenres),
      db.select().from(genres),
      db.select().from(userPreferences).where(eq(userPreferences.userId, userId)),
      db.select().from(ratings).where(eq(ratings.userId, userId)),
      db.select().from(watchHistory).where(eq(watchHistory.userId, userId)),
      db.select().from(favourites).where(eq(favourites.userId, userId)),
    ]);

  const genreNameById = new Map(allGenres.map((g) => [g.id, g.name]));
  const movieGenreIdsMap = new Map<number, number[]>();
  for (const row of allMG) {
    const list = movieGenreIdsMap.get(row.movieId) ?? [];
    list.push(row.genreId);
    movieGenreIdsMap.set(row.movieId, list);
  }

  const preferredGenreIds = new Set(prefRows.map((p) => p.genreId));
  const excludedMovieIds = new Set<number>([
    ...userHistoryRows.map((h) => h.movieId),
    ...userRatingsRows.map((r) => r.movieId),
  ]);

  // Compute rating-derived genre affinity (positive for 4-5, moderate for 3, negative for 1-2)
  const genreAffinity = new Map<number, number>();
  for (const r of userRatingsRows) {
    let delta = 0;
    if (r.ratingValue === 5) delta = 2.0;
    else if (r.ratingValue === 4) delta = 1.2;
    else if (r.ratingValue === 3) delta = 0.3;
    else if (r.ratingValue === 2) delta = -0.8;
    else if (r.ratingValue === 1) delta = -1.5;

    for (const gid of movieGenreIdsMap.get(r.movieId) ?? []) {
      genreAffinity.set(gid, (genreAffinity.get(gid) ?? 0) + delta);
    }
  }

  // Also treat favourites as strong positive taste signal
  for (const fav of userFavRows) {
    for (const gid of movieGenreIdsMap.get(fav.movieId) ?? []) {
      genreAffinity.set(gid, (genreAffinity.get(gid) ?? 0) + 1.0);
    }
  }

  // Normalize popularity across the catalog
  const maxPopularity = Math.max(1, ...allMovies.map((m) => m.popularity));
  const maxAbsAffinity = Math.max(
    1,
    ...Array.from(genreAffinity.values()).map((v) => Math.abs(v)),
  );

  const isColdStart = userRatingsRows.length === 0 && userFavRows.length === 0;
  const candidateRows = allMovies.filter((m) => !excludedMovieIds.has(m.id));
  const pool = candidateRows.length > 0 ? candidateRows : allMovies;

  const scored = pool.map((m) => {
    const gIds = movieGenreIdsMap.get(m.id) ?? [];

    // 1. Genre Match Score (0..100)
    const matchedPrefNames = gIds
      .filter((gid) => preferredGenreIds.has(gid))
      .map((gid) => genreNameById.get(gid))
      .filter((name): name is string => Boolean(name));

    let genreMatch = 50; // Neutral baseline when user hasn't picked preferences yet
    if (preferredGenreIds.size > 0 && gIds.length > 0) {
      const overlapRatio = matchedPrefNames.length / Math.min(gIds.length, 3);
      genreMatch = Math.round(Math.min(100, 15 + overlapRatio * 85));
    } else if (preferredGenreIds.size === 0) {
      genreMatch = Math.round(Math.min(100, (m.rating / 10) * 100));
    }

    // 2. User Rating Preference Score (0..100)
    let ratingPreference = Math.round(Math.min(100, (m.rating / 10) * 100));
    let topAffinityGenre: string | null = null;
    if (!isColdStart && gIds.length > 0) {
      let sum = 0;
      let bestVal = -Infinity;
      for (const gid of gIds) {
        const aff = genreAffinity.get(gid) ?? 0;
        sum += aff;
        if (aff > bestVal && aff > 0) {
          bestVal = aff;
          topAffinityGenre = genreNameById.get(gid) ?? null;
        }
      }
      const avgAffinity = sum / gIds.length;
      // Map [-maxAbsAffinity, +maxAbsAffinity] into [10, 100] blended with global film rating
      const normalizedAffinity = 55 + (avgAffinity / maxAbsAffinity) * 45;
      ratingPreference = Math.round(
        Math.max(10, Math.min(100, normalizedAffinity * 0.75 + (m.rating / 10) * 100 * 0.25)),
      );
    }

    // 3. Popularity Score (0..100)
    const popularityScore = Math.round(
      Math.min(100, (m.popularity / maxPopularity) * 70 + (m.rating / 10) * 30),
    );

    // 4. Recency Score (0..100)
    const recencyScore = computeRecencyScore(m.releaseDate);

    // Weighted formula
    const totalScore = Number(
      (
        genreMatch * 0.45 +
        ratingPreference * 0.25 +
        popularityScore * 0.15 +
        recencyScore * 0.15
      ).toFixed(1),
    );

    // Human-readable recommendation explanation
    let reason = `Highly rated pick (${m.rating.toFixed(1)}/10) across popular cinema.`;
    if (matchedPrefNames.length >= 2) {
      reason = `Matches your favourite genres: ${matchedPrefNames.slice(0, 2).join(' & ')}.`;
    } else if (matchedPrefNames.length === 1 && topAffinityGenre) {
      reason = `Because you like ${matchedPrefNames[0]} and rated ${topAffinityGenre} movies highly.`;
    } else if (matchedPrefNames.length === 1) {
      reason = `Recommended because you like ${matchedPrefNames[0]} movies.`;
    } else if (topAffinityGenre) {
      reason = `Similar to ${topAffinityGenre} movies you rated or favourited.`;
    }

    return {
      movie: m,
      recommendationScore: totalScore,
      scoreBreakdown: {
        genreMatch,
        ratingPreference,
        popularityScore,
        recencyScore,
        totalScore,
      },
      reason,
    };
  });

  scored.sort((a, b) => b.recommendationScore - a.recommendationScore);
  const top = scored.slice(0, limit);
  const enriched = await enrichMovies(
    top.map((item) => item.movie),
    userId,
  );

  return {
    isColdStart,
    weights: {
      genreMatch: 0.45,
      ratingPreference: 0.25,
      popularity: 0.15,
      recency: 0.15,
    },
    recommendations: enriched.map((movie, idx) => ({
      ...movie,
      recommendationScore: top[idx]!.recommendationScore,
      scoreBreakdown: top[idx]!.scoreBreakdown,
      reason: top[idx]!.reason,
    })),
  };
}

/**
 * Returns similar movies based on Jaccard genre overlap + rating and era proximity.
 */
export async function getSimilarMovies(
  movieId: number,
  userId?: number,
  limit = 6,
): Promise<MovieDTO[]> {
  await ensureCatalogSeeded();
  const [allMovies, allMG] = await Promise.all([db.select().from(movies), db.select().from(movieGenres)]);

  const target = allMovies.find((m) => m.id === movieId);
  if (!target) return [];

  const genreMap = new Map<number, Set<number>>();
  for (const row of allMG) {
    const set = genreMap.get(row.movieId) ?? new Set<number>();
    set.add(row.genreId);
    genreMap.set(row.movieId, set);
  }

  const targetGenres = genreMap.get(movieId) ?? new Set<number>();
  const targetYear = Number(target.releaseDate.slice(0, 4)) || CURRENT_YEAR;

  const ranked = allMovies
    .filter((m) => m.id !== movieId)
    .map((m) => {
      const mGenres = genreMap.get(m.id) ?? new Set<number>();
      let intersection = 0;
      for (const gid of mGenres) {
        if (targetGenres.has(gid)) intersection += 1;
      }
      const union = new Set([...targetGenres, ...mGenres]).size || 1;
      const jaccard = intersection / union;

      const ratingSim = Math.max(0, 1 - Math.abs(m.rating - target.rating) / 10);
      const year = Number(m.releaseDate.slice(0, 4)) || targetYear;
      const eraSim = Math.max(0, 1 - Math.abs(year - targetYear) / 40);

      const similarity = jaccard * 0.65 + ratingSim * 0.2 + eraSim * 0.15;
      return { movie: m, similarity };
    })
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, limit);

  return enrichMovies(
    ranked.map((r) => r.movie),
    userId,
  );
}
