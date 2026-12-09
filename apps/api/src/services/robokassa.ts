import { createHash, timingSafeEqual } from 'node:crypto';
import type { EnvConfig } from '../config/env.js';

export type RobokassaHashAlgo = 'sha256' | 'md5';

export function asciiCompare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function sanitizeRobokassaDescription(raw: string): string {
  const cleaned = raw
    .replace(/[^a-zA-Zа-яА-ЯёЁ0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100)
    .trim();

  return cleaned.length > 0 ? cleaned : 'Itogi goda 2026 Telegram';
}

export function sortShpEntries(shpParams: Record<string, string>): Array<[string, string]> {
  return Object.keys(shpParams)
    .filter((key) => key.startsWith('Shp_'))
    .sort(asciiCompare)
    .map((key) => [key, shpParams[key] ?? '']);
}

export function computeRobokassaSignature(
  parts: readonly string[],
  algo: RobokassaHashAlgo = 'sha256',
): string {
  return createHash(algo).update(parts.join(':')).digest('hex').toUpperCase();
}

export interface BuildPaymentUrlInput {
  invId: number;
  outSum: string;
  description: string;
  shpParams?: Record<string, string>;
  email?: string | null;
}

export function buildRobokassaPaymentUrl(
  input: BuildPaymentUrlInput,
  env: Pick<
    EnvConfig,
    | 'ROBOKASSA_MERCHANT_LOGIN'
    | 'ROBOKASSA_PASSWORD_1'
    | 'ROBOKASSA_HASH_ALGO'
    | 'ROBOKASSA_IS_TEST'
  >,
): string {
  const invIdStr = String(input.invId);
  const sanitizedDescription = sanitizeRobokassaDescription(input.description);
  const sortedShp = sortShpEntries(input.shpParams ?? {});
  const shpFormatted = sortedShp.map(([key, value]) => `${key}=${value}`);

  const signature = computeRobokassaSignature(
    [
      env.ROBOKASSA_MERCHANT_LOGIN,
      input.outSum,
      invIdStr,
      env.ROBOKASSA_PASSWORD_1,
      ...shpFormatted,
    ],
    env.ROBOKASSA_HASH_ALGO,
  );

  const url = new URL('https://auth.robokassa.ru/Merchant/Index.aspx');
  url.searchParams.set('MerchantLogin', env.ROBOKASSA_MERCHANT_LOGIN);
  url.searchParams.set('OutSum', input.outSum);
  url.searchParams.set('InvId', invIdStr);
  url.searchParams.set('Description', sanitizedDescription);
  url.searchParams.set('SignatureValue', signature);
  url.searchParams.set('Culture', 'ru');
  url.searchParams.set('Encoding', 'utf-8');

  if (env.ROBOKASSA_IS_TEST === '1') {
    url.searchParams.set('IsTest', '1');
  }

  if (input.email && input.email.trim().length > 0) {
    url.searchParams.set('Email', input.email.trim());
  }

  for (const [key, value] of sortedShp) {
    url.searchParams.set(key, value);
  }

  return url.toString();
}

export interface VerifyResultSignatureInput {
  rawOutSum: string;
  invId: string;
  signatureValue: string;
  shpParams?: Record<string, string>;
}

export function verifyRobokassaResultSignature(
  input: VerifyResultSignatureInput,
  env: Pick<EnvConfig, 'ROBOKASSA_PASSWORD_2' | 'ROBOKASSA_HASH_ALGO'>,
): boolean {
  if (!/^\d+(\.\d+)?$/.test(input.rawOutSum)) {
    return false;
  }
  if (!/^[1-9]\d*$/.test(input.invId)) {
    return false;
  }

  const normalizedActual = input.signatureValue.trim().toUpperCase();
  if (!/^[A-F0-9]+$/.test(normalizedActual)) {
    return false;
  }

  const sortedShp = sortShpEntries(input.shpParams ?? {});
  const shpFormatted = sortedShp.map(([key, value]) => `${key}=${value}`);

  const expected = computeRobokassaSignature(
    [input.rawOutSum, input.invId, env.ROBOKASSA_PASSWORD_2, ...shpFormatted],
    env.ROBOKASSA_HASH_ALGO,
  );

  const expectedBuf = Buffer.from(expected, 'utf8');
  const actualBuf = Buffer.from(normalizedActual, 'utf8');
  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }

  return timingSafeEqual(expectedBuf, actualBuf);
}
