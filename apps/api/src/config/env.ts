import { z } from 'zod';

const EnvSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  DATABASE_PATH: z.string().min(1).default('./data/tg-recap.sqlite'),
  PUBLIC_WEB_URL: z.string().min(1).default('http://127.0.0.1:5173'),
  ROBOKASSA_MERCHANT_LOGIN: z.string().min(1).default('tg_recap_demo'),
  ROBOKASSA_PASSWORD_1: z.string().min(1).default('replace_with_password_1'),
  ROBOKASSA_PASSWORD_2: z.string().min(1).default('replace_with_password_2'),
  ROBOKASSA_HASH_ALGO: z.enum(['sha256', 'md5']).default('sha256'),
  ROBOKASSA_IS_TEST: z.enum(['0', '1']).default('1'),
  ROBOKASSA_PRICE_RUB: z
    .string()
    .regex(/^\d+(\.\d{2})?$/)
    .default('249.00'),
  ROBOKASSA_PACK5_PRICE_RUB: z
    .string()
    .regex(/^\d+(\.\d{2})?$/)
    .default('999.00'),
  PROXYAPI_BASE_URL: z.string().url().default('https://api.proxyapi.ru/v1'),
  PROXYAPI_KEY: z.string().default(''),
  PROXYAPI_MODEL: z.string().min(1).default('deepseek/deepseek-v4.1-flash'),
  TELEGRAM_BOT_TOKEN: z.string().default(''),
  TELEGRAM_BOT_MODE: z.enum(['disabled', 'polling', 'webhook']).default('polling'),
  TELEGRAM_WEBHOOK_SECRET: z.string().default(''),
  TELEGRAM_API_BASE_URL: z.string().url().default('https://api.telegram.org'),
  SMTP_HOST: z.string().default(''),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(465),
  SMTP_SECURE: z.enum(['true', 'false']).default('true'),
  SMTP_USER: z.string().default(''),
  SMTP_PASS: z.string().default(''),
  SMTP_FROM: z.string().default('Итоги года 2026 <no-reply@tg-wrapped-2026.online>'),
  SMTP_REPLY_TO: z.string().default('support@tg-wrapped-2026.online'),
  RUSENDER_API_URL: z.string().url().default('https://api.rusender.ru/api/v1/public/emails'),
  RUSENDER_API_KEY: z.string().default(''),
  RUSENDER_KEY_ID: z.coerce.number().int().min(0).default(0),
});

export type EnvConfig = z.infer<typeof EnvSchema>;

function nonEmpty(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function loadEnv(
  source: Record<string, string | undefined> = process.env,
  overrides: Partial<EnvConfig> = {},
): EnvConfig {
  const parsed = EnvSchema.parse({
    PORT: nonEmpty(source.PORT),
    DATABASE_PATH: nonEmpty(source.DATABASE_PATH),
    PUBLIC_WEB_URL: nonEmpty(source.PUBLIC_WEB_URL),
    ROBOKASSA_MERCHANT_LOGIN: nonEmpty(source.ROBOKASSA_MERCHANT_LOGIN),
    ROBOKASSA_PASSWORD_1: nonEmpty(source.ROBOKASSA_PASSWORD_1),
    ROBOKASSA_PASSWORD_2: nonEmpty(source.ROBOKASSA_PASSWORD_2),
    ROBOKASSA_HASH_ALGO: nonEmpty(source.ROBOKASSA_HASH_ALGO)?.toLowerCase(),
    ROBOKASSA_IS_TEST: nonEmpty(source.ROBOKASSA_IS_TEST),
    ROBOKASSA_PRICE_RUB: nonEmpty(source.ROBOKASSA_PRICE_RUB),
    ROBOKASSA_PACK5_PRICE_RUB: nonEmpty(source.ROBOKASSA_PACK5_PRICE_RUB),
    PROXYAPI_BASE_URL: nonEmpty(source.PROXYAPI_BASE_URL),
    PROXYAPI_KEY: nonEmpty(source.PROXYAPI_KEY) ?? nonEmpty(source.PROXYAPI_API_KEY) ?? '',
    PROXYAPI_MODEL: nonEmpty(source.PROXYAPI_MODEL),
    TELEGRAM_BOT_TOKEN: nonEmpty(source.TELEGRAM_BOT_TOKEN) ?? '',
    TELEGRAM_BOT_MODE: nonEmpty(source.TELEGRAM_BOT_MODE)?.toLowerCase(),
    TELEGRAM_WEBHOOK_SECRET: nonEmpty(source.TELEGRAM_WEBHOOK_SECRET) ?? '',
    TELEGRAM_API_BASE_URL: nonEmpty(source.TELEGRAM_API_BASE_URL),
    SMTP_HOST: nonEmpty(source.SMTP_HOST) ?? '',
    SMTP_PORT: nonEmpty(source.SMTP_PORT),
    SMTP_SECURE: nonEmpty(source.SMTP_SECURE)?.toLowerCase(),
    SMTP_USER: nonEmpty(source.SMTP_USER) ?? '',
    SMTP_PASS: nonEmpty(source.SMTP_PASS) ?? '',
    SMTP_FROM: nonEmpty(source.SMTP_FROM),
    SMTP_REPLY_TO: nonEmpty(source.SMTP_REPLY_TO),
    RUSENDER_API_URL: nonEmpty(source.RUSENDER_API_URL),
    RUSENDER_API_KEY: nonEmpty(source.RUSENDER_API_KEY) ?? '',
    RUSENDER_KEY_ID: nonEmpty(source.RUSENDER_KEY_ID),
  });

  const definedOverrides = Object.fromEntries(
    Object.entries(overrides).filter(([, value]) => value !== undefined),
  ) as Partial<EnvConfig>;

  return EnvSchema.parse({
    ...parsed,
    ...definedOverrides,
  });
}
