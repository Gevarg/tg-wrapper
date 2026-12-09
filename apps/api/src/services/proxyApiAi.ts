import type { EnvConfig } from '../config/env.js';
import { AiSummarySchema, type AiNomination, type AiSummary } from '../schemas/ai.js';
import type { StatsPayload } from '../schemas/stats.js';

const GRAPHEME_SEGMENTER = new Intl.Segmenter('ru', { granularity: 'grapheme' });

function truncateGraphemes(input: string, maxGraphemes: number): string {
  const clean = input.trim();
  const graphemes = Array.from(GRAPHEME_SEGMENTER.segment(clean), (part) => part.segment);
  if (graphemes.length <= maxGraphemes) {
    return clean;
  }
  return `${graphemes.slice(0, Math.max(1, maxGraphemes - 1)).join('')}…`;
}

function formatHour(hour: number): string {
  return `${String(hour).padStart(2, '0')}:00`;
}

export function buildDeterministicFallbackAiSummary(stats: StatsPayload): AiSummary {
  const title = truncateGraphemes(stats.chatTitle, 48);
  const topWord = stats.topWords[0]?.word ?? 'итоги';
  const secondWord = stats.topWords[1]?.word ?? 'планы';
  const topEmoji = stats.topEmojis[0]?.emoji ?? '🔥';
  const periodLabel = stats.period === '2026' ? '2026 год' : 'весь доступный период';

  if (stats.chatType === 'channel') {
    const bestPost = stats.topPosts[0];
    const archetype = truncateGraphemes(
      stats.averageReactionsPerPost >= 15
        ? 'Магнит реакций и обсуждений'
        : 'Хроника года без лишнего шума',
      80,
    );

    const summary = truncateGraphemes(
      `Канал «${title}» за ${periodLabel} выпустил ${stats.totalMessages} публикаций за ${stats.activeDays} активных дней. ` +
        `Максимальная серия выхода постов — ${stats.longestStreakDays} дн. подряд, пик вовлечённости — около ${formatHour(stats.peakHour)}, ` +
        `а главные темы года крутились вокруг слов «${topWord}» и «${secondWord}».`,
      450,
    );

    const nominations: AiNomination[] = [
      {
        title: truncateGraphemes('Пост года по реакциям', 60),
        winner: truncateGraphemes(bestPost ? `Пост от ${bestPost.date}` : title, 80),
        reason: truncateGraphemes(
          bestPost
            ? `Собрал ${bestPost.reactionsCount} реакций и стал главным поводом нажать ${topEmoji}`
            : `Самый заметный выпуск канала за ${periodLabel}`,
          160,
        ),
      },
      {
        title: truncateGraphemes('Слово года в эфире', 60),
        winner: truncateGraphemes(`«${topWord}»`, 80),
        reason: truncateGraphemes(
          `Встречалось чаще остальных ключевых слов (${stats.topWords[0]?.count ?? 1} раз) и задавало повестку`,
          160,
        ),
      },
      {
        title: truncateGraphemes('Ритм редакционной машины', 60),
        winner: truncateGraphemes(`${stats.longestStreakDays} дн. подряд`, 80),
        reason: truncateGraphemes(
          `Лучшая серия публикаций при среднем темпе ${stats.averagePostsPerActiveDay.toFixed(1)} поста в активный день`,
          160,
        ),
      },
    ];

    const roast = truncateGraphemes(
      `Если судить по пику в ${formatHour(stats.peakHour)} и любви к слову «${topWord}», ` +
        `редакция канала «${title}» держит палец на кнопке «Опубликовать» увереннее, чем на кнопке «Выходной».`,
      320,
    );

    return AiSummarySchema.parse({ archetype, summary, nominations, roast });
  }

  const leader = stats.topParticipants[0];
  const second = stats.topParticipants[1];
  const midnight = stats.midnightChampion;

  const archetype = truncateGraphemes(
    midnight
      ? 'Ночной штаб с бесконечным онлайном'
      : 'Командный пульс 24/7',
    80,
  );

  const summary = truncateGraphemes(
    `Чат «${title}» за ${periodLabel} наговорил ${stats.totalMessages} сообщений за ${stats.activeDays} дней ` +
      `с серией активности ${stats.longestStreakDays} дн. подряд. Пиковый час — ${formatHour(stats.peakHour)}, ` +
      `главные темы: «${topWord}» и «${secondWord}».` +
      (leader ? ` Главный голос года — ${truncateGraphemes(leader.name, 40)} (${leader.sharePct.toFixed(1)}%).` : ''),
    450,
  );

  const nominations: AiNomination[] = [
    {
      title: truncateGraphemes('Двигатель переписки', 60),
      winner: truncateGraphemes(leader?.name ?? 'Главный спикер чата', 80),
      reason: truncateGraphemes(
        leader
          ? `${leader.count} сообщений (${leader.sharePct.toFixed(1)}% всего потока) — чат держался на этом темпе`
          : 'Стабильно задавал тон обсуждениям весь год',
        160,
      ),
    },
    {
      title: truncateGraphemes(midnight ? 'Главный полуночник' : 'Надёжный соавтор года', 60),
      winner: truncateGraphemes(midnight?.name ?? second?.name ?? leader?.name ?? 'Вся команда', 80),
      reason: truncateGraphemes(
        midnight
          ? `${midnight.count} сообщений с 00:00 до 05:00 — когда остальные уже видели сны`
          : second
            ? `${second.count} сообщений и моментальная поддержка в любом треде`
            : `Суммарно ${stats.totalMessages} сообщений без потери ритма`,
        160,
      ),
    },
    {
      title: truncateGraphemes('Токен года в словаре', 60),
      winner: truncateGraphemes(`«${topWord}» ${topEmoji}`, 80),
      reason: truncateGraphemes(
        `Самое частое слово года (${stats.topWords[0]?.count ?? 1} упоминаний) в горячих обсуждениях`,
        160,
      ),
    },
  ];

  const roast = truncateGraphemes(
    `Судя по ${stats.totalMessages} сообщениям и слову «${topWord}» на первом месте, ` +
      `вопрос «кто-нибудь в чате?» здесь риторический даже в ${formatHour(stats.peakHour)}.`,
    320,
  );

  return AiSummarySchema.parse({ archetype, summary, nominations, roast });
}

function stripJsonCodeFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }
  return trimmed;
}

export async function generateAiSummary(
  stats: StatsPayload,
  config: Pick<EnvConfig, 'PROXYAPI_BASE_URL' | 'PROXYAPI_KEY' | 'PROXYAPI_MODEL'>,
): Promise<AiSummary> {
  const apiKey = config.PROXYAPI_KEY.trim();
  if (!apiKey) {
    return buildDeterministicFallbackAiSummary(stats);
  }

  const endpoint = `${config.PROXYAPI_BASE_URL.replace(/\/+$/, '')}/chat/completions`;
  const compactStats = {
    chatTitle: stats.chatTitle,
    chatType: stats.chatType,
    period: stats.period,
    totalMessages: stats.totalMessages,
    activeDays: stats.activeDays,
    longestStreakDays: stats.longestStreakDays,
    peakHour: stats.peakHour,
    peakWeekday: stats.peakWeekday,
    topParticipants: stats.topParticipants,
    midnightChampion: stats.midnightChampion,
    topPosts: stats.topPosts,
    topEmojis: stats.topEmojis,
    topWords: stats.topWords,
    quotes: stats.quotes.slice(0, 12),
  };

  const systemPrompt =
    'Ты остроумный редактор итогов года Telegram. Отвечай СТРОГО валидным JSON без markdown-обёртки ' +
    'со следующими полями: ' +
    '{"archetype": string (2..80), "summary": string (10..450), ' +
    '"nominations": [{"title": string (2..60), "winner": string (1..80), "reason": string (4..150)}] (2..5 элементов), ' +
    '"roast": string (10..300)}. Язык: русский, доброжелательная ирония без оскорблений, всегда заканчивай мысль полностью.';

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: config.PROXYAPI_MODEL,
        temperature: 0.7,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          {
            role: 'user',
            content: `Составь итоги года по обезличенной статистике чата:\n${JSON.stringify(compactStats)}`,
          },
        ],
      }),
      signal: AbortSignal.timeout(25_000),
    });

    if (!response.ok) {
      return buildDeterministicFallbackAiSummary(stats);
    }

    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string | null } }>;
    };
    const content = payload.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || content.trim().length === 0) {
      return buildDeterministicFallbackAiSummary(stats);
    }

    const parsedJson: unknown = JSON.parse(stripJsonCodeFences(content));
    const validated = AiSummarySchema.safeParse(parsedJson);
    if (!validated.success) {
      return buildDeterministicFallbackAiSummary(stats);
    }

    return validated.data;
  } catch {
    return buildDeterministicFallbackAiSummary(stats);
  }
}
