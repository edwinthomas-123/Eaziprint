import React, { useState } from 'react';
import { User } from 'firebase/auth';
import { useNavigate } from 'react-router-dom';
import { Shop, isShopVerifiedForPricing } from '../types';
import { signInWithGoogle } from '../firebase';
import toast from 'react-hot-toast';
import {
  ArrowLeft,
  CheckCircle2,
  Crown,
  ArrowRight,
  Store,
} from 'lucide-react';

interface BusinessPlusGateProps {
  onBack: () => void;
  user: User | null;
  shop: Shop | null;
  onOpenFreePassport: () => void;
}

export function BusinessPlusGate({
  onBack,
  user,
  shop,
  onOpenFreePassport,
}: BusinessPlusGateProps) {
  const navigate = useNavigate();
  const isVerifiedPartner = isShopVerifiedForPricing(shop, user?.email);
  const currentPlan = (shop?.plan || shop?.subscription?.plan || 'free').toLowerCase();
  const [signingIn, setSigningIn] = useState(false);

  const handlePartnerSignIn = async () => {
    if (signingIn) return;
    setSigningIn(true);
    localStorage.setItem('intendedRole', 'shop');
    try {
      const u = await signInWithGoogle();
      if (u) {
        toast.success('Signed in.');
      }
    } catch (err: any) {
      if (
        err?.code !== 'auth/popup-closed-by-user' &&
        err?.code !== 'auth/cancelled-popup-request'
      ) {
        toast.error(err?.message || 'Sign in failed');
      }
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-white border border-slate-200 px-3.5 py-2 rounded-lg transition cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Tools</span>
        </button>

        <span className="text-xs font-semibold text-slate-500">
          Business Plus Plan Feature
        </span>
      </div>

      <div className="bg-slate-900 text-white rounded-2xl p-8 sm:p-10 border border-slate-800 space-y-6">
        <div className="max-w-2xl space-y-4">
          <p className="text-xs font-semibold text-amber-300">Business Plus</p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-balance">
            Passport Photo &amp; Attire Studio
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed">
            Turn customer phone portraits into print-ready passport and visa photos with clean studio backgrounds and formal attire presets.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            <div className="flex items-start gap-2.5 text-xs text-slate-200">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>Formal attire presets: navy suit, charcoal blazer, white shirt, kurta, and lab coat.</span>
            </div>
            <div className="flex items-start gap-2.5 text-xs text-slate-200">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>Standard studio backdrops: blue, white, off-white, red, and light blue.</span>
            </div>
            <div className="flex items-start gap-2.5 text-xs text-slate-200">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>Direct export into 4x6 and A4 passport print sheets.</span>
            </div>
            <div className="flex items-start gap-2.5 text-xs text-slate-200">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>Included with Business Plus high-volume shop accounts.</span>
            </div>
          </div>

          <div className="pt-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            {user ? (
              isVerifiedPartner ? (
                <button
                  type="button"
                  onClick={() => navigate('/pricing?plan=business_plus')}
                  className="inline-flex items-center justify-center gap-2 bg-white hover:bg-slate-100 text-slate-900 font-semibold px-6 py-3 rounded-xl transition text-xs cursor-pointer"
                >
                  <Crown className="w-4 h-4 text-amber-600" />
                  <span>Upgrade to Business Plus (₹1,499/mo)</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => navigate('/dashboard')}
                  className="inline-flex items-center justify-center gap-2 bg-white hover:bg-slate-100 text-slate-900 font-semibold px-6 py-3 rounded-xl transition text-xs cursor-pointer"
                >
                  <Store className="w-4 h-4" />
                  <span>Go to Partner Dashboard</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )
            ) : (
              <button
                type="button"
                onClick={handlePartnerSignIn}
                disabled={signingIn}
                className="inline-flex items-center justify-center gap-2 bg-white hover:bg-slate-100 text-slate-900 font-semibold px-5 py-3 rounded-xl transition text-xs cursor-pointer disabled:opacity-60"
              >
                <Store className="w-4 h-4" />
                <span>{signingIn ? 'Signing in...' : 'Partner Sign In'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenFreePassport}
              className="inline-flex items-center justify-center gap-2 text-slate-300 hover:text-white font-medium px-4 py-3 rounded-xl transition text-xs cursor-pointer"
            >
              <span>Use Standard Passport Sheet</span>
            </button>
          </div>

          {user && isVerifiedPartner && (
            <p className="text-xs text-slate-400">
              Current plan: <span className="font-semibold text-slate-200 uppercase">{currentPlan}</span>
            </p>
          )}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="space-y-1 text-center sm:text-left">
          <h3 className="text-sm font-bold text-slate-900">Need a standard passport photo sheet?</h3>
          <p className="text-xs text-slate-500">
            Crop and arrange 8-up or 12-up passport photos on 4x6 paper free without an upgrade.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenFreePassport}
          className="shrink-0 font-semibold text-xs bg-slate-100 hover:bg-slate-200 text-slate-800 px-4 py-2.5 rounded-lg transition cursor-pointer"
        >
          Open Passport Sheet Tool
        </button>
      </div>
    </div>
  );
}
