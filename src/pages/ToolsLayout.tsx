import React from 'react';
import { Link } from 'react-router-dom';
import {
  LayoutGrid,
  FileText,
  Image as ImageIcon,
  Calculator,
  Printer,
  Type,
  ArrowLeft,
} from 'lucide-react';
import { EaziPrintAppIcon } from '../components/EaziPrintAppIcon';

export type ToolCategory = 'all' | 'pdf' | 'image' | 'calc' | 'printables' | 'dtp';

const CATEGORIES: { id: ToolCategory; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'all', label: 'All Tools', icon: LayoutGrid },
  { id: 'pdf', label: 'PDF & Docs', icon: FileText },
  { id: 'image', label: 'Image & Photo', icon: ImageIcon },
  { id: 'calc', label: 'Print Calculators', icon: Calculator },
  { id: 'printables', label: 'QR & Printables', icon: Printer },
  { id: 'dtp', label: 'DTP & Text Desk', icon: Type },
];

export function ToolsLayout({
  children,
  activeCategory = 'all',
  onCategoryChange,
  counts,
}: {
  children: React.ReactNode;
  activeCategory?: ToolCategory;
  onCategoryChange?: (category: ToolCategory) => void;
  counts?: Partial<Record<ToolCategory, number>>;
}) {
  return (
    <div className="fixed inset-0 z-50 bg-slate-50 text-slate-900 font-sans flex overflow-hidden antialiased">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex flex-col h-full p-4 bg-white border-r border-slate-200 w-[256px] shrink-0">
        <Link to="/" className="flex items-center gap-2.5 px-2 pt-1 pb-6">
          <EaziPrintAppIcon size={28} withText={false} />
          <span className="text-base font-bold text-slate-900 tracking-tight whitespace-nowrap">
            EaziPrints Tools
          </span>
        </Link>

        <nav className="flex-1 space-y-1 overflow-y-auto">
          {CATEGORIES.map(({ id, label, icon: Icon }) => {
            const active = activeCategory === id;
            const count = counts?.[id];
            return (
              <button
                key={id}
                type="button"
                onClick={() => onCategoryChange?.(id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-sm transition text-left cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-indigo-50 text-indigo-700 font-semibold'
                    : 'text-slate-600 font-medium hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{label}</span>
                </span>
                {typeof count === 'number' && (
                  <span
                    className={`text-xs tabular-nums ${
                      active ? 'text-indigo-600 font-semibold' : 'text-slate-400'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="pt-3 border-t border-slate-100 space-y-2">
          <div className="px-3 py-2 rounded-xl bg-slate-50 text-[11px] text-slate-500 leading-relaxed">
            100% browser-powered. Files stay on your device with zero server load.
          </div>
          <Link
            to="/"
            className="flex items-center gap-2 px-3 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-50 rounded-xl transition whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Home</span>
          </Link>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col overflow-auto">
        {/* Mobile Header */}
        <header className="md:hidden bg-white border-b border-slate-200 sticky top-0 z-40 px-4 py-3 space-y-3 shrink-0">
          <div className="flex items-center justify-between">
            <Link to="/" className="flex items-center gap-2">
              <EaziPrintAppIcon size={24} withText={false} />
              <span className="text-sm font-bold text-slate-900">EaziPrints Tools</span>
            </Link>
            <Link to="/" className="text-xs font-medium text-slate-500 hover:text-slate-900">
              Back
            </Link>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {CATEGORIES.map(({ id, label }) => {
              const count = counts?.[id];
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onCategoryChange?.(id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition whitespace-nowrap shrink-0 cursor-pointer ${
                    activeCategory === id
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                  {typeof count === 'number' ? ` (${count})` : ''}
                </button>
              );
            })}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 md:p-8 max-w-6xl mx-auto w-full">
          {children}
        </main>
      </div>
    </div>
  );
}
