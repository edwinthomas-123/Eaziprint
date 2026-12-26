/**
 * High-speed, leak-free client-side document & ID card scanning engine
 * powered by @techstark/opencv-js + jscanify/client (lazily loaded so initial
 * app startup stays fast and OpenCV WASM loads only when scanning).
 */

export interface Point2D {
  x: number;
  y: number;
}

export type Quad = [Point2D, Point2D, Point2D, Point2D]; // [TL, TR, BR, BL]

export type ScanMode = 'idcard' | 'document';

export type ScanEnhanceMode = 'original' | 'enhanced' | 'bw';

export interface DetectQuadResult {
  points: Quad;
  found: boolean;
  confidence: number; // 0..1
  strategy: string;
  engine: 'opencv+jscanify' | 'fallback';
}

export interface DetectQuadOptions {
  mode?: ScanMode;
  maxDetectDim?: number;
  /** True when source image is already cropped tightly around a card guide box + margin. */
  roiFocused?: boolean;
}

export interface WarpEnhanceOptions {
  outputWidth: number;
  outputHeight: number;
  mode?: ScanEnhanceMode;
  removeShadows?: boolean;
  contrast?: number;
  brightness?: number;
  thresholdMode?: 'adaptive' | 'otsu' | 'simple';
  binaryThreshold?: number;
  adaptiveBlockSize?: number;
  adaptiveC?: number;
}

export interface ScannerRuntime {
  cv: any;
  jscanify: any;
}

let cachedRuntime: ScannerRuntime | null = null;
let loadPromise: Promise<ScannerRuntime | null> | null = null;

function isCvReady(obj: any): boolean {
  return Boolean(obj && typeof obj.Mat === 'function' && typeof obj.findContours === 'function');
}

async function resolveCvModule(raw: any): Promise<any> {
  if (isCvReady(raw)) return raw;

  if (raw && typeof raw.then === 'function') {
    const awaited = await raw;
    if (isCvReady(awaited)) return awaited;
    if (isCvReady(awaited?.default)) return awaited.default;
    raw = awaited;
  }

  if (raw && typeof raw === 'object') {
    if (isCvReady(raw.cv)) return raw.cv;
    if (isCvReady(raw.default)) return raw.default;

    return await new Promise<any>((resolve, reject) => {
      const timeout = window.setTimeout(() => {
        if (isCvReady(raw)) resolve(raw);
        else if (isCvReady((window as any).cv)) resolve((window as any).cv);
        else reject(new Error('OpenCV WASM initialization timed out'));
      }, 25000);

      const finish = (instance: any) => {
        window.clearTimeout(timeout);
        resolve(instance);
      };

      const prevInit = raw.onRuntimeInitialized;
      raw.onRuntimeInitialized = () => {
        try {
          if (typeof prevInit === 'function') prevInit();
        } catch {}
        finish(isCvReady(raw) ? raw : (window as any).cv);
      };

      // Poll briefly in case runtime initialized synchronously before callback hooked
      const poll = window.setInterval(() => {
        if (isCvReady(raw)) {
          window.clearInterval(poll);
          finish(raw);
        } else if (isCvReady((window as any).cv)) {
          window.clearInterval(poll);
          finish((window as any).cv);
        }
      }, 50);

      window.setTimeout(() => window.clearInterval(poll), 25000);
    });
  }

  return null;
}

export function isScannerReady(): boolean {
  return cachedRuntime !== null;
}

/**
 * Lazily loads @techstark/opencv-js and jscanify/client once per session.
 */
export function loadDocumentScanner(): Promise<ScannerRuntime | null> {
  if (cachedRuntime) return Promise.resolve(cachedRuntime);
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    try {
      // Check if an initialized cv already exists globally
      let cv: any = isCvReady((window as any).cv) ? (window as any).cv : null;

      if (!cv) {
        const mod = await import('@techstark/opencv-js');
        const candidate = (mod as any)?.default ?? mod;
        cv = await resolveCvModule(candidate);
      }

      if (!isCvReady(cv)) {
        throw new Error('OpenCV runtime failed to expose Mat/findContours');
      }

      // Expose globally so jscanify/client uses the exact same WASM instance
      (window as any).cv = cv;

      let jscanifyInstance: any = null;
      try {
        const jsMod: any = await import('jscanify/client');
        const JscanifyClass = jsMod?.default ?? jsMod;
        if (typeof JscanifyClass === 'function') {
          jscanifyInstance = new JscanifyClass();
        }
      } catch {
        const localMod: any = await import('./jscanify');
        const LocalClass = localMod?.default ?? localMod;
        if (typeof LocalClass === 'function') {
          jscanifyInstance = new LocalClass();
        }
      }

      cachedRuntime = { cv, jscanify: jscanifyInstance };
      return cachedRuntime;
    } catch (err) {
      console.warn('[documentScanner] OpenCV/jscanify load failed, using JS fallback:', err);
      loadPromise = null;
      return null;
    }
  })();

  return loadPromise;
}

/** Fire-and-forget pre-warming so detection is instant when a photo arrives. */
export function preloadDocumentScanner(): void {
  if (cachedRuntime || loadPromise) return;
  void loadDocumentScanner();
}

/** Standard ISO/IEC 7810 ID-1 card ratio (85.6mm × 54.0mm ≈ 1.585) */
export function getStandardCardQuad(width: number, height: number, mode: ScanMode = 'idcard'): Quad {
  const targetRatio = mode === 'idcard' ? 85.6 / 54.0 : 210 / 297;
  let w = width * (mode === 'idcard' ? 0.78 : 0.84);
  let h = w / targetRatio;

  const maxH = height * (mode === 'idcard' ? 0.78 : 0.86);
  if (h > maxH) {
    h = maxH;
    w = h * targetRatio;
  }

  const mx = (width - w) / 2;
  const my = (height - h) / 2;
  return [
    { x: mx, y: my },
    { x: mx + w, y: my },
    { x: mx + w, y: my + h },
    { x: mx, y: my + h },
  ];
}

function dist(a: Point2D, b: Point2D): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function polygonArea(pts: Point2D[]): number {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const j = (i + 1) % pts.length;
    area += pts[i].x * pts[j].y - pts[j].x * pts[i].y;
  }
  return Math.abs(area) / 2;
}

function cross(o: Point2D, a: Point2D, b: Point2D): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

function isConvexQuad(q: Quad): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const c = cross(q[i], q[(i + 1) % 4], q[(i + 2) % 4]);
    if (Math.abs(c) < 1e-3) return false;
    const s = c > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (sign !== s) return false;
  }
  return true;
}

/**
 * Robustly orders 4 arbitrary corner points as [TL, TR, BR, BL].
 */
export function orderCorners(pts: Point2D[]): Quad {
  if (pts.length !== 4) {
    throw new Error('orderCorners expects exactly 4 points');
  }
  // Compute centroid and sort clockwise, then rotate so TL is index 0
  const cx = (pts[0].x + pts[1].x + pts[2].x + pts[3].x) / 4;
  const cy = (pts[0].y + pts[1].y + pts[2].y + pts[3].y) / 4;

  const sorted = [...pts].sort(
    (a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx)
  );

  // Rotate array so the vertex with minimal (x + y) is first (Top-Left)
  let tlIdx = 0;
  let minSum = Infinity;
  for (let i = 0; i < 4; i++) {
    const sum = sorted[i].x + sorted[i].y;
    if (sum < minSum) {
      minSum = sum;
      tlIdx = i;
    }
  }

  return [
    sorted[tlIdx],
    sorted[(tlIdx + 1) % 4],
    sorted[(tlIdx + 2) % 4],
    sorted[(tlIdx + 3) % 4],
  ];
}

function angleCosine(p0: Point2D, p1: Point2D, p2: Point2D): number {
  const dx1 = p0.x - p1.x;
  const dy1 = p0.y - p1.y;
  const dx2 = p2.x - p1.x;
  const dy2 = p2.y - p1.y;
  const denom = Math.hypot(dx1, dy1) * Math.hypot(dx2, dy2);
  if (denom < 1e-6) return 1;
  return (dx1 * dx2 + dy1 * dy2) / denom;
}

/**
 * Samples how strongly a binary edge map supports the 4 sides of a candidate quad.
 */
function computeEdgeSupport(edgeData: Uint8Array, width: number, height: number, q: Quad): number {
  let hits = 0;
  let total = 0;
  const samplesPerEdge = 24;

  for (let e = 0; e < 4; e++) {
    const a = q[e];
    const b = q[(e + 1) % 4];
    const nx = -(b.y - a.y);
    const ny = b.x - a.x;
    const len = Math.hypot(nx, ny) || 1;
    const ux = nx / len;
    const uy = ny / len;

    for (let s = 2; s < samplesPerEdge - 2; s++) {
      const t = s / (samplesPerEdge - 1);
      const px = a.x + (b.x - a.x) * t;
      const py = a.y + (b.y - a.y) * t;
      total++;

      let found = false;
      for (let off = -3; off <= 3; off++) {
        const sx = Math.round(px + ux * off);
        const sy = Math.round(py + uy * off);
        if (sx >= 0 && sx < width && sy >= 0 && sy < height) {
          if (edgeData[sy * width + sx] > 100) {
            found = true;
            break;
          }
        }
      }
      if (found) hits++;
    }
  }

  return total > 0 ? hits / total : 0;
}

/**
 * Scores a candidate quad for ID card or document detection.
 */
function scoreQuad(
  q: Quad,
  w: number,
  h: number,
  mode: ScanMode,
  edgeData: Uint8Array | null,
  roiFocused = false
): number {
  if (!isConvexQuad(q)) return -1;

  const imgArea = w * h;
  const area = polygonArea(q);
  const areaRatio = area / imgArea;

  // Reject tiny specks (and small inner printed boxes when scanning a tight card ROI)
  const minArea = mode === 'idcard' ? (roiFocused ? 0.22 : 0.06) : 0.1;
  const maxArea = roiFocused ? 0.96 : 0.97;
  if (areaRatio < minArea || areaRatio > maxArea) return -1;

  // Reject accidental full-image frame border touching all 4 edges
  const margin = Math.max(4, Math.min(w, h) * 0.015);
  let borderTouches = 0;
  for (const p of q) {
    if (p.x <= margin || p.x >= w - margin || p.y <= margin || p.y >= h - margin) {
      borderTouches++;
    }
  }
  if (borderTouches >= 4 && areaRatio > (roiFocused ? 0.92 : 0.90)) return -1;

  // Interior angle regularity (cards & documents have ~90 deg corners)
  let maxAbsCos = 0;
  let anglePenalty = 0;
  for (let i = 0; i < 4; i++) {
    const c = Math.abs(angleCosine(q[(i + 3) % 4], q[i], q[(i + 1) % 4]));
    if (c > maxAbsCos) maxAbsCos = c;
    anglePenalty += c;
  }
  // Reject heavily skewed/collapsed triangles (> ~60 deg off 90 deg)
  if (maxAbsCos > 0.72) return -1;
  const rectScore = Math.max(0, 1 - anglePenalty / 2.2);

  // Side lengths & aspect ratio
  const topW = dist(q[0], q[1]);
  const bottomW = dist(q[3], q[2]);
  const leftH = dist(q[0], q[3]);
  const rightH = dist(q[1], q[2]);
  const avgW = (topW + bottomW) / 2;
  const avgH = (leftH + rightH) / 2;
  if (avgW < 20 || avgH < 20) return -1;

  // Reject extreme trapezoids where opposite sides differ wildly
  const wSym = Math.min(topW, bottomW) / Math.max(topW, bottomW);
  const hSym = Math.min(leftH, rightH) / Math.max(leftH, rightH);
  if (wSym < 0.55 || hSym < 0.55) return -1;
  const symScore = (wSym + hSym) / 2;

  const longSide = Math.max(avgW, avgH);
  const shortSide = Math.min(avgW, avgH);
  const ratio = longSide / shortSide;

  let ratioScore = 0.7;
  if (mode === 'idcard') {
    // ISO ID-1 card is 1.585 (allow slight perspective distortion 1.25 - 2.15)
    const ideal = 85.6 / 54.0;
    const diff = Math.abs(ratio - ideal);
    ratioScore = Math.max(0, 1 - diff / 0.65);
  } else {
    // A4 / Letter / Receipt / Form (1.2 - 1.75 ideal)
    const ideal = 1.414;
    const diff = Math.abs(ratio - ideal);
    ratioScore = Math.max(0.1, 1 - diff / 1.1);
  }

  // Slight preference for well-sized cards (stronger inside a guide-cropped ROI)
  const areaScore = roiFocused
    ? areaRatio < 0.38
      ? Math.max(0.1, areaRatio / 0.38) * 0.65
      : areaRatio > 0.88
      ? Math.max(0.25, 1 - (areaRatio - 0.88) / 0.12)
      : 0.72 + 0.28 * Math.min(1, (areaRatio - 0.38) / 0.36)
    : areaRatio < 0.2
    ? areaRatio / 0.2
    : areaRatio > 0.85
    ? Math.max(0.25, 1 - (areaRatio - 0.85) / 0.2)
    : 0.75 + 0.25 * Math.min(1, (areaRatio - 0.2) / 0.45);

  // Center proximity bonus
  const cx = (q[0].x + q[1].x + q[2].x + q[3].x) / 4;
  const cy = (q[0].y + q[1].y + q[2].y + q[3].y) / 4;
  const centerDist = Math.hypot((cx - w / 2) / (w / 2), (cy - h / 2) / (h / 2));
  const centerScore = Math.max(0, 1 - centerDist * 0.5);

  // Real edge alignment along the quad perimeter
  const edgeScore = edgeData ? computeEdgeSupport(edgeData, w, h, q) : 0.5;

  if (mode === 'idcard') {
    if (roiFocused) {
      return (
        areaScore * 0.26 +
        rectScore * 0.22 +
        ratioScore * 0.22 +
        edgeScore * 0.18 +
        symScore * 0.06 +
        centerScore * 0.06
      );
    }
    return (
      rectScore * 0.24 +
      ratioScore * 0.24 +
      areaScore * 0.20 +
      edgeScore * 0.18 +
      symScore * 0.08 +
      centerScore * 0.06
    );
  }

  return (
    areaScore * 0.30 +
    rectScore * 0.24 +
    edgeScore * 0.22 +
    ratioScore * 0.10 +
    symScore * 0.08 +
    centerScore * 0.06
  );
}

/**
 * Extracts a quad candidate from a single OpenCV contour, handling rounded ID
 * card corners via approxPolyDP + convexHull + minAreaRect fallback.
 */
function extractQuadFromContour(
  cv: any,
  contour: any,
  imgArea: number,
  roiFocused = false
): Quad[] {
  const results: Quad[] = [];
  const area = cv.contourArea(contour);
  const minContourArea = imgArea * (roiFocused ? 0.20 : 0.055);
  const maxContourArea = imgArea * (roiFocused ? 0.96 : 0.97);
  if (area < minContourArea || area > maxContourArea) return results;

  const hull = new cv.Mat();
  try {
    cv.convexHull(contour, hull, false, true);
    const peri = cv.arcLength(hull, true);
    if (peri <= 0) return results;

    const epsList = [0.018, 0.028, 0.04, 0.055, 0.07];
    for (const eps of epsList) {
      const approx = new cv.Mat();
      try {
        cv.approxPolyDP(hull, approx, eps * peri, true);
        if (approx.rows === 4) {
          const pts: Point2D[] = [];
          for (let i = 0; i < 4; i++) {
            pts.push({
              x: approx.data32S[i * 2],
              y: approx.data32S[i * 2 + 1],
            });
          }
          results.push(orderCorners(pts));
          break; // Clean 4-corner fit found
        }
      } finally {
        approx.delete();
      }
    }

    // Rounded-corner ID card fallback: fit minimum-area rotated rectangle if
    // the contour fills >= 80% of that rotated bounding box.
    if (results.length === 0) {
      const rotRect = cv.minAreaRect(hull);
      const boxArea = rotRect.size.width * rotRect.size.height;
      if (boxArea > minContourArea && area / boxArea >= 0.80) {
        const vertices = cv.RotatedRect.points(rotRect);
        if (vertices && vertices.length === 4) {
          results.push(
            orderCorners(vertices.map((v: any) => ({ x: v.x, y: v.y })))
          );
        }
      }
    }
  } finally {
    hull.delete();
  }

  return results;
}

function collectQuadsFromBinaryMask(
  cv: any,
  mask: any,
  w: number,
  h: number,
  mode: ScanMode,
  edgeData: Uint8Array | null,
  strategyName: string,
  best: { score: number; points: Quad | null; strategy: string },
  roiFocused = false
): void {
  const contours = new cv.MatVector();
  const hierarchy = new cv.Mat();
  const imgArea = w * h;
  const minContourArea = imgArea * (roiFocused ? 0.20 : 0.055);
  const maxContourArea = imgArea * (roiFocused ? 0.96 : 0.97);

  try {
    cv.findContours(mask, contours, hierarchy, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE);

    // Keep only top 10 largest contours for speed
    const ranked: Array<{ idx: number; area: number }> = [];
    const total = contours.size();
    for (let i = 0; i < total; i++) {
      const c = contours.get(i);
      const a = cv.contourArea(c);
      c.delete();
      if (a >= minContourArea && a <= maxContourArea) {
        ranked.push({ idx: i, area: a });
      }
    }

    ranked.sort((a, b) => b.area - a.area);
    const limit = Math.min(ranked.length, 10);

    for (let r = 0; r < limit; r++) {
      const c = contours.get(ranked[r].idx);
      try {
        const quads = extractQuadFromContour(cv, c, imgArea, roiFocused);
        for (const q of quads) {
          const score = scoreQuad(q, w, h, mode, edgeData, roiFocused);
          if (score > best.score) {
            best.score = score;
            best.points = q;
            best.strategy = strategyName;
          }
        }
      } finally {
        c.delete();
      }
    }
  } finally {
    contours.delete();
    hierarchy.delete();
  }
}

/**
 * Pure OpenCV multi-strategy detector running on a downscaled canvas (fast ~10-25ms).
 */
function runOpenCvDetection(
  runtime: ScannerRuntime,
  workCanvas: HTMLCanvasElement,
  mode: ScanMode,
  roiFocused = false
): { points: Quad | null; confidence: number; strategy: string } {
  const { cv, jscanify } = runtime;
  const w = workCanvas.width;
  const h = workCanvas.height;

  const src = cv.imread(workCanvas);
  const gray = new cv.Mat();
  const claheOut = new cv.Mat();
  const blurred = new cv.Mat();
  const cannyMain = new cv.Mat();
  const closed = new cv.Mat();
  const closeKernel = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(7, 7));
  const dilateKernel = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(3, 3));

  const best: { score: number; points: Quad | null; strategy: string } = {
    score: -1,
    points: null,
    strategy: 'none',
  };

  try {
    cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);

    // 1. CLAHE local contrast enhancement helps under shadows & low contrast
    let edgeInput = gray;
    let clahe: any = null;
    try {
      clahe = new cv.CLAHE(2.5, new cv.Size(8, 8));
      clahe.apply(gray, claheOut);
      edgeInput = claheOut;
    } catch {
      edgeInput = gray;
    } finally {
      if (clahe && typeof clahe.delete === 'function') clahe.delete();
    }

    // 2. Smooth interior textures while preserving strong card borders
    cv.GaussianBlur(edgeInput, blurred, new cv.Size(5, 5), 0);

    // Automatic median-based Canny thresholds (adapts to bright/dark lighting)
    const meanScalar = cv.mean(blurred);
    const meanVal = meanScalar[0] || 120;
    const lowT = Math.max(18, Math.round(meanVal * 0.35));
    const highT = Math.max(60, Math.min(220, Math.round(meanVal * 1.15)));

    cv.Canny(blurred, cannyMain, lowT, highT, 3, true);
    const edgeData: Uint8Array = cannyMain.data;

    // Strategy A: Adaptive Canny + Morph Close (closes rounded corners / glare breaks)
    cv.dilate(cannyMain, closed, dilateKernel);
    cv.morphologyEx(closed, closed, cv.MORPH_CLOSE, closeKernel);
    collectQuadsFromBinaryMask(cv, closed, w, h, mode, edgeData, 'adaptive_canny', best, roiFocused);

    // Strategy B: Multi-channel max-edge Canny (handles glossy laminated cards)
    const channels = new cv.MatVector();
    const chEdge = new cv.Mat();
    const chMax = cv.Mat.zeros(h, w, cv.CV_8UC1);
    const chBlur = new cv.Mat();
    const chClosed = new cv.Mat();
    try {
      cv.split(src, channels);
      for (let i = 0; i < Math.min(3, channels.size()); i++) {
        const ch = channels.get(i);
        cv.GaussianBlur(ch, chBlur, new cv.Size(5, 5), 0);
        cv.Canny(chBlur, chEdge, 30, 120, 3, true);
        cv.bitwise_or(chMax, chEdge, chMax);
        ch.delete();
      }
      cv.morphologyEx(chMax, chClosed, cv.MORPH_CLOSE, closeKernel);
      collectQuadsFromBinaryMask(cv, chClosed, w, h, mode, edgeData, 'rgb_edges', best, roiFocused);
    } finally {
      channels.delete();
      chEdge.delete();
      chMax.delete();
      chBlur.delete();
      chClosed.delete();
    }

    // Strategy C: Otsu + Adaptive Threshold (handles light cards on wood/dark desk under shadows)
    if (best.score < 0.78) {
      const otsu = new cv.Mat();
      const otsuClean = new cv.Mat();
      try {
        cv.threshold(blurred, otsu, 0, 255, cv.THRESH_BINARY + cv.THRESH_OTSU);
        cv.morphologyEx(otsu, otsuClean, cv.MORPH_CLOSE, closeKernel);
        collectQuadsFromBinaryMask(cv, otsuClean, w, h, mode, edgeData, 'otsu_bright', best, roiFocused);

        cv.bitwise_not(otsu, otsu);
        cv.morphologyEx(otsu, otsuClean, cv.MORPH_CLOSE, closeKernel);
        collectQuadsFromBinaryMask(cv, otsuClean, w, h, mode, edgeData, 'otsu_dark', best, roiFocused);
      } finally {
        otsu.delete();
        otsuClean.delete();
      }
    }

    // Strategy D: Shadow-neutralized luminance + Adaptive Gaussian Threshold
    if (best.score < 0.72) {
      const adapt = new cv.Mat();
      const adaptClean = new cv.Mat();
      try {
        cv.adaptiveThreshold(
          blurred,
          adapt,
          255,
          cv.ADAPTIVE_THRESH_GAUSSIAN_C,
          cv.THRESH_BINARY_INV,
          21,
          7
        );
        cv.morphologyEx(adapt, adaptClean, cv.MORPH_CLOSE, closeKernel);
        collectQuadsFromBinaryMask(cv, adaptClean, w, h, mode, edgeData, 'adaptive_thresh', best, roiFocused);
      } finally {
        adapt.delete();
        adaptClean.delete();
      }
    }

    // Strategy E: Saturation channel Otsu (catches white card against colorful table/cloth)
    if (best.score < 0.74) {
      const rgb = new cv.Mat();
      const hsv = new cv.Mat();
      const hsvCh = new cv.MatVector();
      const satThresh = new cv.Mat();
      try {
        cv.cvtColor(src, rgb, cv.COLOR_RGBA2RGB);
        cv.cvtColor(rgb, hsv, cv.COLOR_RGB2HSV);
        cv.split(hsv, hsvCh);
        const sat = hsvCh.get(1);
        cv.GaussianBlur(sat, sat, new cv.Size(5, 5), 0);
        cv.threshold(sat, satThresh, 0, 255, cv.THRESH_BINARY_INV + cv.THRESH_OTSU);
        cv.morphologyEx(satThresh, satThresh, cv.MORPH_CLOSE, closeKernel);
        collectQuadsFromBinaryMask(cv, satThresh, w, h, mode, edgeData, 'hsv_saturation', best, roiFocused);
        sat.delete();
      } catch {
        // Ignore if HSV conversion unavailable
      } finally {
        rgb.delete();
        hsv.delete();
        hsvCh.delete();
        satThresh.delete();
      }
    }

    // Strategy F: jscanify contour detector integration
    if (jscanify && typeof jscanify.findPaperContour === 'function' && best.score < 0.78) {
      let contour: any = null;
      try {
        contour = jscanify.findPaperContour(src);
        if (contour) {
          const pts = jscanify.getCornerPoints(contour, src);
          if (
            pts?.topLeftCorner &&
            pts?.topRightCorner &&
            pts?.bottomRightCorner &&
            pts?.bottomLeftCorner
          ) {
            const q = orderCorners([
              pts.topLeftCorner,
              pts.topRightCorner,
              pts.bottomRightCorner,
              pts.bottomLeftCorner,
            ]);
            const sc = scoreQuad(q, w, h, mode, edgeData, roiFocused);
            if (sc > best.score) {
              best.score = sc;
              best.points = q;
              best.strategy = 'jscanify';
            }
          }
        }
      } catch {
        // Ignore jscanify fallback errors
      } finally {
        if (contour && typeof contour.delete === 'function') contour.delete();
      }
    }
  } finally {
    src.delete();
    gray.delete();
    claheOut.delete();
    blurred.delete();
    cannyMain.delete();
    closed.delete();
    closeKernel.delete();
    dilateKernel.delete();
  }

  const confidence = Math.max(0, Math.min(1, best.score));
  return {
    points: best.points && confidence >= 0.42 ? best.points : null,
    confidence,
    strategy: best.strategy,
  };
}

/**
 * Draws a source image/video/canvas onto a downscaled working canvas for fast detection.
 */
function createScaledWorkCanvas(
  source: HTMLImageElement | HTMLCanvasElement | HTMLVideoElement,
  maxDim: number
): { canvas: HTMLCanvasElement; srcW: number; srcH: number; scale: number } | null {
  const srcW =
    source instanceof HTMLVideoElement
      ? source.videoWidth
      : source instanceof HTMLImageElement
      ? source.naturalWidth || source.width
      : source.width;
  const srcH =
    source instanceof HTMLVideoElement
      ? source.videoHeight
      : source instanceof HTMLImageElement
      ? source.naturalHeight || source.height
      : source.height;

  if (!srcW || !srcH) return null;

  const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(16, Math.round(srcW * scale));
  canvas.height = Math.max(16, Math.round(srcH * scale));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return { canvas, srcW, srcH, scale };
}

/**
 * Synchronous fast detection (returns immediately when OpenCV is already loaded).
 * Ideal for live camera frame loops without Promise overhead.
 */
export function detectDocumentQuadSync(
  source: HTMLImageElement | HTMLCanvasElement | HTMLVideoElement,
  options: DetectQuadOptions = {}
): DetectQuadResult | null {
  if (!cachedRuntime) return null;
  const mode = options.mode ?? 'idcard';
  const maxDim = options.maxDetectDim ?? 480;
  const roiFocused = Boolean(options.roiFocused);

  const scaled = createScaledWorkCanvas(source, maxDim);
  if (!scaled) return null;

  const res = runOpenCvDetection(cachedRuntime, scaled.canvas, mode, roiFocused);
  if (!res.points) {
    return {
      points: getStandardCardQuad(scaled.srcW, scaled.srcH, mode),
      found: false,
      confidence: 0,
      strategy: 'standard_fallback',
      engine: 'opencv+jscanify',
    };
  }

  const invScale = 1 / scaled.scale;
  const mapped = res.points.map((p) => ({
    x: Math.max(0, Math.min(scaled.srcW, p.x * invScale)),
    y: Math.max(0, Math.min(scaled.srcH, p.y * invScale)),
  })) as Quad;

  return {
    points: mapped,
    found: true,
    confidence: res.confidence,
    strategy: res.strategy,
    engine: 'opencv+jscanify',
  };
}

/**
 * Async document/ID card edge detection: ensures OpenCV.js + jscanify are loaded,
 * runs multi-strategy detection, and returns corners in source pixel coordinates.
 */
export async function detectDocumentQuad(
  source: HTMLImageElement | HTMLCanvasElement | HTMLVideoElement,
  options: DetectQuadOptions = {}
): Promise<DetectQuadResult> {
  const mode = options.mode ?? 'idcard';
  const maxDim = options.maxDetectDim ?? 640;
  const roiFocused = Boolean(options.roiFocused);

  const srcW =
    source instanceof HTMLVideoElement
      ? source.videoWidth
      : source instanceof HTMLImageElement
      ? source.naturalWidth || source.width
      : source.width;
  const srcH =
    source instanceof HTMLVideoElement
      ? source.videoHeight
      : source instanceof HTMLImageElement
      ? source.naturalHeight || source.height
      : source.height;

  const runtime = await loadDocumentScanner();
  if (runtime) {
    const syncRes = detectDocumentQuadSync(source, { mode, maxDetectDim: maxDim, roiFocused });
    if (syncRes) return syncRes;
  }

  return {
    points: getStandardCardQuad(srcW || 1000, srcH || 630, mode),
    found: false,
    confidence: 0,
    strategy: 'standard_fallback',
    engine: 'fallback',
  };
}

/**
 * LAB luminance shadow removal: estimates smooth illumination background using
 * morphological dilation + blur, then divides luminance to erase hand/phone shadows
 * while keeping card colors, photos, and printed ink vibrant and crisp.
 */
function removeShadowsInPlace(cv: any, rgbaMat: any): void {
  const rgb = new cv.Mat();
  const lab = new cv.Mat();
  const labPlanes = new cv.MatVector();
  const bg = new cv.Mat();
  const lFloat = new cv.Mat();
  const bgFloat = new cv.Mat();
  const normFloat = new cv.Mat();
  const normU8 = new cv.Mat();
  const kernelSize = Math.max(21, Math.round(Math.min(rgbaMat.cols, rgbaMat.rows) / 24) | 1);
  const kernel = cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(kernelSize, kernelSize));

  try {
    cv.cvtColor(rgbaMat, rgb, cv.COLOR_RGBA2RGB);
    cv.cvtColor(rgb, lab, cv.COLOR_RGB2Lab);
    cv.split(lab, labPlanes);

    const L = labPlanes.get(0);
    try {
      // Smoothly estimate local paper/card illumination level
      cv.dilate(L, bg, kernel);
      const blurSize = Math.max(25, (kernelSize + 10) | 1);
      cv.GaussianBlur(bg, bg, new cv.Size(blurSize, blurSize), 0);

      L.convertTo(lFloat, cv.CV_32F);
      bg.convertTo(bgFloat, cv.CV_32F);
      // Avoid divide-by-zero on very dark pixels
      const minBg = new cv.Mat(bgFloat.rows, bgFloat.cols, cv.CV_32F, new cv.Scalar(40));
      try {
        cv.max(bgFloat, minBg, bgFloat);
      } finally {
        minBg.delete();
      }
      cv.divide(lFloat, bgFloat, normFloat, 245);
      // Blend 78% shadow-removed with 22% original to keep photos natural
      cv.addWeighted(normFloat, 0.78, lFloat, 0.22, 0, normFloat);
      normFloat.convertTo(normU8, cv.CV_8UC1);

      labPlanes.set(0, normU8);
      cv.merge(labPlanes, lab);
      cv.cvtColor(lab, rgb, cv.COLOR_Lab2RGB);
      cv.cvtColor(rgb, rgbaMat, cv.COLOR_RGB2RGBA);
    } finally {
      L.delete();
    }
  } catch (err) {
    console.warn('[documentScanner] Shadow removal fallback:', err);
  } finally {
    rgb.delete();
    lab.delete();
    labPlanes.delete();
    bg.delete();
    lFloat.delete();
    bgFloat.delete();
    normFloat.delete();
    normU8.delete();
    kernel.delete();
  }
}

/**
 * Applies document enhancement & shadow removal directly to a canvas using OpenCV.js.
 */
export function applyScanFilterToCanvas(
  sourceCanvas: HTMLCanvasElement,
  options: {
    mode: ScanEnhanceMode;
    removeShadows?: boolean;
    contrast?: number;
    brightness?: number;
    thresholdMode?: 'adaptive' | 'otsu' | 'simple';
    binaryThreshold?: number;
    adaptiveBlockSize?: number;
    adaptiveC?: number;
  }
): HTMLCanvasElement {
  const {
    mode,
    removeShadows = mode !== 'original',
    contrast = mode === 'enhanced' ? 1.15 : 1.0,
    brightness = 0,
    thresholdMode = 'adaptive',
    binaryThreshold = 128,
    adaptiveBlockSize = 21,
    adaptiveC = 14,
  } = options;

  const out = document.createElement('canvas');
  out.width = sourceCanvas.width;
  out.height = sourceCanvas.height;

  const runtime = cachedRuntime;
  if (runtime) {
    const { cv } = runtime;
    const src = cv.imread(sourceCanvas);
    const dst = new cv.Mat();

    try {
      if (removeShadows && (mode === 'enhanced' || mode === 'bw')) {
        removeShadowsInPlace(cv, src);
      }

      if (mode === 'bw') {
        cv.cvtColor(src, dst, cv.COLOR_RGBA2GRAY, 0);

        if (thresholdMode === 'adaptive') {
          let block = Math.max(3, Math.round(adaptiveBlockSize));
          if (block % 2 === 0) block += 1;
          cv.adaptiveThreshold(
            dst,
            dst,
            255,
            cv.ADAPTIVE_THRESH_GAUSSIAN_C,
            cv.THRESH_BINARY,
            block,
            adaptiveC
          );
        } else if (thresholdMode === 'otsu') {
          cv.threshold(dst, dst, 0, 255, cv.THRESH_BINARY + cv.THRESH_OTSU);
        } else {
          cv.threshold(dst, dst, binaryThreshold, 255, cv.THRESH_BINARY);
        }

        cv.cvtColor(dst, src, cv.COLOR_GRAY2RGBA, 0);
        if (contrast !== 1.0 || brightness !== 0) {
          src.convertTo(src, -1, contrast, brightness);
        }
        cv.imshow(out, src);
        return out;
      }

      // Enhanced (Magic Color) or Original
      if (contrast !== 1.0 || brightness !== 0) {
        src.convertTo(dst, -1, contrast, brightness);
        cv.imshow(out, dst);
      } else {
        cv.imshow(out, src);
      }
      return out;
    } catch (err) {
      console.warn('[documentScanner] Filter processing fallback:', err);
    } finally {
      src.delete();
      dst.delete();
    }
  }

  // Pure JS fallback when OpenCV is unavailable
  const ctx = out.getContext('2d');
  if (ctx) {
    ctx.drawImage(sourceCanvas, 0, 0);
    if (mode !== 'original' || contrast !== 1 || brightness !== 0) {
      try {
        const imgData = ctx.getImageData(0, 0, out.width, out.height);
        const data = imgData.data;
        for (let i = 0; i < data.length; i += 4) {
          if (mode === 'bw') {
            const g = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
            const v = g >= binaryThreshold ? 255 : 0;
            data[i] = data[i + 1] = data[i + 2] = v;
          } else {
            for (let j = 0; j < 3; j++) {
              data[i + j] = Math.min(255, Math.max(0, (data[i + j] - 128) * contrast + 128 + brightness));
            }
          }
        }
        ctx.putImageData(imgData, 0, 0);
      } catch {
        // Leave original image intact
      }
    }
  }
  return out;
}

// Fast bilinear fallback solver for environments without WASM
function solveLinearSystem(A: number[][], B: number[]): number[] {
  const n = B.length;
  for (let i = 0; i < n; i++) {
    let maxEl = Math.abs(A[i][i]);
    let maxRow = i;
    for (let k = i + 1; k < n; k++) {
      if (Math.abs(A[k][i]) > maxEl) {
        maxEl = Math.abs(A[k][i]);
        maxRow = k;
      }
    }
    [A[maxRow], A[i]] = [A[i], A[maxRow]];
    [B[maxRow], B[i]] = [B[i], B[maxRow]];
    if (Math.abs(A[i][i]) < 1e-10) continue;
    for (let k = i + 1; k < n; k++) {
      const c = -A[k][i] / A[i][i];
      for (let j = i; j < n; j++) {
        A[k][j] = i === j ? 0 : A[k][j] + c * A[i][j];
      }
      B[k] += c * B[i];
    }
  }
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = 0;
    for (let j = i + 1; j < n; j++) sum += A[i][j] * x[j];
    x[i] = Math.abs(A[i][i]) < 1e-10 ? 0 : (B[i] - sum) / A[i][i];
  }
  return x;
}

function warpBilinearFallback(
  source: HTMLImageElement | HTMLCanvasElement,
  corners: Quad,
  destW: number,
  destH: number
): HTMLCanvasElement {
  const srcW = source instanceof HTMLImageElement ? source.naturalWidth || source.width : source.width;
  const srcH = source instanceof HTMLImageElement ? source.naturalHeight || source.height : source.height;

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = srcW;
  srcCanvas.height = srcH;
  const srcCtx = srcCanvas.getContext('2d');
  if (!srcCtx) return srcCanvas;
  srcCtx.drawImage(source, 0, 0, srcW, srcH);
  const srcData = srcCtx.getImageData(0, 0, srcW, srcH).data;

  const dstPts = [0, 0, destW, 0, destW, destH, 0, destH];
  const srcPts = corners.flatMap((p) => [p.x, p.y]);
  const A: number[][] = [];
  const B: number[] = [];
  for (let i = 0; i < 4; i++) {
    const x = dstPts[i * 2];
    const y = dstPts[i * 2 + 1];
    const u = srcPts[i * 2];
    const v = srcPts[i * 2 + 1];
    A.push([x, y, 1, 0, 0, 0, -x * u, -y * u]);
    A.push([0, 0, 0, x, y, 1, -x * v, -y * v]);
    B.push(u, v);
  }
  const h = solveLinearSystem(A, B);

  const destCanvas = document.createElement('canvas');
  destCanvas.width = destW;
  destCanvas.height = destH;
  const destCtx = destCanvas.getContext('2d');
  if (!destCtx) return destCanvas;
  const destImg = destCtx.createImageData(destW, destH);
  const d = destImg.data;

  for (let y = 0; y < destH; y++) {
    for (let x = 0; x < destW; x++) {
      const div = h[6] * x + h[7] * y + 1;
      const u = (h[0] * x + h[1] * y + h[2]) / div;
      const v = (h[3] * x + h[4] * y + h[5]) / div;
      const x0 = Math.floor(u);
      const y0 = Math.floor(v);
      const di = (y * destW + x) * 4;

      if (x0 >= 0 && x0 < srcW - 1 && y0 >= 0 && y0 < srcH - 1) {
        const fx = u - x0;
        const fy = v - y0;
        const i00 = (y0 * srcW + x0) * 4;
        const i10 = i00 + 4;
        const i01 = i00 + srcW * 4;
        const i11 = i01 + 4;
        for (let c = 0; c < 3; c++) {
          const top = srcData[i00 + c] * (1 - fx) + srcData[i10 + c] * fx;
          const bot = srcData[i01 + c] * (1 - fx) + srcData[i11 + c] * fx;
          d[di + c] = top * (1 - fy) + bot * fy;
        }
        d[di + 3] = 255;
      } else {
        d[di] = d[di + 1] = d[di + 2] = 255;
        d[di + 3] = 255;
      }
    }
  }

  destCtx.putImageData(destImg, 0, 0);
  return destCanvas;
}

/**
 * Perspective-warps the selected 4 corners using OpenCV.js INTER_CUBIC (ultra crisp
 * text on ID cards), optionally removes shadows, and applies enhancement filters.
 */
export async function warpAndEnhanceCanvas(
  source: HTMLImageElement | HTMLCanvasElement,
  corners: Quad,
  options: WarpEnhanceOptions
): Promise<HTMLCanvasElement> {
  const { outputWidth, outputHeight, mode = 'original', removeShadows = false } = options;
  const ordered = orderCorners(corners);
  const runtime = cachedRuntime || (await loadDocumentScanner());

  let warpedCanvas: HTMLCanvasElement;

  if (runtime) {
    const { cv } = runtime;
    const srcW = source instanceof HTMLImageElement ? source.naturalWidth || source.width : source.width;
    const srcH = source instanceof HTMLImageElement ? source.naturalHeight || source.height : source.height;
    const srcCanvas = document.createElement('canvas');
    srcCanvas.width = srcW;
    srcCanvas.height = srcH;
    const sCtx = srcCanvas.getContext('2d');
    if (!sCtx) throw new Error('Could not acquire canvas context');
    sCtx.drawImage(source, 0, 0, srcW, srcH);

    const src = cv.imread(srcCanvas);
    const dst = new cv.Mat();
    const srcTri = cv.matFromArray(4, 1, cv.CV_32FC2, [
      ordered[0].x, ordered[0].y,
      ordered[1].x, ordered[1].y,
      ordered[2].x, ordered[2].y,
      ordered[3].x, ordered[3].y,
    ]);
    const dstTri = cv.matFromArray(4, 1, cv.CV_32FC2, [
      0, 0,
      outputWidth, 0,
      outputWidth, outputHeight,
      0, outputHeight,
    ]);
    let M: any = null;

    try {
      M = cv.getPerspectiveTransform(srcTri, dstTri);
      cv.warpPerspective(
        src,
        dst,
        M,
        new cv.Size(outputWidth, outputHeight),
        cv.INTER_CUBIC,
        cv.BORDER_REPLICATE,
        new cv.Scalar()
      );

      warpedCanvas = document.createElement('canvas');
      warpedCanvas.width = outputWidth;
      warpedCanvas.height = outputHeight;
      cv.imshow(warpedCanvas, dst);
    } finally {
      if (M) M.delete();
      srcTri.delete();
      dstTri.delete();
      dst.delete();
      src.delete();
    }
  } else {
    warpedCanvas = warpBilinearFallback(source, ordered, outputWidth, outputHeight);
  }

  if (mode === 'original' && !removeShadows) {
    return warpedCanvas;
  }

  return applyScanFilterToCanvas(warpedCanvas, {
    mode,
    removeShadows,
    contrast: options.contrast,
    brightness: options.brightness,
    thresholdMode: options.thresholdMode,
    binaryThreshold: options.binaryThreshold,
    adaptiveBlockSize: options.adaptiveBlockSize,
    adaptiveC: options.adaptiveC,
  });
}

/**
 * Helper to auto-extract a document/ID card directly from a canvas using OpenCV+jscanify.
 */
export async function autoExtractDocument(
  source: HTMLImageElement | HTMLCanvasElement,
  mode: ScanMode = 'document'
): Promise<{ canvas: HTMLCanvasElement; detected: boolean; confidence: number; corners: Quad }> {
  const srcW = source instanceof HTMLImageElement ? source.naturalWidth || source.width : source.width;
  const srcH = source instanceof HTMLImageElement ? source.naturalHeight || source.height : source.height;

  const detection = await detectDocumentQuad(source, { mode, maxDetectDim: 640 });

  if (!detection.found) {
    const out = document.createElement('canvas');
    out.width = srcW;
    out.height = srcH;
    const ctx = out.getContext('2d');
    if (ctx) ctx.drawImage(source, 0, 0, srcW, srcH);
    return { canvas: out, detected: false, confidence: 0, corners: detection.points };
  }

  const q = detection.points;
  let targetW: number;
  let targetH: number;
  if (mode === 'idcard') {
    const avgW = (dist(q[0], q[1]) + dist(q[3], q[2])) / 2;
    const avgH = (dist(q[0], q[3]) + dist(q[1], q[2])) / 2;
    if (avgW >= avgH) {
      targetW = 1280;
      targetH = 808;
    } else {
      targetW = 808;
      targetH = 1280;
    }
  } else {
    const avgW = (dist(q[0], q[1]) + dist(q[3], q[2])) / 2;
    const avgH = (dist(q[0], q[3]) + dist(q[1], q[2])) / 2;
    const isLandscape = avgW > avgH;
    targetW = isLandscape ? 1400 : 990;
    targetH = isLandscape ? 990 : 1400;
  }

  const warped = await warpAndEnhanceCanvas(source, q, {
    outputWidth: targetW,
    outputHeight: targetH,
    mode: 'original',
    removeShadows: false,
  });

  return {
    canvas: warped,
    detected: true,
    confidence: detection.confidence,
    corners: q,
  };
}
