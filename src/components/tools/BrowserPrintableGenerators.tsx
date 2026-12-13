import React, { useState, useRef } from 'react';
import { ArrowLeft, Printer, Download } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { jsPDF } from 'jspdf';
import toast from 'react-hot-toast';

export type BrowserPrintableToolId =
  | 'gen-wifi-qr'
  | 'gen-upi-qr'
  | 'gen-whatsapp-qr'
  | 'gen-vcard-qr'
  | 'gen-shipping-label'
  | 'gen-name-badge'
  | 'gen-shop-sign'
  | 'gen-certificate'
  | 'gen-visiting-card'
  | 'gen-price-tags'
  | 'gen-calendar'
  | 'gen-timetable'
  | 'gen-invoice'
  | 'gen-token-sheet';

interface Props {
  toolId: BrowserPrintableToolId;
  title: string;
  desc: string;
  onBack: () => void;
}

export function BrowserPrintableGeneratorTool({ toolId, title, desc, onBack }: Props) {
  const previewRef = useRef<HTMLDivElement | null>(null);

  // Shared editable fields
  const [f1, setF1] = useState('EaziPrints Counter');
  const [f2, setF2] = useState('eaziprints@upi');
  const [f3, setF3] = useState('+91 98765 43210');
  const [f4, setF4] = useState('Main Road, Ernakulam, Kerala 682011');
  const [f5, setF5] = useState('WPA');
  const [f6, setF6] = useState('Hi, I would like to print a document.');
  const [numA, setNumA] = useState(1);
  const [numB, setNumB] = useState(24);
  const [month, setMonth] = useState(new Date().getMonth());
  const [year, setYear] = useState(new Date().getFullYear());
  const [signPreset, setSignPreset] = useState('UPI PAYMENTS ACCEPTED HERE');
  const [signBg, setSignBg] = useState('#0f172a');

  const printPreview = () => {
    const html = previewRef.current?.innerHTML;
    if (!html) return;
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (!doc) {
      document.body.removeChild(iframe);
      window.print();
      return;
    }
    doc.open();
    doc.write(`<!doctype html><html><head><title>${title}</title>
      <style>
        body { font-family: system-ui, -apple-system, sans-serif; margin: 16px; color: #0f172a; }
        * { box-sizing: border-box; }
        .grid-2 { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; }
        .grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
        .grid-4 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
        table { width: 100%; border-collapse: collapse; }
        th, td { border: 1px solid #cbd5e1; padding: 8px; font-size: 12px; text-align: left; }
        @media print { body { margin: 0; } }
      </style>
    </head><body>${html}</body></html>`);
    doc.close();
    setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        setTimeout(() => {
          if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
        }, 1500);
      }
    }, 250);
  };

  const downloadQuickPdf = () => {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    doc.setFontSize(18);
    doc.text(f1 || title, 105, 24, { align: 'center' });
    doc.setFontSize(12);
    doc.text(f2 || '', 105, 36, { align: 'center' });
    doc.text(f3 || '', 105, 46, { align: 'center' });
    doc.text(f4 || '', 105, 56, { align: 'center' });
    doc.save(`${toolId}.pdf`);
    toast.success('PDF saved! Use "Print Sheet" for full styled layout.');
  };

  const qrValue = (() => {
    if (toolId === 'gen-wifi-qr') return `WIFI:T:${f5};S:${f1};P:${f2};;`;
    if (toolId === 'gen-upi-qr') return `upi://pay?pa=${encodeURIComponent(f2)}&pn=${encodeURIComponent(f1)}&cu=INR`;
    if (toolId === 'gen-whatsapp-qr') {
      const digits = f3.replace(/\D/g, '');
      return `https://wa.me/${digits}?text=${encodeURIComponent(f6)}`;
    }
    if (toolId === 'gen-vcard-qr') {
      return `BEGIN:VCARD\nVERSION:3.0\nFN:${f1}\nTEL:${f3}\nEMAIL:${f2}\nADR:${f4}\nEND:VCARD`;
    }
    return f1;
  })();

  const isQrTool = ['gen-wifi-qr', 'gen-upi-qr', 'gen-whatsapp-qr', 'gen-vcard-qr'].includes(toolId);

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
      <div className="border-b border-slate-100 pb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 mb-2 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to all tools
          </button>
          <h2 className="text-lg font-bold text-slate-900">{title}</h2>
          <p className="text-xs text-slate-500 mt-0.5">{desc} Generated locally in your browser.</p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={printPreview}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" /> Print / Save PDF
          </button>
          {!isQrTool && (
            <button
              type="button"
              onClick={downloadQuickPdf}
              className="px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Quick PDF
            </button>
          )}
        </div>
      </div>

      {/* Inputs */}
      <div className="grid sm:grid-cols-2 gap-3 text-xs">
        {toolId === 'gen-wifi-qr' && (
          <>
            <input value={f1} onChange={(e) => setF1(e.target.value)} placeholder="Wi-Fi Network Name (SSID)" className="px-3 py-2 rounded-xl border border-slate-200" />
            <input value={f2} onChange={(e) => setF2(e.target.value)} placeholder="Wi-Fi Password" className="px-3 py-2 rounded-xl border border-slate-200" />
            <select value={f5} onChange={(e) => setF5(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-200 bg-white">
              <option value="WPA">WPA / WPA2</option>
              <option value="WEP">WEP</option>
              <option value="nopass">Open Network</option>
            </select>
          </>
        )}

        {toolId === 'gen-upi-qr' && (
          <>
            <input value={f1} onChange={(e) => setF1(e.target.value)} placeholder="Shop / Payee Name" className="px-3 py-2 rounded-xl border border-slate-200" />
            <input value={f2} onChange={(e) => setF2(e.target.value)} placeholder="UPI ID (e.g. shop@okaxis)" className="px-3 py-2 rounded-xl border border-slate-200" />
          </>
        )}

        {toolId === 'gen-whatsapp-qr' && (
          <>
            <input value={f1} onChange={(e) => setF1(e.target.value)} placeholder="Shop / Business Name" className="px-3 py-2 rounded-xl border border-slate-200" />
            <input value={f3} onChange={(e) => setF3(e.target.value)} placeholder="WhatsApp Number with country code" className="px-3 py-2 rounded-xl border border-slate-200" />
            <input value={f6} onChange={(e) => setF6(e.target.value)} placeholder="Pre-filled message" className="sm:col-span-2 px-3 py-2 rounded-xl border border-slate-200" />
          </>
        )}

        {(toolId === 'gen-vcard-qr' || toolId === 'gen-visiting-card' || toolId === 'gen-shipping-label' || toolId === 'gen-invoice') && (
          <>
            <input value={f1} onChange={(e) => setF1(e.target.value)} placeholder={toolId === 'gen-shipping-label' ? 'Recipient Name' : 'Name / Business Title'} className="px-3 py-2 rounded-xl border border-slate-200" />
            <input value={f2} onChange={(e) => setF2(e.target.value)} placeholder={toolId === 'gen-shipping-label' ? 'Sender Name' : 'Email / Subtitle'} className="px-3 py-2 rounded-xl border border-slate-200" />
            <input value={f3} onChange={(e) => setF3(e.target.value)} placeholder="Phone Number" className="px-3 py-2 rounded-xl border border-slate-200" />
            <input value={f4} onChange={(e) => setF4(e.target.value)} placeholder="Full Address" className="px-3 py-2 rounded-xl border border-slate-200" />
          </>
        )}

        {toolId === 'gen-shop-sign' && (
          <>
            <input value={signPreset} onChange={(e) => setSignPreset(e.target.value)} placeholder="Main Sign Headline" className="px-3 py-2 rounded-xl border border-slate-200 font-bold" />
            <input value={f4} onChange={(e) => setF4(e.target.value)} placeholder="Subtitle / Note" className="px-3 py-2 rounded-xl border border-slate-200" />
            <div className="sm:col-span-2 flex flex-wrap gap-2">
              {['NO PARKING', 'UPI PAYMENTS ACCEPTED', 'PRINT & XEROX OPEN', 'CCTV IN OPERATION', 'PULL / PUSH'].map((p) => (
                <button key={p} type="button" onClick={() => setSignPreset(p)} className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 font-semibold cursor-pointer">
                  {p}
                </button>
              ))}
              {['#0f172a', '#b91c1c', '#047857', '#1d4ed8'].map((col) => (
                <button key={col} type="button" onClick={() => setSignBg(col)} className="w-6 h-6 rounded-full border border-slate-300 cursor-pointer" style={{ backgroundColor: col }} />
              ))}
            </div>
          </>
        )}

        {toolId === 'gen-certificate' && (
          <>
            <input value={f1} onChange={(e) => setF1(e.target.value)} placeholder="Recipient Full Name" className="px-3 py-2 rounded-xl border border-slate-200" />
            <input value={f2} onChange={(e) => setF2(e.target.value)} placeholder="Award / Course Title" className="px-3 py-2 rounded-xl border border-slate-200" />
            <input value={f4} onChange={(e) => setF4(e.target.value)} placeholder="Organization / School Name" className="sm:col-span-2 px-3 py-2 rounded-xl border border-slate-200" />
          </>
        )}

        {(toolId === 'gen-name-badge' || toolId === 'gen-price-tags') && (
          <>
            <input value={f1} onChange={(e) => setF1(e.target.value)} placeholder={toolId === 'gen-price-tags' ? 'Product Name' : 'Event / School Title'} className="px-3 py-2 rounded-xl border border-slate-200" />
            <input value={f2} onChange={(e) => setF2(e.target.value)} placeholder={toolId === 'gen-price-tags' ? 'Price (e.g. ₹199)' : 'Role / Subtitle (e.g. PARTICIPANT)'} className="px-3 py-2 rounded-xl border border-slate-200" />
          </>
        )}

        {toolId === 'gen-calendar' && (
          <>
            <select value={month} onChange={(e) => setMonth(Number(e.target.value))} className="px-3 py-2 rounded-xl border border-slate-200 bg-white">
              {['January','February','March','April','May','June','July','August','September','October','November','December'].map((m, i) => (
                <option key={m} value={i}>{m}</option>
              ))}
            </select>
            <input type="number" value={year} onChange={(e) => setYear(Number(e.target.value) || 2026)} className="px-3 py-2 rounded-xl border border-slate-200" />
          </>
        )}

        {toolId === 'gen-token-sheet' && (
          <>
            <input type="number" min={1} value={numA} onChange={(e) => setNumA(Number(e.target.value) || 1)} placeholder="Start Number" className="px-3 py-2 rounded-xl border border-slate-200" />
            <input type="number" min={1} max={100} value={numB} onChange={(e) => setNumB(Math.min(100, Number(e.target.value) || 24))} placeholder="Count (max 100)" className="px-3 py-2 rounded-xl border border-slate-200" />
            <input value={f1} onChange={(e) => setF1(e.target.value)} placeholder="Token Header / Event Name" className="sm:col-span-2 px-3 py-2 rounded-xl border border-slate-200" />
          </>
        )}
      </div>

      {/* Live Printable Preview */}
      <div className="bg-slate-100 rounded-2xl p-4 sm:p-6 overflow-auto">
        <div ref={previewRef} className="bg-white rounded-xl border border-slate-200 p-6 max-w-2xl mx-auto shadow-xs">
          {isQrTool && (
            <div style={{ textAlign: 'center', padding: '16px 8px' }}>
              <p style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#4f46e5', margin: '0 0 6px' }}>
                {toolId === 'gen-wifi-qr' ? 'FREE WI-FI ACCESS' : toolId === 'gen-upi-qr' ? 'SCAN & PAY VIA UPI' : toolId === 'gen-whatsapp-qr' ? 'MESSAGE US ON WHATSAPP' : 'SAVE CONTACT DETAILS'}
              </p>
              <h3 style={{ fontSize: 24, fontWeight: 800, margin: '0 0 16px' }}>{f1}</h3>
              <div style={{ display: 'inline-block', padding: 16, border: '2px solid #0f172a', borderRadius: 16 }}>
                <QRCodeSVG value={qrValue} size={200} level="M" />
              </div>
              <p style={{ fontSize: 13, color: '#475569', marginTop: 14, fontWeight: 600 }}>
                {toolId === 'gen-wifi-qr' ? `Network: ${f1} · Password: ${f2}` : toolId === 'gen-upi-qr' ? `UPI ID: ${f2}` : toolId === 'gen-whatsapp-qr' ? f3 : `${f3} · ${f2}`}
              </p>
            </div>
          )}

          {toolId === 'gen-shop-sign' && (
            <div style={{ border: `8px solid ${signBg}`, borderRadius: 16, padding: '48px 24px', textAlign: 'center' }}>
              <h1 style={{ fontSize: 40, fontWeight: 900, color: signBg, margin: 0, lineHeight: 1.15 }}>{signPreset}</h1>
              <p style={{ fontSize: 16, color: '#475569', marginTop: 18, fontWeight: 600 }}>{f4}</p>
            </div>
          )}

          {toolId === 'gen-certificate' && (
            <div style={{ border: '6px double #1e293b', padding: '36px 28px', textAlign: 'center' }}>
              <p style={{ fontSize: 12, letterSpacing: '0.2em', textTransform: 'uppercase', color: '#64748b' }}>Certificate of Appreciation</p>
              <p style={{ fontSize: 13, marginTop: 14, color: '#475569' }}>Proudly presented to</p>
              <h2 style={{ fontSize: 30, fontWeight: 800, margin: '10px 0', color: '#0f172a' }}>{f1}</h2>
              <p style={{ fontSize: 14, color: '#334155', margin: '10px 0 24px' }}>For outstanding achievement in <strong>{f2}</strong></p>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 32, paddingTop: 12, borderTop: '1px solid #cbd5e1', fontSize: 12, color: '#475569' }}>
                <span>{f4}</span>
                <span>Date: {new Date().toLocaleDateString()}</span>
              </div>
            </div>
          )}

          {toolId === 'gen-shipping-label' && (
            <div style={{ border: '2px solid #0f172a', padding: 20 }}>
              <div style={{ borderBottom: '2px solid #0f172a', paddingBottom: 12, marginBottom: 12 }}>
                <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase' }}>DELIVER TO:</span>
                <h2 style={{ fontSize: 22, fontWeight: 800, margin: '4px 0' }}>{f1}</h2>
                <p style={{ fontSize: 14, margin: '4px 0' }}>{f4}</p>
                <p style={{ fontSize: 14, fontWeight: 700, margin: '4px 0' }}>Ph: {f3}</p>
              </div>
              <div style={{ fontSize: 12, color: '#475569' }}>
                <strong>FROM:</strong> {f2}
              </div>
            </div>
          )}

          {toolId === 'gen-visiting-card' && (
            <div className="grid-2 grid grid-cols-2 gap-3">
              {Array.from({ length: 10 }).map((_, idx) => (
                <div key={idx} style={{ border: '1px dashed #94a3b8', padding: 14, borderRadius: 6 }}>
                  <p style={{ fontWeight: 800, fontSize: 14, margin: 0 }}>{f1}</p>
                  <p style={{ fontSize: 11, color: '#4f46e5', margin: '2px 0 6px' }}>{f2}</p>
                  <p style={{ fontSize: 11, color: '#334155', margin: 0 }}>{f3}</p>
                  <p style={{ fontSize: 10, color: '#64748b', margin: '2px 0 0' }}>{f4}</p>
                </div>
              ))}
            </div>
          )}

          {toolId === 'gen-name-badge' && (
            <div className="grid-2 grid grid-cols-2 gap-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} style={{ border: '2px solid #0f172a', borderRadius: 10, overflow: 'hidden', textAlign: 'center' }}>
                  <div style={{ background: '#0f172a', color: '#fff', padding: '10px 8px', fontWeight: 800, fontSize: 13 }}>{f1}</div>
                  <div style={{ padding: '26px 12px' }}>
                    <div style={{ borderBottom: '1px solid #cbd5e1', height: 26, marginBottom: 8 }} />
                    <span style={{ fontSize: 11, fontWeight: 700, color: '#4f46e5', letterSpacing: '0.08em' }}>{f2}</span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {toolId === 'gen-price-tags' && (
            <div className="grid-3 grid grid-cols-3 gap-2.5">
              {Array.from({ length: 12 }).map((_, i) => (
                <div key={i} style={{ border: '1px dashed #64748b', padding: 12, textAlign: 'center' }}>
                  <p style={{ fontSize: 12, fontWeight: 700, margin: 0 }}>{f1}</p>
                  <p style={{ fontSize: 22, fontWeight: 900, margin: '6px 0 0', color: '#0f172a' }}>{f2}</p>
                </div>
              ))}
            </div>
          )}

          {toolId === 'gen-calendar' && (() => {
            const firstDay = new Date(year, month, 1).getDay();
            const daysInMonth = new Date(year, month + 1, 0).getDate();
            const monthName = new Date(year, month, 1).toLocaleString('default', { month: 'long' });
            const cells = Array.from({ length: firstDay }, () => null).concat(
              Array.from({ length: daysInMonth }, (_, i) => i + 1) as any
            );
            return (
              <div>
                <h3 style={{ fontSize: 20, fontWeight: 800, textAlign: 'center', marginBottom: 12 }}>{monthName} {year}</h3>
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr>{['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((d) => <th key={d} className="border border-slate-300 p-2 bg-slate-50 text-center">{d}</th>)}</tr>
                  </thead>
                  <tbody>
                    {Array.from({ length: Math.ceil(cells.length / 7) }).map((_, r) => (
                      <tr key={r}>
                        {Array.from({ length: 7 }).map((_, c) => (
                          <td key={c} className="border border-slate-300 p-2 h-14 align-top font-semibold">
                            {cells[r * 7 + c] || ''}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          })()}

          {toolId === 'gen-timetable' && (
            <div>
              <h3 style={{ fontSize: 18, fontWeight: 800, textAlign: 'center', marginBottom: 12 }}>Weekly Timetable</h3>
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr>
                    <th className="border border-slate-300 p-2 bg-slate-50">Day</th>
                    {['9–10', '10–11', '11–12', '12–1', '2–3', '3–4'].map((t) => (
                      <th key={t} className="border border-slate-300 p-2 bg-slate-50 text-center">{t}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => (
                    <tr key={day}>
                      <td className="border border-slate-300 p-2 font-bold bg-slate-50">{day}</td>
                      {Array.from({ length: 6 }).map((_, i) => (
                        <td key={i} className="border border-slate-300 p-2 h-10" />
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {toolId === 'gen-invoice' && (
            <div className="space-y-4 text-xs">
              <div className="flex justify-between border-b border-slate-200 pb-3">
                <div>
                  <h3 className="text-lg font-bold text-slate-900">{f1}</h3>
                  <p className="text-slate-600">{f4}</p>
                  <p className="text-slate-600">{f3}</p>
                </div>
                <div className="text-right">
                  <span className="font-bold text-sm uppercase">Tax Invoice / Quote</span>
                  <p className="text-slate-500">Date: {new Date().toLocaleDateString()}</p>
                </div>
              </div>
              <table className="w-full border-collapse">
                <thead>
                  <tr className="bg-slate-50">
                    <th className="border border-slate-300 p-2">Description</th>
                    <th className="border border-slate-300 p-2">Qty</th>
                    <th className="border border-slate-300 p-2">Rate</th>
                    <th className="border border-slate-300 p-2">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {[1, 2, 3, 4].map((r) => (
                    <tr key={r}>
                      <td className="border border-slate-300 p-2 h-8" />
                      <td className="border border-slate-300 p-2" />
                      <td className="border border-slate-300 p-2" />
                      <td className="border border-slate-300 p-2" />
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {toolId === 'gen-token-sheet' && (
            <div className="grid-4 grid grid-cols-4 gap-2">
              {Array.from({ length: Math.max(1, Math.min(100, numB)) }).map((_, i) => (
                <div key={i} style={{ border: '1px dashed #64748b', padding: 10, textAlign: 'center' }}>
                  <p style={{ fontSize: 10, color: '#64748b', margin: 0 }}>{f1}</p>
                  <p style={{ fontSize: 20, fontWeight: 900, margin: '4px 0 0', fontFamily: 'monospace' }}>
                    #{String(numA + i).padStart(3, '0')}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
