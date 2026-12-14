// Universal Customer & Shop Print Dispatch Engine
// Renders PDFs, Images, ID Cards & Collages into exact print-ready pages (honoring Color/B&W,
// Orientation, Page Ranges, Fit-to-Page, Duplex & Copies) and dispatches silently to the
// connected physical printer via Local Bridge (127.0.0.1:17777) OR Firestore Cloud Sync.

import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { PrintOrder, PrintSettings } from '../types';
import {
  LOCAL_AGENT_URL,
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
  /offline|error|paper|jam|paused|stopped|cover|door|toner|ink|fault|crash|unavailable|service|bin full/i;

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

export function evaluateRelayPrinterReadiness(
  relayData: any | null | undefined,
  now: number = Date.now()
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
  const online = lastPing > 0 && now - lastPing < 90_000;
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

  let printers: any[] = [];
  if (typeof relayData.printersJson === 'string') {
    try {
      const parsed = JSON.parse(relayData.printersJson);
      if (Array.isArray(parsed)) printers = parsed;
    } catch {}
  }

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
  settings?: PrintSettings
): Promise<string> {
  const bitmapUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = bitmapUrl;
    });

    const isLandscape = settings?.orientation === 'Landscape';
    // True 300 DPI A4 canvas (2480 x 3508) for crisp photo, ID card, collage, and document prints
    const pageW = isLandscape ? 3508 : 2480;
    const pageH = isLandscape ? 2480 : 3508;
    const fit = settings?.fitToPage !== false;
    const margin = fit ? 90 : 0;

    const canvas = document.createElement('canvas');
    canvas.width = pageW;
    canvas.height = pageH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, pageW, pageH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const maxW = pageW - margin * 2;
    const maxH = pageH - margin * 2;
    const scale = Math.min(maxW / img.width, maxH / img.height);
    const drawW = img.width * scale;
    const drawH = img.height * scale;
    const drawX = (pageW - drawW) / 2;
    const drawY = (pageH - drawH) / 2;

    ctx.drawImage(img, drawX, drawY, drawW, drawH);

    if (settings?.color === 'Black & White') {
      applyGrayscaleToCanvas(ctx, pageW, pageH);
    }

    return canvasToCompactJpegBase64(canvas, 880_000);
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

async function renderPdfBufferToJpegPages(
  buffer: ArrayBuffer,
  settings?: PrintSettings
): Promise<string[]> {
  const pdfjsLib = await getPdfJsLib();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;
  const pageNums = parseSelectedPageNumbers(settings?.pages, pdf.numPages);
  const pagesOut: string[] = [];

  // Limit single dispatch to 40 pages to stay fast and lightweight
  const limitedPages = pageNums.slice(0, 40);
  const isBw = settings?.color === 'Black & White';

  for (const pageNum of limitedPages) {
    const page = await pdf.getPage(pageNum);
    const baseViewport = page.getViewport({ scale: 1 });
    // Target ~2200px width (~266 DPI on A4) for laser-sharp text, receipts, forms, and QR codes
    const targetScale = Math.min(3.7, Math.max(2.0, 2200 / Math.max(baseViewport.width, 1)));
    const viewport = page.getViewport({ scale: targetScale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    await page.render({ canvasContext: ctx, viewport, canvas } as any).promise;

    if (isBw) {
      applyGrayscaleToCanvas(ctx, canvas.width, canvas.height);
    }

    pagesOut.push(canvasToCompactJpegBase64(canvas, 880_000));
  }

  return pagesOut;
}

export async function renderPrintableFilesToPages(
  files: PrintableFileInput[]
): Promise<string[]> {
  const allPages: string[] = [];

  for (const item of files) {
    const mime = inferMimeType(item);
    let blob: Blob | null = item.file || null;
    if (!blob && item.fileUrl) {
      try {
        const res = await fetch(item.fileUrl);
        if (res.ok) blob = await res.blob();
      } catch (err) {
        console.warn('Could not fetch fileUrl for print rendering:', item.fileUrl, err);
      }
    }

    // Stateless serverless fallback: if /uploads disk file is no longer on this container, render from saved Firestore previewPages
    if (!blob && Array.isArray(item.previewPages) && item.previewPages.length > 0) {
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

async function resolveShopPrinterAndStatus(
  shopId: string,
  preferredPrinter?: string
): Promise<{ online: boolean; printerName: string; version?: string; existingQueue: any[] }> {
  if (!shopId) return { online: false, printerName: preferredPrinter || '', existingQueue: [] };
  try {
    const snap = await getDoc(doc(db, 'device_sessions', getRelayDocId(shopId)));
    if (snap.exists()) {
      const data = snap.data() as any;
      const lastPing = Number(data?.lastPing || 0);
      const online = lastPing > 0 && Date.now() - lastPing < 90_000;
      let printerName = preferredPrinter || '';
      if (!printerName && typeof data?.printersJson === 'string') {
        try {
          const arr = JSON.parse(data.printersJson);
          if (Array.isArray(arr) && arr.length > 0) {
            const ready = arr.find((p: any) => p?.isReady && p?.isDefault) || arr.find((p: any) => p?.isReady) || arr[0];
            printerName = ready?.name || '';
          }
        } catch {}
      }
      let existingQueue: any[] = [];
      if (typeof data?.orderQueueJson === 'string') {
        try {
          const parsedQ = JSON.parse(data.orderQueueJson);
          if (Array.isArray(parsedQ)) {
            const cutoff = Date.now() - 5 * 60_000;
            existingQueue = parsedQ.filter((q: any) => q && q.id && Number(q.requestedAt || 0) > cutoff).slice(-9);
          }
        } catch {}
      }
      return { online, printerName, version: data?.version, existingQueue };
    }
  } catch {}
  return { online: false, printerName: preferredPrinter || '', existingQueue: [] };
}

function isAgentSupportingAutoPrint(version?: string): boolean {
  if (!version) return false;
  const parts = String(version).split('.').map((n) => parseInt(n, 10) || 0);
  if (parts[0] > 4) return true;
  if (parts[0] === 4 && parts[1] >= 4) return true;
  return false;
}

const inFlightOrderDispatches = new Set<string>();

/**
 * Dispatches an order's files directly to the shop's connected physical printer.
 * Works from BOTH the Customer Review page AND the Shop Dashboard (including inside iframes!).
 * Uses deterministic jobId (`oj_<orderId>`) + Firestore guard so the same order never prints twice.
 */
export async function dispatchOrderToConnectedPrinter(params: {
  shopId: string;
  orderId: string;
  orderToken: string;
  files: PrintableFileInput[];
  primarySettings?: PrintSettings;
  preferredPrinterName?: string;
  forceReprint?: boolean;
}): Promise<PrintDispatchResult> {
  const { shopId, orderId, orderToken, files, primarySettings, preferredPrinterName, forceReprint = false } = params;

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
      if (existingData?.printJobDispatched || existingData?.autoPrinted) {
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
    const settings: PrintSettings = primarySettings || files[0]?.settings || {
      color: 'Black & White',
      paperSize: 'A4',
      paperType: 'Plain',
      orientation: 'Portrait',
      sides: 'Single',
      copies: 1,
      pages: 'All',
      fitToPage: true,
    };

    // 1. Render all files into crisp, settings-applied page images (honors B&W, Color, Orientation, Page Ranges, ID Cards, Collages)
    const pagesBase64: string[] = [];
    for (const f of files) {
      const rendered = await renderPrintableFilesToPages([f]);
      const perFileCopies = files.length > 1 ? Math.max(1, Math.min(20, Number(f.settings?.copies || 1))) : 1;
      for (let c = 0; c < perFileCopies; c++) {
        pagesBase64.push(...rendered);
      }
    }

    if (pagesBase64.length === 0) {
      return {
        ok: false,
        channel: 'none',
        printerName: preferredPrinterName || 'Printer',
        pageCount: 0,
        agentOnline: false,
        message: 'No printable pages could be prepared from the uploaded file.',
      };
    }

    const copiesForDriver = files.length === 1 ? Math.max(1, Math.min(50, Number(settings.copies || 1))) : 1;
    const localToken = getOrCreateLocalAgentToken(shopId);
    const relayInfo = await resolveShopPrinterAndStatus(shopId, preferredPrinterName);
    const targetPrinter = preferredPrinterName || relayInfo.printerName || '';
    const needsUpdate = relayInfo.online && !isAgentSupportingAutoPrint(relayInfo.version);

    // 2. Channel 1: Direct Local Agent (127.0.0.1:17777/print-pages — instant when top-level browser tab)
    try {
      const res = await fetch(`${LOCAL_AGENT_URL}/print-pages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-EaziPrints-Token': localToken,
        },
        body: JSON.stringify({
          orderId,
          orderToken,
          printerName: targetPrinter,
          copies: copiesForDriver,
          duplex: settings.sides === 'Double',
          orientation: settings.orientation || 'Portrait',
          color: settings.color || 'Black & White',
          fitToPage: settings.fitToPage !== false,
          pages: pagesBase64,
        }),
        signal: AbortSignal.timeout(12000),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.ok) {
          const finalPrinter = data.printerName || targetPrinter || 'Connected Printer';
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
            pageCount: pagesBase64.length,
            agentOnline: true,
            message: `Printing ${pagesBase64.length} page(s) on ${finalPrinter}`,
          };
        }
      }
    } catch {}

    // 3. Channel 2: Firestore Cloud Print Queue (works 100% inside preview iframes & from customer phones!)
    if (shopId && shopId !== 'demo-local-shop') {
      try {
        const cleanOrderId = String(orderId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
        const jobId =
          !forceReprint && cleanOrderId
            ? `oj_${cleanOrderId}`
            : `oj_${cleanOrderId || Date.now()}_r${Date.now().toString(36).slice(-4)}`;

        // Skip if the exact same order is already sitting in the active relay queue
        if (!forceReprint && relayInfo.existingQueue.some((q: any) => q?.orderId === orderId || q?.id === jobId)) {
          return {
            ok: true,
            channel: relayInfo.online ? 'cloud' : 'queued',
            printerName: targetPrinter || 'Shop Printer',
            pageCount: pagesBase64.length,
            agentOnline: relayInfo.online,
            jobId,
            message: `Already sent to ${targetPrinter || 'Shop Printer'}`,
          };
        }

        const pageDocIds: string[] = [];

        // Store each page as its own compact Firestore doc in parallel (auto-deleted by agent right after printing)
        await Promise.all(
          pagesBase64.map(async (b64, idx) => {
            const chunkId = `pjob_${jobId}_${idx}`;
            pageDocIds[idx] = chunkId;
            await setDoc(doc(db, 'device_sessions', chunkId), {
              data: b64,
              orderId,
              shopId,
              createdAt: Date.now(),
            });
          })
        );

        const jobPayload = {
          id: jobId,
          orderId,
          orderToken,
          token: localToken,
          printerName: targetPrinter,
          copies: copiesForDriver,
          duplex: settings.sides === 'Double',
          orientation: settings.orientation || 'Portrait',
          color: settings.color || 'Black & White',
          fitToPage: settings.fitToPage !== false,
          isReprint: forceReprint,
          pageDocIds,
          requestedAt: Date.now(),
        };

        const updatedQueue = [
          ...relayInfo.existingQueue.filter((q: any) => forceReprint || q?.orderId !== orderId),
          jobPayload,
        ].slice(-10);

        await setDoc(
          doc(db, 'device_sessions', getRelayDocId(shopId)),
          {
            orderJobJson: JSON.stringify(jobPayload),
            orderQueueJson: JSON.stringify(updatedQueue),
          },
          { merge: true }
        );

        await updateDoc(doc(db, 'orders', orderId), {
          printJobDispatched: true,
          printJobId: jobId,
          printJobQueuedAt: Date.now(),
          updatedAt: Date.now(),
        }).catch(() => {});

        const finalPrinter = targetPrinter || 'Shop Printer';
        return {
          ok: true,
          channel: relayInfo.online ? 'cloud' : 'queued',
          printerName: finalPrinter,
          pageCount: pagesBase64.length,
          agentOnline: relayInfo.online,
          agentVersion: relayInfo.version,
          needsAgentUpdate: needsUpdate,
          jobId,
          message: needsUpdate
            ? `Order queued — update Windows Printer Connector from v${relayInfo.version || 'old'} to v4.4.0 to enable auto-printing.`
            : relayInfo.online
            ? `Sent ${pagesBase64.length} page(s) to ${finalPrinter}`
            : 'Order queued — will print as soon as the shop printer is online.',
        };
      } catch (err: any) {
        console.error('Cloud print dispatch error:', err);
      }
    }

    return {
      ok: false,
      channel: 'none',
      printerName: targetPrinter || 'Printer',
      pageCount: pagesBase64.length,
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
 * Pre-renders an order's files into crisp printable page images and stages them
 * as `pjob_stg_<orderId>_<idx>` docs in Firestore BEFORE opening Razorpay Checkout.
 * Does NOT touch `orderJobJson` / `orderQueueJson`, so the printer CANNOT print until
 * payment is cryptographically verified. Guarantees printing succeeds even if the
 * customer's mobile browser reloads/closes during UPI app switching or on Vercel serverless.
 */
export async function stageOrderPrintPages(params: {
  shopId: string;
  orderId: string;
  files: PrintableFileInput[];
  primarySettings?: PrintSettings;
}): Promise<{ stagedPageDocIds: string[]; stagedCopiesForDriver: number }> {
  const { shopId, orderId, files, primarySettings } = params;
  const settings: PrintSettings = primarySettings || files[0]?.settings || {
    color: 'Black & White',
    paperSize: 'A4',
    paperType: 'Plain',
    orientation: 'Portrait',
    sides: 'Single',
    copies: 1,
    pages: 'All',
    fitToPage: true,
  };

  const stagedCopiesForDriver =
    files.length === 1 ? Math.max(1, Math.min(50, Number(settings.copies || 1))) : 1;

  if (!shopId || shopId === 'demo-local-shop' || !orderId) {
    return { stagedPageDocIds: [], stagedCopiesForDriver };
  }

  try {
    const pagesBase64: string[] = [];
    for (const f of files) {
      const rendered = await renderPrintableFilesToPages([f]);
      const perFileCopies = files.length > 1 ? Math.max(1, Math.min(20, Number(f.settings?.copies || 1))) : 1;
      for (let c = 0; c < perFileCopies; c++) {
        pagesBase64.push(...rendered);
      }
      if (pagesBase64.length >= 40) break;
    }

    const cappedPages = pagesBase64.slice(0, 40);
    if (cappedPages.length === 0) {
      return { stagedPageDocIds: [], stagedCopiesForDriver };
    }

    const cleanOrderId = orderId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
    const stagedPageDocIds: string[] = new Array(cappedPages.length);

    // Write page chunks in parallel batches of 6 to avoid mobile network congestion
    const BATCH_SIZE = 6;
    for (let start = 0; start < cappedPages.length; start += BATCH_SIZE) {
      const slice = cappedPages.slice(start, start + BATCH_SIZE);
      await Promise.all(
        slice.map(async (b64, offset) => {
          const idx = start + offset;
          const chunkId = `pjob_stg_${cleanOrderId}_${idx}`;
          stagedPageDocIds[idx] = chunkId;
          await setDoc(doc(db, 'device_sessions', chunkId), {
            data: b64,
            orderId,
            shopId,
            staged: true,
            createdAt: Date.now(),
          });
        })
      );
    }

    return { stagedPageDocIds, stagedCopiesForDriver };
  } catch (err) {
    console.warn('Pre-staging print pages failed (non-fatal):', err);
    return { stagedPageDocIds: [], stagedCopiesForDriver };
  }
}

/**
 * Helper for ShopDashboard & payment recovery to print an existing Firestore PrintOrder directly.
 * Uses pre-staged Firestore page docs when available for instant, serverless-safe printing.
 */
export async function dispatchExistingOrderToPrinter(
  order: PrintOrder,
  shopId: string,
  preferredPrinterName?: string,
  forceReprint = false
): Promise<PrintDispatchResult> {
  if (!forceReprint && order.id) {
    if (inFlightOrderDispatches.has(order.id) || (order as any).printJobDispatched || order.autoPrinted) {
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
      if (freshData?.printJobDispatched || freshData?.autoPrinted) {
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

  const stagedIds: string[] = Array.isArray((order as any).stagedPageDocIds)
    ? (order as any).stagedPageDocIds.filter(
        (id: unknown): id is string => typeof id === 'string' && id.startsWith('pjob_')
      )
    : [];

  // Fast-path: Order already has pre-staged full-res printable pages in Firestore
  if (!forceReprint && stagedIds.length > 0 && order.id && shopId && shopId !== 'demo-local-shop') {
    inFlightOrderDispatches.add(order.id);
    try {
      const settings: PrintSettings = order.settings || order.files?.[0]?.settings || {
        color: 'Black & White',
        paperSize: 'A4',
        paperType: 'Plain',
        orientation: 'Portrait',
        sides: 'Single',
        copies: 1,
        pages: 'All',
        fitToPage: true,
      };
      const copiesForDriver = Math.max(
        1,
        Math.min(50, Number((order as any).stagedCopiesForDriver || settings.copies || 1))
      );
      const localToken = getOrCreateLocalAgentToken(shopId);
      const relayInfo = await resolveShopPrinterAndStatus(shopId, preferredPrinterName);
      const targetPrinter = preferredPrinterName || relayInfo.printerName || '';
      const needsUpdate = relayInfo.online && !isAgentSupportingAutoPrint(relayInfo.version);

      const cleanOrderId = String(order.id).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
      const jobId = `oj_${cleanOrderId}`;

      if (relayInfo.existingQueue.some((q: any) => q?.orderId === order.id || q?.id === jobId)) {
        return {
          ok: true,
          channel: relayInfo.online ? 'cloud' : 'queued',
          printerName: targetPrinter || 'Shop Printer',
          pageCount: stagedIds.length,
          agentOnline: relayInfo.online,
          jobId,
          message: `Already sent to ${targetPrinter || 'Shop Printer'}`,
        };
      }

      const jobPayload = {
        id: jobId,
        orderId: order.id,
        orderToken: order.token,
        token: localToken,
        printerName: targetPrinter,
        copies: copiesForDriver,
        duplex: settings.sides === 'Double',
        orientation: settings.orientation || 'Portrait',
        color: settings.color || 'Black & White',
        fitToPage: settings.fitToPage !== false,
        pageDocIds: stagedIds,
        requestedAt: Date.now(),
      };

      const updatedQueue = [...relayInfo.existingQueue.filter((q: any) => q?.orderId !== order.id), jobPayload].slice(-10);

      await setDoc(
        doc(db, 'device_sessions', getRelayDocId(shopId)),
        {
          orderJobJson: JSON.stringify(jobPayload),
          orderQueueJson: JSON.stringify(updatedQueue),
        },
        { merge: true }
      );

      await updateDoc(doc(db, 'orders', order.id), {
        printJobDispatched: true,
        printJobId: jobId,
        printJobQueuedAt: Date.now(),
        updatedAt: Date.now(),
      }).catch(() => {});

      const finalPrinter = targetPrinter || 'Shop Printer';
      return {
        ok: true,
        channel: relayInfo.online ? 'cloud' : 'queued',
        printerName: finalPrinter,
        pageCount: stagedIds.length,
        agentOnline: relayInfo.online,
        agentVersion: relayInfo.version,
        needsAgentUpdate: needsUpdate,
        jobId,
        message: needsUpdate
          ? `Order queued — update Windows Printer Connector from v${relayInfo.version || 'old'} to v4.4.0 to enable auto-printing.`
          : relayInfo.online
          ? `Sent ${stagedIds.length} page(s) to ${finalPrinter}`
          : 'Order queued — will print as soon as the shop printer is online.',
      };
    } catch (stagedErr) {
      console.warn('Staged print dispatch fallback to file render:', stagedErr);
    } finally {
      setTimeout(() => inFlightOrderDispatches.delete(order.id!), 30_000);
    }
  }

  const inputs: PrintableFileInput[] = (order.files || [])
    .filter((f: any) => Boolean(f?.fileUrl) || (Array.isArray(f?.previewPages) && f.previewPages.length > 0))
    .map((f: any) => ({
      fileUrl: f.fileUrl,
      fileName: f.fileName,
      fileType: f.fileType,
      previewPages: Array.isArray(f.previewPages) ? f.previewPages : undefined,
      settings: f.settings || order.settings,
    }));

  // Fallback to server-compiled PDF if direct fileUrls & previews are absent
  if (inputs.length === 0 && order.id) {
    inputs.push({
      fileUrl: `/api/companion/download-pdf/${order.id}`,
      fileName: `Order_${order.token}.pdf`,
      fileType: 'application/pdf',
      settings: order.settings,
    });
  }

  return dispatchOrderToConnectedPrinter({
    shopId,
    orderId: order.id!,
    orderToken: order.token,
    files: inputs,
    primarySettings: order.settings,
    preferredPrinterName,
    forceReprint,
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
  const targetPrinter = preferredPrinterName || relayInfo.printerName || '';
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

      await setDoc(doc(db, 'device_sessions', chunkId), {
        data: imageBase64Jpeg,
        orderId: '',
        shopId,
        createdAt: Date.now(),
      });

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
        fitToPage: true,
        pageDocIds: [chunkId],
        requestedAt: Date.now(),
      };

      const updatedQueue = [...relayInfo.existingQueue, jobPayload].slice(-10);

      await setDoc(
        doc(db, 'device_sessions', getRelayDocId(shopId)),
        {
          orderJobJson: JSON.stringify(jobPayload),
          orderQueueJson: JSON.stringify(updatedQueue),
        },
        { merge: true }
      );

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
          ? `Sent to queue — update Windows Printer Connector to v4.4.0 for auto-printing.`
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

