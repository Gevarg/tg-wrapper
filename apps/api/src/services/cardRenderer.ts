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

function el(
  type: 'div' | 'span',
  style: SatoriStyle,
  children?: SatoriChild | SatoriChild[],
): SatoriElement {
  const normalizedChildren = Array.isArray(children)
    ? children.filter((c): c is SatoriElement | string | number => c !== null && c !== undefined && c !== false)
    : children;

  const node = {
    type,
    key: null,
    props: {
      style,
      children:
        Array.isArray(normalizedChildren) && normalizedChildren.length === 1
          ? normalizedChildren[0]
          : normalizedChildren,
    },
  };

  return node as unknown as SatoriElement;
}

const GRAPHEME_SEGMENTER = new Intl.Segmenter('ru', { granularity: 'grapheme' });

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

const WEEKDAY_NAMES_FULL = [
  'Понедельник',
  'Вторник',
  'Среда',
  'Четверг',
  'Пятница',
  'Суббота',
  'Воскресенье',
] as const;

const MONTH_NAMES_SHORT = [
  'Янв',
  'Фев',
  'Мар',
  'Апр',
  'Май',
  'Июн',
  'Июл',
  'Авг',
  'Сен',
  'Окт',
  'Ноя',
  'Дек',
] as const;

interface ThemePalette {
  background: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  accent: string;
  accentSecondary: string;
  accentTextOnFill: string;
  barTrack: string;
}

const THEME_PALETTES: Record<CardTheme, ThemePalette> = {
  dark_neon: {
    background: 'linear-gradient(160deg, #070B14 0%, #0F172A 52%, #131B2E 100%)',
    surface: 'rgba(15, 23, 42, 0.90)',
    surfaceAlt: 'rgba(30, 41, 59, 0.78)',
    border: 'rgba(56, 189, 248, 0.36)',
    textPrimary: '#F8FAFC',
    textSecondary: '#94A3B8',
    accent: '#38BDF8',
    accentSecondary: '#A855F7',
    accentTextOnFill: '#082F49',
    barTrack: 'rgba(148, 163, 184, 0.18)',
  },
  office_minimal: {
    background: '#F8FAFC',
    surface: '#FFFFFF',
    surfaceAlt: '#F1F5F9',
    border: '#CBD5E1',
    textPrimary: '#0F172A',
    textSecondary: '#475569',
    accent: '#2563EB',
    accentSecondary: '#0EA5E9',
    accentTextOnFill: '#FFFFFF',
    barTrack: '#E2E8F0',
  },
  new_year_gradient: {
    background: 'linear-gradient(155deg, #0B2E26 0%, #14493B 50%, #09211B 100%)',
    surface: 'rgba(7, 29, 24, 0.72)',
    surfaceAlt: 'rgba(18, 66, 54, 0.72)',
    border: 'rgba(252, 211, 77, 0.38)',
    textPrimary: '#FFFDF7',
    textSecondary: '#C7E0D7',
    accent: '#FCD34D',
    accentSecondary: '#FB7185',
    accentTextOnFill: '#09211B',
    barTrack: 'rgba(255, 253, 247, 0.18)',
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

const BADGE_COLORS = [
  '#2563EB',
  '#7C3AED',
  '#DB2777',
  '#EA580C',
  '#059669',
  '#0891B2',
] as const;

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

function cardShell(
  palette: ThemePalette,
  stepLabel: string,
  sectionTitle: string,
  chatTitle: string,
  body: SatoriChild[],
): SatoriElement {
  return el(
    'div',
    {
      display: 'flex',
      flexDirection: 'column',
      width: CARD_WIDTH,
      height: CARD_HEIGHT,
      background: palette.background,
      color: palette.textPrimary,
      fontFamily: 'Inter',
      padding: 72,
      boxSizing: 'border-box',
    },
    [
      el(
        'div',
        {
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          width: 936,
          height: 1776,
          overflow: 'hidden',
        },
        [
          el(
            'div',
            {
              display: 'flex',
              flexDirection: 'column',
              gap: 18,
              width: 936,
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
                  width: 936,
                },
                [
                  el(
                    'div',
                    {
                      display: 'flex',
                      backgroundColor: palette.surfaceAlt,
                      border: `2px solid ${palette.border}`,
                      borderRadius: 999,
                      paddingTop: 10,
                      paddingBottom: 10,
                      paddingLeft: 24,
                      paddingRight: 24,
                      fontSize: 24,
                      fontWeight: 600,
                      color: palette.accent,
                    },
                    sectionTitle,
                  ),
                  el(
                    'div',
                    {
                      display: 'flex',
                      fontSize: 24,
                      fontWeight: 600,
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
                  fontSize: 34,
                  fontWeight: 600,
                  color: palette.textSecondary,
                  maxWidth: 936,
                  overflow: 'hidden',
                },
                truncateGraphemes(chatTitle, 44),
              ),
            ],
          ),
          el(
            'div',
            {
              display: 'flex',
              flexDirection: 'column',
              flexGrow: 1,
              justifyContent: 'center',
              gap: 28,
              width: 936,
              overflow: 'hidden',
              paddingTop: 24,
              paddingBottom: 24,
            },
            body,
          ),
          el(
            'div',
            {
              display: 'flex',
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
              width: 936,
              borderTop: `2px solid ${palette.border}`,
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
                'tg-wrapped-2026.online • Итоги 2026',
              ),
              el(
                'div',
                {
                  display: 'flex',
                  fontSize: 24,
                  fontWeight: 700,
                  color: palette.accent,
                },
                'HD EDITION',
              ),
            ],
          ),
        ],
      ),
    ],
  );
}

function metricBox(
  palette: ThemePalette,
  label: string,
  value: string,
  sublabel?: string,
): SatoriElement {
  return el(
    'div',
    {
      display: 'flex',
      flexDirection: 'column',
      gap: 10,
      backgroundColor: palette.surface,
      border: `2px solid ${palette.border}`,
      borderRadius: 28,
      paddingTop: 28,
      paddingBottom: 28,
      paddingLeft: 34,
      paddingRight: 34,
      width: 936,
      overflow: 'hidden',
    },
    [
      el(
        'div',
        {
          display: 'flex',
          fontSize: 26,
          fontWeight: 600,
          color: palette.textSecondary,
          maxWidth: 868,
          overflow: 'hidden',
        },
        label,
      ),
      el(
        'div',
        {
          display: 'flex',
          fontSize: 72,
          fontWeight: 700,
          color: palette.textPrimary,
          maxWidth: 868,
          overflow: 'hidden',
        },
        value,
      ),
      sublabel
        ? el(
            'div',
            {
              display: 'flex',
              fontSize: 24,
              fontWeight: 400,
              color: palette.accent,
              maxWidth: 868,
              overflow: 'hidden',
            },
            truncateGraphemes(sublabel, 52),
          )
        : null,
    ],
  );
}

function buildCard01Overview(stats: StatsPayload, palette: ThemePalette): SatoriElement {
  const periodBadge =
    stats.period === '2026'
      ? `Период: ${stats.dateRange.start} — ${stats.dateRange.end}`
      : `Весь доступный период (${stats.dateRange.start} — ${stats.dateRange.end})`;

  const chatTypeLabel = stats.chatType === 'channel' ? 'Telegram-канал' : 'Групповой чат';

  return cardShell(palette, '01 / 07', 'ОБЗОР ГОДА', stats.chatTitle, [
    el(
      'div',
      {
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
        width: 936,
        overflow: 'hidden',
      },
      [
        el(
          'div',
          {
            display: 'flex',
            fontSize: 64,
            fontWeight: 700,
            lineHeight: 1.12,
            color: palette.textPrimary,
            maxWidth: 936,
            overflow: 'hidden',
          },
          truncateGraphemes(stats.chatTitle, 38),
        ),
        el(
          'div',
          {
            display: 'flex',
            fontSize: 28,
            fontWeight: 600,
            color: palette.accent,
            maxWidth: 936,
            overflow: 'hidden',
          },
          `${chatTypeLabel} • ${periodBadge}`,
        ),
      ],
    ),
    metricBox(
      palette,
      stats.chatType === 'channel' ? 'Опубликовано постов' : 'Отправлено сообщений',
      formatNumberRu(stats.totalMessages),
      `За 2026 год: ${formatNumberRu(stats.messagesIn2026Count)}`,
    ),
    metricBox(
      palette,
      'Активных дней',
      formatNumberRu(stats.activeDays),
      `Самая длинная серия: ${formatNumberRu(stats.longestStreakDays)} дн. подряд`,
    ),
    stats.fallbackNotice
      ? el(
          'div',
          {
            display: 'flex',
            backgroundColor: palette.surfaceAlt,
            border: `2px solid ${palette.border}`,
            borderRadius: 24,
            padding: 26,
            fontSize: 24,
            fontWeight: 400,
            lineHeight: 1.38,
            color: palette.textSecondary,
            width: 936,
            maxWidth: 936,
            overflow: 'hidden',
          },
          truncateGraphemes(stats.fallbackNotice, 130),
        )
      : metricBox(
          palette,
          'Пик года',
          `${String(stats.peakHour).padStart(2, '0')}:00`,
          `Самый активный день — ${WEEKDAY_NAMES_FULL[stats.peakWeekday] ?? 'Понедельник'}`,
        ),
  ]);
}

function buildCard02Heroes(stats: StatsPayload, palette: ThemePalette): SatoriElement {
  if (stats.chatType === 'channel') {
    const topPosts = stats.topPosts.slice(0, 4);
    const maxReactions = Math.max(1, ...topPosts.map((p) => p.reactionsCount));

    return cardShell(palette, '02 / 07', 'ГЛАВНЫЕ ПОСТЫ', stats.chatTitle, [
      el(
        'div',
        {
          display: 'flex',
          flexDirection: 'row',
          gap: 20,
          width: 936,
        },
        [
          el(
            'div',
            {
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              flexGrow: 1,
              backgroundColor: palette.surface,
              border: `2px solid ${palette.border}`,
              borderRadius: 24,
              padding: 26,
              width: 458,
              overflow: 'hidden',
            },
            [
              el('div', { display: 'flex', fontSize: 22, color: palette.textSecondary }, 'Постов в день'),
              el(
                'div',
                { display: 'flex', fontSize: 52, fontWeight: 700, color: palette.accent },
                stats.averagePostsPerActiveDay.toFixed(1),
              ),
            ],
          ),
          el(
            'div',
            {
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              flexGrow: 1,
              backgroundColor: palette.surface,
              border: `2px solid ${palette.border}`,
              borderRadius: 24,
              padding: 26,
              width: 458,
              overflow: 'hidden',
            },
            [
              el('div', { display: 'flex', fontSize: 22, color: palette.textSecondary }, 'Реакций / пост'),
              el(
                'div',
                { display: 'flex', fontSize: 52, fontWeight: 700, color: palette.accentSecondary },
                stats.averageReactionsPerPost.toFixed(1),
              ),
            ],
          ),
        ],
      ),
      ...topPosts.map((post, idx) => {
        const barWidth = Math.max(48, Math.round((post.reactionsCount / maxReactions) * 860));
        return el(
          'div',
          {
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            backgroundColor: palette.surface,
            border: `2px solid ${palette.border}`,
            borderRadius: 24,
            padding: 24,
            width: 936,
            overflow: 'hidden',
          },
          [
            el(
              'div',
              {
                display: 'flex',
                flexDirection: 'row',
                justifyContent: 'space-between',
                width: 888,
              },
              [
                el(
                  'div',
                  { display: 'flex', fontSize: 24, fontWeight: 700, color: palette.accent },
                  `#${idx + 1} • ${post.date}`,
                ),
                el(
                  'div',
                  { display: 'flex', fontSize: 24, fontWeight: 700, color: palette.textPrimary },
                  `${formatNumberRu(post.reactionsCount)} реакций`,
                ),
              ],
            ),
            el(
              'div',
              {
                display: 'flex',
                fontSize: 25,
                lineHeight: 1.32,
                color: palette.textPrimary,
                maxWidth: 888,
                overflow: 'hidden',
              },
              truncateGraphemes(post.excerpt || 'Пост с медиа без текстового описания', 78),
            ),
            el(
              'div',
              {
                display: 'flex',
                width: 888,
                height: 10,
                backgroundColor: palette.barTrack,
                borderRadius: 999,
                overflow: 'hidden',
              },
              [
                el('div', {
                  display: 'flex',
                  width: barWidth,
                  height: 10,
                  backgroundColor: palette.accent,
                  borderRadius: 999,
                }),
              ],
            ),
          ],
        );
      }),
    ]);
  }

  const participants = stats.topParticipants.slice(0, 5);
  const maxCount = Math.max(1, ...participants.map((p) => p.count));

  return cardShell(palette, '02 / 07', 'ГЕРОИ ЧАТА', stats.chatTitle, [
    ...participants.map((participant, idx) => {
      const barWidth = Math.max(60, Math.round((participant.count / maxCount) * 868));
      return el(
        'div',
        {
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
          backgroundColor: palette.surface,
          border: `2px solid ${palette.border}`,
          borderRadius: 24,
          paddingTop: 20,
          paddingBottom: 20,
          paddingLeft: 28,
          paddingRight: 28,
          width: 936,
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
              width: 880,
              gap: 16,
            },
            [
              el(
                'div',
                {
                  display: 'flex',
                  fontSize: 28,
                  fontWeight: 700,
                  color: palette.textPrimary,
                  maxWidth: 620,
                  overflow: 'hidden',
                },
                `${idx + 1}. ${truncateGraphemes(participant.name, 28)}`,
              ),
              el(
                'div',
                {
                  display: 'flex',
                  fontSize: 24,
                  fontWeight: 600,
                  color: palette.accent,
                },
                `${formatNumberRu(participant.count)} (${participant.sharePct.toFixed(1)}%)`,
              ),
            ],
          ),
          el(
            'div',
            {
              display: 'flex',
              width: 880,
              height: 12,
              backgroundColor: palette.barTrack,
              borderRadius: 999,
              overflow: 'hidden',
            },
            [
              el('div', {
                display: 'flex',
                width: barWidth,
                height: 12,
                backgroundColor: idx === 0 ? palette.accent : palette.accentSecondary,
                borderRadius: 999,
              }),
            ],
          ),
        ],
      );
    }),
    stats.midnightChampion
      ? el(
          'div',
          {
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            backgroundColor: palette.surfaceAlt,
            border: `2px solid ${palette.border}`,
            borderRadius: 24,
            padding: 26,
            width: 936,
            overflow: 'hidden',
          },
          [
            el(
              'div',
              { display: 'flex', fontSize: 22, fontWeight: 600, color: palette.accent },
              '🌙 Главный полуночник (00:00–05:00)',
            ),
            el(
              'div',
              {
                display: 'flex',
                fontSize: 32,
                fontWeight: 700,
                color: palette.textPrimary,
                maxWidth: 884,
                overflow: 'hidden',
              },
              `${truncateGraphemes(stats.midnightChampion.name, 30)} — ${formatNumberRu(stats.midnightChampion.count)} сообщ.`,
            ),
          ],
        )
      : null,
  ]);
}

function buildCard03Rhythm(stats: StatsPayload, palette: ThemePalette): SatoriElement {
  const maxMonth = Math.max(1, ...stats.monthlyDistribution);
  const maxHour = Math.max(1, ...stats.hourlyDistribution);

  return cardShell(palette, '03 / 07', 'РИТМ АКТИВНОСТИ', stats.chatTitle, [
    el(
      'div',
      {
        display: 'flex',
        flexDirection: 'row',
        gap: 20,
        width: 936,
      },
      [
        el(
          'div',
          {
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            backgroundColor: palette.surface,
            border: `2px solid ${palette.border}`,
            borderRadius: 24,
            padding: 28,
            width: 458,
            overflow: 'hidden',
          },
          [
            el('div', { display: 'flex', fontSize: 22, color: palette.textSecondary }, 'Пиковый час'),
            el(
              'div',
              { display: 'flex', fontSize: 56, fontWeight: 700, color: palette.accent },
              `${String(stats.peakHour).padStart(2, '0')}:00`,
            ),
          ],
        ),
        el(
          'div',
          {
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            backgroundColor: palette.surface,
            border: `2px solid ${palette.border}`,
            borderRadius: 24,
            padding: 28,
            width: 458,
            overflow: 'hidden',
          },
          [
            el('div', { display: 'flex', fontSize: 22, color: palette.textSecondary }, 'День недели'),
            el(
              'div',
              { display: 'flex', fontSize: 42, fontWeight: 700, color: palette.textPrimary },
              WEEKDAY_NAMES_FULL[stats.peakWeekday] ?? 'Понедельник',
            ),
          ],
        ),
      ],
    ),
    el(
      'div',
      {
        display: 'flex',
        flexDirection: 'column',
        gap: 20,
        backgroundColor: palette.surface,
        border: `2px solid ${palette.border}`,
        borderRadius: 28,
        padding: 32,
        width: 936,
        overflow: 'hidden',
      },
      [
        el(
          'div',
          { display: 'flex', fontSize: 26, fontWeight: 700, color: palette.textPrimary },
          'Динамика по месяцам',
        ),
        el(
          'div',
          {
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'flex-end',
            justifyContent: 'space-between',
            width: 872,
            height: 360,
          },
          stats.monthlyDistribution.map((value, monthIdx) => {
            const barHeight = value === 0 ? 12 : Math.max(24, Math.round((value / maxMonth) * 270));
            return el(
              'div',
              {
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'flex-end',
                gap: 10,
                width: 60,
                height: 360,
              },
              [
                el('div', {
                  display: 'flex',
                  width: 36,
                  height: barHeight,
                  backgroundColor: value === maxMonth && value > 0 ? palette.accent : palette.accentSecondary,
                  borderRadius: 10,
                }),
                el(
                  'div',
                  { display: 'flex', fontSize: 18, fontWeight: 600, color: palette.textSecondary },
                  MONTH_NAMES_SHORT[monthIdx] ?? '',
                ),
              ],
            );
          }),
        ),
      ],
    ),
    el(
      'div',
      {
        display: 'flex',
        flexDirection: 'column',
        gap: 18,
        backgroundColor: palette.surface,
        border: `2px solid ${palette.border}`,
        borderRadius: 28,
        padding: 32,
        width: 936,
        overflow: 'hidden',
      },
      [
        el(
          'div',
          { display: 'flex', fontSize: 26, fontWeight: 700, color: palette.textPrimary },
          'Активность по часам (00–23)',
        ),
        el(
          'div',
          {
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'flex-end',
            justifyContent: 'space-between',
            width: 872,
            height: 190,
          },
          stats.hourlyDistribution.map((value, hour) => {
            const barHeight = value === 0 ? 8 : Math.max(16, Math.round((value / maxHour) * 140));
            return el(
              'div',
              {
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'flex-end',
                gap: 8,
                width: 28,
                height: 190,
              },
              [
                el('div', {
                  display: 'flex',
                  width: 20,
                  height: barHeight,
                  backgroundColor: hour === stats.peakHour ? palette.accent : palette.barTrack,
                  borderRadius: 6,
                }),
                el(
                  'div',
                  { display: 'flex', fontSize: 14, color: palette.textSecondary },
                  hour % 3 === 0 ? String(hour).padStart(2, '0') : ' ',
                ),
              ],
            );
          }),
        ),
      ],
    ),
  ]);
}

function buildCard04Lexicon(stats: StatsPayload, palette: ThemePalette): SatoriElement {
  const words = stats.topWords.slice(0, 10);
  const maxWordCount = Math.max(1, ...words.map((w) => w.count));
  const emojis = stats.topEmojis.slice(0, 5);

  return cardShell(palette, '04 / 07', 'ЛЕКСИКОН И ЭМОДЗИ', stats.chatTitle, [
    el(
      'div',
      {
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
        backgroundColor: palette.surface,
        border: `2px solid ${palette.border}`,
        borderRadius: 28,
        padding: 30,
        width: 936,
        overflow: 'hidden',
      },
      [
        el(
          'div',
          { display: 'flex', fontSize: 28, fontWeight: 700, color: palette.textPrimary },
          'Топ-10 слов года',
        ),
        ...(words.length > 0
          ? words.map((item, idx) => {
              const barWidth = Math.max(40, Math.round((item.count / maxWordCount) * 440));
              return el(
                'div',
                {
                  display: 'flex',
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  width: 876,
                  gap: 16,
                },
                [
                  el(
                    'div',
                    {
                      display: 'flex',
                      fontSize: 25,
                      fontWeight: 600,
                      color: palette.textPrimary,
                      width: 290,
                      maxWidth: 290,
                      overflow: 'hidden',
                    },
                    `${idx + 1}. ${truncateGraphemes(item.word, 18)}`,
                  ),
                  el(
                    'div',
                    {
                      display: 'flex',
                      width: 440,
                      height: 14,
                      backgroundColor: palette.barTrack,
                      borderRadius: 999,
                      overflow: 'hidden',
                    },
                    [
                      el('div', {
                        display: 'flex',
                        width: barWidth,
                        height: 14,
                        backgroundColor: idx < 3 ? palette.accent : palette.accentSecondary,
                        borderRadius: 999,
                      }),
                    ],
                  ),
                  el(
                    'div',
                    {
                      display: 'flex',
                      justifyContent: 'flex-end',
                      fontSize: 23,
                      fontWeight: 600,
                      color: palette.textSecondary,
                      width: 110,
                    },
                    formatNumberRu(item.count),
                  ),
                ],
              );
            })
          : [
              el(
                'div',
                { display: 'flex', fontSize: 24, color: palette.textSecondary },
                'Недостаточно текстовых слов для рейтинга.',
              ),
            ]),
      ],
    ),
    el(
      'div',
      {
        display: 'flex',
        flexDirection: 'column',
        gap: 18,
        backgroundColor: palette.surface,
        border: `2px solid ${palette.border}`,
        borderRadius: 28,
        padding: 30,
        width: 936,
        overflow: 'hidden',
      },
      [
        el(
          'div',
          { display: 'flex', fontSize: 28, fontWeight: 700, color: palette.textPrimary },
          'Топ-5 эмодзи и реакций',
        ),
        el(
          'div',
          {
            display: 'flex',
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 16,
            width: 876,
          },
          emojis.length > 0
            ? emojis.map((emojiItem) =>
                el(
                  'div',
                  {
                    display: 'flex',
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 14,
                    backgroundColor: palette.surfaceAlt,
                    border: `2px solid ${palette.border}`,
                    borderRadius: 20,
                    paddingTop: 16,
                    paddingBottom: 16,
                    paddingLeft: 22,
                    paddingRight: 22,
                  },
                  [
                    el('div', { display: 'flex', fontSize: 40 }, emojiItem.emoji),
                    el(
                      'div',
                      { display: 'flex', fontSize: 28, fontWeight: 700, color: palette.accent },
                      formatNumberRu(emojiItem.count),
                    ),
                  ],
                ),
              )
            : [
                el(
                  'div',
                  { display: 'flex', fontSize: 24, color: palette.textSecondary },
                  'Реакции и эмодзи в экспорте не найдены.',
                ),
              ],
        ),
      ],
    ),
  ]);
}

function buildCard05Quotes(stats: StatsPayload, palette: ThemePalette): SatoriElement {
  const quotes = stats.quotes.slice(0, 5);

  return cardShell(palette, '05 / 07', 'ЦИТАТЫ ГОДА', stats.chatTitle, [
    el(
      'div',
      {
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        width: 936,
      },
      [
        el(
          'div',
          { display: 'flex', fontSize: 52, fontWeight: 700, color: palette.textPrimary },
          'Фразы, которые запомнились',
        ),
        el(
          'div',
          { display: 'flex', fontSize: 24, color: palette.textSecondary },
          'Обезличенная подборка коротких реплик из истории переписки',
        ),
      ],
    ),
    ...(quotes.length > 0
      ? quotes.map((quote) =>
          el(
            'div',
            {
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              backgroundColor: palette.surface,
              border: `2px solid ${palette.border}`,
              borderLeft: `8px solid ${palette.accent}`,
              borderRadius: 22,
              paddingTop: 22,
              paddingBottom: 22,
              paddingLeft: 28,
              paddingRight: 28,
              width: 936,
              overflow: 'hidden',
            },
            [
              el(
                'div',
                {
                  display: 'flex',
                  fontSize: 27,
                  lineHeight: 1.38,
                  fontWeight: 600,
                  color: palette.textPrimary,
                  maxWidth: 872,
                  overflow: 'hidden',
                },
                `«${truncateGraphemes(quote, 118)}»`,
              ),
            ],
          ),
        )
      : [
          el(
            'div',
            {
              display: 'flex',
              backgroundColor: palette.surface,
              border: `2px solid ${palette.border}`,
              borderRadius: 24,
              padding: 36,
              fontSize: 28,
              color: palette.textSecondary,
              width: 936,
            },
            'В этом экспорте текстовые цитаты отсутствуют — статистика собрана по числам и реакциям.',
          ),
        ]),
  ]);
}

function buildCard06AiPortrait(
  stats: StatsPayload,
  aiSummary: AiSummary,
  palette: ThemePalette,
): SatoriElement {
  return cardShell(palette, '06 / 07', 'AI-ПСИХОПОРТРЕТ', stats.chatTitle, [
    el(
      'div',
      {
        display: 'flex',
        flexDirection: 'column',
        gap: 16,
        backgroundColor: palette.surfaceAlt,
        border: `2px solid ${palette.accent}`,
        borderRadius: 30,
        padding: 36,
        width: 936,
        overflow: 'hidden',
      },
      [
        el(
          'div',
          { display: 'flex', fontSize: 24, fontWeight: 700, color: palette.accent },
          'Психопортрет года 2026',
        ),
        el(
          'div',
          {
            display: 'flex',
            fontSize: 54,
            fontWeight: 700,
            lineHeight: 1.15,
            color: palette.textPrimary,
            maxWidth: 864,
            overflow: 'hidden',
          },
          truncateGraphemes(aiSummary.archetype, 64),
        ),
      ],
    ),
    el(
      'div',
      {
        display: 'flex',
        flexDirection: 'column',
        gap: 18,
        backgroundColor: palette.surface,
        border: `2px solid ${palette.border}`,
        borderRadius: 30,
        padding: 38,
        width: 936,
        overflow: 'hidden',
      },
      [
        el(
          'div',
          { display: 'flex', fontSize: 24, fontWeight: 600, color: palette.textSecondary },
          'Диагноз редакции',
        ),
        el(
          'div',
          {
            display: 'flex',
            fontSize: 33,
            lineHeight: 1.46,
            fontWeight: 400,
            color: palette.textPrimary,
            maxWidth: 860,
            overflow: 'hidden',
          },
          truncateGraphemes(aiSummary.summary, 380),
        ),
      ],
    ),
    el(
      'div',
      {
        display: 'flex',
        flexDirection: 'row',
        gap: 20,
        width: 936,
      },
      [
        el(
          'div',
          {
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            backgroundColor: palette.surface,
            border: `2px solid ${palette.border}`,
            borderRadius: 24,
            padding: 26,
            width: 458,
            overflow: 'hidden',
          },
          [
            el('div', { display: 'flex', fontSize: 22, color: palette.textSecondary }, 'Ключевое слово'),
            el(
              'div',
              {
                display: 'flex',
                fontSize: 36,
                fontWeight: 700,
                color: palette.accent,
                maxWidth: 406,
                overflow: 'hidden',
              },
              truncateGraphemes(stats.topWords[0]?.word ?? 'общение', 20),
            ),
          ],
        ),
        el(
          'div',
          {
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            backgroundColor: palette.surface,
            border: `2px solid ${palette.border}`,
            borderRadius: 24,
            padding: 26,
            width: 458,
            overflow: 'hidden',
          },
          [
            el('div', { display: 'flex', fontSize: 22, color: palette.textSecondary }, 'Серия без пауз'),
            el(
              'div',
              { display: 'flex', fontSize: 36, fontWeight: 700, color: palette.accentSecondary },
              `${formatNumberRu(stats.longestStreakDays)} дн.`,
            ),
          ],
        ),
      ],
    ),
  ]);
}

function buildCard07AiNominations(
  stats: StatsPayload,
  aiSummary: AiSummary,
  palette: ThemePalette,
): SatoriElement {
  const nominations = aiSummary.nominations.slice(0, 4);

  return cardShell(palette, '07 / 07', 'НОМИНАЦИИ И ПРОЖАРКА 2026', stats.chatTitle, [
    ...nominations.map((nom, idx) =>
      el(
        'div',
        {
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          backgroundColor: palette.surface,
          border: `2px solid ${palette.border}`,
          borderRadius: 24,
          paddingTop: 22,
          paddingBottom: 22,
          paddingLeft: 28,
          paddingRight: 28,
          width: 936,
          overflow: 'hidden',
        },
        [
          el(
            'div',
            {
              display: 'flex',
              fontSize: 22,
              fontWeight: 700,
              color: palette.accent,
              maxWidth: 880,
              overflow: 'hidden',
            },
            `🏆 ${idx + 1}. ${truncateGraphemes(nom.title, 48)}`,
          ),
          el(
            'div',
            {
              display: 'flex',
              fontSize: 32,
              fontWeight: 700,
              color: palette.textPrimary,
              maxWidth: 880,
              overflow: 'hidden',
            },
            truncateGraphemes(nom.winner, 44),
          ),
          el(
            'div',
            {
              display: 'flex',
              fontSize: 24,
              lineHeight: 1.32,
              color: palette.textSecondary,
              maxWidth: 880,
              overflow: 'hidden',
            },
            truncateGraphemes(nom.reason, 120),
          ),
        ],
      ),
    ),
    el(
      'div',
      {
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        backgroundColor: palette.surfaceAlt,
        border: `2px solid ${palette.accentSecondary}`,
        borderRadius: 26,
        padding: 28,
        width: 936,
        overflow: 'hidden',
      },
      [
        el(
          'div',
          { display: 'flex', fontSize: 24, fontWeight: 700, color: palette.accent },
          '🔥 Прожарка года',
        ),
        el(
          'div',
          {
            display: 'flex',
            fontSize: 27,
            lineHeight: 1.38,
            color: palette.textPrimary,
            maxWidth: 880,
            overflow: 'hidden',
          },
          truncateGraphemes(aiSummary.roast, 240),
        ),
      ],
    ),
  ]);
}

async function renderElementToPng(element: SatoriElement): Promise<Buffer> {
  const fonts = loadLocalFonts();
  const svg = await satori(element, {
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

  const resvg = new Resvg(svg, {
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
    const png = await renderElementToPng(item.element);
    results.push({ filename: item.filename, png });
  }

  return results;
}
