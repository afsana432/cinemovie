import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  Clock,
  Heart,
  Play,
  Star,
  Trash2,
} from 'lucide-react';
import { MovieCard } from '../components/MovieCard.tsx';
import { MoviePoster } from '../components/MoviePoster.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { api, extractErrorMessage } from '../services/api.ts';
import type { Movie, ReviewItem } from '../types.ts';

function isSafeTrailerUrl(url: string | null): boolean {
  if (!url) return false;
  return url.startsWith('https://www.youtube.com/embed/');
}

export function MovieDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const movieId = Number(id);
  const { profile } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [movie, setMovie] = useState<Movie | null>(null);
  const [similar, setSimilar] = useState<Movie[]>([]);
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [avgUserRating, setAvgUserRating] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showTrailer, setShowTrailer] = useState(false);

  // Review form state
  const [ratingValue, setRatingValue] = useState(5);
  const [reviewText, setReviewText] = useState('');
  const [editingReviewId, setEditingReviewId] = useState<number | null>(null);
  const [submittingReview, setSubmittingReview] = useState(false);

  const loadMovie = useCallback(async () => {
    if (!Number.isInteger(movieId) || movieId <= 0) {
      setError('Invalid movie identifier.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [detailRes, reviewRes] = await Promise.all([
        api.getMovieDetails(movieId),
        api.getMovieReviews(movieId),
      ]);
      setMovie(detailRes.movie);
      setSimilar(detailRes.similar);
      setReviews(reviewRes.reviews);
      setAvgUserRating(reviewRes.averageRating);

      const mine = reviewRes.reviews.find((r) => r.isOwner);
      if (mine) {
        setEditingReviewId(mine.id);
        setRatingValue(mine.ratingValue);
        setReviewText(mine.review);
      } else {
        setEditingReviewId(null);
        setRatingValue(5);
        setReviewText('');
      }
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to load movie details.'));
    } finally {
      setLoading(false);
    }
  }, [movieId]);

  useEffect(() => {
    void loadMovie();
    setShowTrailer(false);
  }, [loadMovie, profile?.id]);

  const requireLogin = () => {
    showToast('Please sign in to save your activity.', 'error');
    navigate('/auth');
  };

  const handleToggleWatchlist = async () => {
    if (!movie) return;
    if (!profile) return requireLogin();
    try {
      if (movie.inWatchlist) {
        await api.removeFromWatchlist(movie.id);
        setMovie({ ...movie, inWatchlist: false, watchlistStatus: null });
        showToast('Removed from watchlist.');
      } else {
        await api.addToWatchlist(movie.id, 'planned');
        setMovie({ ...movie, inWatchlist: true, watchlistStatus: 'planned' });
        showToast('Added to watchlist.');
      }
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const handleToggleFavourite = async () => {
    if (!movie) return;
    if (!profile) return requireLogin();
    try {
      if (movie.isFavourite) {
        await api.removeFromFavourites(movie.id);
        setMovie({ ...movie, isFavourite: false });
        showToast('Removed from favourites.');
      } else {
        await api.addToFavourites(movie.id);
        setMovie({ ...movie, isFavourite: true });
        showToast('Added to favourites.');
      }
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const handleMarkWatched = async () => {
    if (!movie) return;
    if (!profile) return requireLogin();
    try {
      await api.markWatched(movie.id);
      setMovie({ ...movie, isWatched: true, inWatchlist: true, watchlistStatus: 'watched' });
      showToast('Marked as watched. Your recommendations will adapt.');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const handleReviewSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!movie) return;
    if (!profile) return requireLogin();

    setSubmittingReview(true);
    try {
      if (editingReviewId) {
        await api.updateRating(editingReviewId, {
          ratingValue,
          review: reviewText.trim(),
        });
        showToast('Review updated successfully.');
      } else {
        await api.saveRating({
          movieId: movie.id,
          ratingValue,
          review: reviewText.trim(),
        });
        showToast('Rating and review saved.');
      }
      await loadMovie();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleDeleteReview = async (reviewId: number) => {
    try {
      await api.deleteRating(reviewId);
      showToast('Review deleted.');
      await loadMovie();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  if (loading) {
    return (
      <div className="max-w-[1360px] mx-auto px-5 sm:px-8 py-14 space-y-6 animate-pulse">
        <div className="h-8 w-40 bg-white/[0.06] rounded" />
        <div className="h-80 w-full bg-white/[0.05] rounded-2xl" />
      </div>
    );
  }

  if (error || !movie) {
    return (
      <div className="max-w-[1360px] mx-auto px-5 sm:px-8 py-20 text-center space-y-4">
        <h1 className="font-display text-2xl font-semibold text-white">
          {error ?? 'Movie not found'}
        </h1>
        <Link
          to="/discover"
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#7C3AED] rounded-lg"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Discover
        </Link>
      </div>
    );
  }

  const canPlayTrailer = isSafeTrailerUrl(movie.trailerUrl);

  return (
    <div>
      {/* Backdrop Header */}
      <section className="relative border-b border-white/[0.08] overflow-hidden">
        {movie.backdropPath && (
          <img
            src={movie.backdropPath}
            alt=""
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-35"
          />
        )}
        <div
          className="absolute inset-0 bg-gradient-to-t from-[#0B0B12] via-[#0B0B12]/80 to-[#0B0B12]/65"
          aria-hidden="true"
        />

        <div className="relative z-10 max-w-[1360px] mx-auto px-5 sm:px-8 py-10 space-y-8">
          <Link
            to="/discover"
            className="inline-flex items-center gap-1.5 text-sm text-slate-300 hover:text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            Back to movies
          </Link>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
            <div className="md:col-span-3 max-w-[260px] w-full rounded-xl overflow-hidden border border-white/15 shadow-2xl">
              <MoviePoster movie={movie} />
            </div>

            <div className="md:col-span-9 space-y-5">
              <div className="space-y-3">
                <h1 className="font-display text-3xl sm:text-5xl font-bold text-white tracking-tight hero-headline">
                  {movie.title}
                </h1>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-slate-300">
                  <span className="tabular-nums">{movie.releaseDate || movie.releaseYear}</span>
                  <span aria-hidden="true">·</span>
                  <span>{movie.genres.map((g) => g.name).join(', ')}</span>
                  {movie.runtime && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Clock className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                        {movie.runtime} min
                      </span>
                    </>
                  )}
                </div>
              </div>

              {/* Ratings row */}
              <div className="flex flex-wrap items-center gap-6 py-2">
                <div className="flex items-center gap-2">
                  <Star className="w-5 h-5 fill-amber-300 text-amber-300" aria-hidden="true" />
                  <div>
                    <div className="font-mono text-lg font-semibold text-white tabular-nums">
                      {movie.rating.toFixed(1)} / 10
                    </div>
                    <div className="text-xs text-slate-400">Catalog rating</div>
                  </div>
                </div>
                <div className="h-8 w-px bg-white/10" aria-hidden="true" />
                <div>
                  <div className="font-mono text-lg font-semibold text-[#C4B5FD] tabular-nums">
                    {avgUserRating !== null ? `${avgUserRating.toFixed(1)} / 5` : 'No ratings'}
                  </div>
                  <div className="text-xs text-slate-400 tabular-nums">
                    Community ({reviews.length} {reviews.length === 1 ? 'review' : 'reviews'})
                  </div>
                </div>
                {movie.director && (
                  <>
                    <div className="h-8 w-px bg-white/10" aria-hidden="true" />
                    <div>
                      <div className="text-sm font-medium text-white">{movie.director}</div>
                      <div className="text-xs text-slate-400">Director</div>
                    </div>
                  </>
                )}
              </div>

              <p className="text-base text-slate-200 leading-relaxed max-w-3xl">{movie.overview}</p>

              {/* Actions */}
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleToggleWatchlist}
                  className={`inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    movie.inWatchlist
                      ? 'bg-[#7C3AED] text-white'
                      : 'bg-white text-[#0B0B12] hover:bg-slate-200'
                  }`}
                >
                  {movie.inWatchlist ? (
                    <>
                      <BookmarkCheck className="w-4 h-4" aria-hidden="true" />
                      In Watchlist
                    </>
                  ) : (
                    <>
                      <Bookmark className="w-4 h-4" aria-hidden="true" />
                      Add to Watchlist
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleToggleFavourite}
                  className={`inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg border transition-colors whitespace-nowrap ${
                    movie.isFavourite
                      ? 'bg-[#E11D48] border-[#FB7185]/60 text-white'
                      : 'bg-white/10 border-white/15 text-white hover:bg-white/15'
                  }`}
                >
                  <Heart className={`w-4 h-4 ${movie.isFavourite ? 'fill-current' : ''}`} aria-hidden="true" />
                  {movie.isFavourite ? 'Favourited' : 'Favourite'}
                </button>

                <button
                  type="button"
                  onClick={handleMarkWatched}
                  className={`inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg border transition-colors whitespace-nowrap ${
                    movie.isWatched
                      ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                      : 'bg-white/[0.06] border-white/15 text-slate-200 hover:bg-white/12'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  {movie.isWatched ? 'Watched' : 'Mark as Watched'}
                </button>

                {canPlayTrailer && (
                  <button
                    type="button"
                    onClick={() => setShowTrailer((prev) => !prev)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg border border-[#8B5CF6]/50 text-[#C4B5FD] hover:bg-[#8B5CF6]/15 transition-colors whitespace-nowrap"
                  >
                    <Play className="w-4 h-4" aria-hidden="true" />
                    {showTrailer ? 'Hide Trailer' : 'Watch Trailer'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="max-w-[1360px] mx-auto px-5 sm:px-8 py-12 space-y-14">
        {/* Inline Trailer Player */}
        {showTrailer && canPlayTrailer && movie.trailerUrl && (
          <section className="space-y-3">
            <h2 className="font-display text-2xl font-semibold text-white">Official Trailer</h2>
            <div className="aspect-video w-full max-w-4xl rounded-2xl overflow-hidden border border-white/10 bg-black">
              <iframe
                src={movie.trailerUrl}
                title={`${movie.title} trailer`}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className="w-full h-full border-0"
              />
            </div>
          </section>
        )}

        {/* Cast */}
        {movie.cast.length > 0 && (
          <section className="space-y-4">
            <h2 className="font-display text-2xl font-semibold text-white">Cast</h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              {movie.cast.map((member, idx) => (
                <div
                  key={`${member.name}-${idx}`}
                  className="p-4 rounded-xl bg-[#12121D] border border-white/[0.07]"
                >
                  <div className="font-medium text-sm text-white">{member.name}</div>
                  <div className="text-xs text-slate-400 mt-1">{member.character}</div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Ratings & Reviews */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-5 space-y-4">
            <h2 className="font-display text-2xl font-semibold text-white">
              {editingReviewId ? 'Edit Your Rating & Review' : 'Rate & Review'}
            </h2>
            <form
              onSubmit={handleReviewSubmit}
              className="p-5 rounded-2xl bg-[#12121D] border border-white/[0.08] space-y-4"
            >
              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-300">Your rating</label>
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setRatingValue(star)}
                      aria-label={`Rate ${star} star${star > 1 ? 's' : ''}`}
                      className="p-1 transition-transform hover:scale-110"
                    >
                      <Star
                        className={`w-7 h-7 ${
                          star <= ratingValue
                            ? 'fill-amber-300 text-amber-300'
                            : 'text-slate-600'
                        }`}
                      />
                    </button>
                  ))}
                  <span className="ml-2 font-mono text-sm text-slate-300 tabular-nums">
                    {ratingValue} / 5
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <label htmlFor="review-text" className="block text-xs font-medium text-slate-300">
                  Written review (optional)
                </label>
                <textarea
                  id="review-text"
                  rows={4}
                  maxLength={1500}
                  value={reviewText}
                  onChange={(e) => setReviewText(e.target.value)}
                  placeholder="Share what stood out — pacing, cinematography, performances..."
                  className="w-full p-3 bg-[#0B0B12] text-sm text-white placeholder:text-slate-500 border border-white/10 rounded-lg focus:outline-none focus:border-[#8B5CF6]"
                />
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="submit"
                  disabled={submittingReview}
                  className="px-5 py-2.5 text-sm font-semibold text-white bg-gradient-to-r from-[#7C3AED] to-[#E11D48] hover:opacity-95 disabled:opacity-60 rounded-lg transition-opacity"
                >
                  {submittingReview
                    ? 'Saving...'
                    : editingReviewId
                      ? 'Update Review'
                      : 'Submit Rating'}
                </button>
                {editingReviewId && (
                  <button
                    type="button"
                    onClick={() => handleDeleteReview(editingReviewId)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-sm text-rose-300 hover:text-rose-200 hover:bg-rose-500/10 rounded-lg transition-colors"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                    Delete
                  </button>
                )}
              </div>
              {!profile && (
                <p className="text-xs text-slate-400">
                  Sign in to submit ratings and improve your personalized recommendations.
                </p>
              )}
            </form>
          </div>

          <div className="lg:col-span-7 space-y-4">
            <h2 className="font-display text-2xl font-semibold text-white">
              Community Reviews ({reviews.length})
            </h2>
            {reviews.length === 0 ? (
              <div className="p-8 rounded-2xl bg-[#12121D] border border-white/[0.08] text-sm text-slate-400">
                No reviews yet. Be the first to rate and review {movie.title}.
              </div>
            ) : (
              <div className="space-y-3">
                {reviews.map((rev) => (
                  <div
                    key={rev.id}
                    className="p-5 rounded-xl bg-[#12121D] border border-white/[0.07] space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <span className="text-sm font-medium text-white">
                          {rev.fullName || rev.username}
                        </span>
                        <span className="text-xs text-slate-500 ml-2">@{rev.username}</span>
                      </div>
                      <div className="flex items-center gap-1 text-amber-300 font-mono text-xs tabular-nums">
                        <Star className="w-3.5 h-3.5 fill-amber-300" aria-hidden="true" />
                        {rev.ratingValue} / 5
                      </div>
                    </div>
                    {rev.review && (
                      <p className="text-sm text-slate-300 leading-relaxed">{rev.review}</p>
                    )}
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span>{new Date(rev.updatedAt).toLocaleDateString()}</span>
                      {rev.isOwner && <span className="text-[#C4B5FD]">Your review</span>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Similar Movies */}
        {similar.length > 0 && (
          <section className="space-y-5">
            <h2 className="font-display text-2xl font-semibold text-white">Similar Movies</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
              {similar.map((item) => (
                <MovieCard key={item.id} movie={item} />
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
