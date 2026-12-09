import type { MouseEvent } from 'react';
import brandIconUrl from '../assets/brand-icon.png';
import { getLegalRequisites } from '../components/Footer';

interface PrivacyPageProps {
  onNavigate: (path: string) => void;
}

export function PrivacyPage({ onNavigate }: PrivacyPageProps) {
  const req = getLegalRequisites();

  const handleBack = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
      return;
    }
    event.preventDefault();
    onNavigate('/');
  };

  return (
    <section className="band band--legal">
      <div className="band-inner">
        <article className="legal-doc" data-testid="privacy-page">
          <div className="legal-topbar">
            <a href="/" className="legal-brand" onClick={handleBack} aria-label="На главную">
              <img src={brandIconUrl} alt="Итоги года 2026" width="36" height="36" />
            </a>
            <a href="/" className="back-link" onClick={handleBack}>
              ← Вернуться на главную
            </a>
          </div>

      <header className="legal-header">
        <h1>Политика обработки персональных данных (152-ФЗ)</h1>
        <p className="legal-subtitle">
          Оператор: {req.fullName} (ИНН {req.inn}) · {req.brandDomain}
        </p>
      </header>

      <p>
        Настоящая Политика определяет порядок обработки и защиты данных пользователей сервиса{' '}
        <strong>{req.brandDomain}</strong>, оператором которого является самозанятый{' '}
        <strong>{req.fullName}</strong> (ИНН <strong>{req.inn}</strong>).
      </p>

      <h2>1. Локальная обработка переписки (Privacy by Design)</h2>
      <p>
        1.1. Исходный файл экспорта <code>result.json</code> из Telegram Desktop обрабатывается
        исключительно локально в браузере пользователя (внутри Web Worker) и{' '}
        <strong>никогда не передаётся на сервер</strong>.
      </p>
      <p>
        1.2. На сервер при оформлении платного пакета передаётся только компактный агрегированный
        JSON статистики (&lt; 50 КБ), содержащий числовые метрики, топ-слова и короткие
        обезличенные цитаты (без @упоминаний и ссылок).
      </p>

      <h2>2. Состав персональных данных и цели обработки</h2>
      <p>
        2.1. Адрес электронной почты (email) запрашивается исключительно по желанию пользователя при
        оформлении заказа (для направления фискального чека через Robokassa и доступа к заказу) и
        обрабатывается только при наличии явного отдельного согласия пользователя.
      </p>
      <p>
        2.2. Сервис не использует зарубежные трекеры (Google Analytics, Google Tag Manager, Google
        Fonts CDN, Facebook Pixel) и иностранную авторизацию (OAuth).
      </p>

      <h2>3. Хранение и права субъекта ПДн</h2>
      <p>
        3.1. Данные хранятся на сервере в Российской Федерации в течение срока, необходимого для
        исполнения заказа и соблюдения налогового законодательства РФ.
      </p>
      <p>
        3.2. Пользователь вправе запросить уточнение, блокирование или удаление своих персональных
        данных, направив обращение на <a href={`mailto:${req.email}`}>{req.email}</a> или по
        телефону {req.phone}.
      </p>
        </article>
      </div>
    </section>
  );
}
