import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext.tsx';
import { ToastProvider } from './context/ToastContext.tsx';
import { Navbar } from './components/Navbar.tsx';
import { Footer } from './components/Footer.tsx';
import { HomePage } from './pages/HomePage.tsx';
import { DiscoverPage } from './pages/DiscoverPage.tsx';
import { MovieDetailsPage } from './pages/MovieDetailsPage.tsx';
import { RecommendationsPage } from './pages/RecommendationsPage.tsx';
import { WatchlistPage } from './pages/WatchlistPage.tsx';
import { FavouritesPage } from './pages/FavouritesPage.tsx';
import { ProfilePage } from './pages/ProfilePage.tsx';
import { AuthPage } from './pages/AuthPage.tsx';

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <div className="min-h-screen flex flex-col bg-[#0B0B12] text-white">
            <Navbar />
            <main className="flex-1">
              <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path="/discover" element={<DiscoverPage />} />
                <Route path="/movies/:id" element={<MovieDetailsPage />} />
                <Route path="/recommendations" element={<RecommendationsPage />} />
                <Route path="/watchlist" element={<WatchlistPage />} />
                <Route path="/favourites" element={<FavouritesPage />} />
                <Route path="/profile" element={<ProfilePage />} />
                <Route path="/auth" element={<AuthPage />} />
                <Route path="*" element={<HomePage />} />
              </Routes>
            </main>
            <Footer />
          </div>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}
