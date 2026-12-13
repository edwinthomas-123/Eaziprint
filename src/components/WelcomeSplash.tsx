import React, { useState, useEffect } from 'react';
import { Printer, Sparkles, Zap, ArrowRight } from 'lucide-react';
import { EaziPrintAppIcon } from './EaziPrintAppIcon';

interface WelcomeSplashProps {
  onComplete?: () => void;
  forceShow?: boolean;
}

export function WelcomeSplash({ onComplete, forceShow = false }: WelcomeSplashProps) {
  const [visible, setVisible] = useState(false);
  const [fadingOut, setFadingOut] = useState(false);
  const [step, setStep] = useState(0);

  useEffect(() => {
    // Check if shown in current session, unless forced
    const hasSeenSplash = sessionStorage.getItem('eaziprints_welcome_seen');
    if (hasSeenSplash && !forceShow) {
      if (onComplete) onComplete();
      return;
    }

    setVisible(true);

    // Staged animation timeline
    const t1 = setTimeout(() => setStep(1), 150);  // Icon & glow appear
    const t2 = setTimeout(() => setStep(2), 650);  // "Welcome to" text
    const t3 = setTimeout(() => setStep(3), 1100); // "EaziPrints" logo & glow
    const t4 = setTimeout(() => setStep(4), 1600); // Tagline & status pill
    const t5 = setTimeout(() => {
      handleDismiss();
    }, 2800); // Auto transition

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      clearTimeout(t4);
      clearTimeout(t5);
    };
  }, [forceShow]);

  const handleDismiss = () => {
    setFadingOut(true);
    sessionStorage.setItem('eaziprints_welcome_seen', 'true');
    setTimeout(() => {
      setVisible(false);
      if (onComplete) onComplete();
    }, 450);
  };

  if (!visible) return null;

  return (
    <div
      className={`fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950 text-white select-none transition-opacity duration-500 ease-out ${
        fadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      style={{ backdropFilter: 'blur(20px)' }}
    >
      {/* Dynamic Ambient Background Glows */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[520px] h-[520px] bg-gradient-to-tr from-indigo-600/30 via-purple-600/20 to-pink-500/20 rounded-full blur-[110px] animate-pulse" />
        <div className="absolute top-1/4 right-1/4 w-72 h-72 bg-blue-500/15 rounded-full blur-[90px]" />
        <div className="absolute bottom-1/4 left-1/4 w-80 h-80 bg-fuchsia-500/15 rounded-full blur-[100px]" />

        {/* Floating animated sparkles */}
        <div className="absolute top-1/3 left-1/4 text-indigo-400/40 animate-bounce duration-1000">
          <Sparkles className="w-5 h-5" />
        </div>
        <div className="absolute bottom-1/3 right-1/4 text-purple-400/40 animate-pulse">
          <Sparkles className="w-4 h-4" />
        </div>
      </div>

      {/* Main Center Animation Container */}
      <div className="relative z-10 flex flex-col items-center text-center px-6 max-w-md w-full">
        {/* Animated Brand Emblem */}
        <div
          className={`relative transition-all duration-700 ease-out transform ${
            step >= 1 ? 'opacity-100 scale-100 translate-y-0' : 'opacity-0 scale-75 translate-y-6'
          }`}
        >
          {/* Official App Icon */}
          <div className="relative group">
            <EaziPrintAppIcon size={112} withText={true} className="rounded-3xl shadow-2xl shadow-indigo-500/50" />
            <div className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-emerald-500 border-2 border-slate-950 flex items-center justify-center shadow-xs">
              <Zap className="w-3 h-3 text-white fill-white" />
            </div>
          </div>
        </div>

        {/* Text Sequence */}
        <div className="mt-7 space-y-2">
          {/* Welcome greeting */}
          <div
            className={`transition-all duration-700 delay-100 transform ${
              step >= 2 ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-3'
            }`}
          >
            <span className="text-xs sm:text-sm font-semibold tracking-[0.25em] uppercase text-indigo-300/80">
              Welcome to
            </span>
          </div>

          {/* Core Brand Title */}
          <div
            className={`transition-all duration-700 delay-150 transform ${
              step >= 3 ? 'opacity-100 scale-100 translate-y-0' : 'opacity-0 scale-90 translate-y-4'
            }`}
          >
            <h1 className="text-4xl sm:text-5xl font-black tracking-tight">
              <span className="bg-gradient-to-r from-indigo-300 via-purple-300 to-pink-300 bg-clip-text text-transparent drop-shadow-sm">
                EaziPrints
              </span>
            </h1>
          </div>

          {/* Tagline */}
          <div
            className={`transition-all duration-700 delay-200 transform ${
              step >= 4 ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2'
            }`}
          >
            <p className="text-xs sm:text-sm text-slate-400 font-medium tracking-wide">
              Print Anywhere • Pick Up Anywhere
            </p>
          </div>
        </div>

        {/* Progress Bar & Skip Action */}
        <div
          className={`mt-9 w-48 sm:w-56 space-y-4 transition-all duration-500 ${
            step >= 2 ? 'opacity-100' : 'opacity-0'
          }`}
        >
          {/* Smooth animated progress line */}
          <div className="h-1 w-full bg-slate-800/80 rounded-full overflow-hidden p-0.5 border border-slate-700/50">
            <div className="h-full bg-gradient-to-r from-indigo-500 via-purple-500 to-pink-500 rounded-full animate-[progress_2.3s_cubic-bezier(0.4,0,0.2,1)_forwards]" />
          </div>

          <button
            type="button"
            onClick={handleDismiss}
            className="text-[11px] font-semibold text-slate-500 hover:text-slate-300 transition-colors flex items-center justify-center gap-1 mx-auto cursor-pointer group py-1 px-3 rounded-lg hover:bg-slate-900/60"
          >
            <span>Enter App</span>
            <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
          </button>
        </div>
      </div>

      {/* Embedded keyframe styles for laser scan and progress */}
      <style>{`
        @keyframes scan {
          0% { top: 10%; opacity: 0; }
          20% { opacity: 1; }
          80% { opacity: 1; }
          100% { top: 90%; opacity: 0; }
        }
        @keyframes progress {
          0% { width: 0%; }
          100% { width: 100%; }
        }
      `}</style>
    </div>
  );
}
