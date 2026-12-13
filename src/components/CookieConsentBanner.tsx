import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Cookie, ShieldCheck, Check, Settings, X, Info } from 'lucide-react';

export function CookieConsentBanner() {
  const [isVisible, setIsVisible] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [analyticsEnabled, setAnalyticsEnabled] = useState(false);

  useEffect(() => {
    // Check if user has already made a cookie choice
    const savedConsent = localStorage.getItem('printhub_cookie_consent');
    if (!savedConsent) {
      // Delay slightly for smooth page load experience
      const timer = setTimeout(() => setIsVisible(true), 800);
      return () => clearTimeout(timer);
    }
  }, []);

  // Listen for custom trigger to re-open cookie settings from footer
  useEffect(() => {
    const handleReopen = () => {
      setIsVisible(true);
      setShowSettingsModal(true);
    };
    window.addEventListener('openCookieSettings', handleReopen);
    return () => window.removeEventListener('openCookieSettings', handleReopen);
  }, []);

  const handleAcceptAll = () => {
    localStorage.setItem('printhub_cookie_consent', JSON.stringify({
      essential: true,
      preferences: true,
      analytics: true,
      timestamp: new Date().toISOString()
    }));
    setIsVisible(false);
    setShowSettingsModal(false);
  };

  const handleEssentialOnly = () => {
    localStorage.setItem('printhub_cookie_consent', JSON.stringify({
      essential: true,
      preferences: false,
      analytics: false,
      timestamp: new Date().toISOString()
    }));
    setIsVisible(false);
    setShowSettingsModal(false);
  };

  const handleSaveCustom = () => {
    localStorage.setItem('printhub_cookie_consent', JSON.stringify({
      essential: true,
      preferences: true,
      analytics: analyticsEnabled,
      timestamp: new Date().toISOString()
    }));
    setIsVisible(false);
    setShowSettingsModal(false);
  };

  if (!isVisible) return null;

  return (
    <>
      {/* Non-intrusive Floating Consent Banner */}
      {!showSettingsModal && (
        <div 
          role="region"
          aria-label="Cookie Privacy and Consent Banner"
          className="fixed bottom-3 left-3 right-3 sm:left-6 sm:right-auto sm:max-w-xl z-50 bg-slate-900/95 backdrop-blur-md text-white p-4 sm:p-5 rounded-2xl shadow-2xl border border-slate-700/80 animate-fade-in"
        >
          <div className="flex items-start gap-3.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/20 text-indigo-400 border border-indigo-400/30 flex items-center justify-center shrink-0 mt-0.5">
              <Cookie className="w-5 h-5" aria-hidden="true" />
            </div>

            <div className="space-y-2 flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-extrabold text-sm text-white tracking-tight">Your Privacy &amp; Cookie Consent</h3>
                <span className="text-[10px] uppercase font-bold text-emerald-400 bg-emerald-950/80 px-2 py-0.5 rounded-md border border-emerald-500/30">
                  Zero Ad Trackers
                </span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                We strictly use essential cookies required for secure login, order fulfillment, and session preferences. We do not sell your personal information or use intrusive advertising trackers. Read our{' '}
                <Link to="/cookies" className="text-indigo-400 hover:text-indigo-300 underline font-semibold focus:outline-none focus:ring-1 focus:ring-indigo-400 rounded">
                  Cookie Policy
                </Link>{' '}
                and{' '}
                <Link to="/privacy" className="text-indigo-400 hover:text-indigo-300 underline font-semibold focus:outline-none focus:ring-1 focus:ring-indigo-400 rounded">
                  Privacy Policy
                </Link>.
              </p>

              <div className="flex flex-wrap items-center gap-2 pt-1.5">
                <button
                  type="button"
                  onClick={handleAcceptAll}
                  className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 active:scale-95 text-white font-bold text-xs transition shadow-sm cursor-pointer focus:outline-none focus:ring-2 focus:ring-indigo-400"
                >
                  Accept All
                </button>
                <button
                  type="button"
                  onClick={handleEssentialOnly}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 active:scale-95 text-slate-200 font-bold text-xs border border-slate-700 transition cursor-pointer focus:outline-none focus:ring-2 focus:ring-slate-500"
                >
                  Essential Only
                </button>
                <button
                  type="button"
                  onClick={() => setShowSettingsModal(true)}
                  className="text-xs text-slate-400 hover:text-white px-2 py-1.5 font-medium transition flex items-center gap-1 cursor-pointer focus:outline-none focus:underline"
                >
                  <Settings className="w-3.5 h-3.5" />
                  <span>Customize</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Cookie Customization Dialog */}
      {showSettingsModal && (
        <div 
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 animate-fade-in"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cookie-settings-title"
        >
          <div className="bg-slate-900 border border-slate-700 text-slate-100 rounded-2xl max-w-lg w-full p-6 shadow-2xl relative space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Cookie className="w-5 h-5 text-indigo-400" />
                <h3 id="cookie-settings-title" className="font-extrabold text-base text-white">
                  Cookie Preferences &amp; Data Rights
                </h3>
              </div>
              <button
                onClick={() => setShowSettingsModal(false)}
                aria-label="Close cookie preferences"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition focus:outline-none focus:ring-2 focus:ring-indigo-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              Customize which cookies you permit EaziPrints to store on your device. Essential operational cookies cannot be disabled as they are required for security, token authentication, and document processing.
            </p>

            <div className="space-y-3">
              {/* Essential Cookies */}
              <div className="bg-slate-800/80 p-3.5 rounded-xl border border-slate-700/80 flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 mb-0.5">
                    <span className="font-bold text-xs text-white">Strictly Essential Cookies</span>
                    <span className="text-[10px] bg-slate-700 text-slate-300 px-2 py-0.5 rounded font-mono font-bold">
                      Always Active
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    Necessary for user login, session tokens, CSRF protection, and cart/order checkout processing.
                  </p>
                </div>
                <Check className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              </div>

              {/* Anonymous Performance & Diagnostics */}
              <div className="bg-slate-800/80 p-3.5 rounded-xl border border-slate-700/80 flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 mb-0.5">
                    <span className="font-bold text-xs text-white">Anonymous Error &amp; Speed Diagnostics</span>
                    <span className="text-[10px] bg-indigo-950 text-indigo-300 px-2 py-0.5 rounded border border-indigo-700/50 font-bold">
                      Optional
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    Helps us detect print queue errors and optimize page loading times without collecting personal identifiers.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={analyticsEnabled}
                  onChange={(e) => setAnalyticsEnabled(e.target.checked)}
                  className="w-4 h-4 rounded text-indigo-600 bg-slate-900 border-slate-700 focus:ring-indigo-500 shrink-0 mt-1 cursor-pointer"
                  aria-label="Toggle anonymous performance diagnostics"
                />
              </div>
            </div>

            <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-800">
              <button
                type="button"
                onClick={handleEssentialOnly}
                className="px-3.5 py-2 rounded-xl text-xs font-bold text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 transition cursor-pointer"
              >
                Reject Non-Essential
              </button>
              <button
                type="button"
                onClick={handleSaveCustom}
                className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-500 transition shadow-md shadow-indigo-600/20 cursor-pointer"
              >
                Save My Preferences
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
