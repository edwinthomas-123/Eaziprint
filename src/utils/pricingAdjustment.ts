import { PaymentCollectionMode, PrintOrder } from '../types';

export const AUTOMATIC_PG_FEE_RATE = 0.025; // 2.50% payment gateway & processing fee
export const DIRECT_HANDOVER_FEE_RATE = 0.035; // 3.50% platform service fee for direct counter handover
export const PLATFORM_PROCESSING_RATE = AUTOMATIC_PG_FEE_RATE;
export const PLATFORM_FEE_MIN_ORDER_AMOUNT = 0; // Applied with round-up across all paid orders
export const FREE_PLATFORM_FEE_ORDER_LIMIT = 0;

export function getShopPaymentCollectionMode(
  shop?: { paymentCollectionMode?: string | null } | null
): PaymentCollectionMode {
  return shop?.paymentCollectionMode === 'direct_handover' ? 'direct_handover' : 'automatic_pg';
}

export function getPlatformFeeRateForMode(mode?: PaymentCollectionMode | null): number {
  return mode === 'direct_handover' ? DIRECT_HANDOVER_FEE_RATE : AUTOMATIC_PG_FEE_RATE;
}

export function getPlatformFeeLabelForMode(mode?: PaymentCollectionMode | null): string {
  return mode === 'direct_handover'
    ? 'Platform service charge (3.5%, rounded)'
    : 'Payment gateway & processing fee (2.5%, rounded)';
}

export function isShopInFreePlatformFeeQuota(
  _shop?: { paidOrderCount?: number } | null
): boolean {
  // Fee applies across all paid orders per updated pricing policy
  return false;
}

/**
 * Calculates the rounded-up whole-rupee fee for any order total > 0:
 * - automatic_pg: 2.50% rounded UP to the next whole rupee
 * - direct_handover: 3.50% rounded UP to the next whole rupee
 */
export function calculateRoundedPlatformFee(
  basePrice: number,
  mode: PaymentCollectionMode = 'automatic_pg'
): number {
  const safeBase = Number(basePrice) || 0;
  if (safeBase <= 0) return 0;
  const rate = getPlatformFeeRateForMode(mode);
  const rawFee = Number((safeBase * rate).toFixed(6));
  return Math.max(1, Math.ceil(rawFee));
}

/**
 * Distributes the rounded-up whole-rupee fee evenly across uploaded documents
 * in whole-rupee increments so each document and the total reconcile cleanly.
 */
export function applyPlatformPriceDistribution(
  rawFilePrices: number[],
  options?: { waivePlatformFee?: boolean; paymentCollectionMode?: PaymentCollectionMode }
): {
  rawFilePrices: number[];
  adjustedFilePrices: number[];
  shopNetTotal: number;
  platformFee: number;
  customerTotal: number;
  feeRate: number;
  feeLabel: string;
  paymentCollectionMode: PaymentCollectionMode;
} {
  const mode: PaymentCollectionMode =
    options?.paymentCollectionMode === 'direct_handover' ? 'direct_handover' : 'automatic_pg';
  const feeRate = getPlatformFeeRateForMode(mode);
  const feeLabel = getPlatformFeeLabelForMode(mode);
  const cleanRaw = rawFilePrices.map((p) => Math.max(0, Number(p) || 0));
  const shopNetTotal = Number(cleanRaw.reduce((sum, p) => sum + p, 0).toFixed(2));

  if (cleanRaw.length === 0 || shopNetTotal <= 0) {
    return {
      rawFilePrices: cleanRaw,
      adjustedFilePrices: cleanRaw,
      shopNetTotal: 0,
      platformFee: 0,
      customerTotal: 0,
      feeRate,
      feeLabel,
      paymentCollectionMode: mode,
    };
  }

  if (options?.waivePlatformFee) {
    return {
      rawFilePrices: cleanRaw,
      adjustedFilePrices: cleanRaw.map((p) => Number(p.toFixed(2))),
      shopNetTotal,
      platformFee: 0,
      customerTotal: shopNetTotal,
      feeRate,
      feeLabel,
      paymentCollectionMode: mode,
    };
  }

  const platformFee = calculateRoundedPlatformFee(shopNetTotal, mode);
  if (platformFee <= 0) {
    return {
      rawFilePrices: cleanRaw,
      adjustedFilePrices: cleanRaw.map((p) => Number(p.toFixed(2))),
      shopNetTotal,
      platformFee: 0,
      customerTotal: shopNetTotal,
      feeRate,
      feeLabel,
      paymentCollectionMode: mode,
    };
  }
  const count = cleanRaw.length;
  const equalShare = Math.floor(platformFee / count);
  const remainder = platformFee % count;

  const adjustedFilePrices = cleanRaw.map((rawPrice, index) => {
    const share = equalShare + (index < remainder ? 1 : 0);
    return Number((rawPrice + share).toFixed(2));
  });

  const customerTotal = Number((shopNetTotal + platformFee).toFixed(2));

  return {
    rawFilePrices: cleanRaw,
    adjustedFilePrices,
    shopNetTotal,
    platformFee,
    customerTotal,
    feeRate,
    feeLabel,
    paymentCollectionMode: mode,
  };
}

const NON_PLATFORM_PAYMENT_MODES = new Set([
  'testing_free',
  'free',
  'cash',
  'cash_on_counter',
  'cod',
  'direct_handover',
  'direct_upi',
  'offline',
  'manual',
]);

/**
 * Resolves exact settlement numbers for an order (used by Admin Settlements & Shop Settlements).
 * Strictly counts ONLY verified platform-collected online PAID orders with a real Razorpay payment ID.
 */
export function getOrderSettlementBreakdown(order: PrintOrder): {
  customerPaid: number;
  shopNet: number;
  platformFee: number;
  isPaid: boolean;
  isDemoFree: boolean;
  isSettleable: boolean;
  isSettled: boolean;
  needsReview: boolean;
  excludeReason?: string;
} {
  const mode = String(order.paymentMode || '').toLowerCase().trim();
  const isDemoFree =
    Boolean(order.testModeNoPayment) ||
    mode === 'testing_free' ||
    mode === 'free';

  if (isDemoFree) {
    return {
      customerPaid: 0,
      shopNet: 0,
      platformFee: 0,
      isPaid: false,
      isDemoFree: true,
      isSettleable: false,
      isSettled: false,
      needsReview: false,
      excludeReason: 'Test / demo order (no money collected)',
    };
  }

  if (order.settlementStatus === 'NOT_APPLICABLE') {
    return {
      customerPaid: 0,
      shopNet: 0,
      platformFee: 0,
      isPaid: false,
      isDemoFree: false,
      isSettleable: false,
      isSettled: false,
      needsReview: false,
      excludeReason: 'Marked non-settleable',
    };
  }

  if (mode && NON_PLATFORM_PAYMENT_MODES.has(mode)) {
    return {
      customerPaid: 0,
      shopNet: 0,
      platformFee: 0,
      isPaid: false,
      isDemoFree: false,
      isSettleable: false,
      isSettled: false,
      needsReview: false,
      excludeReason: `Offline / non-platform payment (${mode})`,
    };
  }

  if (order.status === 'Cancelled') {
    return {
      customerPaid: 0,
      shopNet: 0,
      platformFee: 0,
      isPaid: false,
      isDemoFree: false,
      isSettleable: false,
      isSettled: false,
      needsReview: order.paymentStatus === 'PAID',
      excludeReason: 'Order cancelled',
    };
  }

  const refundStatus = String((order as any).refundStatus || '').toUpperCase();
  if (order.paymentStatus === 'REFUNDED' || refundStatus === 'REFUNDED') {
    return {
      customerPaid: 0,
      shopNet: 0,
      platformFee: 0,
      isPaid: false,
      isDemoFree: false,
      isSettleable: false,
      isSettled: false,
      needsReview: false,
      excludeReason: 'Order refunded',
    };
  }

  // NEVER infer paid solely from fulfillment status (Printing Started / Completed)
  if (order.paymentStatus !== 'PAID') {
    return {
      customerPaid: 0,
      shopNet: 0,
      platformFee: 0,
      isPaid: false,
      isDemoFree: false,
      isSettleable: false,
      isSettled: false,
      needsReview: false,
      excludeReason: `Payment status is ${order.paymentStatus || 'UNPAID'}`,
    };
  }

  const rzpId = String(order.razorpayPaymentId || '').trim();
  const hasVerifiedRzpId = /^pay_[a-zA-Z0-9]+$/.test(rzpId);
  if (!hasVerifiedRzpId) {
    return {
      customerPaid: 0,
      shopNet: 0,
      platformFee: 0,
      isPaid: false,
      isDemoFree: false,
      isSettleable: false,
      isSettled: order.settlementStatus === 'SETTLED',
      needsReview: true,
      excludeReason: 'Missing verified Razorpay payment ID',
    };
  }

  const rawPaid =
    typeof order.amountPaid === 'number' && Number.isFinite(order.amountPaid)
      ? order.amountPaid
      : Number(order.price || 0);
  const customerPaid = Number(Math.max(0, rawPaid).toFixed(2));

  if (customerPaid <= 0) {
    return {
      customerPaid: 0,
      shopNet: 0,
      platformFee: 0,
      isPaid: false,
      isDemoFree: false,
      isSettleable: false,
      isSettled: false,
      needsReview: true,
      excludeReason: 'Amount collected is ₹0.00',
    };
  }

  const rawShopNet =
    typeof order.shopNetAmount === 'number' && Number.isFinite(order.shopNetAmount) && order.shopNetAmount >= 0
      ? order.shopNetAmount
      : customerPaid;
  // Never allow payout to exceed actual money collected from the customer
  const shopNet = Number(Math.min(Math.max(0, rawShopNet), customerPaid).toFixed(2));
  const platformFee = Number(Math.max(0, customerPaid - shopNet).toFixed(2));

  const isSettled = order.settlementStatus === 'SETTLED';

  return {
    customerPaid,
    shopNet,
    platformFee,
    isPaid: true,
    isDemoFree: false,
    isSettleable: shopNet > 0 && !isSettled,
    isSettled,
    needsReview: false,
  };
}

/**
 * Returns the upcoming Sunday payout date string (weekly settlement schedule).
 */
export function getNextSundayLabel(now = new Date()): string {
  const day = now.getDay(); // 0 = Sunday
  if (day === 0) {
    return `Today (${now.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })})`;
  }
  const daysUntilSunday = 7 - day;
  const nextSun = new Date(now.getTime() + daysUntilSunday * 24 * 60 * 60 * 1000);
  return nextSun.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

export const FREE_TRIAL_DAYS = 0;
export const FREE_TRIAL_DURATION_MS = 0;
export const FREE_DAILY_ORDER_LIMIT = 10;
export const FREE_MONTHLY_ORDER_LIMIT = 10; // Kept as legacy alias for older imports
export const BUSINESS_REGULAR_MONTHLY_PRICE = 399;
export const BUSINESS_INTRO_COUPON_CODE = 'WELCOME199';
export const BUSINESS_INTRO_FIRST_MONTH_PRICE = 199;
export const EXPRESS_SETTLEMENT_FEE_INR = 5;

export function getFreeTrialStatus(
  shop?: { createdAt?: number; subscription?: { periodStart?: number; periodEnd?: number; adminGranted?: boolean } } | null,
  nowMs: number = Date.now()
): {
  trialStart: number;
  trialEnd: number;
  isExpired: boolean;
  daysRemaining: number;
} {
  const createdMs = Number(shop?.createdAt || 0);
  const subStartMs = Number(shop?.subscription?.periodStart || 0);
  const subEndMs = Number(shop?.subscription?.periodEnd || 0);

  // If admin explicitly granted a custom periodEnd, respect it; otherwise anchor 7 days to shop creation.
  if (shop?.subscription?.adminGranted && subEndMs > 0) {
    const start = subStartMs > 0 ? subStartMs : subEndMs - FREE_TRIAL_DURATION_MS;
    const msLeft = subEndMs - nowMs;
    return {
      trialStart: start,
      trialEnd: subEndMs,
      isExpired: msLeft <= 0,
      daysRemaining: msLeft > 0 ? Math.max(1, Math.ceil(msLeft / (24 * 60 * 60 * 1000))) : 0,
    };
  }

  const trialStart = createdMs > 0 ? createdMs : subStartMs > 0 ? subStartMs : nowMs;
  const trialEnd = trialStart + FREE_TRIAL_DURATION_MS;
  const msLeft = trialEnd - nowMs;

  return {
    trialStart,
    trialEnd,
    isExpired: msLeft <= 0,
    daysRemaining: msLeft > 0 ? Math.max(1, Math.ceil(msLeft / (24 * 60 * 60 * 1000))) : 0,
  };
}

export interface WelcomeOfferStatus {
  eligible: boolean;
  couponCode: string;
  offerPrice: number;
  regularPrice: number;
  discountAmount: number;
  trialExpired: boolean;
  alreadyUsed: boolean;
}

/**
 * Checks whether a shop qualifies for the post-trial ₹199 first-month Business Unlimited
 * offer (coupon WELCOME199 auto-applied), renewing automatically at ₹499/month.
 */
export function getWelcomeOfferStatus(
  shop?: {
    plan?: string;
    status?: string;
    createdAt?: number;
    subscription?: {
      plan?: string;
      periodStart?: number;
      periodEnd?: number;
      adminGranted?: boolean;
      introOfferUsed?: boolean;
      couponCode?: string;
    };
  } | null,
  nowMs: number = Date.now()
): WelcomeOfferStatus {
  const trial = getFreeTrialStatus(shop, nowMs);
  const currentPlan = String(shop?.plan || shop?.subscription?.plan || 'free').toLowerCase();
  const alreadyUsed = Boolean(
    shop?.subscription?.introOfferUsed ||
      (shop?.subscription?.couponCode &&
        String(shop.subscription.couponCode).toUpperCase() === BUSINESS_INTRO_COUPON_CODE)
  );
  const eligible = false;

  return {
    eligible,
    couponCode: BUSINESS_INTRO_COUPON_CODE,
    offerPrice: BUSINESS_INTRO_FIRST_MONTH_PRICE,
    regularPrice: BUSINESS_REGULAR_MONTHLY_PRICE,
    discountAmount: BUSINESS_REGULAR_MONTHLY_PRICE - BUSINESS_INTRO_FIRST_MONTH_PRICE,
    trialExpired: true,
    alreadyUsed,
  };
}

