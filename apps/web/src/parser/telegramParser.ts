import type {
  ChatType,
  EmojiStat,
  MidnightChampion,
  ParticipantStat,
  PostStat,
  RecapPeriod,
  StatsPayload,
  WordStat,
} from '../types/stats';
import { isStopWord } from './stopwords';
import {
  anonymizeQuote,
  extractEmojis,
  extractMessageText,
  sanitizeSurrogates,
  truncateGraphemes,
} from './textUtils';

interface RawReaction {
  type?: unknown;
  emoji?: unknown;
  count?: unknown;
}

interface RawMessage {
  id?: unknown;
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

interface DayCacheEntry {
  epochDay: number;
  monthIndex: number;
  weekday: number;
}

const MAYBE_EMOJI_RE = /[\u2000-\u3300\uD800-\uDBFF]/;
const URL_STRIP_RE = /(?:https?:\/\/\S+|t\.me\/\S+|www\.\S+)/gi;
const MENTION_STRIP_RE = /@[a-zA-Z0-9_]+/g;
const WORD_TOKEN_RE = /[\p{L}\p{N}-]{3,}/gu;
const HAS_LETTER_RE = /\p{L}/u;

function parseTwoDigits(str: string, offset: number): number {
  const c1 = str.charCodeAt(offset) - 48;
  const c2 = str.charCodeAt(offset + 1) - 48;
  if (c1 < 0 || c1 > 9 || c2 < 0 || c2 > 9) {
    return -1;
  }
  return c1 * 10 + c2;
}

function parseFourDigits(str: string, offset: number): number {
  const d1 = parseTwoDigits(str, offset);
  const d2 = parseTwoDigits(str, offset + 2);
  if (d1 < 0 || d2 < 0) {
    return -1;
  }
  return d1 * 100 + d2;
}

function parseMessageDate(
  msg: RawMessage,
  dayCache: Map<string, DayCacheEntry>,
): ParsedDateInfo | null {
  let isoDate = typeof msg.date === 'string' ? msg.date : '';

  if (isoDate.length < 10 && msg.date_unixtime !== undefined) {
    const unixNum = Number(msg.date_unixtime);
    if (Number.isFinite(unixNum) && unixNum > 0) {
      isoDate = new Date(unixNum * 1000).toISOString();
    }
  }

  if (isoDate.length < 10 || isoDate[4] !== '-' || isoDate[7] !== '-') {
    return null;
  }

  const dayStr = isoDate.slice(0, 10);
  const yearStr = isoDate.slice(0, 4);

  let cached = dayCache.get(dayStr);
  if (!cached) {
    const year = parseFourDigits(dayStr, 0);
    const month = parseTwoDigits(dayStr, 5);
    const day = parseTwoDigits(dayStr, 8);
    if (year < 1970 || month < 1 || month > 12 || day < 1 || day > 31) {
      return null;
    }
    const epochDay = Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
    const weekday = (((epochDay + 3) % 7) + 7) % 7; // 0 = Пн .. 6 = Вс
    cached = {
      epochDay,
      monthIndex: month - 1,
      weekday,
    };
    dayCache.set(dayStr, cached);
  }

  let hour = 0;
  if (isoDate.length >= 13 && (isoDate[10] === 'T' || isoDate[10] === ' ')) {
    const parsedHour = parseTwoDigits(isoDate, 11);
    if (parsedHour >= 0 && parsedHour <= 23) {
      hour = parsedHour;
    }
  }

  return {
    year: yearStr,
    dayStr,
    epochDay: cached.epochDay,
    monthIndex: cached.monthIndex,
    weekday: cached.weekday,
    hour,
  };
}

function detectChatType(rawType: unknown): ChatType {
  if (rawType === 'public_channel' || rawType === 'private_channel') {
    return 'channel';
  }
  return 'group_chat';
}

function resolveAuthor(msg: RawMessage): { key: string; name: string } {
  const fromStr = typeof msg.from === 'string' ? msg.from.trim() : '';
  const actorStr = typeof msg.actor === 'string' ? msg.actor.trim() : '';
  const rawName = fromStr || actorStr || 'Удалённый аккаунт';
  const name = truncateGraphemes(rawName, 60);
  const fromId = typeof msg.from_id === 'string' && msg.from_id.trim().length > 0 ? msg.from_id.trim() : '';
  return {
    key: fromId || name,
    name,
  };
}

function computeLongestStreak(epochDaysSet: Set<number>): number {
  if (epochDaysSet.size === 0) {
    return 0;
  }
  const sorted = Array.from(epochDaysSet).sort((a, b) => a - b);
  let longest = 1;
  let current = 1;
  for (let i = 1; i < sorted.length; i += 1) {
    if (sorted[i] === sorted[i - 1] + 1) {
      current += 1;
      if (current > longest) {
        longest = current;
      }
    } else {
      current = 1;
    }
  }
  return longest;
}

function findPeakIndex(distribution: number[]): number {
  let bestIdx = 0;
  let bestVal = -1;
  for (let i = 0; i < distribution.length; i += 1) {
    if (distribution[i] > bestVal) {
      bestVal = distribution[i];
      bestIdx = i;
    }
  }
  return bestIdx;
}

interface NormalizedActiveMessage {
  msg: RawMessage;
  dateInfo: ParsedDateInfo;
}

export function parseTelegramExport(raw: unknown): StatsPayload {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Неверный формат файла: ожидается JSON-объект экспорта Telegram Desktop.');
  }

  const root = raw as Record<string, unknown>;
  if (!Array.isArray(root.messages)) {
    throw new Error('Неверный формат файла: отсутствует массив messages из экспорта Telegram Desktop.');
  }

  const chatType = detectChatType(root.type);
  const rawName = typeof root.name === 'string' && root.name.trim().length > 0 ? root.name.trim() : 'Telegram-чат';
  const chatTitle = truncateGraphemes(rawName, 80);

  const dayCache = new Map<string, DayCacheEntry>();
  const allNonService: NormalizedActiveMessage[] = [];
  const messages2026: NormalizedActiveMessage[] = [];

  for (const item of root.messages) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    const msg = item as RawMessage;
    if (msg.type !== 'message') {
      continue;
    }
    const dateInfo = parseMessageDate(msg, dayCache);
    if (!dateInfo) {
      continue;
    }
    const entry: NormalizedActiveMessage = { msg, dateInfo };
    allNonService.push(entry);
    if (dateInfo.year === '2026') {
      messages2026.push(entry);
    }
  }

  const messagesIn2026Count = messages2026.length;
  const period: RecapPeriod = messagesIn2026Count >= 20 ? '2026' : 'all_time';
  const fallbackNotice =
    period === '2026'
      ? null
      : `За 2026 год найдено меньше 20 сообщений (${messagesIn2026Count}), поэтому итоги собраны за весь доступный период.`;

  const activeMessages = period === '2026' ? messages2026 : allNonService;

  const hourlyDistribution = new Array<number>(24).fill(0);
  const weekdayDistribution = new Array<number>(7).fill(0);
  const monthlyDistribution = new Array<number>(12).fill(0);

  if (activeMessages.length === 0) {
    return {
      version: 1,
      chatTitle,
      chatType,
      period,
      fallbackNotice,
      messagesIn2026Count,
      dateRange: {
        start: '2026-01-01',
        end: '2026-01-01',
      },
      totalMessages: 0,
      activeDays: 0,
      longestStreakDays: 0,
      peakHour: 0,
      peakWeekday: 0,
      hourlyDistribution,
      weekdayDistribution,
      monthlyDistribution,
      topParticipants: [],
      midnightChampion: null,
      topPosts: [],
      averagePostsPerActiveDay: 0,
      averageReactionsPerPost: 0,
      topEmojis: [],
      topWords: [],
      quotes: [],
    };
  }

  const activeEpochDays = new Set<number>();
  const participantMap = new Map<string, { name: string; count: number; midnightCount: number }>();
  const emojiCounts = new Map<string, number>();
  const wordCounts = new Map<string, number>();

  interface CandidatePost {
    rawText: string;
    reactionsCount: number;
    date: string;
    orderIdx: number;
  }
  const topPostCandidates: CandidatePost[] = [];

  let minDayStr = activeMessages[0].dateInfo.dayStr;
  let maxDayStr = activeMessages[0].dateInfo.dayStr;
  let totalReactions = 0;

  for (let i = 0; i < activeMessages.length; i += 1) {
    const { msg, dateInfo } = activeMessages[i];

    if (dateInfo.dayStr < minDayStr) {
      minDayStr = dateInfo.dayStr;
    }
    if (dateInfo.dayStr > maxDayStr) {
      maxDayStr = dateInfo.dayStr;
    }

    activeEpochDays.add(dateInfo.epochDay);
    hourlyDistribution[dateInfo.hour] += 1;
    weekdayDistribution[dateInfo.weekday] += 1;
    monthlyDistribution[dateInfo.monthIndex] += 1;

    // Participants & midnight champion
    const author = resolveAuthor(msg);
    let pStats = participantMap.get(author.key);
    if (!pStats) {
      pStats = { name: author.name, count: 0, midnightCount: 0 };
      participantMap.set(author.key, pStats);
    }
    pStats.count += 1;
    if (dateInfo.hour >= 0 && dateInfo.hour < 5) {
      pStats.midnightCount += 1;
    }

    // Message text
    const text = extractMessageText(msg.text);

    // Reactions & sticker_emoji
    let msgReactionsCount = 0;
    if (Array.isArray(msg.reactions)) {
      for (const rawReaction of msg.reactions) {
        if (!rawReaction || typeof rawReaction !== 'object') {
          continue;
        }
        const reaction = rawReaction as RawReaction;
        const rCount =
          typeof reaction.count === 'number' && Number.isFinite(reaction.count) && reaction.count > 0
            ? Math.floor(reaction.count)
            : 0;
        msgReactionsCount += rCount;

        if (reaction.type !== 'paid' && typeof reaction.emoji === 'string') {
          const cleanEmoji = sanitizeSurrogates(reaction.emoji.trim());
          if (cleanEmoji.length > 0 && rCount > 0) {
            emojiCounts.set(cleanEmoji, (emojiCounts.get(cleanEmoji) ?? 0) + rCount);
          }
        }
      }
    }
    totalReactions += msgReactionsCount;

    if (typeof msg.sticker_emoji === 'string') {
      const cleanSticker = sanitizeSurrogates(msg.sticker_emoji.trim());
      if (cleanSticker.length > 0) {
        emojiCounts.set(cleanSticker, (emojiCounts.get(cleanSticker) ?? 0) + 1);
      }
    }

    if (text.length > 0 && MAYBE_EMOJI_RE.test(text)) {
      const textEmojis = extractEmojis(text);
      for (const em of textEmojis) {
        emojiCounts.set(em, (emojiCounts.get(em) ?? 0) + 1);
      }
    }

    // Track top 5 posts by reactionsCount desc
    if (topPostCandidates.length < 5) {
      topPostCandidates.push({
        rawText: text,
        reactionsCount: msgReactionsCount,
        date: dateInfo.dayStr,
        orderIdx: i,
      });
    } else {
      let minIdx = 0;
      for (let k = 1; k < topPostCandidates.length; k += 1) {
        if (topPostCandidates[k].reactionsCount < topPostCandidates[minIdx].reactionsCount) {
          minIdx = k;
        }
      }
      if (msgReactionsCount > topPostCandidates[minIdx].reactionsCount) {
        topPostCandidates[minIdx] = {
          rawText: text,
          reactionsCount: msgReactionsCount,
          date: dateInfo.dayStr,
          orderIdx: i,
        };
      }
    }

    // Word frequency
    if (text.length >= 3) {
      const strippedText = text.replace(URL_STRIP_RE, ' ').replace(MENTION_STRIP_RE, ' ');
      WORD_TOKEN_RE.lastIndex = 0;
      let match: RegExpExecArray | null = WORD_TOKEN_RE.exec(strippedText);
      while (match !== null) {
        const cleanedWord = match[0].toLowerCase().replace(/^-+|-+$/g, '');
        if (cleanedWord.length >= 3 && HAS_LETTER_RE.test(cleanedWord) && !isStopWord(cleanedWord)) {
          wordCounts.set(cleanedWord, (wordCounts.get(cleanedWord) ?? 0) + 1);
        }
        match = WORD_TOKEN_RE.exec(strippedText);
      }
    }
  }

  const totalMessages = activeMessages.length;
  const activeDays = activeEpochDays.size;
  const longestStreakDays = computeLongestStreak(activeEpochDays);
  const peakHour = findPeakIndex(hourlyDistribution);
  const peakWeekday = findPeakIndex(weekdayDistribution);

  const sortedParticipants = Array.from(participantMap.values()).sort((a, b) => b.count - a.count);
  const topParticipants: ParticipantStat[] = sortedParticipants.slice(0, 5).map((p) => ({
    name: p.name,
    count: p.count,
    sharePct: Math.round((p.count / totalMessages) * 1000) / 10,
  }));

  let midnightChampion: MidnightChampion | null = null;
  if (chatType === 'group_chat') {
    let bestMidnight: { name: string; midnightCount: number } | null = null;
    for (const p of participantMap.values()) {
      if (p.midnightCount > 0 && (!bestMidnight || p.midnightCount > bestMidnight.midnightCount)) {
        bestMidnight = p;
      }
    }
    if (bestMidnight) {
      midnightChampion = {
        name: bestMidnight.name,
        count: bestMidnight.midnightCount,
      };
    }
  }

  const topPosts: PostStat[] = topPostCandidates
    .sort((a, b) => (b.reactionsCount !== a.reactionsCount ? b.reactionsCount - a.reactionsCount : a.orderIdx - b.orderIdx))
    .slice(0, 5)
    .map((post) => {
      const trimmed = post.rawText.trim();
      return {
        excerpt: trimmed.length > 0 ? truncateGraphemes(trimmed, 100) : '[Медиа-пост]',
        reactionsCount: post.reactionsCount,
        date: post.date,
      };
    });

  const topEmojis: EmojiStat[] = Array.from(emojiCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([emoji, count]) => ({ emoji, count }));

  const topWords: WordStat[] = Array.from(wordCounts.entries())
    .sort((a, b) => (b[1] !== a[1] ? b[1] - a[1] : a[0].localeCompare(b[0], 'ru')))
    .slice(0, 10)
    .map(([word, count]) => ({ word, count }));

  // Collect up to 20 anonymized quotes (12..140 graphemes)
  const authorNames = Array.from(participantMap.values())
    .slice(0, 30)
    .map((p) => p.name);
  const quotes: string[] = [];
  const seenQuotes = new Set<string>();
  const step = activeMessages.length > 200 ? Math.max(1, Math.floor(activeMessages.length / 80)) : 1;

  for (let i = 0; i < activeMessages.length && quotes.length < 20; i += step) {
    const rawText = extractMessageText(activeMessages[i].msg.text);
    if (rawText.length < 12) {
      continue;
    }
    const quote = anonymizeQuote(rawText, authorNames);
    if (quote.length < 12) {
      continue;
    }
    const key = quote.toLowerCase();
    if (!seenQuotes.has(key)) {
      seenQuotes.add(key);
      quotes.push(quote);
    }
  }

  const averagePostsPerActiveDay = activeDays > 0 ? Math.round((totalMessages / activeDays) * 10) / 10 : 0;
  const averageReactionsPerPost = totalMessages > 0 ? Math.round((totalReactions / totalMessages) * 10) / 10 : 0;

  return {
    version: 1,
    chatTitle,
    chatType,
    period,
    fallbackNotice,
    messagesIn2026Count,
    dateRange: {
      start: minDayStr,
      end: maxDayStr,
    },
    totalMessages,
    activeDays,
    longestStreakDays,
    peakHour,
    peakWeekday,
    hourlyDistribution,
    weekdayDistribution,
    monthlyDistribution,
    topParticipants,
    midnightChampion,
    topPosts,
    averagePostsPerActiveDay,
    averageReactionsPerPost,
    topEmojis,
    topWords,
    quotes,
  };
}
