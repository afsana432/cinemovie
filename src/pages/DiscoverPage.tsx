import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import { MovieCard } from '../components/MovieCard.tsx';
import { api, extractErrorMessage } from '../services/api.ts';
import type { Genre, Movie } from '../types.ts';

export function DiscoverPage() {
  const [searchParams, setSearchParams] = useSearchParams();

  const [genres, setGenres] = useState<Genre[]>([]);
  const [movies, setMovies] = useState<Movie[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [query, setQuery] = useState(searchParams.get('q') ?? '');
  const [genre, setGenre] = useState(searchParams.get('genre') ?? 'all');
  const [year, setYear] = useState(searchParams.get('year') ?? 'all');
  const [minRating, setMinRating] = useState(Number(searchParams.get('minRating') ?? 0));
  const [sort, setSort] = useState(searchParams.get('sort') ?? 'popularity');

  useEffect(() => {
    api
      .getGenres()
      .then(setGenres)
      .catch(() => setGenres([]));
  }, []);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const params: Record<string, string> = {};
        if (query.trim()) params.q = query.trim();
        if (genre !== 'all') params.genre = genre;
        if (year !== 'all') params.year = year;
        if (minRating > 0) params.minRating = String(minRating);
        if (sort !== 'popularity') params.sort = sort;
        setSearchParams(params, { replace: true });

        const res = await api.discoverMovies({
          q: query.trim() || undefined,
          genre: genre !== 'all' ? genre : undefined,
          year: year !== 'all' ? year : undefined,
          minRating: minRating > 0 ? minRating : undefined,
          sort,
        });
        if (active) setMovies(res.movies);
      } catch (err) {
        if (active) setError(extractErrorMessage(err, 'Unable to load movies.'));
      } finally {
        if (active) setLoading(false);
      }
    }, 220);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [query, genre, year, minRating, sort, setSearchParams]);

  const clearFilters = () => {
    setQuery('');
    setGenre('all');
    setYear('all');
    setMinRating(0);
    setSort('popularity');
  };

  const hasFilters =
    Boolean(query.trim()) || genre !== 'all' || year !== 'all' || minRating > 0 || sort !== 'popularity';

  return (
    <div className="max-w-[1360px] mx-auto px-5 sm:px-8 py-10 space-y-8">
      <div className="space-y-2">
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-tight">
          Discover Movies
        </h1>
        <p className="text-sm text-slate-400">
          Search by title or director, filter by genre, era, and minimum rating, and sort results live.
        </p>
      </div>

      {/* Filter Toolbar */}
      <div className="p-4 sm:p-5 rounded-2xl bg-[#12121D] border border-white/[0.08] space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5 relative">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search title, keyword, or director..."
              className="w-full h-11 pl-10 pr-4 bg-[#0B0B12] text-sm text-white placeholder:text-slate-500 border border-white/10 rounded-lg focus:outline-none focus:border-[#8B5CF6]"
            />
          </div>

          <div className="md:col-span-2">
            <select
              aria-label="Filter by release period"
              value={year}
              onChange={(e) => setYear(e.target.value)}
              className="w-full h-11 px-3 bg-[#0B0B12] text-sm text-white border border-white/10 rounded-lg focus:outline-none focus:border-[#8B5CF6]"
            >
              <option value="all">All Years</option>
              <option value="2020s">2020 – Present</option>
              <option value="2010s">2010 – 2019</option>
              <option value="classic">Before 2010</option>
              <option value="2026">2026</option>
              <option value="2024">2024</option>
              <option value="2023">2023</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              aria-label="Filter by minimum rating"
              value={String(minRating)}
              onChange={(e) => setMinRating(Number(e.target.value))}
              className="w-full h-11 px-3 bg-[#0B0B12] text-sm text-white border border-white/10 rounded-lg focus:outline-none focus:border-[#8B5CF6]"
            >
              <option value="0">Any Rating</option>
              <option value="7">7.0+ Rating</option>
              <option value="7.5">7.5+ Rating</option>
              <option value="8">8.0+ Rating</option>
              <option value="8.5">8.5+ Rating</option>
            </select>
          </div>

          <div className="md:col-span-3 flex gap-2">
            <select
              aria-label="Sort movies"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="flex-1 h-11 px-3 bg-[#0B0B12] text-sm text-white border border-white/10 rounded-lg focus:outline-none focus:border-[#8B5CF6]"
            >
              <option value="popularity">Sort: Popularity</option>
              <option value="rating">Sort: Highest Rated</option>
              <option value="release_date">Sort: Release Date</option>
              <option value="title">Sort: Title (A–Z)</option>
            </select>
            {hasFilters && (
              <button
                type="button"
                onClick={clearFilters}
                aria-label="Clear filters"
                className="h-11 px-3 inline-flex items-center justify-center bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 hover:text-white rounded-lg border border-white/10 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Interactive genre buttons */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-400 mr-1">
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            Genre
          </span>
          <button
            type="button"
            onClick={() => setGenre('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
              genre === 'all'
                ? 'bg-[#7C3AED] border-[#A78BFA]/60 text-white'
                : 'bg-[#0B0B12] border-white/10 text-slate-300 hover:text-white'
            }`}
          >
            All Genres
          </button>
          {genres.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => setGenre(g.name)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                genre === g.name
                  ? 'bg-[#7C3AED] border-[#A78BFA]/60 text-white'
                  : 'bg-[#0B0B12] border-white/10 text-slate-300 hover:text-white'
              }`}
            >
              {g.name}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-950/50 border border-[#E11D48]/40 text-sm text-rose-200">
          {error}
        </div>
      )}

      <div className="flex items-center justify-between text-xs text-slate-400">
        <span className="tabular-nums">
          {loading ? 'Loading movies...' : `${movies.length} movies found`}
        </span>
      </div>

      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
          {Array.from({ length: 10 }).map((_, idx) => (
            <div
              key={idx}
              className="rounded-xl bg-[#12121D] border border-white/[0.06] overflow-hidden animate-pulse"
            >
              <div className="aspect-[2/3] bg-white/[0.05]" />
              <div className="p-3.5 space-y-2">
                <div className="h-4 bg-white/[0.06] rounded w-3/4" />
                <div className="h-3 bg-white/[0.04] rounded w-1/2" />
              </div>
            </div>
          ))}
        </div>
      ) : movies.length > 0 ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
          {movies.map((movie) => (
            <MovieCard key={movie.id} movie={movie} />
          ))}
        </div>
      ) : (
        <div className="py-16 text-center rounded-2xl bg-[#12121D] border border-white/[0.08] space-y-3">
          <p className="font-display text-xl font-semibold text-white">No matching movies</p>
          <p className="text-sm text-slate-400">
            Try adjusting your search keywords, genre, or minimum rating filter.
          </p>
          <button
            type="button"
            onClick={clearFilters}
            className="mt-2 px-4 py-2 text-xs font-semibold text-white bg-[#7C3AED] hover:bg-[#6D28D9] rounded-lg transition-colors"
          >
            Reset filters
          </button>
        </div>
      )}
    </div>
  );
}
