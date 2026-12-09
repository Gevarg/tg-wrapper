import { z } from 'zod';

const GRAPHEME_SEGMENTER = new Intl.Segmenter('ru', { granularity: 'grapheme' });

export function countGraphemes(text: string): number {
  let count = 0;
  const iterator = GRAPHEME_SEGMENTER.segment(text)[Symbol.iterator]();
  while (!iterator.next().done) {
    count += 1;
  }
  return count;
}

export function graphemeString(minGraphemes: number, maxGraphemes: number) {
  const maxUtf16Length = Math.max(maxGraphemes * 20, maxGraphemes);
  return z
    .string()
    .max(maxUtf16Length, `Превышена максимальная длина строки (${maxGraphemes} графем)`)
    .refine(
      (value) => {
        const len = countGraphemes(value);
        return len >= minGraphemes && len <= maxGraphemes;
      },
      {
        message: `Длина строки должна быть от ${minGraphemes} до ${maxGraphemes} графем`,
      },
    );
}

export const CardThemeSchema = z.enum([
  'dark_neon',
  'office_minimal',
  'new_year_gradient',
]);
export type CardTheme = z.infer<typeof CardThemeSchema>;

export const ChatTypeSchema = z.enum(['channel', 'group_chat']);
export type ChatType = z.infer<typeof ChatTypeSchema>;

export const RecapPeriodSchema = z.enum(['2026', 'all_time']);
export type RecapPeriod = z.infer<typeof RecapPeriodSchema>;

export const ParticipantStatSchema = z.object({
  name: graphemeString(1, 60),
  count: z.number().int().min(1),
  sharePct: z.number().min(0).max(100),
});
export type ParticipantStat = z.infer<typeof ParticipantStatSchema>;

export const PostStatSchema = z.object({
  excerpt: graphemeString(0, 100),
  reactionsCount: z.number().int().min(0),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});
export type PostStat = z.infer<typeof PostStatSchema>;

export const EmojiStatSchema = z.object({
  emoji: graphemeString(1, 10),
  count: z.number().int().min(1),
});
export type EmojiStat = z.infer<typeof EmojiStatSchema>;

export const WordStatSchema = z.object({
  word: graphemeString(1, 60),
  count: z.number().int().min(1),
});
export type WordStat = z.infer<typeof WordStatSchema>;

export const StatsPayloadSchema = z.object({
  version: z.literal(1),
  chatTitle: graphemeString(1, 80),
  chatType: ChatTypeSchema,
  period: RecapPeriodSchema,
  fallbackNotice: graphemeString(0, 200).nullable(),
  messagesIn2026Count: z.number().int().min(0),
  dateRange: z.object({
    start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    end: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  }),
  totalMessages: z.number().int().min(0),
  activeDays: z.number().int().min(0),
  longestStreakDays: z.number().int().min(0),
  peakHour: z.number().int().min(0).max(23),
  peakWeekday: z.number().int().min(0).max(6),
  hourlyDistribution: z.array(z.number().int().min(0)).length(24),
  weekdayDistribution: z.array(z.number().int().min(0)).length(7),
  monthlyDistribution: z.array(z.number().int().min(0)).length(12),
  topParticipants: z.array(ParticipantStatSchema).max(5),
  midnightChampion: z
    .object({
      name: graphemeString(1, 60),
      count: z.number().int().min(1),
    })
    .nullable(),
  topPosts: z.array(PostStatSchema).max(5),
  averagePostsPerActiveDay: z.number().min(0),
  averageReactionsPerPost: z.number().min(0),
  topEmojis: z.array(EmojiStatSchema).max(5),
  topWords: z.array(WordStatSchema).max(10),
  quotes: z.array(graphemeString(1, 140)).max(20),
});

export type StatsPayload = z.infer<typeof StatsPayloadSchema>;
