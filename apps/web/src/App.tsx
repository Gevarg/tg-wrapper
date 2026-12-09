import { useCallback, useEffect, useState } from 'react';
import { Footer } from './components/Footer';
import { HomePage } from './pages/HomePage';
import { OfferPage } from './pages/OfferPage';
import { PaymentResultPage } from './pages/PaymentResultPage';
import { PrivacyPage } from './pages/PrivacyPage';

type AppRoute = '/' | '/offer' | '/privacy' | '/payment/success' | '/payment/fail';

interface RouteSeoMeta {
  title: string;
  description: string;
  robots: string;
}

const INDEXABLE_ROBOTS = 'index, follow, max-image-preview:large, max-snippet:-1';
const NOINDEX_ROBOTS = 'noindex, nofollow';

const ROUTE_SEO: Record<AppRoute, RouteSeoMeta> = {
  '/': {
    title: 'Итоги года 2026 в Telegram — карточки-сторис и AI-разбор чата | tg-wrapped-2026.online',
    description:
      'Создайте итоги года 2026 для Telegram-канала или рабочего чата: локальный разбор result.json в браузере без отправки переписки на сервер, 5 сторис-карточек 9:16, 7 HD PNG 1080×1920, AI-психопортрет, PDF и ZIP от 249 ₽.',
    robots: INDEXABLE_ROBOTS,
  },
  '/offer': {
    title: 'Публичная оферта — Итоги года 2026 в Telegram',
    description:
      'Публичная оферта о заключении договора об оказании цифровых услуг генерации карточек Итоги года 2026 для Telegram (самозанятый Геворгян Артур Арамович).',
    robots: INDEXABLE_ROBOTS,
  },
  '/privacy': {
    title: 'Политика обработки ПДн (152-ФЗ) — Итоги года 2026 в Telegram',
    description:
      'Политика конфиденциальности и обработки персональных данных сервиса tg-wrapped-2026.online в соответствии с 152-ФЗ РФ.',
    robots: INDEXABLE_ROBOTS,
  },
  '/payment/success': {
    title: 'Статус оплаты заказа — Итоги года 2026 в Telegram',
    description: 'Подтверждение оплаты заказа и скачивание HD-пакета Итоги года 2026 в Telegram.',
    robots: NOINDEX_ROBOTS,
  },
  '/payment/fail': {
    title: 'Оплата не завершена — Итоги года 2026 в Telegram',
    description: 'Возврат при отмене или ошибке оплаты через Robokassa.',
    robots: NOINDEX_ROBOTS,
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
  if (clean === '/payment/success') {
    return '/payment/success';
  }
  if (clean === '/payment/fail') {
    return '/payment/fail';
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

    const metaRobots = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (metaRobots) {
      metaRobots.setAttribute('content', seo.robots);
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
    const [pathOnly, hashPart] = targetPath.split('#');
    const cleanPath = pathOnly || '/';
    const nextRoute = normalizeRoute(cleanPath);
    if (`${window.location.pathname}${window.location.hash}` !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setRoute(nextRoute);

    if (hashPart) {
      window.requestAnimationFrame(() => {
        document.getElementById(hashPart)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  return (
    <div className="app-shell">
      <main className="main-content">
        {route === '/' && <HomePage onNavigate={navigate} />}
        {route === '/offer' && <OfferPage onNavigate={navigate} />}
        {route === '/privacy' && <PrivacyPage onNavigate={navigate} />}
        {route === '/payment/success' && (
          <PaymentResultPage mode="success" onNavigate={navigate} />
        )}
        {route === '/payment/fail' && (
          <PaymentResultPage mode="fail" onNavigate={navigate} />
        )}
      </main>

      <Footer onNavigate={navigate} />
    </div>
  );
}
