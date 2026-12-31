export interface Genre {
  id: number;
  tmdbGenreId?: number;
  name: string;
}

export interface CastMember {
  name: string;
  character: string;
}

export interface Movie {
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
  cast: CastMember[];
  trailerUrl: string | null;
  category: string;
  paletteAccent: string;
  genres: Genre[];
  inWatchlist?: boolean;
  watchlistStatus?: string | null;
  isFavourite?: boolean;
  isWatched?: boolean;
  userRating?: number | null;
  avgUserRating?: number | null;
  userReviewCount?: number;
}

export interface ScoreBreakdown {
  contentSimilarity: number;
  genrePreference: number;
  collaborativeFiltering: number;
  popularityScore: number;
  recencyScore: number;
  totalScore: number;
}

export interface RecommendedMovie extends Movie {
  recommendationScore: number;
  scoreBreakdown: ScoreBreakdown;
  reason: string;
}

export interface UserProfile {
  id: number;
  uid: string;
  fullName: string;
  username: string;
  email: string;
  createdAt: string;
  preferredGenres: Genre[];
}

export interface WatchlistItem {
  id: number;
  status: 'planned' | 'watched';
  addedAt: string;
  movie: Movie;
}

export interface FavouriteItem {
  id: number;
  createdAt: string;
  movie: Movie;
}

export interface ReviewItem {
  id: number;
  movieId: number;
  userId: number;
  ratingValue: number;
  review: string;
  createdAt: string;
  updatedAt: string;
  fullName: string;
  username: string;
  isOwner: boolean;
}

export interface DashboardStats {
  totals: {
    watched: number;
    watchlist: number;
    favourites: number;
    reviews: number;
  };
  favouriteGenres: Genre[];
  genrePreferencesChart: Array<{ genre: string; score: number }>;
  ratingDistribution: Array<{ rating: string; count: number }>;
  monthlyWatched: Array<{ month: string; count: number }>;
  recentlyWatched: Array<Movie & { watchedAt: string }>;
  recentlyRated: Array<
    Movie & { ratingId: number; ratingValue: number; review: string; updatedAt: string }
  >;
  recommendations: RecommendedMovie[];
  isColdStart: boolean;
}
