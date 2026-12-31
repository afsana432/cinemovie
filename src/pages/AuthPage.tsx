import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Clapperboard, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { extractErrorMessage } from '../services/api.ts';

export function AuthPage() {
  const { profile, loading, signIn } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [signingIn, setSigningIn] = useState(false);

  if (!loading && profile) {
    return <Navigate to={profile.preferredGenres.length === 0 ? '/profile' : '/recommendations'} replace />;
  }

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    try {
      const user = await signIn();
      showToast('Welcome to CineMatch.');
      if (user && user.preferredGenres.length === 0) {
        navigate('/profile');
      } else {
        navigate('/recommendations');
      }
    } catch (err) {
      showToast(extractErrorMessage(err, 'Sign-in was cancelled or failed.'), 'error');
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] relative flex items-center justify-center px-5 py-16 overflow-hidden">
      <img
        src="/src/assets/images/hero_cinematic_backdrop_1798645566614.jpg"
        alt=""
        referrerPolicy="no-referrer"
        className="absolute inset-0 w-full h-full object-cover opacity-20"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-[#0B0B12]/70 via-[#0B0B12]/90 to-[#0B0B12]" aria-hidden="true" />

      <div className="relative z-10 w-full max-w-md p-8 rounded-2xl bg-[#12121D]/95 backdrop-blur-xl border border-white/10 space-y-6">
        <div className="text-center space-y-3">
          <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-[#7C3AED] to-[#E11D48] flex items-center justify-center mx-auto">
            <Clapperboard className="w-6 h-6 text-white" aria-hidden="true" />
          </div>
          <h1 className="font-display text-3xl font-bold text-white tracking-tight">
            Sign in to CineMatch
          </h1>
          <p className="text-sm text-slate-400 leading-relaxed">
            Save your watchlist, favourite films, rate movies, and get recommendations tailored to
            your taste.
          </p>
        </div>

        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={signingIn || loading}
          className="w-full h-12 px-5 flex items-center justify-center gap-3 text-sm font-semibold text-[#0B0B12] bg-white hover:bg-slate-100 disabled:opacity-60 rounded-xl transition-colors"
        >
          <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
            />
            <path
              fill="#34A853"
              d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
            />
            <path
              fill="#FBBC05"
              d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z"
            />
            <path
              fill="#EA4335"
              d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
            />
          </svg>
          {signingIn ? 'Signing in...' : 'Continue with Google'}
        </button>

        <div className="pt-4 border-t border-white/[0.08] space-y-2 text-xs text-slate-400">
          <div className="flex items-start gap-2">
            <Sparkles className="w-4 h-4 text-[#A78BFA] shrink-0 mt-0.5" aria-hidden="true" />
            <p className="leading-relaxed">
              New accounts jump straight into picking favourite genres so CineMatch can build your
              personal taste profile.
            </p>
          </div>
          <p className="text-[11px] text-slate-500">
            Authentication uses Google Sign-In via Firebase. Email/password providers can be
            enabled separately in the Firebase Console if desired.
          </p>
        </div>
      </div>
    </div>
  );
}
