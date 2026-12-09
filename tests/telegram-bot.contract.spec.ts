import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../apps/api/src/server.js';

interface RecordedBotCall {
  method: string;
  bodyText: string;
  isMultipart: boolean;
}

function readRawBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolvePromise, rejectPromise) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => resolvePromise(Buffer.concat(chunks)));
    req.on('error', rejectPromise);
  });
}

function computeRobokassaResultSig(
  rawOutSum: string,
  invId: number,
  password2: string,
  orderId: string,
  tariff: string,
): string {
  return createHash('sha256')
    .update([rawOutSum, String(invId), password2, `Shp_orderId=${orderId}`, `Shp_tariff=${tariff}`].join(':'))
    .digest('hex')
    .toUpperCase();
}

describe('Telegram Bot Webhook, Document Parsing & Robokassa Auto-Delivery', () => {
  const botToken = '999000111:TEST_TELEGRAM_BOT_TOKEN_FOR_LOCAL_MOCK';
  const webhookSecret = 'tg_webhook_secret_test';
  const password2 = 'bot_test_pass_2';

  let tgServer: ReturnType<typeof createServer>;
  let app: FastifyInstance;
  let fixtureBuffer: Buffer;
  const recordedCalls: RecordedBotCall[] = [];

  beforeAll(async () => {
    fixtureBuffer = readFileSync(resolve(process.cwd(), 'fixtures/group-chat-sample.json'));

    tgServer = createServer(async (req: IncomingMessage, res: ServerResponse) => {
      const url = req.url ?? '';
      if (url === `/file/bot${botToken}/exports/group-chat-sample.json`) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(fixtureBuffer);
        return;
      }

      const methodPrefix = `/bot${botToken}/`;
      const method = url.startsWith(methodPrefix) ? url.slice(methodPrefix.length) : url;
      const rawBody = await readRawBody(req);
      const contentType = String(req.headers['content-type'] ?? '');
      recordedCalls.push({
        method,
        bodyText: rawBody.toString('utf8'),
        isMultipart: contentType.includes('multipart/form-data'),
      });

      res.writeHead(200, { 'Content-Type': 'application/json' });
      if (method === 'getFile') {
        res.end(
          JSON.stringify({
            ok: true,
            result: { file_path: 'exports/group-chat-sample.json', file_size: fixtureBuffer.length },
          }),
        );
        return;
      }

      res.end(JSON.stringify({ ok: true, result: { message_id: recordedCalls.length } }));
    });

    await new Promise<void>((resolveListen) => {
      tgServer.listen(0, '127.0.0.1', resolveListen);
    });
    const addr = tgServer.address() as AddressInfo;

    app = buildApp({
      logger: false,
      env: {
        DATABASE_PATH: ':memory:',
        PUBLIC_WEB_URL: 'https://tg-wrapped-2026.online',
        ROBOKASSA_MERCHANT_LOGIN: 'tg_recap_bot_test',
        ROBOKASSA_PASSWORD_1: 'bot_test_pass_1',
        ROBOKASSA_PASSWORD_2: password2,
        ROBOKASSA_HASH_ALGO: 'sha256',
        ROBOKASSA_IS_TEST: '1',
        ROBOKASSA_PRICE_RUB: '249.00',
        ROBOKASSA_PACK5_PRICE_RUB: '999.00',
        PROXYAPI_KEY: '',
        TELEGRAM_BOT_TOKEN: botToken,
        TELEGRAM_BOT_MODE: 'webhook',
        TELEGRAM_WEBHOOK_SECRET: webhookSecret,
        TELEGRAM_API_BASE_URL: `http://127.0.0.1:${addr.port}`,
      },
    });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    await new Promise<void>((resolveClose) => tgServer.close(() => resolveClose()));
  });

  it('rejects missing/wrong webhook secret with 403 and handles /start and /price', async () => {
    const unauthorized = await app.inject({
      method: 'POST',
      url: '/api/telegram/webhook',
      payload: { update_id: 1, message: { message_id: 1, chat: { id: 1001, type: 'private' }, text: '/start' } },
    });
    expect(unauthorized.statusCode).toBe(403);

    recordedCalls.length = 0;
    const startRes = await app.inject({
      method: 'POST',
      url: '/api/telegram/webhook',
      headers: { 'x-telegram-bot-api-secret-token': webhookSecret },
      payload: { update_id: 2, message: { message_id: 2, chat: { id: 1001, type: 'private' }, text: '/start' } },
    });
    expect(startRes.statusCode).toBe(200);

    const priceRes = await app.inject({
      method: 'POST',
      url: '/api/telegram/webhook',
      headers: { 'x-telegram-bot-api-secret-token': webhookSecret },
      payload: { update_id: 3, message: { message_id: 3, chat: { id: 1001, type: 'private' }, text: '/price' } },
    });
    expect(priceRes.statusCode).toBe(200);

    const sentTexts = recordedCalls
      .filter((c) => c.method === 'sendMessage')
      .map((c) => (JSON.parse(c.bodyText) as { text: string }).text);
    expect(sentTexts.some((t) => t.includes('249 ₽') && t.includes('999 ₽'))).toBe(true);
  });

  it('parses uploaded result.json in memory, creates Robokassa order, and auto-delivers ZIP + PDF once after payment', async () => {
    recordedCalls.length = 0;

    // 1. User sends result.json document
    const uploadRes = await app.inject({
      method: 'POST',
      url: '/api/telegram/webhook',
      headers: { 'x-telegram-bot-api-secret-token': webhookSecret },
      payload: {
        update_id: 10,
        message: {
          message_id: 10,
          chat: { id: 777001, type: 'private' },
          document: {
            file_id: 'file_group_json',
            file_name: 'result.json',
            mime_type: 'application/json',
            file_size: fixtureBuffer.length,
          },
        },
      },
    });
    expect(uploadRes.statusCode).toBe(200);

    const themePrompt = recordedCalls
      .filter((c) => c.method === 'sendMessage')
      .map((c) => JSON.parse(c.bodyText) as { text: string; reply_markup?: { inline_keyboard: Array<Array<{ callback_data?: string }>> } })
      .find((p) => p.text.includes('Команда Запуска'));
    expect(themePrompt).toBeDefined();
    expect(themePrompt?.reply_markup?.inline_keyboard.flat().map((b) => b.callback_data)).toContain(
      'theme:office_minimal',
    );

    // 2. User selects theme:office_minimal then buy:pack5
    await app.inject({
      method: 'POST',
      url: '/api/telegram/webhook',
      headers: { 'x-telegram-bot-api-secret-token': webhookSecret },
      payload: {
        update_id: 11,
        callback_query: {
          id: 'cb_theme',
          data: 'theme:office_minimal',
          message: { message_id: 11, chat: { id: 777001, type: 'private' } },
        },
      },
    });

    recordedCalls.length = 0;
    const buyRes = await app.inject({
      method: 'POST',
      url: '/api/telegram/webhook',
      headers: { 'x-telegram-bot-api-secret-token': webhookSecret },
      payload: {
        update_id: 12,
        callback_query: {
          id: 'cb_buy',
          data: 'buy:pack5',
          message: { message_id: 12, chat: { id: 777001, type: 'private' } },
        },
      },
    });
    expect(buyRes.statusCode).toBe(200);

    const paymentMsg = recordedCalls
      .filter((c) => c.method === 'sendMessage')
      .map(
        (c) =>
          JSON.parse(c.bodyText) as {
            text: string;
            reply_markup?: { inline_keyboard: Array<Array<{ url?: string }>> };
          },
      )
      .find((p) => p.reply_markup?.inline_keyboard?.[0]?.[0]?.url);
    expect(paymentMsg).toBeDefined();

    const payUrl = new URL(paymentMsg!.reply_markup!.inline_keyboard[0]![0]!.url!);
    expect(payUrl.searchParams.get('OutSum')).toBe('999.00');
    const orderId = payUrl.searchParams.get('Shp_orderId')!;
    const invId = Number(payUrl.searchParams.get('InvId')!);
    expect(orderId).toBeTruthy();
    expect(invId).toBeGreaterThan(0);

    // 3. Robokassa confirms payment -> fulfillment triggers automatic ZIP & PDF delivery in Telegram
    recordedCalls.length = 0;
    const sig = computeRobokassaResultSig('999.000000', invId, password2, orderId, 'pack5');
    const webhookPayRes = await app.inject({
      method: 'POST',
      url: '/api/robokassa/result',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      payload: new URLSearchParams({
        OutSum: '999.000000',
        InvId: String(invId),
        SignatureValue: sig,
        Shp_orderId: orderId,
        Shp_tariff: 'pack5',
      }).toString(),
    });
    expect(webhookPayRes.statusCode).toBe(200);
    expect(webhookPayRes.body).toBe(`OK${invId}`);

    // Poll until background fulfillment & Telegram sendDocument complete (1 ZIP + 1 PDF)
    const started = Date.now();
    while (Date.now() - started < 15_000) {
      const docs = recordedCalls.filter((c) => c.method === 'sendDocument');
      if (docs.length >= 2) break;
      await new Promise((r) => setTimeout(r, 100));
    }

    const docs = recordedCalls.filter((c) => c.method === 'sendDocument');
    expect(docs.length).toBe(2);
    expect(docs[0]?.isMultipart).toBe(true);
    expect(docs[0]?.bodyText).toContain('.zip');
    expect(docs[1]?.bodyText).toContain('.pdf');

    // Verify promo token sent in completion message works via /promo
    const doneMessage = recordedCalls
      .filter((c) => c.method === 'sendMessage')
      .map((c) => (JSON.parse(c.bodyText) as { text: string }).text)
      .find((t) => t.includes('PACK5-'));
    expect(doneMessage).toBeDefined();
    const promoMatch = /PACK5-[A-F0-9]{16}/.exec(doneMessage!);
    expect(promoMatch).not.toBeNull();

    // Duplicate Robokassa webhook must NOT re-send Telegram documents
    const countBeforeDup = recordedCalls.filter((c) => c.method === 'sendDocument').length;
    const dupRes = await app.inject({
      method: 'POST',
      url: '/api/robokassa/result',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      payload: new URLSearchParams({
        OutSum: '999.000000',
        InvId: String(invId),
        SignatureValue: sig,
        Shp_orderId: orderId,
        Shp_tariff: 'pack5',
      }).toString(),
    });
    expect(dupRes.statusCode).toBe(200);
    await new Promise((r) => setTimeout(r, 150));
    expect(recordedCalls.filter((c) => c.method === 'sendDocument').length).toBe(countBeforeDup);

    // /promo returns remaining uses = 4
    recordedCalls.length = 0;
    await app.inject({
      method: 'POST',
      url: '/api/telegram/webhook',
      headers: { 'x-telegram-bot-api-secret-token': webhookSecret },
      payload: {
        update_id: 13,
        message: {
          message_id: 13,
          chat: { id: 777001, type: 'private' },
          text: `/promo ${promoMatch![0]}`,
        },
      },
    });
    const promoReply = recordedCalls
      .filter((c) => c.method === 'sendMessage')
      .map((c) => (JSON.parse(c.bodyText) as { text: string }).text)
      .join('\n');
    expect(promoReply).toContain('Осталось генераций: <b>4</b>');
  }, 30_000);
});
