import React, { useState, useRef, useEffect } from 'react';
import { PDFDocument } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  ArrowLeft,
  UploadCloud,
  Download,
  Loader2,
  X,
  FileText,
  Sliders,
  CheckCircle2,
  RefreshCw,
  AlertCircle,
  Minimize2,
} from 'lucide-react';
import toast from 'react-hot-toast';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function canvasToJpegBytes(canvas: HTMLCanvasElement, quality: number): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      async (blob) => {
        if (!blob) {
          reject(new Error('Failed to encode page image'));
          return;
        }
        const buf = await blob.arrayBuffer();
        resolve(new Uint8Array(buf));
      },
      'image/jpeg',
      Math.max(0.08, Math.min(0.95, quality))
    );
  });
}

async function renderPdfPageToCanvas(
  pdfProxy: pdfjsLib.PDFDocumentProxy,
  pageNum: number,
  scale: number
): Promise<{ canvas: HTMLCanvasElement; origWidth: number; origHeight: number }> {
  const page = await pdfProxy.getPage(pageNum);
  const baseViewport = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));

  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  // Fill pure white background so transparent PDF pages never render black in JPEG
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({
    canvasContext: ctx,
    viewport,
    canvas,
  } as any).promise;

  return {
    canvas,
    origWidth: baseViewport.width,
    origHeight: baseViewport.height,
  };
}

function getInitialScaleForBudget(budgetPerPageBytes: number): number {
  const kb = budgetPerPageBytes / 1024;
  if (kb >= 300) return 1.75;
  if (kb >= 160) return 1.5;
  if (kb >= 90) return 1.25;
  if (kb >= 45) return 1.0;
  if (kb >= 22) return 0.78;
  return 0.58;
}

export function CompressPDFTool({ onBack }: { onBack: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [pageCount, setPageCount] = useState<number>(0);
  const [targetMB, setTargetMB] = useState<string>('1');
  const [mode, setMode] = useState<'target' | 'lossless'>('target');
  const [outputName, setOutputName] = useState<string>('compressed_document');

  const [isCompressing, setIsCompressing] = useState<boolean>(false);
  const [progressText, setProgressText] = useState<string>('');
  const [progressPct, setProgressPct] = useState<number>(0);

  const [compressedBlob, setCompressedBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Clean up object URLs on unmount or change
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const updatePreviewUrl = (blob: Blob | null) => {
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return blob ? URL.createObjectURL(blob) : null;
    });
  };

  const handleFileSelect = async (selected: File | null) => {
    if (!selected) return;
    if (selected.type !== 'application/pdf' && !selected.name.toLowerCase().endsWith('.pdf')) {
      toast.error('Please upload a valid PDF file.');
      return;
    }

    setFile(selected);
    setCompressedBlob(null);
    setNote(null);
    setProgressText('');
    setProgressPct(0);

    const baseName = selected.name.replace(/\.pdf$/i, '');
    setOutputName(`${baseName}_compressed`);
    updatePreviewUrl(selected);

    // Suggest a sensible default target MB (~50% of original, rounded nicely)
    const sizeMB = selected.size / (1024 * 1024);
    let suggested = 1;
    if (sizeMB <= 0.3) suggested = Math.max(0.05, Number((sizeMB * 0.6).toFixed(2)));
    else if (sizeMB <= 1) suggested = Number((sizeMB * 0.5).toFixed(2));
    else if (sizeMB <= 3) suggested = 1;
    else if (sizeMB <= 6) suggested = 2;
    else suggested = Number(Math.max(1, Math.round(sizeMB * 0.4)).toFixed(1));
    setTargetMB(String(suggested));

    // Read page count quickly
    try {
      const buf = await selected.arrayBuffer();
      const doc = await PDFDocument.load(buf, { ignoreEncryption: true });
      setPageCount(doc.getPageCount());
    } catch {
      setPageCount(0);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0] || null;
    if (selected) handleFileSelect(selected);
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const dropped = e.dataTransfer.files?.[0] || null;
    if (dropped) handleFileSelect(dropped);
  };

  const runLosslessOptimization = async (fileBuffer: ArrayBuffer): Promise<Uint8Array> => {
    const srcDoc = await PDFDocument.load(fileBuffer, { ignoreEncryption: true });
    const cleanDoc = await PDFDocument.create();
    const indices = srcDoc.getPageIndices();
    const copied = await cleanDoc.copyPages(srcDoc, indices);
    copied.forEach((p) => cleanDoc.addPage(p));
    cleanDoc.setTitle('');
    cleanDoc.setAuthor('');
    cleanDoc.setSubject('');
    cleanDoc.setKeywords([]);
    cleanDoc.setProducer('EaziPrints');
    cleanDoc.setCreator('');
    return cleanDoc.save({ useObjectStreams: true, addDefaultPage: false });
  };

  const buildRasterizedPdf = async (
    pdfProxy: pdfjsLib.PDFDocumentProxy,
    scale: number,
    quality: number,
    budgetPerPage: number,
    passLabel: string
  ): Promise<Uint8Array> => {
    const numPages = pdfProxy.numPages;
    const outPdf = await PDFDocument.create();

    for (let i = 1; i <= numPages; i++) {
      setProgressText(`${passLabel} — Page ${i} of ${numPages}...`);
      setProgressPct(Math.round(25 + (i / numPages) * 65));

      const { canvas, origWidth, origHeight } = await renderPdfPageToCanvas(pdfProxy, i, scale);
      let jpgBytes = await canvasToJpegBytes(canvas, quality);

      // If an individual page is unusually heavy (> 1.45x page budget), step down quality locally
      if (jpgBytes.length > budgetPerPage * 1.45 && quality > 0.2) {
        const lowerQ = Math.max(0.14, quality * Math.sqrt(budgetPerPage / jpgBytes.length));
        const smallerBytes = await canvasToJpegBytes(canvas, lowerQ);
        if (smallerBytes.length < jpgBytes.length) {
          jpgBytes = smallerBytes;
        }
      }

      // Free canvas GPU/RAM immediately
      canvas.width = 0;
      canvas.height = 0;

      const jpgImage = await outPdf.embedJpg(jpgBytes);
      const page = outPdf.addPage([origWidth, origHeight]);
      page.drawImage(jpgImage, {
        x: 0,
        y: 0,
        width: origWidth,
        height: origHeight,
      });
    }

    setProgressText('Finalizing compressed PDF...');
    setProgressPct(95);
    return outPdf.save({ useObjectStreams: true, addDefaultPage: false });
  };

  const handleCompress = async () => {
    if (!file) return;

    const parsedMB = parseFloat(targetMB);
    if (mode === 'target' && (!Number.isFinite(parsedMB) || parsedMB <= 0)) {
      toast.error('Please enter a valid target size in MB (e.g., 0.5, 1, 2).');
      return;
    }

    const targetBytes = Math.max(25 * 1024, Math.round(parsedMB * 1024 * 1024));
    setIsCompressing(true);
    setCompressedBlob(null);
    setNote(null);
    setProgressPct(5);
    setProgressText('Reading PDF structure...');

    try {
      const rawBuffer = await file.arrayBuffer();

      // Step 1: Always attempt fast lossless structural cleanup first
      let bestBytes: Uint8Array = new Uint8Array(rawBuffer);
      try {
        setProgressText('Optimizing PDF object streams...');
        const losslessBytes = await runLosslessOptimization(rawBuffer);
        if (losslessBytes.length < bestBytes.length) {
          bestBytes = losslessBytes;
        }
      } catch (losslessErr) {
        console.warn('Lossless pass skipped:', losslessErr);
      }

      if (mode === 'lossless') {
        const blob = new Blob([bestBytes], { type: 'application/pdf' });
        setCompressedBlob(blob);
        updatePreviewUrl(blob);
        setProgressPct(100);
        if (blob.size >= file.size) {
          setNote('This PDF is already losslessly optimized. Switch to "Target Size (MB)" mode to shrink it further.');
        }
        toast.success('Lossless PDF optimization complete!');
        return;
      }

      // If lossless cleanup already fits under the user's target MB, return immediately!
      if (bestBytes.length <= targetBytes) {
        const blob = new Blob([bestBytes], { type: 'application/pdf' });
        setCompressedBlob(blob);
        updatePreviewUrl(blob);
        setProgressPct(100);
        setNote('Target size achieved losslessly with sharp vector text preserved.');
        toast.success(`Compressed to ${formatBytes(blob.size)}!`);
        return;
      }

      // Step 2: Adaptive page compression via pdf.js to hit the requested target MB
      setProgressPct(12);
      setProgressText('Analyzing pages for target size...');

      const loadingTask = pdfjsLib.getDocument({
        data: new Uint8Array(rawBuffer.slice(0)),
      });
      const pdfProxy = await loadingTask.promise;
      const numPages = pdfProxy.numPages;
      setPageCount(numPages);

      // Reserve ~7% overhead for PDF xref/wrapper structure
      const usableTargetBytes = Math.max(18 * 1024, targetBytes * 0.93);
      const budgetPerPage = usableTargetBytes / numPages;

      // Sample up to 3 representative pages (first, middle, last) to calibrate optimal DPI & JPEG quality quickly
      const sampleIndices = Array.from(
        new Set([1, Math.max(1, Math.ceil(numPages / 2)), numPages])
      );

      let chosenScale = getInitialScaleForBudget(budgetPerPage);
      let chosenQuality = 0.72;

      setProgressPct(18);
      setProgressText('Calibrating optimal quality for your target MB...');

      // Try stepping down scale only if minimum quality still exceeds page budget
      for (let scaleAttempt = 0; scaleAttempt < 4; scaleAttempt++) {
        const sampleCanvases: HTMLCanvasElement[] = [];
        for (const pNum of sampleIndices) {
          const { canvas } = await renderPdfPageToCanvas(pdfProxy, pNum, chosenScale);
          sampleCanvases.push(canvas);
        }

        const measureAvgSize = async (q: number): Promise<number> => {
          let total = 0;
          for (const c of sampleCanvases) {
            const bytes = await canvasToJpegBytes(c, q);
            total += bytes.length;
          }
          return total / sampleCanvases.length;
        };

        // Check bounds at current scale
        const minQSize = await measureAvgSize(0.16);
        if (minQSize > budgetPerPage && chosenScale > 0.38) {
          // Even low quality is too large at this resolution — lower scale and retry
          sampleCanvases.forEach((c) => {
            c.width = 0;
            c.height = 0;
          });
          const ratio = Math.sqrt(budgetPerPage / minQSize);
          chosenScale = Math.max(0.35, Math.min(chosenScale * 0.78, chosenScale * ratio * 1.05));
          continue;
        }

        // Binary search JPEG quality between 0.14 and 0.90 (5 fast iterations)
        let low = 0.14;
        let high = 0.9;
        let bestQ = 0.16;

        for (let iter = 0; iter < 5; iter++) {
          const mid = (low + high) / 2;
          const avg = await measureAvgSize(mid);
          if (avg <= budgetPerPage) {
            bestQ = mid;
            low = mid;
          } else {
            high = mid;
          }
        }

        chosenQuality = bestQ;
        sampleCanvases.forEach((c) => {
          c.width = 0;
          c.height = 0;
        });
        break;
      }

      // Full pass with calibrated scale & quality
      let compressedBytes = await buildRasterizedPdf(
        pdfProxy,
        chosenScale,
        chosenQuality,
        budgetPerPage,
        'Compressing pages'
      );

      // If final output still exceeded target by > 3%, do one tight adjustment pass
      if (compressedBytes.length > targetBytes * 1.03 && (chosenQuality > 0.15 || chosenScale > 0.36)) {
        const overshootRatio = targetBytes / compressedBytes.length;
        const adjustedScale = Math.max(0.32, chosenScale * Math.min(0.92, Math.sqrt(overshootRatio) * 0.96));
        const adjustedQuality = Math.max(0.12, chosenQuality * Math.min(0.88, overshootRatio));

        const tighterBytes = await buildRasterizedPdf(
          pdfProxy,
          adjustedScale,
          adjustedQuality,
          budgetPerPage * 0.88,
          'Fine-tuning to fit target MB'
        );
        if (tighterBytes.length < compressedBytes.length) {
          compressedBytes = tighterBytes;
        }
      }

      await loadingTask.destroy();

      // Always pick the smallest valid PDF between lossless and compressed
      const finalBytes = compressedBytes.length < bestBytes.length ? compressedBytes : bestBytes;
      const finalBlob = new Blob([finalBytes], { type: 'application/pdf' });

      setCompressedBlob(finalBlob);
      updatePreviewUrl(finalBlob);
      setProgressPct(100);

      if (finalBlob.size > targetBytes * 1.05) {
        setNote(
          `Reached minimum readable size (${formatBytes(finalBlob.size)}) for ${numPages} page(s). Further reduction would make text unreadable.`
        );
      } else {
        const savedPct = Math.max(0, Math.round((1 - finalBlob.size / file.size) * 100));
        setNote(
          savedPct > 0
            ? `Reduced by ${savedPct}% — now ${formatBytes(finalBlob.size)} (target: ${parsedMB} MB).`
            : `Optimized to ${formatBytes(finalBlob.size)}.`
        );
      }

      toast.success(`PDF compressed to ${formatBytes(finalBlob.size)}!`);
    } catch (err: any) {
      console.error('PDF compression error:', err);
      const msg = err?.message?.toLowerCase() || '';
      if (msg.includes('password')) {
        toast.error('This PDF is password-protected. Unlock it first using Remove PDF Password.');
      } else {
        toast.error('Failed to compress PDF. Please try another file or target size.');
      }
    } finally {
      setIsCompressing(false);
      setProgressText('');
    }
  };

  const handleDownload = () => {
    if (!compressedBlob) return;
    const url = URL.createObjectURL(compressedBlob);
    const link = document.createElement('a');
    link.href = url;
    const cleanName = (outputName || 'compressed_document').replace(/\.pdf$/i, '');
    link.download = `${cleanName}.pdf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };

  const originalSizeMB = file ? file.size / (1024 * 1024) : 5;
  const sliderMaxMB = Math.max(0.5, Number(Math.max(originalSizeMB, 0.5).toFixed(2)));
  const numericTargetMB = parseFloat(targetMB) || 0;

  const quickPresets = [
    { label: '0.2 MB', value: '0.2', sub: '200 KB' },
    { label: '0.5 MB', value: '0.5', sub: '512 KB' },
    { label: '1 MB', value: '1', sub: 'Standard' },
    { label: '2 MB', value: '2', sub: 'High' },
    { label: '5 MB', value: '5', sub: 'Print HD' },
  ];

  const reductionPct =
    file && compressedBlob
      ? Math.round(((file.size - compressedBlob.size) / file.size) * 100)
      : 0;

  return (
    <div className="bg-white rounded-3xl p-5 sm:p-8 shadow-sm border border-slate-200/90">
      {/* Header */}
      <div className="flex items-center gap-4 mb-6 pb-5 border-b border-slate-100">
        <button
          onClick={onBack}
          className="p-2 hover:bg-slate-100 rounded-full transition cursor-pointer shrink-0"
          aria-label="Back to tools"
        >
          <ArrowLeft className="w-5 h-5 text-slate-600" />
        </button>
        <div className="flex-1 min-w-0">
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Minimize2 className="w-6 h-6 text-orange-500 shrink-0" />
            <span>Compress PDF</span>
          </h2>
          <p className="text-slate-500 text-xs sm:text-sm mt-0.5">
            Shrink any PDF to your exact target size in MB right in your browser.
          </p>
        </div>
      </div>

      {!file ? (
        <div
          onClick={() => fileInputRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDrop}
          className="w-full h-64 border-2 border-dashed border-slate-300 rounded-2xl flex flex-col items-center justify-center bg-slate-50 hover:bg-orange-50/40 hover:border-orange-400 transition-colors cursor-pointer px-4 text-center"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf"
            onChange={handleFileChange}
            className="hidden"
          />
          <div className="w-14 h-14 rounded-2xl bg-orange-100 text-orange-600 flex items-center justify-center mb-4">
            <UploadCloud className="w-7 h-7" />
          </div>
          <h3 className="text-base sm:text-lg font-bold text-slate-800 mb-1">
            Upload a PDF to Compress
          </h3>
          <p className="text-xs sm:text-sm text-slate-500">
            Drag &amp; drop your PDF here or click to browse
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Controls Column */}
          <div className="lg:col-span-6 space-y-5">
            {/* Uploaded File Card */}
            <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-11 h-11 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center shrink-0">
                  <FileText className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="font-bold text-slate-900 text-sm truncate" title={file.name}>
                    {file.name}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 mt-1 text-xs">
                    <span className="bg-white px-2 py-0.5 rounded-md border border-slate-200 text-slate-600 font-medium">
                      Original: <strong className="text-slate-900">{formatBytes(file.size)}</strong>
                    </span>
                    {pageCount > 0 && (
                      <span className="bg-white px-2 py-0.5 rounded-md border border-slate-200 text-slate-600 font-medium">
                        {pageCount} {pageCount === 1 ? 'page' : 'pages'}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <button
                onClick={() => {
                  setFile(null);
                  setCompressedBlob(null);
                  setPageCount(0);
                  setNote(null);
                  updatePreviewUrl(null);
                }}
                disabled={isCompressing}
                className="p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition cursor-pointer shrink-0 disabled:opacity-40"
                title="Remove file"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Compression Mode Toggle */}
            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setMode('target');
                  setCompressedBlob(null);
                  setNote(null);
                }}
                disabled={isCompressing}
                className={`py-2 px-3 rounded-lg text-xs font-bold transition cursor-pointer ${
                  mode === 'target'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Target Size (MB)
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('lossless');
                  setCompressedBlob(null);
                  setNote(null);
                }}
                disabled={isCompressing}
                className={`py-2 px-3 rounded-lg text-xs font-bold transition cursor-pointer ${
                  mode === 'lossless'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Lossless Only
              </button>
            </div>

            {/* Target MB Selector */}
            {mode === 'target' ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <label className="text-sm font-bold text-slate-800 flex items-center gap-2">
                    <Sliders className="w-4 h-4 text-orange-500" />
                    <span>Needed Size After Compression</span>
                  </label>
                  {numericTargetMB > 0 && numericTargetMB < 1 && (
                    <span className="text-xs font-semibold text-orange-600 bg-orange-50 px-2 py-0.5 rounded-md">
                      ≈ {Math.round(numericTargetMB * 1024)} KB
                    </span>
                  )}
                </div>

                {/* Quick Presets */}
                <div className="grid grid-cols-5 gap-1.5">
                  {quickPresets.map((preset) => {
                    const isSelected = targetMB === preset.value;
                    return (
                      <button
                        key={preset.value}
                        type="button"
                        disabled={isCompressing}
                        onClick={() => {
                          setTargetMB(preset.value);
                          setCompressedBlob(null);
                          setNote(null);
                        }}
                        className={`py-2 px-1 rounded-xl border text-center transition cursor-pointer ${
                          isSelected
                            ? 'bg-orange-500 border-orange-500 text-white shadow-xs'
                            : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-orange-300 hover:bg-orange-50/50'
                        }`}
                      >
                        <div className="text-xs font-bold leading-tight">{preset.label}</div>
                        <div
                          className={`text-[10px] mt-0.5 ${
                            isSelected ? 'text-orange-100' : 'text-slate-400'
                          }`}
                        >
                          {preset.sub}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Slider + Exact MB Input */}
                <div className="flex items-center gap-3 pt-1">
                  <input
                    type="range"
                    min={0.1}
                    max={sliderMaxMB}
                    step={sliderMaxMB <= 2 ? 0.05 : 0.1}
                    value={Math.min(sliderMaxMB, Math.max(0.1, numericTargetMB || 0.1))}
                    onChange={(e) => {
                      setTargetMB(e.target.value);
                      setCompressedBlob(null);
                      setNote(null);
                    }}
                    disabled={isCompressing}
                    className="flex-1 accent-orange-500 cursor-pointer"
                  />
                  <div className="flex items-center border border-slate-300 rounded-xl bg-slate-50 px-2.5 py-1.5 focus-within:ring-2 focus-within:ring-orange-500 focus-within:border-orange-500 w-28 shrink-0">
                    <input
                      type="number"
                      min="0.05"
                      step="0.1"
                      value={targetMB}
                      onChange={(e) => {
                        setTargetMB(e.target.value);
                        setCompressedBlob(null);
                        setNote(null);
                      }}
                      disabled={isCompressing}
                      className="w-full bg-transparent text-sm font-bold text-slate-900 outline-none text-right pr-1"
                      aria-label="Target size in MB"
                    />
                    <span className="text-xs font-bold text-slate-500">MB</span>
                  </div>
                </div>

                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Automatically adjusts page resolution and image compression so your PDF fits under{' '}
                  <strong className="text-slate-700">{targetMB || '0'} MB</strong> while keeping the highest readable quality.
                </p>
              </div>
            ) : (
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-xs text-slate-600 leading-relaxed">
                <strong>Lossless Optimization</strong> strips unused PDF objects, metadata, and re-packs streams without rasterizing pages. Best for text-heavy PDFs when you want 100% original sharpness.
              </div>
            )}

            {/* Output Filename */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">Output Filename</label>
              <div className="flex items-center border border-slate-200 rounded-xl bg-white overflow-hidden focus-within:ring-2 focus-within:ring-orange-500">
                <input
                  type="text"
                  value={outputName}
                  onChange={(e) => setOutputName(e.target.value)}
                  disabled={isCompressing}
                  className="flex-1 px-3 py-2.5 text-sm text-slate-800 outline-none"
                />
                <span className="px-3 py-2.5 bg-slate-50 border-l border-slate-200 text-xs font-bold text-slate-400">
                  .pdf
                </span>
              </div>
            </div>

            {/* Progress Bar while compressing */}
            {isCompressing && (
              <div className="bg-orange-50 border border-orange-200 rounded-2xl p-4 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-orange-800">
                  <span className="flex items-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-orange-600" />
                    {progressText || 'Compressing PDF...'}
                  </span>
                  <span>{progressPct}%</span>
                </div>
                <div className="w-full h-2 bg-orange-200/70 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-orange-500 transition-all duration-300 rounded-full"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>
            )}

            {/* Result Summary Card */}
            {compressedBlob && !isCompressing && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-emerald-800 font-bold text-sm">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                    <span>Ready to Download</span>
                  </div>
                  {reductionPct > 0 && (
                    <span className="text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-emerald-600 text-white">
                      -{reductionPct}% smaller
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 text-xs">
                  <span className="bg-white px-2.5 py-1 rounded-lg border border-emerald-200 text-slate-600">
                    Before: <strong>{formatBytes(file.size)}</strong>
                  </span>
                  <span className="text-emerald-600 font-bold">→</span>
                  <span className="bg-white px-2.5 py-1 rounded-lg border border-emerald-300 text-emerald-700 font-bold">
                    After: {formatBytes(compressedBlob.size)}
                  </span>
                </div>

                {note && (
                  <p className="text-[11px] text-emerald-800/90 flex items-start gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-emerald-600" />
                    <span>{note}</span>
                  </p>
                )}
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              {!compressedBlob ? (
                <button
                  onClick={handleCompress}
                  disabled={isCompressing}
                  className="w-full py-3.5 px-5 bg-orange-600 hover:bg-orange-700 text-white rounded-xl font-bold text-sm transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 shadow-xs"
                >
                  {isCompressing ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      <span>Compressing PDF...</span>
                    </>
                  ) : (
                    <>
                      <Minimize2 className="w-5 h-5" />
                      <span>
                        {mode === 'target'
                          ? `Compress PDF to ${targetMB || '1'} MB`
                          : 'Optimize PDF Losslessly'}
                      </span>
                    </>
                  )}
                </button>
              ) : (
                <>
                  <button
                    onClick={handleDownload}
                    className="flex-1 py-3.5 px-5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-bold text-sm transition flex items-center justify-center gap-2 cursor-pointer shadow-xs"
                  >
                    <Download className="w-5 h-5" />
                    <span>Download PDF ({formatBytes(compressedBlob.size)})</span>
                  </button>
                  <button
                    onClick={handleCompress}
                    disabled={isCompressing}
                    className="py-3.5 px-4 bg-orange-50 hover:bg-orange-100 text-orange-700 border border-orange-200 rounded-xl font-bold text-sm transition flex items-center justify-center gap-1.5 cursor-pointer"
                    title="Re-compress with new settings"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>Re-compress</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Right Live PDF Preview Column */}
          <div className="lg:col-span-6 flex flex-col">
            <div className="bg-slate-50 border border-slate-200 rounded-2xl overflow-hidden flex flex-col h-[460px] lg:h-full min-h-[420px]">
              <div className="px-4 py-2.5 bg-white border-b border-slate-200 flex items-center justify-between text-xs">
                <span className="font-bold text-slate-700">
                  {compressedBlob ? 'Compressed PDF Preview' : 'Original PDF Preview'}
                </span>
                <span className="text-slate-500 font-semibold">
                  {compressedBlob ? formatBytes(compressedBlob.size) : formatBytes(file.size)}
                </span>
              </div>
              <div className="flex-1 bg-slate-200/60 p-2">
                {previewUrl ? (
                  <iframe
                    key={previewUrl}
                    src={`${previewUrl}#toolbar=0&navpanes=0`}
                    className="w-full h-full rounded-xl border border-slate-300 bg-white"
                    title="PDF Preview"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-slate-400 text-sm">
                    Preview unavailable
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
