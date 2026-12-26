import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Sparkles, RotateCcw, RotateCw, Maximize2, Check, Loader2, ZoomIn, Sun } from 'lucide-react';
import {
  detectDocumentQuad,
  getStandardCardQuad,
  preloadDocumentScanner,
  warpAndEnhanceCanvas,
  type Point2D,
  type Quad,
  type ScanEnhanceMode,
  type ScanMode,
} from '../utils/documentScanner';

export interface Point {
  x: number;
  y: number;
}

interface PerspectiveCropProps {
  imageSrc: string;
  cardSideTitle?: string;
  scanMode?: ScanMode;
  roiFocused?: boolean;
  onImageChange?: (rotatedDataUrl: string) => void;
  onComplete: (croppedDataUrl: string) => void;
  onCancel: () => void;
}

const CORNER_LABELS = ['Top-Left', 'Top-Right', 'Bottom-Right', 'Bottom-Left'];

export function PerspectiveCrop({
  imageSrc,
  cardSideTitle = 'ID Card',
  scanMode = 'idcard',
  roiFocused = false,
  onImageChange,
  onComplete,
  onCancel,
}: PerspectiveCropProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const loupeCanvasRef = useRef<HTMLCanvasElement>(null);
  const detectRunIdRef = useRef(0);

  const [workingSrc, setWorkingSrc] = useState<string>(imageSrc);
  const [rotating, setRotating] = useState(false);

  const [points, setPoints] = useState<[Point, Point, Point, Point]>([
    { x: 10, y: 10 },
    { x: 90, y: 10 },
    { x: 90, y: 90 },
    { x: 10, y: 90 },
  ]);

  const [imgSize, setImgSize] = useState({ w: 0, h: 0 });
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);
  const [processing, setProcessing] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [detectStatus, setDetectStatus] = useState<'idle' | 'detected' | 'fallback'>('idle');
  const [removeShadows, setRemoveShadows] = useState<boolean>(scanMode === 'idcard' ? false : true);
  const [enhanceMode, setEnhanceMode] = useState<ScanEnhanceMode>('original');

  useEffect(() => {
    preloadDocumentScanner();
  }, []);

  useEffect(() => {
    setWorkingSrc(imageSrc);
  }, [imageSrc]);

  // Keep overlay coordinates synchronized if container resizes (e.g. phone rotation)
  useEffect(() => {
    const imgEl = imgRef.current;
    if (!imgEl || typeof ResizeObserver === 'undefined') return;
    let lastW = imgEl.clientWidth;
    let lastH = imgEl.clientHeight;

    const ro = new ResizeObserver(() => {
      const nextW = imgEl.clientWidth;
      const nextH = imgEl.clientHeight;
      if (nextW <= 0 || nextH <= 0 || (nextW === lastW && nextH === lastH)) return;
      if (lastW > 0 && lastH > 0) {
        const sx = nextW / lastW;
        const sy = nextH / lastH;
        setPoints((prev) => [
          { x: prev[0].x * sx, y: prev[0].y * sy },
          { x: prev[1].x * sx, y: prev[1].y * sy },
          { x: prev[2].x * sx, y: prev[2].y * sy },
          { x: prev[3].x * sx, y: prev[3].y * sy },
        ]);
      }
      lastW = nextW;
      lastH = nextH;
      setImgSize({ w: nextW, h: nextH });
    });

    ro.observe(imgEl);
    return () => ro.disconnect();
  }, [workingSrc]);

  const autoDetectEdges = useCallback(
    async (w: number, h: number) => {
      const imgEl = imgRef.current;
      if (!imgEl || !imgEl.complete || imgEl.naturalWidth <= 0 || w <= 0 || h <= 0) return;

      const runId = ++detectRunIdRef.current;
      setDetecting(true);

      // Immediately place a clean standard quad so the user sees handles right away
      const standardPts = getStandardCardQuad(w, h, scanMode);

      try {
        const result = await detectDocumentQuad(imgEl, {
          mode: scanMode,
          maxDetectDim: 640,
          roiFocused,
        });

        // Ignore stale async results if image changed/rotated mid-detection
        if (runId !== detectRunIdRef.current) return;

        const naturalW = imgEl.naturalWidth;
        const naturalH = imgEl.naturalHeight;
        const scaleX = w / naturalW;
        const scaleY = h / naturalH;

        const mapped = result.points.map((p: Point2D) => ({
          x: Math.max(0, Math.min(w, p.x * scaleX)),
          y: Math.max(0, Math.min(h, p.y * scaleY)),
        })) as [Point, Point, Point, Point];

        setPoints(mapped);
        setDetectStatus(result.found ? 'detected' : 'fallback');
      } catch (err) {
        console.warn('Auto edge detection fallback:', err);
        if (runId === detectRunIdRef.current) {
          setPoints(standardPts);
          setDetectStatus('fallback');
        }
      } finally {
        if (runId === detectRunIdRef.current) {
          setDetecting(false);
        }
      }
    },
    [scanMode, roiFocused]
  );

  const handleImageLoad = () => {
    const imgEl = imgRef.current;
    if (imgEl && imgEl.complete && imgEl.naturalWidth > 0) {
      const w = imgEl.clientWidth;
      const h = imgEl.clientHeight;
      setImgSize({ w, h });
      setPoints(getStandardCardQuad(w, h, scanMode));
      void autoDetectEdges(w, h);
    }
  };

  useEffect(() => {
    if (imgRef.current && imgRef.current.complete && imgRef.current.naturalWidth > 0) {
      handleImageLoad();
    }
  }, [workingSrc]);

  const handleRotate = (direction: 'left' | 'right') => {
    if (rotating || processing) return;
    setRotating(true);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const srcW = img.naturalWidth || img.width;
        const srcH = img.naturalHeight || img.height;
        const canvas = document.createElement('canvas');
        canvas.width = srcH;
        canvas.height = srcW;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.rotate(direction === 'right' ? Math.PI / 2 : -Math.PI / 2);
        ctx.drawImage(img, -srcW / 2, -srcH / 2, srcW, srcH);
        const rotatedDataUrl = canvas.toDataURL('image/jpeg', 0.96);
        setWorkingSrc(rotatedDataUrl);
        onImageChange?.(rotatedDataUrl);
      } catch (err) {
        console.error('Image rotation failed:', err);
      } finally {
        setRotating(false);
      }
    };
    img.onerror = () => setRotating(false);
    img.src = workingSrc;
  };

  const updateLoupe = (point: Point) => {
    if (!loupeCanvasRef.current || !imgRef.current || imgSize.w <= 0 || imgSize.h <= 0) return;
    const canvas = loupeCanvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const scaleX = imgRef.current.naturalWidth / imgSize.w;
    const scaleY = imgRef.current.naturalHeight / imgSize.h;
    const srcX = point.x * scaleX;
    const srcY = point.y * scaleY;
    const sampleSize = Math.max(40, Math.round(Math.min(imgRef.current.naturalWidth, imgRef.current.naturalHeight) * 0.1));

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = false;

    ctx.drawImage(
      imgRef.current,
      srcX - sampleSize / 2,
      srcY - sampleSize / 2,
      sampleSize,
      sampleSize,
      0,
      0,
      canvas.width,
      canvas.height
    );

    const midX = canvas.width / 2;
    const midY = canvas.height / 2;
    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(midX - 16, midY);
    ctx.lineTo(midX + 16, midY);
    ctx.moveTo(midX, midY - 16);
    ctx.lineTo(midX, midY + 16);
    ctx.stroke();

    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(midX, midY, 2.5, 0, Math.PI * 2);
    ctx.fill();
  };

  const handlePointerDown = (idx: number, e: React.PointerEvent) => {
    e.preventDefault();
    setDraggingIdx(idx);
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {}
    updateLoupe(points[idx]);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (draggingIdx !== null && imgRef.current && imgSize.w > 0 && imgSize.h > 0) {
      const rect = imgRef.current.getBoundingClientRect();
      const x = Math.max(0, Math.min(e.clientX - rect.left, imgSize.w));
      const y = Math.max(0, Math.min(e.clientY - rect.top, imgSize.h));

      const newPoints = [...points] as [Point, Point, Point, Point];
      newPoints[draggingIdx] = { x, y };
      setPoints(newPoints);
      updateLoupe({ x, y });
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (draggingIdx !== null) {
      try {
        (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {}
      setDraggingIdx(null);
    }
  };

  const resetToStandard = () => {
    if (imgSize.w > 0 && imgSize.h > 0) {
      setPoints(getStandardCardQuad(imgSize.w, imgSize.h, scanMode));
      setDetectStatus('idle');
    }
  };

  const expandToFit = () => {
    if (imgSize.w > 0 && imgSize.h > 0) {
      const pad = 8;
      setPoints([
        { x: pad, y: pad },
        { x: imgSize.w - pad, y: pad },
        { x: imgSize.w - pad, y: imgSize.h - pad },
        { x: pad, y: imgSize.h - pad },
      ]);
      setDetectStatus('idle');
    }
  };

  const handleCrop = async () => {
    const imgEl = imgRef.current;
    if (!imgEl || imgSize.w <= 0 || imgSize.h <= 0) return;
    setProcessing(true);

    try {
      const scaleX = imgEl.naturalWidth / imgSize.w;
      const scaleY = imgEl.naturalHeight / imgSize.h;
      const quad = points.map((p) => ({ x: p.x * scaleX, y: p.y * scaleY })) as Quad;

      let destW = 1280;
      let destH = 808;
      if (scanMode === 'document') {
        const avgW = (Math.hypot(quad[1].x - quad[0].x, quad[1].y - quad[0].y) + Math.hypot(quad[2].x - quad[3].x, quad[2].y - quad[3].y)) / 2;
        const avgH = (Math.hypot(quad[3].x - quad[0].x, quad[3].y - quad[0].y) + Math.hypot(quad[2].x - quad[1].x, quad[2].y - quad[1].y)) / 2;
        if (avgW >= avgH) {
          destW = 1400;
          destH = 990;
        } else {
          destW = 990;
          destH = 1400;
        }
      }

      const resultCanvas = await warpAndEnhanceCanvas(imgEl, quad, {
        outputWidth: destW,
        outputHeight: destH,
        mode: enhanceMode,
        removeShadows,
        contrast: enhanceMode === 'enhanced' ? 1.15 : 1.0,
        brightness: 0,
      });

      onComplete(resultCanvas.toDataURL('image/jpeg', 0.96));
    } catch (err) {
      console.error('Perspective crop error:', err);
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="flex flex-col items-center space-y-4 max-w-4xl mx-auto w-full">
      {/* Step 1: Rotate First */}
      <div className="w-full flex flex-col sm:flex-row items-center justify-between gap-3 bg-slate-50 p-3.5 px-4 rounded-xl border border-slate-200">
        <div className="text-center sm:text-left">
          <p className="text-xs font-semibold text-slate-900">
            1. Straighten {cardSideTitle}
          </p>
          <p className="text-xs text-slate-500">
            Rotate left or right if the image is sideways, then fine-tune the 4 corners.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleRotate('left')}
            disabled={rotating || processing || imgSize.w === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-800 text-xs font-medium rounded-lg transition border border-slate-200 cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Left</span>
          </button>
          <button
            type="button"
            onClick={() => handleRotate('right')}
            disabled={rotating || processing || imgSize.w === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-800 text-xs font-medium rounded-lg transition border border-slate-200 cursor-pointer disabled:opacity-50"
          >
            <RotateCw className="w-3.5 h-3.5" />
            <span>Right</span>
          </button>
        </div>
      </div>

      {/* Step 2: Corner Controls */}
      <div className="w-full flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            2. Align {cardSideTitle} corners
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {detecting
              ? 'Scanning card edges with OpenCV...'
              : detectStatus === 'detected'
              ? 'Edges detected automatically — drag any corner if needed.'
              : 'Drag the 4 corners to match your card border.'}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => autoDetectEdges(imgSize.w, imgSize.h)}
            disabled={detecting || imgSize.w === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium rounded-lg transition disabled:opacity-50 cursor-pointer"
          >
            {detecting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
            )}
            <span>Auto-Detect</span>
          </button>

          <button
            type="button"
            onClick={resetToStandard}
            disabled={imgSize.w === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium rounded-lg transition border border-slate-200 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
            <span>Standard Ratio</span>
          </button>

          <button
            type="button"
            onClick={expandToFit}
            disabled={imgSize.w === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium rounded-lg transition border border-slate-200 cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5 text-slate-500" />
            <span>Full Image</span>
          </button>
        </div>
      </div>

      {/* Main Interactive Canvas Area */}
      <div
        ref={containerRef}
        className="relative inline-block touch-none select-none border border-slate-300 rounded-2xl overflow-hidden bg-slate-950 max-w-full"
        onPointerMove={handlePointerMove}
      >
        <img
          ref={imgRef}
          src={workingSrc}
          alt="ID Card for crop"
          onLoad={handleImageLoad}
          className="block touch-none select-none"
          style={{ maxWidth: '100%', maxHeight: '60vh' }}
          draggable={false}
        />

        {imgSize.w > 0 && (
          <svg
            className="absolute inset-0 pointer-events-none"
            width={imgSize.w}
            height={imgSize.h}
          >
            <polygon
              points={points.map((p) => `${p.x},${p.y}`).join(' ')}
              fill={detectStatus === 'detected' ? 'rgba(16, 185, 129, 0.16)' : 'rgba(79, 70, 229, 0.18)'}
              stroke={detectStatus === 'detected' ? '#10b981' : '#6366f1'}
              strokeWidth="2.5"
            />
            <line
              x1={points[0].x}
              y1={points[0].y}
              x2={points[2].x}
              y2={points[2].y}
              stroke="rgba(255,255,255,0.28)"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
            <line
              x1={points[1].x}
              y1={points[1].y}
              x2={points[3].x}
              y2={points[3].y}
              stroke="rgba(255,255,255,0.28)"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
          </svg>
        )}

        {imgSize.w > 0 &&
          points.map((p, idx) => {
            const isDragging = draggingIdx === idx;
            return (
              <div
                key={idx}
                onPointerDown={(e) => handlePointerDown(idx, e)}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className={`absolute -ml-5 -mt-5 w-10 h-10 rounded-full cursor-move z-20 flex items-center justify-center transition-transform ${
                  isDragging ? 'scale-125' : 'hover:scale-110'
                }`}
                style={{ left: p.x, top: p.y, touchAction: 'none' }}
              >
                <div
                  className={`w-7 h-7 rounded-full border-2 flex items-center justify-center shadow-md transition-colors ${
                    isDragging
                      ? 'bg-emerald-500 border-white text-slate-950'
                      : detectStatus === 'detected'
                      ? 'bg-white border-emerald-500 text-emerald-700'
                      : 'bg-white border-indigo-600 text-indigo-700'
                  }`}
                >
                  <span className="text-[10px] font-bold leading-none select-none tabular-nums">
                    {idx + 1}
                  </span>
                </div>
              </div>
            );
          })}

        {/* Magnifier Loupe */}
        <div
          className={`absolute top-3 right-3 z-30 transition-all duration-150 pointer-events-none ${
            draggingIdx !== null ? 'opacity-100 scale-100' : 'opacity-0 scale-90'
          }`}
        >
          <div className="bg-slate-900/95 p-1.5 rounded-xl border border-emerald-400/70 shadow-xl flex flex-col items-center">
            <canvas
              ref={loupeCanvasRef}
              width={96}
              height={96}
              className="rounded-lg bg-slate-950 border border-slate-700"
            />
            <div className="flex items-center gap-1 mt-1 text-[10px] font-medium text-emerald-300">
              <ZoomIn className="w-3 h-3" />
              <span>{draggingIdx !== null ? CORNER_LABELS[draggingIdx] : 'Loupe'}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Shadow Removal & Color Mode Strip */}
      <div className="w-full flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl px-4 py-2.5">
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-slate-500 mr-1">Output:</span>
          {(
            [
              { id: 'original', label: 'Original' },
              { id: 'enhanced', label: 'Clear Color' },
              { id: 'bw', label: 'B&W Xerox' },
            ] as Array<{ id: ScanEnhanceMode; label: string }>
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setEnhanceMode(opt.id)}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                enhanceMode === opt.id
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
          <Sun className="w-3.5 h-3.5 text-amber-600" />
          <span>Remove shadows</span>
          <input
            type="checkbox"
            checked={removeShadows}
            onChange={(e) => setRemoveShadows(e.target.checked)}
            className="w-4 h-4 accent-emerald-600 rounded cursor-pointer"
          />
        </label>
      </div>

      {/* Actions */}
      <div className="flex items-center gap-3 pt-1">
        <button
          type="button"
          onClick={onCancel}
          disabled={processing}
          className="px-5 py-2.5 bg-white border border-slate-200 text-slate-700 font-semibold rounded-xl hover:bg-slate-50 transition-colors text-xs sm:text-sm cursor-pointer"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={handleCrop}
          disabled={processing || imgSize.w === 0}
          className="px-7 py-2.5 bg-slate-900 text-white font-semibold rounded-xl hover:bg-slate-800 transition-colors flex items-center gap-2 text-xs sm:text-sm cursor-pointer disabled:opacity-50"
        >
          {processing ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Straightening...</span>
            </>
          ) : (
            <>
              <Check className="w-4 h-4 text-emerald-400" />
              <span>Apply Crop</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
