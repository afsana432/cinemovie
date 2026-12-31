import axios from 'axios';
import { getAuthToken } from '../lib/firebase.ts';
import type {
  DashboardStats,
  FavouriteItem,
  Genre,
  Movie,
  RecommendedMovie,
  ReviewItem,
  UserProfile,
  WatchlistItem,
} from '../types.ts';

export const apiClient = axios.create({
  baseURL: '/api',
  headers: { 'Content-Type': 'application/json' },
});

apiClient.interceptors.request.use(async (config) => {
  const token = await getAuthToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export function extractErrorMessage(err: unknown, fallback = 'Something went wrong.'): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as { error?: string } | undefined;
    if (data?.error) return data.error;
    return err.message || fallback;
  }
  if (err instanceof Error) return err.message;
  return fallback;
}

export const api = {
  // Auth & Profile
  async getMe(): Promise<UserProfile> {
    const { data } = await apiClient.get<{ user: UserProfile }>('/auth/me');
    return data.user;
  },
  async updateProfile(payload: { fullName: string; username: string }) {
    const { data } = await apiClient.put('/auth/profile', payload);
    return data;
  },

  // Genres & Discovery
  async getGenres(): Promise<Genre[]> {
    const { data } = await apiClient.get<{ genres: Genre[] }>('/genres');
    return data.genres;
  },
  async getTrending(): Promise<Movie[]> {
    const { data } = await apiClient.get<{ movies: Movie[] }>('/movies/trending');
    return data.movies;
  },
  async getPopular(): Promise<Movie[]> {
    const { data } = await apiClient.get<{ movies: Movie[] }>('/movies/popular');
    return data.movies;
  },
  async getTopRated(): Promise<Movie[]> {
    const { data } = await apiClient.get<{ movies: Movie[] }>('/movies/top-rated');
    return data.movies;
  },
  async getUpcoming(): Promise<Movie[]> {
    const { data } = await apiClient.get<{ movies: Movie[] }>('/movies/upcoming');
    return data.movies;
  },
  async discoverMovies(params: {
    q?: string;
    genre?: string;
    year?: string;
    minRating?: number;
    sort?: string;
  }): Promise<{ movies: Movie[]; tmdbEnabled: boolean }> {
    const { data } = await apiClient.get<{ movies: Movie[]; tmdbEnabled: boolean }>('/movies', {
      params,
    });
    return data;
  },
  async getMovieDetails(id: number): Promise<{ movie: Movie; similar: Movie[] }> {
    const { data } = await apiClient.get<{ movie: Movie; similar: Movie[] }>(`/movies/${id}`);
    return data;
  },

  // Recommendations
  async getRecommendations(limit = 12): Promise<{
    engine: string;
    isColdStart: boolean;
    weights: {
      contentSimilarity: number;
      genrePreference: number;
      collaborativeFiltering: number;
      popularity: number;
      recency: number;
    };
    recommendations: RecommendedMovie[];
  }> {
    const { data } = await apiClient.get('/recommendations', { params: { limit } });
    return data;
  },

  // Preferences
  async getPreferences(): Promise<{ genreIds: number[]; genres: Genre[] }> {
    const { data } = await apiClient.get('/preferences');
    return data;
  },
  async savePreferences(genreIds: number[]): Promise<{ message: string; genreIds: number[]; genres: Genre[] }> {
    const { data } = await apiClient.put('/preferences', { genreIds });
    return data;
  },

  // Watchlist
  async getWatchlist(): Promise<WatchlistItem[]> {
    const { data } = await apiClient.get<{ items: WatchlistItem[] }>('/watchlist');
    return data.items;
  },
  async addToWatchlist(movieId: number, status: 'planned' | 'watched' = 'planned') {
    const { data } = await apiClient.post('/watchlist', { movieId, status });
    return data;
  },
  async updateWatchlistStatus(id: number, status: 'planned' | 'watched') {
    const { data } = await apiClient.put(`/watchlist/${id}`, { status });
    return data;
  },
  async removeFromWatchlist(idOrMovieId: number) {
    const { data } = await apiClient.delete(`/watchlist/${idOrMovieId}`);
    return data;
  },
  async markWatched(movieId: number) {
    const { data } = await apiClient.post('/watch-history', { movieId });
    return data;
  },

  // Favourites
  async getFavourites(): Promise<FavouriteItem[]> {
    const { data } = await apiClient.get<{ items: FavouriteItem[] }>('/favourites');
    return data.items;
  },
  async addToFavourites(movieId: number) {
    const { data } = await apiClient.post('/favourites', { movieId });
    return data;
  },
  async removeFromFavourites(idOrMovieId: number) {
    const { data } = await apiClient.delete(`/favourites/${idOrMovieId}`);
    return data;
  },

  // Ratings & Reviews
  async getMovieReviews(movieId: number): Promise<{
    averageRating: number | null;
    totalReviews: number;
    reviews: ReviewItem[];
  }> {
    const { data } = await apiClient.get(`/ratings/${movieId}`);
    return data;
  },
  async saveRating(payload: { movieId: number; ratingValue: number; review: string }) {
    const { data } = await apiClient.post('/ratings', payload);
    return data;
  },
  async updateRating(id: number, payload: { ratingValue: number; review: string }) {
    const { data } = await apiClient.put(`/ratings/${id}`, payload);
    return data;
  },
  async deleteRating(id: number) {
    const { data } = await apiClient.delete(`/ratings/${id}`);
    return data;
  },

  // Dashboard
  async getDashboardStats(): Promise<DashboardStats> {
    const { data } = await apiClient.get<DashboardStats>('/dashboard/stats');
    return data;
  },
};
