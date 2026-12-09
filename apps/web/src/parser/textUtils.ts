const graphemeSegmenter = new Intl.Segmenter('ru', { granularity: 'grapheme' });

/**
 * Replaces unpaired UTF-16 surrogates so no string ever contains broken surrogate halves.
 */
export function sanitizeSurrogates(input: string): string {
  let result = '';
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      if (i + 1 < input.length) {
        const next = input.charCodeAt(i + 1);
        if (next >= 0xdc00 && next <= 0xdfff) {
          result += input[i] + input[i + 1];
          i += 1;
          continue;
        }
      }
      // Unpaired high surrogate -> skip
      continue;
    }
    if (code >= 0xdc00 && code <= 0xdfff) {
      // Unpaired low surrogate -> skip
      continue;
    }
    result += input[i];
  }
  return result;
}

export function countGraphemes(text: string): number {
  const clean = sanitizeSurrogates(text);
  let count = 0;
  for (const part of graphemeSegmenter.segment(clean)) {
    if (part.segment.length > 0) {
      count += 1;
    }
  }
  return count;
}

export function truncateGraphemes(text: string, maxGraphemes: number): string {
  const clean = sanitizeSurrogates(text);
  if (maxGraphemes <= 0) {
    return '';
  }

  const segments: string[] = [];
  for (const part of graphemeSegmenter.segment(clean)) {
    segments.push(part.segment);
    if (segments.length > maxGraphemes) {
      break;
    }
  }

  if (segments.length <= maxGraphemes) {
    return clean;
  }

  if (maxGraphemes === 1) {
    return '…';
  }

  return `${segments.slice(0, maxGraphemes - 1).join('')}…`;
}

export function extractMessageText(rawText: unknown): string {
  if (typeof rawText === 'string') {
    return sanitizeSurrogates(rawText);
  }
  if (!Array.isArray(rawText)) {
    return '';
  }

  let acc = '';
  for (const item of rawText) {
    if (typeof item === 'string') {
      acc += item;
    } else if (item && typeof item === 'object' && 'text' in item) {
      const maybeText = (item as { text?: unknown }).text;
      if (typeof maybeText === 'string') {
        acc += maybeText;
      }
    }
  }
  return sanitizeSurrogates(acc);
}

const EXTENDED_PICTOGRAPHIC_RE = /\p{Extended_Pictographic}/u;
const REGIONAL_INDICATOR_PAIR_RE = /^\p{Regional_Indicator}{2}$/u;
const KEYCAP_RE = /^[0-9#*]\uFE0F?\u20E3$/u;

export function extractEmojis(text: string): string[] {
  const clean = sanitizeSurrogates(text);
  if (!clean) {
    return [];
  }
  const emojis: string[] = [];
  for (const part of graphemeSegmenter.segment(clean)) {
    const seg = part.segment;
    if (
      EXTENDED_PICTOGRAPHIC_RE.test(seg) ||
      REGIONAL_INDICATOR_PAIR_RE.test(seg) ||
      KEYCAP_RE.test(seg)
    ) {
      emojis.push(seg);
    }
  }
  return emojis;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function anonymizeQuote(text: string, authorNames?: ReadonlyArray<string>): string {
  let cleaned = sanitizeSurrogates(text)
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/t\.me\/\S+/gi, '')
    .replace(/www\.\S+/gi, '')
    .replace(/@[a-zA-Z0-9_]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (authorNames && authorNames.length > 0 && cleaned.length > 0) {
    for (const name of authorNames) {
      const trimmedName = name.trim();
      if (trimmedName.length >= 4) {
        const re = new RegExp(escapeRegex(trimmedName), 'gi');
        cleaned = cleaned.replace(re, '').replace(/\s+/g, ' ').trim();
      }
    }
  }

  return truncateGraphemes(cleaned, 140);
}
