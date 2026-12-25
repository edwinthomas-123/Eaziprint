import React, { useState, useEffect, useMemo } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import toast from 'react-hot-toast';
import {
  AlertCircle,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  IndianRupee,
  Loader2,
  ShieldCheck,
  Smartphone,
  Zap,
  X,
} from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { PrintOrder, SettlementRequest, Shop } from '../types';
import {
  EXPRESS_SETTLEMENT_FEE_INR,
  getNextSundayLabel,
  getOrderSettlementBreakdown,
} from '../utils/pricingAdjustment';
import { WhatsAppVerifyModal } from './WhatsAppVerifyModal';

interface ShopSettlementsPanelProps {
  shop: Shop | null;
  shopId: string;
  orders: PrintOrder[];
}

export function ShopSettlementsPanel({ shop, shopId, orders }: ShopSettlementsPanelProps) {
  const sanitizeUpi = (val: string) => val.toLowerCase().replace(/[^a-z0-9@._-]/g, '');
  const [upiId, setUpiId] = useState(sanitizeUpi(shop?.upiId || ''));
  const [upiName, setUpiName] = useState(shop?.upiName || '');
  const [saving, setSaving] = useState(false);

  // Early Settlement Request states
  const [requests, setRequests] = useState<SettlementRequest[]>([]);
  const [showRequestModal, setShowRequestModal] = useState(false);
  const [submittingRequest, setSubmittingRequest] = useState(false);
  const [justInitiatedNotice, setJustInitiatedNotice] = useState(false);
  const [showVerifyModal, setShowVerifyModal] = useState(false);
  const [resumeSettlementAfterVerify, setResumeSettlementAfterVerify] = useState(false);
  const [locallyVerifiedPhone, setLocallyVerifiedPhone] = useState('');

  const isWaVerified = Boolean(shop?.whatsappVerified || locallyVerifiedPhone);
  const verifiedWaDisplay = locallyVerifiedPhone || shop?.whatsappPhone || shop?.phone || '';

  useEffect(() => {
    setUpiId(sanitizeUpi(shop?.upiId || ''));
    setUpiName(shop?.upiName || '');
  }, [shop?.upiId, shop?.upiName]);

  useEffect(() => {
    const currentUid = auth.currentUser?.uid;
    if (!shopId || !currentUid) return;
    const useShopIdFilter = shopId === currentUid;
    const reqQuery = query(
      collection(db, 'settlement_requests'),
      where(useShopIdFilter ? 'shopId' : 'requestedBy', '==', useShopIdFilter ? shopId : currentUid),
      limit(25)
    );
    const unsub = onSnapshot(
      reqQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as any) } as SettlementRequest))
          .filter((r) => r.shopId === shopId)
          .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        setRequests(list);
      },
      (err) => {
        console.warn('Could not load settlement requests:', err?.message);
      }
    );
    return () => unsub();
  }, [shopId]);

  const summary = useMemo(() => {
    let pendingAmount = 0;
    let pendingCount = 0;
    let settledOrdersAmount = 0;
    const pendingOrders: Array<{
      order: PrintOrder;
      customerPaid: number;
      platformFee: number;
      shopNet: number;
    }> = [];

    for (const order of orders) {
      if (order.shopId && shopId && order.shopId !== shopId) continue;
      const b = getOrderSettlementBreakdown(order);
      if (!b.isPaid) continue;
      if (b.isSettled) {
        settledOrdersAmount += b.shopNet;
      } else if (b.isSettleable) {
        pendingAmount += b.shopNet;
        pendingCount += 1;
        pendingOrders.push({
          order,
          customerPaid: b.customerPaid,
          platformFee: b.platformFee,
          shopNet: b.shopNet,
        });
      }
    }

    const history = Array.isArray(shop?.settlementHistory)
      ? [...shop!.settlementHistory].sort((a, b) => (b.settledAt || 0) - (a.settledAt || 0))
      : [];
    const historySettledTotal = history.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
    // Use exact transferred payout history when available (avoids mixing net vs gross via Math.max)
    const totalSettled = history.length > 0 ? historySettledTotal : settledOrdersAmount;

    return {
      pendingAmount: Number(pendingAmount.toFixed(2)),
      pendingCount,
      totalSettled: Number(totalSettled.toFixed(2)),
      pendingOrders,
      history,
    };
  }, [orders, shopId, shop?.settlementHistory]);

  const nextSunday = useMemo(() => getNextSundayLabel(), []);
  const activePendingRequest = useMemo(
    () => requests.find((r) => r.status === 'pending') || null,
    [requests]
  );

  const netAfterExpressCharge = Math.max(
    0,
    Number((summary.pendingAmount - EXPRESS_SETTLEMENT_FEE_INR).toFixed(2))
  );
  const canRequestEarly =
    !activePendingRequest &&
    summary.pendingAmount > EXPRESS_SETTLEMENT_FEE_INR &&
    Boolean(shop?.upiId?.trim()) &&
    Boolean(shop?.upiName?.trim());

  const handleOpenRequestModal = () => {
    if (activePendingRequest) {
      toast.success('Your request is already initiated and will be credited within 24 hours.');
      return;
    }
    if (!isWaVerified) {
      setResumeSettlementAfterVerify(true);
      setShowVerifyModal(true);
      return;
    }
    if (!shop?.upiId?.trim() || !shop?.upiName?.trim()) {
      toast.error('Please save your Payout UPI ID and Registered Name below before requesting a settlement.');
      return;
    }
    if (summary.pendingAmount <= EXPRESS_SETTLEMENT_FEE_INR) {
      toast.error(
        `Pending balance must be more than ₹${EXPRESS_SETTLEMENT_FEE_INR} for early settlement. Free settlement runs on ${nextSunday}.`
      );
      return;
    }
    setShowRequestModal(true);
  };

  const handleConfirmEarlySettlement = async () => {
    if (!isWaVerified) {
      setShowRequestModal(false);
      setResumeSettlementAfterVerify(true);
      setShowVerifyModal(true);
      return;
    }
    if (!canRequestEarly || submittingRequest) return;
    const currentUid = auth.currentUser?.uid || shop?.ownerId || shopId;
    if (!currentUid) {
      toast.error('Please sign in again to request a settlement.');
      return;
    }

    setSubmittingRequest(true);
    const toastId = toast.loading('Submitting settlement request...');
    try {
      const now = Date.now();
      const rand = Math.random().toString(36).slice(2, 8);
      const requestId = `stlreq_${now}_${rand}`;
      const orderIds = summary.pendingOrders
        .map((p) => p.order.id || p.order.token)
        .filter((id): id is string => Boolean(id))
        .slice(0, 200);

      const payload: SettlementRequest = {
        id: requestId,
        shopId,
        shopName: (shop?.name || 'Partner Print Shop').slice(0, 160),
        upiId: shop!.upiId!.trim().slice(0, 120),
        upiName: shop!.upiName!.trim().slice(0, 160),
        grossAmount: summary.pendingAmount,
        expressFee: EXPRESS_SETTLEMENT_FEE_INR,
        netPayoutAmount: netAfterExpressCharge,
        orderCount: Math.max(1, summary.pendingCount),
        orderIds,
        status: 'pending',
        requestedBy: currentUid,
        createdAt: now,
        updatedAt: now,
      };

      await setDoc(doc(db, 'settlement_requests', requestId), payload);

      auth.currentUser
        ?.getIdToken()
        .then((token) =>
          fetch('/api/settlements/notify-requested', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ requestId }),
          })
        )
        .catch(() => {});

      setShowRequestModal(false);
      setJustInitiatedNotice(true);
      toast.success('Your request is initiated. It will be credited within 24 hours.', {
        id: toastId,
        duration: 6000,
      });
    } catch (err: any) {
      handleFirestoreError(err, OperationType.CREATE, `settlement_requests/${shopId}`);
      toast.error(err?.message || 'Could not submit settlement request.', { id: toastId });
    } finally {
      setSubmittingRequest(false);
    }
  };

  const handleSaveUpi = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = sanitizeUpi(upiId.trim());
    const cleanedName = upiName.trim();
    if (!cleaned || !cleaned.includes('@')) {
      toast.error('Please enter a valid UPI ID (e.g. yourshop@okaxis or 9876543210@ybl).');
      return;
    }
    if (!cleanedName || cleanedName.length < 2) {
      toast.error('Please enter the UPI registered account holder name.');
      return;
    }

    if (!auth.currentUser) {
      toast.error('Please sign in again with Google before saving UPI details.');
      return;
    }

    setSaving(true);
    const toastId = toast.loading('Saving payout UPI details...');
    try {
      await setDoc(
        doc(db, 'shops', shopId),
        {
          upiId: cleaned,
          upiName: cleanedName,
          upiEnabled: true,
          razorpayEnabled: shop?.razorpayEnabled !== false,
          updatedAt: Date.now(),
        },
        { merge: true }
      );
      toast.success('Payout UPI ID & Name saved! Settlements will be sent here every Sunday.', { id: toastId });
    } catch (err: any) {
      handleFirestoreError(err, OperationType.UPDATE, `shops/${shopId}`);
      toast.error(err?.message || 'Could not save UPI details.', { id: toastId });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <WhatsAppVerifyModal
        open={showVerifyModal}
        shop={shop}
        shopId={shopId}
        purpose="settlement"
        onClose={() => {
          setShowVerifyModal(false);
          setResumeSettlementAfterVerify(false);
        }}
        onVerified={(phone) => {
          setLocallyVerifiedPhone(phone || 'verified');
          setShowVerifyModal(false);
          if (resumeSettlementAfterVerify) {
            setResumeSettlementAfterVerify(false);
            if (shop?.upiId?.trim() && shop?.upiName?.trim() && summary.pendingAmount > EXPRESS_SETTLEMENT_FEE_INR && !activePendingRequest) {
              setShowRequestModal(true);
            }
          }
        }}
      />

      {/* WhatsApp Verification Status Strip */}
      {!isWaVerified ? (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-amber-950">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Verify your WhatsApp number for settlements</p>
              <p className="text-amber-900/90 mt-0.5">
                Send your shop verification message to <strong>9048639020</strong> on WhatsApp to unlock payouts and receive instant transfer alerts.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setResumeSettlementAfterVerify(false);
              setShowVerifyModal(true);
            }}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shrink-0 cursor-pointer whitespace-nowrap"
          >
            Verify on WhatsApp
          </button>
        </div>
      ) : (
        <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl px-4 py-3 flex items-center justify-between gap-3 text-xs text-emerald-900">
          <div className="flex items-center gap-2 font-semibold">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>WhatsApp Verified{verifiedWaDisplay && verifiedWaDisplay !== 'verified' ? ` (+${verifiedWaDisplay})` : ''}</span>
          </div>
          <span className="text-[11px] text-emerald-700">Ready for payouts &amp; reminders</span>
        </div>
      )}

      {/* Early Settlement Confirmation Modal (Free Next Sunday vs ₹5 Express Notice) */}
      {showRequestModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
          onClick={() => !submittingRequest && setShowRequestModal(false)}
        >
          <div
            className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
                  <Zap className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Request Early Settlement</h3>
                  <p className="text-[11px] text-slate-500">Review schedule and charge before confirming</p>
                </div>
              </div>
              <button
                type="button"
                disabled={submittingRequest}
                onClick={() => setShowRequestModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-indigo-50/70 border border-indigo-200 rounded-xl p-3.5 text-xs text-indigo-950 space-y-1.5">
              <p className="font-semibold flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                <span>Free settlement is on next Sunday ({nextSunday})</span>
              </p>
              <p className="text-indigo-900/90 leading-relaxed">
                Wait until next Sunday for <strong>₹0 charge</strong>. If you need settlement urgently right now,{' '}
                <strong>₹{EXPRESS_SETTLEMENT_FEE_INR} will be taken as a charge</strong> and credited within{' '}
                <strong>24 hours</strong>.
              </p>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Pending Earnings ({summary.pendingCount} orders)</span>
                <span className="font-semibold text-slate-900 tabular-nums">
                  ₹{summary.pendingAmount.toFixed(2)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Urgent Settlement Charge</span>
                <span className="font-semibold text-rose-600 tabular-nums">
                  −₹{EXPRESS_SETTLEMENT_FEE_INR.toFixed(2)}
                </span>
              </div>
              <div className="border-t border-slate-200 pt-2 flex items-center justify-between">
                <span className="font-bold text-slate-900">Amount Credited (within 24 hrs)</span>
                <span className="text-base font-bold text-emerald-700 tabular-nums">
                  ₹{netAfterExpressCharge.toFixed(2)}
                </span>
              </div>
              <div className="pt-1 text-[11px] text-slate-500 flex items-center justify-between">
                <span>Payout UPI</span>
                <span className="font-mono font-semibold text-slate-700 truncate max-w-[220px]">
                  {shop?.upiId} ({shop?.upiName})
                </span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <button
                type="button"
                disabled={submittingRequest}
                onClick={() => setShowRequestModal(false)}
                className="flex-1 py-2.5 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
              >
                Wait for Sunday (Free)
              </button>
              <button
                type="button"
                disabled={submittingRequest}
                onClick={handleConfirmEarlySettlement}
                className="flex-1 py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {submittingRequest ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Initiating...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Confirm Request (₹5 Charge)</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Header Banner */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-slate-900 tracking-tight">Weekly Settlements</h2>
          <p className="text-xs text-slate-600 max-w-xl leading-relaxed">
            Customers pay online directly when printing. Your earnings settle free every Sunday ({nextSunday}), or request an early payout anytime with a ₹{EXPRESS_SETTLEMENT_FEE_INR} express charge.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-indigo-50 border border-indigo-100 text-xs font-semibold text-indigo-800">
            <Calendar className="w-4 h-4 text-indigo-600" />
            <span>Free Settlement: {nextSunday}</span>
          </div>
          {!activePendingRequest && (
            <button
              type="button"
              onClick={handleOpenRequestModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition cursor-pointer shadow-xs"
            >
              <Zap className="w-3.5 h-3.5 text-amber-400" />
              <span>Request Settlement</span>
            </button>
          )}
        </div>
      </div>

      {/* Active 24-Hour Request Confirmation Banner */}
      {(activePendingRequest || justInitiatedNotice) && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div className="space-y-0.5">
              <p className="text-sm font-bold text-emerald-950">
                Your request is initiated. It will be credited within 24 hours.
              </p>
              {activePendingRequest && (
                <p className="text-xs text-emerald-900/90 tabular-nums">
                  Net payout: <strong>₹{Number(activePendingRequest.netPayoutAmount || 0).toFixed(2)}</strong>{' '}
                  (₹{Number(activePendingRequest.grossAmount || 0).toFixed(2)} − ₹{Number(activePendingRequest.expressFee || EXPRESS_SETTLEMENT_FEE_INR).toFixed(2)} charge) to{' '}
                  <span className="font-mono font-semibold">{activePendingRequest.upiId}</span>
                </p>
              )}
            </div>
          </div>
          {activePendingRequest && (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 bg-white border border-emerald-200 px-3 py-1 rounded-lg self-start sm:self-center shrink-0">
              <Clock className="w-3.5 h-3.5" />
              <span>Processing (24h SLA)</span>
            </span>
          )}
        </div>
      )}

      {/* Summary KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between">
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Pending for Sunday
            </span>
            <div className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">
              ₹{summary.pendingAmount.toFixed(2)}
            </div>
            <p className="text-xs text-slate-500 mt-1">
              From {summary.pendingCount} paid {summary.pendingCount === 1 ? 'order' : 'orders'}
            </p>
          </div>
          {!activePendingRequest && summary.pendingAmount > EXPRESS_SETTLEMENT_FEE_INR && (
            <button
              type="button"
              onClick={handleOpenRequestModal}
              className="mt-3 text-left text-xs font-semibold text-indigo-700 hover:text-indigo-900 inline-flex items-center gap-1 cursor-pointer"
            >
              <Zap className="w-3.5 h-3.5" />
              <span>Need early? Request 24h payout (₹5 fee)</span>
            </button>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Total Settled
          </span>
          <div className="mt-1.5 text-2xl font-bold text-emerald-700 tabular-nums">
            ₹{summary.totalSettled.toFixed(2)}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {summary.history.length} completed {summary.history.length === 1 ? 'payout' : 'payouts'}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Payout Schedule
          </span>
          <div className="mt-1.5 text-lg font-bold text-slate-900">Free Every Sunday</div>
          <p className="text-xs text-emerald-700 mt-1 flex items-center gap-1 font-medium">
            <ShieldCheck className="w-3.5 h-3.5" />
            Urgent payout available (₹5 fee)
          </p>
        </div>
      </div>

      {/* Exact Pending Orders Proof Breakdown */}
      {summary.pendingOrders.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="px-6 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Verified Orders in Pending Payout</h3>
              <p className="text-xs text-slate-500">
                Only online orders with a verified Razorpay payment ID are included.
              </p>
            </div>
            <span className="text-xs font-bold text-slate-600 tabular-nums">
              {summary.pendingOrders.length} {summary.pendingOrders.length === 1 ? 'order' : 'orders'}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[600px]">
              <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-100">
                <tr>
                  <th className="py-2.5 px-4">Token / Date</th>
                  <th className="py-2.5 px-3">Payment ID</th>
                  <th className="py-2.5 px-3 text-right">Customer Paid</th>
                  <th className="py-2.5 px-3 text-right">Platform Fee</th>
                  <th className="py-2.5 px-4 text-right">Your Payout</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {summary.pendingOrders.map((row) => (
                  <tr key={row.order.id || row.order.token} className="hover:bg-slate-50/50">
                    <td className="py-2.5 px-4">
                      <span className="font-bold text-slate-900">#{row.order.token || (row.order.id || '').slice(0, 6)}</span>
                      <span className="block text-[11px] text-slate-500">
                        {new Date(row.order.paidAt || row.order.createdAt).toLocaleString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600">
                      {row.order.razorpayPaymentId || '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-700">₹{row.customerPaid.toFixed(2)}</td>
                    <td className="py-2.5 px-3 text-right text-slate-500">₹{row.platformFee.toFixed(2)}</td>
                    <td className="py-2.5 px-4 text-right font-bold text-emerald-700">₹{row.shopNet.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Payout UPI ID Card */}
      <form
        onSubmit={handleSaveUpi}
        className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Settlement UPI Details</h3>
              <p className="text-xs text-slate-500">
                Enter your GPay, PhonePe, Paytm, or Bank UPI ID and registered account holder name for payouts.
              </p>
            </div>
          </div>

          <span
            className={`text-xs font-semibold px-2.5 py-1 rounded-lg ${
              shop?.upiId && shop?.upiName
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                : 'bg-amber-50 text-amber-800 border border-amber-200'
            }`}
          >
            {shop?.upiId && shop?.upiName
              ? 'UPI Ready'
              : shop?.upiId
              ? 'Add UPI Name'
              : 'UPI Required for Payouts'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              Payout UPI ID <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={upiId}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              onChange={(e) => setUpiId(sanitizeUpi(e.target.value))}
              placeholder="e.g. yourshop@okaxis or 9876543210@ybl"
              required
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-900 lowercase focus:bg-white focus:border-indigo-500 outline-none transition"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              UPI Registered Name (Account Holder) <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={upiName}
              onChange={(e) => setUpiName(e.target.value)}
              placeholder="Name shown on your UPI app / bank account"
              required
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-900 focus:bg-white focus:border-indigo-500 outline-none transition"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
            <span>Save UPI Details</span>
          </button>
        </div>
      </form>

      {/* Early Settlement Request History (if any) */}
      {requests.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Early Settlement Requests</h3>
              <p className="text-xs text-slate-500">Status of your 24-hour express payout requests</p>
            </div>
          </div>
          <div className="divide-y divide-slate-100">
            {requests.slice(0, 10).map((req) => (
              <div
                key={req.id}
                className="px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 font-semibold px-2 py-0.5 rounded-md ${
                        req.status === 'settled'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : req.status === 'rejected'
                          ? 'bg-rose-50 text-rose-700 border border-rose-200'
                          : 'bg-amber-50 text-amber-800 border border-amber-200'
                      }`}
                    >
                      {req.status === 'settled' ? (
                        <CheckCircle2 className="w-3 h-3" />
                      ) : req.status === 'rejected' ? (
                        <AlertCircle className="w-3 h-3" />
                      ) : (
                        <Clock className="w-3 h-3" />
                      )}
                      <span>
                        {req.status === 'settled'
                          ? 'Credited'
                          : req.status === 'rejected'
                          ? 'Declined'
                          : 'Initiated • 24h Credit'}
                      </span>
                    </span>
                    <span className="font-mono text-slate-700 font-semibold">{req.upiId}</span>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    {new Date(req.createdAt).toLocaleString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}{' '}
                    · {req.orderCount} order(s) · ₹{Number(req.expressFee || 5).toFixed(0)} charge
                    {req.reference ? ` · Ref: ${req.reference}` : ''}
                    {req.adminNote ? ` · ${req.adminNote}` : ''}
                  </p>
                </div>
                <div className="text-right tabular-nums">
                  <div className="text-sm font-bold text-slate-900">
                    ₹{Number(req.netPayoutAmount || 0).toFixed(2)}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Gross ₹{Number(req.grossAmount || 0).toFixed(2)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Pending Orders Queued for Next Sunday */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Pending Orders for Next Sunday</h3>
            <p className="text-xs text-slate-500">Paid print orders awaiting settlement</p>
          </div>
          <span className="text-xs font-bold text-slate-900 tabular-nums">
            ₹{summary.pendingAmount.toFixed(2)}
          </span>
        </div>

        {summary.pendingOrders.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            All paid orders have been settled. New paid orders will appear here.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {summary.pendingOrders.slice(0, 20).map(({ order, shopNet }) => (
              <div
                key={order.id}
                className="px-6 py-3 flex items-center justify-between gap-3 text-xs"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="font-mono font-bold bg-slate-100 text-slate-800 px-2 py-0.5 rounded">
                    #{order.token || order.id?.slice(0, 6)}
                  </span>
                  <span className="text-slate-600 truncate">
                    {order.files?.[0]?.fileName || 'Print Order'}
                  </span>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="text-slate-400 hidden sm:inline">
                    {order.createdAt
                      ? new Date(order.createdAt).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                        })
                      : ''}
                  </span>
                  <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                    <Clock className="w-3 h-3" /> Pending
                  </span>
                  <span className="font-bold text-slate-900 tabular-nums">
                    ₹{shopNet.toFixed(2)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Completed Settlement Payout History */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100">
          <h3 className="text-sm font-bold text-slate-900">Settlement History</h3>
          <p className="text-xs text-slate-500">Past UPI transfers sent to your account</p>
        </div>

        {summary.history.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No completed settlements yet. Your first payout will be processed on {nextSunday}.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {summary.history.map((rec) => (
              <div
                key={rec.id}
                className="px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="font-bold text-slate-900">
                      Settled to {rec.upiId || shop?.upiId || 'Registered UPI'}
                      {(rec.upiName || shop?.upiName) ? ` (${rec.upiName || shop?.upiName})` : ''}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 pl-6">
                    {rec.orderCount} {rec.orderCount === 1 ? 'order' : 'orders'} ·{' '}
                    {new Date(rec.settledAt).toLocaleDateString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                    {rec.expressFee && rec.expressFee > 0
                      ? ` · Express 24h (₹${Number(rec.expressFee).toFixed(0)} charge deducted)`
                      : ''}
                    {rec.reference ? ` · Ref: ${rec.reference}` : ''}
                  </p>
                </div>
                <div className="inline-flex items-center gap-1 text-sm font-bold text-emerald-700 tabular-nums">
                  <IndianRupee className="w-3.5 h-3.5" />
                  <span>{Number(rec.amount || 0).toFixed(2)}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

