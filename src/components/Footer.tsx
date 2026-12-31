import { Link } from 'react-router-dom';
import { Clapperboard } from 'lucide-react';

export function Footer() {
  return (
    <footer className="mt-20 border-t border-white/[0.08] bg-[#090910]">
      <div className="max-w-[1360px] mx-auto px-5 sm:px-8 py-12 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="flex flex-col gap-2">
          <div className="inline-flex items-center gap-2 text-white">
            <Clapperboard className="w-4 h-4 text-[#A78BFA]" aria-hidden="true" />
            <span className="font-display font-bold tracking-tight">CineMatch</span>
          </div>
          <p className="text-xs text-slate-400">Discover Movies That Match Your Mood.</p>
        </div>

        <nav className="flex flex-wrap items-center gap-6 text-xs text-slate-400">
          <Link to="/" className="hover:text-white transition-colors">
            Home
          </Link>
          <Link to="/discover" className="hover:text-white transition-colors">
            Discover
          </Link>
          <Link to="/recommendations" className="hover:text-white transition-colors">
            Recommendations
          </Link>
          <Link to="/watchlist" className="hover:text-white transition-colors">
            Watchlist
          </Link>
          <Link to="/favourites" className="hover:text-white transition-colors">
            Favourites
          </Link>
        </nav>

        <p className="text-xs text-slate-500">
          © {new Date().getFullYear()} CineMatch
        </p>
      </div>
    </footer>
  );
}
