import type { EnvConfig } from '../config/env.js';
import type { OrderRecord, OrdersRepository } from '../db/ordersRepo.js';
import { renderRecapCards, type RenderedCard } from './cardRenderer.js';
import { buildPdfPackage, buildZipPackage } from './packageBuilder.js';
import { generateAiSummary } from './proxyApiAi.js';

function toSafeFolderSegment(raw: string, index: number): string {
  const cleaned = raw
    .normalize('NFKD')
    .replace(/[^a-zA-Zа-яА-ЯёЁ0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);
  const prefix = String(index + 1).padStart(2, '0');
  return cleaned.length > 0 ? `${prefix}-${cleaned}` : `${prefix}-chat`;
}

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
    const allStats = [order.stats, ...order.extraStats];
    const aiSummaries = await Promise.all(
      allStats.map((stats) => generateAiSummary(stats, deps.env)),
    );

    const allCards: RenderedCard[] = [];
    for (let i = 0; i < allStats.length; i += 1) {
      const stats = allStats[i];
      const summary = aiSummaries[i];
      if (!stats || !summary) continue;

      const rendered = await renderRecapCards(stats, summary, order.theme);
      if (allStats.length === 1) {
        allCards.push(...rendered);
      } else {
        const folder = toSafeFolderSegment(stats.chatTitle, i);
        for (const card of rendered) {
          allCards.push({
            filename: `${folder}/${card.filename}`,
            png: card.png,
          });
        }
      }
    }

    const [zipBlob, pdfBlob] = await Promise.all([
      buildZipPackage(allCards),
      buildPdfPackage(allCards),
    ]);

    const readyOrder = deps.repo.markOrderReady({
      orderId: order.id,
      aiSummary: aiSummaries[0]!,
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
