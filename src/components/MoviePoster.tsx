import { useState } from 'react';
import { Film } from 'lucide-react';
import type { Movie } from '../types.ts';

interface MoviePosterProps {
  movie: Pick<Movie, 'title' | 'releaseYear' | 'posterPath' | 'director' | 'genres' | 'paletteAccent'>;
  className?: string;
}

/**
 * Displays a movie poster image with zero-broken-image fallback.
 * When no external or generated image is set, renders a curated festival-style
 * typographic poster tuned to the movie's accent palette.
 */
export function MoviePoster({ movie, className = '' }: MoviePosterProps) {
  const [failed, setFailed] = useState(false);
  const accent = movie.paletteAccent || '#8B5CF6';
  const showImage = Boolean(movie.posterPath) && !failed;
  const primaryGenre = movie.genres?.[0]?.name ?? 'Feature Film';

  if (showImage && movie.posterPath) {
    return (
      <div className={`relative w-full aspect-[2/3] overflow-hidden bg-[#13131E] ${className}`}>
        <img
          src={movie.posterPath}
          alt={`${movie.title} poster`}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.04]"
        />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#0B0B12]/70 to-transparent" />
      </div>
    );
  }

  return (
    <div
      className={`relative w-full aspect-[2/3] overflow-hidden flex flex-col justify-between p-4 select-none transition-transform duration-300 ease-out group-hover:scale-[1.03] ${className}`}
      style={{
        background: `radial-gradient(circle at 20% 15%, ${accent}55 0%, #141422 52%, #0B0B12 100%)`,
      }}
    >
      {/* Subtle geometric aperture motif */}
      <svg
        aria-hidden="true"
        viewBox="0 0 200 200"
        className="pointer-events-none absolute -right-10 -top-10 w-44 h-44 opacity-[0.14]"
        fill="none"
      >
        <circle cx="100" cy="100" r="80" stroke="white" strokeWidth="1" />
        <circle cx="100" cy="100" r="56" stroke={accent} strokeWidth="1.5" />
        <line x1="100" y1="8" x2="100" y2="192" stroke="white" strokeWidth="0.75" />
        <line x1="8" y1="100" x2="192" y2="100" stroke="white" strokeWidth="0.75" />
      </svg>

      <div className="relative flex items-center justify-between text-[11px] text-white/70">
        <span className="truncate">{primaryGenre}</span>
        <span className="font-mono tabular-nums">{movie.releaseYear}</span>
      </div>

      <div className="relative flex flex-col gap-2">
        <Film className="w-5 h-5 text-white/40" aria-hidden="true" />
        <h4 className="font-display text-lg font-semibold leading-tight text-white line-clamp-3">
          {movie.title}
        </h4>
        {movie.director && (
          <p className="text-[11px] text-white/60 truncate">Directed by {movie.director}</p>
        )}
      </div>
    </div>
  );
}
