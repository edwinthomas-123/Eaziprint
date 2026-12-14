import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  Download,
  Printer,
  Loader2,
  FileText,
  Eye,
  AlertCircle,
} from 'lucide-react';
import { PrintSettings } from '../types';

let pdfjsLibPromise: Promise<typeof import('pdfjs-dist')> | null = null;
async function getPdfJs() {
  if (!pdfjsLibPromise) {
    pdfjsLibPromise = Promise.all([
      import('pdfjs-dist'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    ]).then(([lib, workerMod]) => {
      lib.GlobalWorkerOptions.workerSrc = workerMod.default;
      return lib;
    });
  }
  return pdfjsLibPromise;
}

function safeDestroyPdf(pdfDoc: any) {
  try {
    if (pdfDoc && typeof pdfDoc.destroy === 'function') {
      Promise.resolve(pdfDoc.destroy()).catch(() => {});
    } else if (pdfDoc && typeof pdfDoc.cleanup === 'function') {
      Promise.resolve(pdfDoc.cleanup()).catch(() => {});
    }
  } catch {}
}

export function parseSelectedPageNumbers(
  pagesSpec: string | undefined,
  totalPages: number
): number[] {
  const safeTotal = Math.max(1, totalPages || 1);
  if (!pagesSpec || pagesSpec.trim().toLowerCase() === 'all') {
    return Array.from({ length: safeTotal }, (_, i) => i + 1);
  }
  const seen = new Set<number>();
  const result: number[] = [];
  const parts = pagesSpec
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  for (const part of parts) {
    if (part.includes('-')) {
      const [aStr, bStr] = part.split('-');
      const a = Math.max(1, parseInt(aStr, 10) || 1);
      const b = Math.min(safeTotal, parseInt(bStr, 10) || safeTotal);
      for (let p = a; p <= b; p++) {
        if (!seen.has(p)) {
          seen.add(p);
          result.push(p);
        }
      }
    } else {
      const p = parseInt(part, 10);
      if (!isNaN(p) && p >= 1 && p <= safeTotal && !seen.has(p)) {
        seen.add(p);
        result.push(p);
      }
    }
  }
  return result.length > 0 ? result : Array.from({ length: safeTotal }, (_, i) => i + 1);
}

export function isPdfFile(fileName?: string, fileType?: string): boolean {
  const mime = (fileType || '').toLowerCase();
  const name = (fileName || '').toLowerCase();
  return mime === 'application/pdf' || name.endsWith('.pdf');
}

export function isImageFile(fileName?: string, fileType?: string): boolean {
  const mime = (fileType || '').toLowerCase();
  const name = (fileName || '').toLowerCase();
  return (
    mime.startsWith('image/') ||
    name.endsWith('.jpg') ||
    name.endsWith('.jpeg') ||
    name.endsWith('.png') ||
    name.endsWith('.webp') ||
    name.endsWith('.bmp')
  );
}

/**
 * Generates compact JPEG data URLs (first N pages) for durable Firestore preview fallback
 * so shop owners can always inspect customer uploads in their dashboard.
 */
export async function generateCompactPreviewPages(
  file: File,
  maxPages = 1
): Promise<string[]> {
  try {
    if (isImageFile(file.name, file.type)) {
      const url = URL.createObjectURL(file);
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = reject;
          el.src = url;
        });
        const maxDim = 380;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return [];
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        return [canvas.toDataURL('image/jpeg', 0.6)];
      } finally {
        URL.revokeObjectURL(url);
      }
    }

    if (isPdfFile(file.name, file.type)) {
      const [ab, pdfjsLib] = await Promise.all([file.arrayBuffer(), getPdfJs()]);
      const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(ab) }).promise;
      const out: string[] = [];
      const count = Math.min(pdf.numPages, maxPages);
      for (let p = 1; p <= count; p++) {
        const page = await pdf.getPage(p);
        const baseVp = page.getViewport({ scale: 1 });
        const scale = Math.min(0.95, 360 / Math.max(baseVp.width, 1));
        const vp = page.getViewport({ scale });
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(vp.width));
        canvas.height = Math.max(1, Math.round(vp.height));
        const ctx = canvas.getContext('2d');
        if (!ctx) continue;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport: vp, canvas } as any).promise;
        out.push(canvas.toDataURL('image/jpeg', 0.58));
      }
      safeDestroyPdf(pdf);
      return out;
    }
  } catch (err) {
    console.warn('Could not build compact preview pages:', err);
  }
  return [];
}

interface PdfSheetPreviewProps {
  file: File;
  settings: PrintSettings;
  totalPages: number;
  onOpenFullPreview?: () => void;
}

/**
 * Compact live PDF sheet preview for the customer Upload page.
 * Renders the actual PDF page inside a live A4 paper frame reflecting
 * Color/B&W, Portrait/Landscape, Fit-to-Page/Actual Size, and selected page range.
 */
export const PdfSheetPreview: React.FC<PdfSheetPreviewProps> = React.memo(({
  file,
  settings,
  totalPages,
  onOpenFullPreview,
}) => {
  const [pdfDoc, setPdfDoc] = useState<any>(null);
  const [detectedPages, setDetectedPages] = useState<number>(Math.max(1, totalPages || 1));
  const [pageIdx, setPageIdx] = useState(0);
  const [pageImageUrl, setPageImageUrl] = useState<string>('');
  const [rendering, setRendering] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const selectedPages = useMemo(
    () => parseSelectedPageNumbers(settings.pages, detectedPages),
    [settings.pages, detectedPages]
  );

  const safeIdx = Math.min(pageIdx, Math.max(0, selectedPages.length - 1));
  const currentPageNum = selectedPages[safeIdx] || 1;

  // Load PDF once per File object
  useEffect(() => {
    let cancelled = false;
    let loadedDoc: any = null;
    setRendering(true);
    setLoadError(false);
    setPageImageUrl('');
    setPageIdx(0);

    Promise.all([file.arrayBuffer(), getPdfJs()])
      .then(([ab, pdfjsLib]) => pdfjsLib.getDocument({ data: new Uint8Array(ab) }).promise)
      .then((doc) => {
        if (cancelled) {
          safeDestroyPdf(doc);
          return;
        }
        loadedDoc = doc;
        setPdfDoc(doc);
        setDetectedPages(doc.numPages || Math.max(1, totalPages || 1));
      })
      .catch(() => {
        if (!cancelled) {
          setLoadError(true);
          setRendering(false);
        }
      });

    return () => {
      cancelled = true;
      if (loadedDoc) {
        safeDestroyPdf(loadedDoc);
      }
    };
  }, [file, totalPages]);

  // Render active page to an offscreen canvas -> crisp data URL (avoids canvas reuse conflicts!)
  useEffect(() => {
    if (!pdfDoc) return;
    let cancelled = false;
    let renderTask: any = null;
    setRendering(true);

    pdfDoc
      .getPage(currentPageNum)
      .then((page: any) => {
        if (cancelled) return;
        const baseVp = page.getViewport({ scale: 1 });
        const targetWidth = 260;
        const scale = Math.min(1.5, Math.max(0.5, targetWidth / Math.max(baseVp.width, 1)));
        const viewport = page.getViewport({ scale });

        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(viewport.width));
        canvas.height = Math.max(1, Math.round(viewport.height));
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        renderTask = page.render({ canvasContext: ctx, viewport, canvas } as any);
        return renderTask.promise.then(() => {
          if (!cancelled) {
            setPageImageUrl(canvas.toDataURL('image/jpeg', 0.85));
            setRendering(false);
          }
        });
      })
      .catch((err: any) => {
        if (!cancelled && err?.name !== 'RenderingCancelledException') {
          setLoadError(true);
          setRendering(false);
        }
      });

    return () => {
      cancelled = true;
      if (renderTask && typeof renderTask.cancel === 'function') {
        try {
          renderTask.cancel();
        } catch {}
      }
    };
  }, [pdfDoc, currentPageNum]);

  const isLandscape = settings.orientation === 'Landscape';
  const isBw = settings.color === 'Black & White';
  const scaleMode =
    settings.scaleOption === 'custom'
      ? 'custom'
      : settings.scaleOption === 'actual' || settings.scaleOption === 'fill' || settings.fitToPage === false
      ? 'actual'
      : 'fit';
  const customPercent = Math.max(50, Math.min(200, Number(settings.customScalePercent || 100)));

  const paperBoxStyle = (() => {
    const size = settings.paperSize || 'A4';
    let ratio = 210 / 297; // A4 & A3
    if (size === 'Legal') ratio = 215.9 / 355.6;
    else if (size === '6x4 Photo') ratio = 4 / 6;
    else if (size === '7x5 Photo') ratio = 5 / 7;
    else if (size === '8x6 Photo') ratio = 6 / 8;
    const effectiveRatio = isLandscape ? 1 / ratio : ratio;
    const w = isLandscape ? 148 : 108;
    const h = Math.round(w / effectiveRatio);
    return { width: `${w}px`, height: `${Math.min(168, Math.max(76, h))}px` };
  })();

  return (
    <div className="flex flex-col items-center">
      <button
        type="button"
        onClick={onOpenFullPreview}
        className="group relative bg-white border border-slate-300 shadow-xs overflow-hidden flex items-center justify-center transition-all cursor-pointer"
        style={{
          ...paperBoxStyle,
          filter: isBw ? 'grayscale(100%)' : 'none',
        }}
        title="Click to zoom PDF preview"
      >
        {pageImageUrl ? (
          <img
            src={pageImageUrl}
            alt={`Page ${currentPageNum} preview`}
            className={
              scaleMode === 'actual'
                ? 'w-full h-full object-cover transition-transform duration-150'
                : 'max-w-full max-h-full object-contain p-1 transition-transform duration-150'
            }
            style={
              scaleMode === 'custom'
                ? {
                    transform: `scale(${customPercent / 100})`,
                    transformOrigin: 'center center',
                  }
                : undefined
            }
          />
        ) : loadError ? (
          <div className="flex flex-col items-center justify-center text-slate-400 p-2 text-center">
            <FileText className="w-5 h-5 mb-1" />
            <span className="text-[10px]">PDF</span>
          </div>
        ) : (
          <Loader2 className="w-4 h-4 text-indigo-500 animate-spin" />
        )}

        {onOpenFullPreview && pageImageUrl && (
          <div className="absolute inset-0 bg-slate-900/0 group-hover:bg-slate-900/25 transition flex items-center justify-center">
            <span className="opacity-0 group-hover:opacity-100 transition bg-white/95 text-slate-900 rounded-md px-1.5 py-0.5 text-[10px] font-semibold shadow-xs flex items-center gap-1">
              <Eye className="w-3 h-3" />
              View
            </span>
          </div>
        )}
      </button>

      {/* Compact page stepper for multi-page PDFs */}
      {selectedPages.length > 1 && (
        <div className="mt-2 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPageIdx((i) => Math.max(0, i - 1))}
            disabled={safeIdx <= 0}
            className="w-6 h-6 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 flex items-center justify-center disabled:opacity-35 cursor-pointer transition"
            aria-label="Previous page"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <span className="text-[11px] font-medium text-slate-600 tabular-nums px-0.5">
            p.{currentPageNum} ({safeIdx + 1}/{selectedPages.length})
          </span>
          <button
            type="button"
            onClick={() => setPageIdx((i) => Math.min(selectedPages.length - 1, i + 1))}
            disabled={safeIdx >= selectedPages.length - 1}
            className="w-6 h-6 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 flex items-center justify-center disabled:opacity-35 cursor-pointer transition"
            aria-label="Next page"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
});

export interface FilePreviewSource {
  file?: File;
  fileUrl?: string;
  fallbackPdfUrl?: string;
  previewPages?: string[];
  fileName: string;
  fileType?: string;
  settings?: PrintSettings;
  orderToken?: string;
}

interface FilePreviewModalProps {
  source: FilePreviewSource | null;
  onClose: () => void;
  onPrintNow?: () => void;
}

/**
 * Universal in-app File Preview Modal for both Customers (Upload / Review)
 * and Shop Owners (Dashboard). Supports PDFs, Images, print-setting simulation,
 * page navigation, zoom, and Firestore preview-page fallback.
 */
export const FilePreviewModal: React.FC<FilePreviewModalProps> = ({
  source,
  onClose,
  onPrintNow,
}) => {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pdfDoc, setPdfDoc] = useState<any>(null);
  const [totalPages, setTotalPages] = useState(1);
  const [pageNum, setPageNum] = useState(1);
  const [renderedPageUrl, setRenderedPageUrl] = useState<string>('');
  const [imageObjectUrl, setImageObjectUrl] = useState<string>('');
  const [fallbackImages, setFallbackImages] = useState<string[]>([]);
  const [downloadBlobUrl, setDownloadBlobUrl] = useState<string>('');
  const [zoom, setZoom] = useState(1);
  const [simulatePrint, setSimulatePrint] = useState(true);
  const objectUrlsRef = useRef<string[]>([]);

  useEffect(() => {
    if (!source) return;
    let cancelled = false;
    let loadedDoc: any = null;

    // Reset state
    setLoading(true);
    setErrorMsg(null);
    setPdfDoc(null);
    setTotalPages(1);
    setPageNum(1);
    setRenderedPageUrl('');
    setImageObjectUrl('');
    setFallbackImages([]);
    setDownloadBlobUrl('');
    setZoom(1);
    setSimulatePrint(Boolean(source.settings));

    const registerUrl = (url: string) => {
      objectUrlsRef.current.push(url);
      return url;
    };

    const loadPreview = async () => {
      try {
        const wantPdf = isPdfFile(source.fileName, source.fileType);
        const wantImage = isImageFile(source.fileName, source.fileType);

        // 1. Local File object (Customer Upload / Review pages)
        if (source.file) {
          const dlUrl = registerUrl(URL.createObjectURL(source.file));
          setDownloadBlobUrl(dlUrl);

          if (wantImage) {
            setImageObjectUrl(dlUrl);
            setTotalPages(1);
            setLoading(false);
            return;
          }

          if (wantPdf) {
            const [ab, pdfjsLib] = await Promise.all([source.file.arrayBuffer(), getPdfJs()]);
            const doc = await pdfjsLib.getDocument({ data: new Uint8Array(ab) }).promise;
            if (cancelled) {
              safeDestroyPdf(doc);
              return;
            }
            loadedDoc = doc;
            setPdfDoc(doc);
            setTotalPages(doc.numPages || 1);
            setLoading(false);
            return;
          }

          setErrorMsg('Preview is available for PDF and image files.');
          setLoading(false);
          return;
        }

        // 2. Remote URL (Shop Dashboard) with automatic fallback to compiled PDF or saved previewPages
        const tryFetchBlob = async (url: string): Promise<Blob | null> => {
          try {
            const res = await fetch(url);
            if (!res.ok) return null;
            const ct = (res.headers.get('content-type') || '').toLowerCase();
            if (ct.includes('text/html')) return null;
            return await res.blob();
          } catch {
            return null;
          }
        };

        let blob: Blob | null = null;
        if (source.fileUrl) {
          blob = await tryFetchBlob(source.fileUrl);
        }
        if (!blob && source.fallbackPdfUrl) {
          blob = await tryFetchBlob(source.fallbackPdfUrl);
        }

        if (cancelled) return;

        if (blob) {
          const dlUrl = registerUrl(URL.createObjectURL(blob));
          setDownloadBlobUrl(dlUrl);

          const blobMime = (blob.type || '').toLowerCase();
          const treatAsPdf =
            blobMime === 'application/pdf' || (!blobMime.startsWith('image/') && wantPdf);
          const treatAsImage = blobMime.startsWith('image/') || wantImage;

          if (treatAsImage && !treatAsPdf) {
            setImageObjectUrl(dlUrl);
            setTotalPages(1);
            setLoading(false);
            return;
          }

          if (treatAsPdf) {
            const [ab, pdfjsLib] = await Promise.all([blob.arrayBuffer(), getPdfJs()]);
            const doc = await pdfjsLib.getDocument({ data: new Uint8Array(ab) }).promise;
            if (cancelled) {
              safeDestroyPdf(doc);
              return;
            }
            loadedDoc = doc;
            setPdfDoc(doc);
            setTotalPages(doc.numPages || 1);
            setLoading(false);
            return;
          }
        }

        // 3. Fallback to Firestore-stored previewPages
        const storedPreviews = (source.previewPages || []).filter(
          (p) => typeof p === 'string' && p.length > 20
        );
        if (storedPreviews.length > 0) {
          setFallbackImages(storedPreviews);
          setTotalPages(storedPreviews.length);
          setLoading(false);
          return;
        }

        setErrorMsg(
          'This file preview is no longer available on the server (old or auto-cleaned upload).'
        );
        setLoading(false);
      } catch (err) {
        if (!cancelled) {
          console.warn('File preview error:', err);
          setErrorMsg('Could not render a preview for this file.');
          setLoading(false);
        }
      }
    };

    loadPreview();

    return () => {
      cancelled = true;
      if (loadedDoc) {
        safeDestroyPdf(loadedDoc);
      }
      objectUrlsRef.current.forEach((u) => {
        try {
          URL.revokeObjectURL(u);
        } catch {}
      });
      objectUrlsRef.current = [];
    };
  }, [source]);

  // Render current PDF page cleanly when pdfDoc or pageNum changes
  useEffect(() => {
    if (!pdfDoc) return;
    let cancelled = false;
    let renderTask: any = null;

    pdfDoc
      .getPage(pageNum)
      .then((page: any) => {
        if (cancelled) return;
        const baseVp = page.getViewport({ scale: 1 });
        const scale = Math.min(2.2, Math.max(1.1, 1000 / Math.max(baseVp.width, 1)));
        const vp = page.getViewport({ scale });
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(vp.width));
        canvas.height = Math.max(1, Math.round(vp.height));
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        renderTask = page.render({ canvasContext: ctx, viewport: vp, canvas } as any);
        return renderTask.promise.then(() => {
          if (!cancelled) {
            setRenderedPageUrl(canvas.toDataURL('image/jpeg', 0.9));
          }
        });
      })
      .catch((err: any) => {
        if (!cancelled && err?.name !== 'RenderingCancelledException') {
          setErrorMsg('Could not render PDF page.');
        }
      });

    return () => {
      cancelled = true;
      if (renderTask && typeof renderTask.cancel === 'function') {
        try {
          renderTask.cancel();
        } catch {}
      }
    };
  }, [pdfDoc, pageNum]);

  if (!source) return null;

  const activeImageSrc =
    renderedPageUrl || imageObjectUrl || fallbackImages[pageNum - 1] || '';

  const settings = source.settings;
  const isBw = simulatePrint && settings?.color === 'Black & White';
  const isLandscape = simulatePrint && settings?.orientation === 'Landscape';
  const scaleMode =
    !simulatePrint
      ? 'original'
      : settings?.scaleOption === 'custom'
      ? 'custom'
      : settings?.scaleOption === 'actual' || settings?.scaleOption === 'fill' || settings?.fitToPage === false
      ? 'actual'
      : 'fit';
  const customPercent = Math.max(50, Math.min(200, Number(settings?.customScalePercent || 100)));

  const modalPaperAspectClass = (() => {
    if (!simulatePrint) return 'max-w-full';
    const size = settings?.paperSize || 'A4';
    if (size === 'Legal') {
      return isLandscape ? 'aspect-[355.6/215.9] w-[540px] max-w-full' : 'aspect-[215.9/355.6] w-[380px] max-w-full';
    }
    if (size === '6x4 Photo') {
      return isLandscape ? 'aspect-[6/4] w-[520px] max-w-full' : 'aspect-[4/6] w-[390px] max-w-full';
    }
    if (size === '7x5 Photo') {
      return isLandscape ? 'aspect-[7/5] w-[520px] max-w-full' : 'aspect-[5/7] w-[410px] max-w-full';
    }
    if (size === '8x6 Photo') {
      return isLandscape ? 'aspect-[8/6] w-[520px] max-w-full' : 'aspect-[6/8] w-[420px] max-w-full';
    }
    return isLandscape ? 'aspect-[1.414/1] w-[520px] max-w-full' : 'aspect-[1/1.414] w-[420px] max-w-full';
  })();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/70 backdrop-blur-xs animate-fade-in"
      onClick={onClose}
    >
      <div
        className="bg-white w-full max-w-3xl max-h-[92vh] rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              {source.orderToken && (
                <span className="font-mono text-[11px] font-bold bg-slate-900 text-white px-2 py-0.5 rounded shrink-0">
                  #{source.orderToken}
                </span>
              )}
              <h3 className="font-bold text-slate-900 text-sm truncate">
                {source.fileName}
              </h3>
            </div>
            {settings && (
              <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                {settings.color} · {settings.paperSize || 'A4'} · {settings.orientation} ·{' '}
                {settings.sides}-sided ·{' '}
                {settings.scaleOption === 'custom'
                  ? `Custom ${customPercent}%`
                  : settings.scaleOption === 'actual' || settings.fitToPage === false
                  ? 'Actual Size'
                  : 'Fit to Page'}{' '}
                · {settings.copies} {settings.copies === 1 ? 'copy' : 'copies'}
                {settings.pages && settings.pages !== 'All' ? ` · Pages: ${settings.pages}` : ''}
              </p>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {settings && (
              <div className="hidden sm:flex items-center bg-slate-100 p-0.5 rounded-lg text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setSimulatePrint(true)}
                  className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                    simulatePrint ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Print View
                </button>
                <button
                  type="button"
                  onClick={() => setSimulatePrint(false)}
                  className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                    !simulatePrint ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Original
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition cursor-pointer"
              aria-label="Close preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Preview Stage */}
        <div className="flex-1 overflow-auto bg-slate-100 p-4 sm:p-6 flex items-center justify-center min-h-[340px]">
          {loading ? (
            <div className="flex flex-col items-center gap-2 text-slate-500">
              <Loader2 className="w-6 h-6 text-indigo-600 animate-spin" />
              <span className="text-xs font-medium">Loading file preview...</span>
            </div>
          ) : errorMsg ? (
            <div className="max-w-sm text-center space-y-2 bg-white p-6 rounded-xl border border-slate-200">
              <AlertCircle className="w-7 h-7 text-amber-500 mx-auto" />
              <p className="text-sm font-semibold text-slate-800">Preview Unavailable</p>
              <p className="text-xs text-slate-500">{errorMsg}</p>
            </div>
          ) : activeImageSrc ? (
            <div
              className={`bg-white border border-slate-300 shadow-md overflow-hidden flex items-center justify-center transition-all ${modalPaperAspectClass}`}
              style={{
                transform: `scale(${zoom})`,
                transformOrigin: 'center center',
                filter: isBw ? 'grayscale(100%)' : 'none',
              }}
            >
              <img
                src={activeImageSrc}
                alt={source.fileName}
                className={
                  scaleMode === 'original'
                    ? 'max-w-full max-h-[62vh] object-contain'
                    : scaleMode === 'actual'
                    ? 'w-full h-full object-cover'
                    : 'max-w-full max-h-full object-contain p-3'
                }
                style={
                  scaleMode === 'custom'
                    ? {
                        transform: `scale(${customPercent / 100})`,
                        transformOrigin: 'center center',
                      }
                    : undefined
                }
              />
            </div>
          ) : (
            <Loader2 className="w-6 h-6 text-indigo-600 animate-spin" />
          )}
        </div>

        {/* Footer Controls */}
        <div className="px-4 sm:px-5 py-3 bg-white border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5">
          {/* Page navigation */}
          <div className="flex items-center gap-1.5">
            {totalPages > 1 ? (
              <>
                <button
                  type="button"
                  onClick={() => setPageNum((p) => Math.max(1, p - 1))}
                  disabled={pageNum <= 1}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold flex items-center gap-1 disabled:opacity-40 cursor-pointer transition"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Prev</span>
                </button>
                <span className="text-xs font-semibold text-slate-700 px-2 tabular-nums">
                  Page {pageNum} / {totalPages}
                </span>
                <button
                  type="button"
                  onClick={() => setPageNum((p) => Math.min(totalPages, p + 1))}
                  disabled={pageNum >= totalPages}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold flex items-center gap-1 disabled:opacity-40 cursor-pointer transition"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </>
            ) : (
              <span className="text-xs text-slate-500">1 page</span>
            )}
          </div>

          {/* Zoom + Download + Print */}
          <div className="flex items-center gap-2">
            <div className="flex items-center border border-slate-200 rounded-lg overflow-hidden">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.75, +(z - 0.25).toFixed(2)))}
                className="p-1.5 text-slate-600 hover:bg-slate-50 cursor-pointer transition"
                title="Zoom Out"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="text-[11px] font-semibold text-slate-700 px-2 tabular-nums">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(2, +(z + 0.25).toFixed(2)))}
                className="p-1.5 text-slate-600 hover:bg-slate-50 cursor-pointer transition"
                title="Zoom In"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>

            {downloadBlobUrl && (
              <a
                href={downloadBlobUrl}
                download={source.fileName}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold flex items-center gap-1.5 transition"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download</span>
              </a>
            )}

            {onPrintNow && (
              <button
                type="button"
                onClick={() => {
                  onPrintNow();
                  onClose();
                }}
                className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition shadow-xs"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Now</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
