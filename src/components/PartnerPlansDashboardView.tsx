import React, { useState } from 'react';
import { User } from 'firebase/auth';
import { Shop, SubscriptionPlanId, PARTNER_PLANS, isShopVerifiedForPricing } from '../types';
import { openRazorpayModal } from '../utils/razorpay';
import {
  Check, ArrowRight, ShieldCheck, Loader2, CheckCircle2,
  Sparkles, RefreshCw, UserX, Calculator, MessageSquareOff, Users, Gift, Tag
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
  onPlanUpdated?: () => void;
}

export function PartnerPlansDashboardView({ shop, user, onPlanUpdated }: PartnerPlansDashboardViewProps) {
  const [upgradingPlan, setUpgradingPlan] = useState<string | null>(null);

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

  const currentPlanId: SubscriptionPlanId = (shop.plan || shop.subscription?.plan || 'free').toLowerCase() as SubscriptionPlanId;
  const currentPlan = PARTNER_PLANS[currentPlanId] || PARTNER_PLANS.free;
  const freeTrial = getFreeTrialStatus(shop);
  const welcomeOffer = getWelcomeOfferStatus(shop);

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
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to create subscription order');
      }

      toast.dismiss(toastId);

      const cycleLabel = data.billingCycle === 'yearly' ? 'yr' : 'mo';
      const regularPrice = data.regularPrice || data.price;
      const checkoutDescription = data.introOfferApplied
        ? `${PARTNER_PLANS[planId].name} • ₹${data.price} 1st mo (${data.couponCode}), then ₹${regularPrice}/mo Auto-Pay`
        : `${PARTNER_PLANS[planId].name} (₹${data.price}/${cycleLabel})${data.autopay ? ' • Auto-Renew Enabled' : ''}`;

      const checkoutResult = await openRazorpayModal({
        key: data.keyId,
        ...(data.subscriptionId ? {} : { amount: data.amount }),
        currency: data.currency || 'INR',
        name: 'EaziPrints Partner Membership',
        description: checkoutDescription,
        image: '/app-icon.png',
        order_id: data.orderId,
        subscription_id: data.subscriptionId,
        recurring: Boolean(data.autopay),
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
              : 'Confirming plan activation...'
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
      {/* Current Active Plan Banner */}
      <div className="bg-slate-900 text-white rounded-2xl p-6 border border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <span className="text-emerald-400 font-semibold">Active Plan</span>
            <span aria-hidden="true">·</span>
            <span>{shop.name}</span>
          </div>

          <div className="flex items-baseline gap-2.5 flex-wrap">
            <h2 className="text-2xl font-bold text-white tracking-tight">
              {currentPlan.name}
            </h2>
            <span className="text-sm font-semibold text-slate-300 tabular-nums">{currentPlan.priceLabel}</span>
          </div>

          <p className="text-xs text-slate-300 max-w-xl leading-relaxed">
            {currentPlanId === 'free'
              ? freeTrial.isExpired
                ? `Your 15-day unlimited trial ended, so you can continue FREE with ${FREE_MONTHLY_ORDER_LIMIT} orders every month — or claim your WELCOME199 offer for Business Unlimited at ₹199 first month!`
                : `You are enjoying 15 days FREE with UNLIMITED orders (${freeTrial.daysRemaining} ${freeTrial.daysRemaining === 1 ? 'day' : 'days'} remaining). After 15 days, continue free with ${FREE_MONTHLY_ORDER_LIMIT} orders/month.`
              : `${currentPlan.description} Quota: ${currentPlan.orderLimitLabel}.`}
          </p>
        </div>

        <div className="bg-slate-800 rounded-xl px-5 py-3.5 border border-slate-700 text-left sm:text-right shrink-0">
          <span className="text-xs text-slate-400 block">Order Capacity</span>
          <span className={`text-lg font-bold tabular-nums ${
            currentPlanId === 'free' && freeTrial.isExpired ? 'text-amber-300' : 'text-emerald-400'
          }`}>
            {currentPlanId === 'free'
              ? freeTrial.isExpired
                ? `${FREE_MONTHLY_ORDER_LIMIT} Free / mo`
                : `UNLIMITED · ${freeTrial.daysRemaining}d left`
              : currentPlan.orderLimit === null
              ? 'UNLIMITED'
              : `${currentPlan.orderLimit} Orders`}
          </span>
        </div>
      </div>

      {/* Special Post-Trial Offer Banner (Auto-Applied WELCOME199) */}
      {welcomeOffer.eligible && (
        <div className="rounded-2xl border-2 border-amber-400 bg-gradient-to-r from-amber-50 via-white to-indigo-50 p-5 sm:p-6 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 bg-amber-400 text-slate-950 text-[11px] font-black uppercase tracking-wider px-2.5 py-1 rounded-md">
                <Gift className="w-3.5 h-3.5" /> Special Offer Unlocked
              </span>
              <span className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold px-2.5 py-1 rounded-md">
                <Tag className="w-3 h-3" />
                Coupon {welcomeOffer.couponCode} Auto-Applied
              </span>
            </div>
            <h3 className="text-lg sm:text-xl font-black text-slate-950 tracking-tight">
              You got an offer from us! Get the ₹{welcomeOffer.regularPrice} Business Unlimited plan for just{' '}
              <span className="text-indigo-700">₹{welcomeOffer.offerPrice}</span> for your 1st month
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Your coupon <strong>{welcomeOffer.couponCode}</strong> (saves ₹{welcomeOffer.discountAmount}) is automatically applied at checkout.
              Pay <strong>₹{welcomeOffer.offerPrice} today</strong> for unlimited orders — after 1 month, Auto-Pay renews at{' '}
              <strong>₹{welcomeOffer.regularPrice}/month</strong> (cancel anytime from UPI/Card autopay).
            </p>
          </div>

          <div className="flex flex-col items-stretch sm:items-end gap-2 shrink-0 min-w-[230px]">
            <div className="flex items-baseline gap-2 sm:justify-end tabular-nums">
              <span className="text-sm font-semibold text-slate-400 line-through">₹{welcomeOffer.regularPrice}</span>
              <span className="text-3xl font-black text-slate-950">₹{welcomeOffer.offerPrice}</span>
              <span className="text-xs font-semibold text-slate-600">/ 1st mo</span>
            </div>
            <button
              type="button"
              onClick={() => handleSelectPlan('business')}
              disabled={upgradingPlan !== null}
              className="w-full sm:w-auto px-5 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black transition flex items-center justify-center gap-2 cursor-pointer shadow-sm"
            >
              {upgradingPlan === 'business' ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Opening Checkout...</span>
                </>
              ) : (
                <>
                  <span>Claim ₹{welcomeOffer.offerPrice} Offer</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
            <span className="text-[11px] text-slate-500 text-center sm:text-right">
              Auto-Pay ₹{welcomeOffer.regularPrice}/mo starts after 30 days
            </span>
          </div>
        </div>
      )}

      {/* Why ₹599/mo Beats Paying ₹20,000/mo for an Employee */}
      <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="font-black text-sm sm:text-base text-slate-950">
              Replace a ₹20,000/month counter employee for just ₹599/month
            </h3>
            <p className="text-xs text-slate-600">
              Save ₹2,34,000+ every year with hands-free QR uploads, automatic billing, and auto-printing.
            </p>
          </div>
          <span className="text-[11px] font-black text-emerald-800 bg-white border border-emerald-200 px-3 py-1 rounded-full self-start sm:self-auto shrink-0">
            100+ Free Tools Included
          </span>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
          <div className="bg-white rounded-xl p-3 border border-emerald-200/70 flex items-start gap-2">
            <UserX className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-slate-900">No Staff Needed</p>
              <p className="text-[11px] text-slate-500">Customers upload &amp; pay themselves</p>
            </div>
          </div>
          <div className="bg-white rounded-xl p-3 border border-emerald-200/70 flex items-start gap-2">
            <Calculator className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-slate-900">No Calculations</p>
              <p className="text-[11px] text-slate-500">Auto page count &amp; rate card</p>
            </div>
          </div>
          <div className="bg-white rounded-xl p-3 border border-emerald-200/70 flex items-start gap-2">
            <MessageSquareOff className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-slate-900">No WhatsApp Mess</p>
              <p className="text-[11px] text-slate-500">Files auto-clean every night</p>
            </div>
          </div>
          <div className="bg-white rounded-xl p-3 border border-emerald-200/70 flex items-start gap-2">
            <Users className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-slate-900">No Counter Queues</p>
              <p className="text-[11px] text-slate-500">10+ customers submit at once</p>
            </div>
          </div>
        </div>
      </div>

      {/* SPOTLIGHT: 1-YEAR UNLIMITED PASS (₹5,999/YR) */}
      <div className="rounded-2xl border-2 border-emerald-500 bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950 text-white p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5 shadow-md">
        <div className="space-y-2 max-w-xl">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 bg-emerald-400 text-slate-950 text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full">
              <Sparkles className="w-3 h-3" /> Best Value • 2 Months FREE
            </span>
            <span className="text-[11px] font-bold text-emerald-300">
              Save ₹1,189/year (Only ₹499/mo)
            </span>
          </div>
          <h3 className="text-xl font-black text-white tracking-tight">
            Business Yearly Unlimited — ₹5,999 for 1 Full Year
          </h3>
          <p className="text-xs text-slate-300 leading-relaxed">
            Same <strong>UNLIMITED</strong> features as the ₹599/month plan locked in for 365 days. Zero caps, zero staff needed, zero queues, nightly auto-cleanup, and Sunday UPI settlements.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-3 shrink-0">
          <div className="text-left lg:text-right tabular-nums">
            <span className="text-xs text-slate-400 line-through mr-2">₹7,188/yr</span>
            <span className="text-3xl font-black text-white">₹5,999</span>
            <span className="text-xs text-slate-300"> / year</span>
          </div>
          {currentPlanId === 'business_annual' ? (
            <button
              disabled
              className="px-5 py-2.5 rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" /> Current 1-Year Plan
            </button>
          ) : (
            <button
              onClick={() => handleSelectPlan('business_annual')}
              disabled={upgradingPlan !== null}
              className="px-5 py-3 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-xs font-black transition flex items-center justify-center gap-2 cursor-pointer shadow-sm"
            >
              {upgradingPlan === 'business_annual' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <>
                  <span>Get 1-Year Unlimited (₹5,999)</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Monthly Plan Comparison Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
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
                isBusiness
                  ? 'border-indigo-600 ring-2 ring-indigo-600/15 shadow-sm'
                  : 'border-slate-200'
              }`}
            >
              <div className="p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-bold text-slate-900 text-base">{plan.name}</h3>
                  {isCurrent ? (
                    <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md">Current</span>
                  ) : isBusiness ? (
                    <span className="text-[11px] font-bold text-white bg-indigo-600 px-2 py-0.5 rounded-md">Unlimited</span>
                  ) : planId === 'business_plus' ? (
                    <span className="text-[11px] font-semibold text-amber-800 bg-amber-50 px-2 py-0.5 rounded-md">VIP Support</span>
                  ) : null}
                </div>

                <div>
                  {isBusiness && welcomeOffer.eligible ? (
                    <div className="space-y-1">
                      <div className="flex items-baseline gap-2 tabular-nums">
                        <span className="text-base font-semibold text-slate-400 line-through">₹{welcomeOffer.regularPrice}</span>
                        <span className="text-3xl font-black text-indigo-700">₹{welcomeOffer.offerPrice}</span>
                        <span className="text-xs font-semibold text-slate-500">/ 1st mo</span>
                      </div>
                      <div className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                        <Tag className="w-3 h-3" /> {welcomeOffer.couponCode} Auto-Applied • Then ₹{welcomeOffer.regularPrice}/mo
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-baseline gap-1">
                        <span className="text-3xl font-black text-slate-900 tabular-nums">₹{displayPrice.toLocaleString('en-IN')}</span>
                        <span className="text-xs text-slate-500">/ month</span>
                      </div>
                      {isBusiness && (
                        <div className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-md mt-1">
                          <RefreshCw className="w-3 h-3" /> Auto-Renew Enabled
                        </div>
                      )}
                    </>
                  )}
                  <span className="text-xs font-semibold text-slate-700 mt-1.5 block tabular-nums">
                    {plan.orderLimitLabel}
                  </span>
                </div>

                <p className="text-xs text-slate-500 leading-relaxed min-h-[34px]">
                  {plan.description}
                </p>

                <div className="pt-3 border-t border-slate-100 space-y-2">
                  <ul className="space-y-2 text-xs text-slate-700">
                    {plan.features.map((feat, idx) => (
                      <li key={idx} className="flex items-start gap-2">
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
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>Current Plan</span>
                  </button>
                ) : (
                  <button
                    onClick={() => handleSelectPlan(planId)}
                    disabled={isUpgrading || upgradingPlan !== null}
                    className={`w-full py-2.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer ${
                      isBusiness
                        ? 'bg-indigo-600 hover:bg-indigo-700 text-white'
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
                              ? `Claim ₹${welcomeOffer.offerPrice} (Auto-Pay ₹${welcomeOffer.regularPrice}/mo)`
                              : 'Start ₹599/mo (Auto-Renew)'
                            : `Switch to ${plan.name}`}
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

      {/* Zero-Setup Guarantee Banner */}
      <div className="bg-slate-50 rounded-2xl border border-slate-200/80 p-5 flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center shrink-0">
          <ShieldCheck className="w-5 h-5 text-indigo-600" />
        </div>
        <div>
          <h4 className="font-bold text-xs sm:text-sm text-slate-900">Instant Activation &amp; Automatic Sunday UPI Payouts</h4>
          <p className="text-[11px] text-slate-500">
            No Razorpay merchant keys required for your shop. Customers pay online upfront and your exact print earnings settle to your UPI ID every Sunday.
          </p>
        </div>
      </div>
    </div>
  );
}
