import React, { useState, useEffect } from 'react';
import { User } from 'firebase/auth';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { doc, onSnapshot } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType, signInWithGoogle } from '../firebase';
import { Shop, SubscriptionPlanId, PARTNER_PLANS, isShopVerifiedForPricing } from '../types';
import toast from 'react-hot-toast';
import { openRazorpayModal } from '../utils/razorpay';
import { WhatsAppVerifyModal } from '../components/WhatsAppVerifyModal';
import {
  getWelcomeOfferStatus,
  FREE_MONTHLY_ORDER_LIMIT,
  BUSINESS_INTRO_COUPON_CODE,
} from '../utils/pricingAdjustment';
import {
  Check, HelpCircle, ArrowLeft, Settings,
  Loader2, CheckCircle2,
  UserX, Calculator, MessageSquareOff, Users,
  Wallet, Wrench, ShieldCheck, ArrowRight, X
} from 'lucide-react';

const SHOP_BENEFITS = [
  {
    icon: UserX,
    title: 'No Extra Staff Needed',
    subtitle: 'Replaces a ₹15,000–₹20,000/mo operator',
    description:
      'Customers scan your counter QR, upload files, select B&W/Color & copies, and pay on their own. Your printer starts printing automatically without anyone touching the PC.'
  },
  {
    icon: Calculator,
    title: 'Zero Manual Calculations',
    subtitle: '100% accurate automatic billing',
    description:
      'Stop counting pages one by one or figuring out double-sided & bulk rates on a calculator. Prices compute instantly using your exact shop rate card.'
  },
  {
    icon: MessageSquareOff,
    title: 'No WhatsApp Chaos or Storage Cleanup',
    subtitle: 'Auto-cleans old files every night',
    description:
      'Never share your personal WhatsApp number with customers again. No downloading 100 random files or wasting 30 minutes every evening clearing cluttered folders.'
  },
  {
    icon: Users,
    title: 'Zero Counter Queues',
    subtitle: 'Serve 10+ customers simultaneously',
    description:
      'Multiple students and walk-ins upload and pay at the exact same time from their phones. Every order gets a token number and prints neatly in order.'
  },
  {
    icon: Wallet,
    title: 'Upfront UPI Payment & Sunday Payouts',
    subtitle: 'Zero unpaid prints or coin-change hassle',
    description:
      'Customers pay online before a single sheet leaves your tray. No unpaid wasted paper, no chasing ₹2 change, and your exact earnings settle to your UPI ID every Sunday.'
  },
  {
    icon: Wrench,
    title: '100+ Free Print Shop Tools Built In',
    subtitle: 'Merge, split, ID card & passport layouts',
    description:
      'Everything a print shop needs daily—PDF merge/split, ID card printer, passport sheets, image resize & compression—runs free right on your browser.'
  }
];

export function Pricing({ user }: { user: User | null }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const highlightedPlan = searchParams.get('plan') as SubscriptionPlanId | null;

  const [shop, setShop] = useState<Shop | null>(null);
  const [loading, setLoading] = useState(true);
  const [upgradingPlan, setUpgradingPlan] = useState<string | null>(null);

  // Business Plus configurable price (default ₹1,499/mo anchor tier)
  const [businessPlusPrice, setBusinessPlusPrice] = useState<number>(1499);
  const [savingAdminPrice, setSavingAdminPrice] = useState(false);
  const [showAdminConfig, setShowAdminConfig] = useState(false);
  const [showVerifyModal, setShowVerifyModal] = useState(false);
  const [pendingPlanAfterVerify, setPendingPlanAfterVerify] = useState<SubscriptionPlanId | null>(null);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }

    const shopRef = doc(db, 'shops', user.uid);
    const unsub = onSnapshot(shopRef, (snap) => {
      if (snap.exists()) {
        const data = { id: snap.id, ...snap.data() } as Shop;
        setShop(data);
        if (data.businessPlusPrice || data.subscription?.customBusinessPlusPrice) {
          setBusinessPlusPrice(data.businessPlusPrice || data.subscription?.customBusinessPlusPrice || 1499);
        }
      }
      setLoading(false);
    }, (err) => {
      console.error('Error fetching shop for pricing:', err);
      handleFirestoreError(err, OperationType.GET, `shops/${user.uid}`);
      setLoading(false);
    });

    return () => unsub();
  }, [user]);

  const currentPlanId: SubscriptionPlanId = (shop?.plan || shop?.subscription?.plan || 'free').toLowerCase() as SubscriptionPlanId;
  const welcomeOffer = getWelcomeOfferStatus(shop);

  const handleSelectPlan = async (planId: SubscriptionPlanId, skipWaCheck = false) => {
    if (!user) {
      localStorage.setItem('intendedRole', 'shop');
      try {
        const u = await signInWithGoogle();
        if (u) {
          toast.success('Signed in with Google! You can now choose your partner plan.');
        }
      } catch (e: any) {
        if (e?.code !== 'auth/popup-closed-by-user' && e?.code !== 'auth/cancelled-popup-request') {
          toast.error(e?.message || 'Partner Google sign-in failed');
        }
      }
      return;
    }

    if (!shop) {
      toast.error('Please complete shop setup before choosing a plan.');
      navigate('/shop-setup');
      return;
    }

    if (currentPlanId === planId) {
      toast.success(`You are already on the ${PARTNER_PLANS[planId].name} plan!`);
      return;
    }

    if (planId !== 'free' && !skipWaCheck && !shop.whatsappVerified) {
      setPendingPlanAfterVerify(planId);
      setShowVerifyModal(true);
      return;
    }

    setUpgradingPlan(planId);

    // Free plan: Authenticated server activation
    if (planId === 'free') {
      const toastId = toast.loading(`Activating ${PARTNER_PLANS[planId].name} Plan...`);
      try {
        const targetShopId = shop.id;
        const token = await user.getIdToken();
        const res = await fetch('/api/razorpay/create-subscription-order', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({ planId: 'free', shopId: targetShopId })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to switch to free plan');

        toast.success('Active on Free Plan!', { id: toastId });
        setTimeout(() => navigate('/dashboard'), 1000);
      } catch (err: any) {
        toast.error(`Error: ${err.message}`, { id: toastId });
      } finally {
        setUpgradingPlan(null);
      }
      return;
    }

    // Paid plans: Route through Razorpay gateway (with Auto-Renew on ₹499/mo & WELCOME199 ₹199 first month when eligible)
    const applyWelcomeCoupon = planId === 'business' && welcomeOffer.eligible;
    const toastId = toast.loading(
      applyWelcomeCoupon
        ? `Applying ${welcomeOffer.couponCode} (₹${welcomeOffer.offerPrice} first month)...`
        : `Initiating secure checkout for ${PARTNER_PLANS[planId].name}...`
    );

    try {
      const targetShopId = shop.id;
      const token = await user.getIdToken();
      const authHeaders: Record<string, string> = {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      };

      const orderRes = await fetch('/api/razorpay/create-subscription-order', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          planId,
          shopId: targetShopId,
          customPrice: planId === 'business_plus' ? businessPlusPrice : undefined,
          ...(applyWelcomeCoupon ? { couponCode: BUSINESS_INTRO_COUPON_CODE } : {})
        })
      });

      const orderData = await orderRes.json();
      if (orderData?.code === 'WHATSAPP_VERIFICATION_REQUIRED') {
        toast.dismiss(toastId);
        setUpgradingPlan(null);
        setPendingPlanAfterVerify(planId);
        setShowVerifyModal(true);
        return;
      }
      if (!orderRes.ok || !orderData.success || !orderData.subscriptionId || !orderData.autopay) {
        throw new Error(
          orderData.error || 'Autopay mandate is required for all paid plans, but could not be initialized. Please try again.'
        );
      }

      toast.dismiss(toastId);

      const cycleLabel = orderData.billingCycle === 'yearly' ? 'yr' : 'mo';
      const regularPrice = orderData.regularPrice || orderData.price;
      const checkoutDescription = orderData.introOfferApplied
        ? `${PARTNER_PLANS[planId].name} • ₹${orderData.price} 1st mo (${orderData.couponCode}), then ₹${regularPrice}/mo Auto-Pay`
        : `${PARTNER_PLANS[planId].name} (₹${orderData.price}/${cycleLabel}) • Auto-Pay Enabled`;

      const checkoutResult = await openRazorpayModal({
        key: orderData.keyId,
        currency: orderData.currency || 'INR',
        name: 'EaziPrints Cloud Platform',
        description: checkoutDescription,
        subscription_id: orderData.subscriptionId,
        recurring: true,
        prefill: {
          name: shop.name || user.displayName || 'Print Shop Partner',
          email: user.email || undefined,
          contact: shop.phone?.replace(/\D/g, '').slice(-10) || undefined
        },
        theme: {
          color: planId === 'business_annual' ? '#059669' : '#4f46e5'
        },
        handler: async (response) => {
          const verifyToast = toast.loading(
            orderData.introOfferApplied
              ? `Activating ₹${orderData.price} offer & ₹${regularPrice}/mo Auto-Pay...`
              : 'Verifying payment & activating Auto-Pay mandate...'
          );
          try {
            const freshToken = await user.getIdToken();
            const verifyRes = await fetch('/api/razorpay/verify-subscription', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${freshToken}`
              },
              body: JSON.stringify({
                razorpay_order_id: response.razorpay_order_id,
                razorpay_subscription_id: response.razorpay_subscription_id || orderData.subscriptionId,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
                shopId: targetShopId,
                planId,
                customPrice: planId === 'business_plus' ? businessPlusPrice : undefined
              })
            });

            const verifyData = await verifyRes.json();
            if (!verifyRes.ok || !verifyData.success) {
              throw new Error(verifyData.error || 'Payment signature verification failed');
            }

            toast.success(
              verifyData.message || `${PARTNER_PLANS[planId].name} is now active!`,
              { id: verifyToast, duration: 5000 }
            );
            setTimeout(() => {
              navigate('/dashboard');
            }, 1200);
          } catch (vErr: any) {
            console.error('Signature verification error:', vErr);
            toast.error(`Verification error: ${vErr.message || 'Please contact support.'}`, { id: verifyToast });
          } finally {
            setUpgradingPlan(null);
          }
        },
        onPaymentFailed: (err) => {
          toast.error(err?.description || err?.reason || 'Payment failed. Please try again.');
          setUpgradingPlan(null);
        },
        modal: {
          ondismiss: () => {
            toast('Payment window closed. No charges were made.');
            setUpgradingPlan(null);
          }
        }
      });

      if (!checkoutResult.success) {
        throw new Error(checkoutResult.error || 'Could not open payment checkout modal');
      }
    } catch (err: any) {
      console.error('Subscription error:', err);
      toast.error(`Checkout failed: ${err.message || 'Please try again'}`, { id: toastId });
      setUpgradingPlan(null);
    }
  };

  const handleSaveAdminBusinessPlusPrice = async () => {
    if (!user) return;
    const targetShopId = shop?.id || user?.uid;
    if (!targetShopId) return;
    setSavingAdminPrice(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch(`/api/shops/${targetShopId}/settings/business-plus-price`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ price: Number(businessPlusPrice) })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Super Admin authorization required to update pricing');
      }

      toast.success(`Business Plus rate set to ₹${businessPlusPrice}/month!`);
    } catch (err: any) {
      toast.error(err.message || 'Failed to update price');
    } finally {
      setSavingAdminPrice(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[50vh] flex items-center justify-center">
        <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
      </div>
    );
  }

  const canViewPricing = isShopVerifiedForPricing(shop, user?.email);

  if (!canViewPricing) {
    return (
      <div className="max-w-xl mx-auto py-12 px-4 animate-fade-in">
        <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-8 sm:p-10 text-center space-y-6">
          <div className="w-14 h-14 rounded-2xl bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center mx-auto">
            <ShieldCheck className="w-7 h-7" />
          </div>

          <div className="space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-600">
              Partner Verification
            </p>
            <h1 className="text-2xl font-black text-slate-900 tracking-tight">
              {shop
                ? 'Plans Unlock After Shop Verification'
                : 'Register Your Shop First'}
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              {shop
                ? `Your shop "${shop.name}" is active and ready to use right now. Partner plans will appear in your dashboard once our admin team completes your shop verification.`
                : 'Create your print shop account to start using the dashboard, printers, and counter QR right away. Partner plans become available once your shop is verified.'}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            {shop ? (
              <Link
                to="/dashboard"
                className="w-full sm:w-auto px-6 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs shadow-xs transition inline-flex items-center justify-center gap-2"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Go to Shop Dashboard</span>
              </Link>
            ) : (
              <Link
                to="/shop-setup"
                className="w-full sm:w-auto px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-xs transition inline-flex items-center justify-center gap-2"
              >
                <span>Register Your Print Shop</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            )}
            <Link
              to="/"
              className="w-full sm:w-auto px-5 py-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-xs transition inline-flex items-center justify-center"
            >
              Back to Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-12 pb-16 animate-fade-in max-w-6xl mx-auto">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-3">
        <Link
          to="/dashboard"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 transition"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to dashboard
        </Link>
        {shop && (
          <span className="text-xs text-slate-500 truncate">
            Active shop · <span className="font-medium text-slate-900">{shop.name}</span>
          </span>
        )}
      </div>

      {/* Hero Header */}
      <div className="max-w-3xl mx-auto text-center space-y-4">
        <p className="text-xs font-medium text-slate-500">
          Simple pricing for print shops
        </p>
        <h1 className="text-3xl sm:text-5xl font-bold text-slate-950 tracking-tight leading-[1.12]">
          Run your counter for <span className="text-emerald-700">₹499/month</span> instead of ₹20,000/month staff.
        </h1>
        <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-2xl mx-auto">
          Customers scan your QR, upload files, pay online, and print automatically. No staff needed, no manual counting, and unlimited orders every month.
        </p>
        <p className="text-xs sm:text-sm text-slate-600 tabular-nums pt-1">
          <span className="font-semibold text-slate-900">1000+ shops already registered all over India</span>{' '}
          with EaziPrints · saving 50,000+ hours.
        </p>
      </div>

      {/* Minimal Cost Comparison Strip */}
      <div className="grid grid-cols-1 md:grid-cols-2 border border-slate-200 rounded-2xl bg-white divide-y md:divide-y-0 md:divide-x divide-slate-200 max-w-3xl mx-auto overflow-hidden">
        <div className="p-5 space-y-2.5">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-xs font-medium text-slate-500">Counter operator</span>
            <span className="text-base font-bold text-slate-400 line-through tabular-nums">₹20,000 / mo</span>
          </div>
          <ul className="space-y-1.5 text-xs text-slate-600">
            <li className="flex items-center gap-2"><X className="w-3.5 h-3.5 text-slate-400 shrink-0" /> ₹2,40,000/yr salary plus leaves</li>
            <li className="flex items-center gap-2"><X className="w-3.5 h-3.5 text-slate-400 shrink-0" /> Manual WhatsApp downloads &amp; full storage</li>
            <li className="flex items-center gap-2"><X className="w-3.5 h-3.5 text-slate-400 shrink-0" /> Counting errors and counter queues</li>
          </ul>
        </div>

        <div className="p-5 space-y-2.5 bg-slate-50/50">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-xs font-semibold text-emerald-700">EaziPrints Unlimited</span>
            <span className="text-base font-bold text-slate-900 tabular-nums">₹499 / mo</span>
          </div>
          <ul className="space-y-1.5 text-xs text-slate-700">
            <li className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" /> Save ₹2,34,000+ every year on labor</li>
            <li className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" /> Customers upload, calculate &amp; pay via QR</li>
            <li className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" /> Auto-prints &amp; cleans files nightly</li>
          </ul>
        </div>
      </div>

      {/* Post-Trial Offer */}
      {welcomeOffer.eligible && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50/50 p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-1.5 max-w-2xl">
            <p className="text-xs font-semibold text-amber-800">
              Intro offer · Coupon {welcomeOffer.couponCode} auto-applied
            </p>
            <h2 className="text-xl font-bold text-slate-900 tracking-tight">
              First month of Business Unlimited for ₹{welcomeOffer.offerPrice}
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Save ₹{welcomeOffer.discountAmount} on your first month. Auto-Pay renews at ₹{welcomeOffer.regularPrice}/month after 30 days — cancel anytime, or stay on Free with {FREE_MONTHLY_ORDER_LIMIT} orders/month.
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
                <Loader2 className="w-4 h-4 animate-spin" />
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
      <div className={`rounded-2xl bg-slate-900 text-white p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6 ${
        currentPlanId === 'business_annual' ? 'ring-2 ring-emerald-500' : ''
      }`}>
        <div className="space-y-2.5 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-emerald-400">Best value</span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="text-slate-300">2 months free (save ₹989/year)</span>
            {currentPlanId === 'business_annual' && (
              <>
                <span aria-hidden="true" className="text-slate-600">·</span>
                <span className="font-semibold text-white">Active plan</span>
              </>
            )}
          </div>

          <h2 className="text-2xl font-bold tracking-tight text-white">
            Business Yearly Unlimited
          </h2>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            Every unlimited feature locked in for 365 days — multi-printer routing, nightly auto-cleanup, Sunday UPI payouts, and 100+ free tools at an effective ₹417/month.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-3 shrink-0 min-w-[230px]">
          <div className="text-left lg:text-right tabular-nums">
            <span className="text-xs text-slate-400 line-through mr-2">₹5,988</span>
            <span className="text-4xl font-bold text-white">₹4,999</span>
            <span className="text-xs text-slate-400"> / year</span>
            <p className="text-[11px] text-slate-400 mt-0.5">Auto-Pay · UPI or Card</p>
          </div>

          {currentPlanId === 'business_annual' ? (
            <button
              disabled
              className="w-full sm:w-auto lg:w-full bg-white/10 text-emerald-300 font-semibold py-2.5 px-5 rounded-xl text-xs cursor-default flex items-center justify-center gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" /> Current plan
            </button>
          ) : (
            <button
              onClick={() => handleSelectPlan('business_annual')}
              disabled={upgradingPlan !== null}
              className="w-full sm:w-auto lg:w-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold py-2.5 px-5 rounded-xl text-xs transition cursor-pointer flex items-center justify-center gap-2"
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

      {/* Monthly Plan Grid */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
          <h2 className="text-lg font-bold text-slate-900 tracking-tight">Monthly plans</h2>
          <p className="text-xs text-slate-500">All paid plans require UPI or Card Auto-Pay. Cancel anytime.</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
          {/* Free */}
          <div className={`bg-white rounded-2xl border p-6 flex flex-col justify-between transition-colors ${
            currentPlanId === 'free' ? 'border-slate-900' : 'border-slate-200 hover:border-slate-300'
          }`}>
            <div className="space-y-5">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-slate-900">Free</span>
                  {currentPlanId === 'free' && (
                    <span className="text-xs font-medium text-emerald-700">Current</span>
                  )}
                </div>
                <p className="text-xs text-slate-500">7 days unlimited, then {FREE_MONTHLY_ORDER_LIMIT}/mo free.</p>
              </div>

              <div className="space-y-1 tabular-nums">
                <div className="flex items-baseline gap-1">
                  <span className="text-3xl font-bold text-slate-950">₹0</span>
                  <span className="text-slate-500 text-xs">/ forever</span>
                </div>
                <p className="text-xs text-slate-500">No Auto-Pay required</p>
              </div>

              <ul className="space-y-2.5 text-xs text-slate-600 pt-4 border-t border-slate-100">
                <li className="flex items-start gap-2">
                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                  <span>7 days unlimited orders</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Then {FREE_MONTHLY_ORDER_LIMIT} orders/month free</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Counter QR ordering portal</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                  <span>100+ free PDF &amp; print tools</span>
                </li>
              </ul>
            </div>

            <div className="pt-6">
              {currentPlanId === 'free' ? (
                <button
                  disabled
                  className="w-full bg-slate-100 text-slate-500 font-semibold py-2.5 rounded-xl text-xs cursor-default flex items-center justify-center gap-1.5"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Current plan
                </button>
              ) : (
                <button
                  onClick={() => handleSelectPlan('free')}
                  disabled={upgradingPlan !== null}
                  className="w-full bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-semibold py-2.5 rounded-xl text-xs transition cursor-pointer"
                >
                  Switch to Free
                </button>
              )}
            </div>
          </div>

          {/* Starter */}
          <div className={`bg-white rounded-2xl border p-6 flex flex-col justify-between transition-colors ${
            currentPlanId === 'starter' ? 'border-slate-900' : 'border-slate-200 hover:border-slate-300'
          }`}>
            <div className="space-y-5">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-slate-900">Starter</span>
                  {currentPlanId === 'starter' && (
                    <span className="text-xs font-medium text-emerald-700">Current</span>
                  )}
                </div>
                <p className="text-xs text-slate-500">Up to 200 orders/month.</p>
              </div>

              <div className="space-y-1 tabular-nums">
                <div className="flex items-baseline gap-1">
                  <span className="text-3xl font-bold text-slate-950">₹99</span>
                  <span className="text-slate-500 text-xs">/ month</span>
                </div>
                <p className="text-xs text-slate-500">Auto-Pay · UPI or Card</p>
              </div>

              <ul className="space-y-2.5 text-xs text-slate-600 pt-4 border-t border-slate-100">
                <li className="flex items-start gap-2">
                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Up to 200 orders per month</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Windows 1-click auto-print relay</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Custom rates &amp; bulk discounts</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Weekly Sunday UPI payouts</span>
                </li>
              </ul>
            </div>

            <div className="pt-6">
              {currentPlanId === 'starter' ? (
                <button
                  disabled
                  className="w-full bg-slate-100 text-slate-500 font-semibold py-2.5 rounded-xl text-xs cursor-default flex items-center justify-center gap-1.5"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Current plan
                </button>
              ) : (
                <button
                  onClick={() => handleSelectPlan('starter')}
                  disabled={upgradingPlan !== null}
                  className="w-full bg-white hover:bg-slate-50 border border-slate-300 text-slate-900 font-semibold py-2.5 rounded-xl text-xs transition cursor-pointer"
                >
                  {upgradingPlan === 'starter' ? <Loader2 className="w-4 h-4 animate-spin mx-auto" /> : 'Choose Starter'}
                </button>
              )}
            </div>
          </div>

          {/* Business Unlimited */}
          <div className={`bg-white rounded-2xl border p-6 flex flex-col justify-between transition-colors ${
            currentPlanId === 'business' ? 'border-slate-900 ring-1 ring-slate-900' : 'border-slate-900'
          }`}>
            <div className="space-y-5">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-slate-900">Business Unlimited</span>
                  <span className="text-xs font-medium text-emerald-700">
                    {currentPlanId === 'business' ? 'Current' : 'Popular'}
                  </span>
                </div>
                <p className="text-xs text-slate-500">Unlimited orders &amp; full automation.</p>
              </div>

              <div className="space-y-1 tabular-nums">
                {welcomeOffer.eligible ? (
                  <>
                    <div className="flex items-baseline gap-2">
                      <span className="text-sm text-slate-400 line-through">₹{welcomeOffer.regularPrice}</span>
                      <span className="text-3xl font-bold text-slate-950">₹{welcomeOffer.offerPrice}</span>
                      <span className="text-slate-500 text-xs">/ 1st mo</span>
                    </div>
                    <p className="text-xs text-emerald-700">
                      {welcomeOffer.couponCode} applied · Then ₹{welcomeOffer.regularPrice}/mo
                    </p>
                  </>
                ) : (
                  <>
                    <div className="flex items-baseline gap-1">
                      <span className="text-3xl font-bold text-slate-950">₹499</span>
                      <span className="text-slate-500 text-xs">/ month</span>
                    </div>
                    <p className="text-xs text-slate-500">Auto-Pay · UPI or Card</p>
                  </>
                )}
              </div>

              <ul className="space-y-2.5 text-xs text-slate-700 pt-4 border-t border-slate-100">
                <li className="flex items-start gap-2">
                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Unlimited print orders</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Full QR self-service &amp; auto-billing</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Nightly automatic file cleanup</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Multi-printer B&amp;W / Color routing</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Sunday UPI payouts &amp; reports</span>
                </li>
              </ul>
            </div>

            <div className="pt-6 space-y-2">
              {currentPlanId === 'business' ? (
                <button
                  disabled
                  className="w-full bg-slate-100 text-slate-500 font-semibold py-2.5 rounded-xl text-xs cursor-default flex items-center justify-center gap-1.5"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Current plan
                </button>
              ) : (
                <button
                  onClick={() => handleSelectPlan('business')}
                  disabled={upgradingPlan !== null}
                  className="w-full bg-slate-900 hover:bg-slate-800 text-white font-semibold py-2.5 rounded-xl text-xs transition cursor-pointer"
                >
                  {upgradingPlan === 'business' ? (
                    <Loader2 className="w-4 h-4 animate-spin mx-auto" />
                  ) : welcomeOffer.eligible ? (
                    `Claim ₹${welcomeOffer.offerPrice} offer`
                  ) : (
                    'Choose Business'
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => handleSelectPlan('business_annual')}
                disabled={upgradingPlan !== null || currentPlanId === 'business_annual'}
                className="w-full text-[11px] font-medium text-emerald-700 hover:text-emerald-800 text-center cursor-pointer disabled:opacity-50"
              >
                Or ₹4,999/year (save ₹989)
              </button>
            </div>
          </div>

          {/* Business Plus */}
          <div className={`bg-white rounded-2xl border p-6 flex flex-col justify-between transition-colors ${
            currentPlanId === 'business_plus' || highlightedPlan === 'business_plus'
              ? 'border-slate-900 ring-1 ring-slate-900'
              : 'border-slate-200 hover:border-slate-300'
          }`}>
            <div className="space-y-5">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-slate-900">Business Plus</span>
                  <span className="text-xs font-medium text-slate-500">
                    {currentPlanId === 'business_plus' ? 'Current' : 'VIP'}
                  </span>
                </div>
                <p className="text-xs text-slate-500">Unlimited plus dedicated support.</p>
              </div>

              <div className="space-y-1 tabular-nums">
                <div className="flex items-baseline gap-1">
                  <span className="text-3xl font-bold text-slate-950">₹{businessPlusPrice.toLocaleString('en-IN')}</span>
                  <span className="text-slate-500 text-xs">/ month</span>
                </div>
                <p className="text-xs text-slate-500">Auto-Pay · UPI or Card</p>
              </div>

              <ul className="space-y-2.5 text-xs text-slate-600 pt-4 border-t border-slate-100">
                <li className="flex items-start gap-2">
                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Everything in Business Unlimited</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Dedicated VIP app support line</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                  <span>1-on-1 remote printer setup</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Multi-counter &amp; branch access</span>
                </li>
              </ul>
            </div>

            <div className="pt-6">
              {currentPlanId === 'business_plus' ? (
                <button
                  disabled
                  className="w-full bg-slate-100 text-slate-500 font-semibold py-2.5 rounded-xl text-xs cursor-default flex items-center justify-center gap-1.5"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Current plan
                </button>
              ) : (
                <button
                  onClick={() => handleSelectPlan('business_plus')}
                  disabled={upgradingPlan !== null}
                  className="w-full bg-white hover:bg-slate-50 border border-slate-300 text-slate-900 font-semibold py-2.5 rounded-xl text-xs transition cursor-pointer"
                >
                  {upgradingPlan === 'business_plus' ? <Loader2 className="w-4 h-4 animate-spin mx-auto" /> : 'Choose Business Plus'}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Key Benefits Grid */}
      <div className="space-y-5 pt-4 border-t border-slate-200">
        <div className="max-w-xl space-y-1">
          <h2 className="text-lg font-bold text-slate-900 tracking-tight">
            Built to replace manual counter work
          </h2>
          <p className="text-xs sm:text-sm text-slate-500">
            Both ₹499/month and ₹4,999/year include full hands-free automation.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-6">
          {SHOP_BENEFITS.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="flex items-start gap-3">
                <Icon className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h3 className="font-semibold text-sm text-slate-900">{item.title}</h3>
                  <p className="text-xs text-slate-500 leading-relaxed">{item.description}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Minimal Comparison Table */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-100">
          <h3 className="text-base font-bold text-slate-900 tracking-tight">Compare plans</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Every paid plan uses Razorpay UPI or Card Auto-Pay.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs min-w-[720px]">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 font-medium">
                <th className="py-3 px-6">Feature</th>
                <th className="py-3 px-3 text-center">Free</th>
                <th className="py-3 px-3 text-center">Starter</th>
                <th className="py-3 px-3 text-center text-slate-900 font-semibold">Business</th>
                <th className="py-3 px-3 text-center text-emerald-700 font-semibold">Yearly</th>
                <th className="py-3 px-3 text-center">VIP Plus</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700 tabular-nums">
              <tr>
                <td className="py-3.5 px-6 font-medium text-slate-900">Order limit</td>
                <td className="py-3.5 px-3 text-center">15d ∞, then {FREE_MONTHLY_ORDER_LIMIT}/mo</td>
                <td className="py-3.5 px-3 text-center">200 / mo</td>
                <td className="py-3.5 px-3 text-center font-semibold text-slate-900">Unlimited</td>
                <td className="py-3.5 px-3 text-center font-semibold text-emerald-700">Unlimited</td>
                <td className="py-3.5 px-3 text-center font-semibold text-slate-900">Unlimited</td>
              </tr>
              <tr>
                <td className="py-3.5 px-6 font-medium text-slate-900">Effective monthly cost</td>
                <td className="py-3.5 px-3 text-center">₹0</td>
                <td className="py-3.5 px-3 text-center">₹99</td>
                <td className="py-3.5 px-3 text-center font-semibold text-slate-900">₹499</td>
                <td className="py-3.5 px-3 text-center font-semibold text-emerald-700">₹417</td>
                <td className="py-3.5 px-3 text-center">₹{businessPlusPrice}</td>
              </tr>
              <tr>
                <td className="py-3.5 px-6 font-medium text-slate-900">Auto-Pay billing</td>
                <td className="py-3.5 px-3 text-center text-slate-400">Not needed</td>
                <td className="py-3.5 px-3 text-center">Monthly</td>
                <td className="py-3.5 px-3 text-center">Monthly</td>
                <td className="py-3.5 px-3 text-center">Yearly</td>
                <td className="py-3.5 px-3 text-center">Monthly</td>
              </tr>
              <tr>
                <td className="py-3.5 px-6 font-medium text-slate-900">QR self-service &amp; auto-print</td>
                <td className="py-3.5 px-3 text-center text-slate-400">Basic</td>
                <td className="py-3.5 px-3 text-center"><Check className="w-4 h-4 text-emerald-600 mx-auto" /></td>
                <td className="py-3.5 px-3 text-center"><Check className="w-4 h-4 text-emerald-600 mx-auto" /></td>
                <td className="py-3.5 px-3 text-center"><Check className="w-4 h-4 text-emerald-600 mx-auto" /></td>
                <td className="py-3.5 px-3 text-center"><Check className="w-4 h-4 text-emerald-600 mx-auto" /></td>
              </tr>
              <tr>
                <td className="py-3.5 px-6 font-medium text-slate-900">Multi-printer B&amp;W / Color routing</td>
                <td className="py-3.5 px-3 text-center text-slate-300">—</td>
                <td className="py-3.5 px-3 text-center text-slate-300">—</td>
                <td className="py-3.5 px-3 text-center"><Check className="w-4 h-4 text-emerald-600 mx-auto" /></td>
                <td className="py-3.5 px-3 text-center"><Check className="w-4 h-4 text-emerald-600 mx-auto" /></td>
                <td className="py-3.5 px-3 text-center"><Check className="w-4 h-4 text-emerald-600 mx-auto" /></td>
              </tr>
              <tr>
                <td className="py-3.5 px-6 font-medium text-slate-900">Nightly auto cleanup &amp; 100+ tools</td>
                <td className="py-3.5 px-3 text-center"><Check className="w-4 h-4 text-emerald-600 mx-auto" /></td>
                <td className="py-3.5 px-3 text-center"><Check className="w-4 h-4 text-emerald-600 mx-auto" /></td>
                <td className="py-3.5 px-3 text-center"><Check className="w-4 h-4 text-emerald-600 mx-auto" /></td>
                <td className="py-3.5 px-3 text-center"><Check className="w-4 h-4 text-emerald-600 mx-auto" /></td>
                <td className="py-3.5 px-3 text-center"><Check className="w-4 h-4 text-emerald-600 mx-auto" /></td>
              </tr>
              <tr>
                <td className="py-3.5 px-6 font-medium text-slate-900">Dedicated VIP app support</td>
                <td className="py-3.5 px-3 text-center text-slate-300">—</td>
                <td className="py-3.5 px-3 text-center text-slate-300">—</td>
                <td className="py-3.5 px-3 text-center text-slate-300">—</td>
                <td className="py-3.5 px-3 text-center text-slate-300">—</td>
                <td className="py-3.5 px-3 text-center font-medium text-slate-900">Included</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Admin Settings for Business Plus Rate */}
      {shop && (
        <div className="bg-white rounded-2xl border border-slate-200 px-6 py-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Settings className="w-4 h-4 text-slate-500 shrink-0" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Business Plus rate configuration</h3>
                <p className="text-xs text-slate-500">Admin setting for custom enterprise pricing</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowAdminConfig(!showAdminConfig)}
              className="text-xs font-medium text-slate-700 hover:text-slate-900 border border-slate-200 hover:bg-slate-50 px-3.5 py-2 rounded-lg transition cursor-pointer self-start sm:self-auto"
            >
              {showAdminConfig ? 'Hide' : 'Configure rate'}
            </button>
          </div>

          {showAdminConfig && (
            <div className="pt-4 mt-4 border-t border-slate-100 max-w-md">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Monthly rate (₹)
              </label>
              <div className="flex items-center gap-2.5">
                <div className="relative flex-1">
                  <span className="absolute left-3.5 top-2.5 text-sm text-slate-400">₹</span>
                  <input
                    type="number"
                    min="499"
                    step="50"
                    value={businessPlusPrice}
                    onChange={(e) => setBusinessPlusPrice(Number(e.target.value) || 0)}
                    className="w-full pl-8 pr-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-900 outline-none focus:border-slate-900 transition tabular-nums"
                  />
                </div>
                <button
                  onClick={handleSaveAdminBusinessPlusPrice}
                  disabled={savingAdminPrice}
                  className="bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold px-4 py-2.5 rounded-lg transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {savingAdminPrice ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                  <span>Save</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* FAQ */}
      <div className="space-y-4 pt-4 border-t border-slate-200">
        <h3 className="text-base font-bold text-slate-900 flex items-center gap-2 tracking-tight">
          <HelpCircle className="w-4 h-4 text-slate-500" /> Frequently asked questions
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-5 text-xs text-slate-600">
          <div className="space-y-1">
            <h4 className="font-semibold text-slate-900 text-sm">Is ₹499/month truly unlimited?</h4>
            <p className="leading-relaxed">
              Yes. Both ₹499/month and ₹4,999/year include unlimited print orders with no monthly caps, even during exam rush weeks.
            </p>
          </div>
          <div className="space-y-1">
            <h4 className="font-semibold text-slate-900 text-sm">Why choose the ₹4,999 yearly plan?</h4>
            <p className="leading-relaxed">
              Paying ₹499/month for 12 months costs ₹5,988. The yearly pass saves ₹989 — effectively ₹417/month for the exact same features.
            </p>
          </div>
          <div className="space-y-1">
            <h4 className="font-semibold text-slate-900 text-sm">How does Autopay work on paid plans?</h4>
            <p className="leading-relaxed">
              Every paid plan (Starter, Business Unlimited, Business Yearly, and Business Plus) requires an active Razorpay UPI or Card Autopay mandate. You can cancel anytime.
            </p>
          </div>
          <div className="space-y-1">
            <h4 className="font-semibold text-slate-900 text-sm">How does this replace a ₹20,000/month employee?</h4>
            <p className="leading-relaxed">
              Customers scan your QR, upload PDFs, pick color and copies, and pay online upfront — no manual WhatsApp downloads or page counting.
            </p>
          </div>
        </div>
      </div>
      <WhatsAppVerifyModal
        open={showVerifyModal}
        shop={shop}
        shopId={shop?.id || ''}
        purpose="plan"
        onClose={() => {
          setShowVerifyModal(false);
          setPendingPlanAfterVerify(null);
        }}
        onVerified={() => {
          setShowVerifyModal(false);
          const next = pendingPlanAfterVerify;
          setPendingPlanAfterVerify(null);
          if (next) {
            void handleSelectPlan(next, true);
          }
        }}
      />
    </div>
  );
}
