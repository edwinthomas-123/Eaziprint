import { PrintOrder } from '../types';

export const PLATFORM_PROCESSING_RATE = 0.035; // 3.50%

/**
 * Calculates 3.50% of the base print total and always rounds UP to the next whole rupee (min ₹1 when > 0).
 * Examples:
 *  - ₹0.15 or ₹0.90 -> ₹1
 *  - ₹9.10 or ₹9.90 -> ₹10
 */
export function calculateRoundedPlatformFee(basePrice: number): number {
  const safeBase = Number(basePrice) || 0;
  if (safeBase <= 0) return 0;
  const rawFee = Number((safeBase * PLATFORM_PROCESSING_RATE).toFixed(6));
  return Math.max(1, Math.ceil(rawFee));
}

/**
 * Distributes the rounded-up whole-rupee adjustment evenly across uploaded documents
 * in whole-rupee increments so each document stays a clean price and no separate fee is shown.
 */
export function applyPlatformPriceDistribution(rawFilePrices: number[]): {
  rawFilePrices: number[];
  adjustedFilePrices: number[];
  shopNetTotal: number;
  platformFee: number;
  customerTotal: number;
} {
  const cleanRaw = rawFilePrices.map((p) => Math.max(0, Number(p) || 0));
  const shopNetTotal = Number(cleanRaw.reduce((sum, p) => sum + p, 0).toFixed(2));

  if (cleanRaw.length === 0 || shopNetTotal <= 0) {
    return {
      rawFilePrices: cleanRaw,
      adjustedFilePrices: cleanRaw,
      shopNetTotal: 0,
      platformFee: 0,
      customerTotal: 0,
    };
  }

  const platformFee = calculateRoundedPlatformFee(shopNetTotal);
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
  };
}

/**
 * Resolves exact settlement numbers for an order (used by Admin Settlements & Shop Settlements).
 */
export function getOrderSettlementBreakdown(order: PrintOrder): {
  customerPaid: number;
  shopNet: number;
  platformFee: number;
  isPaid: boolean;
  isDemoFree: boolean;
  isSettleable: boolean;
  isSettled: boolean;
} {
  const isDemoFree =
    Boolean(order.testModeNoPayment) ||
    order.paymentMode === 'testing_free' ||
    Number(order.price || 0) <= 0;

  const isPaid =
    !isDemoFree &&
    (order.paymentStatus === 'PAID' ||
      order.status === 'Payment Complete' ||
      order.status === 'Printing Started' ||
      order.status === 'Printing Completed' ||
      order.status === 'Ready for Pickup' ||
      order.status === 'Completed');

  if (!isPaid) {
    return {
      customerPaid: 0,
      shopNet: 0,
      platformFee: 0,
      isPaid: false,
      isDemoFree,
      isSettleable: false,
      isSettled: false,
    };
  }

  const customerPaid = Number((Number(order.amountPaid || order.price) || 0).toFixed(2));
  const shopNet =
    typeof order.shopNetAmount === 'number' && order.shopNetAmount >= 0
      ? Number(order.shopNetAmount.toFixed(2))
      : customerPaid;
  const platformFee =
    typeof order.platformFeeAmount === 'number' && order.platformFeeAmount >= 0
      ? Number(order.platformFeeAmount.toFixed(2))
      : Number(Math.max(0, customerPaid - shopNet).toFixed(2));

  const isSettled = order.settlementStatus === 'SETTLED';

  return {
    customerPaid,
    shopNet,
    platformFee,
    isPaid: true,
    isDemoFree: false,
    isSettleable: shopNet > 0 && !isSettled,
    isSettled,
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
