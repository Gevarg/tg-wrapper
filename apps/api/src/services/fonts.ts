import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface SatoriFontDescriptor {
  name: string;
  data: Buffer;
  weight: 400 | 600 | 700;
  style: 'normal';
}

let cachedFonts: SatoriFontDescriptor[] | null = null;

function resolveFontsDir(): string {
  return fileURLToPath(new URL('../../assets/fonts', import.meta.url));
}

export function loadLocalFonts(): SatoriFontDescriptor[] {
  if (cachedFonts) {
    return cachedFonts;
  }

  const fontsDir = resolveFontsDir();
  cachedFonts = [
    {
      name: 'Inter',
      data: readFileSync(join(fontsDir, 'Inter-Regular.ttf')),
      weight: 400,
      style: 'normal',
    },
    {
      name: 'Inter',
      data: readFileSync(join(fontsDir, 'Inter-SemiBold.ttf')),
      weight: 600,
      style: 'normal',
    },
    {
      name: 'Inter',
      data: readFileSync(join(fontsDir, 'Inter-Bold.ttf')),
      weight: 700,
      style: 'normal',
    },
  ];

  return cachedFonts;
}
