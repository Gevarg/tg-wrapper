import { test, expect } from '@playwright/test';

function readPngDimensions(buf: Buffer): { width: number; height: number } {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  expect(buf.subarray(0, 8).equals(sig)).toBe(true);
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

test.describe('GEO & Technical SEO Verification', () => {
  test('serves AI-friendly robots.txt, sitemap.xml, llms.txt, and 1200x630 og-image.png', async ({
    request,
  }) => {
    const robotsRes = await request.get('/robots.txt');
    expect(robotsRes.status()).toBe(200);
    const robotsTxt = await robotsRes.text();
    for (const bot of [
      'GPTBot',
      'OAI-SearchBot',
      'ClaudeBot',
      'PerplexityBot',
      'Google-Extended',
      'Yandex',
    ]) {
      expect(robotsTxt).toContain(`User-agent: ${bot}`);
    }
    expect(robotsTxt).toContain('Sitemap: https://tg-wrapped-2026.online/sitemap.xml');

    const sitemapRes = await request.get('/sitemap.xml');
    expect(sitemapRes.status()).toBe(200);
    const sitemapXml = await sitemapRes.text();
    expect(sitemapXml).toContain('<loc>https://tg-wrapped-2026.online/</loc>');
    expect(sitemapXml).toContain('<loc>https://tg-wrapped-2026.online/offer</loc>');
    expect(sitemapXml).toContain('<loc>https://tg-wrapped-2026.online/privacy</loc>');

    const llmsRes = await request.get('/llms.txt');
    expect(llmsRes.status()).toBe(200);
    const llmsTxt = await llmsRes.text();
    expect(llmsTxt).toContain('tg-wrapped-2026.online');
    expect(llmsTxt).toContain('249 ₽');
    expect(llmsTxt).toContain('999 ₽');
    expect(llmsTxt).toContain('result.json');
    expect(llmsTxt).toContain('152-ФЗ');

    const ogRes = await request.get('/og-image.png');
    expect(ogRes.status()).toBe(200);
    const ogDims = readPngDimensions(Buffer.from(await ogRes.body()));
    expect(ogDims.width).toBe(1200);
    expect(ogDims.height).toBe(630);

    const favRes = await request.get('/favicon.png');
    expect(favRes.status()).toBe(200);
    const favDims = readPngDimensions(Buffer.from(await favRes.body()));
    expect(favDims.width).toBe(256);
    expect(favDims.height).toBe(256);
  });

  test('provides raw HTML crawl fallback, valid Schema.org @graph, and dynamic route metadata', async ({
    request,
    page,
  }) => {
    const htmlRes = await request.get('/');
    expect(htmlRes.status()).toBe(200);
    const html = await htmlRes.text();

    // JS-less AI crawler fallback content inside #root
    expect(html).toContain('<h1>');
    expect(html).toContain('249 ₽');
    expect(html).toContain('999 ₽');
    expect(html).toContain('<link rel="canonical" href="https://tg-wrapped-2026.online/" />');
    expect(html).toContain('<link rel="icon" type="image/png" href="/favicon.png" />');
    expect(html).toContain('property="og:title"');
    expect(html).toContain('property="og:image"');

    // Parseable JSON-LD @graph with 5 Schema.org entities
    const ldMatch = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/i.exec(html);
    expect(ldMatch?.[1]).toBeTruthy();
    const jsonLd = JSON.parse(ldMatch![1]!) as {
      '@graph': Array<{ '@type': string }>;
    };
    const types = jsonLd['@graph'].map((node) => node['@type']);
    expect(types).toEqual(
      expect.arrayContaining([
        'WebSite',
        'Organization',
        'SoftwareApplication',
        'HowTo',
        'FAQPage',
      ]),
    );

    // Client route SEO updates and rendered HowTo/FAQ citability section
    await page.goto('/', { waitUntil: 'load' });
    await expect(page.locator('[data-testid="geo-faq-section"]')).toBeVisible();
    await expect(page.locator('[data-testid="faq-item"]')).toHaveCount(6);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      'https://tg-wrapped-2026.online/',
    );

    await page.goto('/offer', { waitUntil: 'load' });
    expect(await page.title()).toContain('Публичная оферта');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      'https://tg-wrapped-2026.online/offer',
    );

    await page.goto('/privacy', { waitUntil: 'load' });
    expect(await page.title()).toContain('Политика обработки ПДн');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      'https://tg-wrapped-2026.online/privacy',
    );
  });

  test('renders dedicated noindex /payment/success and /payment/fail pages safely', async ({
    page,
  }) => {
    await page.goto('/payment/success?OutSum=249.00&InvId=4242', { waitUntil: 'load' });
    await expect(page.locator('[data-testid="payment-success-page"]')).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');
    await expect(page.locator('[data-testid="payment-meta-list"]')).toContainText('4242');
    await expect(page.locator('[data-testid="payment-meta-list"]')).toContainText('249.00');
    await expect(page.locator('[data-testid="success-download-zip"]')).toHaveCount(0);

    await page.goto('/payment/fail?OutSum=249.00&InvId=4242', { waitUntil: 'load' });
    await expect(page.locator('[data-testid="payment-fail-page"]')).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');
    await expect(page.locator('[data-testid="payment-meta-list"]')).toContainText('4242');

    await page.locator('[data-testid="retry-payment-btn"]').click();
    await expect(page.locator('[data-testid="checkout-panel"]')).toBeVisible();
  });
});
