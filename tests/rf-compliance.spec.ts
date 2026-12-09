import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Layer 5: 152-FZ & Robokassa Moderation Compliance
 * - Zero outbound network requests to Google Analytics, GTM, Google Fonts CDN, Google OAuth, Facebook
 * - Local Inter fonts loaded with zero external font links
 * - Footer on /, /offer, /privacy displays Self-Employed Full Name, INN, Email, Phone + links to /privacy and /offer
 * - Unchecked separate 152-FZ consent checkbox visible on / before any file upload; blocks email checkout without consent
 * - Built frontend bundle (apps/web/dist) contains zero secrets
 */

const FORBIDDEN_HOSTS = [
  'google-analytics.com',
  'googletagmanager.com',
  'fonts.googleapis.com',
  'fonts.gstatic.com',
  'accounts.google.com',
  'connect.facebook.net',
  'facebook.net',
];

const EXPECTED_SMZ = {
  fullName: process.env.VITE_SMZ_FULL_NAME?.trim() || 'Иванов Иван Иванович',
  inn: process.env.VITE_SMZ_INN?.trim() || '770123456789',
  email: process.env.VITE_SMZ_EMAIL?.trim() || 'support@tg-recap.ru',
  phone: process.env.VITE_SMZ_PHONE?.trim() || '+7 (999) 123-45-67',
};

test.describe('RF 152-FZ & Robokassa Moderation Compliance (Layer 5)', () => {
  test('routes /, /offer, and /privacy make 0 forbidden third-party requests, load local fonts, and display SMZ footer', async ({
    page,
  }) => {
    const blockedRequests: string[] = [];

    page.on('request', (req) => {
      const url = req.url().toLowerCase();
      if (FORBIDDEN_HOSTS.some((host) => url.includes(host))) {
        blockedRequests.push(req.url());
      }
    });

    for (const route of ['/', '/offer', '/privacy'] as const) {
      await page.goto(route, { waitUntil: 'load' });
      await expect(page.locator('footer[data-testid="site-footer"]')).toBeVisible();

      // No external stylesheet or font CDN links in DOM (only own-domain <link rel="canonical"> allowed)
      const brandDomain = process.env.VITE_BRAND_DOMAIN?.trim() || 'tg-wrapped-2026.online';
      const externalFontLinks = await page.evaluate((ownOrigin) => {
        const links = Array.from(document.querySelectorAll('link[href]'));
        return links
          .filter((el) => {
            const rel = (el.getAttribute('rel') ?? '').toLowerCase();
            const href = el.getAttribute('href') ?? '';
            if (rel === 'canonical' && href.startsWith(ownOrigin)) {
              return false;
            }
            return true;
          })
          .map((el) => el.getAttribute('href') ?? '')
          .filter(
            (href) =>
              href.includes('fonts.googleapis.com') ||
              href.includes('fonts.gstatic.com') ||
              href.startsWith('http://') ||
              href.startsWith('https://'),
          );
      }, `https://${brandDomain}`);
      expect(
        externalFontLinks,
        `External links found on ${route}: ${externalFontLinks.join(', ')}`,
      ).toEqual([]);

      // Local Inter font loads cleanly
      const loadedInterFaces = await page.evaluate(async () => {
        await document.fonts.ready;
        return Array.from(document.fonts)
          .filter((f) => f.family.replace(/['"]/g, '') === 'Inter' && f.status === 'loaded')
          .map((f) => `${f.family}:${f.weight}:${f.status}`);
      });
      expect(
        loadedInterFaces.length,
        `Expected local Inter font faces to load on ${route}`,
      ).toBeGreaterThan(0);

      // Footer contains /offer, /privacy and env-driven SMZ requisites
      const footer = page.locator('footer[data-testid="site-footer"]');
      await expect(footer).toBeVisible();
      await expect(footer.locator('a[href="/offer"]')).toBeVisible();
      await expect(footer.locator('a[href="/privacy"]')).toBeVisible();

      const footerText = (await footer.innerText()).trim();
      expect(footerText).toContain(EXPECTED_SMZ.fullName);
      expect(footerText).toContain(EXPECTED_SMZ.inn);
      expect(footerText).toContain(EXPECTED_SMZ.email);
      expect(footerText).toContain(EXPECTED_SMZ.phone);
    }

    expect(
      blockedRequests,
      `Forbidden third-party requests detected: ${blockedRequests.join(', ')}`,
    ).toEqual([]);
  });

  test('renders unchecked 152-FZ pdn-consent checkbox on / before upload and blocks email checkout without consent', async ({
    page,
  }) => {
    let orderPostCount = 0;
    page.on('request', (req) => {
      if (req.method() === 'POST' && req.url().includes('/api/orders')) {
        orderPostCount += 1;
      }
    });

    await page.goto('/', { waitUntil: 'load' });

    // Before any file upload, checkbox must be visible and unchecked by default
    const consentCheckbox = page.locator('input[type="checkbox"][data-testid="pdn-consent"]');
    await expect(consentCheckbox).toBeVisible();
    await expect(consentCheckbox).not.toBeChecked();

    // Consent label must link to /privacy
    const consentPrivacyLink = page
      .locator('[data-testid="checkout-panel"] a[href="/privacy"]')
      .first();
    await expect(consentPrivacyLink).toBeVisible();

    // Upload a fixture, enter email WITHOUT checking pdn-consent, and attempt submit
    await page
      .locator('[data-testid="file-input"]')
      .setInputFiles(resolve(process.cwd(), 'fixtures/channel-sample.json'));
    await expect(page.locator('[data-testid="stats-summary"]')).toBeVisible();

    await page.locator('[data-testid="checkout-email"]').fill('compliance-check@example.ru');
    await expect(consentCheckbox).not.toBeChecked();

    await page.locator('[data-testid="checkout-submit"]').click();
    await expect(page.locator('[data-testid="checkout-error"]')).toBeVisible();
    expect(orderPostCount).toBe(0);
  });

  test('apps/web/dist frontend bundle contains zero leaked secrets', () => {
    const distDir = resolve(process.cwd(), 'apps/web/dist');
    if (!existsSync(distDir)) {
      const viteCli = resolve(process.cwd(), 'node_modules/vite/bin/vite.js');
      execFileSync(process.execPath, [viteCli, 'build'], {
        cwd: resolve(process.cwd(), 'apps/web'),
        stdio: 'pipe',
      });
    }

    const tsxCli = resolve(process.cwd(), 'node_modules/tsx/dist/cli.mjs');
    const output = execFileSync(process.execPath, [tsxCli, 'scripts/check-bundle-secrets.ts'], {
      cwd: process.cwd(),
      encoding: 'utf8',
    });
    expect(output).toContain('[check:secrets] OK');
  });
});
