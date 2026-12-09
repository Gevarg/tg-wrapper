import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import satori from 'satori';

const WIDTH = 1200;
const HEIGHT = 630;
const OUT_PATH = resolve(process.cwd(), 'apps/web/public/og-image.png');
const FONTS_DIR = resolve(process.cwd(), 'apps/api/assets/fonts');

type SatoriElement = Parameters<typeof satori>[0];

function h(
  type: string,
  props: Record<string, unknown>,
  ...children: unknown[]
): Record<string, unknown> {
  return {
    type,
    props: {
      ...props,
      children: children.length === 1 ? children[0] : children,
    },
  };
}

async function main(): Promise<void> {
  const fonts = [
    {
      name: 'Inter',
      data: readFileSync(resolve(FONTS_DIR, 'Inter-Regular.ttf')),
      weight: 400 as const,
      style: 'normal' as const,
    },
    {
      name: 'Inter',
      data: readFileSync(resolve(FONTS_DIR, 'Inter-SemiBold.ttf')),
      weight: 600 as const,
      style: 'normal' as const,
    },
    {
      name: 'Inter',
      data: readFileSync(resolve(FONTS_DIR, 'Inter-Bold.ttf')),
      weight: 700 as const,
      style: 'normal' as const,
    },
  ];

  const tree = h(
    'div',
    {
      style: {
        width: `${WIDTH}px`,
        height: `${HEIGHT}px`,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: '56px 64px',
        background: 'linear-gradient(135deg, #072822 0%, #0E3F34 46%, #091B2C 100%)',
        color: '#FFFDF7',
        fontFamily: 'Inter',
        position: 'relative',
      },
    },
    h(
      'div',
      {
        style: {
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        },
      },
      h(
        'div',
        {
          style: {
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            padding: '10px 20px',
            borderRadius: '999px',
            backgroundColor: 'rgba(252, 211, 77, 0.16)',
            border: '1.5px solid rgba(252, 211, 77, 0.48)',
            color: '#FDE68A',
            fontSize: '18px',
            fontWeight: 700,
            letterSpacing: '0.06em',
          },
        },
        'TG-WRAPPED-2026.ONLINE',
      ),
      h(
        'div',
        {
          style: {
            display: 'flex',
            padding: '10px 20px',
            borderRadius: '999px',
            backgroundColor: 'rgba(0, 136, 204, 0.25)',
            border: '1.5px solid rgba(56, 189, 248, 0.45)',
            color: '#BAE6FD',
            fontSize: '18px',
            fontWeight: 600,
          },
        },
        'Web Worker • Приватность 152-ФЗ',
      ),
    ),
    h(
      'div',
      {
        style: {
          display: 'flex',
          flexDirection: 'column',
          gap: '20px',
          maxWidth: '1020px',
        },
      },
      h(
        'div',
        {
          style: {
            display: 'flex',
            fontSize: '62px',
            fontWeight: 700,
            lineHeight: 1.08,
            letterSpacing: '-0.03em',
            color: '#FFFDF7',
          },
        },
        'Итоги 2026 года в вашем Telegram',
      ),
      h(
        'div',
        {
          style: {
            display: 'flex',
            fontSize: '27px',
            fontWeight: 400,
            lineHeight: 1.4,
            color: '#CBE4DC',
          },
        },
        '5 карточек-сторис 9:16 + AI-психопортрет и номинации чата из result.json',
      ),
    ),
    h(
      'div',
      {
        style: {
          display: 'flex',
          alignItems: 'center',
          gap: '16px',
        },
      },
      ...[
        '1080×1920 HD PNG + PDF + ZIP',
        'Без отправки переписки',
        'от 249 ₽',
      ].map((chip, idx) =>
        h(
          'div',
          {
            key: String(idx),
            style: {
              display: 'flex',
              padding: '14px 22px',
              borderRadius: '14px',
              backgroundColor: idx === 2 ? '#FCD34D' : 'rgba(255, 255, 255, 0.1)',
              border: idx === 2 ? 'none' : '1px solid rgba(255, 255, 255, 0.2)',
              color: idx === 2 ? '#09211B' : '#FFFDF7',
              fontSize: '21px',
              fontWeight: 700,
            },
          },
          chip,
        ),
      ),
    ),
  );

  const svg = await satori(tree as unknown as SatoriElement, {
    width: WIDTH,
    height: HEIGHT,
    fonts,
  });

  const rendered = new Resvg(svg, {
    fitTo: { mode: 'width', value: WIDTH },
  }).render();

  mkdirSync(dirname(OUT_PATH), { recursive: true });
  writeFileSync(OUT_PATH, rendered.asPng());
  console.log(`[generate:og] Wrote ${OUT_PATH} (${WIDTH}x${HEIGHT})`);
}

main().catch((err) => {
  console.error('[generate:og] FAILED:', err);
  process.exit(1);
});
