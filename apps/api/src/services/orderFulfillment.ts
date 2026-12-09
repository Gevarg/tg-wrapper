import type { EnvConfig } from '../config/env.js';
import type { OrderRecord, OrdersRepository } from '../db/ordersRepo.js';
import { renderRecapCards } from './cardRenderer.js';
import { buildPdfPackage, buildZipPackage } from './packageBuilder.js';
import { generateAiSummary } from './proxyApiAi.js';

export interface OrderFulfillmentService {
  ensureOrderFulfilled(orderId: string): Promise<OrderRecord>;
  triggerOrderFulfillment(orderId: string): void;
}

export function createOrderFulfillmentService(deps: {
  repo: OrdersRepository;
  env: EnvConfig;
  onOrderReady?: (order: OrderRecord) => Promise<void> | void;
  onBackgroundError?: (orderId: string, error: unknown) => void;
}): OrderFulfillmentService {
  const inFlight = new Map<string, Promise<void>>();

  async function runFulfillment(order: OrderRecord): Promise<void> {
    const aiSummary = await generateAiSummary(order.stats, deps.env);
    const cards = await renderRecapCards(order.stats, aiSummary, order.theme);
    const [zipBlob, pdfBlob] = await Promise.all([
      buildZipPackage(cards),
      buildPdfPackage(cards),
    ]);

    const readyOrder = deps.repo.markOrderReady({
      orderId: order.id,
      aiSummary,
      zipBlob,
      pdfBlob,
    });

    if (deps.onOrderReady) {
      try {
        await deps.onOrderReady(readyOrder);
      } catch (err) {
        deps.onBackgroundError?.(order.id, err);
      }
    }
  }

  async function ensureOrderFulfilled(orderId: string): Promise<OrderRecord> {
    const current = deps.repo.getOrderById(orderId);
    if (!current) {
      throw new Error(`Order not found: ${orderId}`);
    }
    if (current.status === 'PENDING') {
      throw new Error(`Order is not paid yet: ${orderId}`);
    }
    if (current.status === 'READY' && current.zipBlob && current.pdfBlob) {
      return current;
    }

    let promise = inFlight.get(orderId);
    if (!promise) {
      promise = runFulfillment(current).finally(() => {
        inFlight.delete(orderId);
      });
      inFlight.set(orderId, promise);
    }

    await promise;

    const updated = deps.repo.getOrderById(orderId);
    if (!updated || updated.status !== 'READY' || !updated.zipBlob || !updated.pdfBlob) {
      throw new Error(`Order fulfillment failed to produce artifacts for ${orderId}`);
    }
    return updated;
  }

  function triggerOrderFulfillment(orderId: string): void {
    void ensureOrderFulfilled(orderId).catch((error) => {
      deps.onBackgroundError?.(orderId, error);
    });
  }

  return {
    ensureOrderFulfilled,
    triggerOrderFulfillment,
  };
}
