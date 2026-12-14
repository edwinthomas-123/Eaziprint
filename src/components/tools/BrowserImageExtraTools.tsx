import React, { useState, useRef, useEffect } from 'react';
import { ArrowLeft, Download, Upload, Copy, Check } from 'lucide-react';
import toast from 'react-hot-toast';
import { jsPDF } from 'jspdf';

export type BrowserImageToolId =
  | 'img-flip-mirror'
  | 'img-aspect-crop'
  | 'img-polaroid-border'
  | 'img-invert'
  | 'img-sepia'
  | 'img-sharpen'
  | 'img-threshold-bw'
  | 'img-watermark'
  | 'img-dpi-check'
  | 'img-color-palette'
  | 'img-blur-redact'
  | 'img-circle-crop'
  | 'img-grid-collage'
  | 'img-poster-tile'
  | 'svg-to-png'
  | 'img-to-base64'
  | 'img-brightness-fix'
  | 'img-strip-exif';

interface Props {
  toolId: BrowserImageToolId;
  title: string;
  desc: string;
  onBack: () => void;
}

function rgbToHex(r: number, g: number, b: number) {
  return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
}

function rgbToCmyk(r: number, g: number, b: number) {
  const rr = r / 255, gg = g / 255, bb = b / 255;
  const k = 1 - Math.max(rr, gg, bb);
  if (k === 1) return 'C:0 M:0 Y:0 K:100';
  const c = Math.round(((1 - rr - k) / (1 - k)) * 100);
  const m = Math.round(((1 - gg - k) / (1 - k)) * 100);
  const y = Math.round(((1 - bb - k) / (1 - k)) * 100);
  return `C:${c} M:${m} Y:${y} K:${Math.round(k * 100)}`;
}

export function BrowserImageExtraTool({ toolId, title, desc, onBack }: Props) {
  const [files, setFiles] = useState<File[]>([]);
  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);
  const [imgDims, setImgDims] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Controls
  const [flipH, setFlipH] = useState(true);
  const [flipV, setFlipV] = useState(false);
  const [aspectRatio, setAspectRatio] = useState<'4:6' | '5:7' | 'A4' | '1:1' | 'passport'>('4:6');
  const [borderStyle, setBorderStyle] = useState<'even' | 'polaroid'>('polaroid');
  const [borderCaption, setBorderCaption] = useState('Memories');
  const [thresholdVal, setThresholdVal] = useState(145);
  const [wmText, setWmText] = useState('SAMPLE COPY');
  const [wmOpacity, setWmOpacity] = useState(0.35);
  const [brightness, setBrightness] = useState(120);
  const [contrast, setContrast] = useState(110);
  const [blurPct, setBlurPct] = useState({ x: 20, y: 40, w: 60, h: 20 });
  const [gridSlots, setGridSlots] = useState<2 | 4 | 6 | 8 | 9 | 12>(4);
  const [collageFitMode, setCollageFitMode] = useState<'fit' | 'fill'>('fit');
  const [tileGrid, setTileGrid] = useState<2 | 3>(2);
  const [svgScale, setSvgScale] = useState<number>(3);
  const [palette, setPalette] = useState<{ hex: string; cmyk: string }[]>([]);
  const [base64Out, setBase64Out] = useState('');
  const [copied, setCopied] = useState(false);

  const isMultiFile = toolId === 'img-grid-collage';
  const acceptStr = toolId === 'svg-to-png' ? 'image/svg+xml,.svg' : 'image/*';

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const list: File[] = e.target.files ? Array.from(e.target.files) : [];
    if (!list.length) return;
    setFiles(list);

    const first = list[0];
    if (toolId === 'img-to-base64') {
      const reader = new FileReader();
      reader.onload = () => setBase64Out(String(reader.result || ''));
      reader.readAsDataURL(first);
    }

    const url = URL.createObjectURL(first);
    const img = new Image();
    img.onload = () => {
      setImgEl(img);
      setImgDims({ w: img.naturalWidth || img.width, h: img.naturalHeight || img.height });
    };
    img.src = url;
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !imgEl) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = imgEl.naturalWidth || imgEl.width || 800;
    const h = imgEl.naturalHeight || imgEl.height || 600;

    if (toolId === 'svg-to-png') {
      canvas.width = Math.round(w * svgScale);
      canvas.height = Math.round(h * svgScale);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(imgEl, 0, 0, canvas.width, canvas.height);
      return;
    }

    if (toolId === 'img-aspect-crop') {
      const ratios: Record<string, number> = { '4:6': 4 / 6, '5:7': 5 / 7, A4: 210 / 297, '1:1': 1, passport: 35 / 45 };
      const target = ratios[aspectRatio] || 1;
      let cw = w, ch = h;
      if (w / h > target) {
        cw = Math.round(h * target);
      } else {
        ch = Math.round(w / target);
      }
      canvas.width = cw;
      canvas.height = ch;
      ctx.drawImage(imgEl, (w - cw) / 2, (h - ch) / 2, cw, ch, 0, 0, cw, ch);
      return;
    }

    if (toolId === 'img-circle-crop') {
      const side = Math.min(w, h);
      canvas.width = side;
      canvas.height = side;
      ctx.clearRect(0, 0, side, side);
      ctx.save();
      ctx.beginPath();
      ctx.arc(side / 2, side / 2, side / 2, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(imgEl, (w - side) / 2, (h - side) / 2, side, side, 0, 0, side, side);
      ctx.restore();
      return;
    }

    if (toolId === 'img-polaroid-border') {
      const pad = Math.round(Math.min(w, h) * 0.08);
      const bottomPad = borderStyle === 'polaroid' ? pad * 3.2 : pad;
      canvas.width = w + pad * 2;
      canvas.height = h + pad + bottomPad;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(imgEl, pad, pad, w, h);
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = Math.max(2, pad * 0.08);
      ctx.strokeRect(1, 1, canvas.width - 2, canvas.height - 2);
      if (borderStyle === 'polaroid' && borderCaption.trim()) {
        ctx.fillStyle = '#334155';
        ctx.font = `600 ${Math.round(pad * 0.85)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(borderCaption.trim(), canvas.width / 2, h + pad + bottomPad * 0.62);
      }
      return;
    }

    if (toolId === 'img-grid-collage') {
      const pageW = 1200;
      const pageH = 1697; // A4 portrait ratio
      canvas.width = pageW;
      canvas.height = pageH;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, pageW, pageH);
      const gap = 24;
      const gridMap: Record<2 | 4 | 6 | 8 | 9 | 12, { cols: number; rows: number }> = {
        2: { cols: 1, rows: 2 },
        4: { cols: 2, rows: 2 },
        6: { cols: 2, rows: 3 },
        8: { cols: 2, rows: 4 },
        9: { cols: 3, rows: 3 },
        12: { cols: 3, rows: 4 },
      };
      const { cols, rows } = gridMap[gridSlots];
      const cellW = (pageW - gap * (cols + 1)) / cols;
      const cellH = (pageH - gap * (rows + 1)) / rows;
      const loadImgs = files.slice(0, cols * rows).map(
        (f) =>
          new Promise<HTMLImageElement>((resolve) => {
            const u = URL.createObjectURL(f);
            const i = new Image();
            i.onload = () => resolve(i);
            i.src = u;
          })
      );
      Promise.all(loadImgs).then((loaded) => {
        for (let idx = 0; idx < cols * rows; idx++) {
          const item = loaded[idx % loaded.length];
          if (!item) continue;
          const r = Math.floor(idx / cols);
          const c = idx % cols;
          const x = gap + c * (cellW + gap);
          const y = gap + r * (cellH + gap);
          if (collageFitMode === 'fill') {
            const scale = Math.max(cellW / item.width, cellH / item.height);
            const sw = cellW / scale;
            const sh = cellH / scale;
            ctx.drawImage(item, (item.width - sw) / 2, (item.height - sh) / 2, sw, sh, x, y, cellW, cellH);
          } else {
            // Default: show 100% full image inside its own equal area with zero cropping
            const scale = Math.min(cellW / item.width, cellH / item.height);
            const dw = item.width * scale;
            const dh = item.height * scale;
            const dx = x + (cellW - dw) / 2;
            const dy = y + (cellH - dh) / 2;
            ctx.drawImage(item, dx, dy, dw, dh);
          }
        }
      });
      return;
    }

    canvas.width = w;
    canvas.height = h;
    ctx.save();
    if (toolId === 'img-flip-mirror') {
      ctx.translate(flipH ? w : 0, flipV ? h : 0);
      ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
    }
    if (toolId === 'img-brightness-fix') {
      ctx.filter = `brightness(${brightness}%) contrast(${contrast}%)`;
    } else if (toolId === 'img-sepia') {
      ctx.filter = 'sepia(100%) contrast(105%)';
    } else if (toolId === 'img-invert') {
      ctx.filter = 'invert(100%)';
    } else if (toolId === 'img-sharpen') {
      ctx.filter = 'contrast(128%) saturate(108%)';
    }
    ctx.drawImage(imgEl, 0, 0, w, h);
    ctx.restore();

    if (toolId === 'img-threshold-bw') {
      const imgData = ctx.getImageData(0, 0, w, h);
      const d = imgData.data;
      for (let i = 0; i < d.length; i += 4) {
        const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        const v = lum >= thresholdVal ? 255 : 0;
        d[i] = d[i + 1] = d[i + 2] = v;
      }
      ctx.putImageData(imgData, 0, 0);
    } else if (toolId === 'img-watermark' && wmText.trim()) {
      ctx.save();
      ctx.globalAlpha = wmOpacity;
      ctx.fillStyle = '#0f172a';
      const fontSize = Math.max(24, Math.round(Math.min(w, h) * 0.08));
      ctx.font = `700 ${fontSize}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.translate(w / 2, h / 2);
      ctx.rotate(-Math.PI / 6);
      ctx.fillText(wmText.trim(), 0, 0);
      ctx.restore();
    } else if (toolId === 'img-blur-redact') {
      const rx = Math.round((blurPct.x / 100) * w);
      const ry = Math.round((blurPct.y / 100) * h);
      const rw = Math.max(10, Math.round((blurPct.w / 100) * w));
      const rh = Math.max(10, Math.round((blurPct.h / 100) * h));
      const block = Math.max(8, Math.round(Math.min(w, h) / 35));
      for (let y = ry; y < ry + rh; y += block) {
        for (let x = rx; x < rx + rw; x += block) {
          const px = ctx.getImageData(x, y, 1, 1).data;
          ctx.fillStyle = `rgb(${px[0]},${px[1]},${px[2]})`;
          ctx.fillRect(x, y, block, block);
        }
      }
    } else if (toolId === 'img-color-palette') {
      const buckets = new Map<string, { r: number; g: number; b: number; count: number }>();
      const step = Math.max(4, Math.floor(Math.min(w, h) / 40));
      const data = ctx.getImageData(0, 0, w, h).data;
      for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
          const i = (y * w + x) * 4;
          const r = Math.round(data[i] / 32) * 32;
          const g = Math.round(data[i + 1] / 32) * 32;
          const b = Math.round(data[i + 2] / 32) * 32;
          const key = `${r},${g},${b}`;
          const prev = buckets.get(key);
          buckets.set(key, { r: Math.min(255, r), g: Math.min(255, g), b: Math.min(255, b), count: (prev?.count || 0) + 1 });
        }
      }
      const top = Array.from(buckets.values())
        .sort((a, b) => b.count - a.count)
        .slice(0, 6)
        .map((c) => ({ hex: rgbToHex(c.r, c.g, c.b), cmyk: rgbToCmyk(c.r, c.g, c.b) }));
      setPalette(top);
    }
  }, [
    imgEl,
    files,
    toolId,
    flipH,
    flipV,
    aspectRatio,
    borderStyle,
    borderCaption,
    thresholdVal,
    wmText,
    wmOpacity,
    brightness,
    contrast,
    blurPct,
    gridSlots,
    collageFitMode,
    svgScale,
  ]);

  const handleDownload = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (toolId === 'img-poster-tile' && imgEl) {
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const tw = imgEl.width / tileGrid;
      const th = imgEl.height / tileGrid;
      const tmp = document.createElement('canvas');
      tmp.width = Math.round(tw);
      tmp.height = Math.round(th);
      const tctx = tmp.getContext('2d')!;
      let first = true;
      for (let r = 0; r < tileGrid; r++) {
        for (let c = 0; c < tileGrid; c++) {
          if (!first) pdf.addPage();
          first = false;
          tctx.clearRect(0, 0, tmp.width, tmp.height);
          tctx.drawImage(imgEl, c * tw, r * th, tw, th, 0, 0, tmp.width, tmp.height);
          pdf.addImage(tmp.toDataURL('image/jpeg', 0.92), 'JPEG', 8, 8, 194, 281);
        }
      }
      pdf.save(`poster_${tileGrid}x${tileGrid}_A4.pdf`);
      toast.success(`Saved ${tileGrid * tileGrid}-page A4 poster PDF!`);
      return;
    }

    const isPng = toolId === 'img-circle-crop' || toolId === 'svg-to-png';
    const dataUrl = canvas.toDataURL(isPng ? 'image/png' : 'image/jpeg', 0.93);
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${toolId}_output.${isPng ? 'png' : 'jpg'}`;
    a.click();
    toast.success('Image downloaded!');
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
      <div className="border-b border-slate-100 pb-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 mb-2 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to all tools
        </button>
        <h2 className="text-lg font-bold text-slate-900">{title}</h2>
        <p className="text-xs text-slate-500 mt-0.5">{desc} Processed 100% on your browser.</p>
      </div>

      <label className="block border-2 border-dashed border-slate-200 hover:border-indigo-300 rounded-xl p-5 text-center cursor-pointer transition bg-slate-50/50">
        <input type="file" accept={acceptStr} multiple={isMultiFile} onChange={handleUpload} className="hidden" />
        <Upload className="w-6 h-6 text-emerald-600 mx-auto mb-1.5" />
        <p className="text-sm font-semibold text-slate-800">
          {files.length > 0
            ? `${files.length} file${files.length > 1 ? 's' : ''} loaded (${imgDims.w}×${imgDims.h}px)`
            : isMultiFile
            ? 'Click to select multiple photos'
            : 'Click to select an image'}
        </p>
      </label>

      {/* Tool-specific controls */}
      {toolId === 'img-flip-mirror' && (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setFlipH((v) => !v)}
            className={`flex-1 py-2 rounded-xl text-xs font-semibold border cursor-pointer ${flipH ? 'bg-indigo-600 text-white border-indigo-600' : 'border-slate-200'}`}
          >
            Mirror Horizontal (T-Shirt Transfer)
          </button>
          <button
            type="button"
            onClick={() => setFlipV((v) => !v)}
            className={`flex-1 py-2 rounded-xl text-xs font-semibold border cursor-pointer ${flipV ? 'bg-indigo-600 text-white border-indigo-600' : 'border-slate-200'}`}
          >
            Flip Vertical
          </button>
        </div>
      )}

      {toolId === 'img-aspect-crop' && (
        <div className="flex flex-wrap gap-2">
          {(['4:6', '5:7', 'A4', '1:1', 'passport'] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setAspectRatio(r)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold border cursor-pointer ${aspectRatio === r ? 'bg-indigo-600 text-white border-indigo-600' : 'border-slate-200'}`}
            >
              {r === 'passport' ? 'Passport (35×45mm)' : r}
            </button>
          ))}
        </div>
      )}

      {toolId === 'img-polaroid-border' && (
        <div className="grid sm:grid-cols-2 gap-3">
          <div className="flex gap-2">
            {(['polaroid', 'even'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setBorderStyle(s)}
                className={`flex-1 py-2 rounded-xl text-xs font-semibold border cursor-pointer ${borderStyle === s ? 'bg-indigo-600 text-white border-indigo-600' : 'border-slate-200'}`}
              >
                {s === 'polaroid' ? 'Polaroid Frame' : 'Even White Border'}
              </button>
            ))}
          </div>
          {borderStyle === 'polaroid' && (
            <input
              type="text"
              value={borderCaption}
              onChange={(e) => setBorderCaption(e.target.value)}
              placeholder="Bottom caption..."
              className="px-3 py-2 rounded-xl border border-slate-200 text-xs"
            />
          )}
        </div>
      )}

      {toolId === 'img-threshold-bw' && (
        <div>
          <label className="text-xs font-semibold text-slate-700 block mb-1">B&amp;W Threshold: {thresholdVal}</label>
          <input type="range" min={60} max={220} value={thresholdVal} onChange={(e) => setThresholdVal(Number(e.target.value))} className="w-full" />
        </div>
      )}

      {toolId === 'img-watermark' && (
        <div className="grid sm:grid-cols-2 gap-3">
          <input type="text" value={wmText} onChange={(e) => setWmText(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-200 text-xs" placeholder="Watermark text" />
          <div className="flex items-center gap-2 text-xs">
            <span>Opacity</span>
            <input type="range" min={0.1} max={0.85} step={0.05} value={wmOpacity} onChange={(e) => setWmOpacity(Number(e.target.value))} className="flex-1" />
          </div>
        </div>
      )}

      {toolId === 'img-brightness-fix' && (
        <div className="grid sm:grid-cols-2 gap-3 text-xs">
          <label>
            Brightness ({brightness}%)
            <input type="range" min={60} max={180} value={brightness} onChange={(e) => setBrightness(Number(e.target.value))} className="w-full" />
          </label>
          <label>
            Contrast ({contrast}%)
            <input type="range" min={60} max={180} value={contrast} onChange={(e) => setContrast(Number(e.target.value))} className="w-full" />
          </label>
        </div>
      )}

      {toolId === 'img-blur-redact' && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          {(['x', 'y', 'w', 'h'] as const).map((k) => (
            <label key={k} className="block">
              {k.toUpperCase()} ({blurPct[k]}%)
              <input
                type="range"
                min={0}
                max={95}
                value={blurPct[k]}
                onChange={(e) => setBlurPct({ ...blurPct, [k]: Number(e.target.value) })}
                className="w-full"
              />
            </label>
          ))}
        </div>
      )}

      {toolId === 'img-grid-collage' && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {([2, 4, 6, 8, 9, 12] as const).map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setGridSlots(n)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
                  gridSlots === n
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                1/{n} ({n} per page)
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-600">Image Fit:</span>
            <button
              type="button"
              onClick={() => setCollageFitMode('fit')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                collageFitMode === 'fit'
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'border-slate-200 hover:bg-slate-50'
              }`}
            >
              Full Image (No Crop)
            </button>
            <button
              type="button"
              onClick={() => setCollageFitMode('fill')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                collageFitMode === 'fill'
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'border-slate-200 hover:bg-slate-50'
              }`}
            >
              Crop to Fill
            </button>
          </div>
        </div>
      )}

      {toolId === 'img-poster-tile' && (
        <div className="flex gap-2">
          {([2, 3] as const).map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setTileGrid(n)}
              className={`px-4 py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
                tileGrid === n
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'border-slate-200'
              }`}
            >
              {n}×{n} Grid ({n * n} A4 sheets)
            </button>
          ))}
        </div>
      )}

      {toolId === 'svg-to-png' && (
        <div className="flex items-center gap-3 text-xs">
          <span className="font-semibold">Resolution Scale:</span>
          {[1, 2, 3, 4].map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSvgScale(s)}
              className={`px-3 py-1.5 rounded-lg border font-semibold cursor-pointer ${svgScale === s ? 'bg-indigo-600 text-white border-indigo-600' : 'border-slate-200'}`}
            >
              {s}×
            </button>
          ))}
        </div>
      )}

      {toolId === 'img-dpi-check' && imgDims.w > 0 && (
        <div className="grid sm:grid-cols-3 gap-3 text-xs">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <span className="text-slate-500 block">Resolution</span>
            <strong className="text-sm text-slate-900 tabular-nums">{imgDims.w} × {imgDims.h} px</strong>
          </div>
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200">
            <span className="text-emerald-700 block">Max Sharp Print (300 DPI)</span>
            <strong className="text-sm text-emerald-900 tabular-nums">
              {(imgDims.w / 300).toFixed(2)} × {(imgDims.h / 300).toFixed(2)} in ({((imgDims.w / 300) * 25.4).toFixed(0)} × {((imgDims.h / 300) * 25.4).toFixed(0)} mm)
            </strong>
          </div>
          <div className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-200">
            <span className="text-indigo-700 block">A4 Print Quality</span>
            <strong className="text-sm text-indigo-900">
              {Math.round(Math.min(imgDims.w / 8.27, imgDims.h / 11.69))} DPI ({Math.min(imgDims.w / 8.27, imgDims.h / 11.69) >= 200 ? 'Sharp' : 'Low-Res'})
            </strong>
          </div>
        </div>
      )}

      {toolId === 'img-color-palette' && palette.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {palette.map((c) => (
            <button
              key={c.hex}
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(`${c.hex} (${c.cmyk})`);
                toast.success(`Copied ${c.hex}`);
              }}
              className="flex items-center gap-2.5 p-2.5 rounded-xl border border-slate-200 hover:border-indigo-300 text-left cursor-pointer"
            >
              <span className="w-8 h-8 rounded-lg border border-slate-200 shrink-0" style={{ backgroundColor: c.hex }} />
              <div className="min-w-0">
                <p className="text-xs font-bold font-mono text-slate-900">{c.hex}</p>
                <p className="text-[10px] text-slate-500 font-mono truncate">{c.cmyk}</p>
              </div>
            </button>
          ))}
        </div>
      )}

      {toolId === 'img-to-base64' && base64Out && (
        <div className="space-y-2">
          <textarea readOnly rows={5} value={base64Out} className="w-full p-3 rounded-xl border border-slate-200 font-mono text-[11px] bg-slate-50" />
          <button
            type="button"
            onClick={() => {
              navigator.clipboard.writeText(base64Out);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }}
            className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied Base64' : 'Copy Data URI'}</span>
          </button>
        </div>
      )}

      {imgEl && toolId !== 'img-to-base64' && (
        <div className="space-y-3">
          <div className="bg-slate-100 rounded-xl p-3 flex justify-center overflow-auto max-h-[380px]">
            <canvas ref={canvasRef} className="max-h-[340px] max-w-full rounded-lg shadow-xs bg-white" />
          </div>
          {toolId !== 'img-dpi-check' && toolId !== 'img-color-palette' && (
            <button
              type="button"
              onClick={handleDownload}
              className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>{toolId === 'img-poster-tile' ? 'Download Multi-Page Poster PDF' : 'Download Processed Image'}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
