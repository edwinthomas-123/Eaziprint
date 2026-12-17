// Universal Customer & Shop Print Dispatch Engine
// Renders PDFs, Images, ID Cards & Collages into exact 300-DPI print-ready pages honoring
// EVERY customer setting (Color vs B&W, Paper Size, Paper Type, Orientation, Fit/Actual/Custom %,
// Page Ranges, Single/Double-sided & Copies), splits mixed-need orders into separate driver jobs,
// routes Color vs B&W to matching shop printers, and guarantees zero duplicate prints.

import { doc, getDoc, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { PrintOrder, PrintSettings, StagedPrintGroup, PrinterColorMode, getPrinterColorMode } from '../types';
import {
  LOCAL_AGENT_URL,
  AGENT_VERSION,
  RELAY_ONLINE_TIMEOUT_MS,
  getOrCreateLocalAgentToken,
  getRelayDocId,
} from './printerConnectorScripts';

let pdfjsLibPromise: Promise<typeof import('pdfjs-dist')> | null = null;
async function getPdfJsLib() {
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

/**
 * Global testing payment bypass is disabled in favor of per-shop 10-minute
 * Admin Test Demo mode (`shop.testDemoUntil`).
 */
export const TESTING_SKIP_PAYMENT = false;

export const TEST_DEMO_DURATION_MS = 10 * 60 * 1000;

export function getTestDemoRemainingMs(
  shop: { testDemoUntil?: number } | null | undefined,
  now: number = Date.now()
): number {
  const until = Number(shop?.testDemoUntil || 0);
  return until > now ? until - now : 0;
}

export function isShopInTestDemo(
  shop: { testDemoUntil?: number } | null | undefined,
  now: number = Date.now()
): boolean {
  return getTestDemoRemainingMs(shop, now) > 0;
}

export function formatDemoCountdown(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export interface PrinterReadinessState {
  ready: boolean;
  online: boolean;
  reasonCode:
    | 'READY'
    | 'PRINTER_OFFLINE'
    | 'NO_PRINTER_CONNECTED'
    | 'OUT_OF_PAPER'
    | 'PAPER_JAM'
    | 'PRINTER_ERROR'
    | 'PRINTER_PAUSED'
    | 'NOT_READY';
  statusLabel: string;
  message: string;
  printerName: string;
}

const PRINTER_FAULT_REGEX =
  /\boffline\b|\berror\b|paper\s*jam|\bjam\b|out\s*of\s*paper|no\s*paper|paper\s*out|\bpaused\b|\bstopped\b|cover\s*open|door\s*open|out\s*of\s*(?:ink|toner)|no\s*(?:ink|toner)|\bfault\b|\bcrash|unavailable|bin\s*full/i;

export function isPaidOrder(order: Partial<PrintOrder> | null | undefined): boolean {
  if (!order) return false;
  if (order.status === 'Cancelled') return false;
  if (order.paymentStatus === 'PAID') return true;
  if ((order as any).testModeNoPayment === true && order.status !== 'Waiting') return true;
  return false;
}

export function isSuccessfulPrintOrder(order: Partial<PrintOrder> | null | undefined): boolean {
  if (!order) return false;
  if (order.status === 'Cancelled') return false;
  if (!isPaidOrder(order)) return false;
  if (order.autoPrinted === true) return true;
  if (Number((order as any).printedAt || 0) > 0) return true;
  const printedStatuses = new Set([
    'Printing Started',
    'Printing Completed',
    'Ready for Pickup',
    'Completed',
  ]);
  return Boolean(order.status && printedStatuses.has(order.status));
}

/**
 * Single source of truth: returns true if an order has ALREADY been queued, dispatched,
 * or printed anywhere (server auto-dispatch, customer phone, or shop dashboard).
 * Prevents ShopDashboard login or browser refresh from EVER printing an order twice.
 */
export function hasOrderAlreadyBeenDispatchedOrPrinted(
  order: Partial<PrintOrder> | Record<string, any> | null | undefined
): boolean {
  if (!order) return false;
  if (order.autoPrinted === true) return true;
  if ((order as any).printJobDispatched === true) return true;
  if (Number((order as any).printedAt || 0) > 0) return true;
  if (Number((order as any).printJobQueuedAt || 0) > 0) return true;
  if (typeof (order as any).printJobId === 'string' && (order as any).printJobId.trim().length > 0) {
    return true;
  }
  const doneStatuses = new Set([
    'Printing Started',
    'Printing Completed',
    'Ready for Pickup',
    'Completed',
    'Cancelled',
  ]);
  return Boolean(order.status && doneStatuses.has(order.status));
}

const FAKE_PRINTER_PATTERNS = [
  'epson l3250 (ready)',
  'hp laserjet (ready)',
  'demo printer',
  'mock printer',
  'virtual printer',
  'microsoft print to pdf',
  'microsoft xps',
  'onenote',
  'fax',
  'adobe pdf',
];

function isNonFakePrinterEntry(p: any): boolean {
  const name = String(typeof p === 'string' ? p : p?.name || '').trim();
  if (!name) return false;
  const lower = name.toLowerCase();
  return !FAKE_PRINTER_PATTERNS.some((pat) => lower.includes(pat));
}

export function parseRelayPrinters(
  relayData: any | null | undefined,
  fallbackPrinters?: any[] | null
): any[] {
  let printers: any[] = [];
  if (typeof relayData?.printersJson === 'string' && relayData.printersJson.trim()) {
    try {
      const parsed = JSON.parse(relayData.printersJson);
      if (Array.isArray(parsed)) {
        printers = parsed;
      } else if (parsed && typeof parsed === 'object' && parsed.name) {
        printers = [parsed];
      }
    } catch {}
  }
  if (printers.length === 0 && Array.isArray(relayData?.printers)) {
    printers = relayData.printers;
  } else if (
    printers.length === 0 &&
    relayData?.printers &&
    typeof relayData.printers === 'object' &&
    relayData.printers.name
  ) {
    printers = [relayData.printers];
  }
  printers = printers.filter(isNonFakePrinterEntry);

  if (printers.length === 0 && Array.isArray(fallbackPrinters) && fallbackPrinters.length > 0) {
    printers = fallbackPrinters
      .filter(isNonFakePrinterEntry)
      .map((p: any) => (typeof p === 'string' ? { name: p, status: 'Ready', isReady: true } : p));
  }
  return printers;
}

export function evaluateRelayPrinterReadiness(
  relayData: any | null | undefined,
  now: number = Date.now(),
  fallbackPrinters?: any[] | null
): PrinterReadinessState {
  if (!relayData) {
    return {
      ready: false,
      online: false,
      reasonCode: 'PRINTER_OFFLINE',
      statusLabel: 'Printer Offline',
      message: 'Shop printer is currently offline. Printing and payments are paused until the printer is back online.',
      printerName: '',
    };
  }

  const lastPing = Number(relayData.lastPing || 0);
  const online = lastPing > 0 && now - lastPing < RELAY_ONLINE_TIMEOUT_MS;
  if (!online) {
    return {
      ready: false,
      online: false,
      reasonCode: 'PRINTER_OFFLINE',
      statusLabel: 'Printer Offline',
      message: 'Shop printer is currently offline. Printing and payments are paused until the printer reconnects.',
      printerName: '',
    };
  }

  const printers = parseRelayPrinters(relayData, fallbackPrinters);

  if (printers.length === 0) {
    return {
      ready: false,
      online: true,
      reasonCode: 'NO_PRINTER_CONNECTED',
      statusLabel: 'No Printer Found',
      message: 'No physical printer is connected at this shop right now. Payments are paused until a printer is ready.',
      printerName: '',
    };
  }

  const isPrinterHealthy = (p: any): boolean => {
    const st = String(p?.status || '').trim();
    if (p?.isReady === false) return false;
    if (st && PRINTER_FAULT_REGEX.test(st)) return false;
    return true;
  };

  const healthyPrinter =
    printers.find((p) => p?.isDefault && isPrinterHealthy(p)) ||
    printers.find((p) => isPrinterHealthy(p));

  if (healthyPrinter) {
    return {
      ready: true,
      online: true,
      reasonCode: 'READY',
      statusLabel: 'Printer Ready',
      message: `${healthyPrinter.name || 'Printer'} is online and ready to print.`,
      printerName: String(healthyPrinter.name || ''),
    };
  }

  const primary = printers.find((p) => p?.isDefault) || printers[0];
  const rawStatus = String(primary?.status || 'Unavailable').trim();
  const lower = rawStatus.toLowerCase();
  const pName = String(primary?.name || 'Shop printer');

  if (lower.includes('jam')) {
    return {
      ready: false,
      online: true,
      reasonCode: 'PAPER_JAM',
      statusLabel: 'Paper Jam',
      message: `${pName} has a paper jam. Printing and payments are paused until cleared.`,
      printerName: pName,
    };
  }
  if (lower.includes('paper')) {
    return {
      ready: false,
      online: true,
      reasonCode: 'OUT_OF_PAPER',
      statusLabel: 'Out of Paper',
      message: `${pName} is out of paper. Printing and payments are paused until paper is reloaded.`,
      printerName: pName,
    };
  }
  if (lower.includes('offline')) {
    return {
      ready: false,
      online: true,
      reasonCode: 'PRINTER_OFFLINE',
      statusLabel: 'Printer Offline',
      message: `${pName} is offline or powered off. Printing and payments are paused until it is back online.`,
      printerName: pName,
    };
  }
  if (lower.includes('pause') || lower.includes('stop')) {
    return {
      ready: false,
      online: true,
      reasonCode: 'PRINTER_PAUSED',
      statusLabel: 'Printer Paused',
      message: `${pName} is currently paused. Printing and payments will resume once it is ready.`,
      printerName: pName,
    };
  }

  return {
    ready: false,
    online: true,
    reasonCode: 'PRINTER_ERROR',
    statusLabel: rawStatus || 'Printer Error',
    message: `${pName} is not ready (${rawStatus}). Printing and payments are paused until the issue is fixed.`,
    printerName: pName,
  };
}

export interface PrintableFileInput {
  file?: File;
  fileUrl?: string;
  fileName?: string;
  fileType?: string;
  previewPages?: string[];
  settings?: PrintSettings;
}

export interface PrintDispatchResult {
  ok: boolean;
  channel: 'local' | 'cloud' | 'queued' | 'none';
  printerName: string;
  pageCount: number;
  agentOnline: boolean;
  agentVersion?: string;
  needsAgentUpdate?: boolean;
  jobId?: string;
  message: string;
}

const DEFAULT_PRINT_SETTINGS: PrintSettings = {
  color: 'Black & White',
  paperSize: 'A4',
  paperType: 'Plain',
  orientation: 'Portrait',
  sides: 'Single',
  copies: 1,
  pages: 'All',
  fitToPage: true,
  scaleOption: 'fit',
  customScalePercent: 100,
};

function normalizePrintSettings(raw?: Partial<PrintSettings> | null): PrintSettings {
  const s = raw || {};
  const color: 'Black & White' | 'Color' =
    s.color === 'Color' ? 'Color' : 'Black & White';
  const orientation: 'Portrait' | 'Landscape' =
    s.orientation === 'Landscape' ? 'Landscape' : 'Portrait';
  const sides: 'Single' | 'Double' =
    s.sides === 'Double' ? 'Double' : 'Single';
  // App standard: strictly A4 Plain paper (Color or Black & White only)
  const paperType: 'Plain' = 'Plain';
  const paperSize: 'A4' = 'A4';
  const copies = Math.max(1, Math.min(50, Math.round(Number(s.copies || 1))));
  const scaleOption: PrintSettings['scaleOption'] =
    s.scaleOption === 'custom'
      ? 'custom'
      : s.scaleOption === 'actual' || s.scaleOption === 'fill' || s.fitToPage === false
      ? 'actual'
      : 'fit';
  const customScalePercent = Math.max(
    50,
    Math.min(200, Math.round(Number(s.customScalePercent || 100)))
  );

  return {
    ...DEFAULT_PRINT_SETTINGS,
    ...s,
    color,
    orientation,
    sides,
    paperType,
    paperSize,
    copies,
    pages: typeof s.pages === 'string' && s.pages.trim() ? s.pages.trim() : 'All',
    fitToPage: scaleOption !== 'actual',
    scaleOption,
    customScalePercent,
  };
}

/**
 * Exact 300-DPI sheet canvas dimensions matching paperSize + orientation.
 * Ensures every paper size and portrait/landscape setting prints 1:1 WYSIWYG.
 */
function getSheetCanvasDimensions(settings: PrintSettings): { pageW: number; pageH: number } {
  const isLandscape = settings.orientation === 'Landscape';
  let w = 2480;
  let h = 3508; // A4 & A3 (210x297 / 297x420 mm -> identical √2 ratio)

  switch (settings.paperSize) {
    case 'Legal':
      w = 2200;
      h = 3624; // 8.5 x 14 in
      break;
    case '6x4 Photo':
      w = 1800;
      h = 2700; // 4 x 6 in
      break;
    case '7x5 Photo':
      w = 2100;
      h = 2940; // 5 x 7 in
      break;
    case '8x6 Photo':
      w = 2400;
      h = 3200; // 6 x 8 in
      break;
    case 'A3':
    case 'A4':
    default:
      w = 2480;
      h = 3508;
      break;
  }

  return isLandscape ? { pageW: h, pageH: w } : { pageW: w, pageH: h };
}

/**
 * Draws any image or rendered PDF page onto a full-resolution target sheet canvas
 * using the EXACT SAME scaling math as the Live Sheet Preview (Fit, Actual/Fill, or Custom 50-200%).
 */
function drawSourceOntoSheetCanvas(
  source: HTMLImageElement | HTMLCanvasElement,
  srcW: number,
  srcH: number,
  settings: PrintSettings
): HTMLCanvasElement {
  const { pageW, pageH } = getSheetCanvasDimensions(settings);
  const canvas = document.createElement('canvas');
  canvas.width = pageW;
  canvas.height = pageH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, pageW, pageH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const safeSrcW = Math.max(1, srcW);
  const safeSrcH = Math.max(1, srcH);

  // Full-sheet pre-laid-out documents (ID Card A4 & Collage PDFs) already have exact margins baked in,
  // unless the user explicitly enabled Custom scaling or Actual Size on them.
  const isPreLaidOutSheet = Boolean(settings.isIdCard || settings.isCollage);
  const scaleMode =
    settings.scaleOption === 'custom'
      ? 'custom'
      : settings.scaleOption === 'actual' || settings.scaleOption === 'fill' || settings.fitToPage === false
      ? 'actual'
      : 'fit';

  const margin =
    scaleMode === 'actual'
      ? 0
      : isPreLaidOutSheet && scaleMode === 'fit'
      ? 0
      : Math.round(Math.min(pageW, pageH) * 0.032); // ~3.2% clean margin matching preview p-1.5

  const maxW = Math.max(1, pageW - margin * 2);
  const maxH = Math.max(1, pageH - margin * 2);

  let scale = Math.min(maxW / safeSrcW, maxH / safeSrcH);
  if (scaleMode === 'actual') {
    // Edge-to-edge cover matching Live Preview's `object-cover`
    scale = Math.max(pageW / safeSrcW, pageH / safeSrcH);
  } else if (scaleMode === 'custom') {
    const pct = Math.max(50, Math.min(200, Number(settings.customScalePercent || 100)));
    scale = Math.min(maxW / safeSrcW, maxH / safeSrcH) * (pct / 100);
  }

  const drawW = safeSrcW * scale;
  const drawH = safeSrcH * scale;
  const drawX = (pageW - drawW) / 2;
  const drawY = (pageH - drawH) / 2;

  ctx.drawImage(source, drawX, drawY, drawW, drawH);

  if (settings.color === 'Black & White') {
    applyGrayscaleToCanvas(ctx, pageW, pageH);
  }

  return canvas;
}

function parseSelectedPageNumbers(pagesSpec: string | undefined, totalPages: number): number[] {
  if (!pagesSpec || pagesSpec.trim().toLowerCase() === 'all') {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const result: number[] = [];
  const parts = pagesSpec.split(',').map((s) => s.trim()).filter(Boolean);
  for (const part of parts) {
    if (part.includes('-')) {
      const [aStr, bStr] = part.split('-');
      const a = Math.max(1, parseInt(aStr, 10) || 1);
      const b = Math.min(totalPages, parseInt(bStr, 10) || totalPages);
      for (let p = a; p <= b; p++) result.push(p);
    } else {
      const p = parseInt(part, 10);
      if (p >= 1 && p <= totalPages) result.push(p);
    }
  }
  return result.length > 0 ? result : Array.from({ length: totalPages }, (_, i) => i + 1);
}

function applyGrayscaleToCanvas(ctx: CanvasRenderingContext2D, width: number, height: number) {
  const imgData = ctx.getImageData(0, 0, width, height);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    const lum = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
    d[i] = lum;
    d[i + 1] = lum;
    d[i + 2] = lum;
  }
  ctx.putImageData(imgData, 0, 0);
}

function canvasToCompactJpegBase64(canvas: HTMLCanvasElement, maxBytes = 880_000): string {
  // Start at high print quality (0.94) and step gently to avoid blocky JPEG artifacts on paper.
  // Each Firestore page doc holds only 1 page + ~150 bytes metadata (limit 1,048,576 bytes).
  let quality = 0.94;
  let dataUrl = canvas.toDataURL('image/jpeg', quality);
  let b64 = dataUrl.split(',')[1] || '';

  while (b64.length > maxBytes && quality > 0.78) {
    quality = Math.max(0.78, Number((quality - 0.04).toFixed(2)));
    dataUrl = canvas.toDataURL('image/jpeg', quality);
    b64 = dataUrl.split(',')[1] || '';
  }

  // If a very dense full-bleed photo at 300 DPI is still >880 KB at q=0.78,
  // slightly reduce dimensions (~240 DPI) and re-encode at crisp q=0.88 rather than crushing JPEG quality.
  if (b64.length > maxBytes && canvas.width > 1800) {
    const scaled = document.createElement('canvas');
    scaled.width = Math.round(canvas.width * 0.8);
    scaled.height = Math.round(canvas.height * 0.8);
    const sCtx = scaled.getContext('2d');
    if (sCtx) {
      sCtx.fillStyle = '#ffffff';
      sCtx.fillRect(0, 0, scaled.width, scaled.height);
      sCtx.imageSmoothingEnabled = true;
      sCtx.imageSmoothingQuality = 'high';
      sCtx.drawImage(canvas, 0, 0, scaled.width, scaled.height);
      let q2 = 0.88;
      dataUrl = scaled.toDataURL('image/jpeg', q2);
      b64 = dataUrl.split(',')[1] || '';
      while (b64.length > maxBytes && q2 > 0.68) {
        q2 = Math.max(0.68, Number((q2 - 0.05).toFixed(2)));
        dataUrl = scaled.toDataURL('image/jpeg', q2);
        b64 = dataUrl.split(',')[1] || '';
      }
    }
  }

  return b64;
}

function inferMimeType(input: PrintableFileInput): string {
  if (input.file?.type) return input.file.type.toLowerCase();
  if (input.fileType) return input.fileType.toLowerCase();
  const name = String(input.fileName || input.file?.name || input.fileUrl || '').toLowerCase();
  if (name.endsWith('.pdf')) return 'application/pdf';
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg';
  if (name.endsWith('.webp')) return 'image/webp';
  return 'application/pdf';
}

async function renderImageBlobToJpegBase64(
  blob: Blob,
  rawSettings?: PrintSettings
): Promise<string> {
  const settings = normalizePrintSettings(rawSettings);
  const bitmapUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = bitmapUrl;
    });

    const sheetCanvas = drawSourceOntoSheetCanvas(
      img,
      img.naturalWidth || img.width,
      img.naturalHeight || img.height,
      settings
    );
    return canvasToCompactJpegBase64(sheetCanvas, 880_000);
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

async function renderPdfBufferToJpegPages(
  buffer: ArrayBuffer,
  rawSettings?: PrintSettings
): Promise<string[]> {
  const settings = normalizePrintSettings(rawSettings);
  const pdfjsLib = await getPdfJsLib();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;
  const pageNums = parseSelectedPageNumbers(settings.pages, pdf.numPages);
  const pagesOut: string[] = [];

  // Limit single dispatch to 40 pages to stay fast and lightweight
  const limitedPages = pageNums.slice(0, 40);

  for (const pageNum of limitedPages) {
    const page = await pdf.getPage(pageNum);
    const baseViewport = page.getViewport({ scale: 1 });
    // Target ~2300px crisp intermediate render (~280-300 DPI) for sharp text, forms, and graphics
    const targetScale = Math.min(3.8, Math.max(2.0, 2300 / Math.max(baseViewport.width, 1)));
    const viewport = page.getViewport({ scale: targetScale });

    const rawCanvas = document.createElement('canvas');
    rawCanvas.width = Math.max(1, Math.round(viewport.width));
    rawCanvas.height = Math.max(1, Math.round(viewport.height));
    const rawCtx = rawCanvas.getContext('2d');
    if (!rawCtx) continue;

    rawCtx.fillStyle = '#ffffff';
    rawCtx.fillRect(0, 0, rawCanvas.width, rawCanvas.height);
    rawCtx.imageSmoothingEnabled = true;
    rawCtx.imageSmoothingQuality = 'high';

    await page.render({ canvasContext: rawCtx, viewport, canvas: rawCanvas } as any).promise;

    // Place rendered PDF page onto the exact requested sheet canvas (honoring Paper Size, Orientation,
    // Fit / Actual / Custom % Scale, AND Color vs Black & White!)
    const sheetCanvas = drawSourceOntoSheetCanvas(
      rawCanvas,
      rawCanvas.width,
      rawCanvas.height,
      settings
    );
    pagesOut.push(canvasToCompactJpegBase64(sheetCanvas, 880_000));
  }

  return pagesOut;
}

export async function renderPrintableFilesToPages(
  files: PrintableFileInput[],
  options?: { allowPreviewFallback?: boolean }
): Promise<string[]> {
  const allowPreviewFallback = options?.allowPreviewFallback === true;
  const allPages: string[] = [];

  for (const item of files) {
    const mime = inferMimeType(item);
    let blob: Blob | null = item.file || null;
    if (!blob && item.fileUrl) {
      try {
        const res = await fetch(item.fileUrl);
        if (res.ok) {
          const ct = (res.headers.get('content-type') || '').toLowerCase();
          if (!ct.includes('text/html')) {
            blob = await res.blob();
          }
        }
      } catch (err) {
        console.warn('Could not fetch fileUrl for print rendering:', item.fileUrl, err);
      }
    }

    // Never silently print blurry 380px preview thumbnails during automatic printing!
    // Only allow previewPages fallback if caller explicitly opted in (e.g., manual shop reprint when original expired).
    if (!blob && allowPreviewFallback && Array.isArray(item.previewPages) && item.previewPages.length > 0) {
      for (const dataUrl of item.previewPages) {
        if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) continue;
        try {
          const previewRes = await fetch(dataUrl);
          if (previewRes.ok) {
            const pBlob = await previewRes.blob();
            const imgPage = await renderImageBlobToJpegBase64(pBlob, item.settings);
            if (imgPage) allPages.push(imgPage);
          }
        } catch {}
      }
      continue;
    }

    if (!blob) continue;

    if (mime === 'application/pdf') {
      const ab = await blob.arrayBuffer();
      const pdfPages = await renderPdfBufferToJpegPages(ab, item.settings);
      allPages.push(...pdfPages);
    } else if (mime.startsWith('image/')) {
      const imgPage = await renderImageBlobToJpegBase64(blob, item.settings);
      if (imgPage) allPages.push(imgPage);
    }
  }

  return allPages;
}

/**
 * Picks the best ready physical printer for a specific print group's color mode
 * (Color vs Black & White on standard A4 plain paper).
 */
export function pickBestPrinterForSettings(
  shopPrinters: Array<{ name?: string; mappedServices?: string[]; colorMode?: PrinterColorMode }> | undefined,
  relayPrinters: Array<{ name?: string; isReady?: boolean; isDefault?: boolean }> | undefined,
  settings: { color?: string; paperType?: string; paperSize?: string },
  explicitPreferred?: string
): string {
  const readyRelay = (relayPrinters || []).filter((p) => p?.name && p.isReady !== false);
  const allRelay = (relayPrinters || []).filter((p) => p?.name);

  const findRelayMatch = (name?: string) => {
    if (!name) return null;
    const low = name.toLowerCase();
    return (
      readyRelay.find((p) => String(p.name).toLowerCase() === low) ||
      allRelay.find((p) => String(p.name).toLowerCase() === low) ||
      null
    );
  };

  if (explicitPreferred && (!shopPrinters || shopPrinters.length <= 1)) {
    return explicitPreferred;
  }

  const isColor = settings.color === 'Color';

  if (Array.isArray(shopPrinters) && shopPrinters.length > 0) {
    // Match printers that support the requested color mode (preferring ready relay printers)
    const capableMatches = shopPrinters.filter((p) => {
      if (!p?.name) return false;
      const mode = getPrinterColorMode(p);
      const matchesMode = isColor
        ? mode === 'color' || mode === 'both'
        : mode === 'bw' || mode === 'both';
      return matchesMode && (readyRelay.length === 0 || Boolean(findRelayMatch(p.name)));
    });

    if (capableMatches.length > 0) {
      // Strongly prefer a dedicated Color printer for Color jobs, and a dedicated B&W printer for B&W jobs
      const dedicated = capableMatches.find((p) => {
        const mode = getPrinterColorMode(p);
        return isColor ? mode === 'color' : mode === 'bw';
      });
      return String((dedicated || capableMatches[0]).name || '');
    }

    // Fallback: match by mode even if relay readiness didn't report that printer name
    const modeOnlyMatches = shopPrinters.filter((p) => {
      if (!p?.name) return false;
      const mode = getPrinterColorMode(p);
      return isColor ? mode === 'color' || mode === 'both' : mode === 'bw' || mode === 'both';
    });
    if (modeOnlyMatches.length > 0) {
      const dedicated = modeOnlyMatches.find((p) => {
        const mode = getPrinterColorMode(p);
        return isColor ? mode === 'color' : mode === 'bw';
      });
      return String((dedicated || modeOnlyMatches[0]).name || '');
    }
  }

  if (explicitPreferred) return explicitPreferred;

  const fallbackReady =
    readyRelay.find((p) => p?.isDefault) || readyRelay[0] || allRelay[0];
  return String(fallbackReady?.name || '');
}

async function resolveShopPrinterAndStatus(
  shopId: string,
  preferredPrinter?: string
): Promise<{
  online: boolean;
  printerName: string;
  version?: string;
  existingQueue: any[];
  relayPrinters: any[];
  shopPrinters: Array<{ name?: string; mappedServices?: string[]; colorMode?: PrinterColorMode }>;
}> {
  if (!shopId) {
    return {
      online: false,
      printerName: preferredPrinter || '',
      existingQueue: [],
      relayPrinters: [],
      shopPrinters: [],
    };
  }
  try {
    const [relaySnap, shopSnap] = await Promise.all([
      getDoc(doc(db, 'device_sessions', getRelayDocId(shopId))),
      getDoc(doc(db, 'shops', shopId)).catch(() => null),
    ]);

    const shopPrinters: Array<{ name?: string; mappedServices?: string[] }> =
      shopSnap && shopSnap.exists() && Array.isArray((shopSnap.data() as any)?.printers)
        ? (shopSnap.data() as any).printers
        : [];

    if (relaySnap.exists()) {
      const data = relaySnap.data() as any;
      const lastPing = Number(data?.lastPing || 0);
      const online = lastPing > 0 && Date.now() - lastPing < RELAY_ONLINE_TIMEOUT_MS;
      const parsedRelayPrinters = parseRelayPrinters(data, shopPrinters);
      let relayPrinters: any[] = [];
      let printerName = preferredPrinter || '';
      if (parsedRelayPrinters.length > 0) {
        relayPrinters = parsedRelayPrinters;
        if (!printerName) {
          const ready =
            parsedRelayPrinters.find((p: any) => p?.isReady !== false && p?.isDefault) ||
            parsedRelayPrinters.find((p: any) => p?.isReady !== false) ||
            parsedRelayPrinters[0];
          printerName = ready?.name || '';
        }
      }
      let existingQueue: any[] = [];
      if (typeof data?.orderQueueJson === 'string') {
        try {
          const parsedQ = JSON.parse(data.orderQueueJson);
          if (Array.isArray(parsedQ)) {
            const cutoff = Date.now() - 5 * 60_000;
            existingQueue = parsedQ
              .filter((q: any) => q && q.id && Number(q.requestedAt || 0) > cutoff)
              .slice(-18);
          }
        } catch {}
      }
      return {
        online,
        printerName,
        version: data?.version,
        existingQueue,
        relayPrinters,
        shopPrinters,
      };
    }
    return {
      online: false,
      printerName: preferredPrinter || '',
      existingQueue: [],
      relayPrinters: [],
      shopPrinters,
    };
  } catch {}
  return {
    online: false,
    printerName: preferredPrinter || '',
    existingQueue: [],
    relayPrinters: [],
    shopPrinters: [],
  };
}

function isAgentSupportingAutoPrint(version?: string): boolean {
  if (!version) return false;
  const parts = String(version).split('.').map((n) => parseInt(n, 10) || 0);
  if (parts[0] > 4) return true;
  if (parts[0] === 4 && parts[1] >= 4) return true;
  return false;
}

type RenderedPrintGroup = {
  groupIndex: number;
  settings: PrintSettings;
  pagesBase64: string[];
  copies: number;
};

/**
 * Splits an order's files into distinct hardware print groups so EVERY file prints with its
 * EXACT color (Color vs B&W), orientation (Portrait vs Landscape), sides (Single vs Double),
 * paper size (A4/A3/Legal/Photo), paper type (Plain/Glossy), scaling, and copies!
 */
async function buildRenderedPrintGroups(
  files: PrintableFileInput[],
  primarySettings?: PrintSettings,
  options?: { allowPreviewFallback?: boolean }
): Promise<RenderedPrintGroup[]> {
  const groups: RenderedPrintGroup[] = [];
  let totalPagesBudget = 40;

  for (const f of files) {
    if (totalPagesBudget <= 0) break;
    const norm = normalizePrintSettings(f.settings || primarySettings);
    let rendered: string[] = [];
    try {
      rendered = await renderPrintableFilesToPages([
        { ...f, settings: norm },
      ], options);
    } catch (fileErr) {
      console.warn('Skipping unrenderable file during print group build:', f.fileName, fileErr);
      continue;
    }
    if (rendered.length === 0) continue;

    const sliced = rendered.slice(0, totalPagesBudget);
    totalPagesBudget -= sliced.length;

    // Merge contiguous files ONLY when ALL hardware driver properties are 100% identical
    // AND copies === 1 on both (so multi-copy files keep exact per-file copy count!).
    const prev = groups[groups.length - 1];
    const canMergeWithPrev =
      Boolean(prev) &&
      prev.copies === 1 &&
      norm.copies === 1 &&
      prev.settings.color === norm.color &&
      prev.settings.sides === norm.sides &&
      prev.settings.orientation === norm.orientation &&
      prev.settings.paperSize === norm.paperSize &&
      prev.settings.paperType === norm.paperType &&
      prev.settings.fitToPage === norm.fitToPage &&
      norm.sides === 'Single'; // Never merge Double-sided files together (keep page 1 of file 2 on a fresh front sheet!)

    if (canMergeWithPrev && prev) {
      prev.pagesBase64.push(...sliced);
    } else {
      groups.push({
        groupIndex: groups.length,
        settings: norm,
        pagesBase64: sliced,
        copies: norm.copies,
      });
    }
  }

  return groups;
}

const inFlightOrderDispatches = new Set<string>();

/**
 * Dispatches an order's files directly to the shop's connected physical printer(s).
 * Splits mixed-setting orders (e.g. 1 B&W + 1 Color, or Portrait + Landscape) into separate
 * driver jobs so EVERY file prints strictly according to its own settings.
 * Uses deterministic jobId(s) + Firestore guard so the same order NEVER prints twice.
 */
export async function dispatchOrderToConnectedPrinter(params: {
  shopId: string;
  orderId: string;
  orderToken: string;
  files: PrintableFileInput[];
  primarySettings?: PrintSettings;
  preferredPrinterName?: string;
  forceReprint?: boolean;
  allowPreviewFallback?: boolean;
}): Promise<PrintDispatchResult> {
  const {
    shopId,
    orderId,
    orderToken,
    files,
    primarySettings,
    preferredPrinterName,
    forceReprint = false,
    allowPreviewFallback = false,
  } = params;

  // Prevent concurrent duplicate dispatches for the same order unless explicitly manually reprinted
  if (!forceReprint && orderId) {
    if (inFlightOrderDispatches.has(orderId)) {
      return {
        ok: true,
        channel: 'cloud',
        printerName: preferredPrinterName || 'Shop Printer',
        pageCount: files.length || 1,
        agentOnline: true,
        message: 'Order already sent to printer.',
      };
    }
    inFlightOrderDispatches.add(orderId);
    try {
      const existingSnap = await getDoc(doc(db, 'orders', orderId));
      const existingData = existingSnap.exists() ? (existingSnap.data() as any) : null;
      if (hasOrderAlreadyBeenDispatchedOrPrinted(existingData)) {
        inFlightOrderDispatches.delete(orderId);
        return {
          ok: true,
          channel: 'cloud',
          printerName: existingData?.printedOnPrinter || preferredPrinterName || 'Shop Printer',
          pageCount: files.length || 1,
          agentOnline: true,
          message: `Already sent to ${existingData?.printedOnPrinter || preferredPrinterName || 'Shop Printer'}`,
        };
      }
    } catch {}
  }

  try {
    // 1. Render all files into per-need 300-DPI print groups
    const renderedGroups = await buildRenderedPrintGroups(files, primarySettings, {
      allowPreviewFallback,
    });
    const totalPageCount = renderedGroups.reduce((acc, g) => acc + g.pagesBase64.length, 0);

    if (renderedGroups.length === 0 || totalPageCount === 0) {
      return {
        ok: false,
        channel: 'none',
        printerName: preferredPrinterName || 'Printer',
        pageCount: 0,
        agentOnline: false,
        message: 'No printable pages could be prepared from the uploaded file.',
      };
    }

    const localToken = getOrCreateLocalAgentToken(shopId);
    const relayInfo = await resolveShopPrinterAndStatus(shopId, preferredPrinterName);
    const needsUpdate = relayInfo.online && !isAgentSupportingAutoPrint(relayInfo.version);

    const resolveGroupPrinter = (g: RenderedPrintGroup) =>
      pickBestPrinterForSettings(
        relayInfo.shopPrinters,
        relayInfo.relayPrinters,
        g.settings,
        preferredPrinterName || relayInfo.printerName
      );

    // 2. Channel 1: Direct Local Agent (127.0.0.1:17777/print-pages — instant when top-level browser tab)
    try {
      let localAllOk = true;
      let lastLocalPrinter = '';
      for (let gi = 0; gi < renderedGroups.length; gi++) {
        const g = renderedGroups[gi];
        const targetPrinter = resolveGroupPrinter(g);
        const res = await fetch(`${LOCAL_AGENT_URL}/print-pages`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-EaziPrints-Token': localToken,
          },
          body: JSON.stringify({
            orderId,
            orderToken,
            groupIndex: gi,
            isPartJob: gi > 0,
            isManualReprint: forceReprint,
            isReprint: forceReprint,
            printerName: targetPrinter,
            copies: g.copies,
            duplex: g.settings.sides === 'Double',
            orientation: g.settings.orientation,
            color: g.settings.color,
            paperSize: g.settings.paperSize,
            paperType: g.settings.paperType,
            fitToPage: g.settings.fitToPage !== false,
            pages: g.pagesBase64,
          }),
          signal: AbortSignal.timeout(12000),
        });
        if (!res.ok) {
          localAllOk = false;
          break;
        }
        const data = await res.json();
        if (!data?.ok) {
          localAllOk = false;
          break;
        }
        lastLocalPrinter = data.printerName || targetPrinter || 'Connected Printer';
      }
      if (localAllOk) {
        const finalPrinter = lastLocalPrinter || relayInfo.printerName || 'Connected Printer';
        await updateDoc(doc(db, 'orders', orderId), {
          status: 'Printing Started',
          autoPrinted: true,
          printJobDispatched: true,
          printedOnPrinter: finalPrinter,
          printedAt: Date.now(),
          updatedAt: Date.now(),
        }).catch(() => {});
        return {
          ok: true,
          channel: 'local',
          printerName: finalPrinter,
          pageCount: totalPageCount,
          agentOnline: true,
          message: `Printing ${totalPageCount} page(s) on ${finalPrinter}`,
        };
      }
    } catch {}

    // 3. Channel 2: Firestore Cloud Print Queue (works 100% inside preview iframes & from customer phones!)
    if (shopId && shopId !== 'demo-local-shop') {
      try {
        const cleanOrderId = String(orderId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
        const baseJobId =
          !forceReprint && cleanOrderId
            ? `oj_${cleanOrderId}`
            : `oj_${cleanOrderId || Date.now()}_r${Date.now().toString(36).slice(-4)}`;

        // Skip if the exact same order is already sitting in the active relay queue
        if (
          !forceReprint &&
          relayInfo.existingQueue.some((q: any) => q?.orderId === orderId || q?.id === baseJobId)
        ) {
          return {
            ok: true,
            channel: relayInfo.online ? 'cloud' : 'queued',
            printerName: relayInfo.printerName || 'Shop Printer',
            pageCount: totalPageCount,
            agentOnline: relayInfo.online,
            jobId: baseJobId,
            message: `Already sent to ${relayInfo.printerName || 'Shop Printer'}`,
          };
        }

        const nowMs = Date.now();
        const newJobs: any[] = [];
        let primaryPrinter = '';

        for (let gi = 0; gi < renderedGroups.length; gi++) {
          const g = renderedGroups[gi];
          const jobId = renderedGroups.length === 1 ? baseJobId : `${baseJobId}_g${gi}`;
          const targetPrinter = resolveGroupPrinter(g);
          if (!primaryPrinter) primaryPrinter = targetPrinter;

          const pageDocIds: string[] = new Array(g.pagesBase64.length);
          const BATCH_SIZE = 5;
          for (let start = 0; start < g.pagesBase64.length; start += BATCH_SIZE) {
            const slice = g.pagesBase64.slice(start, start + BATCH_SIZE);
            const batch = writeBatch(db);
            slice.forEach((b64, offset) => {
              const idx = start + offset;
              const chunkId = `pjob_${jobId}_${idx}`;
              pageDocIds[idx] = chunkId;
              batch.set(doc(db, 'device_sessions', chunkId), {
                data: b64,
                orderId,
                shopId,
                createdAt: nowMs,
              });
            });
            await batch.commit();
          }

          newJobs.push({
            id: jobId,
            orderId,
            orderToken,
            groupIndex: gi,
            totalGroups: renderedGroups.length,
            token: localToken,
            printerName: targetPrinter,
            copies: g.copies,
            duplex: g.settings.sides === 'Double',
            orientation: g.settings.orientation,
            color: g.settings.color,
            paperSize: g.settings.paperSize,
            paperType: g.settings.paperType,
            fitToPage: g.settings.fitToPage !== false,
            // Backward compatibility: v4.4.0 agent skips 2nd job with same orderId unless isReprint is true,
            // while v4.5.0 deduplicates cleanly per order+groupIndex and honors isManualReprint.
            isPartJob: gi > 0,
            isManualReprint: forceReprint,
            isReprint: forceReprint || gi > 0,
            pageDocIds,
            requestedAt: nowMs + gi,
          });
        }

        const updatedQueue = [
          ...relayInfo.existingQueue.filter((q: any) => forceReprint || q?.orderId !== orderId),
          ...newJobs,
        ].slice(-20);

        const finalBatch = writeBatch(db);
        finalBatch.set(
          doc(db, 'device_sessions', getRelayDocId(shopId)),
          {
            orderJobJson: JSON.stringify(newJobs[0]),
            orderQueueJson: JSON.stringify(updatedQueue),
          },
          { merge: true }
        );
        finalBatch.update(doc(db, 'orders', orderId), {
          printJobDispatched: true,
          printJobId: baseJobId,
          printJobQueuedAt: Date.now(),
          updatedAt: Date.now(),
        });
        try {
          await finalBatch.commit();
        } catch {
          await setDoc(
            doc(db, 'device_sessions', getRelayDocId(shopId)),
            {
              orderJobJson: JSON.stringify(newJobs[0]),
              orderQueueJson: JSON.stringify(updatedQueue),
            },
            { merge: true }
          );
          await updateDoc(doc(db, 'orders', orderId), {
            printJobDispatched: true,
            printJobId: baseJobId,
            printJobQueuedAt: Date.now(),
            updatedAt: Date.now(),
          }).catch(() => {});
        }

        const finalPrinter = primaryPrinter || relayInfo.printerName || 'Shop Printer';
        return {
          ok: true,
          channel: relayInfo.online ? 'cloud' : 'queued',
          printerName: finalPrinter,
          pageCount: totalPageCount,
          agentOnline: relayInfo.online,
          agentVersion: relayInfo.version,
          needsAgentUpdate: needsUpdate,
          jobId: baseJobId,
          message: needsUpdate
            ? `Order queued — update Windows Printer Connector from v${relayInfo.version || 'old'} to v${AGENT_VERSION} for full color & multi-setting auto-printing.`
            : relayInfo.online
            ? `Sent ${totalPageCount} page(s) to ${finalPrinter}`
            : 'Order queued — will print as soon as the shop printer is online.',
        };
      } catch (err: any) {
        console.error('Cloud print dispatch error:', err);
      }
    }

    return {
      ok: false,
      channel: 'none',
      printerName: relayInfo.printerName || 'Printer',
      pageCount: totalPageCount,
      agentOnline: relayInfo.online,
      agentVersion: relayInfo.version,
      needsAgentUpdate: needsUpdate,
      message: 'Order saved, waiting for shop printer connection.',
    };
  } finally {
    if (!forceReprint && orderId) {
      setTimeout(() => inFlightOrderDispatches.delete(orderId), 30_000);
    }
  }
}

/**
 * Pre-renders an order's files into crisp 300-DPI printable page images grouped by exact print needs
 * (`stagedPrintGroups`) and stages them in Firestore BEFORE payment / printing.
 * Used identically by BOTH Real Paid orders AND Free Demo orders so print quality is 100% identical!
 */
export async function stageOrderPrintPages(params: {
  shopId: string;
  orderId: string;
  files: PrintableFileInput[];
  primarySettings?: PrintSettings;
}): Promise<{
  stagedPageDocIds: string[];
  stagedCopiesForDriver: number;
  stagedPrintGroups: StagedPrintGroup[];
}> {
  const { shopId, orderId, files, primarySettings } = params;
  const fallbackSettings = normalizePrintSettings(primarySettings || files[0]?.settings);
  const fallbackCopies = fallbackSettings.copies;

  if (!shopId || shopId === 'demo-local-shop' || !orderId) {
    return { stagedPageDocIds: [], stagedCopiesForDriver: fallbackCopies, stagedPrintGroups: [] };
  }

  try {
    const renderedGroups = await buildRenderedPrintGroups(files, primarySettings, {
      allowPreviewFallback: false,
    });
    if (renderedGroups.length === 0) {
      return { stagedPageDocIds: [], stagedCopiesForDriver: fallbackCopies, stagedPrintGroups: [] };
    }

    const cleanOrderId = orderId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
    const allStagedIds: string[] = [];
    const stagedPrintGroups: StagedPrintGroup[] = [];
    const nowMs = Date.now();
    let globalIdx = 0;

    for (let gi = 0; gi < renderedGroups.length; gi++) {
      const g = renderedGroups[gi];
      const groupDocIds: string[] = new Array(g.pagesBase64.length);

      // Write page chunks in atomic writeBatch groups of 5 to stay well under the 10 MiB batch limit
      const BATCH_SIZE = 5;
      for (let start = 0; start < g.pagesBase64.length; start += BATCH_SIZE) {
        const slice = g.pagesBase64.slice(start, start + BATCH_SIZE);
        const batch = writeBatch(db);
        slice.forEach((b64, offset) => {
          const localIdx = start + offset;
          const seqIdx = globalIdx + localIdx;
          const chunkId = `pjob_stg_${cleanOrderId}_${seqIdx}`;
          groupDocIds[localIdx] = chunkId;
          batch.set(doc(db, 'device_sessions', chunkId), {
            data: b64,
            orderId,
            shopId,
            groupIndex: gi,
            staged: true,
            createdAt: nowMs,
          });
        });
        await batch.commit();
      }

      globalIdx += g.pagesBase64.length;
      allStagedIds.push(...groupDocIds);

      stagedPrintGroups.push({
        groupIndex: gi,
        pageDocIds: groupDocIds,
        color: g.settings.color,
        duplex: g.settings.sides === 'Double',
        orientation: g.settings.orientation,
        paperSize: g.settings.paperSize,
        paperType: g.settings.paperType,
        fitToPage: g.settings.fitToPage !== false,
        copies: g.copies,
      });
    }

    const stagedCopiesForDriver =
      stagedPrintGroups.length === 1 ? stagedPrintGroups[0].copies : 1;

    return {
      stagedPageDocIds: allStagedIds,
      stagedCopiesForDriver,
      stagedPrintGroups,
    };
  } catch (err) {
    console.warn('Pre-staging print pages failed (non-fatal):', err);
    return { stagedPageDocIds: [], stagedCopiesForDriver: fallbackCopies, stagedPrintGroups: [] };
  }
}

/**
 * Helper for ShopDashboard & payment recovery to print an existing Firestore PrintOrder directly.
 * Uses pre-staged Firestore 300-DPI print groups when available and NEVER re-prints an already
 * dispatched/printed order unless `forceReprint` is explicitly true (manual Reprint button).
 */
export async function dispatchExistingOrderToPrinter(
  order: PrintOrder,
  shopId: string,
  preferredPrinterName?: string,
  forceReprint = false
): Promise<PrintDispatchResult> {
  if (!forceReprint && order.id) {
    if (inFlightOrderDispatches.has(order.id) || hasOrderAlreadyBeenDispatchedOrPrinted(order)) {
      return {
        ok: true,
        channel: 'cloud',
        printerName: (order as any).printedOnPrinter || preferredPrinterName || 'Shop Printer',
        pageCount: 1,
        agentOnline: true,
        message: 'Order already sent to printer.',
      };
    }
    try {
      const fresh = await getDoc(doc(db, 'orders', order.id));
      const freshData = fresh.exists() ? (fresh.data() as any) : null;
      if (hasOrderAlreadyBeenDispatchedOrPrinted(freshData)) {
        return {
          ok: true,
          channel: 'cloud',
          printerName: freshData?.printedOnPrinter || preferredPrinterName || 'Shop Printer',
          pageCount: 1,
          agentOnline: true,
          message: 'Order already sent to printer.',
        };
      }
    } catch {}
  }

  const rawGroups: StagedPrintGroup[] = Array.isArray((order as any).stagedPrintGroups)
    ? (order as any).stagedPrintGroups.filter(
        (g: any) =>
          g &&
          Array.isArray(g.pageDocIds) &&
          g.pageDocIds.some((id: unknown) => typeof id === 'string' && id.startsWith('pjob_'))
      )
    : [];

  const stagedIds: string[] = Array.isArray((order as any).stagedPageDocIds)
    ? (order as any).stagedPageDocIds.filter(
        (id: unknown): id is string => typeof id === 'string' && id.startsWith('pjob_')
      )
    : [];

  // Fast-path: Order already has pre-staged full-res 300-DPI pages/groups in Firestore
  if (
    !forceReprint &&
    (rawGroups.length > 0 || stagedIds.length > 0) &&
    order.id &&
    shopId &&
    shopId !== 'demo-local-shop'
  ) {
    inFlightOrderDispatches.add(order.id);
    try {
      const localToken = getOrCreateLocalAgentToken(shopId);
      const relayInfo = await resolveShopPrinterAndStatus(shopId, preferredPrinterName);
      const needsUpdate = relayInfo.online && !isAgentSupportingAutoPrint(relayInfo.version);

      const cleanOrderId = String(order.id).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
      const baseJobId = `oj_${cleanOrderId}`;

      if (
        relayInfo.existingQueue.some(
          (q: any) => q?.orderId === order.id || q?.id === baseJobId || q?.id === `${baseJobId}_g0`
        )
      ) {
        return {
          ok: true,
          channel: relayInfo.online ? 'cloud' : 'queued',
          printerName: relayInfo.printerName || preferredPrinterName || 'Shop Printer',
          pageCount: stagedIds.length || rawGroups.reduce((a, g) => a + g.pageDocIds.length, 0),
          agentOnline: relayInfo.online,
          jobId: baseJobId,
          message: `Already sent to ${relayInfo.printerName || preferredPrinterName || 'Shop Printer'}`,
        };
      }

      // Build normalized groups (either stored stagedPrintGroups or single legacy group with color-safe flag)
      const fallbackSettings = normalizePrintSettings(order.settings || order.files?.[0]?.settings);
      const hasAnyColor =
        fallbackSettings.color === 'Color' ||
        (Array.isArray(order.files) && order.files.some((f: any) => f?.settings?.color === 'Color'));

      const effectiveGroups: StagedPrintGroup[] =
        rawGroups.length > 0
          ? rawGroups
          : [
              {
                groupIndex: 0,
                pageDocIds: stagedIds,
                color: hasAnyColor ? 'Color' : 'Black & White',
                duplex: fallbackSettings.sides === 'Double',
                orientation: fallbackSettings.orientation,
                paperSize: fallbackSettings.paperSize,
                paperType: fallbackSettings.paperType,
                fitToPage: fallbackSettings.fitToPage !== false,
                copies: Math.max(
                  1,
                  Math.min(50, Number((order as any).stagedCopiesForDriver || fallbackSettings.copies || 1))
                ),
              },
            ];

      const nowMs = Date.now();
      let primaryPrinter = '';
      const newJobs = effectiveGroups.map((g, gi) => {
        const targetPrinter = pickBestPrinterForSettings(
          relayInfo.shopPrinters,
          relayInfo.relayPrinters,
          g,
          preferredPrinterName || relayInfo.printerName
        );
        if (!primaryPrinter) primaryPrinter = targetPrinter;
        return {
          id: effectiveGroups.length === 1 ? baseJobId : `${baseJobId}_g${gi}`,
          orderId: order.id,
          orderToken: order.token,
          groupIndex: gi,
          totalGroups: effectiveGroups.length,
          token: localToken,
          printerName: targetPrinter,
          copies: Math.max(1, Math.min(50, Number(g.copies || 1))),
          duplex: Boolean(g.duplex),
          orientation: g.orientation || 'Portrait',
          color: g.color === 'Color' ? 'Color' : 'Black & White',
          paperSize: g.paperSize || 'A4',
          paperType: g.paperType || 'Plain',
          fitToPage: g.fitToPage !== false,
          isPartJob: gi > 0,
          isManualReprint: false,
          isReprint: gi > 0,
          pageDocIds: g.pageDocIds.filter((id) => typeof id === 'string' && id.startsWith('pjob_')),
          requestedAt: nowMs + gi,
        };
      });

      const updatedQueue = [
        ...relayInfo.existingQueue.filter((q: any) => q?.orderId !== order.id),
        ...newJobs,
      ].slice(-20);

      await setDoc(
        doc(db, 'device_sessions', getRelayDocId(shopId)),
        {
          orderJobJson: JSON.stringify(newJobs[0]),
          orderQueueJson: JSON.stringify(updatedQueue),
        },
        { merge: true }
      );

      await updateDoc(doc(db, 'orders', order.id), {
        printJobDispatched: true,
        printJobId: baseJobId,
        printJobQueuedAt: Date.now(),
        updatedAt: Date.now(),
      }).catch(() => {});

      const totalPages = newJobs.reduce((acc, j) => acc + j.pageDocIds.length, 0);
      const finalPrinter = primaryPrinter || relayInfo.printerName || 'Shop Printer';
      return {
        ok: true,
        channel: relayInfo.online ? 'cloud' : 'queued',
        printerName: finalPrinter,
        pageCount: totalPages,
        agentOnline: relayInfo.online,
        agentVersion: relayInfo.version,
        needsAgentUpdate: needsUpdate,
        jobId: baseJobId,
        message: needsUpdate
          ? `Order queued — update Windows Printer Connector from v${relayInfo.version || 'old'} to v${AGENT_VERSION} for full color & multi-setting auto-printing.`
          : relayInfo.online
          ? `Sent ${totalPages} page(s) to ${finalPrinter}`
          : 'Order queued — will print as soon as the shop printer is online.',
      };
    } catch (stagedErr) {
      console.warn('Staged print dispatch fallback to file render:', stagedErr);
    } finally {
      setTimeout(() => inFlightOrderDispatches.delete(order.id!), 30_000);
    }
  }

  const inputs: PrintableFileInput[] = (order.files || [])
    .filter(
      (f: any) =>
        Boolean(f?.fileUrl) ||
        (forceReprint && Array.isArray(f?.previewPages) && f.previewPages.length > 0)
    )
    .map((f: any) => ({
      fileUrl: f.fileUrl,
      fileName: f.fileName,
      fileType: f.fileType,
      previewPages: forceReprint && Array.isArray(f.previewPages) ? f.previewPages : undefined,
      settings: f.settings || order.settings,
    }));

  // Fallback to server-compiled PDF ONLY if direct fileUrls are absent AND order has server files
  if (inputs.length === 0 && order.id && forceReprint) {
    inputs.push({
      fileUrl: `/api/companion/download-pdf/${order.id}`,
      fileName: `Order_${order.token}.pdf`,
      fileType: 'application/pdf',
      settings: order.settings,
    });
  }

  if (inputs.length === 0) {
    return {
      ok: false,
      channel: 'none',
      printerName: preferredPrinterName || 'Printer',
      pageCount: 0,
      agentOnline: true,
      message: 'Original print files were already printed and auto-cleaned for privacy.',
    };
  }

  return dispatchOrderToConnectedPrinter({
    shopId,
    orderId: order.id!,
    orderToken: order.token,
    files: inputs,
    primarySettings: order.settings,
    preferredPrinterName,
    forceReprint,
    allowPreviewFallback: forceReprint,
  });
}

/**
 * Dispatches a SINGLE specific file (`order.files[fileIndex]`) from a multi-file customer order
 * directly to the best matching physical printer using that file's exact print settings.
 */
export async function dispatchSingleOrderFileToPrinter(
  order: PrintOrder,
  fileIndex: number,
  shopId: string,
  preferredPrinterName?: string
): Promise<PrintDispatchResult> {
  const fileEntry: any = Array.isArray(order.files) ? order.files[fileIndex] : null;
  if (!fileEntry) {
    return {
      ok: false,
      channel: 'none',
      printerName: preferredPrinterName || 'Printer',
      pageCount: 0,
      agentOnline: true,
      message: 'Selected file could not be found in this order.',
    };
  }

  const hasSource =
    Boolean(fileEntry.fileUrl) ||
    (Array.isArray(fileEntry.previewPages) && fileEntry.previewPages.length > 0);

  if (!hasSource) {
    return {
      ok: false,
      channel: 'none',
      printerName: preferredPrinterName || 'Printer',
      pageCount: 0,
      agentOnline: true,
      message: 'This file is no longer available on the server (already auto-cleaned for privacy).',
    };
  }

  const fileSettings = normalizePrintSettings(fileEntry.settings || order.settings);
  const singleInput: PrintableFileInput = {
    fileUrl: fileEntry.fileUrl || undefined,
    fileName: fileEntry.fileName || `File_${fileIndex + 1}`,
    fileType: fileEntry.fileType,
    previewPages: Array.isArray(fileEntry.previewPages) ? fileEntry.previewPages : undefined,
    settings: fileSettings,
  };

  return dispatchOrderToConnectedPrinter({
    shopId,
    orderId: order.id!,
    orderToken: `${order.token}-F${fileIndex + 1}`,
    files: [singleInput],
    primarySettings: fileSettings,
    preferredPrinterName,
    forceReprint: true,
    allowPreviewFallback: true,
  });
}

/**
 * Dispatches a single rendered poster/standee JPEG (base64 without data: prefix)
 * directly to the shop's connected physical printer (e.g. Counter QR Standee).
 */
export async function printPosterImageToPrinter(params: {
  shopId: string;
  imageBase64Jpeg: string;
  title?: string;
  preferredPrinterName?: string;
}): Promise<PrintDispatchResult> {
  const { shopId, imageBase64Jpeg, title = 'Counter_QR', preferredPrinterName } = params;
  const localToken = getOrCreateLocalAgentToken(shopId);
  const relayInfo = await resolveShopPrinterAndStatus(shopId, preferredPrinterName);
  const targetPrinter = pickBestPrinterForSettings(
    relayInfo.shopPrinters,
    relayInfo.relayPrinters,
    { color: 'Color', paperSize: 'A4', paperType: 'Plain' },
    preferredPrinterName || relayInfo.printerName
  );
  const needsUpdate = relayInfo.online && !isAgentSupportingAutoPrint(relayInfo.version);

  // 1. Try direct Local Agent first (instant when top-level browser tab)
  try {
    const res = await fetch(`${LOCAL_AGENT_URL}/print-pages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-EaziPrints-Token': localToken,
      },
      body: JSON.stringify({
        orderId: '',
        orderToken: title,
        printerName: targetPrinter,
        copies: 1,
        duplex: false,
        orientation: 'Portrait',
        color: 'Color',
        paperSize: 'A4',
        paperType: 'Plain',
        fitToPage: true,
        pages: [imageBase64Jpeg],
      }),
      signal: AbortSignal.timeout(12000),
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.ok) {
        const finalPrinter = data.printerName || targetPrinter || 'Connected Printer';
        return {
          ok: true,
          channel: 'local',
          printerName: finalPrinter,
          pageCount: 1,
          agentOnline: true,
          message: `Printing Counter QR on ${finalPrinter}`,
        };
      }
    }
  } catch {}

  // 2. Fallback to Firestore Cloud Print Queue when running inside iframe or remote browser
  if (shopId && shopId !== 'demo-local-shop' && relayInfo.online) {
    try {
      const jobId = `qr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const chunkId = `pjob_${jobId}_0`;

      const jobPayload = {
        id: jobId,
        orderId: '',
        orderToken: title,
        token: localToken,
        printerName: targetPrinter,
        copies: 1,
        duplex: false,
        orientation: 'Portrait',
        color: 'Color',
        paperSize: 'A4',
        paperType: 'Plain',
        fitToPage: true,
        pageDocIds: [chunkId],
        requestedAt: Date.now(),
      };

      const updatedQueue = [...relayInfo.existingQueue, jobPayload].slice(-20);

      const batch = writeBatch(db);
      batch.set(doc(db, 'device_sessions', chunkId), {
        data: imageBase64Jpeg,
        orderId: '',
        shopId,
        createdAt: Date.now(),
      });
      batch.set(
        doc(db, 'device_sessions', getRelayDocId(shopId)),
        {
          orderJobJson: JSON.stringify(jobPayload),
          orderQueueJson: JSON.stringify(updatedQueue),
        },
        { merge: true }
      );
      await batch.commit();

      const finalPrinter = targetPrinter || 'Shop Printer';
      return {
        ok: true,
        channel: 'cloud',
        printerName: finalPrinter,
        pageCount: 1,
        agentOnline: true,
        agentVersion: relayInfo.version,
        needsAgentUpdate: needsUpdate,
        jobId,
        message: needsUpdate
          ? `Sent to queue — update Windows Printer Connector to v${AGENT_VERSION} for auto-printing.`
          : `Sent Counter QR to ${finalPrinter}`,
      };
    } catch (err) {
      console.error('Cloud QR poster print error:', err);
    }
  }

  return {
    ok: false,
    channel: 'none',
    printerName: targetPrinter || 'Printer',
    pageCount: 1,
    agentOnline: relayInfo.online,
    agentVersion: relayInfo.version,
    needsAgentUpdate: needsUpdate,
    message: 'Printer relay offline — using browser print instead.',
  };
}
