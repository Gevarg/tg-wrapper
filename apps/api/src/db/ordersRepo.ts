import { randomBytes, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { runInImmediateTransaction } from './sqlite.js';
import type { AiSummary } from '../schemas/ai.js';
import type { OrderStatus, OrderTariff, Tariff } from '../schemas/orders.js';
import type { CardTheme, StatsPayload } from '../schemas/stats.js';

export interface OrderRecord {
  invId: number;
  id: string;
  accessToken: string;
  tariff: OrderTariff;
  theme: CardTheme;
  outSum: string;
  email: string | null;
  pdnConsent: boolean;
  status: OrderStatus;
  stats: StatsPayload;
  extraStats: StatsPayload[];
  aiSummary: AiSummary | null;
  zipBlob: Buffer | null;
  pdfBlob: Buffer | null;
  promoToken: string | null;
  redeemedFromToken: string | null;
  paidRawOutSum: string | null;
  telegramChatId: string | null;
  telegramDeliveredAt: string | null;
  emailSentAt: string | null;
  createdAt: string;
  paidAt: string | null;
  readyAt: string | null;
}

export interface PromoTokenRecord {
  token: string;
  sourceOrderId: string;
  remainingUses: number;
  createdAt: string;
}

interface RawOrderRow {
  inv_id: number;
  id: string;
  access_token: string;
  tariff: string;
  theme: string;
  out_sum: string;
  email: string | null;
  pdn_consent: number;
  status: string;
  stats_json: string;
  extra_stats_json: string | null;
  ai_json: string | null;
  zip_blob: Uint8Array | null;
  pdf_blob: Uint8Array | null;
  promo_token: string | null;
  redeemed_from_token: string | null;
  paid_raw_out_sum: string | null;
  telegram_chat_id: string | null;
  telegram_delivered_at: string | null;
  email_sent_at: string | null;
  created_at: string;
  paid_at: string | null;
  ready_at: string | null;
}

interface RawPromoTokenRow {
  token: string;
  source_order_id: string;
  remaining_uses: number;
  created_at: string;
}

function parseDecimalParts(raw: string): { intPart: string; fracPart: string } | null {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(raw.trim());
  if (!match) return null;
  return {
    intPart: match[1] ?? '0',
    fracPart: match[2] ?? '',
  };
}

export function areOutSumsEqual(rawOutSum: string, expectedOutSum: string): boolean {
  const a = parseDecimalParts(rawOutSum);
  const b = parseDecimalParts(expectedOutSum);
  if (!a || !b) return false;

  const scale = Math.max(a.fracPart.length, b.fracPart.length);
  const scaledA = BigInt(a.intPart + a.fracPart.padEnd(scale, '0'));
  const scaledB = BigInt(b.intPart + b.fracPart.padEnd(scale, '0'));
  return scaledA === scaledB;
}

function toBufferOrNull(value: Uint8Array | null): Buffer | null {
  if (!value) return null;
  return Buffer.from(value);
}

function mapOrderRow(row: RawOrderRow): OrderRecord {
  return {
    invId: Number(row.inv_id),
    id: row.id,
    accessToken: row.access_token,
    tariff: row.tariff as OrderTariff,
    theme: row.theme as CardTheme,
    outSum: row.out_sum,
    email: row.email,
    pdnConsent: row.pdn_consent === 1,
    status: row.status as OrderStatus,
    stats: JSON.parse(row.stats_json) as StatsPayload,
    extraStats: row.extra_stats_json
      ? (JSON.parse(row.extra_stats_json) as StatsPayload[])
      : [],
    aiSummary: row.ai_json ? (JSON.parse(row.ai_json) as AiSummary) : null,
    zipBlob: toBufferOrNull(row.zip_blob),
    pdfBlob: toBufferOrNull(row.pdf_blob),
    promoToken: row.promo_token,
    redeemedFromToken: row.redeemed_from_token,
    paidRawOutSum: row.paid_raw_out_sum,
    telegramChatId: row.telegram_chat_id,
    telegramDeliveredAt: row.telegram_delivered_at,
    emailSentAt: row.email_sent_at,
    createdAt: row.created_at,
    paidAt: row.paid_at,
    readyAt: row.ready_at,
  };
}

export interface CreateOrderParams {
  tariff: Tariff;
  theme: CardTheme;
  outSum: string;
  email: string | null;
  pdnConsent: boolean;
  stats: StatsPayload;
  extraStats?: StatsPayload[];
  telegramChatId?: string | null;
}

export type MarkPaidResult =
  | { kind: 'not_found' }
  | { kind: 'amount_mismatch'; expectedOutSum: string }
  | { kind: 'already_paid'; order: OrderRecord }
  | { kind: 'marked_paid'; order: OrderRecord };

export type RedeemPromoResult =
  | { kind: 'invalid_or_exhausted' }
  | { kind: 'insufficient_uses'; availableUses: number; neededUses: number }
  | { kind: 'redeemed'; order: OrderRecord; remainingUses: number };

export class OrdersRepository {
  constructor(private readonly db: DatabaseSync) {}

  createOrder(params: CreateOrderParams): OrderRecord {
    const id = randomUUID();
    const accessToken = randomBytes(24).toString('hex');
    const statsJson = JSON.stringify(params.stats);
    const extraStatsJson =
      params.extraStats && params.extraStats.length > 0
        ? JSON.stringify(params.extraStats)
        : null;

    const stmt = this.db.prepare(`
      INSERT INTO orders (
        id,
        access_token,
        tariff,
        theme,
        out_sum,
        email,
        pdn_consent,
        status,
        stats_json,
        extra_stats_json,
        telegram_chat_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?, ?)
    `);

    stmt.run(
      id,
      accessToken,
      params.tariff,
      params.theme,
      params.outSum,
      params.email,
      params.pdnConsent ? 1 : 0,
      statsJson,
      extraStatsJson,
      params.telegramChatId ?? null,
    );

    const created = this.getOrderById(id);
    if (!created) {
      throw new Error(`Failed to reload created order ${id}`);
    }
    return created;
  }

  getOrderById(id: string): OrderRecord | null {
    const row = this.db
      .prepare('SELECT * FROM orders WHERE id = ?')
      .get(id) as RawOrderRow | undefined;
    return row ? mapOrderRow(row) : null;
  }

  getOrderByInvId(invId: number): OrderRecord | null {
    const row = this.db
      .prepare('SELECT * FROM orders WHERE inv_id = ?')
      .get(invId) as RawOrderRow | undefined;
    return row ? mapOrderRow(row) : null;
  }

  getPromoToken(token: string): PromoTokenRecord | null {
    const row = this.db
      .prepare('SELECT * FROM promo_tokens WHERE token = ?')
      .get(token) as RawPromoTokenRow | undefined;
    if (!row) return null;
    return {
      token: row.token,
      sourceOrderId: row.source_order_id,
      remainingUses: Number(row.remaining_uses),
      createdAt: row.created_at,
    };
  }

  markOrderPaidWithRobokassa(invId: number, rawOutSum: string): MarkPaidResult {
    return runInImmediateTransaction(this.db, () => {
      const existing = this.getOrderByInvId(invId);
      if (!existing) {
        return { kind: 'not_found' };
      }

      if (!areOutSumsEqual(rawOutSum, existing.outSum)) {
        return { kind: 'amount_mismatch', expectedOutSum: existing.outSum };
      }

      if (existing.status === 'PAID' || existing.status === 'READY') {
        return { kind: 'already_paid', order: existing };
      }

      const chatCount = 1 + existing.extraStats.length;
      const promoUsesToMint = Math.max(0, 5 - chatCount);
      let promoToken: string | null = existing.promoToken;
      if (existing.tariff === 'pack5' && !promoToken && promoUsesToMint > 0) {
        promoToken = `PACK5-${randomBytes(8).toString('hex').toUpperCase()}`;
        this.db
          .prepare(
            `
            INSERT INTO promo_tokens (token, source_order_id, remaining_uses)
            VALUES (?, ?, ?)
            `,
          )
          .run(promoToken, existing.id, promoUsesToMint);
      }

      this.db
        .prepare(
          `
          UPDATE orders
          SET
            status = 'PAID',
            paid_raw_out_sum = ?,
            paid_at = datetime('now'),
            promo_token = ?
          WHERE inv_id = ? AND status = 'PENDING'
          `,
        )
        .run(rawOutSum, promoToken, invId);

      const updated = this.getOrderByInvId(invId);
      if (!updated) {
        throw new Error(`Failed to reload order for invId=${invId}`);
      }
      return { kind: 'marked_paid', order: updated };
    });
  }

  redeemPromoToken(params: {
    promoToken: string;
    stats: StatsPayload;
    extraStats?: StatsPayload[];
    theme: CardTheme;
  }): RedeemPromoResult {
    return runInImmediateTransaction(this.db, () => {
      const extraStats = params.extraStats ?? [];
      const neededUses = 1 + extraStats.length;

      const updateToken = this.db
        .prepare(
          `
          UPDATE promo_tokens
          SET remaining_uses = remaining_uses - ?
          WHERE token = ? AND remaining_uses >= ?
          `,
        )
        .run(neededUses, params.promoToken, neededUses);

      if (Number(updateToken.changes) === 0) {
        const existingToken = this.getPromoToken(params.promoToken);
        if (existingToken && existingToken.remainingUses > 0 && existingToken.remainingUses < neededUses) {
          return {
            kind: 'insufficient_uses',
            availableUses: existingToken.remainingUses,
            neededUses,
          };
        }
        return { kind: 'invalid_or_exhausted' };
      }

      const tokenRow = this.getPromoToken(params.promoToken);
      const remainingUses = tokenRow ? tokenRow.remainingUses : 0;

      const id = randomUUID();
      const accessToken = randomBytes(24).toString('hex');
      const statsJson = JSON.stringify(params.stats);
      const extraStatsJson = extraStats.length > 0 ? JSON.stringify(extraStats) : null;

      this.db
        .prepare(
          `
          INSERT INTO orders (
            id,
            access_token,
            tariff,
            theme,
            out_sum,
            email,
            pdn_consent,
            status,
            stats_json,
            extra_stats_json,
            redeemed_from_token,
            paid_raw_out_sum,
            paid_at
          ) VALUES (?, ?, 'redeem', ?, '0.00', NULL, 0, 'PAID', ?, ?, ?, '0.00', datetime('now'))
          `,
        )
        .run(id, accessToken, params.theme, statsJson, extraStatsJson, params.promoToken);

      const created = this.getOrderById(id);
      if (!created) {
        throw new Error(`Failed to reload redeemed order ${id}`);
      }

      return { kind: 'redeemed', order: created, remainingUses };
    });
  }

  markOrderReady(params: {
    orderId: string;
    aiSummary: AiSummary;
    zipBlob: Buffer;
    pdfBlob: Buffer;
  }): OrderRecord {
    this.db
      .prepare(
        `
        UPDATE orders
        SET
          status = 'READY',
          ai_json = ?,
          zip_blob = ?,
          pdf_blob = ?,
          ready_at = datetime('now')
        WHERE id = ?
        `,
      )
      .run(
        JSON.stringify(params.aiSummary),
        params.zipBlob,
        params.pdfBlob,
        params.orderId,
      );

    const updated = this.getOrderById(params.orderId);
    if (!updated) {
      throw new Error(`Failed to reload ready order ${params.orderId}`);
    }
    return updated;
  }

  claimTelegramDelivery(orderId: string): boolean {
    const res = this.db
      .prepare(
        `
        UPDATE orders
        SET telegram_delivered_at = datetime('now')
        WHERE id = ? AND telegram_chat_id IS NOT NULL AND telegram_delivered_at IS NULL
        `,
      )
      .run(orderId);
    return Number(res.changes) > 0;
  }

  resetTelegramDelivery(orderId: string): void {
    this.db
      .prepare('UPDATE orders SET telegram_delivered_at = NULL WHERE id = ?')
      .run(orderId);
  }

  claimEmailDelivery(orderId: string): boolean {
    const res = this.db
      .prepare(
        `
        UPDATE orders
        SET email_sent_at = datetime('now')
        WHERE id = ? AND email IS NOT NULL AND email_sent_at IS NULL
        `,
      )
      .run(orderId);
    return Number(res.changes) > 0;
  }

  resetEmailDelivery(orderId: string): void {
    this.db
      .prepare('UPDATE orders SET email_sent_at = NULL WHERE id = ?')
      .run(orderId);
  }
}
