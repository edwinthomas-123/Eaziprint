import React, { useState, useEffect, useMemo } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import toast from 'react-hot-toast';
import {
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  IndianRupee,
  Loader2,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { db } from '../firebase';
import { PrintOrder, Shop } from '../types';
import {
  getNextSundayLabel,
  getOrderSettlementBreakdown,
} from '../utils/pricingAdjustment';

interface ShopSettlementsPanelProps {
  shop: Shop | null;
  shopId: string;
  orders: PrintOrder[];
}

export function ShopSettlementsPanel({ shop, shopId, orders }: ShopSettlementsPanelProps) {
  const [upiId, setUpiId] = useState(shop?.upiId || '');
  const [upiName, setUpiName] = useState(shop?.upiName || '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setUpiId(shop?.upiId || '');
    setUpiName(shop?.upiName || '');
  }, [shop?.upiId, shop?.upiName]);

  const summary = useMemo(() => {
    let pendingAmount = 0;
    let pendingCount = 0;
    let settledOrdersAmount = 0;
    const pendingOrders: Array<{ order: PrintOrder; shopNet: number }> = [];

    for (const order of orders) {
      const b = getOrderSettlementBreakdown(order);
      if (!b.isPaid) continue;
      if (b.isSettled) {
        settledOrdersAmount += b.shopNet;
      } else if (b.isSettleable) {
        pendingAmount += b.shopNet;
        pendingCount += 1;
        pendingOrders.push({ order, shopNet: b.shopNet });
      }
    }

    const history = Array.isArray(shop?.settlementHistory)
      ? [...shop!.settlementHistory].sort((a, b) => (b.settledAt || 0) - (a.settledAt || 0))
      : [];
    const historySettledTotal = history.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);

    return {
      pendingAmount: Number(pendingAmount.toFixed(2)),
      pendingCount,
      totalSettled: Number(Math.max(settledOrdersAmount, historySettledTotal).toFixed(2)),
      pendingOrders,
      history,
    };
  }, [orders, shop?.settlementHistory]);

  const nextSunday = useMemo(() => getNextSundayLabel(), []);

  const handleSaveUpi = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = upiId.trim();
    const cleanedName = upiName.trim();
    if (!cleaned || !cleaned.includes('@')) {
      toast.error('Please enter a valid UPI ID (e.g. yourshop@okaxis or 9876543210@ybl).');
      return;
    }
    if (!cleanedName || cleanedName.length < 2) {
      toast.error('Please enter the UPI registered account holder name.');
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
          razorpayEnabled: true,
          updatedAt: Date.now(),
        },
        { merge: true }
      );
      toast.success('Payout UPI ID & Name saved! Settlements will be sent here every Sunday.', { id: toastId });
    } catch (err: any) {
      toast.error(err?.message || 'Could not save UPI details.', { id: toastId });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-slate-900 tracking-tight">Weekly Settlements</h2>
          <p className="text-xs text-slate-600 max-w-xl leading-relaxed">
            Customers pay online directly when printing — no payment gateway setup needed on your side. Your print earnings are transferred straight to your UPI ID every Sunday.
          </p>
        </div>
        <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-indigo-50 border border-indigo-100 text-xs font-semibold text-indigo-800 shrink-0">
          <Calendar className="w-4 h-4 text-indigo-600" />
          <span>Next Settlement: {nextSunday}</span>
        </div>
      </div>

      {/* Summary KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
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
          <div className="mt-1.5 text-lg font-bold text-slate-900">Every Sunday</div>
          <p className="text-xs text-emerald-700 mt-1 flex items-center gap-1 font-medium">
            <ShieldCheck className="w-3.5 h-3.5" />
            Direct UPI bank transfer
          </p>
        </div>
      </div>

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
                Enter your GPay, PhonePe, Paytm, or Bank UPI ID and registered account holder name for weekly payouts.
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
              onChange={(e) => setUpiId(e.target.value)}
              placeholder="e.g. yourshop@okaxis or 9876543210@ybl"
              required
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-900 focus:bg-white focus:border-indigo-500 outline-none transition"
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

      {/* Pending Orders Queued for Next Sunday */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Pending Orders for Next Sunday</h3>
            <p className="text-xs text-slate-500">Paid print orders awaiting weekly settlement</p>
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
          <p className="text-xs text-slate-500">Past weekly UPI transfers sent to your account</p>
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
