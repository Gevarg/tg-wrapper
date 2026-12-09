import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseTelegramExport } from '../apps/web/src/parser/telegramParser';
import { isStopWord } from '../apps/web/src/parser/stopwords';
import { StatsPayloadSchema } from '../apps/api/src/schemas/stats';
import { buildDeterministicFallbackAiSummary } from '../apps/api/src/services/proxyApiAi';

const fixturesDir = resolve(process.cwd(), 'fixtures');
const UNPAIRED_SURROGATE_RE =
  /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?:[^\uD800-\uDBFF]|^)[\uDC00-\uDFFF]/;
const GRAPHEME_SEGMENTER = new Intl.Segmenter('ru', { granularity: 'grapheme' });

function countGraphemes(value: string): number {
  let count = 0;
  for (const part of GRAPHEME_SEGMENTER.segment(value)) {
    if (part.segment.length > 0) {
      count += 1;
    }
  }
  return count;
}

function collectAllStrings(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') {
    out.push(value);
  } else if (Array.isArray(value)) {
    for (const item of value) {
      collectAllStrings(item, out);
    }
  } else if (value && typeof value === 'object') {
    for (const v of Object.values(value)) {
      collectAllStrings(v, out);
    }
  }
  return out;
}

function assertNoUnpairedSurrogates(payload: unknown): void {
  const strings = collectAllStrings(payload);
  for (const s of strings) {
    expect(
      UNPAIRED_SURROGATE_RE.test(s),
      `Unpaired UTF-16 surrogate detected in string: ${JSON.stringify(s)}`,
    ).toBe(false);
  }
}

describe('Telegram export parser — Project #13 (real SUT)', () => {
  it('parses golden channel-sample.json: polymorphic text, service filtering, RU stop-words, reactions, and schema', () => {
    const rawChannel: unknown = JSON.parse(
      readFileSync(resolve(fixturesDir, 'channel-sample.json'), 'utf8'),
    );

    const stats = parseTelegramExport(rawChannel);
    const validated = StatsPayloadSchema.parse(stats);

    expect(validated.chatType).toBe('channel');
    expect(validated.period).toBe('2026');
    expect(validated.fallbackNotice).toBeNull();
    // 26 total items in fixture, 2 are type='service' -> 24 active messages
    expect(validated.messagesIn2026Count).toBe(24);
    expect(validated.totalMessages).toBe(24);
    expect(validated.midnightChampion).toBeNull();

    // Top posts sorted descending by reactionsCount; polymorphic text extracted cleanly
    expect(validated.topPosts.length).toBe(5);
    for (let i = 1; i < validated.topPosts.length; i += 1) {
      expect(validated.topPosts[i - 1].reactionsCount).toBeGreaterThanOrEqual(
        validated.topPosts[i].reactionsCount,
      );
    }
    const postExcerpts = validated.topPosts.map((p) => p.excerpt).join(' ');
    expect(postExcerpts).toContain('релиз');

    // Polymorphic text tokens ('аналитика', 'метрики', 'релиз') appear in topWords; stop-words excluded
    expect(validated.topWords.length).toBeGreaterThan(0);
    expect(validated.topWords.length).toBeLessThanOrEqual(10);
    for (const w of validated.topWords) {
      expect(isStopWord(w.word)).toBe(false);
      expect(w.word.length).toBeGreaterThanOrEqual(3);
    }
    const wordsList = validated.topWords.map((w) => w.word);
    expect(wordsList).toContain('аналитика');

    // custom_emoji without .emoji and paid reactions must not produce invalid empty emojis
    expect(validated.topEmojis.length).toBeGreaterThan(0);
    expect(validated.topEmojis.length).toBeLessThanOrEqual(5);
    for (const e of validated.topEmojis) {
      expect(e.emoji.trim().length).toBeGreaterThan(0);
      expect(e.count).toBeGreaterThan(0);
    }

    assertNoUnpairedSurrogates(validated);
  });

  it('parses golden group-chat-sample.json: service skip, null author fallback, midnight champion, streak, emoji & >60-char nickname truncation', () => {
    const rawGroup: unknown = JSON.parse(
      readFileSync(resolve(fixturesDir, 'group-chat-sample.json'), 'utf8'),
    );

    const stats = parseTelegramExport(rawGroup);
    const validated = StatsPayloadSchema.parse(stats);

    expect(validated.chatType).toBe('group_chat');
    expect(validated.period).toBe('2026');
    expect(validated.fallbackNotice).toBeNull();
    // 30 items in fixture, 2 service -> 28 active messages
    expect(validated.messagesIn2026Count).toBe(28);
    expect(validated.totalMessages).toBe(28);

    // from: null fallback
    const participantNames = validated.topParticipants.map((p) => p.name);
    expect(participantNames).toContain('Удалённый аккаунт');

    // Longest streak >= 5 days (2026-11-10..2026-11-14)
    expect(validated.longestStreakDays).toBeGreaterThanOrEqual(5);

    // Midnight champion 00:00..05:00
    expect(validated.midnightChampion).not.toBeNull();
    expect(validated.midnightChampion?.count).toBe(4);
    expect(validated.midnightChampion?.name).toContain('Алексей');

    // Top emojis include sticker_emoji and in-text / reaction emojis
    const emojis = validated.topEmojis.map((e) => e.emoji);
    expect(emojis).toContain('🔥');
    expect(emojis.length).toBeLessThanOrEqual(5);

    // >60-char nickname truncated cleanly with '…' and <= 60 graphemes
    const truncatedEkaterina = participantNames.find((n) => n.startsWith('Екатерина'));
    expect(truncatedEkaterina).toBeDefined();
    expect(truncatedEkaterina!.endsWith('…')).toBe(true);
    expect(countGraphemes(truncatedEkaterina!)).toBeLessThanOrEqual(60);

    // Every participant name <= 60 graphemes
    for (const p of validated.topParticipants) {
      expect(countGraphemes(p.name)).toBeLessThanOrEqual(60);
    }

    assertNoUnpairedSurrogates(validated);
  });

  it('truncates >60-char nicknames with ZWJ emoji sequences at boundary without unpaired UTF-16 surrogates', () => {
    const emojiHeavyName = `${'А'.repeat(58)}👨‍👩‍👧‍👦🚀🔥ДлинныйХвост`;
    const messages = Array.from({ length: 20 }, (_, i) => ({
      id: i + 1,
      type: 'message',
      date: `2026-05-${String((i % 20) + 1).padStart(2, '0')}T12:00:00`,
      from: emojiHeavyName,
      from_id: 'user_emoji_boundary',
      text: `Тестовое сообщение номер ${i + 1} про деплой и аналитику`,
    }));

    const stats = parseTelegramExport({
      name: `Супер длинный заголовок чата ${'🚀'.repeat(45)}`,
      type: 'private_supergroup',
      messages,
    });
    const validated = StatsPayloadSchema.parse(stats);

    const name = validated.topParticipants[0]?.name ?? '';
    expect(name.endsWith('…')).toBe(true);
    expect(countGraphemes(name)).toBeLessThanOrEqual(60);
    expect(countGraphemes(validated.chatTitle)).toBeLessThanOrEqual(80);
    assertNoUnpairedSurrogates(validated);
  });

  it('falls back to all_time period with fallbackNotice when 2026 has < 20 messages', () => {
    const messages2026 = Array.from({ length: 5 }, (_, i) => ({
      id: i + 1,
      type: 'message',
      date: `2026-01-0${i + 1}T11:00:00`,
      from: 'Анна',
      from_id: 'u1',
      text: `Январский отчёт 2026 день ${i + 1}`,
    }));
    const messagesOlder = Array.from({ length: 18 }, (_, i) => ({
      id: 100 + i,
      type: 'message',
      date: `2024-06-${String(i + 1).padStart(2, '0')}T15:00:00`,
      from: 'Борис',
      from_id: 'u2',
      text: `Архивный пост за прошлый год ${i + 1}`,
    }));

    const stats = parseTelegramExport({
      name: 'Архивный чат',
      type: 'private_group',
      messages: [...messagesOlder, ...messages2026],
    });
    const validated = StatsPayloadSchema.parse(stats);

    expect(validated.period).toBe('all_time');
    expect(validated.messagesIn2026Count).toBe(5);
    expect(validated.totalMessages).toBe(23);
    expect(validated.fallbackNotice).not.toBeNull();
    expect(validated.fallbackNotice).toContain('20');
  });

  it('handles empty 0-message exports (and service-only exports) without NaN', () => {
    const emptyStats = parseTelegramExport({
      name: 'Пустой чат',
      type: 'private_group',
      messages: [],
    });
    const serviceOnlyStats = parseTelegramExport({
      name: 'Только события',
      type: 'public_channel',
      messages: [
        {
          id: 1,
          type: 'service',
          date: '2026-02-01T10:00:00',
          action: 'create_channel',
          text: '',
        },
      ],
    });

    for (const stats of [emptyStats, serviceOnlyStats]) {
      const validated = StatsPayloadSchema.parse(stats);
      expect(validated.totalMessages).toBe(0);
      expect(validated.activeDays).toBe(0);
      expect(validated.longestStreakDays).toBe(0);
      expect(validated.averagePostsPerActiveDay).toBe(0);
      expect(validated.averageReactionsPerPost).toBe(0);
      expect(Number.isNaN(validated.peakHour)).toBe(false);
      expect(Number.isNaN(validated.peakWeekday)).toBe(false);
      expect(validated.dateRange).toEqual({ start: '2026-01-01', end: '2026-01-01' });
    }
  });

  it('stress-tests 50,000 synthetic messages in < 3000 ms without errors', () => {
    const authors = ['Алексей', 'Екатерина', 'Дмитрий', 'Елена', 'Максим', 'Ольга'];
    const messages = Array.from({ length: 50_000 }, (_, i) => {
      const month = String((i % 12) + 1).padStart(2, '0');
      const day = String((i % 28) + 1).padStart(2, '0');
      const hour = String(i % 24).padStart(2, '0');
      const author = authors[i % authors.length] ?? 'Алексей';

      return {
        id: i + 1,
        type: 'message',
        date: `2026-${month}-${day}T${hour}:15:00`,
        from: author,
        from_id: `user_${i % authors.length}`,
        text:
          i % 5 === 0
            ? [
                { type: 'bold', text: 'Релиз ' },
                `аналитика метрики команда проект задача #${i % 100} 🚀`,
              ]
            : `Рабочий созвон по продукту, статистика и отчёт №${i % 250} 🔥`,
        reactions: i % 10 === 0 ? [{ type: 'emoji', count: 3, emoji: '👍' }] : undefined,
      };
    });

    const rawExport = {
      name: 'Нагрузочный чат 50К',
      type: 'private_supergroup',
      messages,
    };

    const startedAt = performance.now();
    const stats = parseTelegramExport(rawExport);
    const elapsedMs = performance.now() - startedAt;

    const validated = StatsPayloadSchema.parse(stats);
    expect(validated.totalMessages).toBe(50_000);
    expect(validated.period).toBe('2026');
    expect(elapsedMs).toBeLessThan(3000);
  });

  it('distinguishes exact 19 vs 20 messages in 2026 boundary for all_time fallback vs 2026 period', () => {
    const makeMsg = (id: number, year: number) => ({
      id,
      type: 'message',
      date: `${year}-05-${String((id % 28) + 1).padStart(2, '0')}T12:00:00`,
      from: 'Тест',
      from_id: 'u1',
      text: `Сообщение ${id} для проверки порога двадцать`,
    });

    const stats19 = parseTelegramExport({
      name: 'Boundary19',
      type: 'private_group',
      messages: [
        ...Array.from({ length: 19 }, (_, i) => makeMsg(i + 1, 2026)),
        ...Array.from({ length: 5 }, (_, i) => makeMsg(100 + i, 2025)),
      ],
    });
    expect(stats19.period).toBe('all_time');
    expect(stats19.messagesIn2026Count).toBe(19);
    expect(stats19.totalMessages).toBe(24);
    expect(stats19.fallbackNotice).not.toBeNull();

    const stats20 = parseTelegramExport({
      name: 'Boundary20',
      type: 'private_group',
      messages: [
        ...Array.from({ length: 20 }, (_, i) => makeMsg(i + 1, 2026)),
        ...Array.from({ length: 5 }, (_, i) => makeMsg(100 + i, 2025)),
      ],
    });
    expect(stats20.period).toBe('2026');
    expect(stats20.messagesIn2026Count).toBe(20);
    expect(stats20.totalMessages).toBe(20);
    expect(stats20.fallbackNotice).toBeNull();
  });

  it('validates grapheme-truncated ZWJ-emoji chatTitle, nicknames, quotes, and fallback AI summary against backend Zod schemas', () => {
    const zwjStats = parseTelegramExport({
      name: '👨‍👩‍👧‍👦'.repeat(85),
      type: 'private_supergroup',
      messages: Array.from({ length: 20 }, (_, i) => ({
        id: i + 1,
        type: 'message',
        date: `2026-03-${String(i + 1).padStart(2, '0')}T02:10:00`,
        from: '👨‍👩‍👧‍👦'.repeat(65),
        from_id: 'u_zwj',
        text: `${'👨‍👩‍👧‍👦'.repeat(145)} слово аналитика`,
        reactions: [{ type: 'emoji', emoji: '👨‍👩‍👧‍👦', count: 2 }],
      })),
    });

    const validated = StatsPayloadSchema.parse(zwjStats);
    const fallbackAi = buildDeterministicFallbackAiSummary(validated);
    expect(fallbackAi.archetype.length).toBeGreaterThan(0);
    assertNoUnpairedSurrogates(validated);
  });
});
