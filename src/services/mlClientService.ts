import axios from 'axios';

export interface PythonScoreBreakdown {
  content_similarity: number;
  genre_preference: number;
  collaborative_filtering: number;
  popularity: number;
  recency: number;
  total_score: number;
}

export interface PythonRecommendedItem {
  movie_id: number;
  title: string;
  genres: string[];
  score: number;
  score_percent: number;
  breakdown: PythonScoreBreakdown;
  reason: string;
}

export interface PythonRecommendationsPayload {
  user_id: number;
  engine: string;
  is_cold_start: boolean;
  weights: {
    content_similarity: number;
    genre_preference: number;
    collaborative_filtering: number;
    popularity: number;
    recency: number;
  };
  recommendations: PythonRecommendedItem[];
}

export interface PythonSimilarResponse {
  movie_id: number;
  engine: string;
  similar_movies: Array<{
    movie_id: number;
    title: string;
    genres: string[];
    similarity: number;
  }>;
}

function getMlBaseUrl(): string | null {
  const raw = process.env['PYTHON_ML_URL']?.trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return raw.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

function getMlHeaders(): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const apiKey = process.env['ML_SERVICE_API_KEY']?.trim();
  if (apiKey) {
    headers['X-ML-API-Key'] = apiKey;
  }
  return headers;
}

export function isPythonMlConfigured(): boolean {
  return getMlBaseUrl() !== null;
}

/**
 * Requests personalized hybrid ML recommendations from the Python FastAPI service.
 * Returns null if PYTHON_ML_URL is not configured or the external service is unreachable.
 */
export async function fetchPythonRecommendations(
  userId: number,
  limit: number,
): Promise<PythonRecommendationsPayload | null> {
  const baseUrl = getMlBaseUrl();
  if (!baseUrl) return null;

  try {
    const response = await axios.post<PythonRecommendationsPayload>(
      `${baseUrl}/ml/recommendations`,
      { user_id: userId, limit },
      { headers: getMlHeaders(), timeout: 5000 },
    );
    return response.data;
  } catch (error) {
    console.warn(
      'Python ML service unavailable for recommendations; using in-process hybrid engine:',
      error instanceof Error ? error.message : error,
    );
    return null;
  }
}

/**
 * Requests TF-IDF cosine similar movies from the Python FastAPI service.
 */
export async function fetchPythonSimilarMovies(
  movieId: number,
  limit: number,
): Promise<PythonSimilarResponse | null> {
  const baseUrl = getMlBaseUrl();
  if (!baseUrl) return null;

  try {
    const response = await axios.post<PythonSimilarResponse>(
      `${baseUrl}/ml/similar-movies`,
      { movie_id: movieId, limit },
      { headers: getMlHeaders(), timeout: 5000 },
    );
    return response.data;
  } catch (error) {
    console.warn(
      'Python ML service unavailable for similar movies; using in-process TF-IDF engine:',
      error instanceof Error ? error.message : error,
    );
    return null;
  }
}

/**
 * Notifies the Python FastAPI service to refresh a user's cached preference profile.
 * Non-blocking so rating/preference saves stay fast even if FastAPI is offline.
 */
export function notifyPythonProfileUpdated(userId: number): void {
  const baseUrl = getMlBaseUrl();
  if (!baseUrl) return;

  axios
    .post(
      `${baseUrl}/ml/update-user-profile`,
      { user_id: userId },
      { headers: getMlHeaders(), timeout: 3000 },
    )
    .catch(() => {
      // Silently ignore offline ML sidecar on write hooks
    });
}

/**
 * Triggers retraining of the Python FastAPI TF-IDF + Collaborative models.
 */
export async function triggerPythonTraining(): Promise<Record<string, unknown> | null> {
  const baseUrl = getMlBaseUrl();
  if (!baseUrl) return null;

  const response = await axios.post<Record<string, unknown>>(
    `${baseUrl}/ml/train`,
    {},
    { headers: getMlHeaders(), timeout: 15000 },
  );
  return response.data;
}
