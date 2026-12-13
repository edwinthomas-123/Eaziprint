import React, { useState } from 'react';
import { EaziMascot } from './EaziMascot';
import { X, ArrowRight, ArrowLeft, Check, Sparkles } from 'lucide-react';

interface EaziOnboardingModalProps {
  isOpen: boolean;
  onClose: () => void;
  onComplete: () => void;
}

const steps = [
  {
    step: 1,
    title: 'Welcome to EaziPrints! 👋',
    subtitle: 'Print Anywhere. Pick Up Anywhere.',
    description:
      'EaziPrints bridges customers and print shops across Kerala. Customers upload documents online and collect them in minutes without waiting in long xerox queues.',
    pose: 'welcome' as const,
    badge: 'Step 1 of 4',
  },
  {
    step: 2,
    title: 'Complete Your Shop Profile 📍',
    subtitle: 'Put Your Print Shop on the Map',
    description:
      'Set your shop name, exact GPS location, operating hours, and custom UPI ID. When nearby customers search for print services, your shop appears front and center.',
    pose: 'guide' as const,
    badge: 'Step 2 of 4',
  },
  {
    step: 3,
    title: 'Zero-Click Physical Printing 🖨️',
    subtitle: 'Automate Canon, Epson & HP Printers',
    description:
      'Download our lightweight Print Bridge companion for Windows or Mac. When customer orders arrive, they print straight to your paper tray automatically!',
    pose: 'printer' as const,
    badge: 'Step 3 of 4',
  },
  {
    step: 4,
    title: 'Supplies Store & 24/7 Eazi Help 📦',
    subtitle: 'Everything You Need to Print, Manage & Grow',
    description:
      'Order A4 copier paper reams, genuine ink cartridges, and thermal rolls at wholesale prices. And remember: I am always available right in the corner whenever you need assistance!',
    pose: 'order' as const,
    badge: 'Step 4 of 4',
  },
];

export const EaziOnboardingModal: React.FC<EaziOnboardingModalProps> = ({
  isOpen,
  onClose,
  onComplete,
}) => {
  const [currentStepIndex, setCurrentStepIndex] = useState(0);

  if (!isOpen) return null;

  const currentStep = steps[currentStepIndex];
  const isLast = currentStepIndex === steps.length - 1;

  const handleNext = () => {
    if (isLast) {
      onComplete();
    } else {
      setCurrentStepIndex((prev) => prev + 1);
    }
  };

  const handlePrev = () => {
    setCurrentStepIndex((prev) => Math.max(0, prev - 1));
  };

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs transition-opacity duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div 
        className="relative bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col transition-all duration-200"
        style={{ width: '100%', maxWidth: '520px', minWidth: '320px' }}
      >
        {/* Top Gradient Banner */}
        <div className="bg-gradient-to-r from-blue-600 via-indigo-600 to-indigo-700 p-6 pb-12 text-white relative">
          <button
            onClick={onClose}
            className="absolute top-4 right-4 p-2 text-white/80 hover:text-white rounded-full hover:bg-white/10 transition cursor-pointer"
            aria-label="Skip onboarding"
          >
            <X className="w-5 h-5" />
          </button>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/20 text-white text-xs font-bold backdrop-blur-xs mb-2">
            <Sparkles className="w-3.5 h-3.5 text-yellow-300" />
            <span>{currentStep.badge}</span>
          </div>
          <h2 id="onboarding-title" className="text-xl sm:text-2xl font-black tracking-tight">
            {currentStep.title}
          </h2>
          <p className="text-xs sm:text-sm text-indigo-100 font-medium mt-1">
            {currentStep.subtitle}
          </p>
        </div>

        {/* Mascot Center Stage - Eazi Bot Cutout */}
        <div className="relative -mt-10 flex justify-center px-6 select-none filter drop-shadow-xl">
          <EaziMascot pose={currentStep.pose} size={84} animate={true} />
        </div>

        {/* Step Content */}
        <div className="p-6 sm:p-8 pt-4 text-center flex-1 flex flex-col justify-between">
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed font-normal">
            {currentStep.description}
          </p>

          {/* Progress Indicators */}
          <div className="flex items-center justify-center gap-2 mt-6">
            {steps.map((_, idx) => (
              <span
                key={idx}
                className={`h-2 rounded-full transition-all duration-300 ${
                  idx === currentStepIndex
                    ? 'w-8 bg-indigo-600'
                    : idx < currentStepIndex
                    ? 'w-2 bg-indigo-300'
                    : 'w-2 bg-slate-200'
                }`}
              />
            ))}
          </div>

          {/* Action Buttons */}
          <div className="flex items-center justify-between gap-3 mt-8 pt-4 border-t border-slate-100">
            {currentStepIndex > 0 ? (
              <button
                onClick={handlePrev}
                className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 font-bold text-xs sm:text-sm flex items-center gap-1.5 transition cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back</span>
              </button>
            ) : (
              <button
                onClick={onClose}
                className="px-4 py-2.5 text-slate-400 hover:text-slate-600 font-semibold text-xs sm:text-sm transition cursor-pointer"
              >
                Skip Tour
              </button>
            )}

            <button
              onClick={handleNext}
              className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs sm:text-sm flex items-center gap-2 shadow-md shadow-indigo-600/20 hover:shadow-indigo-600/30 transition active:scale-98 cursor-pointer ml-auto"
            >
              <span>{isLast ? "Let's Get Started!" : 'Next'}</span>
              {isLast ? <Check className="w-4 h-4" /> : <ArrowRight className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
