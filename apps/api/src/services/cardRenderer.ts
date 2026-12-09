import { Resvg } from '@resvg/resvg-js';
import satori from 'satori';
import type { AiSummary } from '../schemas/ai.js';
import type { CardTheme, StatsPayload } from '../schemas/stats.js';
import { loadLocalFonts } from './fonts.js';

export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1920;

export const CARD_FILENAMES = [
  '01-overview.png',
  '02-heroes.png',
  '03-rhythm.png',
  '04-lexicon.png',
  '05-quotes.png',
  '06-ai-portrait.png',
  '07-ai-nominations.png',
] as const;

export interface RenderedCard {
  filename: string;
  png: Buffer;
}

type SatoriElement = Parameters<typeof satori>[0];
type StyleValue = string | number;
type SatoriStyle = Record<string, StyleValue>;
type SatoriChild = SatoriElement | string | number | null | undefined | false;

const CONTENT_PAD = 64;
const CONTENT_W = CARD_WIDTH - CONTENT_PAD * 2; // 952px (exact 2x of 476px preview content width)
const BRAND_DOMAIN = 'tg-wrapped-2026.online';

const GRAPHEME_SEGMENTER = new Intl.Segmenter('ru', { granularity: 'grapheme' });

const WEEKDAY_NAMES_FULL = [
  'Понедельник',
  'Вторник',
  'Среда',
  'Четверг',
  'Пятница',
  'Суббота',
  'Воскресенье',
] as const;

const MONTH_NAMES_SINGLE = ['Я', 'Ф', 'М', 'А', 'М', 'И', 'И', 'А', 'С', 'О', 'Н', 'Д'] as const;

interface ThemePalette {
  id: CardTheme;
  bgStart: string;
  bgMid: string;
  bgEnd: string;
  cardBg: string;
  cardBorder: string;
  textPrimary: string;
  textSecondary: string;
  accent: string;
  accentSecondary: string;
  accentTextOnFill: string;
  badgeBg: string;
  badgeText: string;
  chartBar: string;
  chartBarPeak: string;
}

const THEME_PALETTES: Record<CardTheme, ThemePalette> = {
  new_year_gradient: {
    id: 'new_year_gradient',
    bgStart: '#0B2E26',
    bgMid: '#14493B',
    bgEnd: '#09211B',
    cardBg: 'rgba(7, 29, 24, 0.66)',
    cardBorder: 'rgba(252, 211, 77, 0.36)',
    textPrimary: '#FFFDF7',
    textSecondary: '#C7E0D7',
    accent: '#FCD34D',
    accentSecondary: '#FB7185',
    accentTextOnFill: '#09211B',
    badgeBg: 'rgba(252, 211, 77, 0.18)',
    badgeText: '#FDE68A',
    chartBar: 'rgba(255, 253, 247, 0.20)',
    chartBarPeak: '#FCD34D',
  },
  dark_neon: {
    id: 'dark_neon',
    bgStart: '#060917',
    bgMid: '#0D1530',
    bgEnd: '#141132',
    cardBg: 'rgba(13, 20, 44, 0.76)',
    cardBorder: 'rgba(34, 211, 238, 0.34)',
    textPrimary: '#F8FAFC',
    textSecondary: '#94A3B8',
    accent: '#22D3EE',
    accentSecondary: '#C084FC',
    accentTextOnFill: '#06121F',
    badgeBg: 'rgba(34, 211, 238, 0.16)',
    badgeText: '#67E8F9',
    chartBar: 'rgba(148, 163, 184, 0.22)',
    chartBarPeak: '#22D3EE',
  },
  office_minimal: {
    id: 'office_minimal',
    bgStart: '#F8FAFC',
    bgMid: '#F1F5F9',
    bgEnd: '#E2E8F0',
    cardBg: 'rgba(255, 255, 255, 0.94)',
    cardBorder: 'rgba(15, 23, 42, 0.12)',
    textPrimary: '#0F172A',
    textSecondary: '#475569',
    accent: '#2563EB',
    accentSecondary: '#0EA5E9',
    accentTextOnFill: '#FFFFFF',
    badgeBg: 'rgba(37, 99, 235, 0.12)',
    badgeText: '#1D4ED8',
    chartBar: '#CBD5E1',
    chartBarPeak: '#2563EB',
  },
};

const KNOWN_EMOJI_SVGS: Record<string, string> = {
  '🔥': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="28" fill="#EA580C"/><path d="M33 12C40 21 46 27 46 37a14 14 0 1 1-28 0c0-8 5-14 10-19 1 5 4 7 5 7 0-5 0-9 0-13Z" fill="#FDE047"/></svg>',
  '🚀': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="28" fill="#1D4ED8"/><path d="M32 12c9 7 12 18 12 26l-12 6-12-6c0-8 3-19 12-26Z" fill="#F8FAFC"/><circle cx="32" cy="28" r="5" fill="#38BDF8"/><path d="M26 45l6 9 6-9Z" fill="#F97316"/></svg>',
  '⚡': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="28" fill="#0F172A"/><path d="M36 12L18 35h13l-3 17 18-23H33l3-17Z" fill="#FACC15"/></svg>',
  '👍': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="28" fill="#0284C7"/><rect x="17" y="29" width="8" height="19" rx="3" fill="#FFFFFF"/><path d="M27 29l5-13c2-2 5 0 5 4v7h8c3 0 4 3 4 6l-2 11c-1 3-3 4-6 4H27V29Z" fill="#FDE68A"/></svg>',
  '🎉': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="28" fill="#7C3AED"/><path d="M18 46l10-26 16 16-26 10Z" fill="#FBBF24"/><circle cx="42" cy="20" r="4" fill="#34D399"/><circle cx="24" cy="18" r="3" fill="#F472B6"/><circle cx="47" cy="34" r="3" fill="#38BDF8"/></svg>',
  '🍕': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="28" fill="#9A3412"/><path d="M32 14L50 46H14L32 14Z" fill="#FACC15"/><circle cx="32" cy="30" r="4" fill="#DC2626"/><circle cx="26" cy="40" r="3.5" fill="#DC2626"/><circle cx="38" cy="40" r="3.5" fill="#DC2626"/></svg>',
  '❤': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="28" fill="#BE123C"/><path d="M32 49S15 38 15 26a9 9 0 0 1 17-4 9 9 0 0 1 17 4c0 12-17 23-17 23Z" fill="#FDA4AF"/></svg>',
  '😂': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="28" fill="#EAB308"/><circle cx="23" cy="26" r="3.5" fill="#1E293B"/><circle cx="41" cy="26" r="3.5" fill="#1E293B"/><path d="M21 36c3 8 19 8 22 0H21Z" fill="#FFFFFF"/><circle cx="17" cy="31" r="4" fill="#38BDF8"/><circle cx="47" cy="31" r="4" fill="#38BDF8"/></svg>',
  '✨': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="28" fill="#312E81"/><path d="M32 13l4 14 14 4-14 4-4 14-4-14-14-4 14-4 4-14Z" fill="#FDE047"/></svg>',
  '🏆': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="28" fill="#78350F"/><path d="M21 16h22v12a11 11 0 0 1-22 0V16Z" fill="#FBBF24"/><rect x="29" y="38" width="6" height="8" fill="#FBBF24"/><rect x="23" y="45" width="18" height="5" rx="2" fill="#F59E0B"/></svg>',
  '🌙': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="28" fill="#1E1B4B"/><path d="M39 16a16 16 0 1 0 10 28 13 13 0 0 1-10-28Z" fill="#FDE047"/></svg>',
  '💎': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="28" fill="#0F172A"/><path d="M22 18h20l8 12-18 20-18-20 8-12Z" fill="#38BDF8"/></svg>',
  '⭐': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="28" fill="#1E293B"/><path d="M32 13l5 12 13 1-10 8 3 13-11-7-11 7 3-13-10-8 13-1 5-12Z" fill="#FACC15"/></svg>',
  '🎄': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="28" fill="#064E3B"/><path d="M32 13l12 16h-6l8 14H18l8-14h-6l12-16Z" fill="#34D399"/><rect x="29" y="43" width="6" height="8" fill="#92400E"/></svg>',
};

const BADGE_COLORS = ['#2563EB', '#7C3AED', '#DB2777', '#EA580C', '#059669', '#0891B2'] as const;

function el(
  type: 'div' | 'span' | 'img',
  style: SatoriStyle,
  children?: SatoriChild | SatoriChild[],
  extraProps?: Record<string, unknown>,
): SatoriElement {
  const normalizedChildren = Array.isArray(children)
    ? children.filter(
        (c): c is SatoriElement | string | number => c !== null && c !== undefined && c !== false,
      )
    : children;

  const node = {
    type,
    key: null,
    props: {
      ...extraProps,
      style,
      children:
        Array.isArray(normalizedChildren) && normalizedChildren.length === 1
          ? normalizedChildren[0]
          : normalizedChildren,
    },
  };

  return node as unknown as SatoriElement;
}

function truncateGraphemes(text: string, maxGraphemes: number): string {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized) return '';
  const graphemes = Array.from(GRAPHEME_SEGMENTER.segment(normalized), (part) => part.segment);
  if (graphemes.length <= maxGraphemes) {
    return normalized;
  }
  return `${graphemes.slice(0, Math.max(1, maxGraphemes - 1)).join('')}…`;
}

function formatNumberRu(n: number): string {
  return new Intl.NumberFormat('ru-RU').format(Math.round(n));
}

function buildEmojiDataUri(segment: string): string {
  const normalized = segment.replace(/\uFE0F/g, '');
  const known = KNOWN_EMOJI_SVGS[segment] ?? KNOWN_EMOJI_SVGS[normalized];
  if (known) {
    return `data:image/svg+xml;utf8,${encodeURIComponent(known)}`;
  }

  let hash = 0;
  for (const ch of segment) {
    hash = (hash * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
  }
  const color = BADGE_COLORS[hash % BADGE_COLORS.length] ?? '#2563EB';
  const fallbackSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="28" fill="${color}"/><circle cx="32" cy="32" r="14" fill="rgba(255,255,255,0.22)"/><path d="M32 18l3.5 10.5L46 32l-10.5 3.5L32 46l-3.5-10.5L18 32l10.5-3.5L32 18Z" fill="#FFFFFF"/></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(fallbackSvg)}`;
}

function iconDataUri(svg: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function crownIcon(color: string, width = 52, height = 38): SatoriElement {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-14 -10 28 20"><path d="M-11 7 L-13 -5 L-5 1 L0 -9 L5 1 L13 -5 L11 7 Z" fill="${color}"/></svg>`;
  return el('img', { width, height }, undefined, { src: iconDataUri(svg), width, height });
}

function moonSparkleIcon(accent: string, secondary: string): SatoriElement {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 88 88"><path d="M51 16A28 28 0 1 0 70 61A22 22 0 0 1 51 16Z" fill="${accent}"/><path d="M68 14 Q68 24 78 24 Q68 24 68 34 Q68 24 58 24 Q68 24 68 14 Z" fill="${secondary}"/></svg>`;
  return el('img', { width: 88, height: 88 }, undefined, {
    src: iconDataUri(svg),
    width: 88,
    height: 88,
  });
}

function sparkleIcon(color: string, size = 44): SatoriElement {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><path d="M24 2 Q24 24 46 24 Q24 24 24 46 Q24 24 2 24 Q24 24 24 2 Z" fill="${color}"/></svg>`;
  return el('img', { width: size, height: size }, undefined, {
    src: iconDataUri(svg),
    width: size,
    height: size,
  });
}

function buildSnowflakeSvg(cx: number, cy: number, radius: number, color: string): string {
  const sw = Math.max(2.4, radius * 0.08).toFixed(1);
  const arms: string[] = [];
  for (let i = 0; i < 6; i += 1) {
    const angle = i * 60;
    const b1 = (-radius * 0.56).toFixed(1);
    const b2 = (-radius * 0.78).toFixed(1);
    const dx = (radius * 0.22).toFixed(1);
    arms.push(
      `<g transform="rotate(${angle})"><line x1="0" y1="0" x2="0" y2="${(-radius).toFixed(1)}"/><line x1="0" y1="${b1}" x2="${(-Number(dx)).toFixed(1)}" y2="${b2}"/><line x1="0" y1="${b1}" x2="${dx}" y2="${b2}"/></g>`,
    );
  }
  const coreR = Math.max(4, radius * 0.14).toFixed(1);
  return `<g transform="translate(${cx},${cy})" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" fill="none">${arms.join('')}<circle cx="0" cy="0" r="${coreR}" fill="${color}" stroke="none"/></g>`;
}

function buildSparkleSvg(cx: number, cy: number, size: number, color: string): string {
  return `<path transform="translate(${cx},${cy})" d="M0 ${-size} Q0 0 ${size} 0 Q0 0 0 ${size} Q0 0 ${-size} 0 Q0 0 0 ${-size} Z" fill="${color}"/>`;
}

/**
 * Builds the exact 1080×1920 vector backdrop matching `drawPosterBackdrop` in web Canvas previews.
 * All crisp decorative strokes/shapes stay inside [44..1036, 44..1876] so the outer 40px perimeter
 * remains pure smooth gradient background.
 */
function buildPosterBackdropSvgFragment(palette: ThemePalette): string {
  const baseGrad = `<linearGradient id="bgMain" x1="0" y1="0" x2="${CARD_WIDTH}" y2="${CARD_HEIGHT}" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="${palette.bgStart}"/><stop offset="52%" stop-color="${palette.bgMid}"/><stop offset="100%" stop-color="${palette.bgEnd}"/></linearGradient>`;

  if (palette.id === 'new_year_gradient') {
    return [
      '<defs>',
      baseGrad,
      '<radialGradient id="g1" cx="870" cy="330" r="420" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#FCD34D" stop-opacity="0.22"/><stop offset="100%" stop-color="#FCD34D" stop-opacity="0"/></radialGradient>',
      '<radialGradient id="g2" cx="220" cy="1540" r="440" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#FB7185" stop-opacity="0.16"/><stop offset="100%" stop-color="#FB7185" stop-opacity="0"/></radialGradient>',
      '<radialGradient id="g3" cx="540" cy="960" r="480" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#34D399" stop-opacity="0.10"/><stop offset="100%" stop-color="#34D399" stop-opacity="0"/></radialGradient>',
      '</defs>',
      `<rect x="0" y="0" width="${CARD_WIDTH}" height="${CARD_HEIGHT}" fill="url(#bgMain)"/>`,
      `<circle cx="870" cy="330" r="420" fill="url(#g1)"/>`,
      `<circle cx="220" cy="1540" r="440" fill="url(#g2)"/>`,
      `<circle cx="540" cy="960" r="480" fill="url(#g3)"/>`,
      buildSnowflakeSvg(920, 192, 56, 'rgba(252,211,77,0.24)'),
      buildSnowflakeSvg(144, 1620, 46, 'rgba(255,253,247,0.14)'),
      buildSnowflakeSvg(936, 1440, 36, 'rgba(252,211,77,0.16)'),
      buildSparkleSvg(824, 124, 20, 'rgba(252,211,77,0.52)'),
      buildSparkleSvg(978, 304, 14, 'rgba(251,113,133,0.45)'),
      buildSparkleSvg(96, 1240, 16, 'rgba(252,211,77,0.34)'),
      '<rect x="44" y="44" width="992" height="1832" rx="44" fill="none" stroke="rgba(252,211,77,0.22)" stroke-width="2"/>',
    ].join('');
  }

  if (palette.id === 'dark_neon') {
    return [
      '<defs>',
      baseGrad,
      '<radialGradient id="g1" cx="860" cy="350" r="440" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#22D3EE" stop-opacity="0.18"/><stop offset="100%" stop-color="#22D3EE" stop-opacity="0"/></radialGradient>',
      '<radialGradient id="g2" cx="240" cy="1580" r="460" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#C084FC" stop-opacity="0.16"/><stop offset="100%" stop-color="#C084FC" stop-opacity="0"/></radialGradient>',
      '<clipPath id="safeClip"><rect x="44" y="44" width="992" height="1832" rx="44"/></clipPath>',
      '</defs>',
      `<rect x="0" y="0" width="${CARD_WIDTH}" height="${CARD_HEIGHT}" fill="url(#bgMain)"/>`,
      `<circle cx="860" cy="350" r="440" fill="url(#g1)"/>`,
      `<circle cx="240" cy="1580" r="460" fill="url(#g2)"/>`,
      '<g clip-path="url(#safeClip)" fill="none" stroke="rgba(34,211,238,0.14)" stroke-width="2">',
      '<circle cx="990" cy="140" r="240"/>',
      '<circle cx="990" cy="140" r="310"/>',
      '</g>',
      '<rect x="44" y="44" width="992" height="1832" rx="44" fill="none" stroke="rgba(34,211,238,0.18)" stroke-width="2"/>',
    ].join('');
  }

  return [
    '<defs>',
    baseGrad,
    '<radialGradient id="g1" cx="870" cy="320" r="400" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#2563EB" stop-opacity="0.08"/><stop offset="100%" stop-color="#2563EB" stop-opacity="0"/></radialGradient>',
    '<radialGradient id="g2" cx="220" cy="1580" r="360" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#0EA5E9" stop-opacity="0.06"/><stop offset="100%" stop-color="#0EA5E9" stop-opacity="0"/></radialGradient>',
    '</defs>',
    `<rect x="0" y="0" width="${CARD_WIDTH}" height="${CARD_HEIGHT}" fill="url(#bgMain)"/>`,
    `<circle cx="870" cy="320" r="400" fill="url(#g1)"/>`,
    `<circle cx="220" cy="1580" r="360" fill="url(#g2)"/>`,
    '<rect x="44" y="44" width="992" height="1832" rx="40" fill="none" stroke="rgba(15,23,42,0.08)" stroke-width="2"/>',
  ].join('');
}

function surfaceStyle(
  palette: ThemePalette,
  overrides: SatoriStyle = {},
  highlighted = false,
): SatoriStyle {
  return {
    display: 'flex',
    flexDirection: 'column',
    backgroundColor: highlighted ? palette.badgeBg : palette.cardBg,
    border: highlighted
      ? `3px solid ${palette.accent}`
      : `2px solid ${palette.cardBorder}`,
    borderRadius: 36,
    boxSizing: 'border-box',
    overflow: 'hidden',
    ...overrides,
  };
}

function posterShell(
  palette: ThemePalette,
  stats: StatsPayload,
  stepIndex: number,
  kicker: string,
  body: SatoriChild[],
): SatoriElement {
  const badgeLabel = stats.period === '2026' ? 'ИТОГИ • 2026' : 'ИТОГИ • ВЕСЬ ПЕРИОД';
  const stepLabel = `0${stepIndex + 1} / 07`;

  return el(
    'div',
    {
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'space-between',
      width: CARD_WIDTH,
      height: CARD_HEIGHT,
      backgroundColor: 'transparent',
      color: palette.textPrimary,
      fontFamily: 'Inter',
      paddingTop: 68,
      paddingBottom: 56,
      paddingLeft: CONTENT_PAD,
      paddingRight: CONTENT_PAD,
      boxSizing: 'border-box',
    },
    [
      // Header (matches drawPosterHeader at exact 2x)
      el(
        'div',
        {
          display: 'flex',
          flexDirection: 'column',
          width: CONTENT_W,
          gap: 18,
          overflow: 'hidden',
        },
        [
          el(
            'div',
            {
              display: 'flex',
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
              width: CONTENT_W,
            },
            [
              el(
                'div',
                {
                  display: 'flex',
                  alignItems: 'center',
                  backgroundColor: palette.badgeBg,
                  color: palette.badgeText,
                  borderRadius: 999,
                  paddingTop: 12,
                  paddingBottom: 12,
                  paddingLeft: 28,
                  paddingRight: 28,
                  fontSize: 24,
                  fontWeight: 700,
                },
                badgeLabel,
              ),
              el(
                'div',
                {
                  display: 'flex',
                  fontSize: 26,
                  fontWeight: 700,
                  color: palette.textSecondary,
                },
                stepLabel,
              ),
            ],
          ),
          el(
            'div',
            {
              display: 'flex',
              fontSize: 26,
              fontWeight: 700,
              color: palette.accent,
              letterSpacing: 1,
              marginTop: 8,
            },
            kicker.toUpperCase(),
          ),
          el(
            'div',
            {
              display: 'flex',
              fontSize: 52,
              fontWeight: 700,
              lineHeight: 1.18,
              color: palette.textPrimary,
              maxWidth: CONTENT_W,
              maxHeight: 128,
              overflow: 'hidden',
            },
            truncateGraphemes(stats.chatTitle, 44),
          ),
          el('div', {
            display: 'flex',
            width: 96,
            height: 8,
            borderRadius: 4,
            backgroundColor: palette.accent,
          }),
        ],
      ),

      // Main Card Body
      el(
        'div',
        {
          display: 'flex',
          flexDirection: 'column',
          flexGrow: 1,
          justifyContent: 'flex-start',
          gap: 28,
          width: CONTENT_W,
          paddingTop: 32,
          paddingBottom: 24,
          overflow: 'hidden',
        },
        body,
      ),

      // Clean Poster Footer (matches preview footer without watermark)
      el(
        'div',
        {
          display: 'flex',
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          width: CONTENT_W,
          borderTop: `2px solid ${palette.cardBorder}`,
          paddingTop: 22,
        },
        [
          el(
            'div',
            {
              display: 'flex',
              fontSize: 24,
              fontWeight: 600,
              color: palette.textSecondary,
            },
            BRAND_DOMAIN,
          ),
          el(
            'div',
            {
              display: 'flex',
              fontSize: 24,
              fontWeight: 700,
              color: palette.accent,
            },
            'HD 1080×1920',
          ),
        ],
      ),
    ],
  );
}

function miniStatCard(
  palette: ThemePalette,
  width: number,
  height: number,
  label: string,
  value: string,
  accentColor: string,
  progressRatio?: number,
): SatoriElement {
  const fontSize = value.length > 10 ? 48 : value.length > 7 ? 58 : 70;
  return el(
    'div',
    surfaceStyle(palette, {
      width,
      height,
      paddingTop: 32,
      paddingBottom: 30,
      paddingLeft: 36,
      paddingRight: 36,
      justifyContent: 'space-between',
    }),
    [
      el(
        'div',
        { display: 'flex', fontSize: 24, fontWeight: 600, color: palette.textSecondary },
        label.toUpperCase(),
      ),
      el(
        'div',
        {
          display: 'flex',
          fontSize,
          fontWeight: 700,
          color: accentColor,
          lineHeight: 1.08,
          maxWidth: width - 72,
          overflow: 'hidden',
        },
        truncateGraphemes(value, 18),
      ),
      progressRatio !== undefined
        ? el(
            'div',
            {
              display: 'flex',
              width: width - 72,
              height: 16,
              borderRadius: 8,
              backgroundColor: palette.chartBar,
              overflow: 'hidden',
            },
            el('div', {
              display: 'flex',
              width: Math.max(20, Math.round(Math.min(1, progressRatio) * (width - 72))),
              height: 16,
              borderRadius: 8,
              backgroundColor: accentColor,
            }),
          )
        : null,
    ],
  );
}

function buildCard01Overview(stats: StatsPayload, palette: ThemePalette): SatoriElement {
  const halfW = (CONTENT_W - 28) / 2;
  const totalText = formatNumberRu(stats.totalMessages);
  const totalSize = totalText.length > 9 ? 92 : totalText.length > 6 ? 116 : 132;
  const paceNote =
    stats.chatType === 'channel'
      ? `Средний темп: ${stats.averagePostsPerActiveDay} постов/день • ${stats.averageReactionsPerPost} реакций`
      : `Средний темп: ${stats.averagePostsPerActiveDay} сообщ. в активный день`;

  const maxMonth = Math.max(1, ...stats.monthlyDistribution);
  const peakText = `${String(stats.peakHour).padStart(2, '0')}:00 • ${WEEKDAY_NAMES_FULL[stats.peakWeekday] ?? ''}`;
  const topEmoji = stats.topEmojis[0];
  const emojiText = topEmoji ? `${topEmoji.emoji}  ×${formatNumberRu(topEmoji.count)}` : 'Нет данных';

  return posterShell(palette, stats, 0, 'Главные цифры', [
    // Hero Stat Showcase
    el(
      'div',
      surfaceStyle(palette, {
        width: CONTENT_W,
        height: 396,
        borderRadius: 44,
        border: `3px solid ${palette.cardBorder}`,
        paddingTop: 40,
        paddingBottom: 38,
        paddingLeft: 44,
        paddingRight: 44,
        justifyContent: 'space-between',
      }),
      [
        el(
          'div',
          { display: 'flex', fontSize: 26, fontWeight: 600, color: palette.textSecondary },
          stats.chatType === 'channel' ? 'ПОСТОВ ЗА ПЕРИОД' : 'СООБЩЕНИЙ ЗА ПЕРИОД',
        ),
        el(
          'div',
          {
            display: 'flex',
            fontSize: totalSize,
            fontWeight: 700,
            color: palette.accent,
            lineHeight: 1.0,
          },
          totalText,
        ),
        el(
          'div',
          {
            display: 'flex',
            borderTop: `2px solid ${palette.cardBorder}`,
            paddingTop: 26,
            fontSize: 26,
            fontWeight: 600,
            color: palette.textPrimary,
            maxWidth: CONTENT_W - 88,
            overflow: 'hidden',
          },
          truncateGraphemes(paceNote, 58),
        ),
      ],
    ),

    // Two middle KPI cards with progress bars
    el('div', { display: 'flex', flexDirection: 'row', gap: 28, width: CONTENT_W }, [
      miniStatCard(
        palette,
        halfW,
        260,
        'Активных дней',
        formatNumberRu(stats.activeDays),
        palette.textPrimary,
        stats.activeDays / 365,
      ),
      miniStatCard(
        palette,
        halfW,
        260,
        'Макс. серия',
        `${formatNumberRu(stats.longestStreakDays)} дн.`,
        palette.accentSecondary,
        stats.longestStreakDays / 90,
      ),
    ]),

    // Mini 12-month skyline card
    el(
      'div',
      surfaceStyle(palette, {
        width: CONTENT_W,
        height: 304,
        paddingTop: 32,
        paddingBottom: 28,
        paddingLeft: 36,
        paddingRight: 36,
        justifyContent: 'space-between',
      }),
      [
        el(
          'div',
          {
            display: 'flex',
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            width: CONTENT_W - 72,
          },
          [
            el(
              'div',
              { display: 'flex', fontSize: 24, fontWeight: 600, color: palette.textSecondary },
              'РИТМ ПО МЕСЯЦАМ',
            ),
            el(
              'div',
              { display: 'flex', fontSize: 24, fontWeight: 600, color: palette.textPrimary },
              `${stats.dateRange.start} — ${stats.dateRange.end}`,
            ),
          ],
        ),
        el(
          'div',
          {
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'flex-end',
            justifyContent: 'space-between',
            width: CONTENT_W - 72,
            height: 196,
          },
          stats.monthlyDistribution.slice(0, 12).map((val, idx) => {
            const isPeak = val === maxMonth && val > 0;
            const barH = Math.max(12, Math.round((val / maxMonth) * 144));
            return el(
              'div',
              {
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'flex-end',
                width: 60,
                gap: 12,
              },
              [
                el('div', {
                  display: 'flex',
                  width: 48,
                  height: barH,
                  borderRadius: 8,
                  backgroundColor: isPeak ? palette.chartBarPeak : palette.chartBar,
                }),
                el(
                  'div',
                  {
                    display: 'flex',
                    fontSize: 22,
                    fontWeight: isPeak ? 700 : 600,
                    color: isPeak ? palette.accent : palette.textSecondary,
                  },
                  MONTH_NAMES_SINGLE[idx] ?? '',
                ),
              ],
            );
          }),
        ),
      ],
    ),

    // Bottom signature row
    el('div', { display: 'flex', flexDirection: 'row', gap: 28, width: CONTENT_W }, [
      el(
        'div',
        surfaceStyle(palette, {
          width: halfW,
          height: 192,
          borderRadius: 32,
          backgroundColor: palette.badgeBg,
          border: `2px solid ${palette.cardBorder}`,
          paddingTop: 28,
          paddingBottom: 28,
          paddingLeft: 32,
          paddingRight: 32,
          justifyContent: 'space-between',
        }),
        [
          el(
            'div',
            { display: 'flex', fontSize: 22, fontWeight: 700, color: palette.badgeText },
            'ПИКОВОЕ ВРЕМЯ',
          ),
          el(
            'div',
            {
              display: 'flex',
              fontSize: 32,
              fontWeight: 700,
              color: palette.textPrimary,
              maxWidth: halfW - 64,
              overflow: 'hidden',
            },
            truncateGraphemes(peakText, 24),
          ),
        ],
      ),
      el(
        'div',
        surfaceStyle(palette, {
          width: halfW,
          height: 192,
          borderRadius: 32,
          paddingTop: 28,
          paddingBottom: 28,
          paddingLeft: 32,
          paddingRight: 32,
          justifyContent: 'space-between',
        }),
        [
          el(
            'div',
            { display: 'flex', fontSize: 22, fontWeight: 700, color: palette.textSecondary },
            'ГЛАВНАЯ РЕАКЦИЯ',
          ),
          el(
            'div',
            {
              display: 'flex',
              alignItems: 'center',
              fontSize: 38,
              fontWeight: 700,
              color: palette.textPrimary,
              maxWidth: halfW - 64,
              overflow: 'hidden',
            },
            truncateGraphemes(emojiText, 18),
          ),
        ],
      ),
    ]),
  ]);
}

function buildCard02Heroes(stats: StatsPayload, palette: ThemePalette): SatoriElement {
  const isChannel = stats.chatType === 'channel';
  const kicker = isChannel ? 'Топ публикаций канала' : 'Главные герои чата';

  if (isChannel) {
    const posts = stats.topPosts.slice(0, 5);
    const items: SatoriChild[] =
      posts.length === 0
        ? [
            el(
              'div',
              surfaceStyle(palette, { width: CONTENT_W, padding: 44 }),
              el(
                'div',
                { display: 'flex', fontSize: 32, fontWeight: 600, color: palette.textSecondary },
                'Публикации с реакциями не найдены',
              ),
            ),
          ]
        : posts.map((post, idx) =>
            el(
              'div',
              surfaceStyle(
                palette,
                {
                  width: CONTENT_W,
                  height: 220,
                  borderRadius: 32,
                  paddingTop: 28,
                  paddingBottom: 28,
                  paddingLeft: 36,
                  paddingRight: 36,
                  justifyContent: 'space-between',
                },
                idx === 0,
              ),
              [
                el(
                  'div',
                  {
                    display: 'flex',
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    width: CONTENT_W - 72,
                  },
                  [
                    el(
                      'div',
                      { display: 'flex', fontSize: 26, fontWeight: 700, color: palette.accent },
                      `#${idx + 1}  •  ${post.date}`,
                    ),
                    el(
                      'div',
                      {
                        display: 'flex',
                        fontSize: 26,
                        fontWeight: 700,
                        color: palette.accentSecondary,
                      },
                      `❤ ${formatNumberRu(post.reactionsCount)}`,
                    ),
                  ],
                ),
                el(
                  'div',
                  {
                    display: 'flex',
                    fontSize: 28,
                    lineHeight: 1.38,
                    color: palette.textPrimary,
                    maxWidth: CONTENT_W - 72,
                    maxHeight: 118,
                    overflow: 'hidden',
                  },
                  truncateGraphemes(post.excerpt, 110),
                ),
              ],
            ),
          );

    return posterShell(palette, stats, 1, kicker, items);
  }

  const participants = stats.topParticipants.slice(0, 5);
  const maxCount = participants[0]?.count ?? 1;
  const colGap = 20;
  const colW = Math.floor((CONTENT_W - colGap * 2) / 3); // 304px

  const podiumSlots = [
    { rank: 2, p: participants[1], h: 336, isFirst: false },
    { rank: 1, p: participants[0], h: 408, isFirst: true },
    { rank: 3, p: participants[2], h: 300, isFirst: false },
  ];

  const podiumRow = el(
    'div',
    {
      display: 'flex',
      flexDirection: 'row',
      alignItems: 'flex-end',
      justifyContent: 'space-between',
      width: CONTENT_W,
      height: 432,
      gap: colGap,
    },
    podiumSlots.map((slot) => {
      if (!slot.p) {
        return el('div', { display: 'flex', width: colW, height: 10 });
      }
      return el(
        'div',
        surfaceStyle(
          palette,
          {
            width: colW,
            height: slot.h,
            borderRadius: 36,
            paddingTop: slot.isFirst ? 26 : 30,
            paddingBottom: 28,
            paddingLeft: 18,
            paddingRight: 18,
            alignItems: 'center',
            justifyContent: 'space-between',
          },
          slot.isFirst,
        ),
        [
          el(
            'div',
            {
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 10,
            },
            [
              slot.isFirst ? crownIcon(palette.accent, 52, 36) : null,
              el(
                'div',
                {
                  display: 'flex',
                  fontSize: 26,
                  fontWeight: 700,
                  color: slot.isFirst ? palette.accent : palette.textSecondary,
                },
                `#${slot.rank}`,
              ),
            ],
          ),
          el(
            'div',
            {
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 10,
              width: colW - 36,
            },
            [
              el(
                'div',
                {
                  display: 'flex',
                  fontSize: 44,
                  fontWeight: 700,
                  color: palette.textPrimary,
                },
                formatNumberRu(slot.p.count),
              ),
              el(
                'div',
                {
                  display: 'flex',
                  fontSize: 24,
                  fontWeight: 600,
                  color: slot.isFirst ? palette.accent : palette.accentSecondary,
                },
                `${slot.p.sharePct}%`,
              ),
              el(
                'div',
                {
                  display: 'flex',
                  fontSize: 25,
                  fontWeight: 600,
                  color: palette.textPrimary,
                  maxWidth: colW - 36,
                  overflow: 'hidden',
                },
                truncateGraphemes(slot.p.name, 16),
              ),
            ],
          ),
        ],
      );
    }),
  );

  const lowerRanks = participants.slice(3, 5).map((p, idx) => {
    const rank = idx + 4;
    const barW = CONTENT_W - 72;
    const fillW = Math.max(24, Math.round((p.count / maxCount) * barW));
    return el(
      'div',
      surfaceStyle(palette, {
        width: CONTENT_W,
        height: 172,
        borderRadius: 32,
        paddingTop: 30,
        paddingBottom: 30,
        paddingLeft: 36,
        paddingRight: 36,
        justifyContent: 'space-between',
      }),
      [
        el(
          'div',
          {
            display: 'flex',
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            width: barW,
          },
          [
            el(
              'div',
              {
                display: 'flex',
                fontSize: 30,
                fontWeight: 600,
                color: palette.textPrimary,
                maxWidth: barW - 240,
                overflow: 'hidden',
              },
              truncateGraphemes(`${rank}. ${p.name}`, 28),
            ),
            el(
              'div',
              { display: 'flex', fontSize: 28, fontWeight: 700, color: palette.accent },
              `${formatNumberRu(p.count)} (${p.sharePct}%)`,
            ),
          ],
        ),
        el(
          'div',
          {
            display: 'flex',
            width: barW,
            height: 20,
            borderRadius: 10,
            backgroundColor: palette.chartBar,
            overflow: 'hidden',
          },
          el('div', {
            display: 'flex',
            width: fillW,
            height: 20,
            borderRadius: 10,
            backgroundColor: palette.accentSecondary,
          }),
        ),
      ],
    );
  });

  const midnightCard = stats.midnightChampion
    ? el(
        'div',
        surfaceStyle(
          palette,
          {
            width: CONTENT_W,
            height: 236,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 32,
            paddingTop: 32,
            paddingBottom: 32,
            paddingLeft: 40,
            paddingRight: 40,
            marginTop: 8,
          },
          true,
        ),
        [
          moonSparkleIcon(palette.accent, palette.accentSecondary),
          el(
            'div',
            {
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              width: CONTENT_W - 200,
              overflow: 'hidden',
            },
            [
              el(
                'div',
                { display: 'flex', fontSize: 23, fontWeight: 700, color: palette.badgeText },
                'ГЛАВНЫЙ ПОЛУНОЧНИК (00:00–05:00)',
              ),
              el(
                'div',
                {
                  display: 'flex',
                  fontSize: 38,
                  fontWeight: 700,
                  color: palette.textPrimary,
                  maxWidth: CONTENT_W - 200,
                  overflow: 'hidden',
                },
                truncateGraphemes(stats.midnightChampion.name, 26),
              ),
              el(
                'div',
                { display: 'flex', fontSize: 28, fontWeight: 600, color: palette.accent },
                `${formatNumberRu(stats.midnightChampion.count)} ночных сообщений`,
              ),
            ],
          ),
        ],
      )
    : null;

  return posterShell(palette, stats, 1, kicker, [podiumRow, ...lowerRanks, midnightCard]);
}

function buildCard03Rhythm(stats: StatsPayload, palette: ThemePalette): SatoriElement {
  const halfW = (CONTENT_W - 28) / 2;
  const maxMonth = Math.max(1, ...stats.monthlyDistribution);
  const maxHour = Math.max(1, ...stats.hourlyDistribution);
  const innerBarW = CONTENT_W - 80;

  return posterShell(palette, stats, 2, 'Ритм и пиковое время', [
    // Top 2 KPI cards
    el('div', { display: 'flex', flexDirection: 'row', gap: 28, width: CONTENT_W }, [
      miniStatCard(
        palette,
        halfW,
        224,
        'Пиковый час',
        `${String(stats.peakHour).padStart(2, '0')}:00`,
        palette.accent,
      ),
      miniStatCard(
        palette,
        halfW,
        224,
        'Пиковый день',
        WEEKDAY_NAMES_FULL[stats.peakWeekday] ?? 'Понедельник',
        palette.accentSecondary,
      ),
    ]),

    // 12-Month bar chart
    el(
      'div',
      surfaceStyle(palette, {
        width: CONTENT_W,
        height: 556,
        borderRadius: 40,
        paddingTop: 36,
        paddingBottom: 34,
        paddingLeft: 40,
        paddingRight: 40,
        justifyContent: 'space-between',
      }),
      [
        el(
          'div',
          { display: 'flex', fontSize: 24, fontWeight: 700, color: palette.textSecondary },
          'АКТИВНОСТЬ ПО МЕСЯЦАМ 2026',
        ),
        el(
          'div',
          {
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'flex-end',
            justifyContent: 'space-between',
            width: innerBarW,
            height: 430,
          },
          stats.monthlyDistribution.slice(0, 12).map((val, idx) => {
            const isPeak = val === maxMonth && val > 0;
            const barH = Math.max(16, Math.round((val / maxMonth) * 324));
            return el(
              'div',
              {
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'flex-end',
                width: 64,
                gap: 12,
              },
              [
                isPeak
                  ? el(
                      'div',
                      { display: 'flex', fontSize: 22, fontWeight: 700, color: palette.accent },
                      String(val),
                    )
                  : null,
                el('div', {
                  display: 'flex',
                  width: 50,
                  height: barH,
                  borderRadius: 12,
                  background: isPeak
                    ? `linear-gradient(180deg, ${palette.chartBarPeak} 0%, ${palette.accentSecondary} 100%)`
                    : palette.chartBar,
                }),
                el(
                  'div',
                  {
                    display: 'flex',
                    fontSize: 24,
                    fontWeight: isPeak ? 700 : 600,
                    color: isPeak ? palette.textPrimary : palette.textSecondary,
                  },
                  MONTH_NAMES_SINGLE[idx] ?? '',
                ),
              ],
            );
          }),
        ),
      ],
    ),

    // 24-Hour circadian strip
    el(
      'div',
      surfaceStyle(palette, {
        width: CONTENT_W,
        height: 400,
        borderRadius: 40,
        paddingTop: 36,
        paddingBottom: 32,
        paddingLeft: 40,
        paddingRight: 40,
        justifyContent: 'space-between',
      }),
      [
        el(
          'div',
          { display: 'flex', fontSize: 24, fontWeight: 700, color: palette.textSecondary },
          'СУТОЧНЫЙ РИТМ (00:00 — 23:00)',
        ),
        el(
          'div',
          {
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'flex-end',
            justifyContent: 'space-between',
            width: innerBarW,
            height: 214,
          },
          stats.hourlyDistribution.slice(0, 24).map((val, hour) => {
            const isPeak = hour === stats.peakHour && val > 0;
            const isNight = hour < 5;
            const barH = Math.max(12, Math.round((val / maxHour) * 204));
            return el('div', {
              display: 'flex',
              width: 26,
              height: barH,
              borderRadius: 6,
              backgroundColor: isPeak
                ? palette.chartBarPeak
                : isNight
                  ? palette.accentSecondary
                  : palette.chartBar,
            });
          }),
        ),
        el(
          'div',
          {
            display: 'flex',
            flexDirection: 'row',
            justifyContent: 'space-between',
            width: innerBarW,
            fontSize: 22,
            fontWeight: 600,
            color: palette.textSecondary,
          },
          ['00:00', '06:00', '12:00', '18:00', '23:00'].map((tick) =>
            el('div', { display: 'flex' }, tick),
          ),
        ),
      ],
    ),
  ]);
}

function buildCard04Lexicon(stats: StatsPayload, palette: ThemePalette): SatoriElement {
  const emojis = stats.topEmojis.slice(0, 5);
  const words = stats.topWords.slice(0, 10);
  const top3 = words.slice(0, 3);
  const restWords = words.slice(3, 10);
  const maxWordCount = words[0]?.count ?? 1;

  const emojiGap = 20;
  const tileW =
    emojis.length > 0 ? Math.floor((CONTENT_W - emojiGap * (emojis.length - 1)) / emojis.length) : CONTENT_W;
  const chipGap = 20;
  const innerWordsW = CONTENT_W - 80;
  const chipW =
    top3.length > 0 ? Math.floor((innerWordsW - chipGap * (top3.length - 1)) / top3.length) : innerWordsW;

  return posterShell(palette, stats, 3, 'Слова и эмоции года', [
    el(
      'div',
      { display: 'flex', flexDirection: 'column', gap: 18, width: CONTENT_W },
      [
        el(
          'div',
          { display: 'flex', fontSize: 24, fontWeight: 700, color: palette.textSecondary },
          'ТОП-5 ЭМОДЗИ И РЕАКЦИЙ',
        ),
        emojis.length === 0
          ? el(
              'div',
              surfaceStyle(palette, { width: CONTENT_W, height: 220, padding: 40, justifyContent: 'center' }),
              el(
                'div',
                { display: 'flex', fontSize: 30, color: palette.textSecondary },
                'Реакции и эмодзи не найдены',
              ),
            )
          : el(
              'div',
              { display: 'flex', flexDirection: 'row', gap: emojiGap, width: CONTENT_W },
              emojis.map((em, idx) =>
                el(
                  'div',
                  surfaceStyle(
                    palette,
                    {
                      width: tileW,
                      height: 236,
                      borderRadius: 32,
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 24,
                    },
                    idx === 0,
                  ),
                  [
                    el('div', { display: 'flex', fontSize: 68 }, em.emoji),
                    el(
                      'div',
                      {
                        display: 'flex',
                        fontSize: 28,
                        fontWeight: 700,
                        color: idx === 0 ? palette.accent : palette.textSecondary,
                      },
                      formatNumberRu(em.count),
                    ),
                  ],
                ),
              ),
            ),
      ],
    ),

    // Top-10 Words Card
    el(
      'div',
      surfaceStyle(palette, {
        width: CONTENT_W,
        flexGrow: 1,
        borderRadius: 40,
        paddingTop: 36,
        paddingBottom: 34,
        paddingLeft: 40,
        paddingRight: 40,
        gap: 28,
      }),
      [
        el(
          'div',
          { display: 'flex', fontSize: 24, fontWeight: 700, color: palette.textSecondary },
          'ТОП-10 КЛЮЧЕВЫХ СЛОВ ГОДА',
        ),
        words.length === 0
          ? el(
              'div',
              { display: 'flex', fontSize: 30, color: palette.textSecondary },
              'Недостаточно текстовых сообщений',
            )
          : el(
              'div',
              { display: 'flex', flexDirection: 'column', gap: 32, width: innerWordsW },
              [
                // Top-3 Highlight Pills
                el(
                  'div',
                  { display: 'flex', flexDirection: 'row', gap: chipGap, width: innerWordsW },
                  top3.map((w, idx) =>
                    el(
                      'div',
                      surfaceStyle(
                        palette,
                        {
                          width: chipW,
                          height: 156,
                          borderRadius: 28,
                          paddingTop: 24,
                          paddingBottom: 24,
                          paddingLeft: 24,
                          paddingRight: 24,
                          justifyContent: 'space-between',
                        },
                        idx === 0,
                      ),
                      [
                        el(
                          'div',
                          {
                            display: 'flex',
                            fontSize: 22,
                            fontWeight: 700,
                            color: idx === 0 ? palette.accent : palette.accentSecondary,
                          },
                          `#${idx + 1} • ${formatNumberRu(w.count)}`,
                        ),
                        el(
                          'div',
                          {
                            display: 'flex',
                            fontSize: 32,
                            fontWeight: 700,
                            color: palette.textPrimary,
                            maxWidth: chipW - 48,
                            overflow: 'hidden',
                          },
                          truncateGraphemes(w.word, 14),
                        ),
                      ],
                    ),
                  ),
                ),

                // Ranks #4–#10 Ranked Bars
                el(
                  'div',
                  { display: 'flex', flexDirection: 'column', gap: 28, width: innerWordsW },
                  restWords.map((w, idx) => {
                    const rank = idx + 4;
                    const maxBarW = 340;
                    const fillW = Math.max(24, Math.round((w.count / maxWordCount) * maxBarW));
                    return el(
                      'div',
                      {
                        display: 'flex',
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        width: innerWordsW,
                      },
                      [
                        el(
                          'div',
                          {
                            display: 'flex',
                            width: 380,
                            fontSize: 30,
                            fontWeight: 600,
                            color: palette.textPrimary,
                            overflow: 'hidden',
                          },
                          truncateGraphemes(`${rank}. ${w.word}`, 20),
                        ),
                        el(
                          'div',
                          {
                            display: 'flex',
                            width: maxBarW,
                            height: 22,
                            borderRadius: 11,
                            backgroundColor: palette.chartBar,
                            overflow: 'hidden',
                          },
                          el('div', {
                            display: 'flex',
                            width: fillW,
                            height: 22,
                            borderRadius: 11,
                            backgroundColor: palette.accentSecondary,
                          }),
                        ),
                        el(
                          'div',
                          {
                            display: 'flex',
                            justifyContent: 'flex-end',
                            width: 116,
                            fontSize: 26,
                            fontWeight: 700,
                            color: palette.textSecondary,
                          },
                          formatNumberRu(w.count),
                        ),
                      ],
                    );
                  }),
                ),
              ],
            ),
      ],
    ),
  ]);
}

function buildCard05Quotes(stats: StatsPayload, palette: ThemePalette): SatoriElement {
  const quotes = stats.quotes.slice(0, 4);

  if (quotes.length === 0) {
    return posterShell(palette, stats, 4, 'Яркие цитаты 2026', [
      el(
        'div',
        surfaceStyle(palette, { width: CONTENT_W, padding: 48 }),
        el(
          'div',
          { display: 'flex', fontSize: 32, color: palette.textSecondary },
          'Подходящих текстовых цитат не найдено.',
        ),
      ),
    ]);
  }

  return posterShell(
    palette,
    stats,
    4,
    'Яркие цитаты 2026',
    quotes.map((quote, idx) =>
      el(
        'div',
        surfaceStyle(palette, {
          width: CONTENT_W,
          height: 280,
          flexDirection: 'row',
          paddingTop: 28,
          paddingBottom: 28,
          paddingLeft: 28,
          paddingRight: 36,
          gap: 24,
        }),
        [
          // Left vertical accent stripe
          el('div', {
            display: 'flex',
            width: 8,
            height: 220,
            borderRadius: 4,
            backgroundColor: idx % 2 === 0 ? palette.accent : palette.accentSecondary,
          }),
          el(
            'div',
            {
              display: 'flex',
              flexDirection: 'column',
              flexGrow: 1,
              gap: 10,
              width: CONTENT_W - 104,
              overflow: 'hidden',
            },
            [
              el(
                'div',
                {
                  display: 'flex',
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  width: CONTENT_W - 104,
                },
                [
                  el(
                    'div',
                    {
                      display: 'flex',
                      fontSize: 52,
                      fontWeight: 700,
                      lineHeight: 0.85,
                      color: palette.accent,
                    },
                    '«',
                  ),
                  el(
                    'div',
                    {
                      display: 'flex',
                      fontSize: 24,
                      fontWeight: 700,
                      color: palette.textSecondary,
                    },
                    `0${idx + 1}`,
                  ),
                ],
              ),
              el(
                'div',
                {
                  display: 'flex',
                  fontSize: 30,
                  lineHeight: 1.42,
                  color: palette.textPrimary,
                  maxWidth: CONTENT_W - 104,
                  maxHeight: 174,
                  overflow: 'hidden',
                },
                `${truncateGraphemes(quote, 148)}»`,
              ),
            ],
          ),
        ],
      ),
    ),
  );
}

function buildCard06AiPortrait(
  stats: StatsPayload,
  aiSummary: AiSummary,
  palette: ThemePalette,
): SatoriElement {
  const halfW = (CONTENT_W - 28) / 2;

  return posterShell(palette, stats, 5, 'AI-психопортрет 2026', [
    // Archetype spotlight
    el(
      'div',
      surfaceStyle(
        palette,
        {
          width: CONTENT_W,
          paddingTop: 40,
          paddingBottom: 42,
          paddingLeft: 44,
          paddingRight: 44,
          borderRadius: 44,
          gap: 20,
        },
        true,
      ),
      [
        el(
          'div',
          { display: 'flex', flexDirection: 'row', alignItems: 'center', gap: 16 },
          [
            sparkleIcon(palette.accent, 34),
            el(
              'div',
              { display: 'flex', fontSize: 24, fontWeight: 700, color: palette.badgeText },
              'АРХЕТИП ГОДА',
            ),
          ],
        ),
        el(
          'div',
          {
            display: 'flex',
            fontSize: 54,
            fontWeight: 700,
            lineHeight: 1.15,
            color: palette.accent,
            maxWidth: CONTENT_W - 88,
            overflow: 'hidden',
          },
          truncateGraphemes(aiSummary.archetype, 76),
        ),
      ],
    ),

    // Narrative summary card
    el(
      'div',
      surfaceStyle(palette, {
        width: CONTENT_W,
        flexGrow: 1,
        borderRadius: 40,
        paddingTop: 40,
        paddingBottom: 40,
        paddingLeft: 44,
        paddingRight: 44,
        gap: 22,
      }),
      [
        el(
          'div',
          { display: 'flex', fontSize: 24, fontWeight: 700, color: palette.textSecondary },
          'ХАРАКТЕР И АТМОСФЕРА ГОДА',
        ),
        el(
          'div',
          {
            display: 'flex',
            fontSize: 34,
            lineHeight: 1.48,
            color: palette.textPrimary,
            maxWidth: CONTENT_W - 88,
            overflow: 'hidden',
          },
          truncateGraphemes(aiSummary.summary, 440),
        ),
      ],
    ),

    // Compact pulse strip at bottom
    el('div', { display: 'flex', flexDirection: 'row', gap: 28, width: CONTENT_W }, [
      el(
        'div',
        surfaceStyle(palette, {
          width: halfW,
          height: 180,
          borderRadius: 32,
          paddingTop: 28,
          paddingBottom: 28,
          paddingLeft: 32,
          paddingRight: 32,
          justifyContent: 'space-between',
        }),
        [
          el(
            'div',
            { display: 'flex', fontSize: 22, fontWeight: 700, color: palette.textSecondary },
            'СЛОВО ГОДА',
          ),
          el(
            'div',
            { display: 'flex', fontSize: 38, fontWeight: 700, color: palette.accent },
            truncateGraphemes(stats.topWords[0]?.word ?? 'итоги', 16),
          ),
        ],
      ),
      el(
        'div',
        surfaceStyle(palette, {
          width: halfW,
          height: 180,
          borderRadius: 32,
          paddingTop: 28,
          paddingBottom: 28,
          paddingLeft: 32,
          paddingRight: 32,
          justifyContent: 'space-between',
        }),
        [
          el(
            'div',
            { display: 'flex', fontSize: 22, fontWeight: 700, color: palette.textSecondary },
            'МАКС. СЕРИЯ',
          ),
          el(
            'div',
            { display: 'flex', fontSize: 38, fontWeight: 700, color: palette.accentSecondary },
            `${formatNumberRu(stats.longestStreakDays)} дн. подряд`,
          ),
        ],
      ),
    ]),
  ]);
}

function buildCard07AiNominations(
  stats: StatsPayload,
  aiSummary: AiSummary,
  palette: ThemePalette,
): SatoriElement {
  const nominations = aiSummary.nominations.slice(0, 3);

  return posterShell(palette, stats, 6, 'Номинации и прожарка 2026', [
    ...nominations.map((nom, idx) =>
      el(
        'div',
        surfaceStyle(
          palette,
          {
            width: CONTENT_W,
            flexDirection: 'row',
            paddingTop: 28,
            paddingBottom: 28,
            paddingLeft: 28,
            paddingRight: 36,
            gap: 24,
          },
          idx === 0,
        ),
        [
          el('div', {
            display: 'flex',
            width: 8,
            borderRadius: 4,
            backgroundColor: idx === 0 ? palette.accent : palette.accentSecondary,
          }),
          el(
            'div',
            {
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              width: CONTENT_W - 104,
              overflow: 'hidden',
            },
            [
              el(
                'div',
                {
                  display: 'flex',
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  width: CONTENT_W - 104,
                },
                [
                  el(
                    'div',
                    {
                      display: 'flex',
                      fontSize: 23,
                      fontWeight: 700,
                      color: idx === 0 ? palette.accent : palette.accentSecondary,
                    },
                    truncateGraphemes(nom.title.toUpperCase(), 44),
                  ),
                  idx === 0 ? crownIcon(palette.accent, 36, 26) : null,
                ],
              ),
              el(
                'div',
                {
                  display: 'flex',
                  fontSize: 36,
                  fontWeight: 700,
                  color: palette.textPrimary,
                  maxWidth: CONTENT_W - 104,
                  overflow: 'hidden',
                },
                truncateGraphemes(nom.winner, 46),
              ),
              el(
                'div',
                {
                  display: 'flex',
                  fontSize: 26,
                  lineHeight: 1.38,
                  color: palette.textSecondary,
                  maxWidth: CONTENT_W - 104,
                  overflow: 'hidden',
                },
                truncateGraphemes(nom.reason, 136),
              ),
            ],
          ),
        ],
      ),
    ),

    // Roast card at bottom
    el(
      'div',
      surfaceStyle(palette, {
        width: CONTENT_W,
        backgroundColor: palette.badgeBg,
        border: `3px solid ${palette.accentSecondary}`,
        borderRadius: 40,
        paddingTop: 32,
        paddingBottom: 34,
        paddingLeft: 40,
        paddingRight: 40,
        gap: 16,
        marginTop: 6,
      }),
      [
        el(
          'div',
          { display: 'flex', fontSize: 25, fontWeight: 700, color: palette.accent },
          '🔥 ПРОЖАРКА ГОДА',
        ),
        el(
          'div',
          {
            display: 'flex',
            fontSize: 29,
            lineHeight: 1.42,
            color: palette.textPrimary,
            maxWidth: CONTENT_W - 80,
            overflow: 'hidden',
          },
          truncateGraphemes(aiSummary.roast, 260),
        ),
      ],
    ),
  ]);
}

function injectBackdropIntoSvg(svg: string, backdropFragment: string): string {
  const openTagEnd = svg.indexOf('>');
  if (openTagEnd === -1) {
    return svg;
  }
  return `${svg.slice(0, openTagEnd + 1)}${backdropFragment}${svg.slice(openTagEnd + 1)}`;
}

async function renderElementToPng(element: SatoriElement, palette: ThemePalette): Promise<Buffer> {
  const fonts = loadLocalFonts();
  const rawSvg = await satori(element, {
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
    fonts,
    loadAdditionalAsset: async (languageCode, segment) => {
      if (languageCode === 'emoji') {
        return buildEmojiDataUri(segment);
      }
      return '';
    },
  });

  const composedSvg = injectBackdropIntoSvg(rawSvg, buildPosterBackdropSvgFragment(palette));

  const resvg = new Resvg(composedSvg, {
    fitTo: {
      mode: 'width',
      value: CARD_WIDTH,
    },
  });

  return Buffer.from(resvg.render().asPng());
}

export async function renderRecapCards(
  stats: StatsPayload,
  aiSummary: AiSummary,
  theme: CardTheme,
): Promise<RenderedCard[]> {
  const palette = THEME_PALETTES[theme];

  const elements: Array<{ filename: string; element: SatoriElement }> = [
    { filename: CARD_FILENAMES[0], element: buildCard01Overview(stats, palette) },
    { filename: CARD_FILENAMES[1], element: buildCard02Heroes(stats, palette) },
    { filename: CARD_FILENAMES[2], element: buildCard03Rhythm(stats, palette) },
    { filename: CARD_FILENAMES[3], element: buildCard04Lexicon(stats, palette) },
    { filename: CARD_FILENAMES[4], element: buildCard05Quotes(stats, palette) },
    { filename: CARD_FILENAMES[5], element: buildCard06AiPortrait(stats, aiSummary, palette) },
    { filename: CARD_FILENAMES[6], element: buildCard07AiNominations(stats, aiSummary, palette) },
  ];

  const results: RenderedCard[] = [];
  for (const item of elements) {
    const png = await renderElementToPng(item.element, palette);
    results.push({ filename: item.filename, png });
  }

  return results;
}
