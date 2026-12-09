export type CardTheme = 'dark_neon' | 'office_minimal' | 'new_year_gradient';
export type ChatType = 'channel' | 'group_chat';
export type RecapPeriod = '2026' | 'all_time';
export type TariffType = 'single' | 'pack5';

export interface ParticipantStat {
  name: string;
  count: number;
  sharePct: number;
}

export interface PostStat {
  excerpt: string;
  reactionsCount: number;
  date: string;
}

export interface EmojiStat {
  emoji: string;
  count: number;
}

export interface WordStat {
  word: string;
  count: number;
}

export interface MidnightChampion {
  name: string;
  count: number;
}

export interface StatsPayload {
  version: 1;
  chatTitle: string;
  chatType: ChatType;
  period: RecapPeriod;
  fallbackNotice: string | null;
  messagesIn2026Count: number;
  dateRange: {
    start: string;
    end: string;
  };
  totalMessages: number;
  activeDays: number;
  longestStreakDays: number;
  peakHour: number;
  peakWeekday: number;
  hourlyDistribution: number[];
  weekdayDistribution: number[];
  monthlyDistribution: number[];
  topParticipants: ParticipantStat[];
  midnightChampion: MidnightChampion | null;
  topPosts: PostStat[];
  averagePostsPerActiveDay: number;
  averageReactionsPerPost: number;
  topEmojis: EmojiStat[];
  topWords: WordStat[];
  quotes: string[];
}

export interface UploadedChatItem {
  id: string;
  fileName: string;
  stats: StatsPayload;
}
