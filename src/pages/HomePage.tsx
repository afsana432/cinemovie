import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  Search,
  Sparkles,
  Star,
} from 'lucide-react';
import { MovieCard } from '../components/MovieCard.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { api, extractErrorMessage } from '../services/api.ts';
import type { Genre, Movie, RecommendedMovie } from '../types.ts';

function MovieRowSkeleton() {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
      {Array.from({ length: 6 }).map((_, idx) => (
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
  );
}

export function HomePage() {
  const { profile } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [trending, setTrending] = useState<Movie[]>([]);
  const [popular, setPopular] = useState<Movie[]>([]);
  const [topRated, setTopRated] = useState<Movie[]>([]);
  const [upcoming, setUpcoming] = useState<Movie[]>([]);
  const [genres, setGenres] = useState<Genre[]>([]);
  const [selectedGenre, setSelectedGenre] = useState<string>('Science Fiction');
  const [genreMovies, setGenreMovies] = useState<Movie[]>([]);
  const [recommendations, setRecommendations] = useState<RecommendedMovie[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [genreLoading, setGenreLoading] = useState(false);
  const [heroSaved, setHeroSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const loadHome = async () => {
      setLoading(true);
      setError(null);
      try {
        const [t, p, tr, u, g] = await Promise.all([
          api.getTrending(),
          api.getPopular(),
          api.getTopRated(),
          api.getUpcoming(),
          api.getGenres(),
        ]);
        if (!active) return;
        setTrending(t);
        setPopular(p);
        setTopRated(tr);
        setUpcoming(u);
        setGenres(g);
        if (t[0]) {
          setHeroSaved(Boolean(t[0].inWatchlist));
        }
      } catch (err) {
        if (active) setError(extractErrorMessage(err, 'Unable to load movies.'));
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadHome();
    return () => {
      active = false;
    };
  }, [profile?.id]);

  useEffect(() => {
    if (!profile) {
      setRecommendations([]);
      return;
    }
    let active = true;
    api
      .getRecommendations(6)
      .then((res) => {
        if (active) setRecommendations(res.recommendations);
      })
      .catch(() => {
        if (active) setRecommendations([]);
      });
    return () => {
      active = false;
    };
  }, [profile]);

  useEffect(() => {
    let active = true;
    setGenreLoading(true);
    api
      .discoverMovies({ genre: selectedGenre, sort: 'rating' })
      .then((res) => {
        if (active) setGenreMovies(res.movies.slice(0, 6));
      })
      .catch(() => {
        if (active) setGenreMovies([]);
      })
      .finally(() => {
        if (active) setGenreLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedGenre]);

  const heroMovie = trending[0] ?? popular[0] ?? null;

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (q) {
      navigate(`/discover?q=${encodeURIComponent(q)}`);
    } else {
      navigate('/discover');
    }
  };

  const handleHeroWatchlist = async () => {
    if (!heroMovie) return;
    if (!profile) {
      showToast('Sign in to add movies to your watchlist.', 'error');
      navigate('/auth');
      return;
    }
    try {
      if (heroSaved) {
        await api.removeFromWatchlist(heroMovie.id);
        setHeroSaved(false);
        showToast(`Removed "${heroMovie.title}" from watchlist.`);
      } else {
        await api.addToWatchlist(heroMovie.id, 'planned');
        setHeroSaved(true);
        showToast(`Added "${heroMovie.title}" to watchlist.`);
      }
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  return (
    <div className="w-full">
      {/* Cinematic Hero Section */}
      <section className="relative min-h-[540px] lg:min-h-[600px] flex items-end overflow-hidden border-b border-white/[0.06]">
        <img
          src={
            heroMovie?.backdropPath ||
            '/src/assets/images/hero_cinematic_backdrop_1798645566614.jpg'
          }
          alt={heroMovie ? `${heroMovie.title} backdrop` : 'Featured cinema scene'}
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-center"
        />
        <div
          className="absolute inset-0 bg-gradient-to-r from-[#0B0B12] via-[#0B0B12]/78 to-[#0B0B12]/25"
          aria-hidden="true"
        />
        <div
          className="absolute inset-0 bg-gradient-to-t from-[#0B0B12] via-transparent to-[#0B0B12]/40"
          aria-hidden="true"
        />

        <div className="relative z-10 max-w-[1360px] mx-auto w-full px-5 sm:px-8 pt-24 pb-14 lg:pb-16 flex flex-col gap-6">
          <div className="max-w-2xl space-y-4">
            <p className="text-sm font-medium text-[#C4B5FD]">
              Discover Movies That Match Your Mood
            </p>
            <h1 className="hero-headline font-display text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-white leading-[1.06]">
              {heroMovie?.title ?? 'Curated Cinema, Matched to You'}
            </h1>
            {heroMovie && (
              <div className="flex flex-wrap items-center gap-2 text-sm text-slate-300">
                <span className="tabular-nums">{heroMovie.releaseYear}</span>
                <span aria-hidden="true">·</span>
                <span>{heroMovie.genres.map((g) => g.name).join(', ')}</span>
                {heroMovie.runtime && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{heroMovie.runtime} min</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-amber-300 font-mono tabular-nums">
                  <Star className="w-3.5 h-3.5 fill-amber-300 text-amber-300" aria-hidden="true" />
                  {heroMovie.rating.toFixed(1)}
                </span>
              </div>
            )}
            <p className="text-base text-slate-300 leading-relaxed max-w-xl line-clamp-3">
              {heroMovie?.overview ??
                'Explore trending releases, rate films you love, and receive transparent recommendations tailored to your genres and viewing history.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {heroMovie && (
              <Link
                to={`/movies/${heroMovie.id}`}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-gradient-to-r from-[#7C3AED] to-[#E11D48] hover:opacity-95 rounded-lg transition-opacity whitespace-nowrap"
              >
                View Details
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            )}
            {heroMovie && (
              <button
                type="button"
                onClick={handleHeroWatchlist}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-white/10 hover:bg-white/15 backdrop-blur-sm border border-white/15 rounded-lg transition-colors whitespace-nowrap"
              >
                {heroSaved ? (
                  <>
                    <BookmarkCheck className="w-4 h-4 text-[#C4B5FD]" aria-hidden="true" />
                    In Watchlist
                  </>
                ) : (
                  <>
                    <Bookmark className="w-4 h-4" aria-hidden="true" />
                    Add to Watchlist
                  </>
                )}
              </button>
            )}
          </div>

          {/* Search bar */}
          <form onSubmit={handleSearchSubmit} className="max-w-xl pt-2">
            <div className="relative flex items-center">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-4 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search movies by title, director, or theme..."
                className="w-full h-12 pl-11 pr-28 bg-[#12121D]/90 backdrop-blur-md text-sm text-white placeholder:text-slate-400 border border-white/15 rounded-xl focus:outline-none focus:border-[#8B5CF6] transition-colors"
              />
              <button
                type="submit"
                className="absolute right-2 px-4 py-1.5 text-xs font-semibold text-white bg-[#7C3AED] hover:bg-[#6D28D9] rounded-lg transition-colors"
              >
                Search
              </button>
            </div>
          </form>
        </div>
      </section>

      <div className="max-w-[1360px] mx-auto px-5 sm:px-8 py-14 space-y-16">
        {error && (
          <div className="p-4 rounded-xl bg-rose-950/50 border border-[#E11D48]/40 text-sm text-rose-200">
            {error}
          </div>
        )}

        {/* Personalized Recommendations Band */}
        <section className="space-y-5">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-white tracking-tight">
                Recommended For You
              </h2>
              <p className="text-sm text-slate-400 mt-1">
                {profile
                  ? 'Ranked dynamically from your favourite genres and ratings.'
                  : 'Sign in and pick your favourite genres to unlock personalized scoring.'}
              </p>
            </div>
            <Link
              to={profile ? '/recommendations' : '/auth'}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[#C4B5FD] hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              {profile ? 'See all picks' : 'Get started'}
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>

          {profile ? (
            recommendations.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
                {recommendations.map((movie) => (
                  <MovieCard
                    key={movie.id}
                    movie={movie}
                    matchScore={movie.recommendationScore}
                    reason={movie.reason}
                  />
                ))}
              </div>
            ) : (
              <MovieRowSkeleton />
            )
          ) : (
            <div className="p-6 sm:p-8 rounded-2xl bg-gradient-to-r from-[#1A1330] via-[#151225] to-[#23121E] border border-white/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
              <div className="space-y-2 max-w-xl">
                <div className="inline-flex items-center gap-2 text-sm font-medium text-[#C4B5FD]">
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                  Personalized Recommendation Engine
                </div>
                <p className="text-sm text-slate-300 leading-relaxed">
                  Rate films you have watched and choose preferred genres. CineMatch combines TF-IDF
                  content similarity (35%), genre preference (25%), collaborative filtering (20%),
                  popularity (10%), and recency (10%) to rank what you should watch next.
                </p>
              </div>
              <Link
                to="/auth"
                className="px-5 py-2.5 text-sm font-semibold text-white bg-gradient-to-r from-[#7C3AED] to-[#E11D48] rounded-lg hover:opacity-95 transition-opacity whitespace-nowrap shrink-0"
              >
                Sign In to Personalize
              </Link>
            </div>
          )}
        </section>

        {/* Trending Movies */}
        <section className="space-y-5">
          <div className="flex items-end justify-between gap-4">
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-white tracking-tight">
              Trending Movies
            </h2>
            <Link
              to="/discover?sort=popularity"
              className="text-sm font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap"
            >
              Browse all
            </Link>
          </div>
          {loading ? (
            <MovieRowSkeleton />
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
              {trending.slice(0, 6).map((movie) => (
                <MovieCard key={movie.id} movie={movie} />
              ))}
            </div>
          )}
        </section>

        {/* Popular Movies */}
        <section className="space-y-5">
          <div className="flex items-end justify-between gap-4">
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-white tracking-tight">
              Popular Movies
            </h2>
            <Link
              to="/discover"
              className="text-sm font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap"
            >
              Explore catalog
            </Link>
          </div>
          {loading ? (
            <MovieRowSkeleton />
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
              {popular.slice(0, 6).map((movie) => (
                <MovieCard key={movie.id} movie={movie} />
              ))}
            </div>
          )}
        </section>

        {/* Top Rated Movies */}
        <section className="space-y-5">
          <div className="flex items-end justify-between gap-4">
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-white tracking-tight">
              Top Rated Movies
            </h2>
            <Link
              to="/discover?sort=rating"
              className="text-sm font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap"
            >
              Highest rated
            </Link>
          </div>
          {loading ? (
            <MovieRowSkeleton />
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
              {topRated.slice(0, 6).map((movie) => (
                <MovieCard key={movie.id} movie={movie} />
              ))}
            </div>
          )}
        </section>

        {/* Browse by Genre */}
        <section className="space-y-5">
          <div className="space-y-4">
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-white tracking-tight">
              Explore by Genre
            </h2>
            <div className="flex flex-wrap gap-2">
              {genres.map((genre) => {
                const active = selectedGenre === genre.name;
                return (
                  <button
                    key={genre.id}
                    type="button"
                    onClick={() => setSelectedGenre(genre.name)}
                    className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#7C3AED] border-[#A78BFA]/60 text-white'
                        : 'bg-[#12121D] border-white/10 text-slate-300 hover:text-white hover:border-white/25'
                    }`}
                  >
                    {genre.name}
                  </button>
                );
              })}
            </div>
          </div>

          {genreLoading ? (
            <MovieRowSkeleton />
          ) : genreMovies.length > 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
              {genreMovies.map((movie) => (
                <MovieCard key={movie.id} movie={movie} />
              ))}
            </div>
          ) : (
            <p className="text-sm text-slate-400 py-6">
              No movies found in {selectedGenre} yet.
            </p>
          )}
        </section>

        {/* Upcoming Movies */}
        {upcoming.length > 0 && (
          <section className="space-y-5">
            <div className="flex items-end justify-between gap-4">
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-white tracking-tight">
                Upcoming Releases
              </h2>
              <Link
                to="/discover?sort=release_date"
                className="text-sm font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap"
              >
                Release calendar
              </Link>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
              {upcoming.slice(0, 4).map((movie) => (
                <MovieCard key={movie.id} movie={movie} />
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
