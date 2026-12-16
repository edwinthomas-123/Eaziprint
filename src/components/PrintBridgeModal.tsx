import React from 'react';
import { X, Printer } from 'lucide-react';
import { WindowsPrinterManager } from './WindowsPrinterManager';

interface PrintBridgeModalProps {
  isOpen: boolean;
  onClose: () => void;
  shopId?: string;
  shopName?: string;
  mappedPrinters?: Array<{
    id: string;
    name: string;
    mappedServices: string[];
    testPrinted?: boolean;
  }>;
  onPrintersImported?: (printers: Array<{ name: string; isDefault?: boolean }>) => void;
  onPrintersUpdated?: (printers: Array<{
    id: string;
    name: string;
    mappedServices: string[];
    testPrinted?: boolean;
  }>) => void;
  onRelayOnlineChange?: (online: boolean) => void;
}

export function PrintBridgeModal({
  isOpen,
  onClose,
  shopId,
  shopName,
  mappedPrinters,
  onPrintersImported,
  onPrintersUpdated,
  onRelayOnlineChange,
}: PrintBridgeModalProps) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/70 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        className="bg-slate-50 rounded-3xl max-w-3xl w-full shadow-2xl border border-slate-200/90 overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Top Bar */}
        <div className="bg-slate-900 px-5 py-4 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/20 border border-indigo-400/40 text-indigo-300 flex items-center justify-center shrink-0">
              <Printer className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-white truncate">
                {shopName ? `${shopName} — Printer Setup` : 'Windows Printer Setup'}
              </h3>
              <p className="text-[11px] text-slate-400 truncate">
                Windows 7 / 8 / 10 / 11 · Connect once, prints automatically every day
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer shrink-0"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Windows Printer Setup Content */}
        <div className="p-4 sm:p-5 overflow-y-auto">
          <WindowsPrinterManager
            shopId={shopId || ''}
            mappedPrinters={mappedPrinters}
            onRelayOnlineChange={onRelayOnlineChange}
            onPrintersUpdated={(updated) => {
              onPrintersUpdated?.(updated);
              onPrintersImported?.(updated.map((p) => ({ name: p.name })));
            }}
          />
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-white border-t border-slate-200 flex items-center justify-between shrink-0">
          <span className="text-[11px] text-slate-500">
            Windows Stage 1 · Only connected physical printers appear here.
          </span>
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs transition cursor-pointer shadow-xs"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
