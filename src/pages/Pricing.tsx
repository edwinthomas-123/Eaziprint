import React, { useState, useEffect } from 'react';
import { User } from 'firebase/auth';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { doc, onSnapshot } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType, signInWithGoogle } from '../firebase';
import { Shop, SubscriptionPlanId, PARTNER_PLANS, isShopVerifiedForPricing } from '../types';
import toast from 'react-hot-toast';
import { openRazorpayModal } from '../utils/razorpay';
import {
  getWelcomeOfferStatus,
  FREE_MONTHLY_ORDER_LIMIT,
  BUSINESS_INTRO_COUPON_CODE,
} from '../utils/pricingAdjustment';
import {
  Check, HelpCircle, ArrowLeft, Settings,
  Loader2, CheckCircle2, Sparkles, RefreshCw,
  UserX, Calculator, MessageSquareOff, Users,
  Wallet, Wrench, Crown, ShieldCheck, ArrowRight, X, Gift, Tag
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

  const handleSelectPlan = async (planId: SubscriptionPlanId) => {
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

    // Paid plans: Route through Razorpay gateway (with Auto-Renew on ₹599/mo & WELCOME199 ₹199 first month when eligible)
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
      if (!orderRes.ok || !orderData.success) {
        throw new Error(orderData.error || 'Failed to create Razorpay subscription order');
      }

      toast.dismiss(toastId);

      const cycleLabel = orderData.billingCycle === 'yearly' ? 'yr' : 'mo';
      const regularPrice = orderData.regularPrice || orderData.price;
      const checkoutDescription = orderData.introOfferApplied
        ? `${PARTNER_PLANS[planId].name} • ₹${orderData.price} 1st mo (${orderData.couponCode}), then ₹${regularPrice}/mo Auto-Pay`
        : `${PARTNER_PLANS[planId].name} (₹${orderData.price}/${cycleLabel})${orderData.autopay ? ' • Auto-Renew Enabled' : ''}`;

      const checkoutResult = await openRazorpayModal({
        key: orderData.keyId,
        ...(orderData.subscriptionId ? {} : { amount: orderData.amount }),
        currency: orderData.currency || 'INR',
        name: 'EaziPrints Cloud Platform',
        description: checkoutDescription,
        order_id: orderData.orderId,
        subscription_id: orderData.subscriptionId,
        recurring: Boolean(orderData.autopay),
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
              : orderData.autopay
              ? 'Verifying payment & enabling Auto-Renew...'
              : 'Verifying payment & activating plan...'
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
      {/* Back to Dashboard Navigation */}
      <div className="flex items-center justify-between">
        <Link
          to="/dashboard"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-indigo-600 transition"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Dashboard
        </Link>
        {shop && (
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500 font-medium">Active Shop:</span>
            <span className="text-xs font-bold text-slate-800 bg-white border border-slate-200 px-3 py-1 rounded-full shadow-xs flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
              {shop.name}
            </span>
          </div>
        )}
      </div>

      {/* Hero Header: ₹599/mo vs ₹20,000/mo Employee */}
      <div className="max-w-4xl mx-auto text-center space-y-4">
        <p className="text-xs font-bold uppercase tracking-widest text-indigo-600">
          Partner Print Shop Plans
        </p>
        <h1 className="text-3xl sm:text-5xl font-black text-slate-950 tracking-tight leading-tight">
          Why pay <span className="text-rose-600 line-through decoration-2">₹20,000/month</span> for a counter operator when EaziPrints runs your counter for <span className="text-emerald-600">₹599/month</span>?
        </h1>
        <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-2xl mx-auto">
          Zero extra staff, zero manual price calculations, zero WhatsApp file mess, and zero counter queues — with <strong>UNLIMITED print orders</strong> every single month.
        </p>
        <p className="text-xs sm:text-sm text-slate-700 tabular-nums">
          <span className="font-semibold text-slate-950">500+ shop owners from Kerala</span>{' '}
          already use EaziPrints and saved{' '}
          <span className="font-semibold text-emerald-700">50,000+ hours</span>.{' '}
          <span className="font-semibold text-slate-950">You&apos;re next.</span>
        </p>

        {/* Quick Cost Comparison Strip */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 text-left max-w-3xl mx-auto">
          <div className="bg-rose-50/70 border border-rose-200 rounded-2xl p-5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase tracking-wider text-rose-700">Hiring a Counter Staff</span>
              <span className="text-lg font-black text-rose-700 tabular-nums">₹20,000 / mo</span>
            </div>
            <ul className="space-y-1.5 text-xs text-rose-900/80">
              <li className="flex items-center gap-2"><X className="w-3.5 h-3.5 text-rose-500 shrink-0" /> ₹2,40,000/year salary + holidays &amp; leaves</li>
              <li className="flex items-center gap-2"><X className="w-3.5 h-3.5 text-rose-500 shrink-0" /> Slow WhatsApp downloads &amp; full phone storage</li>
              <li className="flex items-center gap-2"><X className="w-3.5 h-3.5 text-rose-500 shrink-0" /> Manual page counting mistakes &amp; long queues</li>
            </ul>
          </div>

          <div className="bg-emerald-50/80 border-2 border-emerald-400 rounded-2xl p-5 space-y-2.5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-800">EaziPrints Unlimited</span>
              <div className="text-right">
                <span className="text-lg font-black text-emerald-700 tabular-nums">₹599 / mo</span>
                <span className="block text-[10px] font-bold text-emerald-700">or ₹499/mo on Yearly Plan</span>
              </div>
            </div>
            <ul className="space-y-1.5 text-xs text-emerald-950">
              <li className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" /> <strong>Save ₹2,34,000+ every year</strong> on counter labor</li>
              <li className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" /> Customers upload, calculate &amp; pay themselves via QR</li>
              <li className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" /> Auto-prints &amp; auto-cleans files every night at 2 AM</li>
            </ul>
          </div>
        </div>
      </div>

      {/* SPECIAL POST-TRIAL OFFER BANNER (Auto-Applied WELCOME199) */}
      {welcomeOffer.eligible && (
        <div className="rounded-3xl border-2 border-amber-400 bg-gradient-to-r from-amber-50 via-white to-indigo-50 p-6 sm:p-8 shadow-md flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2.5 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 bg-amber-400 text-slate-950 font-black text-[11px] uppercase tracking-wider px-3 py-1 rounded-md">
                <Gift className="w-3.5 h-3.5" /> Special Offer Unlocked
              </span>
              <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-md">
                <Tag className="w-3.5 h-3.5" /> Coupon {welcomeOffer.couponCode} Auto-Applied
              </span>
            </div>
            <h2 className="text-xl sm:text-2xl font-black text-slate-950 tracking-tight">
              You got an offer from us! Get ₹{welcomeOffer.regularPrice} Business Unlimited for just{' '}
              <span className="text-indigo-700">₹{welcomeOffer.offerPrice}</span> for your 1st month
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Your coupon <strong>{welcomeOffer.couponCode}</strong> (saves ₹{welcomeOffer.discountAmount}) is applied automatically at checkout.
              After 1 month, Auto-Pay renews at <strong>₹{welcomeOffer.regularPrice}/month</strong> — cancel anytime. You can also stay on Free with {FREE_MONTHLY_ORDER_LIMIT} orders/month.
            </p>
          </div>

          <div className="flex flex-col items-stretch sm:items-end gap-2 shrink-0 min-w-[240px]">
            <div className="flex items-baseline gap-2 sm:justify-end tabular-nums">
              <span className="text-base font-semibold text-slate-400 line-through">₹{welcomeOffer.regularPrice}</span>
              <span className="text-4xl font-black text-slate-950">₹{welcomeOffer.offerPrice}</span>
              <span className="text-xs font-semibold text-slate-600">/ 1st mo</span>
            </div>
            <button
              type="button"
              onClick={() => handleSelectPlan('business')}
              disabled={upgradingPlan !== null}
              className="w-full px-6 py-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-black transition flex items-center justify-center gap-2 cursor-pointer shadow-sm"
            >
              {upgradingPlan === 'business' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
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

      {/* SPOTLIGHT FEATURED PLAN: 1-YEAR UNLIMITED PASS (₹5,999/YR) */}
      <div className={`relative overflow-hidden rounded-3xl border-2 bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950 text-white p-6 sm:p-8 shadow-xl ${
        currentPlanId === 'business_annual' ? 'border-emerald-400 ring-2 ring-emerald-400/50' : 'border-emerald-500'
      }`}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 bg-emerald-400 text-slate-950 font-black text-[11px] uppercase tracking-wider px-3 py-1 rounded-full">
                <Sparkles className="w-3.5 h-3.5" /> Best Value • Most Shops Choose This
              </span>
              <span className="text-xs font-bold text-emerald-300 bg-emerald-500/15 border border-emerald-400/30 px-2.5 py-1 rounded-full">
                2 Months FREE — Save ₹1,189/year
              </span>
              {currentPlanId === 'business_annual' && (
                <span className="text-xs font-bold bg-white text-slate-950 px-2.5 py-1 rounded-full">
                  Active Plan
                </span>
              )}
            </div>

            <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
              Business Yearly Unlimited — Full 1 Year Pass
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              Get <strong>every single Unlimited feature</strong> of the ₹599/month plan locked in for <strong>12 full months</strong>. Unlimited orders, zero caps, automatic printing, multi-printer routing, nightly auto-cleanup, and 100+ free tools — at an effective cost of just <strong className="text-emerald-300">₹499/month</strong> (₹16/day!).
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-xs text-slate-200">
              <div className="flex items-center gap-2"><Check className="w-4 h-4 text-emerald-400 shrink-0" /> <strong>UNLIMITED orders</strong> for 365 days</div>
              <div className="flex items-center gap-2"><Check className="w-4 h-4 text-emerald-400 shrink-0" /> Zero staff, zero calculations, zero queues</div>
              <div className="flex items-center gap-2"><Check className="w-4 h-4 text-emerald-400 shrink-0" /> Multi-printer B&amp;W / Color auto-routing</div>
              <div className="flex items-center gap-2"><Check className="w-4 h-4 text-emerald-400 shrink-0" /> No WhatsApp mess + nightly auto file cleanup</div>
              <div className="flex items-center gap-2"><Check className="w-4 h-4 text-emerald-400 shrink-0" /> Automatic Sunday UPI payouts to your bank</div>
              <div className="flex items-center gap-2"><Check className="w-4 h-4 text-emerald-400 shrink-0" /> 100+ free PDF, ID card &amp; print shop tools</div>
            </div>
          </div>

          <div className="bg-white/10 backdrop-blur-xs border border-white/15 rounded-2xl p-6 min-w-[260px] flex flex-col justify-between space-y-4 shrink-0">
            <div className="space-y-1 tabular-nums">
              <div className="flex items-center gap-2">
                <span className="text-sm text-slate-400 line-through font-semibold">₹7,188/yr</span>
                <span className="text-[11px] font-extrabold text-emerald-300 bg-emerald-500/20 px-2 py-0.5 rounded-md">
                  SAVE ₹1,189
                </span>
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-4xl font-black text-white">₹5,999</span>
                <span className="text-xs text-slate-300 font-semibold">/ 1 full year</span>
              </div>
              <p className="text-xs text-emerald-300 font-bold">
                Only ₹499/month • Less than ₹17/day
              </p>
            </div>

            {currentPlanId === 'business_annual' ? (
              <button
                disabled
                className="w-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 font-bold py-3 rounded-xl text-xs cursor-default flex items-center justify-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4" /> Active 1-Year Plan
              </button>
            ) : (
              <button
                onClick={() => handleSelectPlan('business_annual')}
                disabled={upgradingPlan !== null}
                className="w-full bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-black py-3.5 px-5 rounded-xl text-sm transition cursor-pointer shadow-lg flex items-center justify-center gap-2"
              >
                {upgradingPlan === 'business_annual' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <>
                    <span>Activate 1-Year Pass (₹5,999)</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            )}
            <p className="text-[11px] text-slate-300 text-center">
              One payment for the entire year. Zero monthly billing hassle.
            </p>
          </div>
        </div>
      </div>

      {/* THE 4 MONTHLY PLAN CARDS */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h2 className="text-xl font-black text-slate-900 tracking-tight">Monthly Plans</h2>
            <p className="text-xs text-slate-500">
              Prefer paying monthly? Start with <strong>Business Unlimited (₹599/mo with Auto-Renew)</strong> or start small and scale anytime.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 items-stretch">
          {/* 1. FREE PLAN */}
          <div className={`bg-white rounded-2xl border p-6 flex flex-col justify-between transition-colors relative ${
            currentPlanId === 'free'
              ? 'border-slate-900 ring-1 ring-slate-900'
              : 'border-slate-200 hover:border-slate-300'
          }`}>
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-600">Free Trial</span>
                {currentPlanId === 'free' && (
                  <span className="text-[11px] font-semibold text-slate-900 bg-slate-100 px-2 py-0.5 rounded-md">
                    Active
                  </span>
                )}
              </div>
              <div className="mb-4 tabular-nums">
                <span className="text-3xl font-bold text-slate-950">₹0</span>
                <span className="text-slate-500 text-xs font-medium"> / forever</span>
              </div>
              <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3.5 mb-5">
                <span className="block text-[11px] font-semibold text-emerald-700 uppercase tracking-wide">Capacity</span>
                <span className="text-sm font-bold text-slate-900 tabular-nums">15 Days Unlimited, then {FREE_MONTHLY_ORDER_LIMIT}/mo</span>
                <p className="text-xs text-slate-600 mt-1">Unlimited for 15 days, then continue free with {FREE_MONTHLY_ORDER_LIMIT} orders every month.</p>
              </div>

              <ul className="space-y-2 text-xs text-slate-600 mb-6">
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span><strong>15 days FREE</strong> with <strong>Unlimited</strong> orders</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Then <strong>{FREE_MONTHLY_ORDER_LIMIT} FREE orders/month</strong> forever</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Counter QR code ordering portal</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>100+ free PDF &amp; print shop tools</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Live order alerts &amp; pickup queue</span>
                </li>
              </ul>
            </div>

            <div>
              {currentPlanId === 'free' ? (
                <button
                  disabled
                  className="w-full bg-slate-100 text-slate-500 font-semibold py-2.5 rounded-xl text-xs cursor-default flex items-center justify-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4 text-slate-500" /> Current Plan
                </button>
              ) : (
                <button
                  onClick={() => handleSelectPlan('free')}
                  disabled={upgradingPlan !== null}
                  className="w-full bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold py-2.5 rounded-xl text-xs transition cursor-pointer"
                >
                  Switch to Free Plan
                </button>
              )}
              <p className="text-[11px] text-slate-400 text-center mt-2">15 days unlimited, then {FREE_MONTHLY_ORDER_LIMIT} orders/month free.</p>
            </div>
          </div>

          {/* 2. STARTER PLAN */}
          <div className={`bg-white rounded-2xl border p-6 flex flex-col justify-between transition-colors relative ${
            currentPlanId === 'starter'
              ? 'border-slate-900 ring-1 ring-slate-900'
              : 'border-slate-200 hover:border-slate-300'
          }`}>
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-700">Starter</span>
                {currentPlanId === 'starter' && (
                  <span className="text-[11px] font-semibold text-slate-900 bg-slate-100 px-2 py-0.5 rounded-md">
                    Active
                  </span>
                )}
              </div>
              <div className="mb-4 tabular-nums">
                <div className="flex items-baseline gap-1">
                  <span className="text-3xl font-bold text-slate-950">₹99</span>
                  <span className="text-slate-500 text-xs font-medium">/month</span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1">UPI &amp; Card Autopay</p>
              </div>
              <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3.5 mb-5">
                <span className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wide">Capacity</span>
                <span className="text-sm font-semibold text-slate-900 tabular-nums">200 orders / month</span>
                <p className="text-xs text-slate-500 mt-1">For small neighborhood stationery shops.</p>
              </div>

              <div className="space-y-2.5 mb-6">
                <p className="text-[11px] uppercase tracking-wider font-semibold text-slate-400">Everything in Free, plus:</p>
                <ul className="space-y-2 text-xs text-slate-600">
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>Up to <strong>200 orders</strong> per month</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>Direct Windows 1-click auto-print relay</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>Custom print rates &amp; bulk discounts</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>Weekly Sunday UPI settlements</span>
                  </li>
                </ul>
              </div>
            </div>

            <div>
              {currentPlanId === 'starter' ? (
                <button
                  disabled
                  className="w-full bg-slate-100 text-slate-500 font-semibold py-2.5 rounded-xl text-xs cursor-default flex items-center justify-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4 text-slate-500" /> Current Plan
                </button>
              ) : (
                <button
                  onClick={() => handleSelectPlan('starter')}
                  disabled={upgradingPlan !== null}
                  className="w-full bg-slate-900 hover:bg-slate-800 text-white font-semibold py-2.5 rounded-xl text-xs transition cursor-pointer"
                >
                  {upgradingPlan === 'starter' ? <Loader2 className="w-4 h-4 animate-spin mx-auto" /> : 'Upgrade to Starter'}
                </button>
              )}
              <p className="text-[11px] text-slate-400 text-center mt-2">Up to 200 orders every month.</p>
            </div>
          </div>

          {/* 3. BUSINESS UNLIMITED PLAN (₹599/MO WITH AUTO-RENEW) */}
          <div className={`bg-white rounded-2xl border-2 p-6 flex flex-col justify-between transition-colors relative shadow-md ${
            currentPlanId === 'business'
              ? 'border-indigo-600 ring-2 ring-indigo-600/20'
              : 'border-indigo-600'
          }`}>
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-extrabold uppercase tracking-wider text-indigo-700">Business Unlimited</span>
                <span className="text-[10px] font-bold bg-indigo-600 text-white px-2 py-0.5 rounded-md">
                  {currentPlanId === 'business' ? 'Active' : 'Unlimited'}
                </span>
              </div>
              <div className="mb-4 tabular-nums">
                {welcomeOffer.eligible ? (
                  <>
                    <div className="flex items-baseline gap-2">
                      <span className="text-base font-semibold text-slate-400 line-through">₹{welcomeOffer.regularPrice}</span>
                      <span className="text-3xl font-black text-indigo-700">₹{welcomeOffer.offerPrice}</span>
                      <span className="text-slate-500 text-xs font-medium">/ 1st mo</span>
                    </div>
                    <div className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md mt-1.5">
                      <Tag className="w-3 h-3" />
                      <span>{welcomeOffer.couponCode} Auto-Applied · Then ₹{welcomeOffer.regularPrice}/mo</span>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex items-baseline gap-1">
                      <span className="text-3xl font-black text-slate-950">₹599</span>
                      <span className="text-slate-500 text-xs font-medium">/month</span>
                    </div>
                    <div className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-md mt-1.5">
                      <RefreshCw className="w-3 h-3" />
                      <span>Auto-Renew Enabled (UPI / Card)</span>
                    </div>
                  </>
                )}
              </div>
              <div className="bg-indigo-50/70 border border-indigo-200/80 rounded-xl p-3.5 mb-5">
                <span className="block text-[11px] font-bold text-indigo-700 uppercase tracking-wide">Capacity</span>
                <span className="text-sm font-black text-slate-950">UNLIMITED orders / month</span>
                <p className="text-xs text-slate-600 mt-1">Replaces a ₹20,000/mo counter staff with full automation.</p>
              </div>

              <div className="space-y-2.5 mb-6">
                <p className="text-[11px] uppercase tracking-wider font-semibold text-slate-400">Everything included:</p>
                <ul className="space-y-2 text-xs text-slate-700">
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span><strong>UNLIMITED print orders</strong> (zero caps)</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>No staff needed — full QR self-service</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>Zero manual calculations &amp; zero queues</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>No WhatsApp files — auto-clean every night</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span><strong>Multi-printer routing</strong> (B&amp;W / Color)</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>Weekly Sunday UPI settlements &amp; reports</span>
                  </li>
                </ul>
              </div>
            </div>

            <div className="space-y-2">
              {currentPlanId === 'business' ? (
                <button
                  disabled
                  className="w-full bg-indigo-50 text-indigo-700 font-semibold py-2.5 rounded-xl text-xs cursor-default flex items-center justify-center gap-1.5 border border-indigo-200"
                >
                  <CheckCircle2 className="w-4 h-4" /> Current Plan
                </button>
              ) : (
                <button
                  onClick={() => handleSelectPlan('business')}
                  disabled={upgradingPlan !== null}
                  className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-2.5 rounded-xl text-xs transition cursor-pointer shadow-xs"
                >
                  {upgradingPlan === 'business' ? (
                    <Loader2 className="w-4 h-4 animate-spin mx-auto" />
                  ) : welcomeOffer.eligible ? (
                    `Claim ₹${welcomeOffer.offerPrice} (Auto-Pay ₹${welcomeOffer.regularPrice}/mo)`
                  ) : (
                    'Start ₹599/mo (Auto-Renew)'
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => handleSelectPlan('business_annual')}
                disabled={upgradingPlan !== null || currentPlanId === 'business_annual'}
                className="w-full text-[11px] font-bold text-emerald-700 hover:text-emerald-800 text-center cursor-pointer disabled:opacity-50"
              >
                Or get 1 Year for ₹5,999 (Save ₹1,189) →
              </button>
            </div>
          </div>

          {/* 4. BUSINESS PLUS / SPECIAL SUPPORT PLAN (₹1,499/MO ANCHOR TIER) */}
          <div className={`bg-slate-900 text-white rounded-2xl border border-slate-800 p-6 flex flex-col justify-between transition-colors relative ${
            currentPlanId === 'business_plus' || highlightedPlan === 'business_plus'
              ? 'ring-2 ring-amber-400'
              : ''
          }`}>
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold uppercase tracking-wider text-amber-400">Business Plus</span>
                <span className="text-[10px] font-semibold bg-white/10 text-amber-300 px-2 py-0.5 rounded-md border border-amber-400/20">
                  {currentPlanId === 'business_plus' ? 'Active' : 'VIP Support'}
                </span>
              </div>
              <div className="mb-4 tabular-nums">
                <div className="flex items-baseline gap-1">
                  <span className="text-3xl font-bold text-white">₹{businessPlusPrice.toLocaleString('en-IN')}</span>
                  <span className="text-slate-400 text-xs font-medium">/month</span>
                </div>
                <p className="text-[11px] text-slate-400 mt-1">Enterprise VIP Support Plan</p>
              </div>
              <div className="bg-white/5 border border-white/10 rounded-xl p-3.5 mb-5">
                <span className="block text-[11px] font-semibold text-amber-300 uppercase tracking-wide">Special Support</span>
                <span className="text-sm font-semibold text-white">Unlimited + Dedicated VIP Help</span>
                <p className="text-xs text-slate-300 mt-1">Same Unlimited orders plus 1-on-1 special app support &amp; Passport Studio.</p>
              </div>

              <div className="space-y-2.5 mb-6">
                <p className="text-[11px] uppercase tracking-wider font-semibold text-slate-400">Everything in Business, plus:</p>
                <ul className="space-y-2 text-xs text-slate-300">
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <span className="text-white font-medium">Dedicated Special App Support line</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <span>1-on-1 remote printer setup &amp; assistance</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <span>Passport Photo &amp; Attire Studio included</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <span>Multi-counter &amp; multi-branch staff access</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <span>Priority feature &amp; custom SLA onboarding</span>
                  </li>
                </ul>
              </div>
            </div>

            <div>
              {currentPlanId === 'business_plus' ? (
                <button
                  disabled
                  className="w-full bg-white/10 text-amber-300 font-semibold py-2.5 rounded-xl text-xs cursor-default flex items-center justify-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4 text-amber-400" /> Current Plan
                </button>
              ) : (
                <button
                  onClick={() => handleSelectPlan('business_plus')}
                  disabled={upgradingPlan !== null}
                  className="w-full bg-white/10 hover:bg-white/20 text-white border border-white/20 font-semibold py-2.5 rounded-xl text-xs transition cursor-pointer"
                >
                  {upgradingPlan === 'business_plus' ? <Loader2 className="w-4 h-4 animate-spin mx-auto" /> : `Choose VIP Support (₹${businessPlusPrice}/mo)`}
                </button>
              )}
              <p className="text-[11px] text-slate-400 text-center mt-2">For large multi-branch print chains.</p>
            </div>
          </div>
        </div>
      </div>

      {/* DETAILED BENEFITS SECTION */}
      <div className="bg-white rounded-3xl border border-slate-200/90 p-6 sm:p-8 shadow-xs space-y-6">
        <div className="max-w-2xl space-y-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-700">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Built to Save ₹20,000/month &amp; Hours of Daily Stress</span>
          </div>
          <h2 className="text-2xl font-black text-slate-950 tracking-tight">
            Every daily print-shop headache solved automatically
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            Whether you take the <strong>₹599/month</strong> plan or lock in the <strong>₹5,999/year</strong> plan (just ₹499/mo), your shop gets complete hands-free counter automation.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {SHOP_BENEFITS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="p-5 rounded-2xl bg-slate-50/80 border border-slate-200/80 hover:border-indigo-200 hover:bg-white transition space-y-2.5"
              >
                <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-xs">
                  <Icon className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-sm text-slate-900">{item.title}</h3>
                  <p className="text-[11px] font-bold text-emerald-700 mt-0.5">{item.subtitle}</p>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">{item.description}</p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Plan Feature Comparison Table */}
      <div className="bg-white rounded-3xl border border-slate-200/80 p-6 sm:p-8 shadow-xs overflow-hidden">
        <div className="mb-6">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 border border-slate-200/80 text-[11px] font-bold text-slate-600 mb-2">
            Side-by-Side Comparison
          </div>
          <h3 className="text-xl font-black text-slate-900 tracking-tight">Compare Every Plan</h3>
          <p className="text-xs text-slate-500 mt-1">
            Business Monthly (₹599/mo) and Business Yearly (₹5,999/yr) both include <strong>UNLIMITED</strong> orders and full automation.
          </p>
        </div>

        <div className="overflow-x-auto -mx-6 sm:mx-0">
          <table className="w-full text-left border-collapse text-xs min-w-[760px]">
            <thead>
              <tr className="border-b border-slate-200/90 text-slate-500 font-bold uppercase tracking-wider text-[11px]">
                <th className="py-3.5 px-4 bg-slate-50/60 rounded-tl-xl">Feature</th>
                <th className="py-3.5 px-3 text-center bg-slate-50/60">Free (₹0)</th>
                <th className="py-3.5 px-3 text-center bg-slate-50/60">Starter (₹99)</th>
                <th className="py-3.5 px-3 text-center text-indigo-700 bg-indigo-50/70 font-black">Business (₹599/mo)</th>
                <th className="py-3.5 px-3 text-center text-emerald-800 bg-emerald-50 border-t border-x border-emerald-200 rounded-t-xl font-black">Yearly (₹5,999/yr)</th>
                <th className="py-3.5 px-3 text-center bg-slate-50/60 rounded-tr-xl">VIP Plus (₹{businessPlusPrice})</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              <tr className="hover:bg-slate-50/50">
                <td className="py-3.5 px-4 font-bold text-slate-900">Order Limit</td>
                <td className="py-3.5 px-3 text-center font-bold text-emerald-700">UNLIMITED (15 Days)</td>
                <td className="py-3.5 px-3 text-center font-semibold text-slate-700">200 orders/mo</td>
                <td className="py-3.5 px-3 text-center font-black text-indigo-700 bg-indigo-50/30">UNLIMITED</td>
                <td className="py-3.5 px-3 text-center font-black text-emerald-700 bg-emerald-50/40 border-x border-emerald-100">UNLIMITED</td>
                <td className="py-3.5 px-3 text-center font-bold text-slate-700">UNLIMITED</td>
              </tr>
              <tr className="hover:bg-slate-50/50">
                <td className="py-3.5 px-4 font-medium text-slate-800">Effective Monthly Cost</td>
                <td className="py-3.5 px-3 text-center">₹0</td>
                <td className="py-3.5 px-3 text-center">₹99/mo</td>
                <td className="py-3.5 px-3 text-center font-bold text-indigo-700 bg-indigo-50/30">₹599/mo (Auto-Renew)</td>
                <td className="py-3.5 px-3 text-center font-black text-emerald-700 bg-emerald-50/40 border-x border-emerald-100">₹499/mo (Save ₹1,189)</td>
                <td className="py-3.5 px-3 text-center">₹{businessPlusPrice}/mo</td>
              </tr>
              <tr className="hover:bg-slate-50/50">
                <td className="py-3.5 px-4 font-medium text-slate-800">No Staff Needed — QR Self-Service &amp; Auto-Print</td>
                <td className="py-3.5 px-3 text-center text-slate-400">Basic</td>
                <td className="py-3.5 px-3 text-center"><Check className="w-4 h-4 text-emerald-600 mx-auto" /></td>
                <td className="py-3.5 px-3 text-center bg-indigo-50/30"><Check className="w-4 h-4 text-emerald-600 mx-auto" /></td>
                <td className="py-3.5 px-3 text-center bg-emerald-50/40 border-x border-emerald-100"><Check className="w-4 h-4 text-emerald-600 mx-auto" /></td>
                <td className="py-3.5 px-3 text-center"><Check className="w-4 h-4 text-emerald-600 mx-auto" /></td>
              </tr>
              <tr className="hover:bg-slate-50/50">
                <td className="py-3.5 px-4 font-medium text-slate-800">Auto Price Calculations &amp; Bulk Discounts</td>
                <td className="py-3.5 px-3 text-center text-slate-400">Standard</td>
                <td className="py-3.5 px-3 text-center"><Check className="w-4 h-4 text-emerald-600 mx-auto" /></td>
                <td className="py-3.5 px-3 text-center bg-indigo-50/30"><Check className="w-4 h-4 text-emerald-600 mx-auto" /></td>
                <td className="py-3.5 px-3 text-center bg-emerald-50/40 border-x border-emerald-100"><Check className="w-4 h-4 text-emerald-600 mx-auto" /></td>
                <td className="py-3.5 px-3 text-center"><Check className="w-4 h-4 text-emerald-600 mx-auto" /></td>
              </tr>
              <tr className="hover:bg-slate-50/50">
                <td className="py-3.5 px-4 font-medium text-slate-800">No WhatsApp Files — Auto Nightly Server Cleanup</td>
                <td className="py-3.5 px-3 text-center"><Check className="w-4 h-4 text-emerald-600 mx-auto" /></td>
                <td className="py-3.5 px-3 text-center"><Check className="w-4 h-4 text-emerald-600 mx-auto" /></td>
                <td className="py-3.5 px-3 text-center bg-indigo-50/30"><Check className="w-4 h-4 text-emerald-600 mx-auto" /></td>
                <td className="py-3.5 px-3 text-center bg-emerald-50/40 border-x border-emerald-100"><Check className="w-4 h-4 text-emerald-600 mx-auto" /></td>
                <td className="py-3.5 px-3 text-center"><Check className="w-4 h-4 text-emerald-600 mx-auto" /></td>
              </tr>
              <tr className="hover:bg-slate-50/50">
                <td className="py-3.5 px-4 font-medium text-slate-800">Multi-Printer Routing (B&amp;W / Color)</td>
                <td className="py-3.5 px-3 text-center text-slate-300 font-bold">—</td>
                <td className="py-3.5 px-3 text-center text-slate-300 font-bold">—</td>
                <td className="py-3.5 px-3 text-center bg-indigo-50/30"><Check className="w-4 h-4 text-emerald-600 mx-auto" /></td>
                <td className="py-3.5 px-3 text-center bg-emerald-50/40 border-x border-emerald-100"><Check className="w-4 h-4 text-emerald-600 mx-auto" /></td>
                <td className="py-3.5 px-3 text-center"><Check className="w-4 h-4 text-emerald-600 mx-auto" /></td>
              </tr>
              <tr className="hover:bg-slate-50/50">
                <td className="py-3.5 px-4 font-medium text-slate-800">100+ Free PDF, ID Card &amp; Document Tools</td>
                <td className="py-3.5 px-3 text-center"><Check className="w-4 h-4 text-emerald-600 mx-auto" /></td>
                <td className="py-3.5 px-3 text-center"><Check className="w-4 h-4 text-emerald-600 mx-auto" /></td>
                <td className="py-3.5 px-3 text-center bg-indigo-50/30"><Check className="w-4 h-4 text-emerald-600 mx-auto" /></td>
                <td className="py-3.5 px-3 text-center bg-emerald-50/40 border-x border-emerald-100"><Check className="w-4 h-4 text-emerald-600 mx-auto" /></td>
                <td className="py-3.5 px-3 text-center"><Check className="w-4 h-4 text-emerald-600 mx-auto" /></td>
              </tr>
              <tr className="hover:bg-slate-50/50">
                <td className="py-3.5 px-4 font-medium text-slate-800">Dedicated Special VIP App Support &amp; Passport Studio</td>
                <td className="py-3.5 px-3 text-center text-slate-300 font-bold">—</td>
                <td className="py-3.5 px-3 text-center text-slate-300 font-bold">—</td>
                <td className="py-3.5 px-3 text-center bg-indigo-50/30 text-slate-300 font-bold">—</td>
                <td className="py-3.5 px-3 text-center bg-emerald-50/40 border-x border-emerald-100 text-slate-300 font-bold">—</td>
                <td className="py-3.5 px-3 text-center">
                  <span className="inline-flex items-center gap-1 bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-semibold px-2 py-0.5 rounded-md">
                    <Crown className="w-3 h-3 text-amber-600" /> Included
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Admin Settings to Configure Business Plus Price */}
      {shop && (
        <div className="bg-white rounded-3xl border border-slate-200/80 p-6 sm:p-7 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-indigo-50 border border-indigo-100/60 text-indigo-600 rounded-2xl shadow-xs shrink-0">
                <Settings className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 tracking-tight">Enterprise &amp; Admin Plan Configuration</h3>
                <p className="text-xs text-slate-500 mt-0.5">Configure custom Business Plus VIP rate for enterprise shops</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowAdminConfig(!showAdminConfig)}
              className="text-xs font-bold text-indigo-600 hover:text-indigo-700 bg-indigo-50/80 hover:bg-indigo-100/70 border border-indigo-200/60 px-4 py-2 rounded-xl transition cursor-pointer self-start sm:self-auto shadow-xs"
            >
              {showAdminConfig ? 'Hide Settings' : 'Configure Business Plus Price'}
            </button>
          </div>

          {showAdminConfig && (
            <div className="space-y-4 pt-5 mt-5 border-t border-slate-100">
              <div className="max-w-md">
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Business Plus VIP Monthly Rate (₹)
                </label>
                <div className="flex items-center gap-3">
                  <div className="relative flex-1">
                    <span className="absolute left-3.5 top-2.5 text-sm font-bold text-slate-400">₹</span>
                    <input
                      type="number"
                      min="599"
                      step="50"
                      value={businessPlusPrice}
                      onChange={(e) => setBusinessPlusPrice(Number(e.target.value) || 0)}
                      className="w-full pl-8 pr-4 py-2.5 bg-slate-50/50 border border-slate-200 rounded-xl text-sm font-bold text-slate-800 outline-none focus:bg-white focus:ring-3 focus:ring-indigo-500/15 focus:border-indigo-500 transition shadow-xs"
                    />
                  </div>
                  <button
                    onClick={handleSaveAdminBusinessPlusPrice}
                    disabled={savingAdminPrice}
                    className="bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold px-5 py-2.5 rounded-xl transition flex items-center gap-2 cursor-pointer disabled:opacity-50 shadow-sm"
                  >
                    {savingAdminPrice ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                    <span>Save Rate</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Frequently Asked Questions */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-5">
        <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2 tracking-tight">
          <HelpCircle className="w-5 h-5 text-slate-600" /> Frequently Asked Questions
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-slate-600">
          <div className="bg-slate-50/60 p-5 rounded-2xl border border-slate-200/80">
            <h4 className="font-bold text-slate-900 mb-1.5 text-sm">Is ₹599/month truly Unlimited?</h4>
            <p className="leading-relaxed">
              Yes! Both the ₹599/month Business plan and the ₹5,999/year Business Yearly plan come with completely unlimited print orders—no monthly cap even during college exam rush weeks.
            </p>
          </div>
          <div className="bg-slate-50/60 p-5 rounded-2xl border border-slate-200/80">
            <h4 className="font-bold text-slate-900 mb-1.5 text-sm">Why do most shop owners pick the ₹5,999 Yearly plan?</h4>
            <p className="leading-relaxed">
              Paying ₹599/month for 12 months costs ₹7,188. With the ₹5,999 Yearly Pass, you get the exact same Unlimited features for 1 full year and save ₹1,189 (2 months completely free—only ₹499/month).
            </p>
          </div>
          <div className="bg-slate-50/60 p-5 rounded-2xl border border-slate-200/80">
            <h4 className="font-bold text-slate-900 mb-1.5 text-sm">How does Auto-Renew work on the ₹599/month plan?</h4>
            <p className="leading-relaxed">
              The ₹599/month plan automatically renews via Razorpay UPI or Card Autopay so your print counter never stops mid-day. You can switch to Yearly or cancel anytime from your dashboard.
            </p>
          </div>
          <div className="bg-slate-50/60 p-5 rounded-2xl border border-slate-200/80">
            <h4 className="font-bold text-slate-900 mb-1.5 text-sm">How does it save me from paying a ₹20,000/mo employee?</h4>
            <p className="leading-relaxed">
              Customers scan your QR code, upload their own PDFs, choose color/copies, and pay online—so you never need a dedicated person just to receive WhatsApp files, count pages, and hit Ctrl+P.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
