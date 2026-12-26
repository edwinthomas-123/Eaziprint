import React, { useState } from 'react';
import { User } from 'firebase/auth';
import { Shop, SubscriptionPlanId, PARTNER_PLANS, isShopVerifiedForPricing } from '../types';
import { openRazorpayModal } from '../utils/razorpay';
import {
  Check, ArrowRight, ShieldCheck, Loader2, CheckCircle2, RefreshCw
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  getFreeTrialStatus,
  getWelcomeOfferStatus,
  FREE_MONTHLY_ORDER_LIMIT,
  BUSINESS_INTRO_COUPON_CODE,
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
  const freeTrial = getFreeTrialStatus(shop);
  const welcomeOffer = getWelcomeOfferStatus(shop);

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

    // Paid Plan via Razorpay Gateway
    const applyWelcomeCoupon = planId === 'business' && welcomeOffer.eligible;
    const toastId = toast.loading(
      applyWelcomeCoupon
        ? `Applying ${welcomeOffer.couponCode} (₹${welcomeOffer.offerPrice} first month)...`
        : `Connecting to secure checkout for ${PARTNER_PLANS[planId].name}...`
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
          ...(applyWelcomeCoupon ? { couponCode: BUSINESS_INTRO_COUPON_CODE } : {})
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

      const cycleLabel = data.billingCycle === 'yearly' ? 'yr' : 'mo';
      const regularPrice = data.regularPrice || data.price;
      const checkoutDescription = data.introOfferApplied
        ? `${PARTNER_PLANS[planId].name} • ₹${data.price} 1st mo (${data.couponCode}), then ₹${regularPrice}/mo Auto-Pay`
        : `${PARTNER_PLANS[planId].name} (₹${data.price}/${cycleLabel}) • Auto-Pay Enabled`;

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
          color: planId === 'business_annual' ? '#059669' : '#4f46e5'
        },
        onSuccess: async (rzpRes) => {
          const verifyToast = toast.loading(
            data.introOfferApplied
              ? `Activating ₹${data.price} offer & ₹${regularPrice}/mo Auto-Pay...`
              : 'Verifying payment & activating Auto-Pay mandate...'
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
              ? freeTrial.isExpired
                ? `Your 7-day unlimited trial ended. Continue free with ${FREE_MONTHLY_ORDER_LIMIT} orders every month, or upgrade to Business Unlimited.`
                : `7 days free with unlimited orders (${freeTrial.daysRemaining} ${freeTrial.daysRemaining === 1 ? 'day' : 'days'} remaining), then ${FREE_MONTHLY_ORDER_LIMIT} free orders/month.`
              : `${currentPlan.description} Quota: ${currentPlan.orderLimitLabel}.`}
          </p>
        </div>

        <div className="sm:text-right sm:pl-6 sm:border-l sm:border-slate-100 shrink-0 flex flex-col sm:items-end gap-2">
          <div>
            <span className="text-xs text-slate-500 block">Order capacity</span>
            <span className={`text-lg font-bold tabular-nums mt-0.5 block ${
              currentPlanId === 'free' && freeTrial.isExpired ? 'text-amber-700' : 'text-slate-900'
            }`}>
              {currentPlanId === 'free'
                ? freeTrial.isExpired
                  ? `${FREE_MONTHLY_ORDER_LIMIT} / month`
                  : `Unlimited · ${freeTrial.daysRemaining}d left`
                : currentPlan.orderLimit === null
                ? 'Unlimited'
                : `${currentPlan.orderLimit} orders`}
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

      {/* Eligible Post-Trial Offer */}
      {welcomeOffer.eligible && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50/50 p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-1.5 max-w-2xl">
            <p className="text-xs font-semibold text-amber-800">
              Intro offer · Coupon {welcomeOffer.couponCode} auto-applied
            </p>
            <h3 className="text-lg font-bold text-slate-900 tracking-tight">
              First month of Business Unlimited for ₹{welcomeOffer.offerPrice}
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Save ₹{welcomeOffer.discountAmount} on your first month. Auto-Pay renews at ₹{welcomeOffer.regularPrice}/month after 30 days, cancel anytime.
            </p>
          </div>

          <div className="flex flex-col items-stretch sm:items-end gap-2 shrink-0 min-w-[220px]">
            <div className="flex items-baseline gap-2 sm:justify-end tabular-nums">
              <span className="text-sm text-slate-400 line-through">₹{welcomeOffer.regularPrice}</span>
              <span className="text-3xl font-bold text-slate-900">₹{welcomeOffer.offerPrice}</span>
              <span className="text-xs text-slate-500">/ 1st mo</span>
            </div>
            <button
              type="button"
              onClick={() => handleSelectPlan('business')}
              disabled={upgradingPlan !== null}
              className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition flex items-center justify-center gap-2 cursor-pointer"
            >
              {upgradingPlan === 'business' ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Opening checkout...</span>
                </>
              ) : (
                <>
                  <span>Claim ₹{welcomeOffer.offerPrice} offer</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Yearly Unlimited Pass */}
      <div className="rounded-2xl bg-slate-900 text-white p-6 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2 max-w-xl">
          <div className="flex flex-wrap items-center gap-2 text-xs text-emerald-400 font-medium">
            <span>Best value</span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span>Save ₹989/year</span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="text-slate-300">Effective ₹417/mo</span>
          </div>
          <h3 className="text-xl font-bold text-white tracking-tight">
            Business Yearly Unlimited
          </h3>
          <p className="text-xs text-slate-300 leading-relaxed">
            Every unlimited feature locked in for 12 full months. No order caps, multi-printer routing, nightly cleanup, and Sunday UPI payouts.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-3 shrink-0">
          <div className="text-left lg:text-right tabular-nums">
            <span className="text-xs text-slate-400 line-through mr-2">₹5,988</span>
            <span className="text-3xl font-bold text-white">₹4,999</span>
            <span className="text-xs text-slate-400"> / year</span>
            <p className="text-[11px] text-slate-400 mt-0.5">Auto-Pay · UPI or Card</p>
          </div>
          {currentPlanId === 'business_annual' ? (
            <button
              disabled
              className="px-5 py-2.5 rounded-xl bg-white/10 text-emerald-300 text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" /> Current plan
            </button>
          ) : (
            <button
              onClick={() => handleSelectPlan('business_annual')}
              disabled={upgradingPlan !== null}
              className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold transition flex items-center justify-center gap-2 cursor-pointer"
            >
              {upgradingPlan === 'business_annual' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <>
                  <span>Start yearly pass</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Monthly Plans */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
          <h3 className="text-sm font-semibold text-slate-900">Monthly plans</h3>
          <p className="text-xs text-slate-500">All paid plans use UPI or Card Auto-Pay. Cancel anytime.</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {(['starter', 'business', 'business_plus'] as SubscriptionPlanId[]).map((planId) => {
            const plan = PARTNER_PLANS[planId];
            const isCurrent = currentPlanId === planId;
            const isUpgrading = upgradingPlan === planId;
            const isBusiness = planId === 'business';
            const displayPrice = planId === 'business_plus'
              ? (shop.businessPlusPrice || shop.subscription?.customBusinessPlusPrice || plan.price)
              : plan.price;

            return (
              <div
                key={planId}
                className={`rounded-2xl border transition flex flex-col justify-between bg-white ${
                  isBusiness ? 'border-slate-900' : 'border-slate-200'
                }`}
              >
                <div className="p-6 space-y-5">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="font-semibold text-slate-900 text-base">{plan.name}</h4>
                      {isCurrent ? (
                        <span className="text-xs font-medium text-emerald-700">Current</span>
                      ) : isBusiness ? (
                        <span className="text-xs font-medium text-slate-900">Recommended</span>
                      ) : planId === 'business_plus' ? (
                        <span className="text-xs font-medium text-slate-500">VIP support</span>
                      ) : null}
                    </div>
                    <p className="text-xs text-slate-500 leading-relaxed min-h-[32px]">
                      {plan.description}
                    </p>
                  </div>

                  <div className="space-y-1">
                    {isBusiness && welcomeOffer.eligible ? (
                      <>
                        <div className="flex items-baseline gap-2 tabular-nums">
                          <span className="text-sm text-slate-400 line-through">₹{welcomeOffer.regularPrice}</span>
                          <span className="text-3xl font-bold text-slate-900">₹{welcomeOffer.offerPrice}</span>
                          <span className="text-xs text-slate-500">/ 1st mo</span>
                        </div>
                        <p className="text-xs text-emerald-700">
                          {welcomeOffer.couponCode} applied · Then ₹{welcomeOffer.regularPrice}/mo Auto-Pay
                        </p>
                      </>
                    ) : (
                      <>
                        <div className="flex items-baseline gap-1 tabular-nums">
                          <span className="text-3xl font-bold text-slate-900">₹{displayPrice.toLocaleString('en-IN')}</span>
                          <span className="text-xs text-slate-500">/ month</span>
                        </div>
                        <p className="text-xs text-slate-500">
                          Auto-Pay · UPI or Card
                        </p>
                      </>
                    )}
                    <p className="text-xs font-medium text-slate-700 pt-1 tabular-nums">
                      {plan.orderLimitLabel}
                    </p>
                  </div>

                  <div className="pt-4 border-t border-slate-100">
                    <ul className="space-y-2.5 text-xs text-slate-600">
                      {plan.features.map((feat, idx) => (
                        <li key={idx} className="flex items-start gap-2.5">
                          <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                          <span className="leading-snug">{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="p-6 pt-0">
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
                        isBusiness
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
                            {isBusiness
                              ? welcomeOffer.eligible
                                ? `Claim ₹${welcomeOffer.offerPrice} offer`
                                : 'Choose Business'
                              : `Choose ${plan.name}`}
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
        <span>Instant activation · No payment gateway keys needed for your shop.</span>
        <span>Earnings settle to your UPI ID every Sunday.</span>
      </div>
    </div>
  );
}
