import React, { useEffect, useRef, useState } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import { X, Printer, Download, Copy, Check, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { printPosterImageToPrinter } from '../utils/printDispatch';

interface CounterQRPosterModalProps {
  isOpen: boolean;
  onClose: () => void;
  shopId: string;
  shopName: string;
  shopCity?: string;
  shopAddress?: string;
  connectedPrinterName?: string;
  isPrinterOnline?: boolean;
}

const POSTER_W = 1240;
const POSTER_H = 1754;

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawEaziBrandIcon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  bgFill: string,
  fgFill: string
) {
  ctx.save();
  // Rounded square container
  drawRoundedRect(ctx, x, y, size, size, size * 0.24);
  ctx.fillStyle = bgFill;
  ctx.fill();

  // Minimalist crisp printer + printed sheet mark inside
  const pad = size * 0.22;
  const inner = size - pad * 2;
  const ix = x + pad;
  const iy = y + pad;

  ctx.fillStyle = fgFill;
  ctx.strokeStyle = fgFill;

  // Top paper tray
  drawRoundedRect(ctx, ix + inner * 0.18, iy, inner * 0.64, inner * 0.28, size * 0.04);
  ctx.fill();

  // Printer body
  drawRoundedRect(ctx, ix, iy + inner * 0.26, inner, inner * 0.44, size * 0.08);
  ctx.fill();

  // Bottom output sheet (knockout slot + crisp lines)
  drawRoundedRect(ctx, ix + inner * 0.18, iy + inner * 0.56, inner * 0.64, inner * 0.44, size * 0.04);
  ctx.fillStyle = bgFill;
  ctx.fill();

  drawRoundedRect(ctx, ix + inner * 0.23, iy + inner * 0.61, inner * 0.54, inner * 0.34, size * 0.03);
  ctx.fillStyle = fgFill;
  ctx.fill();

  // Subtle status dot on printer body
  ctx.beginPath();
  ctx.arc(ix + inner * 0.82, iy + inner * 0.42, size * 0.035, 0, Math.PI * 2);
  ctx.fillStyle = bgFill;
  ctx.fill();

  ctx.restore();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

function printDataUrlViaIframe(dataUrl: string, title: string) {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!doc) {
    try { document.body.removeChild(iframe); } catch {}
    return;
  }

  doc.open();
  doc.write(`<!doctype html>
<html>
<head>
  <title>${title.replace(/[<>&"]/g, '')}</title>
  <style>
    @page { size: A4 portrait; margin: 0; }
    html, body { margin: 0; padding: 0; width: 100%; height: 100%; background: #fff; display: flex; align-items: center; justify-content: center; }
    img { width: 100%; height: 100%; object-fit: contain; display: block; }
  </style>
</head>
<body>
  <img id="poster" src="${dataUrl}" />
  <script>
    const img = document.getElementById('poster');
    img.onload = function() {
      setTimeout(function() {
        window.focus();
        window.print();
      }, 150);
    };
  </script>
</body>
</html>`);
  doc.close();

  setTimeout(() => {
    try { document.body.removeChild(iframe); } catch {}
  }, 60000);
}

export const CounterQRPosterModal: React.FC<CounterQRPosterModalProps> = React.memo(({
  isOpen,
  onClose,
  shopId,
  shopName,
  shopCity,
  connectedPrinterName,
  isPrinterOnline,
}) => {
  const qrWrapperRef = useRef<HTMLDivElement>(null);
  const posterCanvasRef = useRef<HTMLCanvasElement>(null);
  const [posterPreviewUrl, setPosterPreviewUrl] = useState<string>('');
  const [isPrinting, setIsPrinting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [stablePrinterName, setStablePrinterName] = useState<string>(connectedPrinterName || '');
  const [stablePrinterOnline, setStablePrinterOnline] = useState<boolean>(Boolean(isPrinterOnline));

  useEffect(() => {
    if (!isOpen) {
      setStablePrinterName(connectedPrinterName || '');
      setStablePrinterOnline(Boolean(isPrinterOnline));
      return;
    }
    if (connectedPrinterName) {
      setStablePrinterName(connectedPrinterName);
    }
    if (isPrinterOnline) {
      setStablePrinterOnline(true);
    } else if (!connectedPrinterName) {
      setStablePrinterOnline(false);
    } else {
      const t = window.setTimeout(() => setStablePrinterOnline(false), 15000);
      return () => window.clearTimeout(t);
    }
  }, [isOpen, connectedPrinterName, isPrinterOnline]);

  const uploadUrl = `${window.location.origin}/shop/${shopId}/upload`;
  const shortShopCode = shopId.slice(0, 6).toUpperCase();

  useEffect(() => {
    if (!isOpen) return;

    const timer = window.setTimeout(() => {
      const qrCanvas = qrWrapperRef.current?.querySelector('canvas');
      const canvas = posterCanvasRef.current;
      if (!qrCanvas || !canvas) return;

      canvas.width = POSTER_W;
      canvas.height = POSTER_H;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // 1. Crisp paper white background
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, POSTER_W, POSTER_H);

      // Outer safe-margin poster card frame
      const cardX = 68;
      const cardY = 64;
      const cardW = POSTER_W - cardX * 2;
      const cardH = POSTER_H - cardY * 2;

      ctx.save();
      drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 42);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#E2E8F0';
      ctx.stroke();

      // Clip top accent ribbon cleanly inside card corners
      ctx.clip();
      const accentGrad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY);
      accentGrad.addColorStop(0, '#4338CA');
      accentGrad.addColorStop(0.55, '#4F46E5');
      accentGrad.addColorStop(1, '#6366F1');
      ctx.fillStyle = accentGrad;
      ctx.fillRect(cardX, cardY, cardW, 18);
      ctx.restore();

      // 2. Top Brand Identity Header
      const headerY = cardY + 64;
      drawEaziBrandIcon(ctx, cardX + 56, headerY, 68, '#4F46E5', '#FFFFFF');

      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = '#0F172A';
      ctx.font = '800 38px Inter, system-ui, -apple-system, Segoe UI, sans-serif';
      ctx.fillText('EaziPrints', cardX + 142, headerY + 34);

      ctx.fillStyle = '#64748B';
      ctx.font = '600 18px Inter, system-ui, -apple-system, Segoe UI, sans-serif';
      ctx.fillText('INSTANT COUNTER PRINTING', cardX + 143, headerY + 60);

      // Right minimal badge: NO APP NEEDED
      const badgeW = 228;
      const badgeH = 48;
      const badgeX = cardX + cardW - 56 - badgeW;
      const badgeY = headerY + 10;
      drawRoundedRect(ctx, badgeX, badgeY, badgeW, badgeH, 24);
      ctx.fillStyle = '#EEF2FF';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#C7D2FE';
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.fillStyle = '#4338CA';
      ctx.font = '700 19px Inter, system-ui, -apple-system, Segoe UI, sans-serif';
      ctx.fillText('NO APP NEEDED', badgeX + badgeW / 2, badgeY + 31);

      // Hairline divider
      ctx.beginPath();
      ctx.moveTo(cardX + 56, headerY + 102);
      ctx.lineTo(cardX + cardW - 56, headerY + 102);
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#F1F5F9';
      ctx.stroke();

      // 3. Shop Identity & Scan Headline
      const centerX = POSTER_W / 2;
      ctx.textAlign = 'center';

      ctx.fillStyle = '#4F46E5';
      ctx.font = '800 24px Inter, system-ui, -apple-system, Segoe UI, sans-serif';
      ctx.fillText('SCAN TO PRINT FROM YOUR PHONE', centerX, headerY + 168);

      const cleanName = (shopName || 'Partner Print Shop').trim();
      let titleSize = 58;
      ctx.font = `800 ${titleSize}px Inter, system-ui, -apple-system, Segoe UI, sans-serif`;
      if (ctx.measureText(cleanName).width > cardW - 140) {
        titleSize = 48;
        ctx.font = `800 ${titleSize}px Inter, system-ui, -apple-system, Segoe UI, sans-serif`;
      }
      const nameLines = wrapTextLines(ctx, cleanName, cardW - 140, 2);
      ctx.fillStyle = '#0F172A';
      let currentY = headerY + 236;
      nameLines.forEach((line, idx) => {
        ctx.fillText(line, centerX, currentY + idx * (titleSize + 10));
      });
      currentY += (nameLines.length - 1) * (titleSize + 10);

      const cleanCity = (shopCity || '').trim();
      if (cleanCity) {
        ctx.fillStyle = '#64748B';
        ctx.font = '600 24px Inter, system-ui, -apple-system, Segoe UI, sans-serif';
        const cityLine = wrapTextLines(ctx, cleanCity, cardW - 220, 1)[0] || '';
        if (cityLine) {
          ctx.fillText(cityLine, centerX, currentY + 42);
          currentY += 44;
        }
      }

      // 4. Centerpiece Framed QR Pedestal
      const pedestalW = 760;
      const pedestalH = 770;
      const pedestalX = (POSTER_W - pedestalW) / 2;
      const pedestalY = Math.max(currentY + 42, 470);

      drawRoundedRect(ctx, pedestalX, pedestalY, pedestalW, pedestalH, 44);
      ctx.fillStyle = '#F8FAFC';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#E2E8F0';
      ctx.stroke();

      // White QR inner frame
      const qrBoxSize = 620;
      const qrBoxX = (POSTER_W - qrBoxSize) / 2;
      const qrBoxY = pedestalY + 46;

      ctx.save();
      ctx.shadowColor = 'rgba(15, 23, 42, 0.08)';
      ctx.shadowBlur = 28;
      ctx.shadowOffsetY = 10;
      drawRoundedRect(ctx, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 32);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.restore();

      drawRoundedRect(ctx, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 32);
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#E2E8F0';
      ctx.stroke();

      // Viewfinder corner brackets in Indigo
      const brLen = 46;
      const brPad = 24;
      ctx.save();
      ctx.strokeStyle = '#4F46E5';
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Top-left
      ctx.beginPath();
      ctx.moveTo(qrBoxX + brPad, qrBoxY + brPad + brLen);
      ctx.lineTo(qrBoxX + brPad, qrBoxY + brPad);
      ctx.lineTo(qrBoxX + brPad + brLen, qrBoxY + brPad);
      ctx.stroke();
      // Top-right
      ctx.beginPath();
      ctx.moveTo(qrBoxX + qrBoxSize - brPad - brLen, qrBoxY + brPad);
      ctx.lineTo(qrBoxX + qrBoxSize - brPad, qrBoxY + brPad);
      ctx.lineTo(qrBoxX + qrBoxSize - brPad, qrBoxY + brPad + brLen);
      ctx.stroke();
      // Bottom-left
      ctx.beginPath();
      ctx.moveTo(qrBoxX + brPad, qrBoxY + qrBoxSize - brPad - brLen);
      ctx.lineTo(qrBoxX + brPad, qrBoxY + qrBoxSize - brPad);
      ctx.lineTo(qrBoxX + brPad + brLen, qrBoxY + qrBoxSize - brPad);
      ctx.stroke();
      // Bottom-right
      ctx.beginPath();
      ctx.moveTo(qrBoxX + qrBoxSize - brPad - brLen, qrBoxY + qrBoxSize - brPad);
      ctx.lineTo(qrBoxX + qrBoxSize - brPad, qrBoxY + qrBoxSize - brPad);
      ctx.lineTo(qrBoxX + qrBoxSize - brPad, qrBoxY + qrBoxSize - brPad - brLen);
      ctx.stroke();
      ctx.restore();

      // Draw crisp QR Code
      const qrDrawSize = 516;
      const qrDrawX = (POSTER_W - qrDrawSize) / 2;
      const qrDrawY = qrBoxY + (qrBoxSize - qrDrawSize) / 2;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(qrCanvas, qrDrawX, qrDrawY, qrDrawSize, qrDrawSize);
      ctx.imageSmoothingEnabled = true;

      // Centered Brand Seal inside QR (safe within Level H 30% error recovery)
      const sealSize = 98;
      const sealX = centerX - sealSize / 2;
      const sealY = qrBoxY + qrBoxSize / 2 - sealSize / 2;
      drawRoundedRect(ctx, sealX - 10, sealY - 10, sealSize + 20, sealSize + 20, 26);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      drawEaziBrandIcon(ctx, sealX, sealY, sealSize, '#4F46E5', '#FFFFFF');

      // Subtle viewfinder hint below QR
      ctx.textAlign = 'center';
      ctx.fillStyle = '#334155';
      ctx.font = '700 24px Inter, system-ui, -apple-system, Segoe UI, sans-serif';
      ctx.fillText('Point your phone camera here', centerX, qrBoxY + qrBoxSize + 64);

      // 5. Minimal 3-Step Usage Strip (short, clear words)
      const stepsY = pedestalY + pedestalH + 74;
      const steps = [
        { num: '1', title: 'Scan QR', sub: 'Open phone camera' },
        { num: '2', title: 'Upload Files', sub: 'PDF, photos & docs' },
        { num: '3', title: 'Collect Prints', sub: 'Ready at counter' },
      ];

      const colAreaW = cardW - 112;
      const colW = colAreaW / 3;
      const colStartX = cardX + 56;

      // Subtle connecting line behind step circles
      ctx.beginPath();
      ctx.moveTo(colStartX + colW / 2, stepsY);
      ctx.lineTo(colStartX + colW * 2.5, stepsY);
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#E2E8F0';
      ctx.stroke();

      steps.forEach((step, idx) => {
        const sx = colStartX + colW * idx + colW / 2;
        // White halo + Indigo number circle
        ctx.beginPath();
        ctx.arc(sx, stepsY, 30, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();

        ctx.beginPath();
        ctx.arc(sx, stepsY, 24, 0, Math.PI * 2);
        ctx.fillStyle = '#4F46E5';
        ctx.fill();

        ctx.textAlign = 'center';
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '800 24px Inter, system-ui, -apple-system, Segoe UI, sans-serif';
        ctx.fillText(step.num, sx, stepsY + 8);

        ctx.fillStyle = '#0F172A';
        ctx.font = '700 24px Inter, system-ui, -apple-system, Segoe UI, sans-serif';
        ctx.fillText(step.title, sx, stepsY + 62);

        ctx.fillStyle = '#64748B';
        ctx.font = '500 20px Inter, system-ui, -apple-system, Segoe UI, sans-serif';
        ctx.fillText(step.sub, sx, stepsY + 92);
      });

      // 6. Minimal Brand Ad Footer
      const footerH = 128;
      const footerW = cardW - 112;
      const footerX = cardX + 56;
      const footerY = cardY + cardH - footerH - 48;

      drawRoundedRect(ctx, footerX, footerY, footerW, footerH, 26);
      ctx.fillStyle = '#0F172A';
      ctx.fill();

      drawEaziBrandIcon(ctx, footerX + 30, footerY + 32, 64, '#4F46E5', '#FFFFFF');

      ctx.textAlign = 'left';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 26px Inter, system-ui, -apple-system, Segoe UI, sans-serif';
      ctx.fillText('Powered by EaziPrints', footerX + 114, footerY + 58);

      ctx.fillStyle = '#94A3B8';
      ctx.font = '500 19px Inter, system-ui, -apple-system, Segoe UI, sans-serif';
      ctx.fillText('No WhatsApp · No Email · Private & Auto-Deleted', footerX + 114, footerY + 90);

      // Right minimal Shop ID badge
      const codeW = 174;
      const codeH = 48;
      const codeX = footerX + footerW - codeW - 30;
      const codeY = footerY + (footerH - codeH) / 2;
      drawRoundedRect(ctx, codeX, codeY, codeW, codeH, 14);
      ctx.fillStyle = '#1E293B';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#334155';
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.fillStyle = '#E2E8F0';
      ctx.font = '700 20px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText(`ID #${shortShopCode}`, codeX + codeW / 2, codeY + 31);

      setPosterPreviewUrl(canvas.toDataURL('image/png'));
    }, 60);

    return () => window.clearTimeout(timer);
  }, [isOpen, shopId, shopName, shopCity, shortShopCode]);

  if (!isOpen) return null;

  const handlePrintNow = async () => {
    const canvas = posterCanvasRef.current;
    if (!canvas) return;
    setIsPrinting(true);
    try {
      const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.92);
      const jpegBase64 = jpegDataUrl.split(',')[1] || '';

      if (stablePrinterOnline && jpegBase64) {
        const result = await printPosterImageToPrinter({
          shopId,
          imageBase64Jpeg: jpegBase64,
          title: `QR_${shortShopCode}`,
          preferredPrinterName: stablePrinterName || connectedPrinterName,
        });
        if (result.ok) {
          toast.success(result.message);
          setIsPrinting(false);
          return;
        }
      }

      // Clean full-page browser print fallback
      printDataUrlViaIframe(posterPreviewUrl || jpegDataUrl, `${shopName} Counter QR`);
    } catch {
      toast.error('Could not print Counter QR');
    } finally {
      setIsPrinting(false);
    }
  };

  const handleDownloadPng = () => {
    const canvas = posterCanvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `${(shopName || 'EaziPrints').replace(/[^a-z0-9]/gi, '_')}_Counter_QR.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    toast.success('Counter QR image saved');
  };

  const handleCopyLink = () => {
    navigator.clipboard.writeText(uploadUrl);
    setCopied(true);
    toast.success('Upload link copied');
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/65">
      {/* Hidden offscreen QR + High-Res Print Master Canvas */}
      <div ref={qrWrapperRef} className="hidden">
        <QRCodeCanvas
          value={uploadUrl}
          size={580}
          level="H"
          marginSize={1}
          fgColor="#0F172A"
          bgColor="#FFFFFF"
        />
      </div>
      <canvas ref={posterCanvasRef} className="hidden" />

      <div className="bg-white w-[440px] max-w-[95vw] max-h-[92vh] rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
        {/* Clean Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
          <div>
            <h3 className="font-bold text-slate-900 text-sm">Counter QR Standee</h3>
            <p className="text-[11px] text-slate-500">Print & place on your shop counter</p>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 p-1.5 rounded-lg hover:bg-slate-100 transition cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Crisp Live Poster Preview */}
        <div className="p-4 bg-slate-50 flex-1 overflow-y-auto flex items-center justify-center">
          {posterPreviewUrl ? (
            <img
              src={posterPreviewUrl}
              alt={`${shopName} Counter QR Standee`}
              className="w-full max-w-[330px] rounded-xl shadow-md border border-slate-200 bg-white"
            />
          ) : (
            <div className="w-[300px] aspect-[1240/1754] rounded-xl bg-white border border-slate-200 flex items-center justify-center">
              <Loader2 className="w-5 h-5 text-indigo-600 animate-spin" />
            </div>
          )}
        </div>

        {/* Clean Action Footer */}
        <div className="p-4 bg-white border-t border-slate-100 space-y-2.5">
          <button
            onClick={handlePrintNow}
            disabled={isPrinting || !posterPreviewUrl}
            className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer shadow-xs disabled:opacity-50"
          >
            {isPrinting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Printer className="w-4 h-4" />
            )}
            <span className="truncate">
              {isPrinting
                ? 'Sending to Printer...'
                : stablePrinterOnline && stablePrinterName
                ? `Print on ${stablePrinterName}`
                : 'Print Counter QR'}
            </span>
          </button>

          <div className="grid grid-cols-3 gap-2">
            <button
              onClick={() => posterPreviewUrl && printDataUrlViaIframe(posterPreviewUrl, `${shopName} Counter QR`)}
              disabled={!posterPreviewUrl}
              className="py-2 px-2.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold transition flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5 text-slate-500" />
              <span>Browser</span>
            </button>

            <button
              onClick={handleDownloadPng}
              disabled={!posterPreviewUrl}
              className="py-2 px-2.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold transition flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-slate-500" />
              <span>Save PNG</span>
            </button>

            <button
              onClick={handleCopyLink}
              className="py-2 px-2.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold transition flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-slate-500" />
              )}
              <span>{copied ? 'Copied' : 'Copy Link'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
});
