import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

type TextEntity =
  | string
  | {
      type: string;
      text: string;
      href?: string;
    };

interface FixtureReaction {
  type: 'emoji' | 'custom_emoji' | 'paid';
  count: number;
  emoji?: string;
  document_id?: string;
}

interface FixtureMessage {
  id: number;
  type: 'service' | 'message';
  date: string;
  date_unixtime: string;
  actor?: string;
  action?: string;
  title?: string;
  from?: string | null;
  from_id?: string;
  reply_to_message_id?: number;
  photo?: string;
  media_type?: string;
  duration_seconds?: number;
  sticker_emoji?: string;
  text: string | TextEntity[];
  reactions?: FixtureReaction[];
}

interface TelegramExportFixture {
  name: string;
  type: string;
  id: number;
  messages: FixtureMessage[];
}

function toUnixString(isoLocal: string): string {
  // Deterministic UTC+3 (Moscow) offset conversion for fixture timestamps
  const ms = Date.parse(`${isoLocal}+03:00`);
  return String(Math.floor(ms / 1000));
}

function buildChannelFixture(): TelegramExportFixture {
  const fromName = 'Продуктовый Радар 2026';
  const fromId = 'channel1002026001';

  const messages: FixtureMessage[] = [
    {
      id: 1,
      type: 'service',
      date: '2026-01-05T10:00:00',
      date_unixtime: toUnixString('2026-01-05T10:00:00'),
      actor: fromName,
      action: 'create_channel',
      title: fromName,
      text: '',
    },
    {
      id: 2,
      type: 'message',
      date: '2026-01-12T11:15:00',
      date_unixtime: toUnixString('2026-01-12T11:15:00'),
      from: fromName,
      from_id: fromId,
      text: 'Запускаем новый сезон 2026! В этом году фокус на аналитике, метриках и быстрых релизах без лишнего шума.',
      reactions: [
        { type: 'emoji', count: 31, emoji: '🔥' },
        { type: 'paid', count: 2 },
      ],
    },
    {
      id: 3,
      type: 'message',
      date: '2026-01-24T19:10:00',
      date_unixtime: toUnixString('2026-01-24T19:10:00'),
      from: fromName,
      from_id: fromId,
      text: 'Аналитика первой волны регистраций: конверсия в активацию выросла после упрощения онбординга.',
      reactions: [{ type: 'emoji', count: 27, emoji: '👍' }],
    },
    {
      id: 4,
      type: 'message',
      date: '2026-02-07T14:20:00',
      date_unixtime: toUnixString('2026-02-07T14:20:00'),
      from: fromName,
      from_id: fromId,
      text: 'Короткая заметка про гипотезы: тестируйте спрос на лендинге до написания сложного бэкенда.',
      reactions: [
        { type: 'emoji', count: 22, emoji: '⚡' },
        { type: 'custom_emoji', count: 5, document_id: '5368324170671202286' },
      ],
    },
    {
      id: 5,
      type: 'message',
      date: '2026-02-18T19:30:00',
      date_unixtime: toUnixString('2026-02-18T19:30:00'),
      from: fromName,
      from_id: fromId,
      text: [
        { type: 'bold', text: 'Разбор релиза №1: ' },
        'как аналитика воронки помогла поднять конверсию и ускорить запуск продукта. Подробности в ',
        { type: 'text_link', text: 'нашей статье', href: 'https://example.ru/release-1' },
        ' ',
        { type: 'hashtag', text: '#аналитика' },
      ],
      reactions: [
        { type: 'emoji', count: 48, emoji: '🔥' },
        { type: 'emoji', count: 19, emoji: '👍' },
      ],
    },
    {
      id: 6,
      type: 'message',
      date: '2026-03-04T19:00:00',
      date_unixtime: toUnixString('2026-03-04T19:00:00'),
      from: fromName,
      from_id: fromId,
      text: 'Весенний чек-лист: метрики удержания, когортный анализ и скорость первого экрана.',
      reactions: [{ type: 'emoji', count: 35, emoji: '🚀' }],
    },
    {
      id: 7,
      type: 'message',
      date: '2026-03-19T18:45:00',
      date_unixtime: toUnixString('2026-03-19T18:45:00'),
      from: fromName,
      from_id: fromId,
      text: 'Разбираем unit-экономику микро-SaaS: стоимость привлечения и окупаемость с первого чека.',
      reactions: [{ type: 'emoji', count: 41, emoji: '🔥' }],
    },
    {
      id: 8,
      type: 'message',
      date: '2026-04-09T19:45:00',
      date_unixtime: toUnixString('2026-04-09T19:45:00'),
      from: fromName,
      from_id: fromId,
      photo: 'photos/photo_4.jpg',
      text: 'Свежая аналитика по рынку микро-SaaS: средний чек, удержание, метрики и экономика запуска.',
      reactions: [{ type: 'emoji', count: 53, emoji: '❤️' }],
    },
    {
      id: 9,
      type: 'message',
      date: '2026-04-22T12:30:00',
      date_unixtime: toUnixString('2026-04-22T12:30:00'),
      from: fromName,
      from_id: fromId,
      text: 'Почему локальный рендер в браузере повышает доверие пользователей к инструментам аналитики.',
      reactions: [{ type: 'emoji', count: 39, emoji: '👍' }],
    },
    {
      id: 10,
      type: 'message',
      date: '2026-05-06T19:15:00',
      date_unixtime: toUnixString('2026-05-06T19:15:00'),
      from: fromName,
      from_id: fromId,
      text: 'Майский апдейт: добавили тёмный неон и экспорт карточек для вертикальных историй.',
      reactions: [{ type: 'emoji', count: 44, emoji: '⚡' }],
    },
    {
      id: 11,
      type: 'message',
      date: '2026-05-21T16:40:00',
      date_unixtime: toUnixString('2026-05-21T16:40:00'),
      from: fromName,
      from_id: fromId,
      text: 'Три ошибки при запуске продукта: сложный старт, медленный релиз и отсутствие аналитики.',
      reactions: [{ type: 'emoji', count: 29, emoji: '🔥' }],
    },
    {
      id: 12,
      type: 'message',
      date: '2026-06-08T19:20:00',
      date_unixtime: toUnixString('2026-06-08T19:20:00'),
      from: fromName,
      from_id: fromId,
      text: 'Летний дайджест: автоматизация отчётов, понятные метрики и быстрая проверка гипотез.',
      reactions: [{ type: 'emoji', count: 33, emoji: '🚀' }],
    },
    {
      id: 13,
      type: 'message',
      date: '2026-06-21T19:10:00',
      date_unixtime: toUnixString('2026-06-21T19:10:00'),
      from: fromName,
      from_id: fromId,
      text: [
        'Чек-лист перед релизом: ',
        { type: 'italic', text: 'метрики' },
        ', резервные копии, мониторинг и быстрая обратная связь от клиентов.',
      ],
      reactions: [
        { type: 'emoji', count: 64, emoji: '⚡' },
        { type: 'paid', count: 3 },
      ],
    },
    {
      id: 14,
      type: 'service',
      date: '2026-07-01T10:00:00',
      date_unixtime: toUnixString('2026-07-01T10:00:00'),
      actor: fromName,
      action: 'pin_message',
      text: '',
    },
    {
      id: 15,
      type: 'message',
      date: '2026-07-14T15:00:00',
      date_unixtime: toUnixString('2026-07-14T15:00:00'),
      from: fromName,
      from_id: fromId,
      text: 'Пост о дизайне карточек: крупная типографика и контрастная палитра читаются с экрана смартфона.',
      reactions: [{ type: 'emoji', count: 42, emoji: '❤️' }],
    },
    {
      id: 16,
      type: 'message',
      date: '2026-07-29T19:35:00',
      date_unixtime: toUnixString('2026-07-29T19:35:00'),
      from: fromName,
      from_id: fromId,
      text: 'Эксперимент с тарифами: разовый пакет и командный тариф на пять запусков дали рост выручки.',
      reactions: [{ type: 'emoji', count: 51, emoji: '🔥' }],
    },
    {
      id: 17,
      type: 'message',
      date: '2026-08-12T18:10:00',
      date_unixtime: toUnixString('2026-08-12T18:10:00'),
      from: fromName,
      from_id: fromId,
      text: 'Как считать вовлечённость канала: смотрите на среднее число реакций на пост и дочитывания.',
      reactions: [{ type: 'emoji', count: 37, emoji: '👍' }],
    },
    {
      id: 18,
      type: 'message',
      date: '2026-08-26T19:50:00',
      date_unixtime: toUnixString('2026-08-26T19:50:00'),
      from: fromName,
      from_id: fromId,
      text: 'Кейс недели: команда ускорила релиз в три раза после отказа от ручных таблиц и сборок.',
      reactions: [{ type: 'emoji', count: 47, emoji: '🚀' }],
    },
    {
      id: 19,
      type: 'message',
      date: '2026-09-14T14:20:00',
      date_unixtime: toUnixString('2026-09-14T14:20:00'),
      from: fromName,
      from_id: fromId,
      text: 'Осенний спринт: аналитика гипотез, релиз нового дашборда и метрики окупаемости рекламы.',
      reactions: [{ type: 'emoji', count: 58, emoji: '🔥' }],
    },
    {
      id: 20,
      type: 'message',
      date: '2026-09-28T19:05:00',
      date_unixtime: toUnixString('2026-09-28T19:05:00'),
      from: fromName,
      from_id: fromId,
      text: 'Разбираем ошибки платежных интеграций: точная работа с подписью и идемпотентностью вебхуков.',
      reactions: [{ type: 'emoji', count: 71, emoji: '⚡' }],
    },
    {
      id: 21,
      type: 'message',
      date: '2026-10-11T17:25:00',
      date_unixtime: toUnixString('2026-10-11T17:25:00'),
      from: fromName,
      from_id: fromId,
      text: 'Подборка инструментов для продакт-менеджера: аналитика, опросы пользователей и карта пути.',
      reactions: [{ type: 'emoji', count: 38, emoji: '👍' }],
    },
    {
      id: 22,
      type: 'message',
      date: '2026-10-25T19:40:00',
      date_unixtime: toUnixString('2026-10-25T19:40:00'),
      from: fromName,
      from_id: fromId,
      text: 'Готовимся к ноябрю: обновляем визуальные шаблоны и проверяем производительность парсера.',
      reactions: [{ type: 'emoji', count: 45, emoji: '🚀' }],
    },
    {
      id: 23,
      type: 'message',
      date: '2026-11-03T19:05:00',
      date_unixtime: toUnixString('2026-11-03T19:05:00'),
      from: fromName,
      from_id: fromId,
      text: [
        'Подводим промежуточные итоги: ',
        { type: 'bold', text: 'релиз' },
        ' за релизом, а главные слова года — аналитика и метрики!',
      ],
      reactions: [
        { type: 'emoji', count: 92, emoji: '🚀' },
        { type: 'custom_emoji', count: 14, document_id: '5368324170671202999' },
      ],
    },
    {
      id: 24,
      type: 'message',
      date: '2026-11-18T19:15:00',
      date_unixtime: toUnixString('2026-11-18T19:15:00'),
      from: fromName,
      from_id: fromId,
      text: 'Почему простая архитектура без лишних зависимостей экономит недели поддержки на проде.',
      reactions: [{ type: 'emoji', count: 67, emoji: '🔥' }],
    },
    {
      id: 25,
      type: 'message',
      date: '2026-11-25T20:15:00',
      date_unixtime: toUnixString('2026-11-25T20:15:00'),
      from: fromName,
      from_id: fromId,
      photo: 'photos/photo_8.jpg',
      text: '',
      reactions: [{ type: 'emoji', count: 24, emoji: '❤️' }],
    },
    {
      id: 26,
      type: 'message',
      date: '2026-12-08T19:50:00',
      date_unixtime: toUnixString('2026-12-08T19:50:00'),
      from: fromName,
      from_id: fromId,
      text: 'Финальный декабрьский релиз уже в продакшене! Спасибо, что читаете канал, следите за аналитикой и делитесь метриками. 🎉',
      reactions: [
        { type: 'emoji', count: 105, emoji: '🎉' },
        { type: 'emoji', count: 78, emoji: '🔥' },
      ],
    },
  ];

  return {
    name: fromName,
    type: 'public_channel',
    id: 1002026001,
    messages,
  };
}

function buildGroupChatFixture(): TelegramExportFixture {
  const authorAlexey = '🚀🔥 Алексей «Деплой в пятницу» 👨‍👩‍👧‍👦';
  const authorEkaterina =
    'Екатерина Константинопольская-Преображенская | Лид аналитики 👨‍👩‍👧‍👦 2026';
  const authorDmitry = 'Дмитрий (Дизайн & Сторис)';
  const authorElena = 'Елена • QA и автоматизация';

  const messages: FixtureMessage[] = [
    {
      id: 100,
      type: 'service',
      date: '2026-01-10T09:00:00',
      date_unixtime: toUnixString('2026-01-10T09:00:00'),
      actor: authorAlexey,
      action: 'create_group',
      title: 'Команда Запуска 🚀 2026',
      text: '',
    },
    {
      id: 101,
      type: 'message',
      date: '2026-01-15T10:15:00',
      date_unixtime: toUnixString('2026-01-15T10:15:00'),
      from: authorAlexey,
      from_id: 'user101',
      text: 'Коллеги, доброе утро! Готовим релиз бэкенда и проверяем деплой на тестовом стенде. 🚀',
    },
    {
      id: 102,
      type: 'message',
      date: '2026-01-28T01:40:00',
      date_unixtime: toUnixString('2026-01-28T01:40:00'),
      from: authorAlexey,
      from_id: 'user101',
      text: 'Ночной деплой прошёл успешно, логи чистые, база отвечает за миллисекунды! 🔥',
    },
    {
      id: 103,
      type: 'message',
      date: '2026-02-11T15:30:00',
      date_unixtime: toUnixString('2026-02-11T15:30:00'),
      from: authorEkaterina,
      from_id: 'user102',
      reply_to_message_id: 101,
      text: [
        { type: 'mention', text: '@alexey' },
        ' посмотрела метрики, всё супер! Только поправьте, пожалуйста, ',
        { type: 'code', text: 'OutSum' },
        ' перед релизом и деплоем.',
      ],
    },
    {
      id: 104,
      type: 'message',
      date: '2026-02-23T02:15:00',
      date_unixtime: toUnixString('2026-02-23T02:15:00'),
      from: authorAlexey,
      from_id: 'user101',
      text: 'Поймал баг с подписью в три часа ночи, поправил тесты, теперь всё зеленое ✨',
    },
    {
      id: 105,
      type: 'message',
      date: '2026-03-04T22:10:00',
      date_unixtime: toUnixString('2026-03-04T22:10:00'),
      from: authorAlexey,
      from_id: 'user101',
      media_type: 'voice_message',
      duration_seconds: 42,
      text: '',
    },
    {
      id: 106,
      type: 'message',
      date: '2026-03-19T14:05:00',
      date_unixtime: toUnixString('2026-03-19T14:05:00'),
      from: authorElena,
      from_id: 'user104',
      text: 'Прогнала автотесты на фикстурах, парсер отработал без ошибок и без лагов.',
    },
    {
      id: 107,
      type: 'message',
      date: '2026-04-06T00:35:00',
      date_unixtime: toUnixString('2026-04-06T00:35:00'),
      from: authorDmitry,
      from_id: 'user103',
      text: 'Дорисовал градиенты для новогодней темы в полночь, получилось очень ярко 🔥',
    },
    {
      id: 108,
      type: 'message',
      date: '2026-04-19T22:25:00',
      date_unixtime: toUnixString('2026-04-19T22:25:00'),
      from: authorDmitry,
      from_id: 'user103',
      photo: 'photos/card_preview.jpg',
      text: 'Загрузил новые макеты карточек 1080x1920 для сторис! Как вам типографика и контраст?',
    },
    {
      id: 109,
      type: 'message',
      date: '2026-05-12T11:20:00',
      date_unixtime: toUnixString('2026-05-12T11:20:00'),
      from: null,
      from_id: 'user999',
      text: 'Архивный комментарий от удалённого аккаунта: не забудьте проверить кодировку эмодзи.',
    },
    {
      id: 110,
      type: 'message',
      date: '2026-05-22T22:40:00',
      date_unixtime: toUnixString('2026-05-22T22:40:00'),
      from: authorAlexey,
      from_id: 'user101',
      text: 'Деплой прошёл чисто, релиз выкатили за 4 минуты, тесты зелёные 🔥🚀',
      reactions: [
        { type: 'emoji', count: 4, emoji: '🔥' },
        { type: 'custom_emoji', count: 2, document_id: '5368324170671202001' },
      ],
    },
    {
      id: 111,
      type: 'message',
      date: '2026-06-14T16:50:00',
      date_unixtime: toUnixString('2026-06-14T16:50:00'),
      from: authorEkaterina,
      from_id: 'user102',
      text: 'По данным аналитики за июнь конверсия в оплату выросла на восемнадцать процентов.',
    },
    {
      id: 112,
      type: 'message',
      date: '2026-06-27T03:20:00',
      date_unixtime: toUnixString('2026-06-27T03:20:00'),
      from: authorAlexey,
      from_id: 'user101',
      text: 'Завершил миграцию SQLite и проверил идемпотентность платежей. Можно спать! 🌙',
    },
    {
      id: 113,
      type: 'message',
      date: '2026-07-08T15:12:00',
      date_unixtime: toUnixString('2026-07-08T15:12:00'),
      from: authorEkaterina,
      from_id: 'user102',
      media_type: 'sticker',
      sticker_emoji: '🎉',
      text: '',
    },
    {
      id: 114,
      type: 'message',
      date: '2026-07-21T19:00:00',
      date_unixtime: toUnixString('2026-07-21T19:00:00'),
      from: authorElena,
      from_id: 'user104',
      text: 'Проверила формы оплаты и политику персональных данных — галочка согласия снята по умолчанию.',
    },
    {
      id: 115,
      type: 'service',
      date: '2026-08-02T11:00:00',
      date_unixtime: toUnixString('2026-08-02T11:00:00'),
      actor: authorEkaterina,
      action: 'invite_members',
      text: '',
    },
    {
      id: 116,
      type: 'message',
      date: '2026-08-18T13:45:00',
      date_unixtime: toUnixString('2026-08-18T13:45:00'),
      from: authorDmitry,
      from_id: 'user103',
      text: 'Проверил рендер кириллицы и цифр в Satori — ни одного квадрата, отступы ровные!',
    },
    {
      id: 117,
      type: 'message',
      date: '2026-08-30T22:05:00',
      date_unixtime: toUnixString('2026-08-30T22:05:00'),
      from: authorDmitry,
      from_id: 'user103',
      text: [
        'Собрал пак иконок и локальный шрифт для релиза: ',
        { type: 'link', text: 'https://internal.local/assets' },
        ' — без внешних CDN, всё локально!',
      ],
    },
    {
      id: 118,
      type: 'message',
      date: '2026-09-10T10:30:00',
      date_unixtime: toUnixString('2026-09-10T10:30:00'),
      from: authorEkaterina,
      from_id: 'user102',
      text: 'Релиз командного тарифа на пять генераций готов к проверке на тестовом стенде.',
    },
    {
      id: 119,
      type: 'message',
      date: '2026-09-24T04:10:00',
      date_unixtime: toUnixString('2026-09-24T04:10:00'),
      from: authorAlexey,
      from_id: 'user101',
      text: 'Оптимизировал парсер: пятьдесят тысяч сообщений проходят меньше чем за полсекунды! ⚡',
    },
    {
      id: 120,
      type: 'message',
      date: '2026-10-14T22:18:00',
      date_unixtime: toUnixString('2026-10-14T22:18:00'),
      from: authorAlexey,
      from_id: 'user101',
      text: 'Релиз и деплой стабильны, нагрузка держится, созвон переносим на пятницу.',
    },
    {
      id: 121,
      type: 'message',
      date: '2026-10-29T17:40:00',
      date_unixtime: toUnixString('2026-10-29T17:40:00'),
      from: authorElena,
      from_id: 'user104',
      text: 'Проверили скачивание ZIP и PDF после оплаты — все семь карточек на месте 😂',
    },
    // 5-day consecutive streak: 2026-11-10 .. 2026-11-14
    {
      id: 122,
      type: 'message',
      date: '2026-11-10T12:00:00',
      date_unixtime: toUnixString('2026-11-10T12:00:00'),
      from: authorEkaterina,
      from_id: 'user102',
      text: 'День первый финального спринта: сводим метрики и готовим текст оферты.',
    },
    {
      id: 123,
      type: 'message',
      date: '2026-11-11T18:20:00',
      date_unixtime: toUnixString('2026-11-11T18:20:00'),
      from: authorDmitry,
      from_id: 'user103',
      text: 'День второй: обновили водяной знак на бесплатных превью 540x960.',
    },
    {
      id: 124,
      type: 'message',
      date: '2026-11-12T21:10:00',
      date_unixtime: toUnixString('2026-11-12T21:10:00'),
      from: authorAlexey,
      from_id: 'user101',
      text: 'День третий: деплой на тестовый сервер прошёл без единого предупреждения.',
    },
    {
      id: 125,
      type: 'message',
      date: '2026-11-13T15:55:00',
      date_unixtime: toUnixString('2026-11-13T15:55:00'),
      from: authorElena,
      from_id: 'user104',
      text: 'День четвёртый: все сквозные тесты Playwright прошли с первого запуска! 🎉',
    },
    {
      id: 126,
      type: 'message',
      date: '2026-11-14T20:45:00',
      date_unixtime: toUnixString('2026-11-14T20:45:00'),
      from: authorEkaterina,
      from_id: 'user102',
      text: 'День пятый: серия релизов закрыта, команда заслужила пиццу! 🍕',
    },
    {
      id: 127,
      type: 'message',
      date: '2026-12-01T22:55:00',
      date_unixtime: toUnixString('2026-12-01T22:55:00'),
      from: authorEkaterina,
      from_id: 'user102',
      text: 'Готовим итоговый релиз 2026 года! Кто заказывает пиццу после деплоя? 🍕',
      reactions: [
        { type: 'emoji', count: 5, emoji: '🍕' },
        { type: 'paid', count: 1 },
      ],
    },
    {
      id: 128,
      type: 'message',
      date: '2026-12-07T22:02:00',
      date_unixtime: toUnixString('2026-12-07T22:02:00'),
      from: authorAlexey,
      from_id: 'user101',
      media_type: 'video_message',
      duration_seconds: 18,
      text: '',
    },
    {
      id: 129,
      type: 'message',
      date: '2026-12-15T22:30:00',
      date_unixtime: toUnixString('2026-12-15T22:30:00'),
      from: authorDmitry,
      from_id: 'user103',
      text: 'Финальные правки по контрасту карточек готовы, можно выкатывать релиз! 🚀',
    },
  ];

  return {
    name: 'Команда Запуска 🚀 2026',
    type: 'private_supergroup',
    id: 2002026099,
    messages,
  };
}

function main(): void {
  const fixturesDir = resolve(process.cwd(), 'fixtures');
  mkdirSync(fixturesDir, { recursive: true });

  const channel = buildChannelFixture();
  const group = buildGroupChatFixture();

  const channelPath = resolve(fixturesDir, 'channel-sample.json');
  const groupPath = resolve(fixturesDir, 'group-chat-sample.json');

  writeFileSync(channelPath, `${JSON.stringify(channel, null, 2)}\n`, 'utf8');
  writeFileSync(groupPath, `${JSON.stringify(group, null, 2)}\n`, 'utf8');

  console.log(
    `[generate:fixtures] Generated ${channelPath} (${channel.messages.length} items) and ${groupPath} (${group.messages.length} items).`,
  );
}

main();
