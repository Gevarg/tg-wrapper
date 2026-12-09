import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { EnvConfig } from '../config/env.js';
import type { OrdersRepository } from '../db/ordersRepo.js';
import { extractShpParams, RobokassaResultSchema } from '../schemas/orders.js';
import type { OrderFulfillmentService } from '../services/orderFulfillment.js';
import { verifyRobokassaResultSignature } from '../services/robokassa.js';

function getRawPayload(request: FastifyRequest): Record<string, unknown> {
  if (request.method === 'GET') {
    return (request.query as Record<string, unknown> | undefined) ?? {};
  }

  if (request.body && typeof request.body === 'object' && !Array.isArray(request.body)) {
    return request.body as Record<string, unknown>;
  }

  return (request.query as Record<string, unknown> | undefined) ?? {};
}

export async function registerRobokassaRoutes(
  app: FastifyInstance,
  deps: {
    env: EnvConfig;
    repo: OrdersRepository;
    fulfillment: OrderFulfillmentService;
  },
): Promise<void> {
  const handleResult = async (request: FastifyRequest, reply: FastifyReply) => {
    const rawPayload = getRawPayload(request);
    const parsed = RobokassaResultSchema.safeParse(rawPayload);

    if (!parsed.success) {
      return reply.status(400).send({
        error: 'Invalid Robokassa result payload',
        details: parsed.error.flatten(),
      });
    }

    const shpParams = extractShpParams(rawPayload);
    const isSignatureValid = verifyRobokassaResultSignature(
      {
        rawOutSum: parsed.data.OutSum,
        invId: parsed.data.InvId,
        signatureValue: parsed.data.SignatureValue,
        shpParams,
      },
      deps.env,
    );

    if (!isSignatureValid) {
      return reply.status(403).send({ error: 'Invalid signature' });
    }

    const invIdNum = Number(parsed.data.InvId);
    const paidResult = deps.repo.markOrderPaidWithRobokassa(invIdNum, parsed.data.OutSum);

    if (paidResult.kind === 'not_found') {
      return reply.status(404).send({ error: 'Order not found' });
    }

    if (paidResult.kind === 'amount_mismatch') {
      return reply.status(400).send({ error: 'OutSum does not match order amount' });
    }

    if (paidResult.kind === 'marked_paid') {
      deps.fulfillment.triggerOrderFulfillment(paidResult.order.id);
    }

    return reply
      .status(200)
      .header('Content-Type', 'text/plain; charset=utf-8')
      .send(`OK${parsed.data.InvId}`);
  };

  app.post('/api/robokassa/result', handleResult);
  app.get('/api/robokassa/result', handleResult);
  app.post('/api/payments/robokassa/result', handleResult);
  app.get('/api/payments/robokassa/result', handleResult);
}
