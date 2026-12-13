import React, { useState } from 'react';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import { ArrowLeft, Download, Upload, FileText, Loader2, CheckCircle2 } from 'lucide-react';
import toast from 'react-hot-toast';

export type BrowserPdfToolId =
  | 'pdf-reverse'
  | 'pdf-odd-even'
  | 'pdf-duplicate'
  | 'pdf-add-blank'
  | 'pdf-metadata'
  | 'pdf-crop-margins'
  | 'pdf-header-footer'
  | 'pdf-resize-paper'
  | 'pdf-booklet'
  | 'markdown-to-pdf'
  | 'csv-to-pdf'
  | 'blank-ruled-pdf';

const PAPER_SIZES: Record<string, [number, number]> = {
  A4: [595.28, 841.89],
  A3: [841.89, 1190.55],
  Letter: [612, 792],
  Legal: [612, 1008],
  A5: [419.53, 595.28],
};

function downloadBytes(bytes: Uint8Array, filename: string) {
  const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
    type: 'application/pdf',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

interface Props {
  toolId: BrowserPdfToolId;
  title: string;
  desc: string;
  onBack: () => void;
}

export function BrowserPdfExtraTool({ toolId, title, desc, onBack }: Props) {
  const [file, setFile] = useState<File | null>(null);
  const [pageCount, setPageCount] = useState<number>(0);
  const [busy, setBusy] = useState(false);

  // Tool-specific options
  const [oddEvenMode, setOddEvenMode] = useState<'odd' | 'even'>('odd');
  const [dupCount, setDupCount] = useState<number>(2);
  const [blankPos, setBlankPos] = useState<'after-each' | 'end' | 'start'>('after-each');
  const [metaInfo, setMetaInfo] = useState<{
    title: string;
    author: string;
    subject: string;
    dims: string;
  }>({ title: '', author: '', subject: '', dims: '' });
  const [cropMm, setCropMm] = useState<number>(10);
  const [headerText, setHeaderText] = useState<string>('EaziPrints Copy');
  const [footerText, setFooterText] = useState<string>('Printed on ' + new Date().toLocaleDateString());
  const [targetPaper, setTargetPaper] = useState<string>('A4');
  const [markdownInput, setMarkdownInput] = useState<string>(
    '# Print Shop Notice\n\n## Services Available\n- Black & White & Color Laser Printing\n- Spiral & Hard Binding\n- Lamination & ID Card Prints\n\nThank you for visiting!'
  );
  const [csvInput, setCsvInput] = useState<string>(
    'Item,Pages,Rate (Rs),Amount (Rs)\nB&W Print,20,2,40\nColor Print,4,10,40\nSpiral Binding,1,30,30\nTotal,24,-,110'
  );
  const [ruledStyle, setRuledStyle] = useState<'lined' | 'grid' | 'dot' | 'music'>('lined');
  const [ruledSpacingMm, setRuledSpacingMm] = useState<number>(8);
  const [ruledPages, setRuledPages] = useState<number>(1);

  const needsPdfUpload = !['markdown-to-pdf', 'csv-to-pdf', 'blank-ruled-pdf'].includes(toolId);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setFile(f);
    try {
      const ab = await f.arrayBuffer();
      const doc = await PDFDocument.load(ab, { ignoreEncryption: true });
      const count = doc.getPageCount();
      setPageCount(count);
      const first = doc.getPage(0);
      const { width, height } = first.getSize();
      const wMm = (width * 25.4 / 72).toFixed(1);
      const hMm = (height * 25.4 / 72).toFixed(1);
      setMetaInfo({
        title: doc.getTitle() || '',
        author: doc.getAuthor() || '',
        subject: doc.getSubject() || '',
        dims: `${wMm} × ${hMm} mm (${(width / 72).toFixed(2)} × ${(height / 72).toFixed(2)} in)`,
      });
    } catch {
      toast.error('Could not read PDF file. Make sure it is not encrypted.');
    }
  };

  const runTool = async () => {
    setBusy(true);
    try {
      if (toolId === 'blank-ruled-pdf') {
        const out = await PDFDocument.create();
        const [w, h] = PAPER_SIZES.A4;
        const stepPt = (ruledSpacingMm / 25.4) * 72;
        const margin = 42;
        for (let p = 0; p < Math.max(1, Math.min(20, ruledPages)); p++) {
          const page = out.addPage([w, h]);
          const lineColor = rgb(0.75, 0.8, 0.88);
          if (ruledStyle === 'lined') {
            for (let y = h - margin; y >= margin; y -= stepPt) {
              page.drawLine({ start: { x: margin, y }, end: { x: w - margin, y }, thickness: 0.6, color: lineColor });
            }
            page.drawLine({
              start: { x: margin + 28, y: margin },
              end: { x: margin + 28, y: h - margin },
              thickness: 0.8,
              color: rgb(0.92, 0.55, 0.55),
            });
          } else if (ruledStyle === 'grid') {
            for (let y = margin; y <= h - margin; y += stepPt) {
              page.drawLine({ start: { x: margin, y }, end: { x: w - margin, y }, thickness: 0.5, color: lineColor });
            }
            for (let x = margin; x <= w - margin; x += stepPt) {
              page.drawLine({ start: { x, y: margin }, end: { x, y: h - margin }, thickness: 0.5, color: lineColor });
            }
          } else if (ruledStyle === 'dot') {
            for (let y = margin; y <= h - margin; y += stepPt) {
              for (let x = margin; x <= w - margin; x += stepPt) {
                page.drawCircle({ x, y, size: 1.1, color: rgb(0.55, 0.6, 0.7) });
              }
            }
          } else if (ruledStyle === 'music') {
            const staffGap = 62;
            const lineGap = 6.5;
            for (let topY = h - 70; topY > 80; topY -= staffGap) {
              for (let l = 0; l < 5; l++) {
                const y = topY - l * lineGap;
                page.drawLine({
                  start: { x: margin, y },
                  end: { x: w - margin, y },
                  thickness: 0.7,
                  color: rgb(0.25, 0.25, 0.3),
                });
              }
            }
          }
        }
        downloadBytes(await out.save(), `A4_${ruledStyle}_sheet.pdf`);
        toast.success('Sheet PDF downloaded!');
        return;
      }

      if (toolId === 'markdown-to-pdf') {
        const out = await PDFDocument.create();
        const font = await out.embedFont(StandardFonts.Helvetica);
        const bold = await out.embedFont(StandardFonts.HelveticaBold);
        const [w, h] = PAPER_SIZES.A4;
        const margin = 50;
        let page = out.addPage([w, h]);
        let y = h - margin;

        const lines = markdownInput.split(/\r?\n/);
        for (const raw of lines) {
          const trimmed = raw.trim();
          if (!trimmed) {
            y -= 12;
            continue;
          }
          let size = 11;
          let usedFont = font;
          let text = trimmed;
          if (trimmed.startsWith('# ')) {
            size = 20;
            usedFont = bold;
            text = trimmed.slice(2);
            y -= 6;
          } else if (trimmed.startsWith('## ')) {
            size = 15;
            usedFont = bold;
            text = trimmed.slice(3);
            y -= 4;
          } else if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
            text = '•  ' + trimmed.slice(2);
          }
          text = text.replace(/\*\*(.*?)\*\*/g, '$1').replace(/`(.*?)`/g, '$1');

          const words = text.split(/\s+/);
          let current = '';
          const maxWidth = w - margin * 2;
          for (const word of words) {
            const candidate = current ? `${current} ${word}` : word;
            if (usedFont.widthOfTextAtSize(candidate, size) > maxWidth && current) {
              if (y < margin + 20) {
                page = out.addPage([w, h]);
                y = h - margin;
              }
              page.drawText(current, { x: margin, y, size, font: usedFont, color: rgb(0.1, 0.12, 0.18) });
              y -= size * 1.45;
              current = word;
            } else {
              current = candidate;
            }
          }
          if (current) {
            if (y < margin + 20) {
              page = out.addPage([w, h]);
              y = h - margin;
            }
            page.drawText(current, { x: margin, y, size, font: usedFont, color: rgb(0.1, 0.12, 0.18) });
            y -= size * 1.5;
          }
        }
        downloadBytes(await out.save(), 'formatted_document.pdf');
        toast.success('Markdown converted to A4 PDF!');
        return;
      }

      if (toolId === 'csv-to-pdf') {
        const out = await PDFDocument.create();
        const font = await out.embedFont(StandardFonts.Helvetica);
        const bold = await out.embedFont(StandardFonts.HelveticaBold);
        const [w, h] = PAPER_SIZES.A4;
        const margin = 40;
        const rows = csvInput
          .split(/\r?\n/)
          .map((r) => r.trim())
          .filter(Boolean)
          .map((r) => r.split(',').map((c) => c.trim()));
        const colCount = Math.max(1, ...rows.map((r) => r.length));
        const colW = (w - margin * 2) / colCount;
        const rowH = 24;
        let page = out.addPage([w, h]);
        let y = h - margin;

        rows.forEach((cols, rIdx) => {
          if (y < margin + rowH) {
            page = out.addPage([w, h]);
            y = h - margin;
          }
          const isHeader = rIdx === 0;
          if (isHeader) {
            page.drawRectangle({
              x: margin,
              y: y - rowH,
              width: w - margin * 2,
              height: rowH,
              color: rgb(0.93, 0.95, 0.98),
            });
          }
          for (let c = 0; c < colCount; c++) {
            const x = margin + c * colW;
            page.drawRectangle({
              x,
              y: y - rowH,
              width: colW,
              height: rowH,
              borderColor: rgb(0.8, 0.84, 0.9),
              borderWidth: 0.6,
            });
            const cellText = (cols[c] || '').slice(0, 28);
            page.drawText(cellText, {
              x: x + 6,
              y: y - 16,
              size: isHeader ? 9.5 : 9,
              font: isHeader ? bold : font,
              color: rgb(0.1, 0.14, 0.2),
            });
          }
          y -= rowH;
        });
        downloadBytes(await out.save(), 'table_print.pdf');
        toast.success('CSV table exported to PDF!');
        return;
      }

      if (!file) {
        toast.error('Please select a PDF file first.');
        return;
      }
      const ab = await file.arrayBuffer();
      const src = await PDFDocument.load(ab, { ignoreEncryption: true });
      const total = src.getPageCount();
      const baseName = file.name.replace(/\.pdf$/i, '');

      if (toolId === 'pdf-reverse') {
        const out = await PDFDocument.create();
        const indices = Array.from({ length: total }, (_, i) => total - 1 - i);
        const copied = await out.copyPages(src, indices);
        copied.forEach((p) => out.addPage(p));
        downloadBytes(await out.save(), `${baseName}_reversed.pdf`);
        toast.success('Reversed page order downloaded!');
      } else if (toolId === 'pdf-odd-even') {
        const out = await PDFDocument.create();
        const indices = Array.from({ length: total }, (_, i) => i).filter((i) =>
          oddEvenMode === 'odd' ? i % 2 === 0 : i % 2 === 1
        );
        if (indices.length === 0) {
          toast.error(`No ${oddEvenMode} pages found in this PDF.`);
          return;
        }
        const copied = await out.copyPages(src, indices);
        copied.forEach((p) => out.addPage(p));
        downloadBytes(await out.save(), `${baseName}_${oddEvenMode}_pages.pdf`);
        toast.success(`Extracted ${indices.length} ${oddEvenMode} page(s)!`);
      } else if (toolId === 'pdf-duplicate') {
        const out = await PDFDocument.create();
        const repeats = Math.max(2, Math.min(20, dupCount));
        const allIndices = Array.from({ length: total }, (_, i) => i);
        for (let r = 0; r < repeats; r++) {
          const copied = await out.copyPages(src, allIndices);
          copied.forEach((p) => out.addPage(p));
        }
        downloadBytes(await out.save(), `${baseName}_x${repeats}.pdf`);
        toast.success(`Duplicated PDF ${repeats}× (${total * repeats} pages)!`);
      } else if (toolId === 'pdf-add-blank') {
        const out = await PDFDocument.create();
        const indices = Array.from({ length: total }, (_, i) => i);
        const copied = await out.copyPages(src, indices);
        const [firstW, firstH] = [copied[0].getWidth(), copied[0].getHeight()];
        if (blankPos === 'start') out.addPage([firstW, firstH]);
        copied.forEach((p) => {
          out.addPage(p);
          if (blankPos === 'after-each') out.addPage([p.getWidth(), p.getHeight()]);
        });
        if (blankPos === 'end') out.addPage([firstW, firstH]);
        downloadBytes(await out.save(), `${baseName}_with_blanks.pdf`);
        toast.success('PDF with blank pages downloaded!');
      } else if (toolId === 'pdf-metadata') {
        src.setTitle(metaInfo.title);
        src.setAuthor(metaInfo.author);
        src.setSubject(metaInfo.subject);
        downloadBytes(await src.save(), `${baseName}_metadata.pdf`);
        toast.success('Updated PDF metadata saved!');
      } else if (toolId === 'pdf-crop-margins') {
        const trimPt = (Math.max(0, Math.min(50, cropMm)) / 25.4) * 72;
        src.getPages().forEach((p) => {
          const { width, height } = p.getSize();
          const newW = Math.max(72, width - trimPt * 2);
          const newH = Math.max(72, height - trimPt * 2);
          p.setCropBox(trimPt, trimPt, newW, newH);
          p.setMediaBox(trimPt, trimPt, newW, newH);
        });
        downloadBytes(await src.save(), `${baseName}_trimmed.pdf`);
        toast.success(`Trimmed ${cropMm}mm margins on all pages!`);
      } else if (toolId === 'pdf-header-footer') {
        const font = await src.embedFont(StandardFonts.Helvetica);
        src.getPages().forEach((p, idx) => {
          const { width, height } = p.getSize();
          if (headerText.trim()) {
            p.drawText(headerText.trim(), {
              x: 36,
              y: height - 24,
              size: 9,
              font,
              color: rgb(0.35, 0.4, 0.48),
            });
          }
          if (footerText.trim()) {
            const foot = `${footerText.trim()}   •   Page ${idx + 1} / ${total}`;
            p.drawText(foot, {
              x: 36,
              y: 16,
              size: 8.5,
              font,
              color: rgb(0.35, 0.4, 0.48),
            });
          }
        });
        downloadBytes(await src.save(), `${baseName}_stamped.pdf`);
        toast.success('Header & footer stamped on all pages!');
      } else if (toolId === 'pdf-resize-paper') {
        const [tw, th] = PAPER_SIZES[targetPaper] || PAPER_SIZES.A4;
        const out = await PDFDocument.create();
        const embedded = await out.embedPdf(src);
        for (const ep of embedded) {
          const page = out.addPage([tw, th]);
          const scale = Math.min((tw - 24) / ep.width, (th - 24) / ep.height);
          const dw = ep.width * scale;
          const dh = ep.height * scale;
          page.drawPage(ep, {
            x: (tw - dw) / 2,
            y: (th - dh) / 2,
            width: dw,
            height: dh,
          });
        }
        downloadBytes(await out.save(), `${baseName}_${targetPaper}.pdf`);
        toast.success(`Resized all pages to ${targetPaper}!`);
      } else if (toolId === 'pdf-booklet') {
        // Saddle-stitch booklet imposition: pad to multiple of 4, place 2 pages side-by-side on Landscape A4
        const padded = Math.ceil(total / 4) * 4;
        const out = await PDFDocument.create();
        const embedded = await out.embedPdf(src);
        const [landW, landH] = [PAPER_SIZES.A4[1], PAPER_SIZES.A4[0]];
        const halfW = landW / 2;

        const drawSlot = (page: any, srcIdx: number, slot: 0 | 1) => {
          if (srcIdx >= embedded.length) return;
          const ep = embedded[srcIdx];
          const scale = Math.min((halfW - 20) / ep.width, (landH - 20) / ep.height);
          const dw = ep.width * scale;
          const dh = ep.height * scale;
          const offsetX = slot === 0 ? 0 : halfW;
          page.drawPage(ep, {
            x: offsetX + (halfW - dw) / 2,
            y: (landH - dh) / 2,
            width: dw,
            height: dh,
          });
        };

        let left = 0;
        let right = padded - 1;
        let front = true;
        while (left < right) {
          const sheet = out.addPage([landW, landH]);
          if (front) {
            drawSlot(sheet, right, 0);
            drawSlot(sheet, left, 1);
          } else {
            drawSlot(sheet, left, 0);
            drawSlot(sheet, right, 1);
          }
          left++;
          right--;
          front = !front;
        }
        downloadBytes(await out.save(), `${baseName}_booklet.pdf`);
        toast.success(`Booklet PDF ready (${padded / 2} landscape sheets)!`);
      }
    } catch (err: any) {
      toast.error(err?.message || 'Processing failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 mb-2 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to all tools
          </button>
          <h2 className="text-lg font-bold text-slate-900">{title}</h2>
          <p className="text-xs text-slate-500 mt-0.5">{desc} Runs 100% in your browser.</p>
        </div>
      </div>

      {needsPdfUpload && (
        <label className="block border-2 border-dashed border-slate-200 hover:border-indigo-300 rounded-xl p-6 text-center cursor-pointer transition bg-slate-50/50">
          <input type="file" accept="application/pdf" onChange={handleFileChange} className="hidden" />
          <Upload className="w-6 h-6 text-indigo-600 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-800">
            {file ? file.name : 'Click to choose a PDF file'}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">
            {file ? `${pageCount} pages · ${(file.size / 1024).toFixed(1)} KB` : 'Processed locally on your computer'}
          </p>
        </label>
      )}

      {toolId === 'pdf-odd-even' && (
        <div className="flex gap-2">
          {(['odd', 'even'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setOddEvenMode(m)}
              className={`flex-1 py-2.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                oddEvenMode === m
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              Extract {m === 'odd' ? 'Odd Pages (1, 3, 5...)' : 'Even Pages (2, 4, 6...)'}
            </button>
          ))}
        </div>
      )}

      {toolId === 'pdf-duplicate' && (
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Repeat entire PDF how many times?
          </label>
          <input
            type="number"
            min={2}
            max={20}
            value={dupCount}
            onChange={(e) => setDupCount(Number(e.target.value) || 2)}
            className="w-32 px-3 py-2 rounded-xl border border-slate-200 text-sm"
          />
        </div>
      )}

      {toolId === 'pdf-add-blank' && (
        <div className="grid grid-cols-3 gap-2">
          {[
            { id: 'after-each', label: 'After every page' },
            { id: 'start', label: 'At beginning' },
            { id: 'end', label: 'At end' },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setBlankPos(opt.id as any)}
              className={`py-2.5 px-3 rounded-xl text-xs font-semibold border cursor-pointer ${
                blankPos === opt.id
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      )}

      {toolId === 'pdf-metadata' && file && (
        <div className="space-y-3">
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-700 flex items-center gap-2">
            <FileText className="w-4 h-4 text-indigo-600 shrink-0" />
            <span>
              <strong>Page Size:</strong> {metaInfo.dims} · <strong>Pages:</strong> {pageCount}
            </span>
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <input
              type="text"
              value={metaInfo.title}
              onChange={(e) => setMetaInfo({ ...metaInfo, title: e.target.value })}
              placeholder="Document Title"
              className="px-3 py-2 rounded-xl border border-slate-200 text-xs"
            />
            <input
              type="text"
              value={metaInfo.author}
              onChange={(e) => setMetaInfo({ ...metaInfo, author: e.target.value })}
              placeholder="Author / Shop Name"
              className="px-3 py-2 rounded-xl border border-slate-200 text-xs"
            />
            <input
              type="text"
              value={metaInfo.subject}
              onChange={(e) => setMetaInfo({ ...metaInfo, subject: e.target.value })}
              placeholder="Subject"
              className="px-3 py-2 rounded-xl border border-slate-200 text-xs"
            />
          </div>
        </div>
      )}

      {toolId === 'pdf-crop-margins' && (
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Trim from all 4 edges: <strong>{cropMm} mm</strong>
          </label>
          <input
            type="range"
            min={2}
            max={40}
            value={cropMm}
            onChange={(e) => setCropMm(Number(e.target.value))}
            className="w-full"
          />
        </div>
      )}

      {toolId === 'pdf-header-footer' && (
        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Header Text</label>
            <input
              type="text"
              value={headerText}
              onChange={(e) => setHeaderText(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Footer Text</label>
            <input
              type="text"
              value={footerText}
              onChange={(e) => setFooterText(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
            />
          </div>
        </div>
      )}

      {toolId === 'pdf-resize-paper' && (
        <div className="flex flex-wrap gap-2">
          {Object.keys(PAPER_SIZES).map((sz) => (
            <button
              key={sz}
              type="button"
              onClick={() => setTargetPaper(sz)}
              className={`px-4 py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
                targetPaper === sz
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              {sz}
            </button>
          ))}
        </div>
      )}

      {toolId === 'markdown-to-pdf' && (
        <textarea
          rows={10}
          value={markdownInput}
          onChange={(e) => setMarkdownInput(e.target.value)}
          className="w-full p-3.5 rounded-xl border border-slate-200 font-mono text-xs focus:border-indigo-400 outline-none"
        />
      )}

      {toolId === 'csv-to-pdf' && (
        <textarea
          rows={8}
          value={csvInput}
          onChange={(e) => setCsvInput(e.target.value)}
          className="w-full p-3.5 rounded-xl border border-slate-200 font-mono text-xs focus:border-indigo-400 outline-none"
        />
      )}

      {toolId === 'blank-ruled-pdf' && (
        <div className="grid sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Sheet Style</label>
            <select
              value={ruledStyle}
              onChange={(e) => setRuledStyle(e.target.value as any)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
            >
              <option value="lined">Lined Notebook</option>
              <option value="grid">Square Graph Grid</option>
              <option value="dot">Dot Grid</option>
              <option value="music">Music Staff Paper</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Spacing (mm)</label>
            <input
              type="number"
              min={4}
              max={20}
              value={ruledSpacingMm}
              onChange={(e) => setRuledSpacingMm(Number(e.target.value) || 8)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Pages</label>
            <input
              type="number"
              min={1}
              max={20}
              value={ruledPages}
              onChange={(e) => setRuledPages(Number(e.target.value) || 1)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
            />
          </div>
        </div>
      )}

      <button
        type="button"
        disabled={busy || (needsPdfUpload && !file)}
        onClick={runTool}
        className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
      >
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
        <span>{busy ? 'Processing locally...' : 'Process & Download PDF'}</span>
      </button>

      {!needsPdfUpload && (
        <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
          Generated instantly on your device — zero files uploaded to any server.
        </p>
      )}
    </div>
  );
}
