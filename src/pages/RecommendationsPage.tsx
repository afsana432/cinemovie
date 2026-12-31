import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw, Sliders, Sparkles } from 'lucide-react';
import { MovieCard } from '../components/MovieCard.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { extractErrorMessage, api } from '../services/api.ts';
import type { RecommendedMovie } from '../types.ts';

function ScoreBar({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px] text-slate-400">
        <span>{label}</span>
        <span className="font-mono tabular-nums text-slate-200">{value}</span>
      </div>
      <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-300"
          style={{ width: `${Math.min(100, Math.max(0, value))}%`, backgroundColor: color }}
        />
      </div>
    </div>
  );
}

export function RecommendationsPage() {
  const { profile, loading: authLoading } = useAuth();
  const [items, setItems] = useState<RecommendedMovie[]>([]);
  const [isColdStart, setIsColdStart] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadRecommendations = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.getRecommendations(12);
      setItems(res.recommendations);
      setIsColdStart(res.isColdStart);
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to load recommendations.'));
    } finally {
      setLoading(false);
    }
  }, [profile]);

  useEffect(() => {
    void loadRecommendations();
  }, [loadRecommendations]);

  if (authLoading) {
    return (
      <div className="max-w-[1360px] mx-auto px-5 sm:px-8 py-16 text-sm text-slate-400">
        Loading your profile...
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="max-w-[1360px] mx-auto px-5 sm:px-8 py-20">
        <div className="max-w-xl mx-auto p-8 rounded-2xl bg-[#12121D] border border-white/[0.08] text-center space-y-4">
          <Sparkles className="w-8 h-8 text-[#A78BFA] mx-auto" aria-hidden="true" />
          <h1 className="font-display text-2xl font-bold text-white">
            Personalized Recommendations
          </h1>
          <p className="text-sm text-slate-400 leading-relaxed">
            Sign in to generate tailored movie recommendations powered by your favourite genres,
            ratings, and viewing history.
          </p>
          <Link
            to="/auth"
            className="inline-block px-5 py-2.5 text-sm font-semibold text-white bg-gradient-to-r from-[#7C3AED] to-[#E11D48] rounded-lg"
          >
            Sign In
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1360px] mx-auto px-5 sm:px-8 py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-2">
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-tight">
            Recommended For You
          </h1>
          <p className="text-sm text-slate-400">
            Movies already watched or rated are excluded automatically.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <Link
            to="/profile"
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-200 bg-[#12121D] hover:bg-white/[0.08] border border-white/10 rounded-lg transition-colors whitespace-nowrap"
          >
            <Sliders className="w-3.5 h-3.5" aria-hidden="true" />
            Edit Genres
          </Link>
          <button
            type="button"
            onClick={() => void loadRecommendations()}
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-[#7C3AED] to-[#E11D48] rounded-lg hover:opacity-95 disabled:opacity-60 transition-opacity whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>
        </div>
      </div>

      {/* Transparent hybrid scoring formula strip */}
      <div className="p-4 sm:p-5 rounded-2xl bg-[#12121D] border border-white/[0.08] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-sm font-medium text-white">Hybrid Scoring Formula</div>
          <p className="text-xs text-slate-400 font-mono">
            Score = (Content Similarity × 0.35) + (Genre Preference × 0.25) + (Collaborative × 0.20) + (Popularity × 0.10) + (Recency × 0.10)
          </p>
        </div>
        <div className="text-xs text-slate-300">
          {profile.preferredGenres.length > 0
            ? `Active genres: ${profile.preferredGenres.map((g) => g.name).join(', ')}`
            : 'No genres selected yet — choose favourites in Profile to sharpen scores.'}
        </div>
      </div>

      {isColdStart && (
        <div className="p-4 rounded-xl bg-[#191430] border border-[#8B5CF6]/35 text-sm text-indigo-100">
          You have not rated any movies yet. These starter picks blend your favourite genres with
          TF-IDF content features and popularity. Rate a few movies to activate full hybrid and
          collaborative scoring.
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-rose-950/50 border border-[#E11D48]/40 text-sm text-rose-200">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-64 rounded-2xl bg-[#12121D] border border-white/[0.06] animate-pulse"
            />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {items.map((movie) => (
            <div key={movie.id} className="flex flex-col gap-3">
              <MovieCard
                movie={movie}
                matchScore={movie.recommendationScore}
                reason={movie.reason}
                onUpdated={() => void loadRecommendations()}
              />
              <div className="p-3.5 rounded-xl bg-[#12121D] border border-white/[0.06] space-y-2">
                <ScoreBar
                  label="Content Similarity (35%)"
                  value={movie.scoreBreakdown.contentSimilarity}
                  color="#8B5CF6"
                />
                <ScoreBar
                  label="Genre Preference (25%)"
                  value={movie.scoreBreakdown.genrePreference}
                  color="#A855F7"
                />
                <ScoreBar
                  label="Collaborative Filtering (20%)"
                  value={movie.scoreBreakdown.collaborativeFiltering}
                  color="#E11D48"
                />
                <ScoreBar
                  label="Popularity (10%)"
                  value={movie.scoreBreakdown.popularityScore}
                  color="#6366F1"
                />
                <ScoreBar
                  label="Recency (10%)"
                  value={movie.scoreBreakdown.recencyScore}
                  color="#F59E0B"
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
