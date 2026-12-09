import { useCallback, useEffect, useState } from 'react';
import { Footer } from './components/Footer';
import { HomePage } from './pages/HomePage';
import { OfferPage } from './pages/OfferPage';
import { PrivacyPage } from './pages/PrivacyPage';

function normalizeRoute(pathname: string): '/' | '/offer' | '/privacy' {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/offer') {
    return '/offer';
  }
  if (clean === '/privacy') {
    return '/privacy';
  }
  return '/';
}

export function App() {
  const [route, setRoute] = useState<'/' | '/offer' | '/privacy'>(() =>
    normalizeRoute(window.location.pathname),
  );

  useEffect(() => {
    const handlePopState = () => {
      setRoute(normalizeRoute(window.location.pathname));
    };
    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  const navigate = useCallback((targetPath: string) => {
    const nextRoute = normalizeRoute(targetPath);
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setRoute(nextRoute);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  return (
    <div className="app-shell">
      <main className="main-content">
        {route === '/' && <HomePage onNavigate={navigate} />}
        {route === '/offer' && <OfferPage onNavigate={navigate} />}
        {route === '/privacy' && <PrivacyPage onNavigate={navigate} />}
      </main>

      <Footer onNavigate={navigate} />
    </div>
  );
}
