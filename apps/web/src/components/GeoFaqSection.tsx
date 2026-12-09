interface FaqEntry {
  question: string;
  answer: string;
  defaultOpen?: boolean;
}

const HOW_STEPS = [
  {
    step: '01',
    title: 'Экспортируйте result.json',
    text: 'Откройте чат или канал в Telegram Desktop, нажмите ⋮ → Экспорт истории чата, отключите медиа и выберите формат JSON.',
  },
  {
    step: '02',
    title: 'Локальный разбор в браузере',
    text: 'Перетащите файл до 100 МБ на страницу. Web Worker соберёт метрики на вашем устройстве без загрузки переписки на сервер.',
  },
  {
    step: '03',
    title: '7 HD-сторис, AI и PDF',
    text: 'Переключите 3 темы и после оплаты за 249 ₽ (или 999 ₽ за 5 чатов) получите 7 PNG 1080×1920, AI-психопортрет, PDF и ZIP.',
  },
] as const;

const FAQ_ENTRIES: readonly FaqEntry[] = [
  {
    defaultOpen: true,
    question: 'Передаётся ли сама переписка или result.json на сервер?',
    answer:
      'Нет. В веб-версии файл result.json до 100 МБ читается и анализируется исключительно локально в браузере внутри Web Worker. На сервер при оформлении заказа отправляется только компактная обезличенная сводка метрик объёмом менее 50 КБ без полной истории сообщений.',
  },
  {
    question: 'Как выгрузить историю чата или канала в JSON?',
    answer:
      'Откройте Telegram Desktop на компьютере, выберите нужный чат или канал, нажмите меню ⋮ → Экспорт истории чата, снимите отметки с фото/видео и в поле Формат выберите Машиночитаемый JSON. Итоговый файл result.json можно сразу перетащить на сайт.',
  },
  {
    question: 'Что входит в платный HD-пакет и сколько он стоит?',
    answer:
      'Разовый пакет стоит 249 ₽ за 1 чат или канал: вы получаете 7 чистых PNG-карточек в разрешении 1080×1920 без водяного знака (5 статистических + «Психопортрет года» и «Номинации и прожарка 2026»), 7-страничный PDF и ZIP-архив. Командный пакет на 5 чатов стоит 999 ₽ (скидка −20%, промо-токен ещё на 4 генерации).',
  },
  {
    question: 'Как формируется AI-психопортрет и номинации года?',
    answer:
      'После оплаты агрегированная статистика (пиковые часы, топ-слова, эмоции, лидеры активности и до 12 обезличенных коротких цитат) обрабатывается языковой моделью через ProxyAPI или встроенным аналитическим генератором по тем же метрикам, формируя архетип чата, саммари, 3 номинации и добрую прожарку.',
  },
  {
    question: 'Что будет, если за 2026 год в чате мало сообщений?',
    answer:
      'По умолчанию сервис строит итоги за период с 1 января по 31 декабря 2026 года. Если за 2026 год найдено менее 20 сообщений, парсер автоматически переключается на весь доступный период истории и показывает соответствующее уведомление.',
  },
  {
    question: 'Можно ли сделать итоги года через Telegram-бота и по 152-ФЗ?',
    answer:
      'Да, сервис работает также через Telegram-бота (принимает result.json до 20 МБ в оперативной памяти и отправляет готовый ZIP и PDF сразу в чат после оплаты). На сайте и в боте не используются Google Analytics, Google Fonts CDN, Facebook Pixel и иностранный OAuth, все шрифты размещены локально в РФ.',
  },
];

export function GeoFaqSection() {
  return (
    <section
      className="band band--faq"
      aria-labelledby="faq-title"
      data-testid="geo-faq-section"
    >
      <div className="band-inner pricing-inner">
        <div className="pricing-head">
          <h2 id="faq-title" className="section-title">
            Как сделать итоги года за 3 шага
          </h2>
          <p className="section-subtitle">
            Работает с каналами и групповыми чатами прямо в браузере
          </p>
        </div>

        <ol className="how-steps-grid">
          {HOW_STEPS.map((item) => (
            <li key={item.step} className="how-step-card">
              <span className="how-step-num">{item.step}</span>
              <h3>{item.title}</h3>
              <p>{item.text}</p>
            </li>
          ))}
        </ol>

        <h3 className="faq-subheading">Частые вопросы</h3>
        <div className="faq-list">
          {FAQ_ENTRIES.map((item) => (
            <details
              key={item.question}
              className="faq-item"
              open={item.defaultOpen}
              data-testid="faq-item"
            >
              <summary className="faq-summary">{item.question}</summary>
              <p className="faq-answer">{item.answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
