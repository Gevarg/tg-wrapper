import { describe, expect, it } from 'vitest';
import { openDatabase } from '../apps/api/src/db/sqlite.js';
import { OrdersRepository } from '../apps/api/src/db/ordersRepo.js';
import { loadEnv } from '../apps/api/src/config/env.js';
import { buildOrderReadyEmailContent, createOrderMailer } from '../apps/api/src/services/mailer.js';
import type { StatsPayload } from '../apps/api/src/schemas/stats.js';
import type { FastifyBaseLogger } from 'fastify';
import type { Transporter } from 'nodemailer';

const SAMPLE_STATS: StatsPayload = {
  version: 1,
  chatTitle: 'Команда <Продукта> 2026',
  chatType: 'group_chat',
  period: '2026',
  fallbackNotice: null,
  messagesIn2026Count: 120,
  dateRange: { start: '2026-01-01', end: '2026-12-09' },
  totalMessages: 120,
  activeDays: 45,
  longestStreakDays: 12,
  peakHour: 21,
  peakWeekday: 3,
  hourlyDistribution: Array.from({ length: 24 }, () => 5),
  weekdayDistribution: [15, 18, 20, 25, 22, 10, 10],
  monthlyDistribution: Array.from({ length: 12 }, () => 10),
  topParticipants: [{ name: 'Аня', count: 60, sharePct: 50 }],
  midnightChampion: { name: 'Макс', count: 14 },
  topPosts: [],
  averagePostsPerActiveDay: 2.7,
  averageReactionsPerPost: 0,
  topEmojis: [{ emoji: '🔥', count: 15 }],
  topWords: [{ word: 'релиз', count: 22 }],
  quotes: ['Успеем до курантов!'],
};

const SILENT_LOGGER = {
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
  debug: () => undefined,
  fatal: () => undefined,
  trace: () => undefined,
  child: () => SILENT_LOGGER,
  level: 'info',
  silent: () => undefined,
} as unknown as FastifyBaseLogger;

describe('Order Ready Email Delivery (SMTP / RuSender)', () => {
  it('renders pack5 email with promo code, ZIP/PDF links, and escaped HTML', () => {
    const db = openDatabase(':memory:');
    const repo = new OrdersRepository(db);
    const created = repo.createOrder({
      tariff: 'pack5',
      theme: 'new_year_gradient',
      outSum: '999.00',
      email: 'client@example.ru',
      pdnConsent: true,
      stats: SAMPLE_STATS,
    });
    const paid = repo.markOrderPaidWithRobokassa(created.invId, '999.00');
    expect(paid.kind).toBe('marked_paid');
    if (paid.kind !== 'marked_paid') throw new Error('expected marked_paid');

    const content = buildOrderReadyEmailContent(
      paid.order,
      'https://tg-wrapped-2026.online',
      'support@tg-wrapped-2026.online',
    );

    expect(content.subject).toContain('промо-код на 4 чата');
    expect(content.text).toContain(paid.order.promoToken ?? '');
    expect(content.html).toContain(paid.order.promoToken ?? '');
    expect(content.html).toContain('Команда &lt;Продукта&gt; 2026');
    expect(content.html).toContain('format=zip');
    expect(content.html).toContain('format=pdf');
    expect(content.html).toContain('support@tg-wrapped-2026.online');
    db.close();
  });

  it('sends email once from noreply@ with replyTo support@ and enforces SQLite idempotency', async () => {
    const db = openDatabase(':memory:');
    const repo = new OrdersRepository(db);
    const created = repo.createOrder({
      tariff: 'pack5',
      theme: 'dark_neon',
      outSum: '999.00',
      email: 'buyer@example.ru',
      pdnConsent: true,
      stats: SAMPLE_STATS,
    });
    const paid = repo.markOrderPaidWithRobokassa(created.invId, '999.00');
    if (paid.kind !== 'marked_paid') throw new Error('expected marked_paid');

    const sent: Array<Record<string, unknown>> = [];
    const fakeTransport = {
      sendMail: async (mail: Record<string, unknown>) => {
        sent.push(mail);
        return { messageId: 'test-1' };
      },
    } as unknown as Transporter;

    const env = loadEnv({
      PUBLIC_WEB_URL: 'https://tg-wrapped-2026.online',
      SMTP_HOST: 'smtp.rusender.ru',
      SMTP_USER: 'user',
      SMTP_PASS: 'pass',
      SMTP_FROM: 'Итоги года 2026 <noreply@tg-wrapped-2026.online>',
      SMTP_REPLY_TO: 'support@tg-wrapped-2026.online',
    });

    const mailer = createOrderMailer({
      env,
      repo,
      logger: SILENT_LOGGER,
      transporter: fakeTransport,
    });

    const first = await mailer.sendOrderReadyEmail(paid.order);
    const second = await mailer.sendOrderReadyEmail(paid.order);

    expect(first).toBe(true);
    expect(second).toBe(false);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.from).toBe('Итоги года 2026 <noreply@tg-wrapped-2026.online>');
    expect(sent[0]?.replyTo).toBe('support@tg-wrapped-2026.online');
    expect(sent[0]?.to).toBe('buyer@example.ru');
    db.close();
  });

  it('sends via RuSender HTTP API with Bearer token, Idempotency-Key, and keyId', async () => {
    const db = openDatabase(':memory:');
    const repo = new OrdersRepository(db);
    const created = repo.createOrder({
      tariff: 'pack5',
      theme: 'new_year_gradient',
      outSum: '999.00',
      email: 'team@example.ru',
      pdnConsent: true,
      stats: SAMPLE_STATS,
    });
    const paid = repo.markOrderPaidWithRobokassa(created.invId, '999.00');
    if (paid.kind !== 'marked_paid') throw new Error('expected marked_paid');

    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fakeFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(input), init });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as typeof fetch;

    const env = loadEnv({
      PUBLIC_WEB_URL: 'https://tg-wrapped-2026.online',
      RUSENDER_API_KEY: 'rs_test_token',
      RUSENDER_KEY_ID: '26196',
      SMTP_FROM: 'Итоги года 2026 <no-reply@tg-wrapped-2026.online>',
      SMTP_REPLY_TO: 'support@tg-wrapped-2026.online',
    });

    const mailer = createOrderMailer({
      env,
      repo,
      logger: SILENT_LOGGER,
      fetchImpl: fakeFetch,
    });

    expect(await mailer.sendOrderReadyEmail(paid.order)).toBe(true);
    expect(await mailer.sendOrderReadyEmail(paid.order)).toBe(false);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe('https://api.rusender.ru/api/v1/public/emails');
    const headers = calls[0]?.init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer rs_test_token');
    expect(headers['Idempotency-Key']).toBe(`order-ready-${paid.order.id}`);
    const body = JSON.parse(String(calls[0]?.init?.body)) as {
      data: { from: { email: string }; to: { email: string }; keyId: number; html: string };
    };
    expect(body.data.from.email).toBe('no-reply@tg-wrapped-2026.online');
    expect(body.data.to.email).toBe('team@example.ru');
    expect(body.data.keyId).toBe(26196);
    expect(body.data.html).toContain(paid.order.promoToken ?? '');
    db.close();
  });
});
