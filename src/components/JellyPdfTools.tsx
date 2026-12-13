import React, { useState } from 'react';
import { PDFDocument, StandardFonts, rgb, degrees } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import toast from 'react-hot-toast';
import {
  ArrowLeft,
  Download,
  Loader2,
  Upload,
  FileImage,
  ArrowUpDown,
  RotateCw,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Hash,
  Grid2x2,
  Contrast,
  FileText,
  Copy,
  Check,
} from 'lucide-react';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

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

function PdfDropBox({
  file,
  onSelect,
  label = 'Choose a PDF file',
}: {
  file: File | null;
  onSelect: (f: File) => void;
  label?: string;
}) {
  return (
    <label className="block border-2 border-dashed border-slate-300 hover:border-indigo-400 bg-slate-50/70 hover:bg-indigo-50/30 rounded-xl p-6 text-center cursor-pointer transition">
      <Upload className="w-6 h-6 text-indigo-600 mx-auto mb-2" />
      <span className="block text-sm font-semibold text-slate-800">
        {file ? file.name : label}
      </span>
      <span className="block text-xs text-slate-500 mt-0.5">
        {file ? `${(file.size / 1024 / 1024).toFixed(2)} MB · Click to change` : 'Processed locally in your browser'}
      </span>
      <input
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onSelect(f);
        }}
      />
    </label>
  );
}

/* ============================================================================
 * 1. PDF TO IMAGES
 * ========================================================================== */
export function PdfToImageTool({ onBack }: { onBack: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [format, setFormat] = useState<'image/jpeg' | 'image/png' | 'image/webp'>('image/jpeg');
  const [scale, setScale] = useState<number>(2);
  const [busy, setBusy] = useState(false);
  const [pages, setPages] = useState<{ pageNum: number; url: string; blob: Blob }[]>([]);

  const handleConvert = async () => {
    if (!file) return;
    setBusy(true);
    pages.forEach((p) => URL.revokeObjectURL(p.url));
    setPages([]);
    try {
      const buf = await file.arrayBuffer();
      const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;
      const out: { pageNum: number; url: string; blob: Blob }[] = [];
      const limit = Math.min(pdf.numPages, 40);

      for (let i = 1; i <= limit; i++) {
        const page = await pdf.getPage(i);
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        const ctx = canvas.getContext('2d');
        if (!ctx) continue;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport, canvas } as any).promise;

        const blob = await new Promise<Blob>((resolve, reject) => {
          canvas.toBlob(
            (b) => (b ? resolve(b) : reject(new Error('Image export failed'))),
            format,
            0.92
          );
        });
        out.push({ pageNum: i, url: URL.createObjectURL(blob), blob });
      }
      setPages(out);
      toast.success(`Rendered ${out.length} page${out.length === 1 ? '' : 's'}`);
    } catch (e: any) {
      toast.error(e?.message || 'Could not convert PDF');
    } finally {
      setBusy(false);
    }
  };

  const ext = format === 'image/png' ? 'png' : format === 'image/webp' ? 'webp' : 'jpg';
  const baseName = (file?.name || 'document').replace(/\.pdf$/i, '');

  const downloadAll = () => {
    pages.forEach((p, idx) => {
      setTimeout(() => downloadBlob(p.blob, `${baseName}_page_${p.pageNum}.${ext}`), idx * 140);
    });
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
      <ToolHeader
        title="PDF to Images"
        subtitle="Convert PDF pages into crisp JPG, PNG, or WebP images."
        onBack={onBack}
      />
      <PdfDropBox file={file} onSelect={setFile} />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1.5">Output Format</label>
          <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-lg">
            {[
              { id: 'image/jpeg', label: 'JPG' },
              { id: 'image/png', label: 'PNG' },
              { id: 'image/webp', label: 'WebP' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFormat(opt.id as any)}
                className={`py-1.5 text-xs font-semibold rounded-md transition cursor-pointer ${
                  format === opt.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1.5">Resolution</label>
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-lg">
            {[
              { v: 1.5, label: 'Standard (150 DPI)' },
              { v: 2.5, label: 'Print HD (250 DPI)' },
            ].map((opt) => (
              <button
                key={opt.v}
                type="button"
                onClick={() => setScale(opt.v)}
                className={`py-1.5 text-xs font-semibold rounded-md transition cursor-pointer ${
                  scale === opt.v ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={handleConvert}
          disabled={!file || busy}
          className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileImage className="w-4 h-4" />}
          <span>{busy ? 'Rendering...' : 'Convert to Images'}</span>
        </button>

        {pages.length > 1 && (
          <button
            type="button"
            onClick={downloadAll}
            className="px-4 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-800 text-sm font-semibold transition inline-flex items-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Download All ({pages.length})</span>
          </button>
        )}
      </div>

      {pages.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 pt-2">
          {pages.map((p) => (
            <div key={p.pageNum} className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50">
              <div className="aspect-[3/4] bg-white flex items-center justify-center p-2">
                <img src={p.url} alt={`Page ${p.pageNum}`} className="max-h-full max-w-full object-contain" />
              </div>
              <div className="px-2.5 py-2 flex items-center justify-between border-t border-slate-200 bg-white">
                <span className="text-xs font-medium text-slate-600 tabular-nums">Page {p.pageNum}</span>
                <button
                  type="button"
                  onClick={() => downloadBlob(p.blob, `${baseName}_page_${p.pageNum}.${ext}`)}
                  className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                >
                  Save
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * 2. ORGANIZE, REORDER & DELETE PDF PAGES
 * ========================================================================== */
interface OrganizedPage {
  origIndex: number;
  rotation: number;
  thumb: string;
}

export function OrganizePdfTool({ onBack }: { onBack: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [pages, setPages] = useState<OrganizedPage[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadPdf = async (f: File) => {
    setFile(f);
    setLoading(true);
    setPages([]);
    try {
      const buf = await f.arrayBuffer();
      const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;
      const list: OrganizedPage[] = [];
      for (let i = 1; i <= Math.min(pdf.numPages, 60); i++) {
        const page = await pdf.getPage(i);
        const vp = page.getViewport({ scale: 0.45 });
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(vp.width);
        canvas.height = Math.round(vp.height);
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvasContext: ctx, viewport: vp, canvas } as any).promise;
        }
        list.push({ origIndex: i - 1, rotation: 0, thumb: canvas.toDataURL('image/jpeg', 0.75) });
      }
      setPages(list);
    } catch (e: any) {
      toast.error(e?.message || 'Could not read PDF');
    } finally {
      setLoading(false);
    }
  };

  const move = (idx: number, dir: -1 | 1) => {
    const next = idx + dir;
    if (next < 0 || next >= pages.length) return;
    const copy = [...pages];
    [copy[idx], copy[next]] = [copy[next], copy[idx]];
    setPages(copy);
  };

  const rotate = (idx: number) => {
    setPages((prev) =>
      prev.map((p, i) => (i === idx ? { ...p, rotation: (p.rotation + 90) % 360 } : p))
    );
  };

  const remove = (idx: number) => {
    setPages((prev) => prev.filter((_, i) => i !== idx));
  };

  const exportPdf = async () => {
    if (!file || pages.length === 0) return;
    setSaving(true);
    try {
      const src = await PDFDocument.load(await file.arrayBuffer());
      const out = await PDFDocument.create();
      const copied = await out.copyPages(
        src,
        pages.map((p) => p.origIndex)
      );
      copied.forEach((pg, i) => {
        if (pages[i].rotation) {
          pg.setRotation(degrees((pg.getRotation().angle + pages[i].rotation) % 360));
        }
        out.addPage(pg);
      });
      const bytes = await out.save();
      downloadBlob(
        new Blob([bytes as any], { type: 'application/pdf' }),
        `${file.name.replace(/\.pdf$/i, '')}_organized.pdf`
      );
      toast.success('Saved organized PDF');
    } catch (e: any) {
      toast.error(e?.message || 'Export failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
      <ToolHeader
        title="Organize & Delete Pages"
        subtitle="Reorder, rotate individual pages, or remove unwanted pages."
        onBack={onBack}
      />
      <PdfDropBox file={file} onSelect={loadPdf} />

      {loading && (
        <div className="flex items-center justify-center gap-2 py-8 text-sm text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading pages...</span>
        </div>
      )}

      {pages.length > 0 && (
        <>
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 tabular-nums">
              {pages.length} page{pages.length === 1 ? '' : 's'} remaining
            </span>
            <button
              type="button"
              onClick={exportPdf}
              disabled={saving}
              className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
              <span>Save PDF</span>
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
            {pages.map((p, idx) => (
              <div key={`${p.origIndex}-${idx}`} className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50 flex flex-col">
                <div className="aspect-[3/4] bg-white flex items-center justify-center p-2 overflow-hidden">
                  <img
                    src={p.thumb}
                    alt={`Page ${idx + 1}`}
                    style={{ transform: `rotate(${p.rotation}deg)` }}
                    className="max-h-full max-w-full object-contain transition-transform"
                  />
                </div>
                <div className="p-1.5 border-t border-slate-200 bg-white flex items-center justify-between gap-1">
                  <span className="text-[11px] font-semibold text-slate-600 pl-1 tabular-nums">{idx + 1}</span>
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => move(idx, -1)}
                      disabled={idx === 0}
                      title="Move left"
                      className="p-1 rounded hover:bg-slate-100 text-slate-600 disabled:opacity-30 cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => move(idx, 1)}
                      disabled={idx === pages.length - 1}
                      title="Move right"
                      className="p-1 rounded hover:bg-slate-100 text-slate-600 disabled:opacity-30 cursor-pointer"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => rotate(idx)}
                      title="Rotate 90°"
                      className="p-1 rounded hover:bg-slate-100 text-slate-600 cursor-pointer"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => remove(idx)}
                      title="Delete page"
                      className="p-1 rounded hover:bg-rose-50 text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/* ============================================================================
 * 3. ADD PAGE NUMBERS TO PDF
 * ========================================================================== */
export function PdfPageNumbersTool({ onBack }: { onBack: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [position, setPosition] = useState<'bottom-center' | 'bottom-right' | 'bottom-left' | 'top-right'>('bottom-center');
  const [style, setStyle] = useState<'num' | 'of' | 'page'>('of');
  const [startNum, setStartNum] = useState(1);
  const [fontSize, setFontSize] = useState(11);
  const [busy, setBusy] = useState(false);

  const handleApply = async () => {
    if (!file) return;
    setBusy(true);
    try {
      const pdfDoc = await PDFDocument.load(await file.arrayBuffer());
      const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
      const pages = pdfDoc.getPages();
      const total = pages.length;

      pages.forEach((page, i) => {
        const num = startNum + i;
        const label =
          style === 'num'
            ? String(num)
            : style === 'of'
            ? `${num} / ${startNum + total - 1}`
            : `Page ${num} of ${startNum + total - 1}`;
        const { width, height } = page.getSize();
        const textWidth = font.widthOfTextAtSize(label, fontSize);
        const margin = 28;
        let x = (width - textWidth) / 2;
        let y = margin;
        if (position === 'bottom-right') x = width - textWidth - margin;
        if (position === 'bottom-left') x = margin;
        if (position === 'top-right') {
          x = width - textWidth - margin;
          y = height - margin - fontSize;
        }
        page.drawText(label, { x, y, size: fontSize, font, color: rgb(0.2, 0.2, 0.25) });
      });

      const bytes = await pdfDoc.save();
      downloadBlob(
        new Blob([bytes as any], { type: 'application/pdf' }),
        `${file.name.replace(/\.pdf$/i, '')}_numbered.pdf`
      );
      toast.success('Page numbers added');
    } catch (e: any) {
      toast.error(e?.message || 'Could not add page numbers');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
      <ToolHeader
        title="Add Page Numbers"
        subtitle="Stamp clean page numbers onto assignments, reports, or booklets."
        onBack={onBack}
      />
      <PdfDropBox file={file} onSelect={setFile} />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1.5">Position</label>
          <select
            value={position}
            onChange={(e) => setPosition(e.target.value as any)}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
          >
            <option value="bottom-center">Bottom Center</option>
            <option value="bottom-right">Bottom Right</option>
            <option value="bottom-left">Bottom Left</option>
            <option value="top-right">Top Right</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1.5">Format</label>
          <select
            value={style}
            onChange={(e) => setStyle(e.target.value as any)}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
          >
            <option value="of">1 / 12</option>
            <option value="num">1</option>
            <option value="page">Page 1 of 12</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1.5">Start Number</label>
          <input
            type="number"
            min={1}
            value={startNum}
            onChange={(e) => setStartNum(Math.max(1, Number(e.target.value) || 1))}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl tabular-nums"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1.5">Font Size (pt)</label>
          <input
            type="number"
            min={8}
            max={24}
            value={fontSize}
            onChange={(e) => setFontSize(Math.max(8, Math.min(24, Number(e.target.value) || 11)))}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl tabular-nums"
          />
        </div>
      </div>

      <button
        type="button"
        onClick={handleApply}
        disabled={!file || busy}
        className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
      >
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Hash className="w-4 h-4" />}
        <span>{busy ? 'Applying...' : 'Add Page Numbers & Download'}</span>
      </button>
    </div>
  );
}

/* ============================================================================
 * 4. PDF N-UP SHEET (2-UP / 4-UP PER A4 PAGE — HUGE PRINT-SHOP SAVER)
 * ========================================================================== */
export function PdfNupTool({ onBack }: { onBack: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [mode, setMode] = useState<2 | 4>(2);
  const [drawBorders, setDrawBorders] = useState(true);
  const [busy, setBusy] = useState(false);

  const handleGenerate = async () => {
    if (!file) return;
    setBusy(true);
    try {
      const src = await PDFDocument.load(await file.arrayBuffer());
      const out = await PDFDocument.create();
      const total = src.getPageCount();
      const embedded = await out.embedPages(src.getPages());

      // A4 points: 595.28 x 841.89
      const sheetW = mode === 2 ? 841.89 : 595.28;
      const sheetH = mode === 2 ? 595.28 : 841.89;
      const cols = 2;
      const rows = mode === 2 ? 1 : 2;
      const margin = 20;
      const gap = 14;
      const cellW = (sheetW - margin * 2 - gap * (cols - 1)) / cols;
      const cellH = (sheetH - margin * 2 - gap * (rows - 1)) / rows;

      for (let i = 0; i < total; i += mode) {
        const sheet = out.addPage([sheetW, sheetH]);
        for (let slot = 0; slot < mode; slot++) {
          const pageIdx = i + slot;
          if (pageIdx >= total) break;
          const ep = embedded[pageIdx];
          const col = slot % cols;
          const row = Math.floor(slot / cols);
          const cellX = margin + col * (cellW + gap);
          const cellY = sheetH - margin - (row + 1) * cellH - row * gap;

          const scale = Math.min(cellW / ep.width, cellH / ep.height);
          const dw = ep.width * scale;
          const dh = ep.height * scale;
          const dx = cellX + (cellW - dw) / 2;
          const dy = cellY + (cellH - dh) / 2;

          sheet.drawPage(ep, { x: dx, y: dy, width: dw, height: dh });
          if (drawBorders) {
            sheet.drawRectangle({
              x: dx,
              y: dy,
              width: dw,
              height: dh,
              borderColor: rgb(0.8, 0.82, 0.86),
              borderWidth: 0.75,
            });
          }
        }
      }

      const bytes = await out.save();
      downloadBlob(
        new Blob([bytes as any], { type: 'application/pdf' }),
        `${file.name.replace(/\.pdf$/i, '')}_${mode}up.pdf`
      );
      toast.success(`Created ${mode}-Up print sheet (${out.getPageCount()} sheet${out.getPageCount() === 1 ? '' : 's'})`);
    } catch (e: any) {
      toast.error(e?.message || 'Failed to build N-Up sheet');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
      <ToolHeader
        title="2-Up / 4-Up Print Sheet"
        subtitle="Fit 2 or 4 PDF pages onto each A4 sheet to save paper and printing cost."
        onBack={onBack}
      />
      <PdfDropBox file={file} onSelect={setFile} />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1.5">Pages Per A4 Sheet</label>
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setMode(2)}
              className={`py-2 text-xs font-semibold rounded-md transition cursor-pointer ${
                mode === 2 ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              2-Up (50% fewer sheets)
            </button>
            <button
              type="button"
              onClick={() => setMode(4)}
              className={`py-2 text-xs font-semibold rounded-md transition cursor-pointer ${
                mode === 4 ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              4-Up (75% fewer sheets)
            </button>
          </div>
        </div>

        <label className="flex items-center gap-2.5 self-end pb-2 cursor-pointer">
          <input
            type="checkbox"
            checked={drawBorders}
            onChange={(e) => setDrawBorders(e.target.checked)}
            className="w-4 h-4 rounded accent-indigo-600"
          />
          <span className="text-sm text-slate-700 font-medium">Draw subtle cut borders around pages</span>
        </label>
      </div>

      <button
        type="button"
        onClick={handleGenerate}
        disabled={!file || busy}
        className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
      >
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Grid2x2 className="w-4 h-4" />}
        <span>{busy ? 'Building Sheet...' : `Create ${mode}-Up PDF`}</span>
      </button>
    </div>
  );
}

/* ============================================================================
 * 5. PDF TO GRAYSCALE (B&W PRINT PREP)
 * ========================================================================== */
export function PdfGrayscaleTool({ onBack }: { onBack: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [highContrast, setHighContrast] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');

  const handleConvert = async () => {
    if (!file) return;
    setBusy(true);
    try {
      const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
      const outDoc = await PDFDocument.create();
      const total = Math.min(pdf.numPages, 50);

      for (let i = 1; i <= total; i++) {
        setProgress(`Page ${i} of ${total}`);
        const page = await pdf.getPage(i);
        const baseVp = page.getViewport({ scale: 1 });
        const vp = page.getViewport({ scale: 1.8 });
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(vp.width);
        canvas.height = Math.round(vp.height);
        const ctx = canvas.getContext('2d');
        if (!ctx) continue;

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport: vp, canvas } as any).promise;

        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const d = imgData.data;
        for (let p = 0; p < d.length; p += 4) {
          let lum = 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2];
          if (highContrast) {
            lum = lum > 205 ? 255 : Math.max(0, (lum - 128) * 1.45 + 128);
          }
          const v = Math.round(lum);
          d[p] = v;
          d[p + 1] = v;
          d[p + 2] = v;
        }
        ctx.putImageData(imgData, 0, 0);

        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        const jpgBytes = Uint8Array.from(atob(dataUrl.split(',')[1]), (c) => c.charCodeAt(0));
        const jpg = await outDoc.embedJpg(jpgBytes);
        const outPage = outDoc.addPage([baseVp.width, baseVp.height]);
        outPage.drawImage(jpg, { x: 0, y: 0, width: baseVp.width, height: baseVp.height });
      }

      const bytes = await outDoc.save();
      downloadBlob(
        new Blob([bytes as any], { type: 'application/pdf' }),
        `${file.name.replace(/\.pdf$/i, '')}_bw.pdf`
      );
      toast.success('Converted PDF to Black & White');
    } catch (e: any) {
      toast.error(e?.message || 'Conversion failed');
    } finally {
      setBusy(false);
      setProgress('');
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
      <ToolHeader
        title="PDF to Grayscale (B&W)"
        subtitle="Convert color PDFs into pure black & white for crisp laser printing."
        onBack={onBack}
      />
      <PdfDropBox file={file} onSelect={setFile} />

      <label className="flex items-center gap-2.5 cursor-pointer">
        <input
          type="checkbox"
          checked={highContrast}
          onChange={(e) => setHighContrast(e.target.checked)}
          className="w-4 h-4 rounded accent-indigo-600"
        />
        <span className="text-sm text-slate-700 font-medium">Whiten background &amp; boost text contrast (best for scans)</span>
      </label>

      <button
        type="button"
        onClick={handleConvert}
        disabled={!file || busy}
        className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
      >
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Contrast className="w-4 h-4" />}
        <span>{busy ? progress || 'Converting...' : 'Convert to B&W PDF'}</span>
      </button>
    </div>
  );
}

/* ============================================================================
 * 6. PDF TO TEXT EXTRACTOR
 * ========================================================================== */
export function PdfToTextTool({ onBack }: { onBack: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleExtract = async (f: File) => {
    setFile(f);
    setBusy(true);
    setText('');
    try {
      const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(await f.arrayBuffer()) }).promise;
      const chunks: string[] = [];
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const tc = await page.getTextContent();
        const line = tc.items.map((it: any) => it.str || '').join(' ');
        chunks.push(`--- Page ${i} ---\n${line}`);
      }
      setText(chunks.join('\n\n'));
      toast.success(`Extracted text from ${pdf.numPages} page${pdf.numPages === 1 ? '' : 's'}`);
    } catch (e: any) {
      toast.error(e?.message || 'Could not extract text');
    } finally {
      setBusy(false);
    }
  };

  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
      <ToolHeader
        title="PDF to Text"
        subtitle="Extract selectable text from any PDF document instantly."
        onBack={onBack}
      />
      <PdfDropBox file={file} onSelect={handleExtract} />

      {busy && (
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Reading document text...</span>
        </div>
      )}

      {text && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-slate-500 tabular-nums">
              {wordCount.toLocaleString()} words · {text.length.toLocaleString()} characters
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(text);
                  setCopied(true);
                  toast.success('Copied text');
                  setTimeout(() => setCopied(false), 2000);
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadBlob(
                    new Blob([text], { type: 'text/plain;charset=utf-8' }),
                    `${(file?.name || 'document').replace(/\.pdf$/i, '')}.txt`
                  )
                }
                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download .txt</span>
              </button>
            </div>
          </div>

          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={12}
            className="w-full p-3.5 text-xs font-mono text-slate-800 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:border-indigo-400"
          />
        </div>
      )}
    </div>
  );
}
