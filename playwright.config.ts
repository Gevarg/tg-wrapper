import { defineConfig, devices } from '@playwright/test';

const API_PORT = process.env.PORT ?? '3001';
const WEB_PORT = process.env.WEB_PORT ?? '4173';
const PUBLIC_WEB_URL = process.env.PUBLIC_WEB_URL ?? `http://127.0.0.1:${WEB_PORT}`;

export default defineConfig({
  testDir: './tests',
  testMatch: ['**/rf-compliance.spec.ts', '**/geo-seo.spec.ts', '**/visual-cards.e2e.spec.ts'],
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: PUBLIC_WEB_URL,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: [
    {
      command: 'npm run dev --workspace=@tg-recap/api',
      url: `http://127.0.0.1:${API_PORT}/api/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
      env: {
        PORT: API_PORT,
        DATABASE_PATH: ':memory:',
        PUBLIC_WEB_URL,
        ROBOKASSA_MERCHANT_LOGIN: 'tg_recap_test',
        ROBOKASSA_PASSWORD_1: 'test_pass_1_secret',
        ROBOKASSA_PASSWORD_2: 'test_pass_2_secret',
        ROBOKASSA_HASH_ALGO: 'sha256',
        ROBOKASSA_IS_TEST: '1',
        ROBOKASSA_PRICE_RUB: '249.00',
        ROBOKASSA_PACK5_PRICE_RUB: '999.00',
        PROXYAPI_KEY: '',
        PROXYAPI_API_KEY: '',
        TELEGRAM_BOT_TOKEN: '',
        TELEGRAM_BOT_MODE: 'disabled',
      },
    },
    {
      command: `npm run dev --workspace=@tg-recap/web -- --host 127.0.0.1 --port ${WEB_PORT}`,
      url: PUBLIC_WEB_URL,
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
      env: {
        VITE_API_BASE_URL: `http://127.0.0.1:${API_PORT}`,
        VITE_BRAND_DOMAIN: 'tg-wrapped-2026.online',
        VITE_SMZ_FULL_NAME: 'Иванов Иван Иванович',
        VITE_SMZ_INN: '770123456789',
        VITE_SMZ_EMAIL: 'support@tg-recap.ru',
        VITE_SMZ_PHONE: '+7 (999) 123-45-67',
        VITE_YANDEX_METRIKA_ID: '',
      },
    },
  ],
});
