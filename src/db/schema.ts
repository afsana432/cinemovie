import { relations } from 'drizzle-orm';
import {
  doublePrecision,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// Users linked to Firebase Auth UIDs
export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    fullName: text('full_name').notNull().default(''),
    username: text('username').notNull().unique(),
    email: text('email').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('users_email_idx').on(table.email),
    index('users_username_idx').on(table.username),
  ],
);

// Canonical movie genres matching TMDB genre IDs
export const genres = pgTable('genres', {
  id: serial('id').primaryKey(),
  tmdbGenreId: integer('tmdb_genre_id').notNull().unique(),
  name: text('name').notNull().unique(),
});

// Synchronized movie records (seeded curated catalog + live TMDB sync)
export const movies = pgTable(
  'movies',
  {
    id: serial('id').primaryKey(),
    tmdbId: integer('tmdb_id').notNull().unique(),
    title: text('title').notNull(),
    overview: text('overview').notNull().default(''),
    releaseDate: text('release_date').notNull().default(''),
    posterPath: text('poster_path'),
    backdropPath: text('backdrop_path'),
    rating: doublePrecision('rating').notNull().default(0),
    voteCount: integer('vote_count').notNull().default(0),
    popularity: doublePrecision('popularity').notNull().default(0),
    runtime: integer('runtime'),
    director: text('director'),
    castList: text('cast_list').notNull().default('[]'),
    trailerUrl: text('trailer_url'),
    category: text('category').notNull().default('popular'),
    paletteAccent: text('palette_accent').notNull().default('#7C3AED'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('movies_title_idx').on(table.title),
    index('movies_category_idx').on(table.category),
    index('movies_release_date_idx').on(table.releaseDate),
    index('movies_rating_idx').on(table.rating),
  ],
);

// Many-to-many join table linking movies to genres
export const movieGenres = pgTable(
  'movie_genres',
  {
    id: serial('id').primaryKey(),
    movieId: integer('movie_id')
      .notNull()
      .references(() => movies.id, { onDelete: 'cascade' }),
    genreId: integer('genre_id')
      .notNull()
      .references(() => genres.id, { onDelete: 'cascade' }),
  },
  (table) => [
    uniqueIndex('movie_genres_unique_idx').on(table.movieId, table.genreId),
    index('movie_genres_genre_idx').on(table.genreId),
  ],
);

// User favourite genres for content-based recommendations
export const userPreferences = pgTable(
  'user_preferences',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    genreId: integer('genre_id')
      .notNull()
      .references(() => genres.id, { onDelete: 'cascade' }),
  },
  (table) => [
    uniqueIndex('user_preferences_unique_idx').on(table.userId, table.genreId),
  ],
);

// User movie ratings (1–5) and written reviews
export const ratings = pgTable(
  'ratings',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    movieId: integer('movie_id')
      .notNull()
      .references(() => movies.id, { onDelete: 'cascade' }),
    ratingValue: integer('rating_value').notNull(),
    review: text('review').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('ratings_user_movie_unique_idx').on(table.userId, table.movieId),
    index('ratings_movie_idx').on(table.movieId),
  ],
);

// User watchlist with planned / watched status
export const watchlist = pgTable(
  'watchlist',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    movieId: integer('movie_id')
      .notNull()
      .references(() => movies.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('planned'),
    addedAt: timestamp('added_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('watchlist_user_movie_unique_idx').on(table.userId, table.movieId),
  ],
);

// User favourite movies
export const favourites = pgTable(
  'favourites',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    movieId: integer('movie_id')
      .notNull()
      .references(() => movies.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('favourites_user_movie_unique_idx').on(table.userId, table.movieId),
  ],
);

// User watch history for exclusion & monthly chart analytics
export const watchHistory = pgTable(
  'watch_history',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    movieId: integer('movie_id')
      .notNull()
      .references(() => movies.id, { onDelete: 'cascade' }),
    watchedAt: timestamp('watched_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('watch_history_user_movie_unique_idx').on(table.userId, table.movieId),
    index('watch_history_watched_at_idx').on(table.watchedAt),
  ],
);

export const usersRelations = relations(users, ({ many }) => ({
  preferences: many(userPreferences),
  ratings: many(ratings),
  watchlistItems: many(watchlist),
  favourites: many(favourites),
  watchHistory: many(watchHistory),
}));

export const moviesRelations = relations(movies, ({ many }) => ({
  movieGenres: many(movieGenres),
  ratings: many(ratings),
}));

export const genresRelations = relations(genres, ({ many }) => ({
  movieGenres: many(movieGenres),
  userPreferences: many(userPreferences),
}));
