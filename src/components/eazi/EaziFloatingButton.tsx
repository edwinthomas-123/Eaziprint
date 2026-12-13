import React, { useState, useEffect } from 'react';
import { EaziMascot } from './EaziMascot';
import { MessageSquare, X } from 'lucide-react';

interface EaziFloatingButtonProps {
  isOpen: boolean;
  onToggle: () => void;
  hasUnreadTip?: boolean;
  unreadCount?: number;
  currentTip?: string;
  onDismissTip?: () => void;
}

export const EaziFloatingButton: React.FC<EaziFloatingButtonProps> = ({
  isOpen,
  onToggle,
  hasUnreadTip = false,
  unreadCount = 0,
  currentTip,
  onDismissTip,
}) => {
  const [showTooltip, setShowTooltip] = useState(false);
  const [bubbleVisible, setBubbleVisible] = useState(true);

  // Automatically show speech bubble when a new contextual tip arrives
  useEffect(() => {
    if (currentTip) {
      setBubbleVisible(true);
    }
  }, [currentTip]);

  return (
    <aside 
      aria-label="Eazi Virtual Assistant" 
      className="fixed bottom-4 right-4 sm:bottom-5 sm:right-5 z-50 flex flex-col items-end gap-2 pointer-events-auto"
    >
      {/* Contextual Speech Bubble (Only if not already in chat) */}
      {!isOpen && hasUnreadTip && currentTip && bubbleVisible && (
        <div 
          className="relative max-w-[240px] sm:max-w-[270px] bg-white border border-indigo-100 rounded-xl p-2.5 shadow-lg shadow-indigo-950/10 text-slate-800 transition-all duration-300"
          role="status"
          aria-live="polite"
        >
          <div className="flex items-start justify-between gap-1.5 mb-1">
            <div className="flex items-center gap-1 text-[11px] font-bold text-indigo-600">
              <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 animate-pulse"></span>
              <span>Eazi's Tip</span>
            </div>
            <button
              onClick={() => {
                setBubbleVisible(false);
                onDismissTip?.();
              }}
              className="text-slate-400 hover:text-slate-600 p-0.5 rounded hover:bg-slate-100 transition cursor-pointer"
              aria-label="Dismiss tip"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
          <p className="text-[11px] text-slate-600 leading-snug font-medium">
            {currentTip}
          </p>
          <button
            onClick={onToggle}
            className="mt-1.5 text-[10px] font-bold text-indigo-600 hover:text-indigo-700 flex items-center gap-1 group cursor-pointer"
          >
            <span>Ask Eazi</span>
            <span className="group-hover:translate-x-0.5 transition-transform">→</span>
          </button>
          {/* Speech bubble pointer */}
          <div className="absolute -bottom-1.5 right-5 w-3 h-3 bg-white border-r border-b border-indigo-100 rotate-45 transform"></div>
        </div>
      )}

      {/* Main Eazi Mascot Bot Trigger (NO ROUND ICON!) */}
      <div className="relative group">
        {/* Hover Tooltip (Desktop) */}
        {!isOpen && !bubbleVisible && showTooltip && (
          <div 
            className="hidden sm:block absolute right-full mr-2.5 top-1/2 -translate-y-1/2 whitespace-nowrap bg-slate-900 text-white text-[11px] font-semibold px-2.5 py-1 rounded-lg shadow-md border border-slate-800 transition-opacity duration-150"
            role="tooltip"
          >
            Chat with Eazi
            <span className="absolute top-1/2 -right-1 -translate-y-1/2 w-1.5 h-1.5 bg-slate-900 rotate-45 border-r border-t border-slate-800"></span>
          </div>
        )}

        <button
          onClick={onToggle}
          onMouseEnter={() => setShowTooltip(true)}
          onMouseLeave={() => setShowTooltip(false)}
          className={`relative flex flex-col items-center cursor-pointer transition-all duration-300 focus:outline-none select-none ${
            isOpen ? 'opacity-90 scale-95' : 'hover:-translate-y-1.5 hover:scale-105 active:scale-95'
          }`}
          aria-label={isOpen ? 'Close Eazi assistant chat' : 'Ask Eazi virtual assistant'}
          aria-expanded={isOpen}
        >
          {/* Eazi Mascot Cutout Figure Waving Freely */}
          <div className="relative filter drop-shadow-xl">
            <EaziMascot pose="welcome" size={72} animate={!isOpen} />

            {/* Online Green Glow Dot */}
            <span 
              className="absolute top-1 right-2 w-3 h-3 rounded-full bg-emerald-500 border-2 border-white shadow-xs flex items-center justify-center" 
              title="Eazi is online and ready to assist"
            >
              <span className="w-1 h-1 rounded-full bg-white animate-ping"></span>
            </span>

            {/* Unread Alert Notification Badge */}
            {!isOpen && (unreadCount > 0 || hasUnreadTip) && (
              <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 bg-rose-500 text-white text-[10px] font-black rounded-full flex items-center justify-center border-2 border-white shadow-md animate-pulse">
                {unreadCount > 0 ? unreadCount : '!'}
              </span>
            )}
          </div>

          {/* Interactive Status Pill Tag Below Eazi */}
          <div className="mt-0.5 px-2.5 py-0.5 rounded-full bg-slate-900/90 hover:bg-slate-950 text-white text-[10px] font-bold tracking-tight shadow-md backdrop-blur-xs flex items-center gap-1.5 border border-white/20 transition-all">
            {isOpen ? (
              <>
                <X className="w-3 h-3 text-rose-400 stroke-[2.5]" />
                <span>Close</span>
              </>
            ) : (
              <>
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                <span>Ask Eazi</span>
              </>
            )}
          </div>
        </button>
      </div>
    </aside>
  );
};
