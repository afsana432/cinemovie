import { eq, inArray } from 'drizzle-orm';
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
import {
  fetchPythonRecommendations,
  fetchPythonSimilarMovies,
} from './mlClientService.ts';

export interface ScoreBreakdown {
  contentSimilarity: number; // 0..100 (weight 0.35)
  genrePreference: number; // 0..100 (weight 0.25)
  collaborativeFiltering: number; // 0..100 (weight 0.20)
  popularityScore: number; // 0..100 (weight 0.10)
  recencyScore: number; // 0..100 (weight 0.10)
  totalScore: number; // 0..100 weighted final score
}

export interface HybridWeights {
  contentSimilarity: number;
  genrePreference: number;
  collaborativeFiltering: number;
  popularity: number;
  recency: number;
}

export const HYBRID_WEIGHTS: HybridWeights = {
  contentSimilarity: 0.35,
  genrePreference: 0.25,
  collaborativeFiltering: 0.20,
  popularity: 0.10,
  recency: 0.10,
};

export interface RecommendedMovieDTO extends MovieDTO {
  recommendationScore: number;
  scoreBreakdown: ScoreBreakdown;
  reason: string;
}

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'of', 'to', 'in', 'on', 'for', 'with', 'as', 'by', 'at', 'is', 'are',
  'was', 'were', 'be', 'been', 'from', 'that', 'this', 'his', 'her', 'their', 'its', 'into', 'who',
  'when', 'after', 'while', 'over', 'they', 'them', 'he', 'she', 'it', 'must', 'will', 'only',
]);

const CURRENT_YEAR = new Date().getFullYear();

function tokenizeText(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((tok) => tok.length > 1 && !STOP_WORDS.has(tok));
}

function buildFeatureSoup(
  movie: typeof movies.$inferSelect,
  genreNames: string[],
): string {
  const collapse = (val: string) => val.toLowerCase().replace(/[^a-z0-9]/g, '');
  let castTokens = '';
  try {
    const parsed = JSON.parse(movie.castList);
    if (Array.isArray(parsed)) {
      castTokens = parsed
        .slice(0, 5)
        .map((c) => (c?.name ? collapse(String(c.name)) : ''))
        .filter(Boolean)
        .join(' ');
    }
  } catch {
    castTokens = '';
  }

  const gTokens = genreNames.map(collapse).filter(Boolean).join(' ');
  const dirToken = movie.director ? collapse(movie.director) : '';
  return [
    movie.title,
    movie.title,
    gTokens,
    gTokens,
    gTokens,
    dirToken,
    dirToken,
    castTokens,
    movie.overview,
  ]
    .filter(Boolean)
    .join(' ');
}

/**
 * Computes real TF-IDF sparse vectors in TypeScript matching python_ml/app/models/content_model.py.
 */
function buildTfidfVectors(docs: string[]): Map<number, number>[] {
  const tokenized = docs.map(tokenizeText);
  const docCount = docs.length || 1;
  const df = new Map<string, number>();

  for (const tokens of tokenized) {
    for (const term of new Set(tokens)) {
      df.set(term, (df.get(term) ?? 0) + 1);
    }
  }

  const vocab = new Map<string, number>();
  let idx = 0;
  for (const term of df.keys()) {
    vocab.set(term, idx);
    idx += 1;
  }

  return tokenized.map((tokens) => {
    const strTf = new Map<string, number>();
    for (const term of tokens) {
      strTf.set(term, (strTf.get(term) ?? 0) + 1);
    }

    const vec = new Map<number, number>();
    let normSq = 0;
    for (const [term, count] of strTf.entries()) {
      const termIdx = vocab.get(term)!;
      const idf = Math.log((1 + docCount) / (1 + (df.get(term) ?? 0))) + 1;
      const weight = (1 + Math.log(count)) * idf;
      vec.set(termIdx, weight);
      normSq += weight * weight;
    }

    const norm = Math.sqrt(normSq) || 1;
    for (const [k, v] of vec.entries()) {
      vec.set(k, v / norm);
    }
    return vec;
  });
}

function cosineSimilarity(a: Map<number, number>, b: Map<number, number>): number {
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  let dot = 0;
  for (const [k, v] of small.entries()) {
    const bv = large.get(k);
    if (bv !== undefined) dot += v * bv;
  }
  return Math.max(0, Math.min(1, dot));
}

function computeRecencyScore(releaseDate: string): number {
  const year = Number(releaseDate.slice(0, 4));
  if (!Number.isFinite(year) || year < 1920) return 0.5;
  const age = Math.max(0, CURRENT_YEAR - year);
  return Math.max(0.35, 1.0 - age * 0.025);
}

/**
 * Mean-centered User-User Cosine Similarity Collaborative Filtering predictions.
 */
function computeCollaborativePredictions(
  targetUserId: number,
  allRatings: Array<{ userId: number; movieId: number; ratingValue: number }>,
): Map<number, number> {
  const byUser = new Map<number, Map<number, number>>();
  for (const r of allRatings) {
    const map = byUser.get(r.userId) ?? new Map<number, number>();
    map.set(r.movieId, r.ratingValue);
    byUser.set(r.userId, map);
  }

  const targetRatings = byUser.get(targetUserId);
  if (!targetRatings || byUser.size < 2) return new Map();

  const userMeans = new Map<number, number>();
  for (const [uid, map] of byUser.entries()) {
    const vals = Array.from(map.values());
    userMeans.set(uid, vals.reduce((a, b) => a + b, 0) / vals.length);
  }

  const targetMean = userMeans.get(targetUserId) ?? 3.0;
  const similarities: Array<{ peerId: number; sim: number }> = [];

  for (const [peerId, peerMap] of byUser.entries()) {
    if (peerId === targetUserId) continue;
    const peerMean = userMeans.get(peerId) ?? 3.0;
    let dot = 0;
    let normA = 0;
    let normB = 0;
    for (const [mid, rA] of targetRatings.entries()) {
      const rB = peerMap.get(mid);
      if (rB !== undefined) {
        const cA = rA - targetMean;
        const cB = rB - peerMean;
        dot += cA * cB;
        normA += cA * cA;
        normB += cB * cB;
      }
    }
    const denom = Math.sqrt(normA) * Math.sqrt(normB);
    if (denom > 1e-6) {
      const sim = dot / denom;
      if (sim > 0) similarities.push({ peerId, sim });
    }
  }

  if (similarities.length === 0) return new Map();
  similarities.sort((a, b) => b.sim - a.sim);
  const topPeers = similarities.slice(0, 10);

  const candidateMovieIds = new Set<number>();
  for (const p of topPeers) {
    for (const mid of byUser.get(p.peerId)!.keys()) {
      if (!targetRatings.has(mid)) candidateMovieIds.add(mid);
    }
  }

  const preds = new Map<number, number>();
  for (const mid of candidateMovieIds) {
    let weighted = 0;
    let simSum = 0;
    for (const p of topPeers) {
      const peerRating = byUser.get(p.peerId)?.get(mid);
      if (peerRating !== undefined) {
        const peerMean = userMeans.get(p.peerId) ?? 3.0;
        weighted += p.sim * (peerRating - peerMean);
        simSum += Math.abs(p.sim);
      }
    }
    if (simSum > 1e-6) {
      const stars = Math.max(1, Math.min(5, targetMean + weighted / simSum));
      preds.set(mid, (stars - 1) / 4);
    }
  }

  return preds;
}

/**
 * Generates personalized hybrid movie recommendations.
 * Delegates to the Python FastAPI ML microservice when PYTHON_ML_URL is configured and reachable;
 * otherwise executes the exact same TF-IDF + Cosine + CF + Genre + Pop + Recency formula in-process.
 */
export async function getPersonalizedRecommendations(
  userId: number,
  limit = 12,
): Promise<{
  engine: string;
  isColdStart: boolean;
  weights: HybridWeights;
  recommendations: RecommendedMovieDTO[];
}> {
  await ensureCatalogSeeded();

  // 1. Try external Python FastAPI ML service first when configured
  const pythonRes = await fetchPythonRecommendations(userId, limit);
  if (pythonRes && pythonRes.recommendations.length > 0) {
    const ids = pythonRes.recommendations.map((r) => r.movie_id);
    const dbRows = await db.select().from(movies).where(inArray(movies.id, ids));
    const enrichedList = await enrichMovies(dbRows, userId);
    const byId = new Map(enrichedList.map((m) => [m.id, m]));

    const hydrated: RecommendedMovieDTO[] = [];
    for (const item of pythonRes.recommendations) {
      const movie = byId.get(item.movie_id);
      if (!movie) continue;
      hydrated.push({
        ...movie,
        recommendationScore: item.score_percent,
        scoreBreakdown: {
          contentSimilarity: item.breakdown.content_similarity,
          genrePreference: item.breakdown.genre_preference,
          collaborativeFiltering: item.breakdown.collaborative_filtering,
          popularityScore: item.breakdown.popularity,
          recencyScore: item.breakdown.recency,
          totalScore: item.breakdown.total_score,
        },
        reason: item.reason,
      });
    }

    if (hydrated.length > 0) {
      return {
        engine: pythonRes.engine,
        isColdStart: pythonRes.is_cold_start,
        weights: HYBRID_WEIGHTS,
        recommendations: hydrated,
      };
    }
  }

  // 2. Full Hybrid TF-IDF + Cosine Similarity + Collaborative Filtering fallback (in-process)
  const [
    allMovies,
    allMG,
    allGenres,
    prefRows,
    allRatingsRows,
    userHistoryRows,
    userFavRows,
  ] = await Promise.all([
    db.select().from(movies),
    db.select().from(movieGenres),
    db.select().from(genres),
    db.select().from(userPreferences).where(eq(userPreferences.userId, userId)),
    db.select().from(ratings),
    db.select().from(watchHistory).where(eq(watchHistory.userId, userId)),
    db.select().from(favourites).where(eq(favourites.userId, userId)),
  ]);

  const userRatingsRows = allRatingsRows.filter((r) => r.userId === userId);
  const genreNameById = new Map(allGenres.map((g) => [g.id, g.name]));
  const movieGenreNamesMap = new Map<number, string[]>();
  const movieGenreIdsMap = new Map<number, number[]>();

  for (const row of allMG) {
    const idList = movieGenreIdsMap.get(row.movieId) ?? [];
    idList.push(row.genreId);
    movieGenreIdsMap.set(row.movieId, idList);

    const name = genreNameById.get(row.genreId);
    if (name) {
      const nameList = movieGenreNamesMap.get(row.movieId) ?? [];
      nameList.push(name);
      movieGenreNamesMap.set(row.movieId, nameList);
    }
  }

  // Build TF-IDF vectors over movie title, genres, director, cast, and overview
  const soups = allMovies.map((m) => buildFeatureSoup(m, movieGenreNamesMap.get(m.id) ?? []));
  const tfidfVectors = buildTfidfVectors(soups);
  const indexByMovieId = new Map(allMovies.map((m, i) => [m.id, i]));
  const movieById = new Map(allMovies.map((m) => [m.id, m]));

  const preferredGenreIds = new Set(prefRows.map((p) => p.genreId));
  const excludedMovieIds = new Set<number>([
    ...userHistoryRows.map((h) => h.movieId),
    ...userRatingsRows.map((r) => r.movieId),
  ]);

  // Positive seed weights for TF-IDF profile similarity & rating-derived genre affinity
  const positiveSeeds: Array<{ movieId: number; weight: number }> = [];
  const genreAffinity = new Map<number, number>();
  for (const r of userRatingsRows) {
    let delta = 0;
    if (r.ratingValue === 5) {
      delta = 2.0;
      positiveSeeds.push({ movieId: r.movieId, weight: 1.5 });
    } else if (r.ratingValue === 4) {
      delta = 1.2;
      positiveSeeds.push({ movieId: r.movieId, weight: 1.0 });
    } else if (r.ratingValue === 3) {
      delta = 0.3;
    } else if (r.ratingValue === 2) {
      delta = -0.8;
    } else if (r.ratingValue === 1) {
      delta = -1.5;
    }

    for (const gid of movieGenreIdsMap.get(r.movieId) ?? []) {
      genreAffinity.set(gid, (genreAffinity.get(gid) ?? 0) + delta);
    }
  }

  for (const fav of userFavRows) {
    if (!positiveSeeds.some((s) => s.movieId === fav.movieId)) {
      positiveSeeds.push({ movieId: fav.movieId, weight: 1.25 });
    }
    for (const gid of movieGenreIdsMap.get(fav.movieId) ?? []) {
      genreAffinity.set(gid, (genreAffinity.get(gid) ?? 0) + 1.0);
    }
  }

  const cfPredictions = computeCollaborativePredictions(userId, allRatingsRows);
  const hasCf = cfPredictions.size > 0;

  const popValues = allMovies.map((m) => m.popularity);
  const minPop = Math.min(...popValues, 0);
  const maxPop = Math.max(...popValues, 1);
  const maxAbsAffinity = Math.max(1, ...Array.from(genreAffinity.values()).map((v) => Math.abs(v)));

  const isColdStart = userRatingsRows.length === 0 && userFavRows.length === 0;
  const candidateRows = allMovies.filter((m) => !excludedMovieIds.has(m.id));
  const pool = candidateRows.length > 0 ? candidateRows : allMovies;

  const totalSeedWeight = positiveSeeds.reduce((acc, s) => acc + s.weight, 0) || 1;

  const scored = pool.map((m) => {
    const gIds = movieGenreIdsMap.get(m.id) ?? [];
    const matchedPrefNames = gIds
      .filter((gid) => preferredGenreIds.has(gid))
      .map((gid) => genreNameById.get(gid))
      .filter((name): name is string => Boolean(name));

    // 1. Genre Preference (0..1)
    let prefScore = Math.min(1, Math.max(0.2, m.rating / 10));
    if (preferredGenreIds.size > 0 && gIds.length > 0) {
      const overlapRatio = matchedPrefNames.length / Math.min(gIds.length, 3);
      prefScore = Math.min(1, 0.15 + overlapRatio * 0.85);
    }

    let topAffinityGenre: string | null = null;
    let genreScore = prefScore;
    if (!isColdStart && gIds.length > 0 && genreAffinity.size > 0) {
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
      const avgAff = sum / gIds.length;
      const learned = Math.max(0.05, Math.min(1, 0.5 + (avgAff / maxAbsAffinity) * 0.5));
      genreScore = prefScore * 0.55 + learned * 0.45;
    }

    // 2. Content Similarity (0..1) from TF-IDF cosine vectors
    let contentScore = Math.min(1, genreScore * 0.75 + (m.rating / 10) * 0.25);
    let closestSeedTitle: string | null = null;
    const targetIdx = indexByMovieId.get(m.id);
    if (positiveSeeds.length > 0 && targetIdx !== undefined) {
      const targetVec = tfidfVectors[targetIdx]!;
      let weightedSum = 0;
      let bestSim = -1;
      for (const seed of positiveSeeds) {
        const seedIdx = indexByMovieId.get(seed.movieId);
        if (seedIdx === undefined) continue;
        const sim = cosineSimilarity(targetVec, tfidfVectors[seedIdx]!);
        weightedSum += sim * seed.weight;
        if (sim > bestSim) {
          bestSim = sim;
          closestSeedTitle = movieById.get(seed.movieId)?.title ?? null;
        }
      }
      const avgSim = weightedSum / totalSeedWeight;
      contentScore = Math.min(1, avgSim * 1.65);
    }

    // 3. Collaborative Filtering (0..1)
    const cfPred = cfPredictions.get(m.id);
    const cfScore = cfPred !== undefined ? cfPred : Math.min(1, genreScore * 0.5 + (m.rating / 10) * 0.5);

    // 4. Popularity & 5. Recency (0..1)
    const popNorm = maxPop - minPop > 1e-6 ? (m.popularity - minPop) / (maxPop - minPop) : 0.5;
    const popScore = Math.min(1, (0.1 + 0.9 * popNorm) * 0.65 + (m.rating / 10) * 0.35);
    const recencyScore = computeRecencyScore(m.releaseDate);

    // Final Weighted Hybrid Score
    const total = Math.max(
      0,
      Math.min(
        1,
        contentScore * HYBRID_WEIGHTS.contentSimilarity +
          genreScore * HYBRID_WEIGHTS.genrePreference +
          cfScore * HYBRID_WEIGHTS.collaborativeFiltering +
          popScore * HYBRID_WEIGHTS.popularity +
          recencyScore * HYBRID_WEIGHTS.recency,
      ),
    );

    let reason = `Critically acclaimed pick (${m.rating.toFixed(1)}/10) matching popular discovery trends.`;
    if (contentScore >= 0.45 && closestSeedTitle) {
      reason = `Similar in themes and cast to ${closestSeedTitle}.`;
    } else if (matchedPrefNames.length >= 2) {
      reason = `Matches your favourite genres: ${matchedPrefNames[0]} & ${matchedPrefNames[1]}.`;
    } else if (hasCf && cfPred !== undefined && cfPred >= 0.65) {
      reason = 'Highly rated by viewers with similar taste patterns.';
    } else if (matchedPrefNames.length === 1 && topAffinityGenre) {
      reason = `Matches ${matchedPrefNames[0]} and your positive ratings in ${topAffinityGenre}.`;
    } else if (matchedPrefNames.length === 1) {
      reason = `Matches your favourite ${matchedPrefNames[0]} genre.`;
    } else if (topAffinityGenre) {
      reason = `Aligned with ${topAffinityGenre} movies you rated highly.`;
    }

    return {
      movie: m,
      recommendationScore: Number((total * 100).toFixed(1)),
      scoreBreakdown: {
        contentSimilarity: Number((contentScore * 100).toFixed(1)),
        genrePreference: Number((genreScore * 100).toFixed(1)),
        collaborativeFiltering: Number((cfScore * 100).toFixed(1)),
        popularityScore: Number((popScore * 100).toFixed(1)),
        recencyScore: Number((recencyScore * 100).toFixed(1)),
        totalScore: Number((total * 100).toFixed(1)),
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
    engine: 'hybrid_tfidf_cf',
    isColdStart,
    weights: HYBRID_WEIGHTS,
    recommendations: enriched.map((movie, idx) => ({
      ...movie,
      recommendationScore: top[idx]!.recommendationScore,
      scoreBreakdown: top[idx]!.scoreBreakdown,
      reason: top[idx]!.reason,
    })),
  };
}

/**
 * Finds similar movies using Python FastAPI TF-IDF service when configured,
 * otherwise runs in-process TF-IDF cosine similarity over PostgreSQL movie metadata.
 */
export async function getSimilarMovies(
  movieId: number,
  userId?: number,
  limit = 6,
): Promise<MovieDTO[]> {
  await ensureCatalogSeeded();

  const pythonSimilar = await fetchPythonSimilarMovies(movieId, limit);
  if (pythonSimilar && pythonSimilar.similar_movies.length > 0) {
    const ids = pythonSimilar.similar_movies
      .map((s) => s.movie_id)
      .filter((id) => id !== movieId);
    if (ids.length > 0) {
      const rows = await db.select().from(movies).where(inArray(movies.id, ids));
      const enriched = await enrichMovies(rows, userId);
      const map = new Map(enriched.map((m) => [m.id, m]));
      const ordered = ids.map((id) => map.get(id)).filter((m): m is MovieDTO => Boolean(m));
      if (ordered.length > 0) return ordered;
    }
  }

  const [allMovies, allMG, allGenres] = await Promise.all([
    db.select().from(movies),
    db.select().from(movieGenres),
    db.select().from(genres),
  ]);

  const targetIndex = allMovies.findIndex((m) => m.id === movieId);
  if (targetIndex < 0) return [];

  const genreNameById = new Map(allGenres.map((g) => [g.id, g.name]));
  const movieGenreNamesMap = new Map<number, string[]>();
  for (const row of allMG) {
    const name = genreNameById.get(row.genreId);
    if (!name) continue;
    const list = movieGenreNamesMap.get(row.movieId) ?? [];
    list.push(name);
    movieGenreNamesMap.set(row.movieId, list);
  }

  const soups = allMovies.map((m) => buildFeatureSoup(m, movieGenreNamesMap.get(m.id) ?? []));
  const vectors = buildTfidfVectors(soups);
  const targetVec = vectors[targetIndex]!;

  const ranked = allMovies
    .map((m, i) => ({
      movie: m,
      sim: i === targetIndex ? -1 : cosineSimilarity(targetVec, vectors[i]!),
    }))
    .filter((entry) => entry.movie.id !== movieId)
    .sort((a, b) => b.sim - a.sim)
    .slice(0, limit);

  return enrichMovies(
    ranked.map((r) => r.movie),
    userId,
  );
}
