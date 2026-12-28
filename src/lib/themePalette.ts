import type { AdaptiveCardPalette } from './prefs';

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface HslColor {
  h: number;
  s: number;
  l: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function rgbToHsl(r: number, g: number, b: number): HslColor {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  const l = (max + min) / 2;
  if (delta === 0) return { h: 0, s: 0, l };
  const s = delta / (1 - Math.abs(2 * l - 1));
  let h: number;
  if (max === rn) h = ((gn - bn) / delta) % 6;
  else if (max === gn) h = (bn - rn) / delta + 2;
  else h = (rn - gn) / delta + 4;
  h *= 60;
  if (h < 0) h += 360;
  return { h, s, l };
}

export function hslToRgb(h: number, s: number, l: number): RgbColor {
  const hue = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = l - c / 2;
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hue < 60) {
    r1 = c;
    g1 = x;
  } else if (hue < 120) {
    r1 = x;
    g1 = c;
  } else if (hue < 180) {
    g1 = c;
    b1 = x;
  } else if (hue < 240) {
    g1 = x;
    b1 = c;
  } else if (hue < 300) {
    r1 = x;
    b1 = c;
  } else {
    r1 = c;
    b1 = x;
  }
  return {
    r: Math.round((r1 + m) * 255),
    g: Math.round((g1 + m) * 255),
    b: Math.round((b1 + m) * 255),
  };
}

function channelLuminance(value: number): number {
  const s = value / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(c: RgbColor): number {
  return (
    0.2126 * channelLuminance(c.r) +
    0.7152 * channelLuminance(c.g) +
    0.0722 * channelLuminance(c.b)
  );
}

export function contrastRatio(a: RgbColor, b: RgbColor): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

function rgb(c: RgbColor): string {
  return `rgb(${c.r}, ${c.g}, ${c.b})`;
}

function rgba(c: RgbColor, alpha: number): string {
  return `rgba(${c.r}, ${c.g}, ${c.b}, ${alpha})`;
}

const HUE_BINS = 12;

/**
 * Extracts a complete adaptive theme palette from RGBA image pixels.
 *
 * - Overall image luminance decides light (Paper-like) vs dark (Obsidian-like).
 * - The average hue/saturation tints app surfaces, cards and borders so the
 *   chrome feels derived from the artwork.
 * - The dominant chromatic hue (weighted by saturation and mid-tone presence)
 *   becomes the accent, contrast-adjusted until it stays readable on the
 *   generated surface.
 * - Transparent/empty images return null so the caller can fall back to the
 *   default theme.
 */
export function buildPaletteFromImage(pixels: ArrayLike<number>): AdaptiveCardPalette | null {
  const binWeight = new Float64Array(HUE_BINS);
  const binR = new Float64Array(HUE_BINS);
  const binG = new Float64Array(HUE_BINS);
  const binB = new Float64Array(HUE_BINS);
  let totalWeight = 0;
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let sumLuma = 0;

  for (let i = 0; i + 3 < pixels.length; i += 4) {
    const r = pixels[i];
    const g = pixels[i + 1];
    const b = pixels[i + 2];
    const alpha = pixels[i + 3] / 255;
    if (alpha <= 0.04) continue;

    totalWeight += alpha;
    sumR += r * alpha;
    sumG += g * alpha;
    sumB += b * alpha;
    sumLuma += (0.2126 * r + 0.7152 * g + 0.0722 * b) * alpha;

    const hsl = rgbToHsl(r, g, b);
    if (hsl.s > 0.12 && hsl.l > 0.06 && hsl.l < 0.94) {
      // Favor saturated mid-tones; near-black/near-white pixels mostly carry
      // texture noise rather than the identity color of the image.
      const midWeight = Math.max(0.15, 1 - Math.abs(hsl.l - 0.5) * 1.1);
      const weight = alpha * hsl.s * midWeight;
      const bin = Math.min(HUE_BINS - 1, Math.floor(hsl.h / (360 / HUE_BINS)));
      binWeight[bin] += weight;
      binR[bin] += r * weight;
      binG[bin] += g * weight;
      binB[bin] += b * weight;
    }
  }

  if (totalWeight <= 0) return null;

  const avgRgb: RgbColor = {
    r: sumR / totalWeight,
    g: sumG / totalWeight,
    b: sumB / totalWeight,
  };
  const avgLuma = sumLuma / totalWeight;
  const avgHsl = rgbToHsl(avgRgb.r, avgRgb.g, avgRgb.b);
  const isDark = avgLuma < 128;

  let bestBin = -1;
  let bestWeight = 0;
  for (let i = 0; i < HUE_BINS; i++) {
    if (binWeight[i] > bestWeight) {
      bestWeight = binWeight[i];
      bestBin = i;
    }
  }
  const hasChroma = bestBin >= 0 && bestWeight / totalWeight > 0.002;
  let dominantHsl: HslColor | null = null;
  if (hasChroma) {
    dominantHsl = rgbToHsl(
      binR[bestBin] / bestWeight,
      binG[bestBin] / bestWeight,
      binB[bestBin] / bestWeight
    );
  }

  // Surface tint follows the image's overall hue; fall back to a warm paper
  // hue (light) or cool slate-blue hue (dark) when the image is grayscale.
  const tinted = avgHsl.s >= 0.07;
  const surfaceHue = tinted
    ? avgHsl.h
    : hasChroma && dominantHsl
      ? dominantHsl.h
      : isDark
        ? 220
        : 38;
  const neutralSurface = !tinted && !hasChroma;
  const surfaceSat = neutralSurface
    ? isDark
      ? 0.22
      : 0.28
    : clamp(avgHsl.s * 1.12 + 0.05, 0.16, 0.5);

  const appBgHsl: HslColor = isDark
    ? { h: surfaceHue, s: clamp(surfaceSat, 0.2, 0.5), l: 0.08 }
    : { h: surfaceHue, s: clamp(surfaceSat, 0.16, 0.55), l: 0.952 };
  const appSurfaceHsl: HslColor = isDark
    ? { h: surfaceHue, s: clamp(surfaceSat * 1.05, 0.22, 0.52), l: 0.135 }
    : { h: surfaceHue, s: clamp(surfaceSat * 1.08, 0.2, 0.58), l: 0.918 };
  const cardBgHsl: HslColor = isDark
    ? { h: surfaceHue, s: clamp(surfaceSat * 0.95, 0.18, 0.48), l: 0.1 }
    : { h: surfaceHue, s: clamp(surfaceSat * 0.85, 0.14, 0.5), l: 0.955 };
  const cardFgHsl: HslColor = isDark
    ? { h: surfaceHue, s: clamp(surfaceSat * 0.25, 0.04, 0.2), l: 0.96 }
    : { h: surfaceHue, s: clamp(surfaceSat * 0.55, 0.06, 0.28), l: 0.105 };
  const cardMutedHsl: HslColor = isDark
    ? { h: surfaceHue, s: clamp(surfaceSat * 0.35, 0.05, 0.2), l: 0.7 }
    : { h: surfaceHue, s: clamp(surfaceSat * 0.35, 0.04, 0.18), l: 0.33 };

  const appBgRgb = hslToRgb(appBgHsl.h, appBgHsl.s, appBgHsl.l);
  const appSurfaceRgb = hslToRgb(appSurfaceHsl.h, appSurfaceHsl.s, appSurfaceHsl.l);
  const cardBgRgb = hslToRgb(cardBgHsl.h, cardBgHsl.s, cardBgHsl.l);
  const cardFgRgb = hslToRgb(cardFgHsl.h, cardFgHsl.s, cardFgHsl.l);
  const cardMutedRgb = hslToRgb(cardMutedHsl.h, cardMutedHsl.s, cardMutedHsl.l);

  let accentHsl: HslColor;
  if (dominantHsl) {
    accentHsl = {
      h: dominantHsl.h,
      s: clamp(dominantHsl.s * 1.2 + 0.14, 0.58, 0.88),
      l: isDark ? 0.7 : 0.44,
    };
  } else {
    // No chromatic signal: keep the default cobalt/sky accent family.
    accentHsl = isDark ? { h: 213, s: 0.86, l: 0.7 } : { h: 224, s: 0.76, l: 0.44 };
  }
  let accentRgb = hslToRgb(accentHsl.h, accentHsl.s, accentHsl.l);
  for (let attempt = 0; attempt < 20; attempt++) {
    if (contrastRatio(accentRgb, appBgRgb) >= 4.5) break;
    const nextL = isDark
      ? Math.min(0.92, accentHsl.l + 0.025)
      : Math.max(0.16, accentHsl.l - 0.025);
    if (nextL === accentHsl.l) break;
    accentHsl = { ...accentHsl, l: nextL };
    accentRgb = hslToRgb(accentHsl.h, accentHsl.s, accentHsl.l);
  }

  const strapRgb = hslToRgb(
    accentHsl.h,
    clamp(accentHsl.s * 0.85, 0.45, 0.8),
    isDark ? 0.27 : 0.36
  );

  return {
    isDark,
    appBg: rgb(appBgRgb),
    appSurface: rgb(appSurfaceRgb),
    appLine: rgba(cardFgRgb, isDark ? 0.2 : 0.13),
    cardBg: rgba(cardBgRgb, isDark ? 0.86 : 0.92),
    cardFg: rgb(cardFgRgb),
    cardMuted: rgb(cardMutedRgb),
    cardBorder: rgba(cardFgRgb, isDark ? 0.24 : 0.15),
    cardAccent: rgb(accentRgb),
    cardPillBg: rgba(accentRgb, isDark ? 0.16 : 0.1),
    strapColor: rgb(strapRgb),
  };
}

/**
 * Loads an image (preset asset or uploaded data URL), samples it on a small
 * offscreen canvas and derives the adaptive theme palette. Resolves to null
 * when the image cannot be sampled so callers can use the default theme.
 */
export function extractImagePalette(src: string): Promise<AdaptiveCardPalette | null> {
  return new Promise((resolve) => {
    if (typeof Image === 'undefined' || typeof document === 'undefined') {
      resolve(null);
      return;
    }
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      try {
        const size = 48;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const pixels = ctx.getImageData(0, 0, size, size).data;
        resolve(buildPaletteFromImage(pixels));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}
