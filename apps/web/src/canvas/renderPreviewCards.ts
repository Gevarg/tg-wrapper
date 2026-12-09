import { truncateGraphemes } from '../parser/textUtils';
import { CARD_THEMES, type CardThemePalette } from '../themes/cardThemes';
import type { CardTheme, StatsPayload } from '../types/stats';
import { drawIridescentWatermark, lockCanvasExport } from './watermark';

export const PREVIEW_WIDTH = 540;
export const PREVIEW_HEIGHT = 960;

export const PREVIEW_CARD_TITLES: readonly string[] = [
  '1. Обзор года',
  '2. Главные герои',
  '3. Ритм активности',
  '4. Словарь и эмоции',
  '5. Цитаты года',
];

const MONTH_NAMES = ['Я', 'Ф', 'М', 'А', 'М', 'И', 'И', 'А', 'С', 'О', 'Н', 'Д'];
const FULL_WEEKDAYS = [
  'Понедельник',
  'Вторник',
  'Среда',
  'Четверг',
  'Пятница',
  'Суббота',
  'Воскресенье',
];

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawSurfacePanel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string,
  border: string,
  lineWidth = 1.25,
): void {
  ctx.fillStyle = fill;
  ctx.strokeStyle = border;
  ctx.lineWidth = lineWidth;
  drawRoundedRect(ctx, x, y, w, h, r);
  ctx.fill();
  ctx.stroke();
}

function drawRadialGlow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  innerColor: string,
  outerColor: string,
): void {
  const glow = ctx.createRadialGradient(cx, cy, 4, cx, cy, radius);
  glow.addColorStop(0, innerColor);
  glow.addColorStop(1, outerColor);
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();
}

function drawSnowflake(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  color: string,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.2, radius * 0.08);
  ctx.lineCap = 'round';

  for (let i = 0; i < 6; i += 1) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 3);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -radius);
    ctx.moveTo(0, -radius * 0.56);
    ctx.lineTo(-radius * 0.22, -radius * 0.78);
    ctx.moveTo(0, -radius * 0.56);
    ctx.lineTo(radius * 0.22, -radius * 0.78);
    ctx.stroke();
    ctx.restore();
  }

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(2, radius * 0.14), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawSparkleStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  color: string,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.quadraticCurveTo(0, 0, size, 0);
  ctx.quadraticCurveTo(0, 0, 0, size);
  ctx.quadraticCurveTo(0, 0, -size, 0);
  ctx.quadraticCurveTo(0, 0, 0, -size);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawCrownIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  color: string,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-11, 7);
  ctx.lineTo(-13, -5);
  ctx.lineTo(-5, 1);
  ctx.lineTo(0, -9);
  ctx.lineTo(5, 1);
  ctx.lineTo(13, -5);
  ctx.lineTo(11, 7);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawCrescentMoon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  color: string,
): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0.35 * Math.PI, 1.65 * Math.PI, false);
  ctx.arc(cx + radius * 0.45, cy - radius * 0.15, radius * 0.82, 1.55 * Math.PI, 0.45 * Math.PI, true);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function truncateSingleLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  forceEllipsis: boolean,
): string {
  if (!forceEllipsis && ctx.measureText(text).width <= maxWidth) {
    return text;
  }
  let length = text.length;
  while (length > 1) {
    const candidate = truncateGraphemes(text, length);
    if (ctx.measureText(candidate).width <= maxWidth) {
      return candidate;
    }
    length -= 1;
  }
  return '…';
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return [];
  }

  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else if (current) {
      lines.push(current);
      if (lines.length === maxLines) {
        lines[maxLines - 1] = truncateSingleLine(ctx, lines[maxLines - 1], maxWidth, true);
        return lines;
      }
      current = truncateSingleLine(ctx, word, maxWidth, false);
    } else {
      lines.push(truncateSingleLine(ctx, word, maxWidth, true));
      if (lines.length === maxLines) {
        return lines;
      }
      current = '';
    }
  }

  if (current && lines.length < maxLines) {
    lines.push(truncateSingleLine(ctx, current, maxWidth, false));
  }
  return lines;
}

function fitFontSize(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  startSize: number,
  minSize: number,
  weight = '700',
): number {
  let size = startSize;
  while (size > minSize) {
    ctx.font = `${weight} ${size}px Inter, sans-serif`;
    if (ctx.measureText(text).width <= maxWidth) {
      return size;
    }
    size -= 4;
  }
  return minSize;
}

function drawPosterBackdrop(
  ctx: CanvasRenderingContext2D,
  palette: CardThemePalette,
  themeId: CardTheme,
): void {
  const bg = ctx.createLinearGradient(0, 0, PREVIEW_WIDTH, PREVIEW_HEIGHT);
  bg.addColorStop(0, palette.bgStart);
  bg.addColorStop(0.52, palette.bgMid);
  bg.addColorStop(1, palette.bgEnd);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, PREVIEW_WIDTH, PREVIEW_HEIGHT);

  if (themeId === 'new_year_gradient') {
    drawRadialGlow(ctx, 435, 165, 210, 'rgba(252, 211, 77, 0.22)', 'rgba(252, 211, 77, 0)');
    drawRadialGlow(ctx, 110, 770, 220, 'rgba(251, 113, 133, 0.16)', 'rgba(251, 113, 133, 0)');
    drawRadialGlow(ctx, 270, 480, 240, 'rgba(52, 211, 153, 0.10)', 'rgba(52, 211, 153, 0)');

    drawSnowflake(ctx, 464, 96, 30, 'rgba(252, 211, 77, 0.26)');
    drawSnowflake(ctx, 70, 810, 24, 'rgba(255, 253, 247, 0.14)');
    drawSnowflake(ctx, 470, 720, 18, 'rgba(252, 211, 77, 0.16)');

    drawSparkleStar(ctx, 412, 62, 10, 'rgba(252, 211, 77, 0.52)');
    drawSparkleStar(ctx, 492, 152, 7, 'rgba(251, 113, 133, 0.45)');
    drawSparkleStar(ctx, 44, 620, 8, 'rgba(252, 211, 77, 0.34)');

    ctx.strokeStyle = 'rgba(252, 211, 77, 0.22)';
    ctx.lineWidth = 1;
    drawRoundedRect(ctx, 16, 16, PREVIEW_WIDTH - 32, PREVIEW_HEIGHT - 32, 22);
    ctx.stroke();
  } else if (themeId === 'dark_neon') {
    drawRadialGlow(ctx, 430, 175, 220, 'rgba(34, 211, 238, 0.18)', 'rgba(34, 211, 238, 0)');
    drawRadialGlow(ctx, 120, 790, 230, 'rgba(192, 132, 252, 0.16)', 'rgba(192, 132, 252, 0)');

    ctx.strokeStyle = 'rgba(34, 211, 238, 0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(495, 70, 120, Math.PI * 0.45, Math.PI * 1.1);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(495, 70, 155, Math.PI * 0.48, Math.PI * 1.05);
    ctx.stroke();

    drawRoundedRect(ctx, 16, 16, PREVIEW_WIDTH - 32, PREVIEW_HEIGHT - 32, 22);
    ctx.stroke();
  } else {
    drawRadialGlow(ctx, 435, 160, 200, 'rgba(37, 99, 235, 0.08)', 'rgba(37, 99, 235, 0)');
    drawRadialGlow(ctx, 110, 790, 180, 'rgba(14, 165, 233, 0.06)', 'rgba(14, 165, 233, 0)');

    ctx.strokeStyle = 'rgba(15, 23, 42, 0.08)';
    ctx.lineWidth = 1;
    drawRoundedRect(ctx, 16, 16, PREVIEW_WIDTH - 32, PREVIEW_HEIGHT - 32, 20);
    ctx.stroke();
  }
}

function drawPosterHeader(
  ctx: CanvasRenderingContext2D,
  palette: CardThemePalette,
  stats: StatsPayload,
  stepIndex: number,
  kicker: string,
): number {
  const padX = 32;
  const maxW = PREVIEW_WIDTH - padX * 2;
  const badgeLabel = stats.period === '2026' ? 'ИТОГИ • 2026' : 'ИТОГИ • ВЕСЬ ПЕРИОД';

  ctx.font = '700 12px Inter, sans-serif';
  const badgeW = Math.ceil(ctx.measureText(badgeLabel).width) + 28;
  drawRoundedRect(ctx, padX, 34, badgeW, 30, 15);
  ctx.fillStyle = palette.badgeBg;
  ctx.fill();

  ctx.fillStyle = palette.badgeText;
  ctx.fillText(badgeLabel, padX + 14, 53);

  ctx.save();
  ctx.textAlign = 'right';
  ctx.fillStyle = palette.textSecondary;
  ctx.font = '700 13px Inter, sans-serif';
  ctx.fillText(`0${stepIndex + 1} / 05`, PREVIEW_WIDTH - padX, 54);
  ctx.restore();

  ctx.fillStyle = palette.accent;
  ctx.font = '700 13px Inter, sans-serif';
  ctx.fillText(kicker.toUpperCase(), padX, 96);

  ctx.fillStyle = palette.textPrimary;
  ctx.font = '700 26px Inter, sans-serif';
  const titleLines = wrapLines(ctx, stats.chatTitle, maxW, 2);
  let y = 130;
  for (const line of titleLines) {
    ctx.fillText(line, padX, y);
    y += 32;
  }

  ctx.fillStyle = palette.accent;
  drawRoundedRect(ctx, padX, y - 4, 48, 4, 2);
  ctx.fill();

  return y + 20;
}

function drawMiniStatCard(
  ctx: CanvasRenderingContext2D,
  palette: CardThemePalette,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  value: string,
  accentColor: string,
  progressRatio?: number,
): void {
  drawSurfacePanel(ctx, x, y, w, h, 18, palette.cardBg, palette.cardBorder);

  ctx.fillStyle = palette.textSecondary;
  ctx.font = '600 12px Inter, sans-serif';
  ctx.fillText(label.toUpperCase(), x + 18, y + 30);

  const fontSize = fitFontSize(ctx, value, w - 36, 36, 22);
  ctx.fillStyle = accentColor;
  ctx.font = `700 ${fontSize}px Inter, sans-serif`;
  ctx.fillText(truncateSingleLine(ctx, value, w - 36, false), x + 18, y + 76);

  if (progressRatio !== undefined) {
    const barW = w - 36;
    ctx.fillStyle = palette.chartBar;
    drawRoundedRect(ctx, x + 18, y + h - 24, barW, 8, 4);
    ctx.fill();

    ctx.fillStyle = accentColor;
    drawRoundedRect(ctx, x + 18, y + h - 24, Math.max(10, Math.min(1, progressRatio) * barW), 8, 4);
    ctx.fill();
  }
}

function drawCard1Overview(
  ctx: CanvasRenderingContext2D,
  palette: CardThemePalette,
  stats: StatsPayload,
): void {
  const startY = drawPosterHeader(ctx, palette, stats, 0, 'Главные цифры');
  const padX = 32;
  const fullW = PREVIEW_WIDTH - padX * 2;
  const halfW = (fullW - 14) / 2;

  // Hero stat showcase
  const heroH = 200;
  drawSurfacePanel(ctx, padX, startY, fullW, heroH, 22, palette.cardBg, palette.cardBorder, 1.5);
  drawRadialGlow(
    ctx,
    padX + fullW * 0.72,
    startY + 86,
    92,
    palette.badgeBg,
    'rgba(0, 0, 0, 0)',
  );

  ctx.fillStyle = palette.textSecondary;
  ctx.font = '600 13px Inter, sans-serif';
  ctx.fillText(
    stats.chatType === 'channel' ? 'ПОСТОВ ЗА ПЕРИОД' : 'СООБЩЕНИЙ ЗА ПЕРИОД',
    padX + 22,
    startY + 34,
  );

  const totalText = stats.totalMessages.toLocaleString('ru-RU');
  const totalSize = fitFontSize(ctx, totalText, fullW - 44, 68, 40);
  ctx.fillStyle = palette.accent;
  ctx.font = `700 ${totalSize}px Inter, sans-serif`;
  ctx.fillText(totalText, padX + 22, startY + 114);

  ctx.strokeStyle = palette.cardBorder;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padX + 22, startY + 144);
  ctx.lineTo(padX + fullW - 22, startY + 144);
  ctx.stroke();

  const paceNote =
    stats.chatType === 'channel'
      ? `Средний темп: ${stats.averagePostsPerActiveDay} постов/день • ${stats.averageReactionsPerPost} реакций`
      : `Средний темп: ${stats.averagePostsPerActiveDay} сообщ. в активный день`;
  ctx.fillStyle = palette.textPrimary;
  ctx.font = '600 13px Inter, sans-serif';
  ctx.fillText(truncateSingleLine(ctx, paceNote, fullW - 44, false), padX + 22, startY + 174);

  // Two middle KPI cards
  const row2Y = startY + heroH + 14;
  drawMiniStatCard(
    ctx,
    palette,
    padX,
    row2Y,
    halfW,
    130,
    'Активных дней',
    stats.activeDays.toLocaleString('ru-RU'),
    palette.textPrimary,
    stats.activeDays / 365,
  );
  drawMiniStatCard(
    ctx,
    palette,
    padX + halfW + 14,
    row2Y,
    halfW,
    130,
    'Макс. серия',
    `${stats.longestStreakDays} дн.`,
    palette.accentSecondary,
    stats.longestStreakDays / 90,
  );

  // Mini 12-month skyline card
  const stripY = row2Y + 144;
  const stripH = 152;
  drawSurfacePanel(ctx, padX, stripY, fullW, stripH, 18, palette.cardBg, palette.cardBorder);

  ctx.fillStyle = palette.textSecondary;
  ctx.font = '600 12px Inter, sans-serif';
  ctx.fillText('РИТМ ПО МЕСЯЦАМ', padX + 18, stripY + 28);

  ctx.save();
  ctx.textAlign = 'right';
  ctx.fillStyle = palette.textPrimary;
  ctx.font = '600 12px Inter, sans-serif';
  ctx.fillText(`${stats.dateRange.start} — ${stats.dateRange.end}`, padX + fullW - 18, stripY + 28);
  ctx.restore();

  const maxMonth = Math.max(1, ...stats.monthlyDistribution);
  const barAreaW = fullW - 36;
  const barStep = barAreaW / 12;
  const barW = Math.max(14, barStep - 10);
  const baseLineY = stripY + stripH - 32;

  for (let m = 0; m < 12; m += 1) {
    const val = stats.monthlyDistribution[m] ?? 0;
    const h = Math.max(6, (val / maxMonth) * 72);
    const bx = padX + 18 + m * barStep + (barStep - barW) / 2;
    ctx.fillStyle = val === maxMonth && val > 0 ? palette.chartBarPeak : palette.chartBar;
    drawRoundedRect(ctx, bx, baseLineY - h, barW, h, 4);
    ctx.fill();

    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = val === maxMonth && val > 0 ? palette.accent : palette.textSecondary;
    ctx.font = '600 11px Inter, sans-serif';
    ctx.fillText(MONTH_NAMES[m] ?? '', bx + barW / 2, baseLineY + 16);
    ctx.restore();
  }

  // Bottom signature row
  const row4Y = stripY + stripH + 14;
  const peakText = `${String(stats.peakHour).padStart(2, '0')}:00 • ${FULL_WEEKDAYS[stats.peakWeekday] ?? ''}`;
  const topEmoji = stats.topEmojis[0];
  const emojiText = topEmoji ? `${topEmoji.emoji}  ×${topEmoji.count}` : 'Нет данных';

  drawSurfacePanel(ctx, padX, row4Y, halfW, 96, 16, palette.badgeBg, palette.cardBorder);
  ctx.fillStyle = palette.badgeText;
  ctx.font = '700 11px Inter, sans-serif';
  ctx.fillText('ПИКОВОЕ ВРЕМЯ', padX + 16, row4Y + 28);
  ctx.fillStyle = palette.textPrimary;
  ctx.font = '700 17px Inter, sans-serif';
  ctx.fillText(truncateSingleLine(ctx, peakText, halfW - 32, false), padX + 16, row4Y + 64);

  drawSurfacePanel(ctx, padX + halfW + 14, row4Y, halfW, 96, 16, palette.cardBg, palette.cardBorder);
  ctx.fillStyle = palette.textSecondary;
  ctx.font = '700 11px Inter, sans-serif';
  ctx.fillText('ГЛАВНАЯ РЕАКЦИЯ', padX + halfW + 30, row4Y + 28);
  ctx.fillStyle = palette.textPrimary;
  ctx.font = '700 20px Inter, sans-serif';
  ctx.fillText(
    truncateSingleLine(ctx, emojiText, halfW - 32, false),
    padX + halfW + 30,
    row4Y + 66,
  );
}

function drawCard2Heroes(
  ctx: CanvasRenderingContext2D,
  palette: CardThemePalette,
  stats: StatsPayload,
): void {
  const isChannel = stats.chatType === 'channel';
  const startY = drawPosterHeader(
    ctx,
    palette,
    stats,
    1,
    isChannel ? 'Топ публикаций канала' : 'Главные герои чата',
  );
  const padX = 32;
  const fullW = PREVIEW_WIDTH - padX * 2;

  if (isChannel) {
    const posts = stats.topPosts.slice(0, 5);
    if (posts.length === 0) {
      drawSurfacePanel(ctx, padX, startY, fullW, 130, 18, palette.cardBg, palette.cardBorder);
      ctx.fillStyle = palette.textSecondary;
      ctx.font = '600 16px Inter, sans-serif';
      ctx.fillText('Публикации с реакциями не найдены', padX + 20, startY + 70);
      return;
    }

    let y = startY;
    for (let i = 0; i < posts.length; i += 1) {
      const post = posts[i];
      drawSurfacePanel(
        ctx,
        padX,
        y,
        fullW,
        112,
        16,
        i === 0 ? palette.badgeBg : palette.cardBg,
        palette.cardBorder,
      );

      ctx.fillStyle = palette.accent;
      ctx.font = '700 13px Inter, sans-serif';
      ctx.fillText(`#${i + 1}  •  ${post.date}`, padX + 18, y + 28);

      ctx.save();
      ctx.textAlign = 'right';
      ctx.fillStyle = palette.accentSecondary;
      ctx.font = '700 13px Inter, sans-serif';
      ctx.fillText(`❤ ${post.reactionsCount}`, padX + fullW - 18, y + 28);
      ctx.restore();

      ctx.fillStyle = palette.textPrimary;
      ctx.font = '400 14px Inter, sans-serif';
      const lines = wrapLines(ctx, post.excerpt, fullW - 36, 2);
      lines.forEach((line, idx) => {
        ctx.fillText(line, padX + 18, y + 58 + idx * 22);
      });

      y += 126;
    }
    return;
  }

  const participants = stats.topParticipants.slice(0, 5);
  const maxCount = participants[0]?.count ?? 1;

  // Sculpted Top-3 Podium (#2 left, #1 center, #3 right)
  const podiumAreaH = 224;
  const colGap = 10;
  const colW = (fullW - colGap * 2) / 3;
  const podiumOrder = [
    { rank: 2, p: participants[1], x: padX, h: 168, isFirst: false },
    { rank: 1, p: participants[0], x: padX + colW + colGap, h: 204, isFirst: true },
    { rank: 3, p: participants[2], x: padX + (colW + colGap) * 2, h: 150, isFirst: false },
  ];

  for (const slot of podiumOrder) {
    if (!slot.p) {
      continue;
    }
    const cardY = startY + (podiumAreaH - slot.h);
    drawSurfacePanel(
      ctx,
      slot.x,
      cardY,
      colW,
      slot.h,
      18,
      slot.isFirst ? palette.badgeBg : palette.cardBg,
      slot.isFirst ? palette.accent : palette.cardBorder,
      slot.isFirst ? 1.8 : 1.25,
    );

    if (slot.isFirst) {
      drawCrownIcon(ctx, slot.x + colW / 2, cardY + 24, palette.accent);
    }

    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = slot.isFirst ? palette.accent : palette.textSecondary;
    ctx.font = '700 13px Inter, sans-serif';
    ctx.fillText(`#${slot.rank}`, slot.x + colW / 2, cardY + (slot.isFirst ? 50 : 28));

    ctx.fillStyle = palette.textPrimary;
    ctx.font = '700 22px Inter, sans-serif';
    ctx.fillText(slot.p.count.toLocaleString('ru-RU'), slot.x + colW / 2, cardY + slot.h - 54);

    ctx.fillStyle = slot.isFirst ? palette.accent : palette.accentSecondary;
    ctx.font = '600 12px Inter, sans-serif';
    ctx.fillText(`${slot.p.sharePct}%`, slot.x + colW / 2, cardY + slot.h - 32);

    ctx.fillStyle = palette.textPrimary;
    ctx.font = '600 13px Inter, sans-serif';
    const shortName = truncateSingleLine(ctx, slot.p.name, colW - 18, false);
    ctx.fillText(shortName, slot.x + colW / 2, cardY + slot.h - 14);
    ctx.restore();
  }

  // Ranks #4 and #5
  let listY = startY + podiumAreaH + 18;
  for (let i = 3; i < participants.length; i += 1) {
    const p = participants[i];
    drawSurfacePanel(ctx, padX, listY, fullW, 86, 16, palette.cardBg, palette.cardBorder);

    ctx.fillStyle = palette.textPrimary;
    ctx.font = '600 15px Inter, sans-serif';
    ctx.fillText(
      truncateSingleLine(ctx, `${i + 1}. ${p.name}`, fullW - 150, false),
      padX + 18,
      listY + 32,
    );

    ctx.save();
    ctx.textAlign = 'right';
    ctx.fillStyle = palette.accent;
    ctx.font = '700 14px Inter, sans-serif';
    ctx.fillText(`${p.count} (${p.sharePct}%)`, padX + fullW - 18, listY + 32);
    ctx.restore();

    const barW = fullW - 36;
    ctx.fillStyle = palette.chartBar;
    drawRoundedRect(ctx, padX + 18, listY + 52, barW, 10, 5);
    ctx.fill();

    ctx.fillStyle = palette.accentSecondary;
    drawRoundedRect(ctx, padX + 18, listY + 52, Math.max(12, (p.count / maxCount) * barW), 10, 5);
    ctx.fill();

    listY += 98;
  }

  // Midnight Champion spotlight
  if (stats.midnightChampion) {
    const nightY = Math.max(listY + 8, startY + 436);
    drawSurfacePanel(ctx, padX, nightY, fullW, 118, 18, palette.badgeBg, palette.accent, 1.5);

    drawCrescentMoon(ctx, padX + 40, nightY + 58, 18, palette.accent);
    drawSparkleStar(ctx, padX + 60, nightY + 38, 6, palette.accentSecondary);

    ctx.fillStyle = palette.badgeText;
    ctx.font = '700 12px Inter, sans-serif';
    ctx.fillText('ГЛАВНЫЙ ПОЛУНОЧНИК (00:00–05:00)', padX + 82, nightY + 38);

    ctx.fillStyle = palette.textPrimary;
    ctx.font = '700 19px Inter, sans-serif';
    ctx.fillText(
      truncateSingleLine(ctx, stats.midnightChampion.name, fullW - 104, false),
      padX + 82,
      nightY + 68,
    );

    ctx.fillStyle = palette.accent;
    ctx.font = '600 14px Inter, sans-serif';
    ctx.fillText(
      `${stats.midnightChampion.count.toLocaleString('ru-RU')} ночных сообщений`,
      padX + 82,
      nightY + 94,
    );
  }
}

function drawCard3Rhythm(
  ctx: CanvasRenderingContext2D,
  palette: CardThemePalette,
  stats: StatsPayload,
): void {
  const startY = drawPosterHeader(ctx, palette, stats, 2, 'Ритм и пиковое время');
  const padX = 32;
  const fullW = PREVIEW_WIDTH - padX * 2;
  const halfW = (fullW - 14) / 2;

  drawMiniStatCard(
    ctx,
    palette,
    padX,
    startY,
    halfW,
    114,
    'Пиковый час',
    `${String(stats.peakHour).padStart(2, '0')}:00`,
    palette.accent,
  );
  drawMiniStatCard(
    ctx,
    palette,
    padX + halfW + 14,
    startY,
    halfW,
    114,
    'Пиковый день',
    FULL_WEEKDAYS[stats.peakWeekday] ?? 'Понедельник',
    palette.accentSecondary,
  );

  // 12-Month chart
  const chartY = startY + 130;
  const chartH = 290;
  drawSurfacePanel(ctx, padX, chartY, fullW, chartH, 20, palette.cardBg, palette.cardBorder);

  ctx.fillStyle = palette.textSecondary;
  ctx.font = '700 12px Inter, sans-serif';
  ctx.fillText('АКТИВНОСТЬ ПО МЕСЯЦАМ 2026', padX + 20, chartY + 32);

  const maxMonth = Math.max(1, ...stats.monthlyDistribution);
  const barAreaW = fullW - 40;
  const barStep = barAreaW / 12;
  const barW = Math.max(16, barStep - 10);
  const baseLineY = chartY + chartH - 42;
  const maxBarH = 166;

  for (let m = 0; m < 12; m += 1) {
    const val = stats.monthlyDistribution[m] ?? 0;
    const isPeak = val === maxMonth && val > 0;
    const h = Math.max(8, (val / maxMonth) * maxBarH);
    const x = padX + 20 + m * barStep + (barStep - barW) / 2;

    if (isPeak) {
      const grad = ctx.createLinearGradient(0, baseLineY - h, 0, baseLineY);
      grad.addColorStop(0, palette.chartBarPeak);
      grad.addColorStop(1, palette.accentSecondary);
      ctx.fillStyle = grad;
    } else {
      ctx.fillStyle = palette.chartBar;
    }
    drawRoundedRect(ctx, x, baseLineY - h, barW, h, 6);
    ctx.fill();

    ctx.save();
    ctx.textAlign = 'center';
    if (isPeak) {
      ctx.fillStyle = palette.accent;
      ctx.font = '700 11px Inter, sans-serif';
      ctx.fillText(String(val), x + barW / 2, baseLineY - h - 8);
    }
    ctx.fillStyle = isPeak ? palette.textPrimary : palette.textSecondary;
    ctx.font = isPeak ? '700 12px Inter, sans-serif' : '600 12px Inter, sans-serif';
    ctx.fillText(MONTH_NAMES[m] ?? '', x + barW / 2, baseLineY + 22);
    ctx.restore();
  }

  // 24-Hour circadian strip
  const hourY = chartY + chartH + 16;
  const hourH = 204;
  drawSurfacePanel(ctx, padX, hourY, fullW, hourH, 20, palette.cardBg, palette.cardBorder);

  ctx.fillStyle = palette.textSecondary;
  ctx.font = '700 12px Inter, sans-serif';
  ctx.fillText('СУТОЧНЫЙ РИТМ (00:00 — 23:00)', padX + 20, hourY + 32);

  const maxHour = Math.max(1, ...stats.hourlyDistribution);
  const hStep = barAreaW / 24;
  const hBarW = Math.max(9, hStep - 4);
  const hBaseY = hourY + hourH - 42;

  for (let h = 0; h < 24; h += 1) {
    const val = stats.hourlyDistribution[h] ?? 0;
    const barH = Math.max(6, (val / maxHour) * 102);
    const x = padX + 20 + h * hStep;
    const isPeak = h === stats.peakHour && val > 0;
    const isNight = h < 5;
    ctx.fillStyle = isPeak ? palette.chartBarPeak : isNight ? palette.accentSecondary : palette.chartBar;
    drawRoundedRect(ctx, x, hBaseY - barH, hBarW, barH, 3);
    ctx.fill();
  }

  ctx.fillStyle = palette.textSecondary;
  ctx.font = '600 11px Inter, sans-serif';
  const ticks: Array<{ label: string; ratio: number }> = [
    { label: '00:00', ratio: 0 },
    { label: '06:00', ratio: 0.25 },
    { label: '12:00', ratio: 0.5 },
    { label: '18:00', ratio: 0.75 },
    { label: '23:00', ratio: 1 },
  ];
  for (const tick of ticks) {
    ctx.save();
    ctx.textAlign = tick.ratio === 0 ? 'left' : tick.ratio === 1 ? 'right' : 'center';
    ctx.fillText(tick.label, padX + 20 + barAreaW * tick.ratio, hourY + hourH - 16);
    ctx.restore();
  }
}

function drawCard4Lexicon(
  ctx: CanvasRenderingContext2D,
  palette: CardThemePalette,
  stats: StatsPayload,
): void {
  const startY = drawPosterHeader(ctx, palette, stats, 3, 'Слова и эмоции года');
  const padX = 32;
  const fullW = PREVIEW_WIDTH - padX * 2;

  ctx.fillStyle = palette.textSecondary;
  ctx.font = '700 12px Inter, sans-serif';
  ctx.fillText('ТОП-5 ЭМОДЗИ И РЕАКЦИЙ', padX, startY + 14);

  const emojis = stats.topEmojis.slice(0, 5);
  const emojiRowY = startY + 28;
  const emojiH = 122;

  if (emojis.length === 0) {
    drawSurfacePanel(ctx, padX, emojiRowY, fullW, emojiH, 18, palette.cardBg, palette.cardBorder);
    ctx.fillStyle = palette.textSecondary;
    ctx.font = '400 15px Inter, sans-serif';
    ctx.fillText('Реакции и эмодзи не найдены', padX + 20, emojiRowY + 68);
  } else {
    const gap = 10;
    const tileW = (fullW - gap * (emojis.length - 1)) / emojis.length;
    emojis.forEach((em, idx) => {
      const ex = padX + idx * (tileW + gap);
      drawSurfacePanel(
        ctx,
        ex,
        emojiRowY,
        tileW,
        emojiH,
        16,
        idx === 0 ? palette.badgeBg : palette.cardBg,
        idx === 0 ? palette.accent : palette.cardBorder,
        idx === 0 ? 1.6 : 1.25,
      );

      ctx.save();
      ctx.textAlign = 'center';
      ctx.font = '400 34px Inter, sans-serif';
      ctx.fillStyle = palette.textPrimary;
      ctx.fillText(em.emoji, ex + tileW / 2, emojiRowY + 62);

      ctx.font = '700 14px Inter, sans-serif';
      ctx.fillStyle = idx === 0 ? palette.accent : palette.textSecondary;
      ctx.fillText(String(em.count), ex + tileW / 2, emojiRowY + 98);
      ctx.restore();
    });
  }

  // Top-10 Words card
  const wordsY = emojiRowY + emojiH + 18;
  const wordsH = 472;
  drawSurfacePanel(ctx, padX, wordsY, fullW, wordsH, 20, palette.cardBg, palette.cardBorder);

  ctx.fillStyle = palette.textSecondary;
  ctx.font = '700 12px Inter, sans-serif';
  ctx.fillText('ТОП-10 КЛЮЧЕВЫХ СЛОВ ГОДА', padX + 20, wordsY + 32);

  const words = stats.topWords.slice(0, 10);
  if (words.length === 0) {
    ctx.fillStyle = palette.textSecondary;
    ctx.font = '400 15px Inter, sans-serif';
    ctx.fillText('Недостаточно текстовых сообщений', padX + 20, wordsY + 76);
    return;
  }

  // Top-3 visual highlight pills
  const top3 = words.slice(0, 3);
  const chipGap = 10;
  const chipW = (fullW - 40 - chipGap * (top3.length - 1)) / Math.max(1, top3.length);
  top3.forEach((w, idx) => {
    const cx = padX + 20 + idx * (chipW + chipGap);
    drawSurfacePanel(
      ctx,
      cx,
      wordsY + 48,
      chipW,
      78,
      14,
      idx === 0 ? palette.badgeBg : palette.cardBg,
      idx === 0 ? palette.accent : palette.cardBorder,
    );

    ctx.fillStyle = idx === 0 ? palette.accent : palette.accentSecondary;
    ctx.font = '700 11px Inter, sans-serif';
    ctx.fillText(`#${idx + 1} • ${w.count}`, cx + 12, wordsY + 72);

    ctx.fillStyle = palette.textPrimary;
    ctx.font = '700 17px Inter, sans-serif';
    ctx.fillText(truncateSingleLine(ctx, w.word, chipW - 24, false), cx + 12, wordsY + 104);
  });

  // Ranks #4–#10 ranked bars
  const maxWCount = words[0]?.count ?? 1;
  words.slice(3).forEach((w, idx) => {
    const rank = idx + 4;
    const rowY = wordsY + 162 + idx * 44;

    ctx.fillStyle = palette.textPrimary;
    ctx.font = '600 15px Inter, sans-serif';
    ctx.fillText(
      truncateSingleLine(ctx, `${rank}. ${w.word}`, 196, false),
      padX + 20,
      rowY,
    );

    const barX = padX + 224;
    const maxBarW = fullW - 310;
    ctx.fillStyle = palette.chartBar;
    drawRoundedRect(ctx, barX, rowY - 12, maxBarW, 12, 6);
    ctx.fill();

    ctx.fillStyle = palette.accentSecondary;
    drawRoundedRect(ctx, barX, rowY - 12, Math.max(12, (w.count / maxWCount) * maxBarW), 12, 6);
    ctx.fill();

    ctx.save();
    ctx.textAlign = 'right';
    ctx.fillStyle = palette.textSecondary;
    ctx.font = '700 13px Inter, sans-serif';
    ctx.fillText(String(w.count), padX + fullW - 20, rowY);
    ctx.restore();
  });
}

function drawCard5Quotes(
  ctx: CanvasRenderingContext2D,
  palette: CardThemePalette,
  stats: StatsPayload,
): void {
  const startY = drawPosterHeader(ctx, palette, stats, 4, 'Яркие цитаты 2026');
  const padX = 32;
  const fullW = PREVIEW_WIDTH - padX * 2;
  const quotes = stats.quotes.slice(0, 4);

  if (quotes.length === 0) {
    drawSurfacePanel(ctx, padX, startY, fullW, 150, 18, palette.cardBg, palette.cardBorder);
    ctx.fillStyle = palette.textSecondary;
    ctx.font = '400 16px Inter, sans-serif';
    ctx.fillText('Подходящих текстовых цитат не найдено.', padX + 22, startY + 76);
    return;
  }

  let y = startY;
  quotes.forEach((quote, idx) => {
    const boxH = 142;
    drawSurfacePanel(ctx, padX, y, fullW, boxH, 18, palette.cardBg, palette.cardBorder);

    // Left vertical accent stripe
    ctx.fillStyle = idx % 2 === 0 ? palette.accent : palette.accentSecondary;
    drawRoundedRect(ctx, padX + 14, y + 18, 4, boxH - 36, 2);
    ctx.fill();

    // Index badge in top-right
    ctx.save();
    ctx.textAlign = 'right';
    ctx.fillStyle = palette.textSecondary;
    ctx.font = '700 12px Inter, sans-serif';
    ctx.fillText(`0${idx + 1}`, padX + fullW - 18, y + 30);
    ctx.restore();

    ctx.fillStyle = palette.accent;
    ctx.font = '700 26px Inter, sans-serif';
    ctx.fillText('«', padX + 28, y + 38);

    ctx.fillStyle = palette.textPrimary;
    ctx.font = '400 15px Inter, sans-serif';
    const lines = wrapLines(ctx, `${quote}»`, fullW - 64, 4);
    lines.forEach((line, lineIdx) => {
      ctx.fillText(line, padX + 34, y + 60 + lineIdx * 22);
    });

    y += boxH + 14;
  });
}

export async function renderPreviewCard(
  canvas: HTMLCanvasElement,
  cardIndex: number,
  stats: StatsPayload,
  themeId: CardTheme,
  brandDomain = import.meta.env.VITE_BRAND_DOMAIN || 'tg-wrapped-2026.online',
): Promise<void> {
  if (typeof document !== 'undefined' && 'fonts' in document) {
    await document.fonts.ready;
  }

  lockCanvasExport(canvas);
  canvas.width = PREVIEW_WIDTH;
  canvas.height = PREVIEW_HEIGHT;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return;
  }

  ctx.textAlign = 'left';
  const palette = CARD_THEMES[themeId];
  drawPosterBackdrop(ctx, palette, themeId);

  switch (cardIndex) {
    case 0:
      drawCard1Overview(ctx, palette, stats);
      break;
    case 1:
      drawCard2Heroes(ctx, palette, stats);
      break;
    case 2:
      drawCard3Rhythm(ctx, palette, stats);
      break;
    case 3:
      drawCard4Lexicon(ctx, palette, stats);
      break;
    case 4:
    default:
      drawCard5Quotes(ctx, palette, stats);
      break;
  }

  // Clean poster footer inside preview card
  ctx.strokeStyle = palette.cardBorder;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(32, PREVIEW_HEIGHT - 54);
  ctx.lineTo(PREVIEW_WIDTH - 32, PREVIEW_HEIGHT - 54);
  ctx.stroke();

  ctx.fillStyle = palette.textSecondary;
  ctx.font = '600 12px Inter, sans-serif';
  ctx.fillText(brandDomain, 32, PREVIEW_HEIGHT - 30);

  ctx.save();
  ctx.textAlign = 'right';
  ctx.fillStyle = palette.accent;
  ctx.font = '700 12px Inter, sans-serif';
  ctx.fillText('ПРЕВЬЮ 540×960', PREVIEW_WIDTH - 32, PREVIEW_HEIGHT - 30);
  ctx.restore();

  // Holographic iridescent watermark baked into pixel buffer
  drawIridescentWatermark(ctx, PREVIEW_WIDTH, PREVIEW_HEIGHT, themeId, brandDomain);
}
