import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, Trash2 } from 'lucide-react';
import { MoviePoster } from '../components/MoviePoster.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { api, extractErrorMessage } from '../services/api.ts';
import type { FavouriteItem } from '../types.ts';

export function FavouritesPage() {
  const { profile, loading: authLoading } = useAuth();
  const { showToast } = useToast();
  const [items, setItems] = useState<FavouriteItem[]>([]);
  const [loading, setLoading] = useState(false);

  const loadFavourites = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    try {
      const data = await api.getFavourites();
      setItems(data);
    } catch (err) {
      showToast(extractErrorMessage(err, 'Unable to load favourites.'), 'error');
    } finally {
      setLoading(false);
    }
  }, [profile, showToast]);

  useEffect(() => {
    void loadFavourites();
  }, [loadFavourites]);

  const remove = async (id: number) => {
    try {
      await api.removeFromFavourites(id);
      setItems((prev) => prev.filter((item) => item.id !== id));
      showToast('Removed from favourites.');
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
          <Heart className="w-8 h-8 text-[#FB7185] mx-auto" aria-hidden="true" />
          <h1 className="font-display text-2xl font-bold text-white">Your Favourites</h1>
          <p className="text-sm text-slate-400">
            Sign in to save favourite films. Favourites boost similar genres in your personalized
            recommendations.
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
      <div className="space-y-1">
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-tight">
          Favourite Movies
        </h1>
        <p className="text-sm text-slate-400 tabular-nums">
          {items.length} {items.length === 1 ? 'movie' : 'movies'} saved as favourites
        </p>
      </div>

      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="aspect-[2/3] rounded-xl bg-[#12121D] animate-pulse" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="py-16 text-center rounded-2xl bg-[#12121D] border border-white/[0.08] space-y-3">
          <p className="font-display text-xl font-semibold text-white">No favourites yet</p>
          <p className="text-sm text-slate-400">
            Tap the heart icon on movies you love to keep them here and sharpen recommendations.
          </p>
          <Link
            to="/discover"
            className="inline-block mt-2 px-4 py-2 text-xs font-semibold text-white bg-[#7C3AED] rounded-lg"
          >
            Explore Movies
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
          {items.map((item) => (
            <article
              key={item.id}
              className="group flex flex-col bg-[#12121D] rounded-xl border border-white/[0.08] overflow-hidden"
            >
              <Link to={`/movies/${item.movie.id}`} className="block overflow-hidden">
                <MoviePoster movie={item.movie} />
              </Link>
              <div className="p-3.5 flex flex-col gap-2 flex-1">
                <Link
                  to={`/movies/${item.movie.id}`}
                  className="font-display text-[15px] font-semibold text-white hover:text-[#C4B5FD] line-clamp-1"
                >
                  {item.movie.title}
                </Link>
                <div className="text-xs text-slate-400">
                  {item.movie.releaseYear} · {item.movie.genres[0]?.name ?? 'Cinema'} ·{' '}
                  <span className="font-mono tabular-nums text-amber-300">
                    {item.movie.rating.toFixed(1)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => remove(item.id)}
                  className="mt-auto pt-2 inline-flex items-center gap-1.5 text-xs text-rose-300 hover:text-rose-200 border-t border-white/[0.06]"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Remove
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
