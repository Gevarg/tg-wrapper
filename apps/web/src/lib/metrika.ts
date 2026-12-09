declare global {
  interface Window {
    ym?: (...args: unknown[]) => void;
  }
}

let metrikaInitialized = false;

export function initMetrika(): void {
  if (metrikaInitialized || typeof window === 'undefined' || typeof document === 'undefined') {
    return;
  }

  const rawId = import.meta.env.VITE_YANDEX_METRIKA_ID?.trim() ?? '';
  if (!rawId || !/^\d+$/.test(rawId)) {
    return;
  }

  metrikaInitialized = true;
  const counterId = Number(rawId);

  window.ym =
    window.ym ||
    function ymStub(...args: unknown[]) {
      const fn = window.ym as unknown as { a?: unknown[] };
      fn.a = fn.a || [];
      fn.a.push(args);
    };
  (window.ym as unknown as { l?: number }).l = Date.now();

  const script = document.createElement('script');
  script.async = true;
  script.src = 'https://mc.yandex.ru/metrika/tag.js';
  document.head.appendChild(script);

  window.ym(counterId, 'init', {
    clickmap: true,
    trackLinks: true,
    accurateTrackBounce: true,
  });
}
