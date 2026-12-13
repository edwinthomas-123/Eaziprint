import React, { useState } from 'react';
import { ArrowLeft, Copy, Check } from 'lucide-react';
import toast from 'react-hot-toast';

export type BrowserCalcToolId =
  | 'calc-paper-sizes'
  | 'calc-book-spine'
  | 'calc-gsm-weight'
  | 'calc-bleed-trim'
  | 'calc-profit-margin'
  | 'calc-gst-tax'
  | 'calc-banner-sqft'
  | 'calc-sticker-yield'
  | 'calc-ream-stock'
  | 'calc-ink-cost'
  | 'calc-binding-cost'
  | 'calc-photo-ratio'
  | 'calc-px-mm-dpi'
  | 'calc-duplex-saver'
  | 'calc-unit-length'
  | 'calc-num-words';

interface Props {
  toolId: BrowserCalcToolId;
  title: string;
  desc: string;
  onBack: () => void;
}

const PAPER_TABLE = [
  { name: 'A0', mm: '841 × 1189', in: '33.1 × 46.8', px300: '9933 × 14043' },
  { name: 'A1', mm: '594 × 841', in: '23.4 × 33.1', px300: '7016 × 9933' },
  { name: 'A2', mm: '420 × 594', in: '16.5 × 23.4', px300: '4961 × 7016' },
  { name: 'A3', mm: '297 × 420', in: '11.7 × 16.5', px300: '3508 × 4961' },
  { name: 'A4', mm: '210 × 297', in: '8.27 × 11.69', px300: '2480 × 3508' },
  { name: 'A5', mm: '148 × 210', in: '5.83 × 8.27', px300: '1748 × 2480' },
  { name: 'A6', mm: '105 × 148', in: '4.13 × 5.83', px300: '1240 × 1748' },
  { name: 'Letter', mm: '215.9 × 279.4', in: '8.5 × 11.0', px300: '2550 × 3300' },
  { name: 'Legal', mm: '215.9 × 355.6', in: '8.5 × 14.0', px300: '2550 × 4200' },
  { name: '4×6 Photo', mm: '102 × 152', in: '4.0 × 6.0', px300: '1200 × 1800' },
  { name: '5×7 Photo', mm: '127 × 178', in: '5.0 × 7.0', px300: '1500 × 2100' },
  { name: 'Passport (India)', mm: '35 × 45', in: '1.38 × 1.77', px300: '413 × 531' },
  { name: 'Visiting Card', mm: '90 × 54', in: '3.54 × 2.13', px300: '1063 × 638' },
];

function numberToIndianWords(num: number): string {
  const n = Math.floor(Math.abs(num));
  if (n === 0) return 'Zero';
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const twoDigits = (x: number) => (x < 20 ? ones[x] : `${tens[Math.floor(x / 10)]}${x % 10 ? ' ' + ones[x % 10] : ''}`);
  const threeDigits = (x: number) => {
    const h = Math.floor(x / 100);
    const r = x % 100;
    return `${h ? ones[h] + ' Hundred' : ''}${h && r ? ' ' : ''}${r ? twoDigits(r) : ''}`;
  };
  const crore = Math.floor(n / 10000000);
  const lakh = Math.floor((n % 10000000) / 100000);
  const thousand = Math.floor((n % 100000) / 1000);
  const rest = n % 1000;
  const parts: string[] = [];
  if (crore) parts.push(`${twoDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (rest) parts.push(threeDigits(rest));
  return parts.join(' ').trim();
}

export function BrowserPrintCalculatorTool({ toolId, title, desc, onBack }: Props) {
  const [a, setA] = useState<number>(100);
  const [b, setB] = useState<number>(80);
  const [c, setC] = useState<number>(3);
  const [d, setD] = useState<number>(2);
  const [mode, setMode] = useState<string>('exclusive');
  const [unit, setUnit] = useState<string>('mm');
  const [copied, setCopied] = useState(false);

  const copyResult = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    toast.success('Copied result!');
    setTimeout(() => setCopied(false), 1800);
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
        <p className="text-xs text-slate-500 mt-0.5">{desc}</p>
      </div>

      {toolId === 'calc-paper-sizes' && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3">Format</th>
                <th className="py-2.5 px-3">Millimeters</th>
                <th className="py-2.5 px-3">Inches</th>
                <th className="py-2.5 px-3">300 DPI Pixels</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {PAPER_TABLE.map((row) => (
                <tr key={row.name} className="hover:bg-slate-50">
                  <td className="py-2 px-3 font-bold text-slate-900">{row.name}</td>
                  <td className="py-2 px-3 text-slate-600">{row.mm} mm</td>
                  <td className="py-2 px-3 text-slate-600">{row.in} in</td>
                  <td className="py-2 px-3 font-mono text-indigo-700">{row.px300} px</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {toolId === 'calc-book-spine' && (
        <div className="space-y-4">
          <div className="grid sm:grid-cols-3 gap-3 text-xs">
            <label className="block">
              <span className="font-semibold text-slate-700">Total Pages (Double-sided)</span>
              <input type="number" min={4} value={a} onChange={(e) => setA(Number(e.target.value) || 0)} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
            </label>
            <label className="block">
              <span className="font-semibold text-slate-700">Paper GSM (e.g. 75 / 80 / 100)</span>
              <input type="number" min={50} value={b} onChange={(e) => setB(Number(e.target.value) || 75)} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
            </label>
            <label className="block">
              <span className="font-semibold text-slate-700">Cover Thickness (mm)</span>
              <input type="number" step={0.1} min={0} value={c} onChange={(e) => setC(Number(e.target.value) || 0)} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
            </label>
          </div>
          {(() => {
            const sheets = Math.ceil(a / 2);
            const caliperMm = (b / 1000) * 1.25;
            const spine = sheets * caliperMm + c * 0.5;
            return (
              <div className="p-4 rounded-xl bg-indigo-50 border border-indigo-200 flex items-center justify-between">
                <div>
                  <span className="text-xs text-indigo-700 block">Estimated Spine Width</span>
                  <strong className="text-2xl text-indigo-950 tabular-nums">{spine.toFixed(2)} mm</strong>
                  <span className="text-xs text-indigo-700 block mt-0.5">{sheets} physical sheets · {(spine / 25.4).toFixed(3)} in</span>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {toolId === 'calc-gsm-weight' && (
        <div className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3 text-xs">
            <label className="block">
              <span className="font-semibold text-slate-700">Paper GSM (g/m²)</span>
              <input type="number" min={40} value={b} onChange={(e) => setB(Number(e.target.value) || 75)} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
            </label>
            <label className="block">
              <span className="font-semibold text-slate-700">Number of A4 Sheets</span>
              <input type="number" min={1} value={a * 5} onChange={(e) => setA(Math.max(1, Math.round((Number(e.target.value) || 500) / 5)))} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
            </label>
          </div>
          {(() => {
            const sheets = a * 5;
            const a4AreaM2 = 0.21 * 0.297;
            const totalKg = (sheets * a4AreaM2 * b) / 1000;
            const bondLb = (b * 0.266).toFixed(1);
            const textLb = (b * 0.675).toFixed(1);
            return (
              <div className="grid sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-slate-500 block">Bundle Weight</span>
                  <strong className="text-lg text-slate-900 tabular-nums">{totalKg.toFixed(2)} kg</strong>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-slate-500 block">US Bond Equivalent</span>
                  <strong className="text-lg text-slate-900 tabular-nums">{bondLb} lb</strong>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-slate-500 block">US Text Equivalent</span>
                  <strong className="text-lg text-slate-900 tabular-nums">{textLb} lb</strong>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {toolId === 'calc-bleed-trim' && (
        <div className="space-y-4">
          <div className="grid sm:grid-cols-3 gap-3 text-xs">
            <label className="block">
              <span className="font-semibold text-slate-700">Trim Width (mm)</span>
              <input type="number" value={a} onChange={(e) => setA(Number(e.target.value) || 0)} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
            </label>
            <label className="block">
              <span className="font-semibold text-slate-700">Trim Height (mm)</span>
              <input type="number" value={b} onChange={(e) => setB(Number(e.target.value) || 0)} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
            </label>
            <label className="block">
              <span className="font-semibold text-slate-700">Bleed (mm per edge)</span>
              <input type="number" value={c} onChange={(e) => setC(Number(e.target.value) || 0)} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
            </label>
          </div>
          <div className="grid sm:grid-cols-3 gap-3 text-xs">
            <div className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-200">
              <span className="text-indigo-700 block">Full Canvas With Bleed</span>
              <strong className="text-base text-indigo-950 tabular-nums">{a + c * 2} × {b + c * 2} mm</strong>
            </div>
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200">
              <span className="text-emerald-700 block">Safe Text Zone (-{c}mm)</span>
              <strong className="text-base text-emerald-950 tabular-nums">{Math.max(0, a - c * 2)} × {Math.max(0, b - c * 2)} mm</strong>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-slate-500 block">300 DPI Export Size</span>
              <strong className="text-base text-slate-900 tabular-nums">
                {Math.round(((a + c * 2) / 25.4) * 300)} × {Math.round(((b + c * 2) / 25.4) * 300)} px
              </strong>
            </div>
          </div>
        </div>
      )}

      {toolId === 'calc-profit-margin' && (
        <div className="space-y-4">
          <div className="grid sm:grid-cols-4 gap-3 text-xs">
            <label className="block">
              <span className="font-semibold text-slate-700">Total Pages</span>
              <input type="number" value={a} onChange={(e) => setA(Number(e.target.value) || 0)} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
            </label>
            <label className="block">
              <span className="font-semibold text-slate-700">Sell Price / Page (₹)</span>
              <input type="number" step={0.1} value={d} onChange={(e) => setD(Number(e.target.value) || 0)} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
            </label>
            <label className="block">
              <span className="font-semibold text-slate-700">Paper+Ink Cost / Page (₹)</span>
              <input type="number" step={0.1} value={c / 3} onChange={(e) => setC((Number(e.target.value) || 0) * 3)} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
            </label>
            <label className="block">
              <span className="font-semibold text-slate-700">Discount (%)</span>
              <input type="number" min={0} max={80} value={b > 80 ? 10 : b} onChange={(e) => setB(Number(e.target.value) || 0)} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
            </label>
          </div>
          {(() => {
            const disc = b > 80 ? 10 : b;
            const costUnit = c / 3;
            const gross = a * d;
            const net = gross * (1 - disc / 100);
            const cost = a * costUnit;
            const profit = net - cost;
            const margin = net > 0 ? (profit / net) * 100 : 0;
            return (
              <div className="grid sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-slate-500 block">Customer Final Total</span>
                  <strong className="text-lg text-slate-900 tabular-nums">₹{net.toFixed(2)}</strong>
                </div>
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200">
                  <span className="text-emerald-700 block">Net Shop Profit</span>
                  <strong className="text-lg text-emerald-900 tabular-nums">₹{profit.toFixed(2)}</strong>
                </div>
                <div className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-200">
                  <span className="text-indigo-700 block">Profit Margin</span>
                  <strong className="text-lg text-indigo-900 tabular-nums">{margin.toFixed(1)}%</strong>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {toolId === 'calc-gst-tax' && (
        <div className="space-y-4">
          <div className="grid sm:grid-cols-3 gap-3 text-xs">
            <label className="block">
              <span className="font-semibold text-slate-700">Amount (₹)</span>
              <input type="number" value={a} onChange={(e) => setA(Number(e.target.value) || 0)} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
            </label>
            <label className="block">
              <span className="font-semibold text-slate-700">GST Rate (%)</span>
              <select value={b > 28 ? 18 : b} onChange={(e) => setB(Number(e.target.value))} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">
                <option value={5}>5%</option>
                <option value={12}>12%</option>
                <option value={18}>18%</option>
                <option value={28}>28%</option>
              </select>
            </label>
            <label className="block">
              <span className="font-semibold text-slate-700">Calculation Mode</span>
              <select value={mode} onChange={(e) => setMode(e.target.value)} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">
                <option value="exclusive">Add GST to Base</option>
                <option value="inclusive">Extract GST from Total</option>
              </select>
            </label>
          </div>
          {(() => {
            const rate = b > 28 ? 18 : b;
            const base = mode === 'exclusive' ? a : a / (1 + rate / 100);
            const gst = mode === 'exclusive' ? base * (rate / 100) : a - base;
            const total = base + gst;
            return (
              <div className="grid sm:grid-cols-4 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-slate-500 block">Taxable Value</span>
                  <strong className="text-base text-slate-900 tabular-nums">₹{base.toFixed(2)}</strong>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-slate-500 block">CGST ({rate / 2}%)</span>
                  <strong className="text-base text-slate-900 tabular-nums">₹{(gst / 2).toFixed(2)}</strong>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-slate-500 block">SGST ({rate / 2}%)</span>
                  <strong className="text-base text-slate-900 tabular-nums">₹{(gst / 2).toFixed(2)}</strong>
                </div>
                <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200">
                  <span className="text-indigo-700 block">Grand Total</span>
                  <strong className="text-base text-indigo-950 tabular-nums">₹{total.toFixed(2)}</strong>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {toolId === 'calc-banner-sqft' && (
        <div className="space-y-4">
          <div className="grid sm:grid-cols-3 gap-3 text-xs">
            <label className="block">
              <span className="font-semibold text-slate-700">Width (ft)</span>
              <input type="number" step={0.5} value={c} onChange={(e) => setC(Number(e.target.value) || 0)} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
            </label>
            <label className="block">
              <span className="font-semibold text-slate-700">Height (ft)</span>
              <input type="number" step={0.5} value={d} onChange={(e) => setD(Number(e.target.value) || 0)} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
            </label>
            <label className="block">
              <span className="font-semibold text-slate-700">Rate per Sq.Ft (₹)</span>
              <input type="number" value={b > 200 ? 25 : b} onChange={(e) => setB(Number(e.target.value) || 0)} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
            </label>
          </div>
          {(() => {
            const area = c * d;
            const rate = b > 200 ? 25 : b;
            return (
              <div className="grid sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-slate-500 block">Total Area</span>
                  <strong className="text-lg text-slate-900 tabular-nums">{area.toFixed(2)} sq.ft</strong>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-slate-500 block">Metric Area</span>
                  <strong className="text-lg text-slate-900 tabular-nums">{(area * 0.0929).toFixed(2)} sq.m</strong>
                </div>
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200">
                  <span className="text-emerald-700 block">Banner Price</span>
                  <strong className="text-lg text-emerald-900 tabular-nums">₹{(area * rate).toFixed(2)}</strong>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {toolId === 'calc-sticker-yield' && (
        <div className="space-y-4">
          <div className="grid sm:grid-cols-4 gap-3 text-xs">
            <label className="block">
              <span className="font-semibold text-slate-700">Sheet W (mm)</span>
              <input type="number" value={a === 100 ? 210 : a} onChange={(e) => setA(Number(e.target.value) || 210)} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
            </label>
            <label className="block">
              <span className="font-semibold text-slate-700">Sheet H (mm)</span>
              <input type="number" value={b === 80 ? 297 : b} onChange={(e) => setB(Number(e.target.value) || 297)} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
            </label>
            <label className="block">
              <span className="font-semibold text-slate-700">Sticker W (mm)</span>
              <input type="number" value={c === 3 ? 50 : c} onChange={(e) => setC(Number(e.target.value) || 50)} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
            </label>
            <label className="block">
              <span className="font-semibold text-slate-700">Sticker H (mm)</span>
              <input type="number" value={d === 2 ? 30 : d} onChange={(e) => setD(Number(e.target.value) || 30)} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
            </label>
          </div>
          {(() => {
            const sw = (a === 100 ? 210 : a) - 10;
            const sh = (b === 80 ? 297 : b) - 10;
            const lw = (c === 3 ? 50 : c) + 2;
            const lh = (d === 2 ? 30 : d) + 2;
            const normal = Math.floor(sw / lw) * Math.floor(sh / lh);
            const rotated = Math.floor(sw / lh) * Math.floor(sh / lw);
            const best = Math.max(normal, rotated);
            return (
              <div className="p-4 rounded-xl bg-indigo-50 border border-indigo-200 text-xs">
                <span className="text-indigo-700 block">Optimal Yield per Sheet (with 5mm border &amp; 2mm gap)</span>
                <strong className="text-2xl text-indigo-950 tabular-nums">{best} stickers / sheet</strong>
                <span className="text-indigo-700 block mt-0.5">
                  Portrait layout: {normal} · Rotated 90°: {rotated}
                </span>
              </div>
            );
          })()}
        </div>
      )}

      {toolId === 'calc-ream-stock' && (
        <div className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3 text-xs">
            <label className="block">
              <span className="font-semibold text-slate-700">Total Physical Sheets Needed</span>
              <input type="number" value={a * 10} onChange={(e) => setA((Number(e.target.value) || 0) / 10)} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
            </label>
            <label className="block">
              <span className="font-semibold text-slate-700">Cost per Ream (500 sheets, ₹)</span>
              <input type="number" value={b === 80 ? 280 : b} onChange={(e) => setB(Number(e.target.value) || 0)} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
            </label>
          </div>
          {(() => {
            const sheets = Math.max(0, Math.round(a * 10));
            const reams = Math.ceil(sheets / 500);
            const boxes = (reams / 5).toFixed(1);
            const cost = reams * (b === 80 ? 280 : b);
            return (
              <div className="grid sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-slate-500 block">Reams Needed (500/ream)</span>
                  <strong className="text-lg text-slate-900 tabular-nums">{reams} reams</strong>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-slate-500 block">Carton Boxes (5 reams/box)</span>
                  <strong className="text-lg text-slate-900 tabular-nums">{boxes} boxes</strong>
                </div>
                <div className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-200">
                  <span className="text-indigo-700 block">Paper Budget</span>
                  <strong className="text-lg text-indigo-950 tabular-nums">₹{cost.toFixed(0)}</strong>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {toolId === 'calc-ink-cost' && (
        <div className="space-y-4">
          <div className="grid sm:grid-cols-3 gap-3 text-xs">
            <label className="block">
              <span className="font-semibold text-slate-700">Ink Bottle / Toner Price (₹)</span>
              <input type="number" value={a === 100 ? 650 : a} onChange={(e) => setA(Number(e.target.value) || 0)} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
            </label>
            <label className="block">
              <span className="font-semibold text-slate-700">Rated Page Yield</span>
              <input type="number" value={b === 80 ? 4500 : b} onChange={(e) => setB(Number(e.target.value) || 1)} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
            </label>
            <label className="block">
              <span className="font-semibold text-slate-700">Coverage Multiplier (1=5% text, 3=photo)</span>
              <input type="number" step={0.5} min={0.5} value={d} onChange={(e) => setD(Number(e.target.value) || 1)} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
            </label>
          </div>
          {(() => {
            const price = a === 100 ? 650 : a;
            const yieldP = b === 80 ? 4500 : Math.max(1, b);
            const cpp = (price / yieldP) * d;
            return (
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs">
                <span className="text-emerald-700 block">Estimated Ink / Toner Cost Per Page</span>
                <strong className="text-2xl text-emerald-950 tabular-nums">₹{cpp.toFixed(2)} / page</strong>
                <span className="text-emerald-700 block mt-0.5">Cost for 1,000 pages: ₹{(cpp * 1000).toFixed(0)}</span>
              </div>
            );
          })()}
        </div>
      )}

      {toolId === 'calc-binding-cost' && (
        <div className="space-y-4">
          <div className="grid sm:grid-cols-3 gap-3 text-xs">
            <label className="block">
              <span className="font-semibold text-slate-700">Binding / Lamination Type</span>
              <select value={mode} onChange={(e) => setMode(e.target.value)} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">
                <option value="exclusive">Spiral Binding (₹30)</option>
                <option value="wiro">Wiro Metal Binding (₹55)</option>
                <option value="hard">Hardbound Project Book (₹180)</option>
                <option value="lamA4">A4 Lamination Pouch (₹25)</option>
                <option value="lamID">ID Card Lamination (₹15)</option>
              </select>
            </label>
            <label className="block">
              <span className="font-semibold text-slate-700">Quantity</span>
              <input type="number" min={1} value={c} onChange={(e) => setC(Number(e.target.value) || 1)} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
            </label>
            <label className="block">
              <span className="font-semibold text-slate-700">Extra Cover Sheet (₹/unit)</span>
              <input type="number" min={0} value={d * 5} onChange={(e) => setD((Number(e.target.value) || 0) / 5)} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
            </label>
          </div>
          {(() => {
            const rates: Record<string, number> = { exclusive: 30, wiro: 55, hard: 180, lamA4: 25, lamID: 15 };
            const unitRate = (rates[mode] || 30) + d * 5;
            return (
              <div className="p-4 rounded-xl bg-indigo-50 border border-indigo-200 text-xs">
                <span className="text-indigo-700 block">Estimated Total Job Charge</span>
                <strong className="text-2xl text-indigo-950 tabular-nums">₹{(unitRate * c).toFixed(2)}</strong>
                <span className="text-indigo-700 block mt-0.5">₹{unitRate.toFixed(2)} per unit × {c}</span>
              </div>
            );
          })()}
        </div>
      )}

      {toolId === 'calc-photo-ratio' && (
        <div className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3 text-xs">
            <label className="block">
              <span className="font-semibold text-slate-700">Photo Width (px)</span>
              <input type="number" value={a === 100 ? 4000 : a} onChange={(e) => setA(Number(e.target.value) || 1)} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
            </label>
            <label className="block">
              <span className="font-semibold text-slate-700">Photo Height (px)</span>
              <input type="number" value={b === 80 ? 3000 : b} onChange={(e) => setB(Number(e.target.value) || 1)} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
            </label>
          </div>
          {(() => {
            const w = a === 100 ? 4000 : Math.max(1, a);
            const h = b === 80 ? 3000 : Math.max(1, b);
            const ratio = Math.max(w, h) / Math.min(w, h);
            const sizes = [
              { label: '4×6 Photo (3:2)', r: 1.5 },
              { label: '5×7 Photo', r: 1.4 },
              { label: '8×10 Photo', r: 1.25 },
              { label: 'A4 Sheet', r: 1.414 },
              { label: 'Square 1:1', r: 1.0 },
            ];
            return (
              <div className="grid sm:grid-cols-2 gap-2.5 text-xs">
                {sizes.map((s) => {
                  const diffPct = Math.abs(1 - ratio / s.r) * 100;
                  return (
                    <div key={s.label} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                      <span className="font-semibold text-slate-800">{s.label}</span>
                      <span className={`font-bold ${diffPct < 4 ? 'text-emerald-700' : 'text-amber-700'}`}>
                        {diffPct < 4 ? 'Exact Fit' : `~${diffPct.toFixed(0)}% edge crop`}
                      </span>
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </div>
      )}

      {toolId === 'calc-px-mm-dpi' && (
        <div className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3 text-xs">
            <label className="block">
              <span className="font-semibold text-slate-700">Pixels (px)</span>
              <input type="number" value={a === 100 ? 2480 : a} onChange={(e) => setA(Number(e.target.value) || 0)} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
            </label>
            <label className="block">
              <span className="font-semibold text-slate-700">Print DPI</span>
              <input type="number" value={b === 80 ? 300 : b} onChange={(e) => setB(Number(e.target.value) || 300)} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
            </label>
          </div>
          {(() => {
            const px = a === 100 ? 2480 : a;
            const dpi = b === 80 ? 300 : Math.max(1, b);
            const inches = px / dpi;
            return (
              <div className="grid sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-slate-500 block">Millimeters</span>
                  <strong className="text-lg text-slate-900 tabular-nums">{(inches * 25.4).toFixed(1)} mm</strong>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-slate-500 block">Centimeters</span>
                  <strong className="text-lg text-slate-900 tabular-nums">{(inches * 2.54).toFixed(2)} cm</strong>
                </div>
                <div className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-200">
                  <span className="text-indigo-700 block">Inches</span>
                  <strong className="text-lg text-indigo-950 tabular-nums">{inches.toFixed(2)} in</strong>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {toolId === 'calc-duplex-saver' && (
        <div className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3 text-xs">
            <label className="block">
              <span className="font-semibold text-slate-700">Document Pages</span>
              <input type="number" value={a} onChange={(e) => setA(Number(e.target.value) || 0)} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
            </label>
            <label className="block">
              <span className="font-semibold text-slate-700">Copies</span>
              <input type="number" min={1} value={c} onChange={(e) => setC(Number(e.target.value) || 1)} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
            </label>
          </div>
          {(() => {
            const single = a * c;
            const duplex = Math.ceil(a / 2) * c;
            const twoUpDuplex = Math.ceil(a / 4) * c;
            return (
              <div className="grid sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-slate-500 block">Single-Sided</span>
                  <strong className="text-lg text-slate-900 tabular-nums">{single} sheets</strong>
                </div>
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200">
                  <span className="text-emerald-700 block">Double-Sided (Saves {single - duplex})</span>
                  <strong className="text-lg text-emerald-950 tabular-nums">{duplex} sheets</strong>
                </div>
                <div className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-200">
                  <span className="text-indigo-700 block">2-Up + Duplex (Saves {single - twoUpDuplex})</span>
                  <strong className="text-lg text-indigo-950 tabular-nums">{twoUpDuplex} sheets</strong>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {toolId === 'calc-unit-length' && (
        <div className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3 text-xs">
            <label className="block">
              <span className="font-semibold text-slate-700">Value</span>
              <input type="number" step={0.1} value={a} onChange={(e) => setA(Number(e.target.value) || 0)} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
            </label>
            <label className="block">
              <span className="font-semibold text-slate-700">From Unit</span>
              <select value={unit} onChange={(e) => setUnit(e.target.value)} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">
                <option value="mm">Millimeters (mm)</option>
                <option value="cm">Centimeters (cm)</option>
                <option value="in">Inches (in)</option>
                <option value="ft">Feet (ft)</option>
                <option value="pt">Points (pt)</option>
              </select>
            </label>
          </div>
          {(() => {
            const toMm: Record<string, number> = { mm: 1, cm: 10, in: 25.4, ft: 304.8, pt: 25.4 / 72 };
            const mm = a * (toMm[unit] || 1);
            return (
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs tabular-nums">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200"><span className="text-slate-500 block">mm</span><strong>{mm.toFixed(2)}</strong></div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200"><span className="text-slate-500 block">cm</span><strong>{(mm / 10).toFixed(3)}</strong></div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200"><span className="text-slate-500 block">inches</span><strong>{(mm / 25.4).toFixed(3)}</strong></div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200"><span className="text-slate-500 block">feet</span><strong>{(mm / 304.8).toFixed(4)}</strong></div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200"><span className="text-slate-500 block">points (pt)</span><strong>{((mm / 25.4) * 72).toFixed(1)}</strong></div>
              </div>
            );
          })()}
        </div>
      )}

      {toolId === 'calc-num-words' && (
        <div className="space-y-4">
          <label className="block text-xs">
            <span className="font-semibold text-slate-700">Invoice Amount (₹)</span>
            <input type="number" step={0.01} value={a === 100 ? 1450 : a} onChange={(e) => setA(Number(e.target.value) || 0)} className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-mono" />
          </label>
          {(() => {
            const val = a === 100 ? 1450 : a;
            const rupees = Math.floor(Math.abs(val));
            const paise = Math.round((Math.abs(val) - rupees) * 100);
            const text = `Rupees ${numberToIndianWords(rupees)}${paise > 0 ? ` and ${numberToIndianWords(paise)} Paise` : ''} Only`;
            return (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
                <p className="text-sm font-semibold text-slate-900">{text}</p>
                <button
                  type="button"
                  onClick={() => copyResult(text)}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
}
