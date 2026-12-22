import { FilesetResolver, ImageSegmenter } from '@mediapipe/tasks-vision';

export interface BgRemovalOptions {
  /** 0..1 — lower keeps more faint hair/edges, higher removes more background */
  threshold: number;
  /** 0..12 px — edge feather softness */
  feather: number;
  /** -6..6 px — negative shrinks (erodes halo), positive expands */
  edgeShift: number;
  /** 0..1 — edge color decontamination to kill white/colored halos on hair */
  despill: number;
}

export interface DetectedPortraitMetrics {
  /** Normalized 0..1 bounding box in the source portrait canvas */
  headTopY: number;
  chinY: number;
  centerX: number;
  headWidth: number;
  shoulderY: number;
  shoulderWidth: number;
  personLeftX: number;
  personRightX: number;
  personTopY: number;
  personBottomY: number;
}

export interface SegmentationBundle {
  width: number;
  height: number;
  /** Float32 array of length width*height with person probability 0..1 */
  personMask: Float32Array;
  /** Optional multiclass labels (0 bg, 1 hair, 2 body-skin, 3 face-skin, 4 clothes, 5 other) */
  engine: 'multiclass' | 'selfie' | 'chroma';
  metrics: DetectedPortraitMetrics;
  /** Original RGB pixels (RGBA Uint8ClampedArray) at working size */
  sourceData: Uint8ClampedArray;
}

const MEDIAPIPE_WASM_CDN =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm';
const MULTICLASS_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite';
const SELFIE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';

let segmenterPromise: Promise<{
  segmenter: ImageSegmenter;
  kind: 'multiclass' | 'selfie';
}> | null = null;

async function getOrCreateSegmenter(
  onStatus?: (msg: string) => void
): Promise<{ segmenter: ImageSegmenter; kind: 'multiclass' | 'selfie' }> {
  if (segmenterPromise) return segmenterPromise;

  segmenterPromise = (async () => {
    onStatus?.('Loading studio cutout engine…');
    const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_CDN);

    try {
      const seg = await ImageSegmenter.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: MULTICLASS_MODEL_URL,
          delegate: 'GPU',
        },
        outputCategoryMask: true,
        outputConfidenceMasks: true,
        runningMode: 'IMAGE',
      });
      return { segmenter: seg, kind: 'multiclass' as const };
    } catch {
      try {
        const seg = await ImageSegmenter.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: MULTICLASS_MODEL_URL,
            delegate: 'CPU',
          },
          outputCategoryMask: true,
          outputConfidenceMasks: true,
          runningMode: 'IMAGE',
        });
        return { segmenter: seg, kind: 'multiclass' as const };
      } catch {
        // Fallback to lighter binary selfie segmenter
        const seg = await ImageSegmenter.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: SELFIE_MODEL_URL,
            delegate: 'CPU',
          },
          outputCategoryMask: false,
          outputConfidenceMasks: true,
          runningMode: 'IMAGE',
        });
        return { segmenter: seg, kind: 'selfie' as const };
      }
    }
  })().catch((err) => {
    segmenterPromise = null;
    throw err;
  });

  return segmenterPromise;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Smoothly resize a single-channel Float32 mask using bilinear sampling */
function upsampleMaskBilinear(
  src: Float32Array,
  sw: number,
  sh: number,
  dw: number,
  dh: number
): Float32Array {
  const out = new Float32Array(dw * dh);
  const xRatio = sw > 1 ? (sw - 1) / Math.max(1, dw - 1) : 0;
  const yRatio = sh > 1 ? (sh - 1) / Math.max(1, dh - 1) : 0;

  for (let y = 0; y < dh; y++) {
    const sy = y * yRatio;
    const y0 = Math.floor(sy);
    const y1 = Math.min(sh - 1, y0 + 1);
    const fy = sy - y0;
    const row0 = y0 * sw;
    const row1 = y1 * sw;
    const dstRow = y * dw;
    for (let x = 0; x < dw; x++) {
      const sx = x * xRatio;
      const x0 = Math.floor(sx);
      const x1 = Math.min(sw - 1, x0 + 1);
      const fx = sx - x0;
      const a = src[row0 + x0];
      const b = src[row0 + x1];
      const c = src[row1 + x0];
      const d = src[row1 + x1];
      const top = a + (b - a) * fx;
      const bot = c + (d - c) * fx;
      out[dstRow + x] = top + (bot - top) * fy;
    }
  }
  return out;
}

/** Fast color-distance border flood-fill fallback if ML models cannot load offline */
function computeChromaFallbackMask(
  rgba: Uint8ClampedArray,
  w: number,
  h: number
): Float32Array {
  // Sample average border color along top, left, right edges
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let count = 0;
  const step = Math.max(1, Math.floor(Math.min(w, h) / 60));

  const addSample = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    rSum += rgba[i];
    gSum += rgba[i + 1];
    bSum += rgba[i + 2];
    count++;
  };

  for (let x = 0; x < w; x += step) {
    addSample(x, 0);
    addSample(x, Math.min(h - 1, 2));
  }
  for (let y = 0; y < Math.floor(h * 0.75); y += step) {
    addSample(0, y);
    addSample(w - 1, y);
  }

  const bgR = rSum / Math.max(1, count);
  const bgG = gSum / Math.max(1, count);
  const bgB = bSum / Math.max(1, count);

  const visited = new Uint8Array(w * h);
  const isBg = new Float32Array(w * h);
  const stack: number[] = [];

  const colorDist = (idx: number) => {
    const p = idx * 4;
    const dr = rgba[p] - bgR;
    const dg = rgba[p + 1] - bgG;
    const db = rgba[p + 2] - bgB;
    return Math.sqrt(dr * dr + dg * dg + db * db);
  };

  const neighborDist = (a: number, b: number) => {
    const pa = a * 4;
    const pb = b * 4;
    const dr = rgba[pa] - rgba[pb];
    const dg = rgba[pa + 1] - rgba[pb + 1];
    const db = rgba[pa + 2] - rgba[pb + 2];
    return Math.sqrt(dr * dr + dg * dg + db * db);
  };

  for (let x = 0; x < w; x++) {
    stack.push(x);
    visited[x] = 1;
  }
  for (let y = 1; y < Math.floor(h * 0.92); y++) {
    const l = y * w;
    const r = y * w + (w - 1);
    if (!visited[l]) {
      stack.push(l);
      visited[l] = 1;
    }
    if (!visited[r]) {
      stack.push(r);
      visited[r] = 1;
    }
  }

  while (stack.length > 0) {
    const idx = stack.pop()!;
    const dist = colorDist(idx);
    if (dist > 62) continue;
    isBg[idx] = dist < 34 ? 1 : clamp01(1 - (dist - 34) / 28);

    const x = idx % w;
    const y = (idx - x) / w;
    const tryPush = (nx: number, ny: number) => {
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) return;
      const nIdx = ny * w + nx;
      if (visited[nIdx]) return;
      if (neighborDist(idx, nIdx) < 24 || colorDist(nIdx) < 42) {
        visited[nIdx] = 1;
        stack.push(nIdx);
      }
    };
    tryPush(x - 1, y);
    tryPush(x + 1, y);
    tryPush(x, y - 1);
    tryPush(x, y + 1);
  }

  const personMask = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    personMask[i] = 1 - isBg[i];
  }
  return personMask;
}

/**
 * Derive normalized portrait anchor geometry from the segmentation mask
 * (and optional multiclass face/hair/clothes mask) for auto-framing & auto-fitting dresses.
 */
function computePortraitMetrics(
  personMask: Float32Array,
  w: number,
  h: number,
  categories?: Uint8Array | null,
  catW = 0,
  catH = 0
): DetectedPortraitMetrics {
  let minX = w;
  let maxX = 0;
  let minY = h;
  let maxY = 0;

  let faceMinX = catW;
  let faceMaxX = 0;
  let faceMinY = catH;
  let faceMaxY = 0;
  let faceSumX = 0;
  let faceCount = 0;

  let hairMinY = catH;
  let hasHair = false;

  let clothMinY = catH;
  let clothMinX = catW;
  let clothMaxX = 0;
  let hasCloth = false;

  if (categories && catW > 0 && catH > 0) {
    for (let y = 0; y < catH; y++) {
      const row = y * catW;
      for (let x = 0; x < catW; x++) {
        const cls = categories[row + x];
        if (cls === 3) {
          // face-skin
          if (x < faceMinX) faceMinX = x;
          if (x > faceMaxX) faceMaxX = x;
          if (y < faceMinY) faceMinY = y;
          if (y > faceMaxY) faceMaxY = y;
          faceSumX += x;
          faceCount++;
        } else if (cls === 1) {
          if (y < hairMinY) hairMinY = y;
          hasHair = true;
        } else if (cls === 4 || cls === 2) {
          if (y < clothMinY) clothMinY = y;
          if (x < clothMinX) clothMinX = x;
          if (x > clothMaxX) clothMaxX = x;
          hasCloth = true;
        }
      }
    }
  }

  for (let y = 0; y < h; y += 2) {
    const row = y * w;
    for (let x = 0; x < w; x += 2) {
      if (personMask[row + x] > 0.5) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX <= minX || maxY <= minY) {
    return {
      headTopY: 0.08,
      chinY: 0.52,
      centerX: 0.5,
      headWidth: 0.34,
      shoulderY: 0.62,
      shoulderWidth: 0.72,
      personLeftX: 0.14,
      personRightX: 0.86,
      personTopY: 0.08,
      personBottomY: 0.99,
    };
  }

  const personTopY = minY / h;
  const personBottomY = maxY / h;
  const personLeftX = minX / w;
  const personRightX = maxX / w;
  const personW = Math.max(0.1, personRightX - personLeftX);
  const personH = Math.max(0.1, personBottomY - personTopY);

  if (faceCount > 25 && catW > 0 && catH > 0) {
    const centerX = faceSumX / faceCount / catW;
    const headTopY = hasHair ? Math.min(hairMinY / catH, faceMinY / catH) : personTopY;
    const chinY = faceMaxY / catH;
    const headWidth = Math.max(0.14, (faceMaxX - faceMinX) / catW);
    const shoulderY = hasCloth
      ? Math.max(chinY + 0.03, Math.min(0.9, clothMinY / catH + 0.02))
      : Math.min(0.88, chinY + headWidth * 0.45);
    const shoulderWidth = hasCloth
      ? Math.max(headWidth * 1.9, (clothMaxX - clothMinX) / catW)
      : Math.max(headWidth * 2.1, personW);

    return {
      headTopY: clamp01(headTopY),
      chinY: clamp01(chinY),
      centerX: clamp01(centerX),
      headWidth: clamp01(headWidth),
      shoulderY: clamp01(shoulderY),
      shoulderWidth: clamp01(shoulderWidth),
      personLeftX,
      personRightX,
      personTopY,
      personBottomY,
    };
  }

  // Geometric estimate from binary silhouette
  const estCenterX = (personLeftX + personRightX) / 2;
  const estChinY = clamp01(personTopY + personH * 0.52);
  const estHeadW = clamp01(personW * 0.46);
  const estShoulderY = clamp01(personTopY + personH * 0.62);

  return {
    headTopY: personTopY,
    chinY: estChinY,
    centerX: estCenterX,
    headWidth: estHeadW,
    shoulderY: estShoulderY,
    shoulderWidth: personW,
    personLeftX,
    personRightX,
    personTopY,
    personBottomY,
  };
}

/**
 * Joint Edge-Aware Alpha Refinement pass:
 * Snaps uncertain semi-transparent mask edges to real RGB edges in the photo
 * so hair and shoulders are ultra-sharp instead of blurry upsampled blobs.
 */
function refineMaskEdgeAware(
  mask: Float32Array,
  rgba: Uint8ClampedArray,
  w: number,
  h: number
): Float32Array {
  const out = new Float32Array(mask.length);
  const radius = 2;
  const colorSigmaSq = 2 * 26 * 26;

  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const idx = row + x;
      const m = mask[idx];
      // Fast path for confident interior/exterior pixels
      if (m < 0.04 || m > 0.96) {
        out[idx] = m;
        continue;
      }

      const p = idx * 4;
      const cr = rgba[p];
      const cg = rgba[p + 1];
      const cb = rgba[p + 2];

      let sum = 0;
      let wSum = 0;

      for (let dy = -radius; dy <= radius; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= h) continue;
        const nRow = ny * w;
        for (let dx = -radius; dx <= radius; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= w) continue;
          const nIdx = nRow + nx;
          const np = nIdx * 4;
          const dr = rgba[np] - cr;
          const dg = rgba[np + 1] - cg;
          const db = rgba[np + 2] - cb;
          const distSq = dr * dr + dg * dg + db * db;
          const spatialW = 1 / (1 + dx * dx + dy * dy);
          const weight = spatialW * Math.exp(-distSq / colorSigmaSq);
          sum += mask[nIdx] * weight;
          wSum += weight;
        }
      }
      out[idx] = wSum > 0 ? sum / wSum : m;
    }
  }
  return out;
}

/**
 * Separable box blur for fast mask feathering.
 */
function blurFloatMask(src: Float32Array, w: number, h: number, radius: number): Float32Array {
  const r = Math.round(radius);
  if (r <= 0) return src;
  const temp = new Float32Array(w * h);
  const out = new Float32Array(w * h);

  // Horizontal
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = 0;
    let count = 0;
    for (let x = 0; x <= Math.min(w - 1, r); x++) {
      sum += src[row + x];
      count++;
    }
    for (let x = 0; x < w; x++) {
      temp[row + x] = sum / count;
      const removeX = x - r;
      if (removeX >= 0) {
        sum -= src[row + removeX];
        count--;
      }
      const addX = x + r + 1;
      if (addX < w) {
        sum += src[row + addX];
        count++;
      }
    }
  }

  // Vertical
  for (let x = 0; x < w; x++) {
    let sum = 0;
    let count = 0;
    for (let y = 0; y <= Math.min(h - 1, r); y++) {
      sum += temp[y * w + x];
      count++;
    }
    for (let y = 0; y < h; y++) {
      out[y * w + x] = sum / count;
      const removeY = y - r;
      if (removeY >= 0) {
        sum -= temp[removeY * w + x];
        count--;
      }
      const addY = y + r + 1;
      if (addY < h) {
        sum += temp[addY * w + x];
        count++;
      }
    }
  }

  return out;
}

/**
 * Dilate (+) or Erode (-) float alpha mask by integer steps using separable min/max.
 */
function morphFloatMask(src: Float32Array, w: number, h: number, shift: number): Float32Array {
  const r = Math.round(Math.abs(shift));
  if (r <= 0) return src;
  const dilate = shift > 0;
  const temp = new Float32Array(w * h);
  const out = new Float32Array(w * h);

  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let best = dilate ? 0 : 1;
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w - 1, x + r);
      for (let k = x0; k <= x1; k++) {
        const v = src[row + k];
        if (dilate ? v > best : v < best) best = v;
      }
      temp[row + x] = best;
    }
  }

  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(h - 1, y + r);
    for (let x = 0; x < w; x++) {
      let best = dilate ? 0 : 1;
      for (let k = y0; k <= y1; k++) {
        const v = temp[k * w + x];
        if (dilate ? v > best : v < best) best = v;
      }
      out[y * w + x] = best;
    }
  }

  return out;
}

/**
 * Run segmentation on an HTMLImageElement / HTMLCanvasElement.
 * Scales working copy to max 1024px so edge refinement runs crisp & fast on mobile and desktop.
 */
export async function analyzeAndSegmentPortrait(
  source: HTMLImageElement | HTMLCanvasElement,
  onStatus?: (msg: string) => void
): Promise<SegmentationBundle> {
  const rawW =
    source instanceof HTMLImageElement
      ? source.naturalWidth || source.width
      : source.width;
  const rawH =
    source instanceof HTMLImageElement
      ? source.naturalHeight || source.height
      : source.height;

  const MAX_DIM = 1024;
  const scale = Math.min(1, MAX_DIM / Math.max(rawW, rawH));
  const w = Math.max(64, Math.round(rawW * scale));
  const h = Math.max(64, Math.round(rawH * scale));

  const workCanvas = document.createElement('canvas');
  workCanvas.width = w;
  workCanvas.height = h;
  const ctx = workCanvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(source, 0, 0, w, h);
  const imgData = ctx.getImageData(0, 0, w, h);

  try {
    const runWithDelegate = async (preferCpu: boolean) => {
      if (preferCpu) {
        segmenterPromise = null;
        const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_CDN);
        const seg = await ImageSegmenter.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: SELFIE_MODEL_URL,
            delegate: 'CPU',
          },
          outputCategoryMask: false,
          outputConfidenceMasks: true,
          runningMode: 'IMAGE',
        });
        segmenterPromise = Promise.resolve({ segmenter: seg, kind: 'selfie' as const });
        return { segmenter: seg, kind: 'selfie' as const };
      }
      return getOrCreateSegmenter(onStatus);
    };

    let segInfo = await runWithDelegate(false);
    onStatus?.('Separating portrait from background…');

    let result;
    try {
      result = segInfo.segmenter.segment(workCanvas);
    } catch {
      onStatus?.('Switching to safe compatibility mode…');
      segInfo = await runWithDelegate(true);
      result = segInfo.segmenter.segment(workCanvas);
    }

    const kind = segInfo.kind;
    let rawMask: Float32Array | null = null;
    let mw = w;
    let mh = h;
    let categoriesCopy: Uint8Array | null = null;
    let catW = 0;
    let catH = 0;

    if (kind === 'multiclass') {
      if (result.confidenceMasks && result.confidenceMasks.length > 0) {
        const bgMaskObj = result.confidenceMasks[0];
        mw = bgMaskObj.width;
        mh = bgMaskObj.height;
        const bgArr = bgMaskObj.getAsFloat32Array();
        rawMask = new Float32Array(bgArr.length);
        for (let i = 0; i < bgArr.length; i++) {
          rawMask[i] = clamp01(1 - bgArr[i]);
        }
      }
      if (result.categoryMask) {
        catW = result.categoryMask.width;
        catH = result.categoryMask.height;
        categoriesCopy = new Uint8Array(result.categoryMask.getAsUint8Array());
      }
    } else if (result.confidenceMasks && result.confidenceMasks.length > 0) {
      const fgObj = result.confidenceMasks[0];
      mw = fgObj.width;
      mh = fgObj.height;
      const fgArr = fgObj.getAsFloat32Array();
      rawMask = new Float32Array(fgArr.length);
      for (let i = 0; i < fgArr.length; i++) {
        rawMask[i] = clamp01(fgArr[i]);
      }
    }

    result.close();

    if (!rawMask) {
      throw new Error('No mask returned');
    }

    onStatus?.('Refining hair & shoulder edges…');
    const upsampled =
      mw === w && mh === h ? rawMask : upsampleMaskBilinear(rawMask, mw, mh, w, h);
    const refined = refineMaskEdgeAware(upsampled, imgData.data, w, h);
    const metrics = computePortraitMetrics(refined, w, h, categoriesCopy, catW, catH);

    return {
      width: w,
      height: h,
      personMask: refined,
      engine: kind,
      metrics,
      sourceData: new Uint8ClampedArray(imgData.data),
    };
  } catch {
    onStatus?.('Using fast local edge cutout…');
    const fallbackMask = computeChromaFallbackMask(imgData.data, w, h);
    const metrics = computePortraitMetrics(fallbackMask, w, h);
    return {
      width: w,
      height: h,
      personMask: fallbackMask,
      engine: 'chroma',
      metrics,
      sourceData: new Uint8ClampedArray(imgData.data),
    };
  }
}

/**
 * Apply threshold, morph (shrink/expand), feather, manual touch-up delta mask,
 * and halo color decontamination to produce a crisp transparent portrait canvas.
 */
export function buildCutoutCanvas(
  bundle: SegmentationBundle,
  options: BgRemovalOptions,
  /** Optional Float32Array delta in range -1..+1 painted by user Erase/Restore brush */
  manualMask?: Float32Array | null
): HTMLCanvasElement {
  const { width: w, height: h, personMask, sourceData } = bundle;
  const total = w * h;

  // 1. Threshold remapping with clean soft transition ramp
  const low = Math.max(0.02, options.threshold - 0.16);
  const high = Math.min(0.98, options.threshold + 0.16);
  const span = Math.max(0.05, high - low);

  let alpha = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    let v = (personMask[i] - low) / span;
    v = clamp01(v);
    // Smoothstep curve for crisp yet natural hair transitions
    alpha[i] = v * v * (3 - 2 * v);
  }

  // 2. Shrink / Expand edge
  if (Math.abs(options.edgeShift) >= 0.5) {
    alpha = morphFloatMask(alpha, w, h, options.edgeShift);
  }

  // 3. Edge feathering
  if (options.feather > 0.4) {
    alpha = blurFloatMask(alpha, w, h, options.feather);
  }

  // 4. Apply user manual Erase / Restore strokes on top (exact override)
  if (manualMask && manualMask.length === total) {
    for (let i = 0; i < total; i++) {
      const m = manualMask[i];
      if (m !== 0) {
        alpha[i] = clamp01(alpha[i] + m);
      }
    }
  }

  // 5. Render RGBA + Edge Color Decontamination (de-fringe halos)
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const outImg = ctx.createImageData(w, h);
  const out = outImg.data;
  const despill = clamp01(options.despill);

  // First copy source pixels and alpha
  for (let i = 0; i < total; i++) {
    const p = i * 4;
    out[p] = sourceData[p];
    out[p + 1] = sourceData[p + 1];
    out[p + 2] = sourceData[p + 2];
    out[p + 3] = Math.round(alpha[i] * 255);
  }

  // Pull edge RGB inward from nearby solid foreground pixels to erase white/colored halo fringes
  if (despill > 0.02) {
    const copy = new Uint8ClampedArray(out);
    for (let y = 2; y < h - 2; y++) {
      const row = y * w;
      for (let x = 2; x < w - 2; x++) {
        const idx = row + x;
        const a = alpha[idx];
        if (a <= 0.03 || a >= 0.92) continue;

        let sr = 0;
        let sg = 0;
        let sb = 0;
        let sw = 0;

        for (let dy = -2; dy <= 2; dy++) {
          const nRow = (y + dy) * w;
          for (let dx = -2; dx <= 2; dx++) {
            const nIdx = nRow + (x + dx);
            const na = alpha[nIdx];
            if (na < 0.85) continue;
            const np = nIdx * 4;
            sr += copy[np] * na;
            sg += copy[np + 1] * na;
            sb += copy[np + 2] * na;
            sw += na;
          }
        }

        if (sw > 0) {
          const p = idx * 4;
          const strength = despill * (1 - a * 0.55);
          out[p] = Math.round(copy[p] * (1 - strength) + (sr / sw) * strength);
          out[p + 1] = Math.round(copy[p + 1] * (1 - strength) + (sg / sw) * strength);
          out[p + 2] = Math.round(copy[p + 2] * (1 - strength) + (sb / sw) * strength);
        }
      }
    }
  }

  ctx.putImageData(outImg, 0, 0);
  return canvas;
}

/**
 * Magic Wand erase helper: flood-fills a clicked background pocket inside hair curls / gaps
 * matching similar color in `sourceData` and sets manualMask to -1 (erased).
 */
export function applyMagicWandErase(
  bundle: SegmentationBundle,
  manualMask: Float32Array,
  normX: number,
  normY: number,
  tolerance = 36
): number {
  const { width: w, height: h, sourceData } = bundle;
  const sx = Math.max(0, Math.min(w - 1, Math.round(normX * w)));
  const sy = Math.max(0, Math.min(h - 1, Math.round(normY * h)));
  const startIdx = sy * w + sx;
  const sp = startIdx * 4;
  const seedR = sourceData[sp];
  const seedG = sourceData[sp + 1];
  const seedB = sourceData[sp + 2];

  const visited = new Uint8Array(w * h);
  const stack: number[] = [startIdx];
  visited[startIdx] = 1;
  let erased = 0;

  while (stack.length > 0 && erased < w * h * 0.35) {
    const idx = stack.pop()!;
    const p = idx * 4;
    const dr = sourceData[p] - seedR;
    const dg = sourceData[p + 1] - seedG;
    const db = sourceData[p + 2] - seedB;
    const dist = Math.sqrt(dr * dr + dg * dg + db * db);
    if (dist > tolerance) continue;

    manualMask[idx] = -1;
    erased++;

    const x = idx % w;
    const y = (idx - x) / w;
    if (x > 0 && !visited[idx - 1]) {
      visited[idx - 1] = 1;
      stack.push(idx - 1);
    }
    if (x < w - 1 && !visited[idx + 1]) {
      visited[idx + 1] = 1;
      stack.push(idx + 1);
    }
    if (y > 0 && !visited[idx - w]) {
      visited[idx - w] = 1;
      stack.push(idx - w);
    }
    if (y < h - 1 && !visited[idx + w]) {
      visited[idx + w] = 1;
      stack.push(idx + w);
    }
  }

  return erased;
}

export interface GarmentKeyConfig {
  /** Color distance from pure white (255,255,255) for outer flood-fill */
  whiteTolerance: number;
  /** Soft edge ramp width beyond whiteTolerance */
  edgeRamp: number;
  /** Optional smooth U-shaped inner-collar cutout (normalized 0..1) to remove ghost-mannequin back collar */
  neckCut?: {
    cx: number;
    topY: number;
    bottomY: number;
    halfW: number;
    /** 0..1 curvature factor for natural collar rim drop */
    curve: number;
  };
}

/**
 * Loads a pure-white-background ghost-mannequin studio garment photo and keys out
 * both the flat white outer background (via border-seeded flood-fill so white shirts/coats
 * remain opaque!) and the optional inner back-collar cavity so the user's real neck fits inside.
 */
export async function loadAndKeyPhotoGarment(
  src: string,
  config: GarmentKeyConfig
): Promise<HTMLCanvasElement> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Failed to load garment image'));
    el.src = src;
  });

  const maxW = 900;
  const scale = Math.min(1, maxW / (img.naturalWidth || img.width));
  const w = Math.max(10, Math.round((img.naturalWidth || img.width) * scale));
  const h = Math.max(10, Math.round((img.naturalHeight || img.height) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;
  const total = w * h;

  const isBg = new Uint8Array(total);
  const stack: number[] = [];

  const whiteDist = (idx: number) => {
    const p = idx * 4;
    const dr = 255 - data[p];
    const dg = 255 - data[p + 1];
    const db = 255 - data[p + 2];
    return Math.sqrt(dr * dr + dg * dg + db * db);
  };

  // Seed flood-fill from top edge and upper left/right margins
  for (let x = 0; x < w; x++) {
    const idx = x;
    if (whiteDist(idx) <= config.whiteTolerance) {
      isBg[idx] = 1;
      stack.push(idx);
    }
  }
  for (let y = 1; y < Math.floor(h * 0.96); y++) {
    const l = y * w;
    const r = y * w + (w - 1);
    if (whiteDist(l) <= config.whiteTolerance) {
      isBg[l] = 1;
      stack.push(l);
    }
    if (whiteDist(r) <= config.whiteTolerance) {
      isBg[r] = 1;
      stack.push(r);
    }
  }

  // Also seed from top-center white neck pocket (for garments whose back collar is open)
  const midX = Math.round(w * 0.5);
  for (let y = Math.round(h * 0.02); y < Math.round(h * 0.25); y += 2) {
    const idx = y * w + midX;
    if (!isBg[idx] && whiteDist(idx) <= Math.min(18, config.whiteTolerance)) {
      isBg[idx] = 1;
      stack.push(idx);
    }
  }

  while (stack.length > 0) {
    const idx = stack.pop()!;
    const x = idx % w;
    const y = (idx - x) / w;
    const neighbors = [
      x > 0 ? idx - 1 : -1,
      x < w - 1 ? idx + 1 : -1,
      y > 0 ? idx - w : -1,
      y < h - 1 ? idx + w : -1,
    ];
    for (let k = 0; k < 4; k++) {
      const nIdx = neighbors[k];
      if (nIdx < 0 || isBg[nIdx]) continue;
      if (whiteDist(nIdx) <= config.whiteTolerance) {
        isBg[nIdx] = 1;
        stack.push(nIdx);
      }
    }
  }

  // Apply alpha + soft 1–2px edge feather against outer background
  for (let i = 0; i < total; i++) {
    const p = i * 4;
    if (isBg[i]) {
      data[p + 3] = 0;
      continue;
    }
    const x = i % w;
    const y = (i - x) / w;
    const adjBg =
      (x > 0 && isBg[i - 1]) ||
      (x < w - 1 && isBg[i + 1]) ||
      (y > 0 && isBg[i - w]) ||
      (y < h - 1 && isBg[i + w]);
    if (adjBg) {
      const d = whiteDist(i);
      const t = clamp01((d - config.whiteTolerance * 0.45) / Math.max(8, config.edgeRamp));
      data[p + 3] = Math.round(t * 255);
    }
  }

  // Optional smooth U-shaped neck cavity cutout to erase ghost-mannequin back collar
  if (config.neckCut) {
    const { cx, topY, bottomY, halfW } = config.neckCut;
    const cPx = cx * w;
    const tPx = topY * h;
    const bPx = bottomY * h;
    const rx = halfW * w;
    const ry = Math.max(10, bPx - tPx);

    for (let y = 0; y < Math.min(h, Math.ceil(bPx + 6)); y++) {
      for (let x = Math.max(0, Math.floor(cPx - rx - 6)); x < Math.min(w, Math.ceil(cPx + rx + 6)); x++) {
        const dx = (x - cPx) / rx;
        if (Math.abs(dx) > 1.08) continue;
        // Upper region above topY inside collar width is removed outright
        let edgeDist = 0;
        if (y <= tPx) {
          edgeDist = Math.abs(dx) - 1;
        } else {
          const dy = (y - tPx) / ry;
          edgeDist = Math.sqrt(dx * dx + dy * dy) - 1;
        }
        if (edgeDist < 0.05) {
          const idx = (y * w + x) * 4;
          if (edgeDist <= -0.04) {
            data[idx + 3] = 0;
          } else {
            const fade = clamp01((edgeDist + 0.04) / 0.09);
            data[idx + 3] = Math.min(data[idx + 3], Math.round(fade * 255));
          }
        }
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas;
}
