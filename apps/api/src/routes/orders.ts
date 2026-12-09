import { timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { EnvConfig } from '../config/env.js';
import type { OrderRecord, OrdersRepository } from '../db/ordersRepo.js';
import { CreateOrderSchema, RedeemOrderSchema } from '../schemas/orders.js';
import type { OrderFulfillmentService } from '../services/orderFulfillment.js';
import { buildRobokassaPaymentUrl } from '../services/robokassa.js';

const ORDER_BODY_LIMIT_BYTES = 51_200;

function multiplyPriceRub(unitPrice: string, count: number): string {
  const [rubStr = '0', kopStr = '00'] = unitPrice.split('.');
  const unitKop = Number(rubStr) * 100 + Number(kopStr.padEnd(2, '0').slice(0, 2));
  const totalKop = unitKop * Math.max(1, count);
  const rub = Math.floor(totalKop / 100);
  const kop = totalKop % 100;
  return `${rub}.${String(kop).padStart(2, '0')}`;
}

function extractAccessToken(request: FastifyRequest): string | null {
  const query = request.query as Record<string, unknown> | undefined;
  const queryToken = typeof query?.accessToken === 'string' ? query.accessToken.trim() : '';
  if (queryToken.length > 0) {
    return queryToken;
  }

  const headerValue = request.headers['x-access-token'];
  if (typeof headerValue === 'string' && headerValue.trim().length > 0) {
    return headerValue.trim();
  }

  return null;
}

function isTokenMatch(expected: string, actual: string): boolean {
  const expectedBuf = Buffer.from(expected, 'utf8');
  const actualBuf = Buffer.from(actual, 'utf8');
  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }
  return timingSafeEqual(expectedBuf, actualBuf);
}

export async function registerOrdersRoutes(
  app: FastifyInstance,
  deps: {
    env: EnvConfig;
    repo: OrdersRepository;
    fulfillment: OrderFulfillmentService;
  },
): Promise<void> {
  app.post(
    '/api/orders',
    {
      config: {},
      bodyLimit: ORDER_BODY_LIMIT_BYTES,
    },
    async (request, reply) => {
      const parsed = CreateOrderSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: 'Некорректные данные заказа',
          details: parsed.error.flatten(),
        });
      }

      const { stats, extraStats, theme, tariff, email, pdnConsent } = parsed.data;
      if (email && pdnConsent !== true) {
        return reply.status(400).send({
          error: 'Необходимо согласие на обработку персональных данных',
        });
      }

      const chatCount = 1 + extraStats.length;
      const outSum =
        tariff === 'pack5'
          ? deps.env.ROBOKASSA_PACK5_PRICE_RUB
          : multiplyPriceRub(deps.env.ROBOKASSA_PRICE_RUB, chatCount);

      const order = deps.repo.createOrder({
        tariff,
        theme,
        outSum,
        email: email ?? null,
        pdnConsent: Boolean(pdnConsent),
        stats,
        extraStats,
      });

      const description =
        tariff === 'pack5'
          ? `Itogi goda 2026 Telegram Pack5 (${chatCount})`
          : chatCount > 1
            ? `Itogi goda 2026 Telegram HD x${chatCount}`
            : 'Itogi goda 2026 Telegram HD';

      const paymentUrl = buildRobokassaPaymentUrl(
        {
          invId: order.invId,
          outSum: order.outSum,
          description,
          email: order.email,
          shpParams: {
            Shp_orderId: order.id,
            Shp_tariff: order.tariff,
          },
        },
        deps.env,
      );

      return reply.status(201).send({
        orderId: order.id,
        accessToken: order.accessToken,
        invId: order.invId,
        amount: order.outSum,
        tariff: order.tariff,
        chatCount,
        status: order.status,
        paymentUrl,
      });
    },
  );

  app.post(
    '/api/orders/redeem',
    {
      bodyLimit: ORDER_BODY_LIMIT_BYTES,
    },
    async (request, reply) => {
      const parsed = RedeemOrderSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: 'Некорректные данные для активации промо-токена',
          details: parsed.error.flatten(),
        });
      }

      const redeemed = deps.repo.redeemPromoToken(parsed.data);
      if (redeemed.kind === 'insufficient_uses') {
        return reply.status(400).send({
          error: `На промо-токене осталось ${redeemed.availableUses} генерац., а загружено ${redeemed.neededUses} чатов. Уберите лишние файлы или оформите новый заказ.`,
        });
      }
      if (redeemed.kind === 'invalid_or_exhausted') {
        return reply.status(403).send({
          error: 'Промо-токен недействителен или исчерпан',
        });
      }

      let finalOrder: OrderRecord = redeemed.order;
      try {
        finalOrder = await deps.fulfillment.ensureOrderFulfilled(redeemed.order.id);
      } catch (err) {
        request.log.warn({ err, orderId: redeemed.order.id }, 'Deferred fulfillment after redeem');
      }

      return reply.status(201).send({
        orderId: finalOrder.id,
        accessToken: finalOrder.accessToken,
        status: finalOrder.status,
        remainingUses: redeemed.remainingUses,
      });
    },
  );

  app.get('/api/orders/:id', async (request, reply) => {
    const params = request.params as { id: string };
    const token = extractAccessToken(request);
    if (!token) {
      return reply.status(403).send({ error: 'Forbidden' });
    }

    const order = deps.repo.getOrderById(params.id);
    if (!order) {
      return reply.status(404).send({ error: 'Order not found' });
    }

    if (!isTokenMatch(order.accessToken, token)) {
      return reply.status(403).send({ error: 'Forbidden' });
    }

    const promoRemainingUses = order.promoToken
      ? (deps.repo.getPromoToken(order.promoToken)?.remainingUses ?? 0)
      : null;

    return reply.status(200).send({
      orderId: order.id,
      status: order.status,
      tariff: order.tariff,
      theme: order.theme,
      amount: order.outSum,
      chatCount: 1 + order.extraStats.length,
      chatTitles: [order.stats.chatTitle, ...order.extraStats.map((s) => s.chatTitle)],
      promoToken: order.promoToken,
      promoRemainingUses,
      createdAt: order.createdAt,
      readyAt: order.readyAt,
    });
  });

  app.get('/api/orders/:id/download', async (request, reply) => {
    const params = request.params as { id: string };
    const query = request.query as { format?: unknown };
    const token = extractAccessToken(request);
    if (!token) {
      return reply.status(403).send({ error: 'Forbidden' });
    }

    const order = deps.repo.getOrderById(params.id);
    if (!order) {
      return reply.status(404).send({ error: 'Order not found' });
    }

    if (!isTokenMatch(order.accessToken, token)) {
      return reply.status(403).send({ error: 'Forbidden' });
    }

    if (order.status === 'PENDING') {
      return reply.status(402).send({ error: 'Order is not paid yet' });
    }

    const formatRaw = typeof query.format === 'string' ? query.format.toLowerCase() : 'zip';
    if (formatRaw !== 'zip' && formatRaw !== 'pdf') {
      return reply.status(400).send({ error: 'Unsupported format. Use zip or pdf.' });
    }

    const readyOrder = await deps.fulfillment.ensureOrderFulfilled(order.id);
    if (formatRaw === 'pdf') {
      if (!readyOrder.pdfBlob) {
        return reply.status(500).send({ error: 'PDF package unavailable' });
      }
      return reply
        .status(200)
        .header('Content-Type', 'application/pdf')
        .header(
          'Content-Disposition',
          `attachment; filename="tg-recap-2026-${readyOrder.id}.pdf"`,
        )
        .send(readyOrder.pdfBlob);
    }

    if (!readyOrder.zipBlob) {
      return reply.status(500).send({ error: 'ZIP package unavailable' });
    }

    return reply
      .status(200)
      .header('Content-Type', 'application/zip')
      .header(
        'Content-Disposition',
        `attachment; filename="tg-recap-2026-${readyOrder.id}.zip"`,
      )
      .send(readyOrder.zipBlob);
  });
}
