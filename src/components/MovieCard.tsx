import { useState, type MouseEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bookmark, BookmarkCheck, Heart, Star } from 'lucide-react';
import { MoviePoster } from './MoviePoster.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { api, extractErrorMessage } from '../services/api.ts';
import type { Movie } from '../types.ts';

interface MovieCardProps {
  movie: Movie;
  matchScore?: number;
  reason?: string;
  onUpdated?: () => void;
}

export function MovieCard({ movie, matchScore, reason, onUpdated }: MovieCardProps) {
  const { profile } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [inWatchlist, setInWatchlist] = useState(Boolean(movie.inWatchlist));
  const [isFavourite, setIsFavourite] = useState(Boolean(movie.isFavourite));
  const [busy, setBusy] = useState<'wl' | 'fav' | null>(null);

  const handleWatchlist = async (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!profile) {
      showToast('Sign in to save movies to your watchlist.', 'error');
      navigate('/auth');
      return;
    }
    setBusy('wl');
    try {
      if (inWatchlist) {
        await api.removeFromWatchlist(movie.id);
        setInWatchlist(false);
        showToast(`Removed "${movie.title}" from watchlist.`);
      } else {
        await api.addToWatchlist(movie.id, 'planned');
        setInWatchlist(true);
        showToast(`Added "${movie.title}" to watchlist.`);
      }
      onUpdated?.();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleFavourite = async (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!profile) {
      showToast('Sign in to favourite movies.', 'error');
      navigate('/auth');
      return;
    }
    setBusy('fav');
    try {
      if (isFavourite) {
        await api.removeFromFavourites(movie.id);
        setIsFavourite(false);
        showToast(`Removed "${movie.title}" from favourites.`);
      } else {
        await api.addToFavourites(movie.id);
        setIsFavourite(true);
        showToast(`Added "${movie.title}" to favourites.`);
      }
      onUpdated?.();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setBusy(null);
    }
  };

  const primaryGenre = movie.genres?.[0]?.name ?? 'Cinema';

  return (
    <article className="group flex flex-col bg-[#12121D] rounded-xl border border-white/[0.07] overflow-hidden transition-all duration-200 hover:border-[#8B5CF6]/45 hover:-translate-y-0.5">
      <Link to={`/movies/${movie.id}`} className="relative block overflow-hidden focus:outline-none">
        <MoviePoster movie={movie} />

        {/* Quick hover/focus action buttons */}
        <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleFavourite}
            disabled={busy === 'fav'}
            aria-label={isFavourite ? 'Remove from favourites' : 'Add to favourites'}
            className={`w-9 h-9 rounded-full flex items-center justify-center backdrop-blur-md border transition-colors ${
              isFavourite
                ? 'bg-[#E11D48] border-[#FB7185]/60 text-white'
                : 'bg-[#0B0B12]/70 border-white/15 text-white/85 hover:bg-[#E11D48]/85 hover:text-white'
            }`}
          >
            <Heart className={`w-4 h-4 ${isFavourite ? 'fill-current' : ''}`} />
          </button>
          <button
            type="button"
            onClick={handleWatchlist}
            disabled={busy === 'wl'}
            aria-label={inWatchlist ? 'Remove from watchlist' : 'Add to watchlist'}
            className={`w-9 h-9 rounded-full flex items-center justify-center backdrop-blur-md border transition-colors ${
              inWatchlist
                ? 'bg-[#7C3AED] border-[#A78BFA]/60 text-white'
                : 'bg-[#0B0B12]/70 border-white/15 text-white/85 hover:bg-[#7C3AED]/85 hover:text-white'
            }`}
          >
            {inWatchlist ? <BookmarkCheck className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
          </button>
        </div>
      </Link>

      <div className="flex flex-col flex-1 p-3.5 gap-2">
        <Link
          to={`/movies/${movie.id}`}
          className="font-display text-[15px] font-semibold text-white leading-snug line-clamp-1 hover:text-[#C4B5FD] transition-colors"
        >
          {movie.title}
        </Link>

        {/* Zero-pill clean inline metadata */}
        <div className="flex items-center gap-1.5 text-xs text-slate-400">
          <span className="tabular-nums">{movie.releaseYear}</span>
          <span aria-hidden="true">·</span>
          <span className="truncate">{primaryGenre}</span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1 text-amber-300 font-mono tabular-nums shrink-0">
            <Star className="w-3 h-3 fill-amber-300 text-amber-300" aria-hidden="true" />
            {movie.rating.toFixed(1)}
          </span>
        </div>

        {typeof matchScore === 'number' && (
          <div className="text-xs font-mono tabular-nums text-[#C4B5FD]">
            {matchScore.toFixed(0)}% match score
          </div>
        )}

        {reason && <p className="text-xs text-slate-400 leading-relaxed line-clamp-2">{reason}</p>}

        <div className="mt-auto pt-2 flex items-center justify-between border-t border-white/[0.06]">
          <Link
            to={`/movies/${movie.id}`}
            className="text-xs font-medium text-slate-200 hover:text-white transition-colors whitespace-nowrap"
          >
            View details
          </Link>
          <span className="text-[11px] text-slate-500">
            {inWatchlist ? (movie.watchlistStatus === 'watched' ? 'Watched' : 'Saved') : 'Discover'}
          </span>
        </div>
      </div>
    </article>
  );
}
