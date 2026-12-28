import React, { useState } from 'react';
import { User } from 'firebase/auth';
import { Shop, SubscriptionPlanId, PARTNER_PLANS, isShopVerifiedForPricing } from '../types';
import { openRazorpayModal } from '../utils/razorpay';
import {
  Check, ArrowRight, ShieldCheck, Loader2, CheckCircle2, RefreshCw
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  FREE_DAILY_ORDER_LIMIT,
} from '../utils/pricingAdjustment';

interface PartnerPlansDashboardViewProps {
  shop: Shop;
  user: User;
  serverVerifiedPlan?: SubscriptionPlanId | null;
  onPlanUpdated?: () => void;
}

export function PartnerPlansDashboardView({
  shop,
  user,
  serverVerifiedPlan,
  onPlanUpdated,
}: PartnerPlansDashboardViewProps) {
  const [upgradingPlan, setUpgradingPlan] = useState<string | null>(null);
  const [syncingPlan, setSyncingPlan] = useState(false);

  if (!isShopVerifiedForPricing(shop, user?.email)) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3">
        <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto">
          <ShieldCheck className="w-6 h-6" />
        </div>
        <h3 className="text-base font-bold text-slate-900">Verification in Progress</h3>
        <p className="text-xs text-slate-600 max-w-md mx-auto leading-relaxed">
          You can continue using your dashboard, printers, and counter QR right away. Partner plans will appear here once your shop is verified by the admin team.
        </p>
      </div>
    );
  }

  const currentPlanId: SubscriptionPlanId =
    serverVerifiedPlan || ((shop.plan || shop.subscription?.plan || 'free').toLowerCase() as SubscriptionPlanId);
  const currentPlan = PARTNER_PLANS[currentPlanId] || PARTNER_PLANS.free;
  const connectedPrintersCount = Array.isArray(shop.printers) ? shop.printers.length : 0;

  const handleSyncPaidPlan = async () => {
    setSyncingPlan(true);
    const toastId = toast.loading('Checking Razorpay for completed Autopay payments...');
    try {
      const token = await user.getIdToken();
      let pendingSubId: string | undefined;
      try {
        pendingSubId = localStorage.getItem(`eaziprints_pending_sub_${shop.id}`) || undefined;
      } catch (_) {}

      const res = await fetch('/api/razorpay/reconcile-subscription', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({
          shopId: shop.id,
          ...(pendingSubId ? { subscriptionId: pendingSubId } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Could not sync plan status right now.');
      }

      if (data.activated || data.alreadyActive) {
        try {
          localStorage.removeItem(`eaziprints_pending_sub_${shop.id}`);
        } catch (_) {}
        toast.success(data.message || 'Your paid plan is now active and verified!', { id: toastId, duration: 5000 });
        onPlanUpdated?.();
      } else {
        toast(data.message || 'No completed paid subscription found yet. If you just paid, please wait 1 minute and try again.', {
          id: toastId,
          duration: 5000,
        });
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to sync plan status.', { id: toastId });
    } finally {
      setSyncingPlan(false);
    }
  };

  const handleSelectPlan = async (planId: SubscriptionPlanId) => {
    if (currentPlanId === planId) {
      toast.success(`You are currently on the ${PARTNER_PLANS[planId].name} plan!`);
      return;
    }

    setUpgradingPlan(planId);

    // Free plan: Authenticated server switch
    if (planId === 'free') {
      const toastId = toast.loading(`Switching to ${PARTNER_PLANS[planId].name} Plan...`);
      try {
        const token = await user.getIdToken();
        const res = await fetch('/api/razorpay/create-subscription-order', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({ planId: 'free', shopId: shop.id })
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          throw new Error(data.error || 'Failed to switch to Free plan');
        }
        toast.success('Switched to Free plan successfully.', { id: toastId });
        onPlanUpdated?.();
      } catch (err: any) {
        toast.error(err.message || 'Failed to update plan', { id: toastId });
      } finally {
        setUpgradingPlan(null);
      }
      return;
    }

    // Paid Plan via Razorpay Gateway (all paid plans billed annually)
    const toastId = toast.loading(
      `Connecting to secure annual checkout for ${PARTNER_PLANS[planId].name}...`
    );
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/razorpay/create-subscription-order', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          planId,
          shopId: shop.id,
        })
      });

      const data = await res.json();
      if (!res.ok || !data.success || !data.subscriptionId || !data.autopay) {
        throw new Error(
          data.error || 'Autopay mandate is required for all paid plans, but could not be initialized. Please try again.'
        );
      }

      try {
        localStorage.setItem(`eaziprints_pending_sub_${shop.id}`, data.subscriptionId);
      } catch (_) {}

      toast.dismiss(toastId);

      const checkoutDescription = `${PARTNER_PLANS[planId].name} (₹${Number(data.price || PARTNER_PLANS[planId].price).toLocaleString('en-IN')}/year) • Auto-Pay Enabled`;

      const checkoutResult = await openRazorpayModal({
        key: data.keyId,
        currency: data.currency || 'INR',
        name: 'EaziPrints Partner Membership',
        description: checkoutDescription,
        image: '/app-icon.png',
        subscription_id: data.subscriptionId,
        recurring: true,
        prefill: {
          name: shop.name || user.displayName || 'Print Shop Owner',
          email: user.email || '',
          contact: shop.phone?.replace(/\D/g, '').slice(-10) || '',
        },
        theme: {
          color: planId === 'business' || planId === 'business_annual' ? '#059669' : '#4f46e5'
        },
        onSuccess: async (rzpRes) => {
          const verifyToast = toast.loading(
            'Verifying payment & activating annual plan...'
          );
          try {
            const freshToken = await user.getIdToken();
            const vRes = await fetch('/api/razorpay/verify-subscription-payment', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${freshToken}`
              },
              body: JSON.stringify({
                planId,
                shopId: shop.id,
                razorpay_order_id: rzpRes.razorpay_order_id,
                razorpay_payment_id: rzpRes.razorpay_payment_id,
                razorpay_signature: rzpRes.razorpay_signature,
                razorpay_subscription_id: rzpRes.razorpay_subscription_id || data.subscriptionId,
              })
            });

            const vData = await vRes.json();
            if (!vRes.ok || !vData.success) {
              throw new Error(vData.error || 'Payment signature verification failed');
            }

            try {
              localStorage.removeItem(`eaziprints_pending_sub_${shop.id}`);
            } catch (_) {}

            toast.success(
              vData.message || `Upgraded to ${PARTNER_PLANS[planId].name}!`,
              { id: verifyToast, duration: 5000 }
            );
            onPlanUpdated?.();
          } catch (verErr: any) {
            console.error('Subscription verification failed:', verErr);
            toast.error(verErr.message || 'Verification failed. Please contact support.', { id: verifyToast });
          } finally {
            setUpgradingPlan(null);
          }
        },
        onPaymentFailed: (err) => {
          toast.error(err?.description || err?.reason || 'Payment failed. Please try again.');
          setUpgradingPlan(null);
        },
        onDismiss: () => {
          setUpgradingPlan(null);
          toast('Plan upgrade paused.');
        }
      });

      if (!checkoutResult.success) {
        throw new Error(checkoutResult.error || 'Could not open payment checkout window');
      }
    } catch (err: any) {
      console.error('Plan upgrade error:', err);
      toast.error(err.message || 'Payment initiation failed', { id: toastId });
      setUpgradingPlan(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Active Plan Summary */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span className="font-semibold text-emerald-700">Active plan</span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{shop.name}</span>
          </div>

          <div className="flex items-baseline gap-2.5 flex-wrap">
            <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
              {currentPlan.name}
            </h2>
            <span className="text-sm font-medium text-slate-500 tabular-nums">{currentPlan.priceLabel}</span>
          </div>

          <p className="text-xs text-slate-600 max-w-xl leading-relaxed">
            {currentPlanId === 'free'
              ? `Free forever with up to ${FREE_DAILY_ORDER_LIMIT} orders every day and 1 connected printer. Upgrade any time — all paid plans are billed annually.`
              : `${currentPlan.description} Quota: ${currentPlan.orderLimitLabel} · ${currentPlan.printerLimitLabel}.`}
          </p>
        </div>

        <div className="sm:text-right sm:pl-6 sm:border-l sm:border-slate-100 shrink-0 flex flex-col sm:items-end gap-2">
          <div className="flex sm:flex-col items-center sm:items-end gap-4 sm:gap-1">
            <div>
              <span className="text-xs text-slate-500 block">Order capacity</span>
              <span className="text-lg font-bold tabular-nums mt-0.5 block text-slate-900">
                {currentPlan.orderLimitLabel}
              </span>
            </div>
            <span className="text-xs font-medium text-slate-600 tabular-nums">
              Printers: <strong className="text-slate-900">{connectedPrintersCount} / {currentPlan.printerLimit}</strong>
            </span>
          </div>
          {(currentPlanId === 'free' || syncingPlan) && (
            <button
              type="button"
              onClick={handleSyncPaidPlan}
              disabled={syncingPlan || upgradingPlan !== null}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 transition cursor-pointer disabled:opacity-60"
            >
              {syncingPlan ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>{syncingPlan ? 'Syncing...' : 'Already paid? Sync Plan Status'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Annual Plans Grid */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
          <h3 className="text-sm font-semibold text-slate-900">Partner plans (billed annually)</h3>
          <p className="text-xs text-slate-500">All paid plans are billed once per year via UPI or Card Auto-Pay. Cancel anytime.</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {(['free', 'starter', 'growth', 'business'] as SubscriptionPlanId[]).map((planId) => {
            const plan = PARTNER_PLANS[planId];
            const isCurrent =
              currentPlanId === planId ||
              (planId === 'business' && currentPlanId === 'business_annual');
            const isUpgrading = upgradingPlan === planId;
            const isUnlimited = planId === 'business';
            const monthlyDisplay = plan.monthlyEquivalent ?? (plan.price > 0 ? Math.round(plan.price / 12) : 0);

            return (
              <div
                key={planId}
                className={`rounded-2xl border transition flex flex-col justify-between bg-white ${
                  isUnlimited ? 'border-slate-900 ring-1 ring-slate-900/5' : 'border-slate-200'
                }`}
              >
                <div className="p-5 space-y-4">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="font-semibold text-slate-900 text-base">{plan.name}</h4>
                      {isCurrent ? (
                        <span className="text-xs font-semibold text-emerald-700">Current</span>
                      ) : isUnlimited ? (
                        <span className="text-xs font-semibold text-slate-900">Best value</span>
                      ) : null}
                    </div>
                    <p className="text-xs text-slate-500 leading-relaxed min-h-[32px]">
                      {plan.description}
                    </p>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-baseline gap-1 tabular-nums">
                      <span className="text-3xl font-bold text-slate-900">
                        ₹{monthlyDisplay.toLocaleString('en-IN')}
                      </span>
                      <span className="text-xs text-slate-500">
                        {planId === 'free' ? '/ forever' : '/ month'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 tabular-nums">
                      {planId === 'free'
                        ? 'No Auto-Pay required'
                        : `Billed ₹${plan.price.toLocaleString('en-IN')} annually`}
                    </p>
                    <p className="text-xs font-semibold text-slate-800 pt-1 tabular-nums">
                      {plan.orderLimitLabel} · {plan.printerLimitLabel}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-slate-100">
                    <ul className="space-y-2 text-xs text-slate-600">
                      {plan.features.map((feat, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                          <span className="leading-snug">{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="p-5 pt-0">
                  {isCurrent ? (
                    <button
                      disabled
                      className="w-full py-2.5 rounded-xl bg-slate-100 text-slate-500 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-not-allowed"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Current plan</span>
                    </button>
                  ) : (
                    <button
                      onClick={() => handleSelectPlan(planId)}
                      disabled={isUpgrading || upgradingPlan !== null}
                      className={`w-full py-2.5 rounded-xl text-xs font-semibold transition flex items-center justify-center gap-2 cursor-pointer ${
                        isUnlimited
                          ? 'bg-slate-900 hover:bg-slate-800 text-white'
                          : 'bg-white hover:bg-slate-50 text-slate-900 border border-slate-300'
                      }`}
                    >
                      {isUpgrading ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Connecting...</span>
                        </>
                      ) : (
                        <>
                          <span>
                            {planId === 'free' ? 'Switch to Free' : `Choose ${plan.name}`}
                          </span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Footer Assurance Line */}
      <div className="pt-2 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500">
        <span>Instant activation · Paid plans billed annually with Auto-Pay.</span>
        <span>Automatic online orders settle to your UPI ID every Sunday.</span>
      </div>
    </div>
  );
}
