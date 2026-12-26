import React, { useCallback, useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  MessageCircle,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { auth } from '../firebase';
import {
  OFFICIAL_WHATSAPP_DISPLAY,
  Shop,
  buildShopVerificationMessage,
  buildShopVerificationWhatsAppUrl,
  getShopVerificationCode,
} from '../types';

interface WhatsAppVerifyModalProps {
  open: boolean;
  shop: Shop | null;
  shopId: string;
  purpose: 'plan' | 'settlement';
  onClose: () => void;
  onVerified: (verifiedPhone?: string) => void;
}

export function WhatsAppVerifyModal({
  open,
  shop,
  shopId,
  purpose,
  onClose,
  onVerified,
}: WhatsAppVerifyModalProps) {
  const [initializing, setInitializing] = useState(false);
  const [checking, setChecking] = useState(false);
  const [shopCode, setShopCode] = useState('');
  const [verifyMessage, setVerifyMessage] = useState('');
  const [waUrl, setWaUrl] = useState('');
  const [copiedField, setCopiedField] = useState<'msg' | 'num' | null>(null);
  const [error, setError] = useState('');

  const onVerifiedRef = useRef(onVerified);
  useEffect(() => {
    onVerifiedRef.current = onVerified;
  }, [onVerified]);

  const fallbackCode = getShopVerificationCode(shopId, shop?.shopCode);
  const activeCode = shopCode || fallbackCode;
  const activeMessage = verifyMessage || buildShopVerificationMessage(activeCode);
  const activeWaUrl = waUrl || buildShopVerificationWhatsAppUrl(activeCode);

  const checkStatus = useCallback(
    async (manual = false) => {
      if (!shopId || !auth.currentUser) return;
      if (manual) setChecking(true);
      try {
        const token = await auth.currentUser.getIdToken();
        const resp = await fetch(`/api/shops/${encodeURIComponent(shopId)}/whatsapp-verify-status`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await resp.json().catch(() => null);
        if (data?.success && data.verified) {
          toast.success('WhatsApp number verified!');
          onVerifiedRef.current(data.verifiedPhone || '');
        } else if (manual) {
          toast('Not received yet. Please send the message on WhatsApp to 9048639020 and try again.');
        }
      } catch {
        if (manual) toast.error('Could not check verification status.');
      } finally {
        if (manual) setChecking(false);
      }
    },
    [shopId]
  );

  // Immediately unlock if live Firestore shop snapshot flips to verified
  useEffect(() => {
    if (open && shop?.whatsappVerified) {
      toast.success('WhatsApp number verified!');
      onVerifiedRef.current(shop.whatsappPhone || shop.phone || '');
    }
  }, [open, shop?.whatsappVerified, shop?.whatsappPhone, shop?.phone]);

  // Register verification code on server when modal opens
  useEffect(() => {
    if (!open || !shopId || shop?.whatsappVerified) return;
    let cancelled = false;

    const init = async () => {
      setInitializing(true);
      setError('');
      try {
        const user = auth.currentUser;
        if (!user) {
          setError('Please sign in again to verify your WhatsApp number.');
          return;
        }
        const token = await user.getIdToken();
        const resp = await fetch(`/api/shops/${encodeURIComponent(shopId)}/whatsapp-verify-init`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
        });
        const data = await resp.json().catch(() => null);
        if (cancelled) return;
        if (!resp.ok || !data?.success) {
          setError(data?.error || 'Could not prepare verification code. Please retry.');
          return;
        }
        setShopCode(data.shopCode);
        setVerifyMessage(data.message);
        setWaUrl(data.waUrl);
        if (data.alreadyVerified) {
          onVerifiedRef.current(data.verifiedPhone || '');
        }
      } catch (err: any) {
        if (!cancelled) setError(err?.message || 'Network error starting verification.');
      } finally {
        if (!cancelled) setInitializing(false);
      }
    };

    init();
    return () => {
      cancelled = true;
    };
  }, [open, shopId, shop?.whatsappVerified]);

  // Lightweight polling while modal is open so user unlocks automatically right after sending
  useEffect(() => {
    if (!open || !shopId || shop?.whatsappVerified) return;
    const timer = window.setInterval(() => {
      checkStatus(false);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [open, shopId, shop?.whatsappVerified, checkStatus]);

  if (!open) return null;

  const copyValue = (val: string, field: 'msg' | 'num') => {
    navigator.clipboard.writeText(val).then(() => {
      setCopiedField(field);
      toast.success(field === 'msg' ? 'Message copied!' : 'Number copied!');
      setTimeout(() => setCopiedField((prev) => (prev === field ? null : prev)), 1800);
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl max-w-md w-full p-6 space-y-5 shadow-2xl border border-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
              <MessageCircle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Verify Your WhatsApp</h3>
              <p className="text-xs text-slate-500">
                {purpose === 'plan'
                  ? 'Required before purchasing a paid plan'
                  : 'Required before requesting a settlement payout'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-slate-600 leading-relaxed">
          We don&apos;t ask you to type your number. Just send the message below from your WhatsApp to{' '}
          <strong className="font-mono text-slate-900">{OFFICIAL_WHATSAPP_DISPLAY}</strong> — we&apos;ll automatically verify and link your number to{' '}
          <strong>{shop?.name || 'your shop'}</strong>.
        </p>

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
            {error}
          </div>
        )}

        {/* Exact message card */}
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
              Message to send
            </span>
            <span className="font-mono text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
              Code: {activeCode}
            </span>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-3 font-mono text-xs text-slate-900 whitespace-pre-line leading-relaxed select-all">
            {initializing ? 'Generating your shop verification code…' : activeMessage}
          </div>

          <div className="flex items-center justify-between gap-2 text-xs pt-0.5">
            <div className="text-slate-600">
              Send to: <strong className="font-mono text-slate-900">{OFFICIAL_WHATSAPP_DISPLAY}</strong>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => copyValue(OFFICIAL_WHATSAPP_DISPLAY, 'num')}
                className="px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
              >
                {copiedField === 'num' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                <span>Number</span>
              </button>
              <button
                type="button"
                onClick={() => copyValue(activeMessage, 'msg')}
                className="px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
              >
                {copiedField === 'msg' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                <span>Message</span>
              </button>
            </div>
          </div>
        </div>

        {/* Primary WhatsApp Launch Button */}
        <a
          href={activeWaUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="w-full h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold flex items-center justify-center gap-2 transition shadow-xs"
        >
          <MessageCircle className="w-4 h-4" />
          <span>Send on WhatsApp ({OFFICIAL_WHATSAPP_DISPLAY})</span>
          <ExternalLink className="w-3.5 h-3.5 opacity-80" />
        </a>

        {/* Live Status & Manual Recheck */}
        <div className="flex items-center justify-between gap-3 pt-1 border-t border-slate-100">
          <div className="flex items-center gap-2 text-[11px] text-slate-500">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600 shrink-0" />
            <span>Waiting for your message…</span>
          </div>
          <button
            type="button"
            disabled={checking}
            onClick={() => checkStatus(true)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {checking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            <span>Check Status</span>
          </button>
        </div>

        <p className="text-[11px] text-slate-400 flex items-center justify-center gap-1.5 text-center">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          <span>Used only for payout alerts, plan expiry reminders &amp; partner offers.</span>
        </p>
      </div>
    </div>
  );
}
