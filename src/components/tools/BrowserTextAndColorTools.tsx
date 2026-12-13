import React, { useState } from 'react';
import { ArrowLeft, Copy, Check, Upload, RefreshCw } from 'lucide-react';
import jsQR from 'jsqr';
import toast from 'react-hot-toast';

export type BrowserDtpToolId =
  | 'dtp-word-counter'
  | 'dtp-case-converter'
  | 'dtp-clean-spaces'
  | 'dtp-dedup-sort'
  | 'dtp-find-replace'
  | 'dtp-text-diff'
  | 'dtp-cmyk-converter'
  | 'dtp-contrast-check'
  | 'dtp-password-gen'
  | 'dtp-qr-scanner'
  | 'dtp-page-range'
  | 'dtp-roman-date'
  | 'dtp-checklist'
  | 'dtp-json-html-clean';

interface Props {
  toolId: BrowserDtpToolId;
  title: string;
  desc: string;
  onBack: () => void;
}

function hexToRgb(hex: string) {
  const clean = hex.replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0');
  const num = parseInt(full.slice(0, 6), 16) || 0;
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

function relLuminance({ r, g, b }: { r: number; g: number; b: number }) {
  const conv = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * conv(r) + 0.7152 * conv(g) + 0.0722 * conv(b);
}

function toRoman(num: number): string {
  const n = Math.max(1, Math.min(3999, Math.floor(num)));
  const map: [number, string][] = [
    [1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'],
    [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I'],
  ];
  let rem = n;
  let out = '';
  for (const [val, sym] of map) {
    while (rem >= val) {
      out += sym;
      rem -= val;
    }
  }
  return out;
}

export function BrowserTextAndColorTool({ toolId, title, desc, onBack }: Props) {
  const [text, setText] = useState('Paste customer text, lists, or copy here...\nLine two example.');
  const [textB, setTextB] = useState('Paste second version here...\nLine two updated.');
  const [findStr, setFindStr] = useState('example');
  const [replaceStr, setReplaceStr] = useState('final');
  const [hexColor, setHexColor] = useState('#1E40AF');
  const [bgHex, setBgHex] = useState('#FFFFFF');
  const [pwdLen, setPwdLen] = useState(12);
  const [pwdOut, setPwdOut] = useState('Ep7#Km9@Vx2!');
  const [qrDecoded, setQrDecoded] = useState('');
  const [totalPages, setTotalPages] = useState(20);
  const [selectedPages, setSelectedPages] = useState<number[]>([1, 2, 3, 5, 8, 9, 10]);
  const [romanNum, setRomanNum] = useState(2026);
  const [copied, setCopied] = useState(false);

  const copyText = (val: string) => {
    navigator.clipboard.writeText(val);
    setCopied(true);
    toast.success('Copied to clipboard!');
    setTimeout(() => setCopied(false), 1800);
  };

  const generatePassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%';
    const arr = new Uint32Array(Math.max(4, Math.min(32, pwdLen)));
    crypto.getRandomValues(arr);
    setPwdOut(Array.from(arr, (x) => chars[x % chars.length]).join(''));
  };

  const handleQrImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const url = URL.createObjectURL(f);
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext('2d')!;
      ctx.drawImage(img, 0, 0);
      const imgData = ctx.getImageData(0, 0, c.width, c.height);
      const code = jsQR(imgData.data, imgData.width, imgData.height);
      URL.revokeObjectURL(url);
      if (code?.data) {
        setQrDecoded(code.data);
        toast.success('QR code decoded!');
      } else {
        setQrDecoded('');
        toast.error('No QR code detected in that image.');
      }
    };
    img.src = url;
  };

  const togglePage = (p: number) => {
    setSelectedPages((prev) =>
      prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p].sort((x, y) => x - y)
    );
  };

  const buildRangeString = (nums: number[]): string => {
    if (!nums.length) return '';
    const sorted = Array.from(new Set(nums)).sort((a, b) => a - b);
    const parts: string[] = [];
    let start = sorted[0], end = sorted[0];
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i] === end + 1) {
        end = sorted[i];
      } else {
        parts.push(start === end ? `${start}` : `${start}-${end}`);
        start = end = sorted[i];
      }
    }
    parts.push(start === end ? `${start}` : `${start}-${end}`);
    return parts.join(', ');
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
        <p className="text-xs text-slate-500 mt-0.5">{desc} Runs 100% locally in your browser.</p>
      </div>

      {toolId === 'dtp-word-counter' && (() => {
        const words = text.trim() ? text.trim().split(/\s+/).length : 0;
        const chars = text.length;
        const lines = text ? text.split(/\r?\n/).length : 0;
        const estPages = Math.max(1, Math.ceil(words / 420));
        return (
          <div className="space-y-3">
            <textarea rows={7} value={text} onChange={(e) => setText(e.target.value)} className="w-full p-3.5 rounded-xl border border-slate-200 text-xs" />
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs tabular-nums">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200"><span className="text-slate-500 block">Words</span><strong className="text-lg">{words}</strong></div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200"><span className="text-slate-500 block">Characters</span><strong className="text-lg">{chars}</strong></div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200"><span className="text-slate-500 block">Lines</span><strong className="text-lg">{lines}</strong></div>
              <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200"><span className="text-indigo-700 block">Est. A4 Pages</span><strong className="text-lg text-indigo-950">{estPages}</strong></div>
            </div>
          </div>
        );
      })()}

      {toolId === 'dtp-case-converter' && (
        <div className="space-y-3">
          <textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} className="w-full p-3.5 rounded-xl border border-slate-200 text-xs" />
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setText(text.toUpperCase())} className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold cursor-pointer">UPPERCASE</button>
            <button type="button" onClick={() => setText(text.toLowerCase())} className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold cursor-pointer">lowercase</button>
            <button type="button" onClick={() => setText(text.replace(/\b\w/g, (c) => c.toUpperCase()))} className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold cursor-pointer">Title Case</button>
            <button type="button" onClick={() => copyText(text)} className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer">
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />} Copy
            </button>
          </div>
        </div>
      )}

      {toolId === 'dtp-clean-spaces' && (
        <div className="space-y-3">
          <textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} className="w-full p-3.5 rounded-xl border border-slate-200 text-xs" />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() =>
                setText(
                  text
                    .split(/\r?\n/)
                    .map((l) => l.replace(/\s+/g, ' ').trim())
                    .filter(Boolean)
                    .join('\n')
                )
              }
              className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
            >
              Clean Extra Spaces &amp; Blank Lines
            </button>
            <button type="button" onClick={() => copyText(text)} className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold cursor-pointer">
              Copy
            </button>
          </div>
        </div>
      )}

      {toolId === 'dtp-dedup-sort' && (
        <div className="space-y-3">
          <textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} className="w-full p-3.5 rounded-xl border border-slate-200 text-xs" />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setText(Array.from(new Set(text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean))).join('\n'))}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
            >
              Remove Duplicates
            </button>
            <button
              type="button"
              onClick={() => setText(text.split(/\r?\n/).filter(Boolean).sort((a, b) => a.localeCompare(b)).join('\n'))}
              className="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold cursor-pointer"
            >
              Sort A–Z
            </button>
            <button type="button" onClick={() => copyText(text)} className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold cursor-pointer">
              Copy
            </button>
          </div>
        </div>
      )}

      {toolId === 'dtp-find-replace' && (
        <div className="space-y-3">
          <div className="grid sm:grid-cols-2 gap-2.5 text-xs">
            <input value={findStr} onChange={(e) => setFindStr(e.target.value)} placeholder="Find text..." className="px-3 py-2 rounded-xl border border-slate-200" />
            <input value={replaceStr} onChange={(e) => setReplaceStr(e.target.value)} placeholder="Replace with..." className="px-3 py-2 rounded-xl border border-slate-200" />
          </div>
          <textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} className="w-full p-3.5 rounded-xl border border-slate-200 text-xs" />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                if (!findStr) return;
                setText(text.split(findStr).join(replaceStr));
                toast.success('Replaced all matches!');
              }}
              className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
            >
              Replace All
            </button>
            <button type="button" onClick={() => copyText(text)} className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold cursor-pointer">
              Copy
            </button>
          </div>
        </div>
      )}

      {toolId === 'dtp-text-diff' && (() => {
        const linesA = text.split(/\r?\n/);
        const linesB = textB.split(/\r?\n/);
        const max = Math.max(linesA.length, linesB.length);
        return (
          <div className="space-y-3">
            <div className="grid sm:grid-cols-2 gap-3">
              <textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder="Original text" className="w-full p-3 rounded-xl border border-slate-200 text-xs" />
              <textarea rows={5} value={textB} onChange={(e) => setTextB(e.target.value)} placeholder="Modified text" className="w-full p-3 rounded-xl border border-slate-200 text-xs" />
            </div>
            <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 text-xs font-mono">
              {Array.from({ length: max }).map((_, i) => {
                const same = (linesA[i] || '') === (linesB[i] || '');
                return (
                  <div key={i} className={`grid grid-cols-2 gap-2 px-3 py-1.5 ${same ? 'bg-white text-slate-600' : 'bg-amber-50 text-amber-950'}`}>
                    <span className="truncate">{linesA[i] || '—'}</span>
                    <span className="truncate">{linesB[i] || '—'}</span>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}

      {toolId === 'dtp-cmyk-converter' && (() => {
        const { r, g, b } = hexToRgb(hexColor);
        const rr = r / 255, gg = g / 255, bb = b / 255;
        const k = 1 - Math.max(rr, gg, bb);
        const c = k === 1 ? 0 : Math.round(((1 - rr - k) / (1 - k)) * 100);
        const m = k === 1 ? 0 : Math.round(((1 - gg - k) / (1 - k)) * 100);
        const y = k === 1 ? 0 : Math.round(((1 - bb - k) / (1 - k)) * 100);
        const kp = Math.round(k * 100);
        return (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <input type="color" value={hexColor} onChange={(e) => setHexColor(e.target.value.toUpperCase())} className="w-14 h-12 rounded-xl border border-slate-200 cursor-pointer" />
              <input value={hexColor} onChange={(e) => setHexColor(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-200 font-mono text-sm w-36" />
            </div>
            <div className="grid sm:grid-cols-2 gap-3 text-xs font-mono">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <span className="text-slate-500 block font-sans">RGB (Screen)</span>
                <strong className="text-sm">rgb({r}, {g}, {b})</strong>
              </div>
              <div className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-200">
                <span className="text-indigo-700 block font-sans">CMYK (Print Ink)</span>
                <strong className="text-sm text-indigo-950">C:{c}% M:{m}% Y:{y}% K:{kp}%</strong>
              </div>
            </div>
          </div>
        );
      })()}

      {toolId === 'dtp-contrast-check' && (() => {
        const l1 = relLuminance(hexToRgb(hexColor));
        const l2 = relLuminance(hexToRgb(bgHex));
        const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
        return (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="flex items-center gap-2">Text <input type="color" value={hexColor} onChange={(e) => setHexColor(e.target.value)} className="w-10 h-9 rounded cursor-pointer" /></label>
              <label className="flex items-center gap-2">Paper / Background <input type="color" value={bgHex} onChange={(e) => setBgHex(e.target.value)} className="w-10 h-9 rounded cursor-pointer" /></label>
            </div>
            <div className="p-6 rounded-xl border border-slate-200 text-center" style={{ backgroundColor: bgHex, color: hexColor }}>
              <p className="text-xl font-bold">Sample Print Headline — Legibility Preview</p>
              <p className="text-xs mt-1">Body text readability test for flyers, visiting cards, and notices.</p>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs flex items-center justify-between">
              <span>Contrast Ratio: <strong className="text-sm">{ratio.toFixed(2)}:1</strong></span>
              <span className={`font-bold ${ratio >= 4.5 ? 'text-emerald-700' : 'text-rose-600'}`}>
                {ratio >= 7 ? 'AAA · Excellent Print Contrast' : ratio >= 4.5 ? 'AA · Good Readable Contrast' : 'Low Contrast — Hard to Read in Print'}
              </span>
            </div>
          </div>
        );
      })()}

      {toolId === 'dtp-password-gen' && (
        <div className="space-y-3">
          <div className="flex items-center gap-3 text-xs">
            <span className="font-semibold">Length: {pwdLen}</span>
            <input type="range" min={6} max={24} value={pwdLen} onChange={(e) => setPwdLen(Number(e.target.value))} className="flex-1" />
            <button type="button" onClick={generatePassword} className="px-3.5 py-2 rounded-xl bg-indigo-600 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer">
              <RefreshCw className="w-3.5 h-3.5" /> Generate
            </button>
          </div>
          <div className="p-4 rounded-xl bg-slate-900 text-emerald-300 font-mono text-lg flex items-center justify-between">
            <span>{pwdOut}</span>
            <button type="button" onClick={() => copyText(pwdOut)} className="px-3 py-1.5 rounded-lg bg-white/10 text-white text-xs font-sans font-semibold cursor-pointer">
              Copy
            </button>
          </div>
        </div>
      )}

      {toolId === 'dtp-qr-scanner' && (
        <div className="space-y-3">
          <label className="block border-2 border-dashed border-slate-200 hover:border-indigo-300 rounded-xl p-6 text-center cursor-pointer bg-slate-50/50">
            <input type="file" accept="image/*" onChange={handleQrImageUpload} className="hidden" />
            <Upload className="w-6 h-6 text-indigo-600 mx-auto mb-1.5" />
            <p className="text-sm font-semibold text-slate-800">Upload a photo or screenshot containing a QR code</p>
          </label>
          {qrDecoded && (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2">
              <p className="text-xs font-bold text-emerald-800">Decoded QR Content:</p>
              <p className="text-sm font-mono break-all text-slate-900">{qrDecoded}</p>
              <button type="button" onClick={() => copyText(qrDecoded)} className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold cursor-pointer">
                Copy Result
              </button>
            </div>
          )}
        </div>
      )}

      {toolId === 'dtp-page-range' && (
        <div className="space-y-3">
          <div className="flex items-center gap-3 text-xs">
            <span className="font-semibold">Document Total Pages:</span>
            <input type="number" min={1} max={100} value={totalPages} onChange={(e) => setTotalPages(Math.max(1, Math.min(100, Number(e.target.value) || 1)))} className="w-20 px-2.5 py-1.5 rounded-lg border border-slate-200" />
          </div>
          <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
            {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => {
              const active = selectedPages.includes(p);
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => togglePage(p)}
                  className={`py-1.5 rounded-lg text-xs font-semibold border cursor-pointer tabular-nums ${active ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-700 border-slate-200'}`}
                >
                  {p}
                </button>
              );
            })}
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs">
            <span>Print Range ({selectedPages.length} pages): <strong className="font-mono text-indigo-700">{buildRangeString(selectedPages) || 'None'}</strong></span>
            <button type="button" onClick={() => copyText(buildRangeString(selectedPages))} className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-semibold cursor-pointer">Copy Range</button>
          </div>
        </div>
      )}

      {toolId === 'dtp-roman-date' && (
        <div className="space-y-4 text-xs">
          <div className="flex items-center gap-3">
            <span className="font-semibold">Number (1–3999):</span>
            <input type="number" min={1} max={3999} value={romanNum} onChange={(e) => setRomanNum(Number(e.target.value) || 1)} className="w-28 px-3 py-2 rounded-xl border border-slate-200" />
            <span className="text-lg font-bold font-serif text-indigo-700">{toRoman(romanNum)}</span>
          </div>
          <div className="grid sm:grid-cols-2 gap-2.5">
            {[
              new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' }),
              new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }),
            ].map((fmt) => (
              <button key={fmt} type="button" onClick={() => copyText(fmt)} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-left hover:border-indigo-300 cursor-pointer">
                <span className="text-slate-400 block text-[10px]">Click to copy formal date</span>
                <strong className="text-slate-900">{fmt}</strong>
              </button>
            ))}
          </div>
        </div>
      )}

      {toolId === 'dtp-checklist' && (
        <div className="space-y-3">
          <textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} className="w-full p-3 rounded-xl border border-slate-200 text-xs" />
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 text-xs">
            {text.split(/\r?\n/).filter((l) => l.trim()).map((line, i) => (
              <div key={i} className="flex items-center gap-2">
                <span className="w-4 h-4 rounded border border-slate-400 bg-white inline-block shrink-0" />
                <span className="text-slate-800">{line.trim()}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {toolId === 'dtp-json-html-clean' && (
        <div className="space-y-3">
          <textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} className="w-full p-3 rounded-xl border border-slate-200 font-mono text-xs" />
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setText(text.replace(/<[^>]*>/g, '').trim())} className="px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold cursor-pointer">
              Strip HTML Tags
            </button>
            <button
              type="button"
              onClick={() => {
                try {
                  setText(JSON.stringify(JSON.parse(text), null, 2));
                  toast.success('JSON formatted!');
                } catch {
                  toast.error('Text is not valid JSON.');
                }
              }}
              className="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold cursor-pointer"
            >
              Format JSON
            </button>
            <button type="button" onClick={() => copyText(text)} className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold cursor-pointer">
              Copy
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
