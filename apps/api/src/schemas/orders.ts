import { z } from 'zod';
import { CardThemeSchema, StatsPayloadSchema } from './stats.js';

export const TariffSchema = z.enum(['single', 'pack5']);
export type Tariff = z.infer<typeof TariffSchema>;

export const AllTariffSchema = z.enum(['single', 'pack5', 'redeem']);
export type OrderTariff = z.infer<typeof AllTariffSchema>;

export const OrderStatusSchema = z.enum(['PENDING', 'PAID', 'READY']);
export type OrderStatus = z.infer<typeof OrderStatusSchema>;

const OptionalEmailSchema = z
  .string()
  .trim()
  .max(254)
  .optional()
  .transform((val) => (val && val.length > 0 ? val : undefined))
  .refine((val) => val === undefined || z.string().email().safeParse(val).success, {
    message: 'Некорректный формат email',
  });

export const CreateOrderSchema = z.object({
  stats: StatsPayloadSchema,
  extraStats: z.array(StatsPayloadSchema).max(4).optional().default([]),
  theme: CardThemeSchema,
  tariff: TariffSchema.default('single'),
  email: OptionalEmailSchema,
  pdnConsent: z.boolean().optional(),
});
export type CreateOrderInput = z.infer<typeof CreateOrderSchema>;

export const RedeemOrderSchema = z.object({
  promoToken: z.string().trim().min(8).max(128),
  stats: StatsPayloadSchema,
  extraStats: z.array(StatsPayloadSchema).max(4).optional().default([]),
  theme: CardThemeSchema,
});
export type RedeemOrderInput = z.infer<typeof RedeemOrderSchema>;

export const RobokassaResultSchema = z
  .object({
    OutSum: z
      .string({
        required_error: 'OutSum is required',
        invalid_type_error: 'OutSum must be a raw decimal string',
      })
      .regex(/^\d+(\.\d+)?$/, 'Invalid OutSum format'),
    InvId: z.union([
      z.string().regex(/^[1-9]\d*$/, 'Invalid InvId'),
      z
        .number()
        .int()
        .positive()
        .refine((n) => Number.isSafeInteger(n), 'Invalid InvId')
        .transform((n) => String(n)),
    ]),
    SignatureValue: z
      .string()
      .trim()
      .regex(/^[a-fA-F0-9]{16,128}$/, 'Invalid SignatureValue'),
  })
  .passthrough();

export type RobokassaResultInput = z.infer<typeof RobokassaResultSchema>;

export function extractShpParams(payload: Record<string, unknown>): Record<string, string> {
  const shp: Record<string, string> = {};
  for (const [key, value] of Object.entries(payload)) {
    if (!key.startsWith('Shp_')) {
      continue;
    }
    if (typeof value === 'string') {
      shp[key] = value;
    } else if (typeof value === 'number' || typeof value === 'boolean') {
      shp[key] = String(value);
    }
  }
  return shp;
}
