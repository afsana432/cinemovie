import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Bookmark, Check, CheckCircle2, Heart, MessageSquare, Star, User } from 'lucide-react';
import { MovieCard } from '../components/MovieCard.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { api, extractErrorMessage } from '../services/api.ts';
import type { DashboardStats, Genre } from '../types.ts';

export function ProfilePage() {
  const { profile, loading: authLoading, refreshProfile } = useAuth();
  const { showToast } = useToast();

  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [allGenres, setAllGenres] = useState<Genre[]>([]);
  const [selectedGenreIds, setSelectedGenreIds] = useState<number[]>([]);
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [loading, setLoading] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPrefs, setSavingPrefs] = useState(false);

  const loadDashboard = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    try {
      const [dashboard, genresRes, prefsRes] = await Promise.all([
        api.getDashboardStats(),
        api.getGenres(),
        api.getPreferences(),
      ]);
      setStats(dashboard);
      setAllGenres(genresRes);
      setSelectedGenreIds(prefsRes.genreIds);
    } catch (err) {
      showToast(extractErrorMessage(err, 'Unable to load dashboard statistics.'), 'error');
    } finally {
      setLoading(false);
    }
  }, [profile, showToast]);

  useEffect(() => {
    if (profile) {
      setFullName(profile.fullName);
      setUsername(profile.username);
      void loadDashboard();
    }
  }, [profile, loadDashboard]);

  const toggleGenre = (genreId: number) => {
    setSelectedGenreIds((prev) =>
      prev.includes(genreId) ? prev.filter((id) => id !== genreId) : [...prev, genreId],
    );
  };

  const handleSavePreferences = async () => {
    setSavingPrefs(true);
    try {
      const res = await api.savePreferences(selectedGenreIds);
      showToast(res.message);
      await refreshProfile();
      await loadDashboard();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await api.updateProfile({ fullName: fullName.trim(), username: username.trim() });
      showToast('Profile updated.');
      await refreshProfile();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  if (authLoading) {
    return (
      <div className="max-w-[1360px] mx-auto px-5 sm:px-8 py-16 text-sm text-slate-400">
        Loading profile...
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="max-w-[1360px] mx-auto px-5 sm:px-8 py-20">
        <div className="max-w-xl mx-auto p-8 rounded-2xl bg-[#12121D] border border-white/[0.08] text-center space-y-4">
          <User className="w-8 h-8 text-[#A78BFA] mx-auto" aria-hidden="true" />
          <h1 className="font-display text-2xl font-bold text-white">Your Profile & Dashboard</h1>
          <p className="text-sm text-slate-400">
            Sign in to view your viewing analytics, manage favourite genres, and edit your profile.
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
    <div className="max-w-[1360px] mx-auto px-5 sm:px-8 py-10 space-y-10">
      {/* Header */}
      <div className="space-y-1">
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-tight">
          {profile.fullName || profile.username}
        </h1>
        <p className="text-sm text-slate-400">
          @{profile.username} · {profile.email}
        </p>
      </div>

      {/* 4-column KPI summary strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: 'Movies Watched',
            value: stats?.totals.watched ?? 0,
            icon: CheckCircle2,
            accent: 'text-emerald-300',
          },
          {
            label: 'In Watchlist',
            value: stats?.totals.watchlist ?? 0,
            icon: Bookmark,
            accent: 'text-[#A78BFA]',
          },
          {
            label: 'Favourite Movies',
            value: stats?.totals.favourites ?? 0,
            icon: Heart,
            accent: 'text-[#FB7185]',
          },
          {
            label: 'Reviews Submitted',
            value: stats?.totals.reviews ?? 0,
            icon: MessageSquare,
            accent: 'text-amber-300',
          },
        ].map(({ label, value, icon: Icon, accent }) => (
          <div
            key={label}
            className="p-5 rounded-xl bg-[#12121D] border border-white/[0.08] flex items-center justify-between"
          >
            <div className="space-y-1">
              <div className="text-xs text-slate-400">{label}</div>
              <div className="font-mono text-3xl font-semibold text-white tabular-nums">
                {loading && !stats ? '—' : value}
              </div>
            </div>
            <Icon className={`w-6 h-6 ${accent}`} aria-hidden="true" />
          </div>
        ))}
      </section>

      {/* Recharts Analytics Grid */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="p-5 rounded-2xl bg-[#12121D] border border-white/[0.08] space-y-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">Genre Preference Score</h2>
            <p className="text-xs text-slate-400">Weighted from your genres, watches & ratings</p>
          </div>
          <div className="h-60 w-full">
            {stats && stats.genrePreferencesChart.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats.genrePreferencesChart} layout="vertical" margin={{ left: 10, right: 16 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" horizontal={false} />
                  <XAxis type="number" stroke="#94a3b8" fontSize={11} />
                  <YAxis type="category" dataKey="genre" stroke="#cbd5e1" fontSize={11} width={96} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#13131E',
                      border: '1px solid rgba(255,255,255,0.12)',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="score" fill="#8B5CF6" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-slate-500 text-center px-4">
                Select favourite genres below or rate movies to populate your chart.
              </div>
            )}
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-[#12121D] border border-white/[0.08] space-y-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">Rating Distribution</h2>
            <p className="text-xs text-slate-400">Breakdown of your 1–5 star ratings</p>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats?.ratingDistribution ?? []} margin={{ top: 8, right: 10, left: -18 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
                <XAxis dataKey="rating" stroke="#cbd5e1" fontSize={11} />
                <YAxis stroke="#94a3b8" fontSize={11} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#13131E',
                    border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="count" fill="#E11D48" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-[#12121D] border border-white/[0.08] space-y-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">Monthly Watched Movies</h2>
            <p className="text-xs text-slate-400">Activity over the last 6 months</p>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={stats?.monthlyWatched ?? []} margin={{ top: 8, right: 10, left: -18 }}>
                <defs>
                  <linearGradient id="watchGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#8B5CF6" stopOpacity={0.5} />
                    <stop offset="95%" stopColor="#8B5CF6" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
                <XAxis dataKey="month" stroke="#cbd5e1" fontSize={11} />
                <YAxis stroke="#94a3b8" fontSize={11} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#13131E',
                    border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="count"
                  stroke="#A78BFA"
                  strokeWidth={2}
                  fillOpacity={1}
                  fill="url(#watchGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Preferences & Profile Form */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 p-6 rounded-2xl bg-[#12121D] border border-white/[0.08] space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-xl font-semibold text-white">Favourite Genres</h2>
              <p className="text-sm text-slate-400 mt-1">
                Select multiple genres to shape your personalized recommendations.
              </p>
            </div>
            <span className="text-xs font-mono text-slate-400 tabular-nums shrink-0">
              {selectedGenreIds.length} selected
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {allGenres.map((genre) => {
              const selected = selectedGenreIds.includes(genre.id);
              return (
                <button
                  key={genre.id}
                  type="button"
                  onClick={() => toggleGenre(genre.id)}
                  className={`flex items-center justify-between px-3.5 py-2.5 text-sm font-medium rounded-lg border transition-colors ${
                    selected
                      ? 'bg-[#7C3AED]/25 border-[#8B5CF6] text-white'
                      : 'bg-[#0B0B12] border-white/10 text-slate-300 hover:border-white/25 hover:text-white'
                  }`}
                >
                  <span>{genre.name}</span>
                  {selected && <Check className="w-4 h-4 text-[#C4B5FD]" aria-hidden="true" />}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleSavePreferences}
            disabled={savingPrefs}
            className="px-5 py-2.5 text-sm font-semibold text-white bg-gradient-to-r from-[#7C3AED] to-[#E11D48] hover:opacity-95 disabled:opacity-60 rounded-lg transition-opacity"
          >
            {savingPrefs ? 'Saving Preferences...' : 'Save Genre Preferences'}
          </button>
        </div>

        <form
          onSubmit={handleSaveProfile}
          className="lg:col-span-5 p-6 rounded-2xl bg-[#12121D] border border-white/[0.08] space-y-4"
        >
          <h2 className="font-display text-xl font-semibold text-white">Account Settings</h2>
          <div className="space-y-1.5">
            <label htmlFor="full-name" className="block text-xs font-medium text-slate-300">
              Full Name
            </label>
            <input
              id="full-name"
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full h-11 px-3.5 bg-[#0B0B12] text-sm text-white border border-white/10 rounded-lg focus:outline-none focus:border-[#8B5CF6]"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="username" className="block text-xs font-medium text-slate-300">
              Username
            </label>
            <input
              id="username"
              type="text"
              required
              minLength={3}
              maxLength={40}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full h-11 px-3.5 bg-[#0B0B12] text-sm text-white border border-white/10 rounded-lg focus:outline-none focus:border-[#8B5CF6]"
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-300">Email</label>
            <input
              type="email"
              value={profile.email}
              disabled
              className="w-full h-11 px-3.5 bg-[#0B0B12]/60 text-sm text-slate-400 border border-white/[0.06] rounded-lg cursor-not-allowed"
            />
          </div>
          <button
            type="submit"
            disabled={savingProfile}
            className="w-full py-2.5 text-sm font-semibold text-white bg-white/10 hover:bg-white/15 border border-white/15 rounded-lg transition-colors"
          >
            {savingProfile ? 'Saving...' : 'Update Profile'}
          </button>
        </form>
      </section>

      {/* Recently Rated & Recently Watched */}
      {stats && stats.recentlyRated.length > 0 && (
        <section className="space-y-4">
          <h2 className="font-display text-2xl font-semibold text-white">Recently Rated</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {stats.recentlyRated.map((entry) => (
              <Link
                key={entry.ratingId}
                to={`/movies/${entry.id}`}
                className="p-4 rounded-xl bg-[#12121D] border border-white/[0.08] hover:border-[#8B5CF6]/40 transition-colors space-y-2"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="font-display font-semibold text-white line-clamp-1">
                    {entry.title}
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono text-xs text-amber-300 tabular-nums shrink-0">
                    <Star className="w-3.5 h-3.5 fill-amber-300" aria-hidden="true" />
                    {entry.ratingValue} / 5
                  </span>
                </div>
                {entry.review && (
                  <p className="text-xs text-slate-400 line-clamp-2">{entry.review}</p>
                )}
              </Link>
            ))}
          </div>
        </section>
      )}

      {stats && stats.recentlyWatched.length > 0 && (
        <section className="space-y-4">
          <h2 className="font-display text-2xl font-semibold text-white">Recently Watched</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            {stats.recentlyWatched.map((movie) => (
              <MovieCard key={movie.id} movie={movie} />
            ))}
          </div>
        </section>
      )}

      {stats && stats.recommendations.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-2xl font-semibold text-white">Top Picks For You</h2>
            <Link to="/recommendations" className="text-sm text-[#C4B5FD] hover:text-white">
              View breakdown
            </Link>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            {stats.recommendations.map((movie) => (
              <MovieCard
                key={movie.id}
                movie={movie}
                matchScore={movie.recommendationScore}
                reason={movie.reason}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
