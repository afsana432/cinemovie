import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bookmark, CheckCircle2, Clock, Trash2 } from 'lucide-react';
import { MoviePoster } from '../components/MoviePoster.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { api, extractErrorMessage } from '../services/api.ts';
import type { WatchlistItem } from '../types.ts';

export function WatchlistPage() {
  const { profile, loading: authLoading } = useAuth();
  const { showToast } = useToast();
  const [items, setItems] = useState<WatchlistItem[]>([]);
  const [filter, setFilter] = useState<'all' | 'planned' | 'watched'>('all');
  const [loading, setLoading] = useState(false);

  const loadWatchlist = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    try {
      const data = await api.getWatchlist();
      setItems(data);
    } catch (err) {
      showToast(extractErrorMessage(err, 'Unable to load watchlist.'), 'error');
    } finally {
      setLoading(false);
    }
  }, [profile, showToast]);

  useEffect(() => {
    void loadWatchlist();
  }, [loadWatchlist]);

  const toggleStatus = async (item: WatchlistItem) => {
    const next = item.status === 'watched' ? 'planned' : 'watched';
    try {
      await api.updateWatchlistStatus(item.id, next);
      showToast(next === 'watched' ? 'Marked as watched.' : 'Moved back to planned.');
      await loadWatchlist();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const remove = async (id: number) => {
    try {
      await api.removeFromWatchlist(id);
      setItems((prev) => prev.filter((item) => item.id !== id));
      showToast('Removed from watchlist.');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  if (authLoading) {
    return (
      <div className="max-w-[1360px] mx-auto px-5 sm:px-8 py-16 text-sm text-slate-400">
        Loading...
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="max-w-[1360px] mx-auto px-5 sm:px-8 py-20">
        <div className="max-w-xl mx-auto p-8 rounded-2xl bg-[#12121D] border border-white/[0.08] text-center space-y-4">
          <Bookmark className="w-8 h-8 text-[#A78BFA] mx-auto" aria-hidden="true" />
          <h1 className="font-display text-2xl font-bold text-white">Your Watchlist</h1>
          <p className="text-sm text-slate-400">
            Sign in to save movies you want to watch next and track what you have already seen.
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

  const filtered =
    filter === 'all' ? items : items.filter((item) => item.status === filter);

  return (
    <div className="max-w-[1360px] mx-auto px-5 sm:px-8 py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-tight">
            My Watchlist
          </h1>
          <p className="text-sm text-slate-400 tabular-nums">
            {items.length} saved · {items.filter((i) => i.status === 'watched').length} watched
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#12121D] border border-white/10">
          {(['all', 'planned', 'watched'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md capitalize transition-colors ${
                filter === tab
                  ? 'bg-[#7C3AED] text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-36 rounded-xl bg-[#12121D] animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="py-16 text-center rounded-2xl bg-[#12121D] border border-white/[0.08] space-y-3">
          <p className="font-display text-xl font-semibold text-white">No movies here yet</p>
          <p className="text-sm text-slate-400">
            Browse the catalog and bookmark films to build your watchlist.
          </p>
          <Link
            to="/discover"
            className="inline-block mt-2 px-4 py-2 text-xs font-semibold text-white bg-[#7C3AED] rounded-lg"
          >
            Discover Movies
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((item) => (
            <div
              key={item.id}
              className="flex gap-4 p-4 rounded-xl bg-[#12121D] border border-white/[0.08]"
            >
              <Link
                to={`/movies/${item.movie.id}`}
                className="w-20 shrink-0 rounded-lg overflow-hidden"
              >
                <MoviePoster movie={item.movie} />
              </Link>
              <div className="flex-1 min-w-0 flex flex-col justify-between gap-2">
                <div>
                  <Link
                    to={`/movies/${item.movie.id}`}
                    className="font-display text-base font-semibold text-white hover:text-[#C4B5FD] line-clamp-1"
                  >
                    {item.movie.title}
                  </Link>
                  <div className="text-xs text-slate-400 mt-0.5">
                    {item.movie.releaseYear} · {item.movie.genres.map((g) => g.name).slice(0, 2).join(', ')} ·{' '}
                    <span className="font-mono tabular-nums text-amber-300">
                      {item.movie.rating.toFixed(1)}
                    </span>
                  </div>
                  <div className="text-xs mt-2 inline-flex items-center gap-1.5 text-slate-300">
                    {item.status === 'watched' ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                        Watched
                      </>
                    ) : (
                      <>
                        <Clock className="w-3.5 h-3.5 text-[#A78BFA]" aria-hidden="true" />
                        Planned to watch
                      </>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => toggleStatus(item)}
                    className="px-3 py-1.5 text-xs font-medium text-white bg-white/[0.08] hover:bg-[#7C3AED] rounded-lg transition-colors"
                  >
                    {item.status === 'watched' ? 'Move to Planned' : 'Mark as Watched'}
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(item.id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs text-rose-300 hover:bg-rose-500/15 rounded-lg transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Remove
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
