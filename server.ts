import dotenv from 'dotenv';
dotenv.config();

import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'path';
import { and, desc, eq, ilike, inArray, or } from 'drizzle-orm';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import { db } from './src/db/index.ts';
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
} from './src/db/schema.ts';
import {
  enrichMovies,
  ensureCatalogSeeded,
  getAllGenres,
  getOrCreateUser,
  getUserDashboardStats,
} from './src/db/queries.ts';
import { optionalAuth, requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  getPersonalizedRecommendations,
  getSimilarMovies,
} from './src/services/recommendationService.ts';
import {
  isTmdbConfigured,
  searchTmdbAndSync,
  syncCategoryFromTmdb,
  syncMovieDetailsFromTmdb,
} from './src/services/tmdbService.ts';
import {
  isPythonMlConfigured,
  notifyPythonProfileUpdated,
  triggerPythonTraining,
} from './src/services/mlClientService.ts';

const app = express();
const PORT = Number(process.env['PORT'] || 3000);

app.set('trust proxy', true);
app.use(express.json({ limit: '1mb' }));

// Helper to parse positive integer route params safely
function parseIdParam(value: string): number | null {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

async function resolveOptionalUserId(req: AuthRequest): Promise<number | undefined> {
  if (!req.user?.uid) return undefined;
  const user = await getOrCreateUser(req.user.uid, req.user.email ?? '', req.user.name);
  return user.id;
}

async function resolveRequiredUser(req: AuthRequest) {
  return getOrCreateUser(req.user!.uid, req.user!.email ?? '', req.user!.name);
}

// ==========================================
// 1. Auth & Profile Routes
// ==========================================

app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureCatalogSeeded();
    const user = await resolveRequiredUser(req);
    const prefs = await db
      .select({ id: genres.id, name: genres.name, tmdbGenreId: genres.tmdbGenreId })
      .from(userPreferences)
      .innerJoin(genres, eq(userPreferences.genreId, genres.id))
      .where(eq(userPreferences.userId, user.id));

    res.json({
      user: {
        id: user.id,
        uid: user.uid,
        fullName: user.fullName,
        username: user.username,
        email: user.email,
        createdAt: user.createdAt,
        preferredGenres: prefs,
      },
    });
  } catch (error) {
    console.error('GET /api/auth/me error:', error);
    res.status(500).json({ error: 'Unable to load user profile.' });
  }
});

const profileUpdateSchema = z.object({
  fullName: z.string().trim().min(2).max(80),
  username: z
    .string()
    .trim()
    .min(3)
    .max(40)
    .regex(/^[a-zA-Z0-9_]+$/, 'Username may only contain letters, numbers, and underscores.'),
});

app.put('/api/auth/profile', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = profileUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid profile input.' });
    return;
  }

  try {
    const user = await resolveRequiredUser(req);
    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.username, parsed.data.username))
      .limit(1);

    if (existing && existing.id !== user.id) {
      res.status(409).json({ error: 'That username is already taken.' });
      return;
    }

    const [updated] = await db
      .update(users)
      .set({
        fullName: parsed.data.fullName,
        username: parsed.data.username,
      })
      .where(eq(users.id, user.id))
      .returning();

    res.json({ user: updated, message: 'Profile updated successfully.' });
  } catch (error) {
    console.error('PUT /api/auth/profile error:', error);
    res.status(500).json({ error: 'Unable to update profile.' });
  }
});

// ==========================================
// 2. Genres & Movie Discovery Routes
// ==========================================

app.get('/api/genres', async (_req: Request, res: Response) => {
  try {
    const list = await getAllGenres();
    res.json({ genres: list });
  } catch (error) {
    console.error('GET /api/genres error:', error);
    res.status(500).json({ error: 'Unable to fetch genres.' });
  }
});

app.get('/api/movies/trending', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureCatalogSeeded();
    const userId = await resolveOptionalUserId(req);
    const syncedIds = await syncCategoryFromTmdb('trending');
    const rows = syncedIds?.length
      ? await db.select().from(movies).where(inArray(movies.id, syncedIds))
      : await db
          .select()
          .from(movies)
          .where(eq(movies.category, 'trending'))
          .orderBy(desc(movies.popularity))
          .limit(12);

    const enriched = await enrichMovies(rows, userId);
    res.json({ movies: enriched, source: syncedIds ? 'tmdb' : 'catalog' });
  } catch (error) {
    console.error('GET /api/movies/trending error:', error);
    res.status(500).json({ error: 'Unable to load trending movies.' });
  }
});

app.get('/api/movies/popular', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureCatalogSeeded();
    const userId = await resolveOptionalUserId(req);
    const syncedIds = await syncCategoryFromTmdb('popular');
    const rows = syncedIds?.length
      ? await db.select().from(movies).where(inArray(movies.id, syncedIds))
      : await db.select().from(movies).orderBy(desc(movies.popularity)).limit(12);

    const enriched = await enrichMovies(rows, userId);
    res.json({ movies: enriched, source: syncedIds ? 'tmdb' : 'catalog' });
  } catch (error) {
    console.error('GET /api/movies/popular error:', error);
    res.status(500).json({ error: 'Unable to load popular movies.' });
  }
});

app.get('/api/movies/top-rated', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureCatalogSeeded();
    const userId = await resolveOptionalUserId(req);
    const syncedIds = await syncCategoryFromTmdb('top_rated');
    const rows = syncedIds?.length
      ? await db.select().from(movies).where(inArray(movies.id, syncedIds))
      : await db.select().from(movies).orderBy(desc(movies.rating)).limit(12);

    const enriched = await enrichMovies(rows, userId);
    res.json({ movies: enriched, source: syncedIds ? 'tmdb' : 'catalog' });
  } catch (error) {
    console.error('GET /api/movies/top-rated error:', error);
    res.status(500).json({ error: 'Unable to load top-rated movies.' });
  }
});

app.get('/api/movies/upcoming', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureCatalogSeeded();
    const userId = await resolveOptionalUserId(req);
    const syncedIds = await syncCategoryFromTmdb('upcoming');
    const rows = syncedIds?.length
      ? await db.select().from(movies).where(inArray(movies.id, syncedIds))
      : await db
          .select()
          .from(movies)
          .where(eq(movies.category, 'upcoming'))
          .orderBy(desc(movies.releaseDate))
          .limit(12);

    const enriched = await enrichMovies(rows, userId);
    res.json({ movies: enriched, source: syncedIds ? 'tmdb' : 'catalog' });
  } catch (error) {
    console.error('GET /api/movies/upcoming error:', error);
    res.status(500).json({ error: 'Unable to load upcoming movies.' });
  }
});

app.get('/api/movies/search', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureCatalogSeeded();
    const query = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!query) {
      res.json({ movies: [] });
      return;
    }
    const userId = await resolveOptionalUserId(req);
    if (isTmdbConfigured()) {
      await searchTmdbAndSync(query);
    }
    const pattern = `%${query}%`;
    const rows = await db
      .select()
      .from(movies)
      .where(or(ilike(movies.title, pattern), ilike(movies.overview, pattern)))
      .orderBy(desc(movies.popularity))
      .limit(24);

    const enriched = await enrichMovies(rows, userId);
    res.json({ movies: enriched });
  } catch (error) {
    console.error('GET /api/movies/search error:', error);
    res.status(500).json({ error: 'Unable to search movies.' });
  }
});

app.get('/api/movies', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureCatalogSeeded();
    const userId = await resolveOptionalUserId(req);
    const search = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const genreParam = typeof req.query.genre === 'string' ? req.query.genre.trim() : '';
    const yearParam = typeof req.query.year === 'string' ? req.query.year.trim() : '';
    const minRating = Number(req.query.minRating ?? 0);
    const sortBy = typeof req.query.sort === 'string' ? req.query.sort : 'popularity';

    if (search && isTmdbConfigured()) {
      await searchTmdbAndSync(search);
    }

    let rows = await db.select().from(movies);

    if (genreParam && genreParam !== 'all') {
      const genreId = parseIdParam(genreParam);
      let targetGenreId: number | null = genreId;
      if (!targetGenreId) {
        const [g] = await db
          .select({ id: genres.id })
          .from(genres)
          .where(ilike(genres.name, genreParam))
          .limit(1);
        targetGenreId = g?.id ?? null;
      }
      if (targetGenreId) {
        const matchingIds = await db
          .select({ movieId: movieGenres.movieId })
          .from(movieGenres)
          .where(eq(movieGenres.genreId, targetGenreId));
        const allowed = new Set(matchingIds.map((r) => r.movieId));
        rows = rows.filter((m) => allowed.has(m.id));
      } else {
        rows = [];
      }
    }

    if (search) {
      const q = search.toLowerCase();
      rows = rows.filter(
        (m) =>
          m.title.toLowerCase().includes(q) ||
          m.overview.toLowerCase().includes(q) ||
          (m.director ?? '').toLowerCase().includes(q),
      );
    }

    if (yearParam && yearParam !== 'all') {
      if (yearParam === '2020s') {
        rows = rows.filter((m) => Number(m.releaseDate.slice(0, 4)) >= 2020);
      } else if (yearParam === '2010s') {
        rows = rows.filter((m) => {
          const y = Number(m.releaseDate.slice(0, 4));
          return y >= 2010 && y < 2020;
        });
      } else if (yearParam === 'classic') {
        rows = rows.filter((m) => Number(m.releaseDate.slice(0, 4)) < 2010);
      } else if (/^\d{4}$/.test(yearParam)) {
        rows = rows.filter((m) => m.releaseDate.startsWith(yearParam));
      }
    }

    if (Number.isFinite(minRating) && minRating > 0) {
      rows = rows.filter((m) => m.rating >= minRating);
    }

    if (sortBy === 'rating') {
      rows.sort((a, b) => b.rating - a.rating);
    } else if (sortBy === 'release_date') {
      rows.sort((a, b) => b.releaseDate.localeCompare(a.releaseDate));
    } else if (sortBy === 'title') {
      rows.sort((a, b) => a.title.localeCompare(b.title));
    } else {
      rows.sort((a, b) => b.popularity - a.popularity);
    }

    const enriched = await enrichMovies(rows, userId);
    res.json({ movies: enriched, tmdbEnabled: isTmdbConfigured() });
  } catch (error) {
    console.error('GET /api/movies error:', error);
    res.status(500).json({ error: 'Unable to load movies.' });
  }
});

app.get('/api/movies/:id', optionalAuth, async (req: AuthRequest, res: Response) => {
  const movieId = parseIdParam(req.params.id ?? '');
  if (!movieId) {
    res.status(400).json({ error: 'Invalid movie ID.' });
    return;
  }

  try {
    await ensureCatalogSeeded();
    const userId = await resolveOptionalUserId(req);
    await syncMovieDetailsFromTmdb(movieId);

    const [movieRow] = await db.select().from(movies).where(eq(movies.id, movieId)).limit(1);
    if (!movieRow) {
      res.status(404).json({ error: 'Movie not found.' });
      return;
    }

    const [enriched] = await enrichMovies([movieRow], userId);
    const similar = await getSimilarMovies(movieId, userId, 6);
    res.json({ movie: enriched, similar });
  } catch (error) {
    console.error('GET /api/movies/:id error:', error);
    res.status(500).json({ error: 'Unable to load movie details.' });
  }
});

// ==========================================
// 3. Recommendation Engine Routes
// ==========================================

app.get('/api/recommendations', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = await resolveRequiredUser(req);
    const limit = Math.min(24, Math.max(4, Number(req.query.limit ?? 12)));
    const result = await getPersonalizedRecommendations(user.id, limit);
    res.json(result);
  } catch (error) {
    console.error('GET /api/recommendations error:', error);
    res.status(500).json({ error: 'Unable to generate recommendations.' });
  }
});

app.get('/api/recommendations/similar/:id', optionalAuth, async (req: AuthRequest, res: Response) => {
  const movieId = parseIdParam(req.params.id ?? '');
  if (!movieId) {
    res.status(400).json({ error: 'Invalid movie ID.' });
    return;
  }

  try {
    const userId = await resolveOptionalUserId(req);
    const similar = await getSimilarMovies(movieId, userId, 6);
    res.json({ movies: similar });
  } catch (error) {
    console.error('GET /api/recommendations/similar/:id error:', error);
    res.status(500).json({ error: 'Unable to load similar movies.' });
  }
});

app.post('/api/recommendations/train', requireAuth, async (_req: AuthRequest, res: Response) => {
  try {
    if (!isPythonMlConfigured()) {
      res.status(200).json({
        status: 'in_process_ready',
        message: 'In-process TF-IDF and collaborative engine reads live SQL data automatically. Configure PYTHON_ML_URL to retrain the external FastAPI service.',
      });
      return;
    }
    const result = await triggerPythonTraining();
    res.json({ status: 'trained', result });
  } catch (error) {
    console.error('POST /api/recommendations/train error:', error);
    res.status(502).json({ error: 'Python ML service could not be reached for retraining.' });
  }
});

// ==========================================
// 4. User Preferences Routes
// ==========================================

app.get('/api/preferences', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureCatalogSeeded();
    const user = await resolveRequiredUser(req);
    const rows = await db
      .select({ id: genres.id, name: genres.name, tmdbGenreId: genres.tmdbGenreId })
      .from(userPreferences)
      .innerJoin(genres, eq(userPreferences.genreId, genres.id))
      .where(eq(userPreferences.userId, user.id));

    res.json({ genreIds: rows.map((r) => r.id), genres: rows });
  } catch (error) {
    console.error('GET /api/preferences error:', error);
    res.status(500).json({ error: 'Unable to load preferences.' });
  }
});

const preferencesSchema = z.object({
  genreIds: z.array(z.number().int().positive()).max(12),
});

app.put('/api/preferences', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = preferencesSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a valid list of genre IDs.' });
    return;
  }

  try {
    const user = await resolveRequiredUser(req);
    const uniqueGenreIds = Array.from(new Set(parsed.data.genreIds));

    await db.transaction(async (tx) => {
      await tx.delete(userPreferences).where(eq(userPreferences.userId, user.id));
      if (uniqueGenreIds.length > 0) {
        await tx
          .insert(userPreferences)
          .values(uniqueGenreIds.map((genreId) => ({ userId: user.id, genreId })))
          .onConflictDoNothing();
      }
    });

    const updated = await db
      .select({ id: genres.id, name: genres.name })
      .from(userPreferences)
      .innerJoin(genres, eq(userPreferences.genreId, genres.id))
      .where(eq(userPreferences.userId, user.id));

    notifyPythonProfileUpdated(user.id);
    res.json({
      message: 'Preferences saved. Your recommendations have been updated.',
      genreIds: updated.map((g) => g.id),
      genres: updated,
    });
  } catch (error) {
    console.error('PUT /api/preferences error:', error);
    res.status(500).json({ error: 'Unable to save preferences.' });
  }
});

// ==========================================
// 5. Watchlist CRUD Routes
// ==========================================

app.get('/api/watchlist', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = await resolveRequiredUser(req);
    const rows = await db
      .select({
        watchlistId: watchlist.id,
        status: watchlist.status,
        addedAt: watchlist.addedAt,
        movie: movies,
      })
      .from(watchlist)
      .innerJoin(movies, eq(watchlist.movieId, movies.id))
      .where(eq(watchlist.userId, user.id))
      .orderBy(desc(watchlist.addedAt));

    const enriched = await enrichMovies(
      rows.map((r) => r.movie),
      user.id,
    );

    res.json({
      items: enriched.map((movie, idx) => ({
        id: rows[idx]!.watchlistId,
        status: rows[idx]!.status,
        addedAt: rows[idx]!.addedAt,
        movie,
      })),
    });
  } catch (error) {
    console.error('GET /api/watchlist error:', error);
    res.status(500).json({ error: 'Unable to load watchlist.' });
  }
});

const movieIdBodySchema = z.object({
  movieId: z.number().int().positive(),
  status: z.enum(['planned', 'watched']).optional(),
});

app.post('/api/watchlist', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = movieIdBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid movieId is required.' });
    return;
  }

  try {
    const user = await resolveRequiredUser(req);
    const status = parsed.data.status ?? 'planned';

    const [movieExists] = await db
      .select({ id: movies.id })
      .from(movies)
      .where(eq(movies.id, parsed.data.movieId))
      .limit(1);
    if (!movieExists) {
      res.status(404).json({ error: 'Movie not found.' });
      return;
    }

    const [existing] = await db
      .select()
      .from(watchlist)
      .where(and(eq(watchlist.userId, user.id), eq(watchlist.movieId, parsed.data.movieId)))
      .limit(1);

    if (existing) {
      if (existing.status !== status) {
        const [updated] = await db
          .update(watchlist)
          .set({ status })
          .where(eq(watchlist.id, existing.id))
          .returning();
        if (status === 'watched') {
          await db
            .insert(watchHistory)
            .values({ userId: user.id, movieId: parsed.data.movieId })
            .onConflictDoNothing();
        }
        res.json({ item: updated, message: 'Watchlist status updated.' });
        return;
      }
      res.status(409).json({ error: 'This movie is already in your watchlist.', item: existing });
      return;
    }

    const [created] = await db.transaction(async (tx) => {
      const inserted = await tx
        .insert(watchlist)
        .values({
          userId: user.id,
          movieId: parsed.data.movieId,
          status,
        })
        .returning();

      if (status === 'watched') {
        await tx
          .insert(watchHistory)
          .values({ userId: user.id, movieId: parsed.data.movieId })
          .onConflictDoNothing();
      }
      return inserted;
    });

    res.status(201).json({
      item: created,
      message: status === 'watched' ? 'Marked as watched.' : 'Added to your watchlist.',
    });
  } catch (error) {
    console.error('POST /api/watchlist error:', error);
    res.status(500).json({ error: 'Unable to update watchlist.' });
  }
});

const watchlistUpdateSchema = z.object({
  status: z.enum(['planned', 'watched']),
});

app.put('/api/watchlist/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const id = parseIdParam(req.params.id ?? '');
  const parsed = watchlistUpdateSchema.safeParse(req.body);
  if (!id || !parsed.success) {
    res.status(400).json({ error: 'Invalid watchlist ID or status.' });
    return;
  }

  try {
    const user = await resolveRequiredUser(req);
    const [existing] = await db
      .select()
      .from(watchlist)
      .where(and(eq(watchlist.id, id), eq(watchlist.userId, user.id)))
      .limit(1);

    if (!existing) {
      res.status(404).json({ error: 'Watchlist entry not found.' });
      return;
    }

    const [updated] = await db.transaction(async (tx) => {
      const result = await tx
        .update(watchlist)
        .set({ status: parsed.data.status })
        .where(and(eq(watchlist.id, id), eq(watchlist.userId, user.id)))
        .returning();

      if (parsed.data.status === 'watched') {
        await tx
          .insert(watchHistory)
          .values({ userId: user.id, movieId: existing.movieId })
          .onConflictDoNothing();
      } else {
        await tx
          .delete(watchHistory)
          .where(and(eq(watchHistory.userId, user.id), eq(watchHistory.movieId, existing.movieId)));
      }
      return result;
    });

    res.json({
      item: updated,
      message: parsed.data.status === 'watched' ? 'Marked as watched.' : 'Moved back to watchlist.',
    });
  } catch (error) {
    console.error('PUT /api/watchlist/:id error:', error);
    res.status(500).json({ error: 'Unable to update watchlist item.' });
  }
});

app.delete('/api/watchlist/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const id = parseIdParam(req.params.id ?? '');
  if (!id) {
    res.status(400).json({ error: 'Invalid ID.' });
    return;
  }

  try {
    const user = await resolveRequiredUser(req);
    // Support deleting by watchlist entry ID or movieId for convenience
    const deleted = await db
      .delete(watchlist)
      .where(and(eq(watchlist.userId, user.id), or(eq(watchlist.id, id), eq(watchlist.movieId, id))))
      .returning();

    if (deleted.length === 0) {
      res.status(404).json({ error: 'Watchlist entry not found.' });
      return;
    }

    res.json({ message: 'Removed from watchlist.' });
  } catch (error) {
    console.error('DELETE /api/watchlist/:id error:', error);
    res.status(500).json({ error: 'Unable to remove watchlist item.' });
  }
});

// Mark watched directly from Movie Details page
app.post('/api/watch-history', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = z.object({ movieId: z.number().int().positive() }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid movieId is required.' });
    return;
  }

  try {
    const user = await resolveRequiredUser(req);
    await db.transaction(async (tx) => {
      await tx
        .insert(watchHistory)
        .values({ userId: user.id, movieId: parsed.data.movieId })
        .onConflictDoNothing();
      await tx
        .insert(watchlist)
        .values({ userId: user.id, movieId: parsed.data.movieId, status: 'watched' })
        .onConflictDoUpdate({
          target: [watchlist.userId, watchlist.movieId],
          set: { status: 'watched' },
        });
    });
    notifyPythonProfileUpdated(user.id);
    res.json({ message: 'Marked as watched.' });
  } catch (error) {
    console.error('POST /api/watch-history error:', error);
    res.status(500).json({ error: 'Unable to mark movie as watched.' });
  }
});

// ==========================================
// 6. Favourites CRUD Routes
// ==========================================

app.get('/api/favourites', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = await resolveRequiredUser(req);
    const rows = await db
      .select({
        favouriteId: favourites.id,
        createdAt: favourites.createdAt,
        movie: movies,
      })
      .from(favourites)
      .innerJoin(movies, eq(favourites.movieId, movies.id))
      .where(eq(favourites.userId, user.id))
      .orderBy(desc(favourites.createdAt));

    const enriched = await enrichMovies(
      rows.map((r) => r.movie),
      user.id,
    );

    res.json({
      items: enriched.map((movie, idx) => ({
        id: rows[idx]!.favouriteId,
        createdAt: rows[idx]!.createdAt,
        movie,
      })),
    });
  } catch (error) {
    console.error('GET /api/favourites error:', error);
    res.status(500).json({ error: 'Unable to load favourites.' });
  }
});

app.post('/api/favourites', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = z.object({ movieId: z.number().int().positive() }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid movieId is required.' });
    return;
  }

  try {
    const user = await resolveRequiredUser(req);
    const [movieExists] = await db
      .select({ id: movies.id })
      .from(movies)
      .where(eq(movies.id, parsed.data.movieId))
      .limit(1);
    if (!movieExists) {
      res.status(404).json({ error: 'Movie not found.' });
      return;
    }

    const [existing] = await db
      .select()
      .from(favourites)
      .where(and(eq(favourites.userId, user.id), eq(favourites.movieId, parsed.data.movieId)))
      .limit(1);

    if (existing) {
      res.status(409).json({ error: 'This movie is already in your favourites.', item: existing });
      return;
    }

    const [created] = await db
      .insert(favourites)
      .values({ userId: user.id, movieId: parsed.data.movieId })
      .returning();

    res.status(201).json({ item: created, message: 'Added to favourites.' });
  } catch (error) {
    console.error('POST /api/favourites error:', error);
    res.status(500).json({ error: 'Unable to add favourite.' });
  }
});

app.delete('/api/favourites/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const id = parseIdParam(req.params.id ?? '');
  if (!id) {
    res.status(400).json({ error: 'Invalid ID.' });
    return;
  }

  try {
    const user = await resolveRequiredUser(req);
    const deleted = await db
      .delete(favourites)
      .where(
        and(eq(favourites.userId, user.id), or(eq(favourites.id, id), eq(favourites.movieId, id))),
      )
      .returning();

    if (deleted.length === 0) {
      res.status(404).json({ error: 'Favourite entry not found.' });
      return;
    }

    res.json({ message: 'Removed from favourites.' });
  } catch (error) {
    console.error('DELETE /api/favourites/:id error:', error);
    res.status(500).json({ error: 'Unable to remove favourite.' });
  }
});

// ==========================================
// 7. Ratings & Reviews CRUD Routes
// ==========================================

app.get('/api/ratings/:movieId', optionalAuth, async (req: AuthRequest, res: Response) => {
  const movieId = parseIdParam(req.params.movieId ?? '');
  if (!movieId) {
    res.status(400).json({ error: 'Invalid movie ID.' });
    return;
  }

  try {
    const userId = await resolveOptionalUserId(req);
    const rows = await db
      .select({
        id: ratings.id,
        movieId: ratings.movieId,
        userId: ratings.userId,
        ratingValue: ratings.ratingValue,
        review: ratings.review,
        createdAt: ratings.createdAt,
        updatedAt: ratings.updatedAt,
        fullName: users.fullName,
        username: users.username,
      })
      .from(ratings)
      .innerJoin(users, eq(ratings.userId, users.id))
      .where(eq(ratings.movieId, movieId))
      .orderBy(desc(ratings.updatedAt));

    const avg =
      rows.length > 0
        ? Number((rows.reduce((sum, r) => sum + r.ratingValue, 0) / rows.length).toFixed(1))
        : null;

    res.json({
      averageRating: avg,
      totalReviews: rows.length,
      reviews: rows.map((r) => ({
        ...r,
        isOwner: userId !== undefined && r.userId === userId,
      })),
    });
  } catch (error) {
    console.error('GET /api/ratings/:movieId error:', error);
    res.status(500).json({ error: 'Unable to load reviews.' });
  }
});

const ratingSchema = z.object({
  movieId: z.number().int().positive(),
  ratingValue: z.number().int().min(1).max(5),
  review: z.string().trim().max(1500).default(''),
});

app.post('/api/ratings', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = ratingSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid rating input.' });
    return;
  }

  try {
    const user = await resolveRequiredUser(req);
    const [movieExists] = await db
      .select({ id: movies.id })
      .from(movies)
      .where(eq(movies.id, parsed.data.movieId))
      .limit(1);
    if (!movieExists) {
      res.status(404).json({ error: 'Movie not found.' });
      return;
    }

    const [saved] = await db.transaction(async (tx) => {
      const upserted = await tx
        .insert(ratings)
        .values({
          userId: user.id,
          movieId: parsed.data.movieId,
          ratingValue: parsed.data.ratingValue,
          review: parsed.data.review,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [ratings.userId, ratings.movieId],
          set: {
            ratingValue: parsed.data.ratingValue,
            review: parsed.data.review,
            updatedAt: new Date(),
          },
        })
        .returning();

      await tx
        .insert(watchHistory)
        .values({ userId: user.id, movieId: parsed.data.movieId })
        .onConflictDoNothing();

      return upserted;
    });

    notifyPythonProfileUpdated(user.id);
    res.status(201).json({
      rating: saved,
      message: 'Your rating and review have been saved.',
    });
  } catch (error) {
    console.error('POST /api/ratings error:', error);
    res.status(500).json({ error: 'Unable to save rating.' });
  }
});

const ratingUpdateSchema = z.object({
  ratingValue: z.number().int().min(1).max(5),
  review: z.string().trim().max(1500),
});

app.put('/api/ratings/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const id = parseIdParam(req.params.id ?? '');
  const parsed = ratingUpdateSchema.safeParse(req.body);
  if (!id || !parsed.success) {
    res.status(400).json({ error: 'Invalid rating ID or values.' });
    return;
  }

  try {
    const user = await resolveRequiredUser(req);
    const [updated] = await db
      .update(ratings)
      .set({
        ratingValue: parsed.data.ratingValue,
        review: parsed.data.review,
        updatedAt: new Date(),
      })
      .where(and(eq(ratings.id, id), eq(ratings.userId, user.id)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Review not found or you do not have permission to edit it.' });
      return;
    }

    notifyPythonProfileUpdated(user.id);
    res.json({ rating: updated, message: 'Review updated successfully.' });
  } catch (error) {
    console.error('PUT /api/ratings/:id error:', error);
    res.status(500).json({ error: 'Unable to update review.' });
  }
});

app.delete('/api/ratings/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const id = parseIdParam(req.params.id ?? '');
  if (!id) {
    res.status(400).json({ error: 'Invalid rating ID.' });
    return;
  }

  try {
    const user = await resolveRequiredUser(req);
    const deleted = await db
      .delete(ratings)
      .where(and(eq(ratings.id, id), eq(ratings.userId, user.id)))
      .returning();

    if (deleted.length === 0) {
      res.status(404).json({ error: 'Review not found or unauthorized.' });
      return;
    }

    res.json({ message: 'Review deleted.' });
  } catch (error) {
    console.error('DELETE /api/ratings/:id error:', error);
    res.status(500).json({ error: 'Unable to delete review.' });
  }
});

// ==========================================
// 8. Dashboard Analytics Route
// ==========================================

app.get('/api/dashboard/stats', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = await resolveRequiredUser(req);
    const stats = await getUserDashboardStats(user.id);
    const recs = await getPersonalizedRecommendations(user.id, 6);
    res.json({
      ...stats,
      recommendations: recs.recommendations,
      isColdStart: recs.isColdStart,
    });
  } catch (error) {
    console.error('GET /api/dashboard/stats error:', error);
    res.status(500).json({ error: 'Unable to load dashboard analytics.' });
  }
});

// Central API error handler
app.use('/api/*', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error('Unhandled server error:', err);
  res.status(500).json({ error: 'An unexpected server error occurred.' });
});

async function startServer() {
  if (process.env['NODE_ENV'] !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CineMatch server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start CineMatch server:', err);
  process.exit(1);
});
