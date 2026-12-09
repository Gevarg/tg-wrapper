import { test, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { inflateSync } from 'node:zlib';
import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';

const UNPAIRED_SURROGATE_RE =
  /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?:[^\uD800-\uDBFF]|^)[\uDC00-\uDFFF]/;

const EXPECTED_PNG_FILENAMES = [
  '01-overview.png',
  '02-heroes.png',
  '03-rhythm.png',
  '04-lexicon.png',
  '05-quotes.png',
  '06-ai-portrait.png',
  '07-ai-nominations.png',
];

interface DecodedPng {
  width: number;
  height: number;
  rgba: Uint8Array;
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function decodePng(buffer: Buffer): DecodedPng {
  const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  expect(buffer.subarray(0, 8).equals(pngSig), 'Invalid PNG file signature').toBe(true);

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  const idatChunks: Buffer[] = [];

  while (offset + 8 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.subarray(offset + 4, offset + 8).toString('ascii');
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    const chunkData = buffer.subarray(dataStart, dataEnd);

    if (type === 'IHDR') {
      width = chunkData.readUInt32BE(0);
      height = chunkData.readUInt32BE(4);
      bitDepth = chunkData.readUInt8(8);
      colorType = chunkData.readUInt8(9);
      interlace = chunkData.readUInt8(12);
    } else if (type === 'IDAT') {
      idatChunks.push(chunkData);
    } else if (type === 'IEND') {
      break;
    }

    offset = dataEnd + 4; // skip 4-byte CRC
  }

  expect(bitDepth, 'Expected 8-bit PNG').toBe(8);
  expect([2, 6], `Expected RGB (2) or RGBA (6) PNG, got ${colorType}`).toContain(colorType);
  expect(interlace, 'Expected non-interlaced PNG').toBe(0);
  expect(idatChunks.length, 'Missing IDAT chunks').toBeGreaterThan(0);

  const bpp = colorType === 6 ? 4 : 3;
  const raw = inflateSync(Buffer.concat(idatChunks));
  const stride = width * bpp;
  expect(raw.length).toBe(height * (1 + stride));

  const reconstructed = new Uint8Array(height * stride);
  for (let y = 0; y < height; y += 1) {
    const filterType = raw[y * (1 + stride)] ?? 0;
    const srcRowOffset = y * (1 + stride) + 1;
    const dstRowOffset = y * stride;

    for (let x = 0; x < stride; x += 1) {
      const filt = raw[srcRowOffset + x] ?? 0;
      const a = x >= bpp ? (reconstructed[dstRowOffset + x - bpp] ?? 0) : 0;
      const b = y > 0 ? (reconstructed[(y - 1) * stride + x] ?? 0) : 0;
      const c = y > 0 && x >= bpp ? (reconstructed[(y - 1) * stride + x - bpp] ?? 0) : 0;

      let val: number;
      switch (filterType) {
        case 0:
          val = filt;
          break;
        case 1:
          val = (filt + a) & 0xff;
          break;
        case 2:
          val = (filt + b) & 0xff;
          break;
        case 3:
          val = (filt + Math.floor((a + b) / 2)) & 0xff;
          break;
        case 4:
          val = (filt + paethPredictor(a, b, c)) & 0xff;
          break;
        default:
          throw new Error(`Unsupported PNG filter type ${filterType}`);
      }
      reconstructed[dstRowOffset + x] = val;
    }
  }

  const rgba = new Uint8Array(width * height * 4);
  if (bpp === 4) {
    rgba.set(reconstructed);
  } else {
    for (let i = 0, j = 0; i < reconstructed.length; i += 3, j += 4) {
      rgba[j] = reconstructed[i] ?? 0;
      rgba[j + 1] = reconstructed[i + 1] ?? 0;
      rgba[j + 2] = reconstructed[i + 2] ?? 0;
      rgba[j + 3] = 255;
    }
  }

  return { width, height, rgba };
}

function assertCardPngQualityAndMargins(pngBuffer: Buffer, filename: string): void {
  const { width, height, rgba } = decodePng(pngBuffer);
  expect(width, `${filename}: width must be 1080`).toBe(1080);
  expect(height, `${filename}: height must be 1920`).toBe(1920);

  const margin = 40;
  let maxBorderStepDelta = 0;

  const pixelDelta = (idxA: number, idxB: number): number => {
    const dr = Math.abs((rgba[idxA] ?? 0) - (rgba[idxB] ?? 0));
    const dg = Math.abs((rgba[idxA + 1] ?? 0) - (rgba[idxB + 1] ?? 0));
    const db = Math.abs((rgba[idxA + 2] ?? 0) - (rgba[idxB + 2] ?? 0));
    return Math.max(dr, dg, db);
  };

  const inOuterMargin = (x: number, y: number): boolean =>
    x < margin || x >= width - margin || y < margin || y >= height - margin;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!inOuterMargin(x, y)) continue;
      const idx = (y * width + x) * 4;
      if (x + 1 < width && inOuterMargin(x + 1, y)) {
        maxBorderStepDelta = Math.max(maxBorderStepDelta, pixelDelta(idx, idx + 4));
      }
      if (y + 1 < height && inOuterMargin(x, y + 1)) {
        maxBorderStepDelta = Math.max(maxBorderStepDelta, pixelDelta(idx, idx + width * 4));
      }
    }
  }

  // Outer 40px perimeter must be smooth background-only (no sharp text/border edges >= 20)
  expect(
    maxBorderStepDelta,
    `${filename}: detected sharp foreground contrast delta (${maxBorderStepDelta}) inside outer ${margin}px perimeter`,
  ).toBeLessThan(20);

  // Inner content region must have rendered foreground graphics (non-blank)
  let maxInnerContrast = 0;
  const topLeftIdx = 0;
  for (let y = 120; y < height - 120; y += 8) {
    for (let x = 120; x < width - 120; x += 8) {
      const idx = (y * width + x) * 4;
      maxInnerContrast = Math.max(maxInnerContrast, pixelDelta(topLeftIdx, idx));
    }
  }
  expect(
    maxInnerContrast,
    `${filename}: inner card area appears blank (contrast=${maxInnerContrast})`,
  ).toBeGreaterThan(40);
}

function computeRobokassaWebhookSignature(
  rawOutSum: string,
  invId: number,
  password2: string,
  shpParams: Record<string, string>,
): string {
  const sortedShp = Object.keys(shpParams)
    .filter((k) => k.startsWith('Shp_'))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .map((k) => `${k}=${shpParams[k] ?? ''}`);
  return createHash('sha256')
    .update([rawOutSum, String(invId), password2, ...sortedShp].join(':'))
    .digest('hex')
    .toUpperCase();
}

async function verifyZipAndPdfArtifacts(
  zipBuffer: Buffer,
  pdfBuffer: Buffer,
): Promise<void> {
  const zip = await JSZip.loadAsync(zipBuffer);
  const entryNames = Object.keys(zip.files)
    .filter((name) => !zip.files[name]?.dir)
    .sort();
  expect(entryNames).toEqual(EXPECTED_PNG_FILENAMES);

  for (const name of EXPECTED_PNG_FILENAMES) {
    const file = zip.file(name);
    expect(file, `Missing ${name} in ZIP`).not.toBeNull();
    const pngBytes = await file!.async('nodebuffer');
    expect(pngBytes.length, `${name} PNG is unexpectedly small`).toBeGreaterThan(5_000);
    assertCardPngQualityAndMargins(pngBytes, name);
  }

  const pdfDoc = await PDFDocument.load(pdfBuffer);
  expect(pdfDoc.getPageCount()).toBe(7);
}

test.describe('Visual Cards 1080x1920, Paywall, Robokassa & pack5 Redeem E2E (real SUT)', () => {
  test('full end-to-end flow: Web Worker upload, 5 watermarked previews + themes, paywall 402/403, Robokassa webhook, 7x 1080x1920 PNG ZIP & 7-page PDF, and pack5 promo redeem', async ({
    page,
    request,
  }) => {
    const apiBaseUrl = process.env.VITE_API_BASE_URL ?? 'http://127.0.0.1:3001';
    const password2 = process.env.ROBOKASSA_PASSWORD_2 ?? 'test_pass_2_secret';

    await page.goto('/', { waitUntil: 'load' });
    await expect(page.locator('[data-testid="file-input"]')).toBeAttached();

    // 1. Upload group-chat-sample.json via real Web Worker
    await page
      .locator('[data-testid="file-input"]')
      .setInputFiles(resolve(process.cwd(), 'fixtures/group-chat-sample.json'));

    const summary = page.locator('[data-testid="stats-summary"]');
    await expect(summary).toBeVisible();
    await expect(summary).toContainText('Команда Запуска');

    const gallery = page.locator('[data-testid="preview-gallery"]');
    await expect(gallery).toHaveAttribute('data-rendered-cards', '5');

    // Verify 5 preview canvases (540x960) with non-blank pixel data
    const canvasMetrics = await page.evaluate(() => {
      const results: Array<{ width: number; height: number; distinctColors: number }> = [];
      for (let i = 1; i <= 5; i += 1) {
        const canvas = document.querySelector<HTMLCanvasElement>(`[data-testid="preview-card-${i}"]`);
        if (!canvas) {
          throw new Error(`Missing preview-card-${i}`);
        }
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          throw new Error(`Missing 2d context on preview-card-${i}`);
        }
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        const colors = new Set<string>();
        for (let p = 0; p < data.length; p += 160) {
          colors.add(`${data[p]},${data[p + 1]},${data[p + 2]}`);
          if (colors.size > 30) break;
        }
        results.push({ width: canvas.width, height: canvas.height, distinctColors: colors.size });
      }
      return results;
    });

    for (const metric of canvasMetrics) {
      expect(metric.width).toBe(540);
      expect(metric.height).toBe(960);
      expect(metric.distinctColors).toBeGreaterThan(5);
    }

    // Verify theme switching across all 3 themes updates the rendered canvas pixels
    const sampleCard1Pixel = async () =>
      page.evaluate(() => {
        const c = document.querySelector<HTMLCanvasElement>('[data-testid="preview-card-1"]');
        const ctx = c?.getContext('2d');
        const px = ctx?.getImageData(4, 4, 1, 1).data;
        return px ? `${px[0]},${px[1]},${px[2]}` : '';
      });

    const darkNeonBg = await sampleCard1Pixel();
    await page.locator('[data-testid="theme-office_minimal"]').click();
    await expect(gallery).toHaveAttribute('data-rendered-cards', '5');
    const officeBg = await sampleCard1Pixel();
    expect(officeBg).not.toBe(darkNeonBg);

    // Verify iridescent multi-color watermark pixels exist on office_minimal (non-palette rainbow hues)
    const iridescentHues = await page.evaluate(() => {
      const canvas = document.querySelector<HTMLCanvasElement>('[data-testid="preview-card-1"]');
      const ctx = canvas?.getContext('2d');
      if (!canvas || !ctx) {
        return { magenta: 0, gold: 0, emerald: 0 };
      }
      const { data } = ctx.getImageData(24, 24, canvas.width - 48, canvas.height - 48);
      let magenta = 0;
      let gold = 0;
      let emerald = 0;
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i] ?? 0;
        const g = data[i + 1] ?? 0;
        const b = data[i + 2] ?? 0;
        if (r > 135 && b > 135 && r - g > 25 && b - g > 20) magenta += 1;
        if (r > 160 && g > 115 && r - b > 35) gold += 1;
        if (g > 130 && g - r > 20 && g - b > 10) emerald += 1;
      }
      return { magenta, gold, emerald };
    });
    expect(iridescentHues.magenta).toBeGreaterThanOrEqual(80);
    expect(iridescentHues.gold).toBeGreaterThanOrEqual(80);
    expect(iridescentHues.emerald).toBeGreaterThanOrEqual(80);

    await page.locator('[data-testid="theme-new_year_gradient"]').click();
    await expect(gallery).toHaveAttribute('data-rendered-cards', '5');
    const newYearBg = await sampleCard1Pixel();
    expect(newYearBg).not.toBe(officeBg);

    // Verify preview saving is blocked (no download button, shield overlay, blocked right-click & toDataURL)
    await expect(page.locator('[data-testid="download-previews-btn"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="scroll-to-checkout-btn"]')).toBeVisible();
    await expect(page.locator('[data-testid="canvas-shield-1"]')).toBeVisible();

    const saveProtection = await page.evaluate(() => {
      const wrap = document.querySelector<HTMLElement>('[data-testid="preview-canvas-wrap-1"]');
      const canvas = document.querySelector<HTMLCanvasElement>('[data-testid="preview-card-1"]');
      if (!wrap || !canvas) {
        throw new Error('Missing preview canvas or wrapper');
      }
      const pointerEvents = window.getComputedStyle(canvas).pointerEvents;
      const contextEvent = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
      wrap.dispatchEvent(contextEvent);
      const dataUrl = canvas.toDataURL();
      return {
        pointerEvents,
        contextMenuBlocked: contextEvent.defaultPrevented,
        dataUrl,
      };
    });
    expect(saveProtection.pointerEvents).toBe('none');
    expect(saveProtection.contextMenuBlocked).toBe(true);
    expect(saveProtection.dataUrl).toBe('');

    // 2. Create pack5 order via UI
    await page.locator('[data-testid="tariff-pack5"]').click();
    await page.locator('[data-testid="checkout-email"]').fill('team-lead@example.ru');
    await page.locator('[data-testid="pdn-consent"]').check();

    const createOrderResponsePromise = page.waitForResponse(
      (res) => res.url().includes('/api/orders') && res.request().method() === 'POST',
    );
    await page.locator('[data-testid="checkout-submit"]').click();
    const createOrderRes = await createOrderResponsePromise;
    expect(createOrderRes.status()).toBe(201);

    const createdOrder = (await createOrderRes.json()) as {
      orderId: string;
      accessToken: string;
      invId: number;
      amount: string;
      tariff: string;
      status: string;
      paymentUrl: string;
    };

    expect(createdOrder.tariff).toBe('pack5');
    expect(createdOrder.amount).toBe('999.00');
    expect(createdOrder.status).toBe('PENDING');
    await expect(page.locator('[data-testid="order-status-value"]')).toHaveText('PENDING');
    await expect(page.locator('[data-testid="payment-link"]')).toHaveAttribute(
      'href',
      createdOrder.paymentUrl,
    );

    // 3. Paywall enforcement BEFORE payment
    const unpaidDownloadRes = await request.get(
      `${apiBaseUrl}/api/orders/${encodeURIComponent(createdOrder.orderId)}/download?format=zip&accessToken=${encodeURIComponent(createdOrder.accessToken)}`,
    );
    expect(unpaidDownloadRes.status()).toBe(402);

    const noTokenRes = await request.get(
      `${apiBaseUrl}/api/orders/${encodeURIComponent(createdOrder.orderId)}/download?format=zip`,
    );
    expect(noTokenRes.status()).toBe(403);

    const wrongTokenRes = await request.get(
      `${apiBaseUrl}/api/orders/${encodeURIComponent(createdOrder.orderId)}/download?format=zip&accessToken=invalid_token`,
    );
    expect(wrongTokenRes.status()).toBe(403);

    // 4. Send real signed Robokassa webhook with 6-decimal prod OutSum
    const rawOutSum = '999.000000';
    const shpParams = {
      Shp_orderId: createdOrder.orderId,
      Shp_tariff: 'pack5',
    };
    const sig = computeRobokassaWebhookSignature(
      rawOutSum,
      createdOrder.invId,
      password2,
      shpParams,
    );

    const webhookRes = await request.post(`${apiBaseUrl}/api/robokassa/result`, {
      form: {
        OutSum: rawOutSum,
        InvId: String(createdOrder.invId),
        SignatureValue: sig,
        ...shpParams,
      },
    });
    expect(webhookRes.status()).toBe(200);
    expect(await webhookRes.text()).toBe(`OK${createdOrder.invId}`);

    // 5. Refresh order status in UI until READY
    await expect
      .poll(
        async () => {
          await page.locator('[data-testid="refresh-order-btn"]').click();
          return (await page.locator('[data-testid="order-status-value"]').innerText()).trim();
        },
        { timeout: 25_000, intervals: [300, 600, 1000] },
      )
      .toBe('READY');

    const promoTokenEl = page.locator('[data-testid="promo-token-value"]');
    await expect(promoTokenEl).toBeVisible();
    const promoToken = (await promoTokenEl.innerText()).trim();
    expect(promoToken).toMatch(/^PACK5-[A-F0-9]{16}$/);

    // Verify no unpaired UTF-16 surrogates in rendered DOM text
    const orderCardText = await page.locator('[data-testid="order-status-card"]').innerText();
    expect(UNPAIRED_SURROGATE_RE.test(orderCardText)).toBe(false);

    // 6. Download ZIP and PDF from UI links and validate 7x 1080x1920 PNGs & 7-page PDF
    const zipHref = await page.locator('[data-testid="download-zip-link"]').getAttribute('href');
    const pdfHref = await page.locator('[data-testid="download-pdf-link"]').getAttribute('href');
    expect(zipHref).toBeTruthy();
    expect(pdfHref).toBeTruthy();

    const zipRes = await request.get(zipHref!);
    expect(zipRes.status()).toBe(200);
    expect(zipRes.headers()['content-type']).toContain('application/zip');
    const zipBuffer = Buffer.from(await zipRes.body());

    const pdfRes = await request.get(pdfHref!);
    expect(pdfRes.status()).toBe(200);
    expect(pdfRes.headers()['content-type']).toContain('application/pdf');
    const pdfBuffer = Buffer.from(await pdfRes.body());

    await verifyZipAndPdfArtifacts(zipBuffer, pdfBuffer);

    // 6b. Verify /payment/success page shows verified READY download links and returns cleanly to /
    await page.goto(
      `/payment/success?OutSum=999.00&InvId=${createdOrder.invId}&Shp_orderId=${encodeURIComponent(createdOrder.orderId)}&Shp_tariff=pack5`,
      { waitUntil: 'load' },
    );
    await expect(page.locator('[data-testid="payment-success-page"]')).toBeVisible();
    await expect(page.locator('[data-testid="success-order-status"]')).toHaveText('READY');
    await expect(page.locator('[data-testid="success-download-zip"]')).toBeVisible();
    await expect(page.locator('[data-testid="success-download-pdf"]')).toBeVisible();
    await expect(page.locator('[data-testid="success-promo-token"]')).toHaveText(promoToken);

    await page.goto('/', { waitUntil: 'load' });

    // 7. Redeem pack5 promo token via UI on channel-sample.json
    await page
      .locator('[data-testid="file-input"]')
      .setInputFiles(resolve(process.cwd(), 'fixtures/channel-sample.json'));
    await expect(summary).toContainText('Продуктовый Радар 2026');

    await page.locator('[data-testid="theme-office_minimal"]').click();
    await page.locator('[data-testid="promo-input"]').fill(promoToken);

    const redeemResPromise = page.waitForResponse(
      (res) => res.url().includes('/api/orders/redeem') && res.request().method() === 'POST',
    );
    await page.locator('[data-testid="promo-submit"]').click();
    const redeemRes = await redeemResPromise;
    expect(redeemRes.status()).toBe(201);

    const redeemBody = (await redeemRes.json()) as {
      orderId: string;
      accessToken: string;
      status: string;
      remainingUses: number;
    };
    expect(redeemBody.orderId).not.toBe(createdOrder.orderId);
    expect(redeemBody.remainingUses).toBe(3);

    await expect(page.locator('[data-testid="order-status-value"]')).toHaveText('READY');

    const redeemedZipHref = await page
      .locator('[data-testid="download-zip-link"]')
      .getAttribute('href');
    const redeemedPdfHref = await page
      .locator('[data-testid="download-pdf-link"]')
      .getAttribute('href');

    const redeemedZipRes = await request.get(redeemedZipHref!);
    expect(redeemedZipRes.status()).toBe(200);
    const redeemedPdfRes = await request.get(redeemedPdfHref!);
    expect(redeemedPdfRes.status()).toBe(200);

    await verifyZipAndPdfArtifacts(
      Buffer.from(await redeemedZipRes.body()),
      Buffer.from(await redeemedPdfRes.body()),
    );
  });
});
