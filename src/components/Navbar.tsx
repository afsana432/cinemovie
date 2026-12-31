import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Clapperboard, LogOut, Menu, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';

export function Navbar() {
  const { profile, signOut } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = async () => {
    await signOut();
    showToast('Signed out successfully.');
    setMobileOpen(false);
    navigate('/');
  };

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `text-sm font-medium whitespace-nowrap shrink-0 transition-colors border-b-2 py-1 ${
      isActive
        ? 'text-white border-[#8B5CF6]'
        : 'text-slate-300 border-transparent hover:text-white hover:border-white/25'
    }`;

  return (
    <header className="sticky top-0 z-40 h-16 bg-[#0B0B12]/90 backdrop-blur-md border-b border-white/[0.08]">
      <div className="max-w-[1360px] mx-auto h-full px-5 sm:px-8 flex items-center justify-between gap-8">
        {/* Zone 1: Brand Wordmark */}
        <Link
          to="/"
          className="inline-flex items-center gap-2.5 text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6] rounded"
        >
          <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#7C3AED] to-[#E11D48] flex items-center justify-center">
            <Clapperboard className="w-4 h-4 text-white" aria-hidden="true" />
          </span>
          <span className="font-display text-xl font-bold tracking-tight">CineMatch</span>
        </Link>

        {/* Zone 2: Concise single-line nav links */}
        <nav aria-label="Primary" className="hidden lg:flex items-center gap-6">
          <NavLink to="/" end className={navLinkClass}>
            Home
          </NavLink>
          <NavLink to="/discover" className={navLinkClass}>
            Discover
          </NavLink>
          <NavLink to="/recommendations" className={navLinkClass}>
            For You
          </NavLink>
          <NavLink to="/watchlist" className={navLinkClass}>
            Watchlist
          </NavLink>
          <NavLink to="/favourites" className={navLinkClass}>
            Favourites
          </NavLink>
          {profile && (
            <NavLink to="/profile" className={navLinkClass}>
              Profile
            </NavLink>
          )}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="hidden lg:flex items-center gap-3 shrink-0">
          {profile ? (
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-white/[0.08] hover:bg-white/[0.14] border border-white/10 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              Sign Out
            </button>
          ) : (
            <Link
              to="/auth"
              className="px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-[#7C3AED] to-[#E11D48] hover:opacity-95 rounded-lg transition-opacity whitespace-nowrap shrink-0"
            >
              Sign In
            </Link>
          )}
        </div>

        {/* Mobile menu button */}
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-label="Toggle navigation menu"
          className="lg:hidden p-2 text-slate-300 hover:text-white rounded-lg"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="lg:hidden bg-[#0F0F1A] border-b border-white/10 px-5 py-4 flex flex-col gap-3">
          {[
            { to: '/', label: 'Home' },
            { to: '/discover', label: 'Discover Movies' },
            { to: '/recommendations', label: 'Recommendations' },
            { to: '/watchlist', label: 'Watchlist' },
            { to: '/favourites', label: 'Favourites' },
            ...(profile ? [{ to: '/profile', label: 'My Profile' }] : []),
          ].map((item) => (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => setMobileOpen(false)}
              className="py-2 text-sm font-medium text-slate-200 hover:text-white border-b border-white/[0.05]"
            >
              {item.label}
            </Link>
          ))}
          {profile ? (
            <button
              type="button"
              onClick={handleLogout}
              className="mt-2 py-2.5 text-sm font-medium text-rose-300 text-left"
            >
              Sign Out ({profile.username})
            </button>
          ) : (
            <Link
              to="/auth"
              onClick={() => setMobileOpen(false)}
              className="mt-2 py-2.5 px-4 text-center text-sm font-semibold text-white bg-gradient-to-r from-[#7C3AED] to-[#E11D48] rounded-lg"
            >
              Sign In
            </Link>
          )}
        </div>
      )}
    </header>
  );
}
