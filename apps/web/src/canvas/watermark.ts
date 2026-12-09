import type { CardTheme } from '../types/stats';

const LOCKED_CANVASES = new WeakSet<HTMLCanvasElement>();

const DARK_SPECTRUM_RGB: readonly [number, number, number][] = [
  [0, 229, 255],   // cyan
  [232, 121, 249], // violet-magenta
  [255, 77, 109],  // coral-rose
  [255, 209, 64],  // warm gold
  [16, 224, 154],  // emerald-mint
  [56, 189, 248],  // electric blue
  [217, 70, 239],  // magenta
  [34, 211, 238],  // bright cyan
];

const LIGHT_SPECTRUM_RGB: readonly [number, number, number][] = [
  [2, 132, 199],   // deep sky blue
  [192, 38, 211],  // vibrant magenta
  [225, 29, 72],   // crimson rose
  [217, 119, 6],   // amber gold
  [5, 150, 105],   // emerald green
  [79, 70, 229],   // indigo violet
  [219, 39, 119],  // hot pink
  [8, 145, 178],   // teal cyan
];

function createPrismaticGradient(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  themeId: CardTheme,
  alpha: number,
  phaseOffset: number,
): CanvasGradient {
  const stops = themeId === 'office_minimal' ? LIGHT_SPECTRUM_RGB : DARK_SPECTRUM_RGB;
  const grad = ctx.createLinearGradient(x0, y0, x1, y1);
  const count = stops.length;

  for (let i = 0; i < count; i += 1) {
    const shifted = stops[(i + phaseOffset) % count];
    const ratio = i / (count - 1);
    grad.addColorStop(ratio, `rgba(${shifted[0]}, ${shifted[1]}, ${shifted[2]}, ${alpha})`);
  }

  return grad;
}

/**
 * Locks a preview canvas instance against casual pixel/blob extraction via browser extensions
 * or DevTools one-liners (`canvas.toDataURL` / `canvas.toBlob`), while leaving 2D context drawing
 * and inspection intact.
 */
export function lockCanvasExport(canvas: HTMLCanvasElement): void {
  if (LOCKED_CANVASES.has(canvas)) {
    return;
  }

  LOCKED_CANVASES.add(canvas);

  Object.defineProperties(canvas, {
    toDataURL: {
      value: () => '',
      writable: false,
      configurable: false,
    },
    toBlob: {
      value: (callback: BlobCallback) => {
        if (typeof callback === 'function') {
          callback(null);
        }
      },
      writable: false,
      configurable: false,
    },
  });
}

/**
 * Renders a dense, multi-layer holographic iridescent watermark across preview cards.
 * Uses phase-shifted chromatic gradients + opposing strokes + guilloche security waves
 * so color-keying / uniform tint removal cannot erase it.
 */
export function drawIridescentWatermark(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  themeId: CardTheme,
  brandDomain: string,
): void {
  const isLight = themeId === 'office_minimal';
  const gridFillAlpha = isLight ? 0.34 : 0.38;
  const gridStrokeAlpha = isLight ? 0.26 : 0.3;
  const sealFillAlpha = isLight ? 0.54 : 0.56;
  const sealStrokeAlpha = isLight ? 0.38 : 0.42;
  const waveAlpha = isLight ? 0.22 : 0.24;

  ctx.save();
  // Keep outer 18px perimeter untouched (preserves card border & clean outer pixels)
  ctx.beginPath();
  ctx.rect(18, 18, width - 36, height - 36);
  ctx.clip();

  // Layer 1: Diagonal holographic guilloche security waves
  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.rotate(-Math.PI / 6);
  ctx.lineWidth = 1.5;

  let waveIdx = 0;
  for (let row = -540; row <= 540; row += 95) {
    ctx.strokeStyle = createPrismaticGradient(
      ctx,
      -460,
      row - 16,
      460,
      row + 16,
      themeId,
      waveAlpha,
      waveIdx,
    );
    ctx.beginPath();
    for (let x = -480; x <= 480; x += 24) {
      const y = row + Math.sin(x * 0.035 + waveIdx * 0.9) * 11;
      if (x === -480) {
        ctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
    }
    ctx.stroke();
    waveIdx += 1;
  }
  ctx.restore();

  // Layer 2: Staggered iridescent text lattice with opposing fill & stroke phases
  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.rotate(-Math.PI / 6);
  ctx.font = '700 21px Inter, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const gridLabel = `${brandDomain} • ПРЕВЬЮ`;

  let rowIdx = 0;
  for (let row = -520; row <= 520; row += 116) {
    const staggerX = rowIdx % 2 === 1 ? 125 : 0;
    ctx.fillStyle = createPrismaticGradient(
      ctx,
      -460,
      row - 24,
      460,
      row + 24,
      themeId,
      gridFillAlpha,
      rowIdx,
    );
    ctx.strokeStyle = createPrismaticGradient(
      ctx,
      460,
      row - 24,
      -460,
      row + 24,
      themeId,
      gridStrokeAlpha,
      rowIdx + 4,
    );
    ctx.lineWidth = 1.15;

    for (let col = -460 + staggerX; col <= 460; col += 255) {
      ctx.strokeText(gridLabel, col, row);
      ctx.fillText(gridLabel, col, row);
    }
    rowIdx += 1;
  }
  ctx.restore();

  // Layer 3: Prominent central holographic verification seal
  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.rotate((-26 * Math.PI) / 180);

  const bandW = 440;
  const bandHalfH = 27;
  ctx.strokeStyle = createPrismaticGradient(
    ctx,
    -bandW / 2,
    0,
    bandW / 2,
    0,
    themeId,
    sealStrokeAlpha,
    2,
  );
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-bandW / 2, -bandHalfH);
  ctx.lineTo(bandW / 2, -bandHalfH);
  ctx.moveTo(-bandW / 2, bandHalfH);
  ctx.lineTo(bandW / 2, bandHalfH);
  ctx.stroke();

  const sealLabel = `ПРЕВЬЮ • ${brandDomain}`;
  ctx.font = '700 25px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = createPrismaticGradient(
    ctx,
    -230,
    -18,
    230,
    18,
    themeId,
    sealFillAlpha,
    1,
  );
  ctx.strokeStyle = createPrismaticGradient(
    ctx,
    230,
    18,
    -230,
    -18,
    themeId,
    sealStrokeAlpha,
    5,
  );
  ctx.lineWidth = 1.6;
  ctx.strokeText(sealLabel, 0, 1);
  ctx.fillText(sealLabel, 0, 1);
  ctx.restore();

  ctx.restore();
}
