import { useCallback, useEffect, useState } from 'react';
import { Footer } from './components/Footer';
import { HomePage } from './pages/HomePage';
import { OfferPage } from './pages/OfferPage';
import { PrivacyPage } from './pages/PrivacyPage';

type AppRoute = '/' | '/offer' | '/privacy';

const ROUTE_SEO: Record<AppRoute, { title: string; description: string }> = {
  '/': {
    title: 'Итоги года 2026 в Telegram — карточки-сторис и AI-разбор чата | tg-wrapped-2026.online',
    description:
      'Создайте итоги года 2026 для Telegram-канала или рабочего чата: локальный разбор result.json в браузере без отправки переписки на сервер, 5 сторис-карточек 9:16, 7 HD PNG 1080×1920, AI-психопортрет, PDF и ZIP от 249 ₽.',
  },
  '/offer': {
    title: 'Публичная оферта — Итоги года 2026 в Telegram',
    description:
      'Публичная оферта о заключении договора об оказании цифровых услуг генерации карточек Итоги года 2026 для Telegram (самозанятый Геворгян Артур Арамович).',
  },
  '/privacy': {
    title: 'Политика обработки ПДн (152-ФЗ) — Итоги года 2026 в Telegram',
    description:
      'Политика конфиденциальности и обработки персональных данных сервиса tg-wrapped-2026.online в соответствии с 152-ФЗ РФ.',
  },
};

function normalizeRoute(pathname: string): AppRoute {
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
  const [route, setRoute] = useState<AppRoute>(() =>
    normalizeRoute(window.location.pathname),
  );

  useEffect(() => {
    const seo = ROUTE_SEO[route];
    document.title = seo.title;

    const metaDesc = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    if (metaDesc) {
      metaDesc.setAttribute('content', seo.description);
    }

    const brandDomain = (import.meta.env.VITE_BRAND_DOMAIN || 'tg-wrapped-2026.online').trim();
    const canonicalEl = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (canonicalEl) {
      canonicalEl.setAttribute('href', `https://${brandDomain}${route === '/' ? '/' : route}`);
    }
  }, [route]);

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
