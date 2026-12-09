import { z } from 'zod';
import type { CardTheme, StatsPayload, TariffType } from '../types/stats';

export const ACTIVE_ORDER_STORAGE_KEY = 'tg_recap_active_order';

export interface StoredOrderRef {
  orderId: string;
  accessToken: string;
}

export function readStoredOrder(): StoredOrderRef | null {
  try {
    const raw = window.localStorage.getItem(ACTIVE_ORDER_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed === 'object' &&
      'orderId' in parsed &&
      'accessToken' in parsed &&
      typeof (parsed as StoredOrderRef).orderId === 'string' &&
      typeof (parsed as StoredOrderRef).accessToken === 'string'
    ) {
      return parsed as StoredOrderRef;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function saveStoredOrder(ref: StoredOrderRef): void {
  try {
    window.localStorage.setItem(ACTIVE_ORDER_STORAGE_KEY, JSON.stringify(ref));
  } catch {
    // ignore storage errors
  }
}

export const CreateOrderResponseSchema = z.object({
  orderId: z.string().min(1),
  accessToken: z.string().min(1),
  invId: z.number().int().positive(),
  amount: z.string().min(1),
  tariff: z.enum(['single', 'pack5']),
  chatCount: z.number().int().positive().optional().default(1),
  status: z.enum(['PENDING', 'PAID', 'READY']),
  paymentUrl: z.string().url(),
});

export const RedeemOrderResponseSchema = z.object({
  orderId: z.string().min(1),
  accessToken: z.string().min(1),
  status: z.enum(['PAID', 'READY']),
  remainingUses: z.number().int().nonnegative(),
});

export const OrderStatusResponseSchema = z.object({
  orderId: z.string().min(1),
  status: z.enum(['PENDING', 'PAID', 'READY']),
  tariff: z.enum(['single', 'pack5', 'redeem']),
  theme: z.enum(['dark_neon', 'office_minimal', 'new_year_gradient']),
  amount: z.string().min(1),
  chatCount: z.number().int().positive().optional().default(1),
  chatTitles: z.array(z.string()).optional().default([]),
  promoToken: z.string().nullable().optional().default(null),
  promoRemainingUses: z.number().int().nonnegative().nullable().optional().default(null),
  createdAt: z.string(),
  readyAt: z.string().nullable().optional().default(null),
});

export type CreateOrderResponse = z.infer<typeof CreateOrderResponseSchema>;
export type RedeemOrderResponse = z.infer<typeof RedeemOrderResponseSchema>;
export type OrderStatusResponse = z.infer<typeof OrderStatusResponseSchema>;

export function getApiBaseUrl(): string {
  return (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');
}

async function parseErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const data: unknown = await response.json();
    if (data && typeof data === 'object' && 'error' in data) {
      const msg = (data as { error?: unknown }).error;
      if (typeof msg === 'string' && msg.trim().length > 0) {
        return msg;
      }
    }
  } catch {
    // ignore non-JSON body
  }
  return `${fallback} (HTTP ${response.status})`;
}

export async function createOrder(input: {
  stats: StatsPayload;
  extraStats?: StatsPayload[];
  theme: CardTheme;
  tariff: TariffType;
  email?: string;
  pdnConsent: boolean;
}): Promise<CreateOrderResponse> {
  const base = getApiBaseUrl();
  const trimmedEmail = input.email?.trim() ?? '';
  const extraStats = input.extraStats && input.extraStats.length > 0 ? input.extraStats : undefined;
  const body = {
    stats: input.stats,
    ...(extraStats ? { extraStats } : {}),
    theme: input.theme,
    tariff: input.tariff,
    ...(trimmedEmail ? { email: trimmedEmail, pdnConsent: input.pdnConsent } : { pdnConsent: input.pdnConsent }),
  };

  const response = await fetch(`${base}/api/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, 'Не удалось создать заказ'));
  }

  const json: unknown = await response.json();
  return CreateOrderResponseSchema.parse(json);
}

export async function redeemPromoToken(input: {
  promoToken: string;
  stats: StatsPayload;
  extraStats?: StatsPayload[];
  theme: CardTheme;
}): Promise<RedeemOrderResponse> {
  const base = getApiBaseUrl();
  const extraStats = input.extraStats && input.extraStats.length > 0 ? input.extraStats : undefined;
  const response = await fetch(`${base}/api/orders/redeem`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      promoToken: input.promoToken.trim(),
      stats: input.stats,
      ...(extraStats ? { extraStats } : {}),
      theme: input.theme,
    }),
  });

  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, 'Не удалось активировать промо-токен'));
  }

  const json: unknown = await response.json();
  return RedeemOrderResponseSchema.parse(json);
}

export async function getOrderStatus(
  orderId: string,
  accessToken: string,
): Promise<OrderStatusResponse> {
  const base = getApiBaseUrl();
  const response = await fetch(
    `${base}/api/orders/${encodeURIComponent(orderId)}?accessToken=${encodeURIComponent(accessToken)}`,
    {
      headers: {
        'x-access-token': accessToken,
      },
    },
  );

  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, 'Не удалось проверить статус заказа'));
  }

  const json: unknown = await response.json();
  return OrderStatusResponseSchema.parse(json);
}

export function getOrderDownloadUrl(
  orderId: string,
  accessToken: string,
  format: 'zip' | 'pdf',
): string {
  const base = getApiBaseUrl();
  return `${base}/api/orders/${encodeURIComponent(orderId)}/download?format=${format}&accessToken=${encodeURIComponent(accessToken)}`;
}
