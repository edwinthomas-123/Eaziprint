import React from 'react';
import {
  Minus,
  Plus,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  File,
  Copy,
} from 'lucide-react';

export const BwCircleIcon: React.FC<{ size?: number }> = ({ size = 30 }) => (
  <span
    aria-hidden="true"
    className="inline-block rounded-full border border-slate-300 shadow-xs shrink-0"
    style={{
      width: size,
      height: size,
      background: 'linear-gradient(135deg, #0f172a 50%, #f8fafc 50%)',
    }}
  />
);

export const ColorWheelIcon: React.FC<{ size?: number }> = ({ size = 30 }) => (
  <span
    aria-hidden="true"
    className="inline-flex items-center justify-center rounded-full border border-white shadow-xs shrink-0 ring-1 ring-slate-200/80"
    style={{
      width: size,
      height: size,
      background:
        'conic-gradient(#ef4444, #f59e0b, #eab308, #10b981, #06b6d4, #3b82f6, #8b5cf6, #ec4899, #ef4444)',
    }}
  >
    <span
      className="rounded-full bg-white/95"
      style={{ width: Math.round(size * 0.28), height: Math.round(size * 0.28) }}
    />
  </span>
);

export type ScaleModeValue = 'fit' | 'actual' | 'fill' | 'custom';

interface PrintSettingsGridProps {
  color: 'Color' | 'Black & White';
  onColorChange: (color: 'Color' | 'Black & White') => void;
  supportsBw?: boolean;
  supportsColor?: boolean;

  copies: number;
  copiesDisplay?: string;
  onCopiesStep: (delta: number) => void;
  onCopiesInputChange?: (val: string) => void;
  onCopiesBlur?: () => void;

  sides: 'Single' | 'Double';
  onSidesChange: (sides: 'Single' | 'Double') => void;

  orientation: 'Portrait' | 'Landscape';
  onOrientationChange: (orientation: 'Portrait' | 'Landscape') => void;

  scaleMode: ScaleModeValue;
  onScaleModeChange: (mode: 'fit' | 'actual' | 'fill' | 'custom') => void;
  scaleLabels?: {
    fit?: string;
    actual?: string;
    custom?: string;
  };
  actualValue?: 'actual' | 'fill';
  customPercentLabel?: string;

  expanded: boolean;
  onToggleExpanded: () => void;

  extraAdvanced?: React.ReactNode;
}

export const PrintSettingsGrid: React.FC<PrintSettingsGridProps> = ({
  color,
  onColorChange,
  supportsBw = true,
  supportsColor = true,
  copies,
  copiesDisplay,
  onCopiesStep,
  onCopiesInputChange,
  onCopiesBlur,
  sides,
  onSidesChange,
  orientation,
  onOrientationChange,
  scaleMode,
  onScaleModeChange,
  scaleLabels,
  actualValue = 'actual',
  customPercentLabel,
  expanded,
  onToggleExpanded,
  extraAdvanced,
}) => {
  const canSwitchColor = supportsBw && supportsColor;
  const isActualActive =
    scaleMode === 'actual' || scaleMode === 'fill';

  return (
    <div className="space-y-3">
      {/* Row 1: Color/B&W (side-by-side with) Copies */}
      <div className="grid grid-cols-2 gap-3">
        {/* Color / B&W Box */}
        <div className="bg-slate-100/90 border border-slate-200/80 rounded-3xl p-1.5 flex items-stretch">
          {canSwitchColor ? (
            <div className="grid grid-cols-2 gap-1.5 w-full">
              <button
                type="button"
                onClick={() => onColorChange('Black & White')}
                aria-pressed={color === 'Black & White'}
                className={`min-h-[78px] rounded-2xl px-1.5 py-2.5 flex flex-col items-center justify-center gap-1.5 transition cursor-pointer active:scale-[0.97] ${
                  color === 'Black & White'
                    ? 'bg-white text-slate-950 shadow-sm ring-2 ring-slate-900'
                    : 'text-slate-600 hover:bg-white/60'
                }`}
              >
                <BwCircleIcon size={28} />
                <span className="text-sm font-bold leading-none">B&amp;W</span>
              </button>

              <button
                type="button"
                onClick={() => onColorChange('Color')}
                aria-pressed={color === 'Color'}
                className={`min-h-[78px] rounded-2xl px-1.5 py-2.5 flex flex-col items-center justify-center gap-1.5 transition cursor-pointer active:scale-[0.97] ${
                  color === 'Color'
                    ? 'bg-white text-slate-950 shadow-sm ring-2 ring-indigo-600'
                    : 'text-slate-600 hover:bg-white/60'
                }`}
              >
                <ColorWheelIcon size={28} />
                <span className="text-sm font-bold leading-none">Color</span>
              </button>
            </div>
          ) : (
            <div className="w-full min-h-[78px] bg-white rounded-2xl px-3 py-2.5 flex flex-col items-center justify-center gap-1.5 border border-slate-200">
              {supportsColor ? <ColorWheelIcon size={28} /> : <BwCircleIcon size={28} />}
              <span className="text-sm font-bold text-slate-900 leading-none">
                {supportsColor ? 'Color' : 'B&W'}
              </span>
            </div>
          )}
        </div>

        {/* Copies Box */}
        <div className="bg-slate-100/90 border border-slate-200/80 rounded-3xl p-2 flex flex-col justify-center gap-1.5 min-h-[90px]">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 text-center leading-none">
            Copies
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onCopiesStep(-1)}
              aria-label="Decrease copies"
              className="w-11 h-11 rounded-2xl bg-white hover:bg-slate-50 active:scale-95 border border-slate-200/80 text-slate-800 flex items-center justify-center shadow-xs transition cursor-pointer shrink-0"
            >
              <Minus className="w-5 h-5" />
            </button>
            {onCopiesInputChange ? (
              <input
                type="text"
                inputMode="numeric"
                aria-label="Number of copies"
                className="w-full min-w-0 h-11 text-center bg-white border border-slate-200/80 rounded-2xl text-xl font-extrabold text-slate-950 tabular-nums shadow-xs focus:ring-2 focus:ring-indigo-500 outline-none"
                value={copiesDisplay !== undefined ? copiesDisplay : String(copies || 1)}
                onChange={(e) => onCopiesInputChange(e.target.value)}
                onBlur={onCopiesBlur}
              />
            ) : (
              <span className="flex-1 h-11 rounded-2xl bg-white border border-slate-200/80 flex items-center justify-center text-xl font-extrabold text-slate-950 tabular-nums shadow-xs">
                {copies}
              </span>
            )}
            <button
              type="button"
              onClick={() => onCopiesStep(1)}
              aria-label="Increase copies"
              className="w-11 h-11 rounded-2xl bg-slate-900 hover:bg-slate-800 active:scale-95 text-white flex items-center justify-center shadow-xs transition cursor-pointer shrink-0"
            >
              <Plus className="w-5 h-5" />
            </button>
          </div>
        </div>
      </div>

      {/* Row 2: Single/Double (side-by-side with) More */}
      <div className="grid grid-cols-2 gap-3">
        {/* Single / Double Box */}
        <div className="bg-slate-100/90 border border-slate-200/80 rounded-3xl p-1.5 grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onSidesChange('Single')}
            aria-pressed={sides === 'Single'}
            className={`min-h-[68px] rounded-2xl px-1.5 py-2 flex flex-col items-center justify-center gap-1 transition cursor-pointer active:scale-[0.97] ${
              sides === 'Single'
                ? 'bg-white text-slate-950 shadow-sm ring-2 ring-indigo-600'
                : 'text-slate-600 hover:bg-white/60'
            }`}
          >
            <File className="w-5 h-5" />
            <span className="text-sm font-bold leading-none">Single</span>
          </button>

          <button
            type="button"
            onClick={() => onSidesChange('Double')}
            aria-pressed={sides === 'Double'}
            className={`min-h-[68px] rounded-2xl px-1.5 py-2 flex flex-col items-center justify-center gap-1 transition cursor-pointer active:scale-[0.97] ${
              sides === 'Double'
                ? 'bg-white text-slate-950 shadow-sm ring-2 ring-indigo-600'
                : 'text-slate-600 hover:bg-white/60'
            }`}
          >
            <Copy className="w-5 h-5" />
            <span className="text-sm font-bold leading-none">Double</span>
          </button>
        </div>

        {/* More / Advanced Toggle Box */}
        <button
          type="button"
          onClick={onToggleExpanded}
          aria-expanded={expanded}
          className={`min-h-[80px] rounded-3xl px-3 py-2 flex flex-col items-center justify-center gap-1.5 border-2 transition cursor-pointer active:scale-[0.97] ${
            expanded
              ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
              : 'bg-white text-slate-800 border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/40'
          }`}
        >
          <div className="flex items-center gap-1.5">
            <SlidersHorizontal className="w-5 h-5" />
            {expanded ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </div>
          <span className="text-sm font-bold leading-none">
            {expanded ? 'Hide' : 'More'}
          </span>
        </button>
      </div>

      {/* Expanded Advanced Settings (reveals the other 2 settings so all 5 show) */}
      {expanded && (
        <div className="space-y-3 pt-1">
          {/* Orientation */}
          <div className="bg-slate-100/90 border border-slate-200/80 rounded-3xl p-2 space-y-1.5">
            <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 px-2">
              Orientation
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onOrientationChange('Portrait')}
                aria-pressed={orientation === 'Portrait'}
                className={`min-h-[58px] rounded-2xl px-3 py-2 flex items-center justify-center gap-2.5 transition cursor-pointer active:scale-[0.98] ${
                  orientation === 'Portrait'
                    ? 'bg-white text-slate-950 shadow-sm ring-2 ring-indigo-600'
                    : 'text-slate-600 hover:bg-white/60'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="w-4 h-6 rounded-[3px] border-2 border-current inline-block shrink-0"
                />
                <span className="text-sm font-bold">Portrait</span>
              </button>

              <button
                type="button"
                onClick={() => onOrientationChange('Landscape')}
                aria-pressed={orientation === 'Landscape'}
                className={`min-h-[58px] rounded-2xl px-3 py-2 flex items-center justify-center gap-2.5 transition cursor-pointer active:scale-[0.98] ${
                  orientation === 'Landscape'
                    ? 'bg-white text-slate-950 shadow-sm ring-2 ring-indigo-600'
                    : 'text-slate-600 hover:bg-white/60'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="w-6 h-4 rounded-[3px] border-2 border-current inline-block shrink-0"
                />
                <span className="text-sm font-bold">Landscape</span>
              </button>
            </div>
          </div>

          {/* Size & Scaling */}
          <div className="bg-slate-100/90 border border-slate-200/80 rounded-3xl p-2 space-y-1.5">
            <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 px-2">
              Size
            </span>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => onScaleModeChange('fit')}
                aria-pressed={scaleMode === 'fit'}
                className={`min-h-[52px] rounded-2xl px-2 py-2 text-sm font-bold transition cursor-pointer active:scale-[0.98] whitespace-nowrap ${
                  scaleMode === 'fit'
                    ? 'bg-white text-slate-950 shadow-sm ring-2 ring-indigo-600'
                    : 'text-slate-600 hover:bg-white/60'
                }`}
              >
                {scaleLabels?.fit || 'Fit'}
              </button>

              <button
                type="button"
                onClick={() => onScaleModeChange(actualValue)}
                aria-pressed={isActualActive}
                className={`min-h-[52px] rounded-2xl px-2 py-2 text-sm font-bold transition cursor-pointer active:scale-[0.98] whitespace-nowrap ${
                  isActualActive
                    ? 'bg-white text-slate-950 shadow-sm ring-2 ring-indigo-600'
                    : 'text-slate-600 hover:bg-white/60'
                }`}
              >
                {scaleLabels?.actual || 'Actual'}
              </button>

              <button
                type="button"
                onClick={() => onScaleModeChange('custom')}
                aria-pressed={scaleMode === 'custom'}
                className={`min-h-[52px] rounded-2xl px-2 py-2 text-sm font-bold transition cursor-pointer active:scale-[0.98] whitespace-nowrap ${
                  scaleMode === 'custom'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-600 hover:bg-white/60'
                }`}
              >
                {scaleLabels?.custom || 'Custom'}
                {scaleMode === 'custom' && customPercentLabel ? ` ${customPercentLabel}` : ''}
              </button>
            </div>
          </div>

          {extraAdvanced}
        </div>
      )}
    </div>
  );
};
