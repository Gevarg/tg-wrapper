import { timingSafeEqual } from 'node:crypto';
import type { FastifyBaseLogger, FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { EnvConfig } from '../config/env.js';
import type { OrderRecord, OrdersRepository } from '../db/ordersRepo.js';
import type { CardTheme, StatsPayload } from '../schemas/stats.js';
import type { OrderFulfillmentService } from '../services/orderFulfillment.js';
import { buildRobokassaPaymentUrl } from '../services/robokassa.js';
import { parseTelegramExportForBot } from './exportParser.js';
import {
  createTelegramApiClient,
  type InlineKeyboardButton,
  type TelegramDocument,
  type TelegramMessage,
  type TelegramUpdate,
} from './telegramApi.js';

const MAX_BOT_JSON_BYTES = 20 * 1024 * 1024;
const DRAFT_TTL_MS = 30 * 60 * 1000;
const MAX_DRAFTS = 200;

const THEME_LABELS: Record<CardTheme, string> = {
  new_year_gradient: '🎄 Новогодний градиент',
  dark_neon: '🌌 Тёмный неон 2026',
  office_minimal: '🏛 Офисный минимализм',
};

const TelegramUpdateSchema = z
  .object({
    update_id: z.number().int(),
    message: z
      .object({
        message_id: z.number().int(),
        chat: z.object({ id: z.number(), type: z.string() }),
        text: z.string().optional(),
        document: z
          .object({
            file_id: z.string().min(1),
            file_name: z.string().optional(),
            mime_type: z.string().optional(),
            file_size: z.number().optional(),
          })
          .optional(),
      })
      .passthrough()
      .optional(),
    callback_query: z
      .object({
        id: z.string().min(1),
        data: z.string().optional(),
        message: z
          .object({
            message_id: z.number().int(),
            chat: z.object({ id: z.number(), type: z.string() }),
          })
          .passthrough()
          .optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

interface ChatDraft {
  stats: StatsPayload;
  theme: CardTheme;
  expiresAt: number;
}

export interface TelegramBotService {
  registerWebhookRoute(app: FastifyInstance): void;
  start(): void;
  stop(): Promise<void>;
  deliverReadyOrder(order: OrderRecord): Promise<void>;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function isSecretMatch(expected: string, actual: string): boolean {
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(actual, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

function formatPriceRub(rawDecimal: string): string {
  const num = Number(rawDecimal);
  if (!Number.isFinite(num)) return rawDecimal;
  return Number.isInteger(num) ? String(num) : rawDecimal;
}

function computeDiscountPct(singleRaw: string, pack5Raw: string): number {
  const single = Number(singleRaw);
  const pack5 = Number(pack5Raw);
  if (!Number.isFinite(single) || !Number.isFinite(pack5) || single <= 0) {
    return 20;
  }
  return Math.max(0, Math.round((1 - pack5 / (single * 5)) * 100));
}

export function createTelegramBotService(deps: {
  env: EnvConfig;
  repo: OrdersRepository;
  fulfillment: OrderFulfillmentService;
  logger: FastifyBaseLogger;
}): TelegramBotService {
  const token = deps.env.TELEGRAM_BOT_TOKEN.trim();
  if (!token || deps.env.TELEGRAM_BOT_MODE === 'disabled') {
    return {
      registerWebhookRoute() {},
      start() {},
      async stop() {},
      async deliverReadyOrder() {},
    };
  }

  const api = createTelegramApiClient({
    token,
    apiBaseUrl: deps.env.TELEGRAM_API_BASE_URL,
  });

  const drafts = new Map<string, ChatDraft>();
  const singleRub = formatPriceRub(deps.env.ROBOKASSA_PRICE_RUB);
  const pack5Rub = formatPriceRub(deps.env.ROBOKASSA_PACK5_PRICE_RUB);
  const discountPct = computeDiscountPct(deps.env.ROBOKASSA_PRICE_RUB, deps.env.ROBOKASSA_PACK5_PRICE_RUB);
  const webUrl = deps.env.PUBLIC_WEB_URL.replace(/\/+$/, '');

  let pollingAbort: AbortController | null = null;
  let pollingLoopPromise: Promise<void> | null = null;

  function pruneDrafts(): void {
    const now = Date.now();
    for (const [key, item] of drafts.entries()) {
      if (item.expiresAt <= now) drafts.delete(key);
    }
    while (drafts.size >= MAX_DRAFTS) {
      const oldest = drafts.keys().next().value;
      if (!oldest) break;
      drafts.delete(oldest);
    }
  }

  function buildWebButton(label: string, path = ''): InlineKeyboardButton {
    const target = `${webUrl}${path}`;
    return target.startsWith('https://') ? { text: label, web_app: { url: target } } : { text: label, url: target };
  }

  function buildThemeKeyboard(): InlineKeyboardButton[][] {
    return [
      [{ text: THEME_LABELS.new_year_gradient, callback_data: 'theme:new_year_gradient' }],
      [{ text: THEME_LABELS.dark_neon, callback_data: 'theme:dark_neon' }],
      [{ text: THEME_LABELS.office_minimal, callback_data: 'theme:office_minimal' }],
    ];
  }

  function buildTariffKeyboard(): InlineKeyboardButton[][] {
    return [
      [{ text: `💳 Разовый пакет (1 чат) — ${singleRub} ₽`, callback_data: 'buy:single' }],
      [
        {
          text: `🎁 Командный (5 чатов, −${discountPct}%) — ${pack5Rub} ₽`,
          callback_data: 'buy:pack5',
        },
      ],
    ];
  }

  async function sendWelcome(chatId: number): Promise<void> {
    await api.sendMessage(
      chatId,
      [
        '🎄 <b>Итоги 2026 года для вашего Telegram</b>',
        '',
        'Отправьте сюда файл <code>result.json</code> (до 20 МБ) или откройте веб-приложение (до 100 МБ — парсинг идёт локально в браузере).',
        '',
        `• <b>Разовый пакет:</b> ${singleRub} ₽ — 7 HD PNG 1080×1920, 2 AI-карточки, ZIP + PDF`,
        `• <b>Командный (5 чатов):</b> ${pack5Rub} ₽ (выгода ${discountPct}%)`,
      ].join('\n'),
      {
        parseMode: 'HTML',
        inlineKeyboard: [
          [buildWebButton('✨ Открыть веб-конструктор')],
          [
            { text: '📖 Как выгрузить JSON', callback_data: 'cb:guide' },
            { text: '💳 Тарифы', callback_data: 'cb:price' },
          ],
          [{ text: '⚖️ Оферта и ПДн', callback_data: 'cb:legal' }],
        ],
      },
    );
  }

  async function sendGuide(chatId: number): Promise<void> {
    await api.sendMessage(
      chatId,
      [
        '📖 <b>Как выгрузить result.json из Telegram Desktop:</b>',
        '',
        '1. Откройте нужный чат или канал на компьютере.',
        '2. Нажмите <b>⋮ → Экспорт истории чата</b>.',
        '3. Снимите галочки с медиа и выберите формат <b>Машиночитаемый JSON</b>.',
        '4. Перешлите полученный <code>result.json</code> сюда (до 20 МБ) или загрузите в браузере (до 100 МБ).',
      ].join('\n'),
      { parseMode: 'HTML' },
    );
  }

  async function sendPricing(chatId: number): Promise<void> {
    await api.sendMessage(
      chatId,
      [
        '💳 <b>Тарифы «Итоги года 2026»</b>',
        '',
        `• <b>Разовый пакет (1 чат) — ${singleRub} ₽</b>\n7 PNG-сторис 1080×1920 без водяного знака, AI-психопортрет и номинации, единый PDF + ZIP.`,
        '',
        `• <b>Командный (5 чатов) — ${pack5Rub} ₽ (−${discountPct}%)</b>\nТекущий разбор + промо-токен ещё на 4 чата.`,
      ].join('\n'),
      { parseMode: 'HTML', inlineKeyboard: [[buildWebButton('✨ Собрать карточки')]] },
    );
  }

  async function sendLegal(chatId: number): Promise<void> {
    await api.sendMessage(
      chatId,
      [
        '⚖️ <b>Правовая информация и 152-ФЗ</b>',
        '',
        'Исполнитель: Самозанятый Геворгян Артур Арамович (ИНН 463243548883)',
        `Публичная оферта: ${webUrl}/offer`,
        `Политика ПДн: ${webUrl}/privacy`,
        '',
        'Сырой файл переписки не сохраняется: после расчёта агрегатов JSON сразу удаляется из памяти.',
      ].join('\n'),
      { parseMode: 'HTML', disableWebPagePreview: true },
    );
  }

  async function deliverReadyOrder(order: OrderRecord): Promise<void> {
    if (!order.telegramChatId) return;
    if (!deps.repo.claimTelegramDelivery(order.id)) return;

    try {
      const promoLine = order.promoToken
        ? `\n🎁 Промо-токен pack5 (осталось 4 активации): <code>${order.promoToken}</code>`
        : '';

      await api.sendMessage(
        order.telegramChatId,
        [
          `✅ <b>Заказ оплачен и готов!</b> (${escapeHtml(order.stats.chatTitle)})`,
          'Отправляю архив 7 PNG 1080×1920 и 7-страничный PDF без водяного знака.' + promoLine,
        ].join('\n'),
        { parseMode: 'HTML' },
      );

      if (order.zipBlob) {
        await api.sendDocument(
          order.telegramChatId,
          `tg-recap-2026-${order.id.slice(0, 8)}.zip`,
          order.zipBlob,
          'application/zip',
          'ZIP-архив: 7 HD-карточек 1080×1920 PNG',
        );
      }

      if (order.pdfBlob) {
        await api.sendDocument(
          order.telegramChatId,
          `tg-recap-2026-${order.id.slice(0, 8)}.pdf`,
          order.pdfBlob,
          'application/pdf',
          'PDF-отчёт (7 страниц)',
        );
      }
    } catch (err) {
      deps.repo.resetTelegramDelivery(order.id);
      deps.logger.warn({ err, orderId: order.id }, 'Failed to deliver Telegram order');
    }
  }

  async function handleOrderLookup(chatId: number, orderId: string, accessToken: string): Promise<void> {
    const order = deps.repo.getOrderById(orderId);
    if (!order || !isSecretMatch(order.accessToken, accessToken)) {
      await api.sendMessage(chatId, 'Заказ не найден или неверный токен доступа.');
      return;
    }

    if (order.status === 'PENDING') {
      await api.sendMessage(
        chatId,
        `Заказ <code>${order.id}</code> ожидает оплаты (${formatPriceRub(order.outSum)} ₽).`,
        { parseMode: 'HTML' },
      );
      return;
    }

    const readyOrder = await deps.fulfillment.ensureOrderFulfilled(order.id);
    if (readyOrder.telegramChatId === String(chatId) && !readyOrder.telegramDeliveredAt) {
      await deliverReadyOrder(readyOrder);
      return;
    }

    const promoText = readyOrder.promoToken ? `\nПромо-токен: <code>${readyOrder.promoToken}</code>` : '';
    await api.sendMessage(
      chatId,
      `Заказ <code>${readyOrder.id}</code> готов (${readyOrder.status}).${promoText}`,
      { parseMode: 'HTML' },
    );
  }

  async function handleDocumentUpload(chatId: number, doc: TelegramDocument): Promise<void> {
    const filename = doc.file_name?.toLowerCase() ?? '';
    if (!filename.endsWith('.json') && doc.mime_type !== 'application/json') {
      await api.sendMessage(chatId, 'Пожалуйста, отправьте файл формата <code>result.json</code> из Telegram Desktop.', {
        parseMode: 'HTML',
      });
      return;
    }

    if (doc.file_size !== undefined && doc.file_size > MAX_BOT_JSON_BYTES) {
      await api.sendMessage(
        chatId,
        `Файл больше 20 МБ (ограничение Telegram-ботов). Загрузите его в браузере — там поддерживаются файлы до 100 МБ без отправки на сервер: ${webUrl}`,
      );
      return;
    }

    await api.sendMessage(chatId, '⏳ Разбираю историю чата в оперативной памяти…');
    try {
      const fileInfo = await api.getFile(doc.file_id);
      if (fileInfo.fileSize && fileInfo.fileSize > MAX_BOT_JSON_BYTES) {
        await api.sendMessage(chatId, `Файл больше 20 МБ. Используйте веб-версию: ${webUrl}`);
        return;
      }

      const rawBuffer = await api.downloadFile(fileInfo.filePath);
      const parsedJson: unknown = JSON.parse(rawBuffer.toString('utf8'));
      const stats = parseTelegramExportForBot(parsedJson);

      pruneDrafts();
      drafts.set(String(chatId), {
        stats,
        theme: 'new_year_gradient',
        expiresAt: Date.now() + DRAFT_TTL_MS,
      });

      const periodNote = stats.fallbackNotice ? `\n<i>${escapeHtml(stats.fallbackNotice)}</i>` : '';
      const leaderLine = stats.topParticipants[0]
        ? `\n🏆 Лидер: <b>${escapeHtml(stats.topParticipants[0].name)}</b> (${stats.topParticipants[0].count})`
        : '';

      await api.sendMessage(
        chatId,
        [
          `📊 <b>${escapeHtml(stats.chatTitle)}</b>`,
          `Сообщений: <b>${stats.totalMessages.toLocaleString('ru-RU')}</b> · Активных дней: <b>${stats.activeDays}</b> · Серия: <b>${stats.longestStreakDays} дн.</b>`,
          leaderLine,
          periodNote,
          '',
          'Выберите тему оформления для 7 HD-карточек (1080×1920):',
        ]
          .filter(Boolean)
          .join('\n'),
        { parseMode: 'HTML', inlineKeyboard: buildThemeKeyboard() },
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Не удалось прочитать JSON';
      await api.sendMessage(chatId, `❌ Ошибка разбора файла: ${escapeHtml(msg)}`, { parseMode: 'HTML' });
    }
  }

  async function handleBuyTariff(chatId: number, tariff: 'single' | 'pack5'): Promise<void> {
    const draft = drafts.get(String(chatId));
    if (!draft || draft.expiresAt <= Date.now()) {
      await api.sendMessage(chatId, 'Сессия разбора устарела. Отправьте <code>result.json</code> заново.', {
        parseMode: 'HTML',
      });
      return;
    }

    const outSum = tariff === 'pack5' ? deps.env.ROBOKASSA_PACK5_PRICE_RUB : deps.env.ROBOKASSA_PRICE_RUB;
    const order = deps.repo.createOrder({
      tariff,
      theme: draft.theme,
      outSum,
      email: null,
      pdnConsent: false,
      stats: draft.stats,
      telegramChatId: String(chatId),
    });

    const paymentUrl = buildRobokassaPaymentUrl(
      {
        invId: order.invId,
        outSum: order.outSum,
        description: tariff === 'pack5' ? 'Itogi goda 2026 Telegram Pack5' : 'Itogi goda 2026 Telegram HD',
        shpParams: {
          Shp_orderId: order.id,
          Shp_tariff: order.tariff,
        },
      },
      deps.env,
    );

    await api.sendMessage(
      chatId,
      [
        `🧾 Заказ создан: <code>${order.id}</code>`,
        `Тема: <b>${THEME_LABELS[draft.theme]}</b> · Сумма: <b>${formatPriceRub(outSum)} ₽</b>`,
        '',
        'Сразу после оплаты через Robokassa я пришлю готовый ZIP-архив (7 PNG 1080×1920) и 7-страничный PDF прямо в этот чат.',
      ].join('\n'),
      {
        parseMode: 'HTML',
        inlineKeyboard: [[{ text: `💳 Оплатить ${formatPriceRub(outSum)} ₽`, url: paymentUrl }]],
      },
    );
  }

  async function handleMessage(message: TelegramMessage): Promise<void> {
    const chatId = message.chat.id;
    if (message.document) {
      await handleDocumentUpload(chatId, message.document);
      return;
    }

    const text = message.text?.trim() ?? '';
    if (!text) return;

    if (text.startsWith('/start')) {
      const arg = text.slice('/start'.length).trim();
      const orderMatch = /^order_([^_]+)_([a-f0-9]+)$/i.exec(arg);
      if (orderMatch?.[1] && orderMatch[2]) {
        await handleOrderLookup(chatId, orderMatch[1], orderMatch[2]);
        return;
      }
      await sendWelcome(chatId);
      return;
    }

    if (text === '/help') return sendWelcome(chatId);
    if (text === '/guide') return sendGuide(chatId);
    if (text === '/price') return sendPricing(chatId);
    if (text === '/legal') return sendLegal(chatId);

    if (text.startsWith('/promo')) {
      const code = text.slice('/promo'.length).trim();
      if (!code) {
        await api.sendMessage(chatId, 'Использование: <code>/promo PACK5-XXXXXXXXXXXXXXXX</code>', { parseMode: 'HTML' });
        return;
      }
      const promo = deps.repo.getPromoToken(code);
      if (!promo || promo.remainingUses <= 0) {
        await api.sendMessage(chatId, 'Промо-токен не найден или уже исчерпан.');
        return;
      }
      await api.sendMessage(
        chatId,
        `🎁 Промо-токен <code>${escapeHtml(promo.token)}</code> активен. Осталось генераций: <b>${promo.remainingUses}</b>.\nАктивировать можно на сайте: ${webUrl}`,
        { parseMode: 'HTML', disableWebPagePreview: true },
      );
      return;
    }

    if (text.startsWith('/order')) {
      const parts = text.split(/\s+/);
      if (parts[1] && parts[2]) {
        await handleOrderLookup(chatId, parts[1], parts[2]);
        return;
      }
      await api.sendMessage(chatId, 'Использование: <code>/order orderId accessToken</code>', { parseMode: 'HTML' });
      return;
    }

    await api.sendMessage(chatId, 'Отправьте <code>result.json</code> (до 20 МБ) или нажмите /start.', {
      parseMode: 'HTML',
    });
  }

  async function handleUpdate(update: TelegramUpdate): Promise<void> {
    if (update.callback_query) {
      const cb = update.callback_query;
      const chatId = cb.message?.chat.id;
      await api.answerCallbackQuery(cb.id).catch(() => {});
      if (!chatId || !cb.data) return;

      if (cb.data === 'cb:guide') return sendGuide(chatId);
      if (cb.data === 'cb:price') return sendPricing(chatId);
      if (cb.data === 'cb:legal') return sendLegal(chatId);

      if (cb.data.startsWith('theme:')) {
        const themeId = cb.data.slice('theme:'.length) as CardTheme;
        const draft = drafts.get(String(chatId));
        if (!draft || !(themeId in THEME_LABELS)) {
          await api.sendMessage(chatId, 'Сначала отправьте файл <code>result.json</code>.', { parseMode: 'HTML' });
          return;
        }
        draft.theme = themeId;
        draft.expiresAt = Date.now() + DRAFT_TTL_MS;
        await api.sendMessage(
          chatId,
          `🎨 Выбрана тема: <b>${THEME_LABELS[themeId]}</b>.\nВыберите тариф для получения HD-пакета без водяного знака:`,
          { parseMode: 'HTML', inlineKeyboard: buildTariffKeyboard() },
        );
        return;
      }

      if (cb.data === 'buy:single' || cb.data === 'buy:pack5') {
        await handleBuyTariff(chatId, cb.data === 'buy:pack5' ? 'pack5' : 'single');
      }
      return;
    }

    if (update.message) {
      await handleMessage(update.message);
    }
  }

  async function runPollingLoop(signal: AbortSignal): Promise<void> {
    await api.setMyCommands([
      { command: 'start', description: 'Главное меню и старт' },
      { command: 'guide', description: 'Как выгрузить result.json' },
      { command: 'price', description: 'Тарифы (249 ₽ / 999 ₽)' },
      { command: 'promo', description: 'Проверить промо-токен pack5' },
      { command: 'legal', description: 'Оферта, ПДн и реквизиты' },
    ]).catch((err) => deps.logger.warn({ err }, 'Telegram setMyCommands failed'));

    await api.deleteWebhook().catch((err) => deps.logger.warn({ err }, 'Telegram deleteWebhook failed'));

    let offset = 0;
    while (!signal.aborted) {
      try {
        const updates = await api.getUpdates(offset, 25, signal);
        for (const rawUpdate of updates) {
          offset = Math.max(offset, rawUpdate.update_id + 1);
          await handleUpdate(rawUpdate);
        }
      } catch (err) {
        if (signal.aborted) break;
        deps.logger.warn({ err }, 'Telegram polling error; retrying in 3s');
        await new Promise((resolve) => setTimeout(resolve, 3_000));
      }
    }
  }

  return {
    registerWebhookRoute(app) {
      app.post('/api/telegram/webhook', async (request, reply) => {
        const expectedSecret = deps.env.TELEGRAM_WEBHOOK_SECRET.trim();
        if (expectedSecret) {
          const headerVal = request.headers['x-telegram-bot-api-secret-token'];
          const actual = typeof headerVal === 'string' ? headerVal : '';
          if (!isSecretMatch(expectedSecret, actual)) {
            return reply.status(403).send({ error: 'Invalid Telegram webhook secret' });
          }
        }

        const parsed = TelegramUpdateSchema.safeParse(request.body);
        if (!parsed.success) {
          return reply.status(400).send({ error: 'Invalid Telegram update payload' });
        }

        await handleUpdate(parsed.data as TelegramUpdate);
        return reply.status(200).send({ ok: true });
      });
    },

    start() {
      if (deps.env.TELEGRAM_BOT_MODE !== 'polling' || pollingAbort) return;
      pollingAbort = new AbortController();
      pollingLoopPromise = runPollingLoop(pollingAbort.signal);
      deps.logger.info('Telegram bot long-polling started');
    },

    async stop() {
      if (!pollingAbort) return;
      pollingAbort.abort();
      pollingAbort = null;
      await pollingLoopPromise?.catch(() => {});
      pollingLoopPromise = null;
    },

    deliverReadyOrder,
  };
}
