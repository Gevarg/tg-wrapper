import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../apps/api/src/server.js';
import {
  buildRobokassaPaymentUrl,
  sanitizeRobokassaDescription,
} from '../apps/api/src/services/robokassa.js';
import { parseTelegramExport } from '../apps/web/src/parser/telegramParser';
import type { StatsPayload } from '../apps/api/src/schemas/stats.js';

function computeSignature(parts: readonly string[], algo: 'sha256' | 'md5' = 'sha256'): string {
  return createHash(algo).update(parts.join(':')).digest('hex').toUpperCase();
}

function loadGroupStats(): StatsPayload {
  const raw: unknown = JSON.parse(
    readFileSync(resolve(process.cwd(), 'fixtures/group-chat-sample.json'), 'utf8'),
  );
  return parseTelegramExport(raw);
}

describe('Robokassa Payment Contract & Fastify API (real SUT + SQLite :memory:)', () => {
  const merchantLogin = 'tg_recap_test';
  const password1 = 'test_pass_1_secret';
  const password2 = 'test_pass_2_secret';

  let app: FastifyInstance;
  let sampleStats: StatsPayload;

  beforeAll(async () => {
    sampleStats = loadGroupStats();
    app = buildApp({
      logger: false,
      env: {
        DATABASE_PATH: ':memory:',
        ROBOKASSA_MERCHANT_LOGIN: merchantLogin,
        ROBOKASSA_PASSWORD_1: password1,
        ROBOKASSA_PASSWORD_2: password2,
        ROBOKASSA_HASH_ALGO: 'sha256',
        ROBOKASSA_IS_TEST: '1',
        ROBOKASSA_PRICE_RUB: '249.00',
        ROBOKASSA_PACK5_PRICE_RUB: '999.00',
        PROXYAPI_KEY: '',
        TELEGRAM_BOT_TOKEN: '',
        TELEGRAM_BOT_MODE: 'disabled',
      },
    });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it('buildRobokassaPaymentUrl sorts Shp_* in strict ASCII order, sanitizes Description <= 100 chars, and signs with Password #1', () => {
    const dirtyDescription =
      'Итоги года 2026: «Канал & Чат» №1! — длинное описание с запрещёнными символами @#$%^&*()_+ и ещё много текста сверх ста символов';
    const sanitized = sanitizeRobokassaDescription(dirtyDescription);
    expect(sanitized.length).toBeLessThanOrEqual(100);
    expect(sanitized).toMatch(/^[a-zA-Zа-яА-ЯёЁ0-9 ]+$/);

    const urlStr = buildRobokassaPaymentUrl(
      {
        invId: 10042,
        outSum: '249.00',
        description: dirtyDescription,
        email: 'client@example.ru',
        shpParams: {
          Shp_zeta: 'last',
          Shp_Alpha: 'first_ascii',
          Shp_beta: 'middle',
        },
      },
      {
        ROBOKASSA_MERCHANT_LOGIN: merchantLogin,
        ROBOKASSA_PASSWORD_1: password1,
        ROBOKASSA_HASH_ALGO: 'sha256',
        ROBOKASSA_IS_TEST: '1',
      },
    );

    const parsedUrl = new URL(urlStr);
    expect(parsedUrl.origin + parsedUrl.pathname).toBe(
      'https://auth.robokassa.ru/Merchant/Index.aspx',
    );
    expect(parsedUrl.searchParams.get('MerchantLogin')).toBe(merchantLogin);
    expect(parsedUrl.searchParams.get('OutSum')).toBe('249.00');
    expect(parsedUrl.searchParams.get('InvId')).toBe('10042');
    expect(parsedUrl.searchParams.get('IsTest')).toBe('1');
    expect(parsedUrl.searchParams.get('Email')).toBe('client@example.ru');

    const desc = parsedUrl.searchParams.get('Description') ?? '';
    expect(desc.length).toBeLessThanOrEqual(100);
    expect(desc).toMatch(/^[a-zA-Zа-яА-ЯёЁ0-9 ]+$/);

    // Strict ASCII ordering: 'Shp_Alpha' < 'Shp_beta' < 'Shp_zeta'
    const shpKeysInQuery = Array.from(parsedUrl.searchParams.keys()).filter((k) =>
      k.startsWith('Shp_'),
    );
    expect(shpKeysInQuery).toEqual(['Shp_Alpha', 'Shp_beta', 'Shp_zeta']);

    const expectedSig = computeSignature(
      [
        merchantLogin,
        '249.00',
        '10042',
        password1,
        'Shp_Alpha=first_ascii',
        'Shp_beta=middle',
        'Shp_zeta=last',
      ],
      'sha256',
    );
    expect(parsedUrl.searchParams.get('SignatureValue')).toBe(expectedSig);
  });

  it('POST /api/orders creates single (249.00) & pack5 (999.00) orders, requires pdnConsent for email, and rejects >50KB payloads', async () => {
    const singleRes = await app.inject({
      method: 'POST',
      url: '/api/orders',
      payload: {
        stats: sampleStats,
        theme: 'dark_neon',
        tariff: 'single',
      },
    });
    expect(singleRes.statusCode).toBe(201);
    const singleBody = singleRes.json<{
      orderId: string;
      accessToken: string;
      invId: number;
      amount: string;
      tariff: string;
      status: string;
      paymentUrl: string;
    }>();
    expect(singleBody.amount).toBe('249.00');
    expect(singleBody.tariff).toBe('single');
    expect(singleBody.status).toBe('PENDING');
    expect(singleBody.invId).toBeGreaterThan(0);
    expect(singleBody.paymentUrl).toContain('https://auth.robokassa.ru/Merchant/Index.aspx');

    const pack5Res = await app.inject({
      method: 'POST',
      url: '/api/orders',
      payload: {
        stats: sampleStats,
        theme: 'new_year_gradient',
        tariff: 'pack5',
        email: 'team@example.ru',
        pdnConsent: true,
      },
    });
    expect(pack5Res.statusCode).toBe(201);
    const pack5Body = pack5Res.json<{ amount: string; tariff: string }>();
    expect(pack5Body.amount).toBe('999.00');
    expect(pack5Body.tariff).toBe('pack5');

    // Reject email without pdnConsent: true
    const noConsentRes = await app.inject({
      method: 'POST',
      url: '/api/orders',
      payload: {
        stats: sampleStats,
        theme: 'office_minimal',
        tariff: 'single',
        email: 'noconsent@example.ru',
        pdnConsent: false,
      },
    });
    expect(noConsentRes.statusCode).toBe(400);

    // Reject oversize payload (> 50 KB)
    const hugePayload = JSON.stringify({
      stats: {
        ...sampleStats,
        quotes: Array.from({ length: 20 }, () => 'Я'.repeat(3000)),
      },
      theme: 'dark_neon',
      tariff: 'single',
    });
    expect(Buffer.byteLength(hugePayload, 'utf8')).toBeGreaterThan(51_200);
    const oversizeRes = await app.inject({
      method: 'POST',
      url: '/api/orders',
      headers: { 'content-type': 'application/json' },
      payload: hugePayload,
    });
    expect([400, 413]).toContain(oversizeRes.statusCode);
  });

  async function waitForOrderReady(orderId: string, accessToken: string): Promise<void> {
    const res = await app.inject({
      method: 'GET',
      url: `/api/orders/${orderId}/download?format=zip&accessToken=${accessToken}`,
    });
    expect(res.statusCode).toBe(200);
  }

  it('accepts POST (urlencoded & JSON) and GET /api/robokassa/result (and /api/payments alias) with raw OutSum 249.00 and 249.000000', async () => {
    // 1) Test OutSum=249.00 via application/x-www-form-urlencoded POST /api/robokassa/result
    const o1 = (
      await app.inject({
        method: 'POST',
        url: '/api/orders',
        payload: { stats: sampleStats, theme: 'dark_neon', tariff: 'single' },
      })
    ).json<{ orderId: string; accessToken: string; invId: number }>();

    const sig1 = computeSignature(
      ['249.00', String(o1.invId), password2, `Shp_orderId=${o1.orderId}`, 'Shp_tariff=single'],
      'sha256',
    );
    const formBody = new URLSearchParams({
      OutSum: '249.00',
      InvId: String(o1.invId),
      SignatureValue: sig1,
      Shp_orderId: o1.orderId,
      Shp_tariff: 'single',
    }).toString();

    const r1 = await app.inject({
      method: 'POST',
      url: '/api/robokassa/result',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      payload: formBody,
    });
    expect(r1.statusCode).toBe(200);
    expect(r1.headers['content-type']).toContain('text/plain');
    expect(r1.body).toBe(`OK${o1.invId}`);

    // 2) Prod OutSum=249.000000 via JSON POST /api/robokassa/result
    const o2 = (
      await app.inject({
        method: 'POST',
        url: '/api/orders',
        payload: { stats: sampleStats, theme: 'office_minimal', tariff: 'single' },
      })
    ).json<{ orderId: string; accessToken: string; invId: number }>();

    const sig2 = computeSignature(
      ['249.000000', String(o2.invId), password2, `Shp_orderId=${o2.orderId}`, 'Shp_tariff=single'],
      'sha256',
    );
    const r2 = await app.inject({
      method: 'POST',
      url: '/api/robokassa/result',
      payload: {
        OutSum: '249.000000',
        InvId: String(o2.invId),
        SignatureValue: sig2.toLowerCase(), // verify case-insensitive hex check
        Shp_orderId: o2.orderId,
        Shp_tariff: 'single',
      },
    });
    expect(r2.statusCode).toBe(200);
    expect(r2.body).toBe(`OK${o2.invId}`);

    // 3) GET /api/payments/robokassa/result alias with 6-decimal prod OutSum
    const o3 = (
      await app.inject({
        method: 'POST',
        url: '/api/orders',
        payload: { stats: sampleStats, theme: 'new_year_gradient', tariff: 'single' },
      })
    ).json<{ orderId: string; accessToken: string; invId: number }>();

    const sig3 = computeSignature(
      ['249.000000', String(o3.invId), password2, `Shp_orderId=${o3.orderId}`, 'Shp_tariff=single'],
      'sha256',
    );
    const qs = new URLSearchParams({
      OutSum: '249.000000',
      InvId: String(o3.invId),
      SignatureValue: sig3,
      Shp_orderId: o3.orderId,
      Shp_tariff: 'single',
    }).toString();

    const r3 = await app.inject({
      method: 'GET',
      url: `/api/payments/robokassa/result?${qs}`,
    });
    expect(r3.statusCode).toBe(200);
    expect(r3.body).toBe(`OK${o3.invId}`);

    // Wait for background Satori/Resvg fulfillment of o1, o2, o3 so DB does not close mid-render
    await waitForOrderReady(o1.orderId, o1.accessToken);
    await waitForOrderReady(o2.orderId, o2.accessToken);
    await waitForOrderReady(o3.orderId, o3.accessToken);
  }, 30_000);

  it('rejects numeric JSON OutSum (400), malformed InvId (400), and tampered SignatureValue (403) without mutating order status', async () => {
    const created = (
      await app.inject({
        method: 'POST',
        url: '/api/orders',
        payload: { stats: sampleStats, theme: 'dark_neon', tariff: 'single' },
      })
    ).json<{ orderId: string; accessToken: string; invId: number }>();

    // Reject numeric JSON OutSum: 249
    const numericOutSumRes = await app.inject({
      method: 'POST',
      url: '/api/robokassa/result',
      payload: {
        OutSum: 249,
        InvId: String(created.invId),
        SignatureValue: 'A'.repeat(64),
      },
    });
    expect(numericOutSumRes.statusCode).toBe(400);

    // Reject malformed InvId
    const badInvIdRes = await app.inject({
      method: 'POST',
      url: '/api/robokassa/result',
      payload: {
        OutSum: '249.00',
        InvId: '0',
        SignatureValue: 'A'.repeat(64),
      },
    });
    expect(badInvIdRes.statusCode).toBe(400);

    // Reject tampered signature with 403 and preserve PENDING status
    const validSig = computeSignature(
      [
        '249.00',
        String(created.invId),
        password2,
        `Shp_orderId=${created.orderId}`,
        'Shp_tariff=single',
      ],
      'sha256',
    );
    const tamperedSig = `${validSig.slice(0, -1)}${validSig.endsWith('0') ? '1' : '0'}`;

    const tamperedRes = await app.inject({
      method: 'POST',
      url: '/api/robokassa/result',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      payload: new URLSearchParams({
        OutSum: '249.00',
        InvId: String(created.invId),
        SignatureValue: tamperedSig,
        Shp_orderId: created.orderId,
        Shp_tariff: 'single',
      }).toString(),
    });
    expect(tamperedRes.statusCode).toBe(403);

    const statusAfterTamper = await app.inject({
      method: 'GET',
      url: `/api/orders/${created.orderId}?accessToken=${created.accessToken}`,
    });
    expect(statusAfterTamper.statusCode).toBe(200);
    expect(statusAfterTamper.json<{ status: string }>().status).toBe('PENDING');
  });

  it('enforces InvId idempotency on duplicate webhooks without overwriting or duplicating pack5 promoToken', async () => {
    const pack5Order = (
      await app.inject({
        method: 'POST',
        url: '/api/orders',
        payload: { stats: sampleStats, theme: 'dark_neon', tariff: 'pack5' },
      })
    ).json<{ orderId: string; accessToken: string; invId: number }>();

    const firstSig = computeSignature(
      [
        '999.000000',
        String(pack5Order.invId),
        password2,
        `Shp_orderId=${pack5Order.orderId}`,
        'Shp_tariff=pack5',
      ],
      'sha256',
    );

    const firstWebhook = await app.inject({
      method: 'POST',
      url: '/api/robokassa/result',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      payload: new URLSearchParams({
        OutSum: '999.000000',
        InvId: String(pack5Order.invId),
        SignatureValue: firstSig,
        Shp_orderId: pack5Order.orderId,
        Shp_tariff: 'pack5',
      }).toString(),
    });
    expect(firstWebhook.statusCode).toBe(200);
    expect(firstWebhook.body).toBe(`OK${pack5Order.invId}`);

    const statusAfterFirst = (
      await app.inject({
        method: 'GET',
        url: `/api/orders/${pack5Order.orderId}?accessToken=${pack5Order.accessToken}`,
      })
    ).json<{ status: string; promoToken: string | null; promoRemainingUses: number | null }>();

    expect(['PAID', 'READY']).toContain(statusAfterFirst.status);
    expect(statusAfterFirst.promoToken).toMatch(/^PACK5-[A-F0-9]{16}$/);
    expect(statusAfterFirst.promoRemainingUses).toBe(4);

    // Repeat webhook with same InvId (2-decimal format)
    const secondSig = computeSignature(
      [
        '999.00',
        String(pack5Order.invId),
        password2,
        `Shp_orderId=${pack5Order.orderId}`,
        'Shp_tariff=pack5',
      ],
      'sha256',
    );
    const secondWebhook = await app.inject({
      method: 'POST',
      url: '/api/robokassa/result',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      payload: new URLSearchParams({
        OutSum: '999.00',
        InvId: String(pack5Order.invId),
        SignatureValue: secondSig,
        Shp_orderId: pack5Order.orderId,
        Shp_tariff: 'pack5',
      }).toString(),
    });
    expect(secondWebhook.statusCode).toBe(200);
    expect(secondWebhook.body).toBe(`OK${pack5Order.invId}`);

    const statusAfterSecond = (
      await app.inject({
        method: 'GET',
        url: `/api/orders/${pack5Order.orderId}?accessToken=${pack5Order.accessToken}`,
      })
    ).json<{ status: string; promoToken: string | null; promoRemainingUses: number | null }>();

    expect(['PAID', 'READY']).toContain(statusAfterSecond.status);
    expect(statusAfterSecond.promoToken).toBe(statusAfterFirst.promoToken);
    expect(statusAfterSecond.promoRemainingUses).toBe(4);

    // Ensure background fulfillment completes before afterAll closes SQLite :memory: DB
    await waitForOrderReady(pack5Order.orderId, pack5Order.accessToken);
  }, 30_000);

  it('rejects 1-kopeck / sub-cent OutSum mismatches (248.99, 249.01, 249.009) even with valid signature without mutating PENDING status', async () => {
    for (const mismatchedOutSum of ['248.99', '249.01', '249.009']) {
      const created = (
        await app.inject({
          method: 'POST',
          url: '/api/orders',
          payload: { stats: sampleStats, theme: 'dark_neon', tariff: 'single' },
        })
      ).json<{ orderId: string; accessToken: string; invId: number }>();

      const sig = computeSignature(
        [
          mismatchedOutSum,
          String(created.invId),
          password2,
          `Shp_orderId=${created.orderId}`,
          'Shp_tariff=single',
        ],
        'sha256',
      );

      const res = await app.inject({
        method: 'POST',
        url: '/api/robokassa/result',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        payload: new URLSearchParams({
          OutSum: mismatchedOutSum,
          InvId: String(created.invId),
          SignatureValue: sig,
          Shp_orderId: created.orderId,
          Shp_tariff: 'single',
        }).toString(),
      });

      expect(res.statusCode, `OutSum=${mismatchedOutSum} must be rejected`).toBe(400);

      const statusRes = await app.inject({
        method: 'GET',
        url: `/api/orders/${created.orderId}?accessToken=${created.accessToken}`,
      });
      expect(statusRes.json<{ status: string }>().status).toBe('PENDING');
    }
  });

  it('enforces single pack5 promoToken under concurrent webhook bursts, caps concurrent redeems at 4, and handles concurrent immediate downloads', async () => {
    const pack5Order = (
      await app.inject({
        method: 'POST',
        url: '/api/orders',
        payload: { stats: sampleStats, theme: 'dark_neon', tariff: 'pack5' },
      })
    ).json<{ orderId: string; accessToken: string; invId: number }>();

    const webhookBursts = Array.from({ length: 10 }, (_, idx) => {
      const rawOutSum = idx % 2 === 0 ? '999.000000' : '999.00';
      const sig = computeSignature(
        [
          rawOutSum,
          String(pack5Order.invId),
          password2,
          `Shp_orderId=${pack5Order.orderId}`,
          'Shp_tariff=pack5',
        ],
        'sha256',
      );
      return app.inject({
        method: 'POST',
        url: '/api/robokassa/result',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        payload: new URLSearchParams({
          OutSum: rawOutSum,
          InvId: String(pack5Order.invId),
          SignatureValue: sig,
          Shp_orderId: pack5Order.orderId,
          Shp_tariff: 'pack5',
        }).toString(),
      });
    });

    const webhookResponses = await Promise.all(webhookBursts);
    for (const r of webhookResponses) {
      expect(r.statusCode).toBe(200);
      expect(r.body).toBe(`OK${pack5Order.invId}`);
    }

    const orderStatus = (
      await app.inject({
        method: 'GET',
        url: `/api/orders/${pack5Order.orderId}?accessToken=${pack5Order.accessToken}`,
      })
    ).json<{ promoToken: string | null; promoRemainingUses: number | null }>();
    expect(orderStatus.promoToken).toMatch(/^PACK5-[A-F0-9]{16}$/);
    expect(orderStatus.promoRemainingUses).toBe(4);

    // Immediately burst 4 concurrent downloads on the paid pack5 order
    const immediateDownloads = await Promise.all([
      app.inject({
        method: 'GET',
        url: `/api/orders/${pack5Order.orderId}/download?format=zip&accessToken=${pack5Order.accessToken}`,
      }),
      app.inject({
        method: 'GET',
        url: `/api/orders/${pack5Order.orderId}/download?format=pdf&accessToken=${pack5Order.accessToken}`,
      }),
      app.inject({
        method: 'GET',
        url: `/api/orders/${pack5Order.orderId}/download?format=zip&accessToken=${pack5Order.accessToken}`,
      }),
      app.inject({
        method: 'GET',
        url: `/api/orders/${pack5Order.orderId}/download?format=pdf&accessToken=${pack5Order.accessToken}`,
      }),
    ]);
    for (const dl of immediateDownloads) {
      expect(dl.statusCode).toBe(200);
    }

    // Burst 7 concurrent redeems against remaining_uses = 4 -> strictly 4 succeed (201) and 3 return 403
    const redeemBursts = await Promise.all(
      Array.from({ length: 7 }, () =>
        app.inject({
          method: 'POST',
          url: '/api/orders/redeem',
          payload: {
            promoToken: orderStatus.promoToken!,
            stats: sampleStats,
            theme: 'office_minimal',
          },
        }),
      ),
    );
    const createdRedeems = redeemBursts.filter((r) => r.statusCode === 201);
    const rejectedRedeems = redeemBursts.filter((r) => r.statusCode === 403);
    expect(createdRedeems.length).toBe(4);
    expect(rejectedRedeems.length).toBe(3);

    const remainingList = createdRedeems
      .map((r) => r.json<{ remainingUses: number }>().remainingUses)
      .sort((a, b) => a - b);
    expect(remainingList).toEqual([0, 1, 2, 3]);
  }, 45_000);

  it('calculates multi-chat single total (3 chats = 747.00), mints exact remaining pack5 uses (5 - 3 = 2), bundles 21 PNGs, and redeems multi-chat batches', async () => {
    const chat2 = { ...sampleStats, chatTitle: 'Маркетинг 2026' };
    const chat3 = { ...sampleStats, chatTitle: 'Канал Новостей' };

    // 3 chats on single tariff -> 249.00 * 3 = 747.00
    const single3Res = await app.inject({
      method: 'POST',
      url: '/api/orders',
      payload: {
        stats: sampleStats,
        extraStats: [chat2, chat3],
        theme: 'new_year_gradient',
        tariff: 'single',
      },
    });
    expect(single3Res.statusCode).toBe(201);
    const single3 = single3Res.json<{ amount: string; chatCount: number }>();
    expect(single3.amount).toBe('747.00');
    expect(single3.chatCount).toBe(3);

    // 3 chats on pack5 tariff -> 999.00 and promoToken with remainingUses = 2
    const pack3Res = await app.inject({
      method: 'POST',
      url: '/api/orders',
      payload: {
        stats: sampleStats,
        extraStats: [chat2, chat3],
        theme: 'new_year_gradient',
        tariff: 'pack5',
      },
    });
    expect(pack3Res.statusCode).toBe(201);
    const pack3 = pack3Res.json<{
      orderId: string;
      accessToken: string;
      invId: number;
      amount: string;
      chatCount: number;
    }>();
    expect(pack3.amount).toBe('999.00');
    expect(pack3.chatCount).toBe(3);

    const sig = computeSignature(
      [
        '999.00',
        String(pack3.invId),
        password2,
        `Shp_orderId=${pack3.orderId}`,
        'Shp_tariff=pack5',
      ],
      'sha256',
    );
    const hookRes = await app.inject({
      method: 'POST',
      url: '/api/robokassa/result',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      payload: new URLSearchParams({
        OutSum: '999.00',
        InvId: String(pack3.invId),
        SignatureValue: sig,
        Shp_orderId: pack3.orderId,
        Shp_tariff: 'pack5',
      }).toString(),
    });
    expect(hookRes.statusCode).toBe(200);

    await waitForOrderReady(pack3.orderId, pack3.accessToken);

    const status = (
      await app.inject({
        method: 'GET',
        url: `/api/orders/${pack3.orderId}?accessToken=${pack3.accessToken}`,
      })
    ).json<{
      chatCount: number;
      promoToken: string | null;
      promoRemainingUses: number | null;
    }>();
    expect(status.chatCount).toBe(3);
    expect(status.promoToken).toMatch(/^PACK5-[A-F0-9]{16}$/);
    expect(status.promoRemainingUses).toBe(2);

    // Downloading ZIP contains 21 PNGs across 3 chat folders
    const zipRes = await app.inject({
      method: 'GET',
      url: `/api/orders/${pack3.orderId}/download?format=zip&accessToken=${pack3.accessToken}`,
    });
    expect(zipRes.statusCode).toBe(200);
    const JSZip = (await import('jszip')).default;
    const zip = await JSZip.loadAsync(zipRes.rawPayload);
    const pngNames = Object.keys(zip.files).filter((name) => name.endsWith('.png'));
    expect(pngNames.length).toBe(21);

    // Attempting to redeem 3 chats when only 2 uses remain -> 400
    const tooManyRes = await app.inject({
      method: 'POST',
      url: '/api/orders/redeem',
      payload: {
        promoToken: status.promoToken!,
        stats: sampleStats,
        extraStats: [chat2, chat3],
        theme: 'dark_neon',
      },
    });
    expect(tooManyRes.statusCode).toBe(400);

    // Redeeming 2 chats at once -> 201 and remainingUses = 0
    const redeem2Res = await app.inject({
      method: 'POST',
      url: '/api/orders/redeem',
      payload: {
        promoToken: status.promoToken!,
        stats: sampleStats,
        extraStats: [chat2],
        theme: 'dark_neon',
      },
    });
    expect(redeem2Res.statusCode).toBe(201);
    expect(redeem2Res.json<{ remainingUses: number }>().remainingUses).toBe(0);
  }, 45_000);
});
