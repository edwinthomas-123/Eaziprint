import React, { useState, useEffect } from 'react';
import { User } from 'firebase/auth';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { doc, onSnapshot } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType, signInWithGoogle } from '../firebase';
import { Shop, SubscriptionPlanId, PARTNER_PLANS, isShopVerifiedForPricing } from '../types';
import toast from 'react-hot-toast';
import { openRazorpayModal } from '../utils/razorpay';
import {
  FREE_DAILY_ORDER_LIMIT,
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

    // Paid plans: Route through Razorpay gateway (ALL paid plans billed annually)
    const toastId = toast.loading(
      `Initiating annual checkout for ${PARTNER_PLANS[planId].name}...`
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
        })
      });

      const orderData = await orderRes.json();
      if (!orderRes.ok || !orderData.success || !orderData.subscriptionId || !orderData.autopay) {
        throw new Error(
          orderData.error || 'Autopay mandate is required for all paid plans, but could not be initialized. Please try again.'
        );
      }

      try {
        localStorage.setItem(`eaziprints_pending_sub_${targetShopId}`, orderData.subscriptionId);
      } catch (_) {}

      toast.dismiss(toastId);

      const checkoutDescription = `${PARTNER_PLANS[planId].name} (₹${Number(orderData.price || PARTNER_PLANS[planId].price).toLocaleString('en-IN')}/year) • Auto-Pay Enabled`;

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
          color: planId === 'business' || planId === 'business_annual' ? '#059669' : '#4f46e5'
        },
        handler: async (response) => {
          const verifyToast = toast.loading(
            'Verifying payment & activating annual plan...'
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

            try {
              localStorage.removeItem(`eaziprints_pending_sub_${targetShopId}`);
            } catch (_) {}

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
          Automate your print shop starting at <span className="text-emerald-700">₹99/month</span> billed annually.
        </h1>
        <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-2xl mx-auto">
          Start free with 10 orders/day and 1 printer. Upgrade anytime to Starter, Growth, or Unlimited — all paid plans are billed annually with zero hidden monthly surprises.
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
            <span className="text-base font-bold text-slate-900 tabular-nums">₹399 / mo <span className="text-[11px] font-medium text-slate-500">(₹4,788/yr)</span></span>
          </div>
          <ul className="space-y-1.5 text-xs text-slate-700">
            <li className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" /> Save ₹2,35,000+ every year on labor</li>
            <li className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" /> Unlimited orders &amp; up to 10 printers</li>
            <li className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" /> Online PG or Pay-at-Shop collection modes</li>
          </ul>
        </div>
      </div>

      {/* Annual Plans Grid */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
          <h2 className="text-lg font-bold text-slate-900 tracking-tight">Annual plans</h2>
          <p className="text-xs text-slate-500">All paid plans are billed once per year via UPI or Card Auto-Pay. Cancel anytime.</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
          {(['free', 'starter', 'growth', 'business'] as SubscriptionPlanId[]).map((planId) => {
            const plan = PARTNER_PLANS[planId];
            const isCurrent =
              currentPlanId === planId ||
              (planId === 'business' && currentPlanId === 'business_annual');
            const isUnlimited = planId === 'business';
            const monthlyDisplay = plan.monthlyEquivalent ?? (plan.price > 0 ? Math.round(plan.price / 12) : 0);

            return (
              <div
                key={planId}
                className={`bg-white rounded-2xl border p-6 flex flex-col justify-between transition-colors ${
                  isUnlimited || isCurrent || highlightedPlan === planId
                    ? 'border-slate-900 ring-1 ring-slate-900/10'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="space-y-5">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900">{plan.name}</span>
                      {isCurrent ? (
                        <span className="text-xs font-semibold text-emerald-700">Current</span>
                      ) : isUnlimited ? (
                        <span className="text-xs font-semibold text-emerald-700">Best value</span>
                      ) : null}
                    </div>
                    <p className="text-xs text-slate-500 min-h-[32px]">{plan.description}</p>
                  </div>

                  <div className="space-y-1 tabular-nums">
                    <div className="flex items-baseline gap-1">
                      <span className="text-3xl font-bold text-slate-950">₹{monthlyDisplay.toLocaleString('en-IN')}</span>
                      <span className="text-slate-500 text-xs">{planId === 'free' ? '/ forever' : '/ month'}</span>
                    </div>
                    <p className="text-xs text-slate-500">
                      {planId === 'free'
                        ? 'No Auto-Pay required'
                        : `Billed ₹${plan.price.toLocaleString('en-IN')} annually`}
                    </p>
                    <p className="text-xs font-semibold text-slate-800 pt-1">
                      {plan.orderLimitLabel} · {plan.printerLimitLabel}
                    </p>
                  </div>

                  <ul className="space-y-2.5 text-xs text-slate-600 pt-4 border-t border-slate-100">
                    {plan.features.map((feat, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-6">
                  {isCurrent ? (
                    <button
                      disabled
                      className="w-full bg-slate-100 text-slate-500 font-semibold py-2.5 rounded-xl text-xs cursor-default flex items-center justify-center gap-1.5"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Current plan
                    </button>
                  ) : (
                    <button
                      onClick={() => handleSelectPlan(planId)}
                      disabled={upgradingPlan !== null}
                      className={`w-full font-semibold py-2.5 rounded-xl text-xs transition cursor-pointer ${
                        isUnlimited
                          ? 'bg-slate-900 hover:bg-slate-800 text-white'
                          : 'bg-white hover:bg-slate-50 border border-slate-300 text-slate-900'
                      }`}
                    >
                      {upgradingPlan === planId ? (
                        <Loader2 className="w-4 h-4 animate-spin mx-auto" />
                      ) : planId === 'free' ? (
                        'Switch to Free'
                      ) : (
                        `Choose ${plan.name} (₹${plan.price.toLocaleString('en-IN')}/yr)`
                      )}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Key Benefits Grid */}
      <div className="space-y-5 pt-4 border-t border-slate-200">
        <div className="max-w-xl space-y-1">
          <h2 className="text-lg font-bold text-slate-900 tracking-tight">
            Built to replace manual counter work
          </h2>
          <p className="text-xs sm:text-sm text-slate-500">
            All paid plans include annual billing, automatic or pay-at-shop modes, and QR self-service.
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
            Every paid plan is billed annually via Razorpay UPI or Card Auto-Pay.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs min-w-[680px]">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 font-medium">
                <th className="py-3 px-6">Feature</th>
                <th className="py-3 px-3 text-center">Free</th>
                <th className="py-3 px-3 text-center">Starter</th>
                <th className="py-3 px-3 text-center">Growth</th>
                <th className="py-3 px-3 text-center text-emerald-700 font-semibold">Unlimited</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700 tabular-nums">
              <tr>
                <td className="py-3.5 px-6 font-medium text-slate-900">Order limit</td>
                <td className="py-3.5 px-3 text-center">{FREE_DAILY_ORDER_LIMIT} / day</td>
                <td className="py-3.5 px-3 text-center">400 / month</td>
                <td className="py-3.5 px-3 text-center">500 / month</td>
                <td className="py-3.5 px-3 text-center font-semibold text-emerald-700">Unlimited</td>
              </tr>
              <tr>
                <td className="py-3.5 px-6 font-medium text-slate-900">Connected printers</td>
                <td className="py-3.5 px-3 text-center">1 printer</td>
                <td className="py-3.5 px-3 text-center">2 printers</td>
                <td className="py-3.5 px-3 text-center">3 printers</td>
                <td className="py-3.5 px-3 text-center font-semibold text-emerald-700">10 printers</td>
              </tr>
              <tr>
                <td className="py-3.5 px-6 font-medium text-slate-900">Monthly equivalent</td>
                <td className="py-3.5 px-3 text-center">₹0</td>
                <td className="py-3.5 px-3 text-center">₹99 / mo</td>
                <td className="py-3.5 px-3 text-center">₹199 / mo</td>
                <td className="py-3.5 px-3 text-center font-semibold text-emerald-700">₹399 / mo</td>
              </tr>
              <tr>
                <td className="py-3.5 px-6 font-medium text-slate-900">Annual billing total</td>
                <td className="py-3.5 px-3 text-center text-slate-400">Free forever</td>
                <td className="py-3.5 px-3 text-center font-medium">₹1,188 / year</td>
                <td className="py-3.5 px-3 text-center font-medium">₹2,388 / year</td>
                <td className="py-3.5 px-3 text-center font-semibold text-emerald-700">₹4,788 / year</td>
              </tr>
              <tr>
                <td className="py-3.5 px-6 font-medium text-slate-900">Online PG &amp; Pay-at-Shop modes</td>
                <td className="py-3.5 px-3 text-center"><Check className="w-4 h-4 text-emerald-600 mx-auto" /></td>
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
            <h4 className="font-semibold text-slate-900 text-sm">How does annual billing work?</h4>
            <p className="leading-relaxed">
              Starter (₹99/mo → ₹1,188/year), Growth (₹199/mo → ₹2,388/year), and Unlimited (₹399/mo → ₹4,788/year) are all billed annually via Razorpay UPI or Card Auto-Pay. You can cancel anytime.
            </p>
          </div>
          <div className="space-y-1">
            <h4 className="font-semibold text-slate-900 text-sm">What happens on the Free plan?</h4>
            <p className="leading-relaxed">
              The Free plan stays ₹0 forever with up to 10 orders per day and 1 connected printer. Upgrade anytime as your shop grows.
            </p>
          </div>
          <div className="space-y-1">
            <h4 className="font-semibold text-slate-900 text-sm">How do Online PG and Pay-at-Shop modes work?</h4>
            <p className="leading-relaxed">
              Automatic Online PG collects payment online before auto-printing (2.5% payment gateway &amp; processing fee, rounded up). Pay-at-Shop disables online checkout so customers pay directly at your counter (3.5% platform service charge, rounded up).
            </p>
          </div>
          <div className="space-y-1">
            <h4 className="font-semibold text-slate-900 text-sm">How many printers can I connect?</h4>
            <p className="leading-relaxed">
              Free allows 1 printer, Starter allows 2 printers, Growth allows 3 printers, and Unlimited supports up to 10 connected printers.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
