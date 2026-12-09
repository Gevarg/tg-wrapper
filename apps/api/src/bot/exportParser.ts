import { StatsPayloadSchema, type ChatType, type RecapPeriod, type StatsPayload } from '../schemas/stats.js';

interface RawReaction {
  type?: unknown;
  emoji?: unknown;
  count?: unknown;
}

interface RawMessage {
  type?: unknown;
  date?: unknown;
  date_unixtime?: unknown;
  from?: unknown;
  from_id?: unknown;
  actor?: unknown;
  text?: unknown;
  sticker_emoji?: unknown;
  reactions?: unknown;
}

interface ParsedDateInfo {
  year: string;
  dayStr: string;
  epochDay: number;
  monthIndex: number;
  weekday: number;
  hour: number;
}

const GRAPHEME_SEGMENTER = new Intl.Segmenter('ru', { granularity: 'grapheme' });
const EXTENDED_PICTOGRAPHIC_RE = /\p{Extended_Pictographic}/u;
const WORD_TOKEN_RE = /[\p{L}\p{N}-]{3,}/gu;
const HAS_LETTER_RE = /\p{L}/u;

const BOT_STOPWORDS = new Set([
  'это', 'как', 'так', 'вот', 'уже', 'или', 'для', 'что', 'кто', 'все', 'всё', 'она', 'они',
  'его', 'них', 'при', 'без', 'над', 'под', 'про', 'нет', 'да', 'если', 'быть', 'есть', 'был',
  'была', 'были', 'будет', 'будут', 'можно', 'нужно', 'надо', 'тоже', 'только', 'очень',
  'когда', 'где', 'пока', 'потом', 'теперь', 'здесь', 'туда', 'сюда', 'меня', 'тебя', 'себя',
  'вас', 'нас', 'вам', 'нам', 'ему', 'ним', 'мой', 'твой', 'свой', 'наш', 'ваш', 'этот',
  'эта', 'эти', 'того', 'этом', 'потому', 'конечно', 'просто', 'вообще', 'короче', 'типа',
  'спасибо', 'пожалуйста', 'привет', 'давай', 'давайте', 'http', 'https', 'www', 'com',
]);

function sanitizeSurrogates(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < input.length ? input.charCodeAt(i + 1) : 0;
      if (next >= 0xdc00 && next <= 0xdfff) {
        out += input[i] + input[i + 1];
        i += 1;
      }
      continue;
    }
    if (code >= 0xdc00 && code <= 0xdfff) continue;
    out += input[i];
  }
  return out;
}

function truncateGraphemes(text: string, maxGraphemes: number): string {
  const clean = sanitizeSurrogates(text.trim());
  const parts: string[] = [];
  for (const part of GRAPHEME_SEGMENTER.segment(clean)) {
    parts.push(part.segment);
    if (parts.length > maxGraphemes) break;
  }
  if (parts.length <= maxGraphemes) return clean;
  if (maxGraphemes <= 1) return '…';
  return `${parts.slice(0, maxGraphemes - 1).join('')}…`;
}

function extractMessageText(rawText: unknown): string {
  if (typeof rawText === 'string') return sanitizeSurrogates(rawText);
  if (!Array.isArray(rawText)) return '';
  let acc = '';
  for (const item of rawText) {
    if (typeof item === 'string') acc += item;
    else if (item && typeof item === 'object' && 'text' in item) {
      const val = (item as { text?: unknown }).text;
      if (typeof val === 'string') acc += val;
    }
  }
  return sanitizeSurrogates(acc);
}

function parseDateInfo(msg: RawMessage): ParsedDateInfo | null {
  if (typeof msg.date === 'string' && msg.date.length >= 16) {
    const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2})/.exec(msg.date);
    if (match) {
      const y = Number(match[1]);
      const m = Number(match[2]);
      const d = Number(match[3]);
      const hour = Number(match[4]);
      if (m >= 1 && m <= 12 && d >= 1 && d <= 31 && hour >= 0 && hour <= 23) {
        const utc = new Date(Date.UTC(y, m - 1, d));
        return {
          year: match[1] ?? '2026',
          dayStr: `${match[1]}-${match[2]}-${match[3]}`,
          epochDay: Math.floor(utc.getTime() / 86_400_000),
          monthIndex: m - 1,
          weekday: (utc.getUTCDay() + 6) % 7,
          hour,
        };
      }
    }
  }

  if (typeof msg.date_unixtime === 'string' || typeof msg.date_unixtime === 'number') {
    const ts = Number(msg.date_unixtime);
    if (Number.isFinite(ts) && ts > 0) {
      const dt = new Date((ts + 10_800) * 1000);
      const y = dt.getUTCFullYear();
      const m = dt.getUTCMonth() + 1;
      const d = dt.getUTCDate();
      return {
        year: String(y),
        dayStr: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
        epochDay: Math.floor(Date.UTC(y, m - 1, d) / 86_400_000),
        monthIndex: m - 1,
        weekday: (dt.getUTCDay() + 6) % 7,
        hour: dt.getUTCHours(),
      };
    }
  }

  return null;
}

function computeLongestStreak(epochDays: Set<number>): number {
  if (epochDays.size === 0) return 0;
  const sorted = Array.from(epochDays).sort((a, b) => a - b);
  let best = 1;
  let cur = 1;
  for (let i = 1; i < sorted.length; i += 1) {
    if (sorted[i] === sorted[i - 1]! + 1) {
      cur += 1;
      if (cur > best) best = cur;
    } else {
      cur = 1;
    }
  }
  return best;
}

function detectChatType(rawObj: Record<string, unknown>, items: RawMessage[]): ChatType {
  const rawType = typeof rawObj.type === 'string' ? rawObj.type.toLowerCase() : '';
  if (rawType.includes('channel')) return 'channel';
  if (rawType.includes('group')) return 'group_chat';

  const authors = new Set<string>();
  for (const m of items) {
    if (typeof m.from === 'string' && m.from.trim()) authors.add(m.from.trim());
    if (authors.size > 1) return 'group_chat';
  }
  return 'channel';
}

/** Parses Telegram Desktop result.json strictly in memory into validated StatsPayload. */
export function parseTelegramExportForBot(raw: unknown): StatsPayload {
  if (!raw || typeof raw !== 'object' || !Array.isArray((raw as { messages?: unknown }).messages)) {
    throw new Error('Файл не похож на экспорт Telegram Desktop (отсутствует массив messages).');
  }

  const root = raw as Record<string, unknown>;
  const rawTitle =
    typeof root.name === 'string' && root.name.trim() ? root.name.trim() : 'Telegram-чат';
  const chatTitle = truncateGraphemes(rawTitle, 80);

  const regular: Array<{ msg: RawMessage; dateInfo: ParsedDateInfo }> = [];
  for (const entry of root.messages as RawMessage[]) {
    if (!entry || typeof entry !== 'object') continue;
    if (typeof entry.type === 'string' && entry.type !== 'message') continue;
    const dateInfo = parseDateInfo(entry);
    if (dateInfo) regular.push({ msg: entry, dateInfo });
  }

  if (regular.length === 0) {
    throw new Error('В файле не найдено обычных сообщений с корректной датой.');
  }

  const chatType = detectChatType(root, regular.map((item) => item.msg));
  const messages2026 = regular.filter((item) => item.dateInfo.year === '2026');
  const period: RecapPeriod = messages2026.length >= 20 ? '2026' : 'all_time';
  const active = period === '2026' ? messages2026 : regular;
  const fallbackNotice =
    period === 'all_time'
      ? `За 2026 год найдено ${messages2026.length} сообщ. — собрана статистика за весь период.`
      : null;

  const activeDays = new Set<number>();
  const hourlyDistribution = new Array<number>(24).fill(0);
  const weekdayDistribution = new Array<number>(7).fill(0);
  const monthlyDistribution = new Array<number>(12).fill(0);
  const participants = new Map<string, { name: string; count: number; midnight: number }>();
  const emojiCounts = new Map<string, number>();
  const wordCounts = new Map<string, number>();
  const posts: Array<{ excerpt: string; reactionsCount: number; date: string }> = [];
  const quotes: string[] = [];
  const seenQuotes = new Set<string>();

  let minDay = '';
  let maxDay = '';
  let totalReactions = 0;

  for (const { msg, dateInfo } of active) {
    activeDays.add(dateInfo.epochDay);
    hourlyDistribution[dateInfo.hour] = (hourlyDistribution[dateInfo.hour] ?? 0) + 1;
    weekdayDistribution[dateInfo.weekday] = (weekdayDistribution[dateInfo.weekday] ?? 0) + 1;
    monthlyDistribution[dateInfo.monthIndex] = (monthlyDistribution[dateInfo.monthIndex] ?? 0) + 1;

    if (!minDay || dateInfo.dayStr < minDay) minDay = dateInfo.dayStr;
    if (!maxDay || dateInfo.dayStr > maxDay) maxDay = dateInfo.dayStr;

    const rawAuthor = typeof msg.from === 'string' && msg.from.trim() ? msg.from.trim() : 'Участник';
    const authorName = truncateGraphemes(rawAuthor, 60);
    const authorKey = typeof msg.from_id === 'string' && msg.from_id ? msg.from_id : authorName;

    if (chatType === 'group_chat') {
      const prev = participants.get(authorKey) ?? { name: authorName, count: 0, midnight: 0 };
      prev.count += 1;
      if (dateInfo.hour < 5) prev.midnight += 1;
      participants.set(authorKey, prev);
    }

    let msgReactions = 0;
    if (Array.isArray(msg.reactions)) {
      for (const item of msg.reactions as RawReaction[]) {
        if (!item || typeof item !== 'object') continue;
        const count = typeof item.count === 'number' && item.count > 0 ? Math.trunc(item.count) : 1;
        msgReactions += count;
        if (typeof item.emoji === 'string' && item.emoji.trim()) {
          const em = truncateGraphemes(item.emoji.trim(), 10);
          emojiCounts.set(em, (emojiCounts.get(em) ?? 0) + count);
        }
      }
    }
    totalReactions += msgReactions;

    if (typeof msg.sticker_emoji === 'string' && msg.sticker_emoji.trim()) {
      const em = truncateGraphemes(msg.sticker_emoji.trim(), 10);
      emojiCounts.set(em, (emojiCounts.get(em) ?? 0) + 1);
    }

    const text = extractMessageText(msg.text).trim();
    if (text) {
      for (const seg of GRAPHEME_SEGMENTER.segment(text)) {
        if (EXTENDED_PICTOGRAPHIC_RE.test(seg.segment)) {
          const em = truncateGraphemes(seg.segment, 10);
          emojiCounts.set(em, (emojiCounts.get(em) ?? 0) + 1);
        }
      }

      const cleaned = text.replace(/https?:\/\/\S+|t\.me\/\S+|@[a-zA-Z0-9_]+/gi, ' ');
      for (const match of cleaned.toLowerCase().matchAll(WORD_TOKEN_RE)) {
        const word = match[0].replace(/^-+|-+$/g, '');
        const norm = word.replace(/ё/g, 'е');
        if (word.length >= 3 && HAS_LETTER_RE.test(word) && !BOT_STOPWORDS.has(norm)) {
          wordCounts.set(truncateGraphemes(word, 60), (wordCounts.get(truncateGraphemes(word, 60)) ?? 0) + 1);
        }
      }

      const compact = sanitizeSurrogates(cleaned.replace(/\s+/g, ' ').trim());
      if (compact.length >= 16 && compact.length <= 135 && quotes.length < 15 && !seenQuotes.has(compact)) {
        seenQuotes.add(compact);
        quotes.push(truncateGraphemes(compact, 140));
      }

      if (chatType === 'channel') {
        posts.push({
          excerpt: truncateGraphemes(text.replace(/\s+/g, ' '), 100),
          reactionsCount: msgReactions,
          date: dateInfo.dayStr,
        });
      }
    }
  }

  const peakHour = hourlyDistribution.indexOf(Math.max(...hourlyDistribution));
  const peakWeekday = weekdayDistribution.indexOf(Math.max(...weekdayDistribution));
  const topParticipants = Array.from(participants.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 5)
    .map((p) => ({
      name: p.name,
      count: p.count,
      sharePct: Math.round((p.count / active.length) * 1000) / 10,
    }));

  const midnightLeader = Array.from(participants.values())
    .filter((p) => p.midnight > 0)
    .sort((a, b) => b.midnight - a.midnight)[0];

  return StatsPayloadSchema.parse({
    version: 1,
    chatTitle,
    chatType,
    period,
    fallbackNotice,
    messagesIn2026Count: messages2026.length,
    dateRange: { start: minDay, end: maxDay },
    totalMessages: active.length,
    activeDays: activeDays.size,
    longestStreakDays: computeLongestStreak(activeDays),
    peakHour: Math.max(0, peakHour),
    peakWeekday: Math.max(0, peakWeekday),
    hourlyDistribution,
    weekdayDistribution,
    monthlyDistribution,
    topParticipants,
    midnightChampion: midnightLeader
      ? { name: midnightLeader.name, count: midnightLeader.midnight }
      : null,
    topPosts: posts.sort((a, b) => b.reactionsCount - a.reactionsCount).slice(0, 5),
    averagePostsPerActiveDay:
      activeDays.size > 0 ? Math.round((active.length / activeDays.size) * 10) / 10 : 0,
    averageReactionsPerPost:
      active.length > 0 ? Math.round((totalReactions / active.length) * 10) / 10 : 0,
    topEmojis: Array.from(emojiCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([emoji, count]) => ({ emoji, count })),
    topWords: Array.from(wordCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([word, count]) => ({ word, count })),
    quotes,
  });
}
