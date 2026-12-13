import React, { useEffect, useRef, useState } from 'react';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import toast from 'react-hot-toast';
import {
  ArrowLeft,
  Download,
  Upload,
  RotateCcw,
  RotateCw,
  FlipHorizontal2,
  FlipVertical2,
  SlidersHorizontal,
  RefreshCw,
  FileType,
  Calculator,
  Loader2,
} from 'lucide-react';

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

function ToolHeader({
  title,
  subtitle,
  onBack,
}: {
  title: string;
  subtitle: string;
  onBack: () => void;
}) {
  return (
    <div className="space-y-3 mb-6">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 transition cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>All Tools</span>
      </button>
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">{title}</h1>
        <p className="text-sm text-slate-500 mt-0.5">{subtitle}</p>
      </div>
    </div>
  );
}

/* ============================================================================
 * 1. IMAGE CONVERTER & RESIZER (JPG / PNG / WebP + Print Presets)
 * ========================================================================== */
const RESIZE_PRESETS = [
  { label: 'Original', w: 0, h: 0 },
  { label: 'A4 (300 DPI)', w: 2480, h: 3508 },
  { label: '4×6 Photo', w: 1200, h: 1800 },
  { label: 'Passport (35×45mm)', w: 413, h: 531 },
  { label: 'Full HD (1920px)', w: 1920, h: 1080 },
];

export function ImageConverterResizerTool({ onBack }: { onBack: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [origDims, setOrigDims] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [width, setWidth] = useState(0);
  const [height, setHeight] = useState(0);
  const [lockAspect, setLockAspect] = useState(true);
  const [format, setFormat] = useState<'image/jpeg' | 'image/png' | 'image/webp'>('image/jpeg');
  const [quality, setQuality] = useState(88);
  const [previewUrl, setPreviewUrl] = useState('');
  const [outputInfo, setOutputInfo] = useState<{ blob: Blob; sizeKb: number } | null>(null);

  const loadImg = (f: File) => {
    setFile(f);
    setOutputInfo(null);
    const url = URL.createObjectURL(f);
    setPreviewUrl(url);
    const img = new Image();
    img.onload = () => {
      setOrigDims({ w: img.width, h: img.height });
      setWidth(img.width);
      setHeight(img.height);
    };
    img.src = url;
  };

  const handleWidthChange = (newW: number) => {
    setWidth(newW);
    if (lockAspect && origDims.w > 0) {
      setHeight(Math.max(1, Math.round((newW / origDims.w) * origDims.h)));
    }
  };

  const handleHeightChange = (newH: number) => {
    setHeight(newH);
    if (lockAspect && origDims.h > 0) {
      setWidth(Math.max(1, Math.round((newH / origDims.h) * origDims.w)));
    }
  };

  const handleConvert = async () => {
    if (!file || !previewUrl) return;
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = previewUrl;
    });

    const targetW = Math.max(1, width || img.width);
    const targetH = Math.max(1, height || img.height);
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (format === 'image/jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetW, targetH);
    }
    ctx.drawImage(img, 0, 0, targetW, targetH);

    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const ext = format === 'image/png' ? 'png' : format === 'image/webp' ? 'webp' : 'jpg';
        setOutputInfo({ blob, sizeKb: Math.round(blob.size / 1024) });
        downloadBlob(blob, `${file.name.replace(/\.[^.]+$/, '')}_${targetW}x${targetH}.${ext}`);
        toast.success('Converted & downloaded image');
      },
      format,
      quality / 100
    );
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
      <ToolHeader
        title="Image Converter & Resizer"
        subtitle="Convert between JPG, PNG, and WebP or resize to exact print dimensions."
        onBack={onBack}
      />

      <label className="block border-2 border-dashed border-slate-300 hover:border-indigo-400 bg-slate-50/70 rounded-xl p-6 text-center cursor-pointer transition">
        <Upload className="w-6 h-6 text-indigo-600 mx-auto mb-2" />
        <span className="block text-sm font-semibold text-slate-800">
          {file ? file.name : 'Choose an image (JPG, PNG, WebP)'}
        </span>
        {file && (
          <span className="block text-xs text-slate-500 mt-0.5 tabular-nums">
            {origDims.w} × {origDims.h}px · {Math.round(file.size / 1024)} KB
          </span>
        )}
        <input
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) loadImg(f);
          }}
        />
      </label>

      {file && (
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">Size Presets</label>
            <div className="flex flex-wrap gap-1.5">
              {RESIZE_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    if (p.w === 0) {
                      setWidth(origDims.w);
                      setHeight(origDims.h);
                    } else {
                      setLockAspect(false);
                      setWidth(p.w);
                      setHeight(p.h);
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/50 text-xs font-medium text-slate-700 cursor-pointer transition"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Width (px)</label>
              <input
                type="number"
                min={1}
                max={8000}
                value={width}
                onChange={(e) => handleWidthChange(Number(e.target.value) || 1)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Height (px)</label>
              <input
                type="number"
                min={1}
                max={8000}
                value={height}
                onChange={(e) => handleHeightChange(Number(e.target.value) || 1)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Format</label>
              <select
                value={format}
                onChange={(e) => setFormat(e.target.value as any)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
              >
                <option value="image/jpeg">JPG</option>
                <option value="image/png">PNG</option>
                <option value="image/webp">WebP</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <label className="flex items-center gap-2 cursor-pointer text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={lockAspect}
                onChange={(e) => setLockAspect(e.target.checked)}
                className="w-4 h-4 accent-indigo-600"
              />
              <span>Keep aspect ratio</span>
            </label>

            {format !== 'image/png' && (
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <span>Quality</span>
                <input
                  type="range"
                  min={40}
                  max={100}
                  value={quality}
                  onChange={(e) => setQuality(Number(e.target.value))}
                  className="accent-indigo-600"
                />
                <span className="font-semibold tabular-nums w-8">{quality}%</span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleConvert}
              className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition inline-flex items-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Convert &amp; Download</span>
            </button>
            {outputInfo && (
              <span className="text-xs text-emerald-700 font-medium tabular-nums">
                Saved ({outputInfo.sizeKb} KB)
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * 2. BROWSER PHOTO EDITOR (Crop, Rotate, Flip, Brightness/Contrast, B&W)
 * ========================================================================== */
const CROP_RATIOS = [
  { id: 'free', label: 'Original', ratio: 0 },
  { id: '1:1', label: '1:1 Square', ratio: 1 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: '3:2', label: '3:2 Photo', ratio: 1.5 },
  { id: 'a4', label: 'A4 Portrait', ratio: 210 / 297 },
  { id: 'passport', label: 'Passport 35×45', ratio: 35 / 45 },
];

export function ImageEditorTool({ onBack }: { onBack: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);
  const [rotation, setRotation] = useState(0);
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [grayscale, setGrayscale] = useState(false);
  const [cropId, setCropId] = useState('free');
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const loadFile = (f: File) => {
    setFile(f);
    setRotation(0);
    setFlipH(false);
    setFlipV(false);
    setBrightness(100);
    setContrast(100);
    setGrayscale(false);
    setCropId('free');
    const url = URL.createObjectURL(f);
    const img = new Image();
    img.onload = () => setImgEl(img);
    img.src = url;
  };

  const renderToCanvas = (canvas: HTMLCanvasElement, source: HTMLImageElement, maxDim?: number) => {
    const rad = (rotation * Math.PI) / 180;
    const swap = rotation % 180 !== 0;
    const rawW = swap ? source.height : source.width;
    const rawH = swap ? source.width : source.height;

    const ratioObj = CROP_RATIOS.find((c) => c.id === cropId);
    let cropW = rawW;
    let cropH = rawH;
    if (ratioObj && ratioObj.ratio > 0) {
      if (rawW / rawH > ratioObj.ratio) {
        cropW = Math.round(rawH * ratioObj.ratio);
      } else {
        cropH = Math.round(rawW / ratioObj.ratio);
      }
    }

    const scale = maxDim && Math.max(cropW, cropH) > maxDim ? maxDim / Math.max(cropW, cropH) : 1;
    canvas.width = Math.max(1, Math.round(cropW * scale));
    canvas.height = Math.max(1, Math.round(cropH * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.filter = `brightness(${brightness}%) contrast(${contrast}%) ${grayscale ? 'grayscale(100%)' : ''}`;
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(rad);
    ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
    ctx.drawImage(
      source,
      (-source.width * scale) / 2,
      (-source.height * scale) / 2,
      source.width * scale,
      source.height * scale
    );
    ctx.restore();
  };

  useEffect(() => {
    if (imgEl && canvasRef.current) {
      renderToCanvas(canvasRef.current, imgEl, 900);
    }
  }, [imgEl, rotation, flipH, flipV, brightness, contrast, grayscale, cropId]);

  const handleExport = (mime: 'image/jpeg' | 'image/png') => {
    if (!imgEl || !file) return;
    const fullCanvas = document.createElement('canvas');
    renderToCanvas(fullCanvas, imgEl);
    fullCanvas.toBlob(
      (blob) => {
        if (!blob) return;
        downloadBlob(
          blob,
          `${file.name.replace(/\.[^.]+$/, '')}_edited.${mime === 'image/png' ? 'png' : 'jpg'}`
        );
        toast.success('Exported edited photo');
      },
      mime,
      0.93
    );
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
      <ToolHeader
        title="Photo Editor (Crop, Rotate & Filters)"
        subtitle="Edit, crop, brighten, or convert photos to B&W directly in your browser."
        onBack={onBack}
      />

      {!imgEl ? (
        <label className="block border-2 border-dashed border-slate-300 hover:border-indigo-400 bg-slate-50/70 rounded-xl p-8 text-center cursor-pointer transition">
          <Upload className="w-6 h-6 text-indigo-600 mx-auto mb-2" />
          <span className="block text-sm font-semibold text-slate-800">Upload a photo to edit</span>
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) loadFile(f);
            }}
          />
        </label>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 bg-slate-100 rounded-xl p-4 flex items-center justify-center min-h-[300px]">
            <canvas ref={canvasRef} className="max-h-[420px] max-w-full rounded-lg shadow-xs" />
          </div>

          <div className="lg:col-span-5 space-y-4">
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setRotation((r) => (r + 270) % 360)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Left
              </button>
              <button
                type="button"
                onClick={() => setRotation((r) => (r + 90) % 360)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5" /> Right
              </button>
              <button
                type="button"
                onClick={() => setFlipH((v) => !v)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
              >
                <FlipHorizontal2 className="w-3.5 h-3.5" /> Flip H
              </button>
              <button
                type="button"
                onClick={() => setFlipV((v) => !v)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
              >
                <FlipVertical2 className="w-3.5 h-3.5" /> Flip V
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">Aspect Crop</label>
              <div className="flex flex-wrap gap-1.5">
                {CROP_RATIOS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCropId(c.id)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      cropId === c.id
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <div className="flex justify-between text-xs text-slate-600 mb-1">
                  <span>Brightness</span>
                  <span className="tabular-nums font-semibold">{brightness}%</span>
                </div>
                <input
                  type="range"
                  min={50}
                  max={160}
                  value={brightness}
                  onChange={(e) => setBrightness(Number(e.target.value))}
                  className="w-full accent-indigo-600"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs text-slate-600 mb-1">
                  <span>Contrast</span>
                  <span className="tabular-nums font-semibold">{contrast}%</span>
                </div>
                <input
                  type="range"
                  min={50}
                  max={180}
                  value={contrast}
                  onChange={(e) => setContrast(Number(e.target.value))}
                  className="w-full accent-indigo-600"
                />
              </div>

              <label className="flex items-center gap-2 cursor-pointer text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={grayscale}
                  onChange={(e) => setGrayscale(e.target.checked)}
                  className="w-4 h-4 accent-indigo-600"
                />
                <span>Black &amp; White (Grayscale)</span>
              </label>
            </div>

            <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => handleExport('image/jpeg')}
                className="flex-1 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Save JPG
              </button>
              <button
                type="button"
                onClick={() => handleExport('image/png')}
                className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Save PNG
              </button>
              <button
                type="button"
                onClick={() => {
                  setRotation(0);
                  setFlipH(false);
                  setFlipV(false);
                  setBrightness(100);
                  setContrast(100);
                  setGrayscale(false);
                  setCropId('free');
                }}
                className="px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                title="Reset"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * 3. TEXT / NOTES TO PRINTABLE PDF
 * ========================================================================== */
export function TextToPdfTool({ onBack }: { onBack: () => void }) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [fontSize, setFontSize] = useState(12);
  const [pageSize, setPageSize] = useState<'A4' | 'Letter'>('A4');
  const [busy, setBusy] = useState(false);

  const handleGenerate = async () => {
    if (!body.trim() && !title.trim()) {
      toast.error('Enter some text first');
      return;
    }
    setBusy(true);
    try {
      const pdf = await PDFDocument.create();
      const font = await pdf.embedFont(StandardFonts.Helvetica);
      const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
      const [w, h] = pageSize === 'A4' ? [595.28, 841.89] : [612, 792];
      const margin = 48;
      const maxWidth = w - margin * 2;
      const lineH = fontSize * 1.45;

      let page = pdf.addPage([w, h]);
      let y = h - margin;

      const sanitize = (s: string) => s.replace(/[^\x20-\x7E\n]/g, ' ');

      if (title.trim()) {
        page.drawText(sanitize(title.trim()), {
          x: margin,
          y: y - 18,
          size: 18,
          font: bold,
          color: rgb(0.08, 0.1, 0.16),
        });
        y -= 36;
      }

      const paragraphs = sanitize(body).split('\n');
      for (const para of paragraphs) {
        const words = para.split(/\s+/);
        let line = '';
        for (const word of words) {
          const test = line ? `${line} ${word}` : word;
          if (font.widthOfTextAtSize(test, fontSize) > maxWidth && line) {
            if (y < margin + lineH) {
              page = pdf.addPage([w, h]);
              y = h - margin;
            }
            page.drawText(line, { x: margin, y: y - fontSize, size: fontSize, font, color: rgb(0.12, 0.14, 0.18) });
            y -= lineH;
            line = word;
          } else {
            line = test;
          }
        }
        if (y < margin + lineH) {
          page = pdf.addPage([w, h]);
          y = h - margin;
        }
        if (line) {
          page.drawText(line, { x: margin, y: y - fontSize, size: fontSize, font, color: rgb(0.12, 0.14, 0.18) });
        }
        y -= lineH;
      }

      const bytes = await pdf.save();
      downloadBlob(
        new Blob([bytes as any], { type: 'application/pdf' }),
        `${(title.trim() || 'document').replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`
      );
      toast.success('Created printable PDF');
    } catch (e: any) {
      toast.error(e?.message || 'Could not create PDF');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
      <ToolHeader
        title="Text / Notes to PDF"
        subtitle="Turn pasted notes, letters, or plain text into a clean printable PDF."
        onBack={onBack}
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="sm:col-span-1">
          <label className="block text-xs font-semibold text-slate-600 mb-1">Heading (optional)</label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Assignment Title"
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Paper Size</label>
          <select
            value={pageSize}
            onChange={(e) => setPageSize(e.target.value as any)}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
          >
            <option value="A4">A4</option>
            <option value="Letter">Letter</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Font Size (pt)</label>
          <input
            type="number"
            min={9}
            max={20}
            value={fontSize}
            onChange={(e) => setFontSize(Math.max(9, Math.min(20, Number(e.target.value) || 12)))}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl tabular-nums"
          />
        </div>
      </div>

      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        rows={10}
        placeholder="Paste or type your document content here..."
        className="w-full p-3.5 text-sm border border-slate-200 rounded-xl outline-none focus:border-indigo-400"
      />

      <button
        type="button"
        onClick={handleGenerate}
        disabled={busy}
        className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
      >
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileType className="w-4 h-4" />}
        <span>Generate PDF</span>
      </button>
    </div>
  );
}

/* ============================================================================
 * 4. PRINT SHEET, DPI & COST CALCULATOR
 * ========================================================================== */
const PAPER_SIZES = [
  { name: 'A4', mm: '210 × 297 mm', inch: '8.27 × 11.69 in', px300: '2480 × 3508 px' },
  { name: 'A3', mm: '297 × 420 mm', inch: '11.69 × 16.54 in', px300: '3508 × 4961 px' },
  { name: 'A5', mm: '148 × 210 mm', inch: '5.83 × 8.27 in', px300: '1748 × 2480 px' },
  { name: 'Legal', mm: '216 × 356 mm', inch: '8.50 × 14.00 in', px300: '2550 × 4200 px' },
  { name: '4×6 Photo', mm: '102 × 152 mm', inch: '4.00 × 6.00 in', px300: '1200 × 1800 px' },
  { name: 'CR80 ID Card', mm: '85.6 × 54 mm', inch: '3.37 × 2.13 in', px300: '1011 × 638 px' },
  { name: 'Passport Photo', mm: '35 × 45 mm', inch: '1.38 × 1.77 in', px300: '413 × 531 px' },
];

export function PrintSizeCalculatorTool({ onBack }: { onBack: () => void }) {
  const [pages, setPages] = useState(20);
  const [copies, setCopies] = useState(1);
  const [duplex, setDuplex] = useState(true);
  const [nup, setNup] = useState<1 | 2 | 4>(1);
  const [ratePerSide, setRatePerSide] = useState(2);

  const printedSides = Math.ceil(pages / nup) * copies;
  const physicalSheets = duplex ? Math.ceil(printedSides / 2) : printedSides;
  const estCost = printedSides * ratePerSide;

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-6">
      <ToolHeader
        title="Print Sheet & Size Calculator"
        subtitle="Calculate exact sheets needed, printing cost, and 300 DPI dimensions."
        onBack={onBack}
      />

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Document Pages</label>
          <input
            type="number"
            min={1}
            value={pages}
            onChange={(e) => setPages(Math.max(1, Number(e.target.value) || 1))}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl tabular-nums"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Copies</label>
          <input
            type="number"
            min={1}
            value={copies}
            onChange={(e) => setCopies(Math.max(1, Number(e.target.value) || 1))}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl tabular-nums"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Pages / Side</label>
          <select
            value={nup}
            onChange={(e) => setNup(Number(e.target.value) as 1 | 2 | 4)}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
          >
            <option value={1}>1-Up (Normal)</option>
            <option value={2}>2-Up</option>
            <option value={4}>4-Up</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Sides</label>
          <select
            value={duplex ? 'double' : 'single'}
            onChange={(e) => setDuplex(e.target.value === 'double')}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
          >
            <option value="single">Single-Sided</option>
            <option value="double">Double-Sided</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Rate (₹/side)</label>
          <input
            type="number"
            min={0}
            step={0.5}
            value={ratePerSide}
            onChange={(e) => setRatePerSide(Math.max(0, Number(e.target.value) || 0))}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl tabular-nums"
          />
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-4">
        <div>
          <span className="text-xs text-slate-500 block">Paper Sheets</span>
          <span className="text-xl font-bold text-slate-900 tabular-nums">{physicalSheets}</span>
        </div>
        <div>
          <span className="text-xs text-slate-500 block">Printed Sides</span>
          <span className="text-xl font-bold text-slate-900 tabular-nums">{printedSides}</span>
        </div>
        <div>
          <span className="text-xs text-slate-500 block">Estimated Total</span>
          <span className="text-xl font-bold text-indigo-600 tabular-nums">₹{estCost.toFixed(2)}</span>
        </div>
      </div>

      <div className="overflow-x-auto border border-slate-200 rounded-xl">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
            <tr>
              <th className="px-4 py-2.5 font-semibold">Format</th>
              <th className="px-4 py-2.5 font-semibold">Millimeters</th>
              <th className="px-4 py-2.5 font-semibold">Inches</th>
              <th className="px-4 py-2.5 font-semibold">300 DPI Pixels</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-slate-700 tabular-nums">
            {PAPER_SIZES.map((row) => (
              <tr key={row.name} className="hover:bg-slate-50/70">
                <td className="px-4 py-2.5 font-semibold text-slate-900">{row.name}</td>
                <td className="px-4 py-2.5">{row.mm}</td>
                <td className="px-4 py-2.5">{row.inch}</td>
                <td className="px-4 py-2.5 font-mono text-slate-600">{row.px300}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
