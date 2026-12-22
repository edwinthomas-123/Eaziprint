export type FaceEnhancePreset = 'off' | 'natural' | 'studio' | 'hd';

export interface FaceEnhanceParams {
  /** 0..1 skin smoothing preserving eyes/hair/lips edges */
  skinSmooth: number;
  /** 0..1 unsharp mask clarity & eye/hair crispness */
  clarity: number;
  /** 0..1 adaptive exposure & shadow lift */
  brighten: number;
  /** 0..1 auto white-balance & natural healthy tone */
  colorBalance: number;
}

export const FACE_ENHANCE_PRESETS: Record<
  FaceEnhancePreset,
  { label: string; desc: string; params: FaceEnhanceParams }
> = {
  off: {
    label: 'Original',
    desc: 'No face changes',
    params: { skinSmooth: 0, clarity: 0, brighten: 0, colorBalance: 0 },
  },
  natural: {
    label: 'Natural',
    desc: 'Soft clean finish',
    params: { skinSmooth: 0.35, clarity: 0.35, brighten: 0.35, colorBalance: 0.4 },
  },
  studio: {
    label: 'Studio Glow',
    desc: 'Bright & smooth skin',
    params: { skinSmooth: 0.6, clarity: 0.55, brighten: 0.65, colorBalance: 0.65 },
  },
  hd: {
    label: 'HD Clear',
    desc: 'Fix blurry / dim photos',
    params: { skinSmooth: 0.4, clarity: 0.9, brighten: 0.72, colorBalance: 0.55 },
  },
};

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

/** Smooth 0..1 skin probability using YCbCr chroma ranges */
function skinWeight(r: number, g: number, b: number): number {
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  const y = 0.299 * r + 0.587 * g + 0.114 * b;
  if (y < 42 || y > 246) return 0;

  // Soft elliptical distance around typical skin tones (inclusive across diverse Indian/global complexions)
  const dCb = (cb - 105) / 26;
  const dCr = (cr - 150) / 24;
  const distSq = dCb * dCb + dCr * dCr;
  if (distSq >= 1.45) return 0;
  return distSq <= 0.7 ? 1 : Math.max(0, 1 - (distSq - 0.7) / 0.75);
}

/**
 * Enhances a portrait canvas (supports transparent cutout OR opaque photo!) completely offline:
 * - Adaptive shadow lift & brightness normalization (measures only opaque portrait pixels)
 * - Auto white-balance tint removal (subtle grey-world neutralization)
 * - Edge-preserving bilateral skin smoothing (keeps eyes, eyelashes, lips, beard & hair sharp)
 * - Halo-free unsharp-mask clarity boost for crisp 300/600 DPI printing
 */
export function enhancePortraitCanvas(
  source: HTMLImageElement | HTMLCanvasElement,
  preset: FaceEnhancePreset,
  /** 0..1 overall intensity multiplier */
  strength = 0.8
): HTMLCanvasElement {
  const sw =
    source instanceof HTMLImageElement
      ? source.naturalWidth || source.width
      : source.width;
  const sh =
    source instanceof HTMLImageElement
      ? source.naturalHeight || source.height
      : source.height;

  const MAX_DIM = 1024;
  const scale = Math.min(1, MAX_DIM / Math.max(sw, sh));
  const w = Math.max(16, Math.round(sw * scale));
  const h = Math.max(16, Math.round(sh * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(source, 0, 0, w, h);

  if (preset === 'off' || strength <= 0.01) {
    return canvas;
  }

  const base = FACE_ENHANCE_PRESETS[preset].params;
  const s = Math.max(0, Math.min(1, strength));
  const smoothAmt = base.skinSmooth * s;
  const clarityAmt = base.clarity * s;
  const brightenAmt = base.brighten * s;
  const balanceAmt = base.colorBalance * s;

  const imgData = ctx.getImageData(0, 0, w, h);
  const src = imgData.data;
  const total = w * h;

  // 1. Sample average luminance & RGB balance across opaque foreground pixels
  let lumSum = 0;
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let count = 0;
  const step = Math.max(1, Math.floor(Math.sqrt(total / 2500)));

  for (let i = 0; i < total; i += step) {
    const p = i * 4;
    if (src[p + 3] < 160) continue;
    const r = src[p];
    const g = src[p + 1];
    const b = src[p + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    lumSum += lum;
    rSum += r;
    gSum += g;
    bSum += b;
    count++;
  }

  const avgLum = count > 0 ? lumSum / count : 132;
  const avgR = count > 0 ? rSum / count : 128;
  const avgG = count > 0 ? gSum / count : 128;
  const avgB = count > 0 ? bSum / count : 128;
  const avgGray = (avgR + avgG + avgB) / 3;

  // Mild white-balance multipliers (clamped so natural warmth is preserved)
  const rGain = 1 + Math.max(-0.08, Math.min(0.08, (avgGray / Math.max(40, avgR) - 1) * 0.4)) * balanceAmt;
  const gGain = 1 + Math.max(-0.08, Math.min(0.08, (avgGray / Math.max(40, avgG) - 1) * 0.4)) * balanceAmt;
  const bGain = 1 + Math.max(-0.08, Math.min(0.08, (avgGray / Math.max(40, avgB) - 1) * 0.4)) * balanceAmt;

  // Gentle adaptive gamma lift for dark indoor photos
  const lumDeficit = Math.max(-0.1, Math.min(0.45, (148 - avgLum) / 148));
  const gamma = Math.max(0.72, Math.min(1.06, 1 - lumDeficit * 0.42 * brightenAmt));

  // Build gamma lookup table for instant speed
  const lut = new Uint8Array(256);
  for (let i = 0; i < 256; i++) {
    const norm = i / 255;
    let v = Math.pow(norm, gamma);
    // Gentle soft-S micro contrast
    const contrastPush = brightenAmt * 0.08;
    v = v + contrastPush * (v - 0.5) * (1 - Math.abs(v - 0.5) * 1.4);
    lut[i] = clampByte(v * 255);
  }

  // Pass A: exposure + white balance into working buffer
  const bal = new Uint8ClampedArray(src.length);
  for (let i = 0; i < total; i++) {
    const p = i * 4;
    const a = src[p + 3];
    if (a === 0) continue;
    bal[p] = lut[clampByte(src[p] * rGain)];
    bal[p + 1] = lut[clampByte(src[p + 1] * gGain)];
    bal[p + 2] = lut[clampByte(src[p + 2] * bGain)];
    bal[p + 3] = a;
  }

  // Pass B: fast separable 3-tap blur buffer used for both skin smoothing & unsharp mask
  const blur = new Uint8ClampedArray(bal.length);
  const temp = new Uint8ClampedArray(bal.length);
  const blurR = 2;

  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let wt = 0;
      for (let dx = -blurR; dx <= blurR; dx++) {
        const nx = Math.max(0, Math.min(w - 1, x + dx));
        const np = (row + nx) * 4;
        if (bal[np + 3] < 20) continue;
        const k = blurR + 1 - Math.abs(dx);
        sr += bal[np] * k;
        sg += bal[np + 1] * k;
        sb += bal[np + 2] * k;
        wt += k;
      }
      const p = (row + x) * 4;
      if (wt > 0) {
        temp[p] = sr / wt;
        temp[p + 1] = sg / wt;
        temp[p + 2] = sb / wt;
        temp[p + 3] = bal[p + 3];
      }
    }
  }

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let wt = 0;
      for (let dy = -blurR; dy <= blurR; dy++) {
        const ny = Math.max(0, Math.min(h - 1, y + dy));
        const np = (ny * w + x) * 4;
        if (temp[np + 3] < 20) continue;
        const k = blurR + 1 - Math.abs(dy);
        sr += temp[np] * k;
        sg += temp[np + 1] * k;
        sb += temp[np + 2] * k;
        wt += k;
      }
      const p = (y * w + x) * 4;
      if (wt > 0) {
        blur[p] = sr / wt;
        blur[p + 1] = sg / wt;
        blur[p + 2] = sb / wt;
        blur[p + 3] = bal[p + 3];
      }
    }
  }

  // Pass C: Combine edge-preserving skin smoothing + non-skin/feature clarity unsharp mask
  const out = imgData.data;
  const sharpGain = clarityAmt * 0.92;

  for (let i = 0; i < total; i++) {
    const p = i * 4;
    const a = bal[p + 3];
    if (a === 0) continue;

    const r = bal[p];
    const g = bal[p + 1];
    const b = bal[p + 2];

    const br = blur[p];
    const bg = blur[p + 1];
    const bb = blur[p + 2];

    const dr = r - br;
    const dg = g - bg;
    const db = b - bb;
    const edgeDiff = Math.sqrt(dr * dr + dg * dg + db * db);

    // Smooth ONLY flat skin areas (where local detail difference is small so eyes/brows/lips stay crisp!)
    const skin = smoothAmt > 0.01 ? skinWeight(r, g, b) : 0;
    const edgeProtect = edgeDiff > 24 ? 0 : 1 - edgeDiff / 24;
    const smoothMix = skin * edgeProtect * edgeProtect * smoothAmt * 0.72;

    // Gentle sharpening on real edges (eyes, hair strands, collar, glasses)
    const sharpWeight = edgeDiff > 5 && edgeDiff < 85 ? (1 - smoothMix) * sharpGain : 0;

    let nr = r + (br - r) * smoothMix + dr * sharpWeight;
    let ng = g + (bg - g) * smoothMix + dg * sharpWeight;
    let nb = b + (bb - b) * smoothMix + db * sharpWeight;

    // Subtle healthy skin radiance (+warmth on skin only during studio/natural)
    if (skin > 0.25 && brightenAmt > 0.1) {
      const lift = skin * brightenAmt * 6;
      nr += lift * 1.15;
      ng += lift * 0.92;
      nb += lift * 0.65;
    }

    out[p] = clampByte(nr);
    out[p + 1] = clampByte(ng);
    out[p + 2] = clampByte(nb);
    out[p + 3] = a;
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas;
}
