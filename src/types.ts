export const KERALA_DISTRICTS = [
  'Alappuzha',
  'Ernakulam',
  'Idukki',
  'Kannur',
  'Kasaragod',
  'Kollam',
  'Kottayam',
  'Kozhikode',
  'Malappuram',
  'Palakkad',
  'Pathanamthitta',
  'Thiruvananthapuram',
  'Thrissur',
  'Wayanad',
] as const;

export type KeralaDistrict = (typeof KERALA_DISTRICTS)[number];

export interface AdminVerificationRequest {
  id: string;
  title: string;
  message: string;
  category: 'map_link' | 'address' | 'upi' | 'documents' | 'general';
  requestedAt: number;
  requestedBy?: string;
}

export function isValidGoogleMapsLink(link: string): boolean {
  const trimmed = (link || '').trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    const full = trimmed.toLowerCase();
    return (
      host === 'maps.app.goo.gl' ||
      host === 'goo.gl' ||
      host === 'g.page' ||
      host === 'maps.google.com' ||
      host === 'maps.google.co.in' ||
      (host.includes('google.') && (full.includes('/maps') || full.includes('maps.google')))
    );
  } catch {
    return false;
  }
}

export function parseCoordsFromMapLink(link: string): { lat: number; lng: number } | null {
  const match =
    link.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) ||
    link.match(/[?&](?:q|ll)=(-?\d+\.\d+),(-?\d+\.\d+)/) ||
    link.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
  if (!match) return null;
  const lat = parseFloat(match[1]);
  const lng = parseFloat(match[2]);
  if (isNaN(lat) || isNaN(lng)) return null;
  return { lat, lng };
}

export type PrinterColorMode = 'bw' | 'color' | 'both';

export function getPrinterColorMode(printer?: {
  colorMode?: PrinterColorMode;
  mappedServices?: string[];
}): PrinterColorMode {
  if (
    printer?.colorMode === 'bw' ||
    printer?.colorMode === 'color' ||
    printer?.colorMode === 'both'
  ) {
    return printer.colorMode;
  }
  const svcs = printer?.mappedServices || [];
  const hasBw = svcs.includes('Black & White Printing');
  const hasColor = svcs.includes('Color Printing');
  if (hasBw && !hasColor) return 'bw';
  if (hasColor && !hasBw) return 'color';
  return 'both';
}

export function mappedServicesForColorMode(mode: PrinterColorMode): string[] {
  if (mode === 'bw') return ['Black & White Printing'];
  if (mode === 'color') return ['Color Printing'];
  return ['Black & White Printing', 'Color Printing'];
}

export function getShopColorCapabilities(shop?: Shop | null): {
  supportsBw: boolean;
  supportsColor: boolean;
} {
  if (!shop) return { supportsBw: true, supportsColor: true };
  if (Array.isArray(shop.printers) && shop.printers.length > 0) {
    const supportsBw = shop.printers.some((p) => {
      const m = getPrinterColorMode(p);
      return m === 'bw' || m === 'both';
    });
    const supportsColor = shop.printers.some((p) => {
      const m = getPrinterColorMode(p);
      return m === 'color' || m === 'both';
    });
    if (supportsBw || supportsColor) {
      return { supportsBw, supportsColor };
    }
  }
  if (Array.isArray(shop.services) && shop.services.length > 0) {
    const supportsBw = shop.services.includes('Black & White Printing');
    const supportsColor = shop.services.includes('Color Printing');
    if (supportsBw || supportsColor) {
      return { supportsBw, supportsColor };
    }
  }
  return { supportsBw: true, supportsColor: true };
}

export type Shop = {
  id: string;
  name: string;
  address: string;
  city?: string;
  phone?: string;
  email?: string;
  district?: string;
  state?: string;
  pinCode?: string;
  location?: { lat: number, lng: number };
  status?: 'pending' | 'approved' | 'rejected';
  approvedAt?: number;
  approvedBy?: string;
  rejectionReason?: string;
  ownerId?: string;
  rating: number;
  coverImage?: string;
  logo?: string;
  nameboardImage?: string | null;
  referralCode?: string;
  isOpen: boolean;
  testDemoUntil?: number;
  services?: string[];
  paperSizes?: string[];
  printers?: { id: string, name: string, mappedServices: string[], colorMode?: PrinterColorMode, testPrinted: boolean }[];
  openingHours?: { open: string, close: string };
  workingDays?: string[];
  mapLink?: string;
  phonepeMerchantId?: string;
  phonepeSaltKey?: string;
  phonepeSaltIndex?: string;
  razorpayKeyId?: string;
  razorpayKeySecret?: string;
  razorpayEnabled?: boolean;
  upiId?: string;
  upiName?: string;
  upiEnabled?: boolean;
  cashOnCounterEnabled?: boolean;
  paymentCollectionMode?: PaymentCollectionMode;
  termsAccepted?: boolean;
  termsAcceptedAt?: number;
  adminVerificationRequest?: AdminVerificationRequest | null;
  adminRequestDismissedId?: string;
  shopCode?: string;
  whatsappVerified?: boolean;
  whatsappPhone?: string;
  whatsappVerifiedAt?: number;
  lastExpiryReminderAt?: number;
  createdAt?: number;
  updatedAt?: number;
  settlementHistory?: ShopSettlementRecord[];
  plan?: SubscriptionPlanId;
  paidOrderCount?: number;
  businessPlusPrice?: number;
  subscription?: {
    plan: SubscriptionPlanId;
    periodStart?: number;
    periodEnd?: number;
    ordersThisMonth?: number;
    customBusinessPlusPrice?: number;
    autopay?: boolean;
    billingCycle?: 'monthly' | 'yearly';
    updatedAt?: number;
    status?: 'active' | 'cancelled';
    couponCode?: string;
    introOfferUsed?: boolean;
    introOfferPrice?: number;
    regularRenewalPrice?: number;
    nextBillingAt?: number;
    adminGranted?: boolean;
  };
  pricing?: {
    bwPage1?: number;
    bwPage2To15?: number;
    bwPage16Plus?: number;
    colorPage1?: number;
    colorPage2To15?: number;
    colorPage16Plus?: number;
    bwBase?: number;
    bwDoubleSide?: number;
    colorBase?: number;
    colorDoubleSide?: number;
    a3Multiplier?: number;
    glossyAddon?: number;
    photo6x4?: number;
    photo7x5?: number;
    photo8x6?: number;
    bw_single?: number;
    bw_double?: number;
    color_single?: number;
    color_double?: number;
    pvc_card?: number;
    photo_print?: number;
  };
};

export type PrintSettings = {
  color: 'Black & White' | 'Color';
  paperSize: 'A4' | 'A3' | 'Legal' | '6x4 Photo' | '7x5 Photo' | '8x6 Photo';
  paperType: 'Plain' | 'Glossy';
  orientation: 'Portrait' | 'Landscape';
  sides: 'Single' | 'Double';
  copies: number;
  pages: string;
  fitToPage?: boolean;
  scaleOption?: 'fit' | 'actual' | 'fill' | 'custom';
  customScalePercent?: number;
  isIdCard?: boolean;
  idCardLayout?: 'stacked' | 'side-by-side';
  isCollage?: boolean;
  collageImagesPerPage?: number;
};

export type StagedPrintGroup = {
  groupIndex: number;
  pageDocIds: string[];
  color: 'Black & White' | 'Color';
  duplex: boolean;
  orientation: 'Portrait' | 'Landscape';
  paperSize: 'A4' | 'A3' | 'Legal' | '6x4 Photo' | '7x5 Photo' | '8x6 Photo';
  paperType: 'Plain' | 'Glossy';
  fitToPage: boolean;
  copies: number;
};

export type OrderFile = {
  fileName: string;
  fileSize: number;
  fileType: string;
  fileUrl?: string;
  filePath?: string;
  pagesCount?: number;
  settings?: PrintSettings;
  price?: number;
  isIdCard?: boolean;
  idCardFrontUrl?: string;
  idCardBackUrl?: string;
  isCollage?: boolean;
  collageImagesPerPage?: number;
};

export type PaymentStatus = 
  | 'CREATED'
  | 'PAYMENT_PENDING'
  | 'PAID'
  | 'PAYMENT_FAILED'
  | 'PAYMENT_CANCELLED'
  | 'REFUND_PENDING'
  | 'REFUNDED';

export type PrintOrder = {
  id?: string;
  customerId: string;
  shopId: string;
  status: 'Uploaded' | 'Payment Complete' | 'Waiting' | 'Printing Started' | 'Printing Completed' | 'Ready for Pickup' | 'Completed' | 'Cancelled';
  paymentStatus?: PaymentStatus;
  paymentMethod?: string;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  razorpaySignature?: string;
  razorpayMerchantId?: string;
  paidAt?: number;
  amountPaid?: number;
  currency?: string;
  paymentAuditId?: string;
  files: OrderFile[];
  settings: PrintSettings;
  price: number;
  amount?: number;
  token: string;
  autoPrinted?: boolean;
  printedAt?: number;
  printedOn?: string;
  filesPurged?: boolean;
  filesPurgedAt?: number;
  shopNetAmount?: number;
  platformFeeAmount?: number;
  platformFeeWaived?: boolean;
  countedTowardsShopQuota?: boolean;
  paymentMode?: string;
  testModeNoPayment?: boolean;
  settlementStatus?: 'PENDING' | 'SETTLED' | 'NOT_APPLICABLE';
  settledAt?: number;
  settlementBatchId?: string;
  settlementReference?: string;
  createdAt: number;
};

export interface ShopSettlementRecord {
  id: string;
  amount: number;
  grossAmount?: number;
  expressFee?: number;
  payoutType?: 'sunday_free' | 'express_24h';
  settlementRequestId?: string;
  customerCollected: number;
  platformFee: number;
  orderCount: number;
  upiId: string;
  upiName?: string;
  reference?: string;
  settledAt: number;
  settledBy?: string;
}

export interface SettlementRequest {
  id: string;
  shopId: string;
  shopName: string;
  upiId: string;
  upiName: string;
  grossAmount: number;
  expressFee: number;
  netPayoutAmount: number;
  orderCount: number;
  orderIds: string[];
  status: 'pending' | 'settled' | 'rejected';
  requestedBy?: string;
  createdAt: number;
  updatedAt: number;
  settledAt?: number;
  settledBy?: string;
  settlementBatchId?: string;
  reference?: string;
  adminNote?: string;
}

export interface PaymentAuditLog {
  id: string;
  orderId: string;
  shopId: string;
  customerId?: string;
  razorpayOrderId: string;
  razorpayPaymentId?: string;
  razorpayMerchantId?: string;
  amount: number;
  currency: string;
  paymentStatus: PaymentStatus;
  paymentMethod?: string;
  source: 'customer_order' | 'subscription_plan';
  planId?: string;
  refundStatus?: string;
  refundAmount?: number;
  createdAt: number;
  updatedAt: number;
}

export type UserProfile = {
  uid: string;
  email: string;
  walletBalance: number;
  displayName?: string;
};

export type PaymentCollectionMode = 'automatic_pg' | 'direct_handover';

export type SubscriptionPlanId = 'free' | 'starter' | 'growth' | 'business' | 'business_annual' | 'business_plus';

export const PLAN_PRINTER_LIMITS: Record<SubscriptionPlanId, number> = {
  free: 1,
  starter: 2,
  growth: 3,
  business: 10,
  business_annual: 10,
  business_plus: 10,
};

export function getPlanPrinterLimit(planId?: string | null): number {
  const clean = String(planId || 'free').toLowerCase() as SubscriptionPlanId;
  return PLAN_PRINTER_LIMITS[clean] ?? 1;
}

export interface PartnerPlan {
  id: SubscriptionPlanId;
  name: string;
  price: number; // Exact amount billed per cycle (annual total for paid plans)
  monthlyEquivalent?: number;
  priceLabel: string;
  billingCycle: 'monthly' | 'yearly';
  autoRenew?: boolean;
  badge?: string;
  savingsLabel?: string;
  orderLimit: number | null; // null represents Unlimited
  orderLimitPeriod: 'day' | 'month';
  orderLimitLabel: string;
  printerLimit: number;
  printerLimitLabel: string;
  description: string;
  popular?: boolean;
  features: string[];
  upgradeMessage?: string;
}

export const PARTNER_PLANS: Record<SubscriptionPlanId, PartnerPlan> = {
  free: {
    id: 'free',
    name: 'Free Plan',
    price: 0,
    monthlyEquivalent: 0,
    priceLabel: '₹0 (10 orders/day)',
    billingCycle: 'monthly',
    badge: '10 Orders/Day • 1 Printer',
    orderLimit: 10,
    orderLimitPeriod: 'day',
    orderLimitLabel: '10 orders/day',
    printerLimit: 1,
    printerLimitLabel: '1 printer',
    description: 'Start free with up to 10 orders every day and 1 connected printer.',
    features: [
      'Up to 10 print orders every day',
      '1 connected printer',
      'Counter QR code order portal',
      'Windows 1-Click Auto-Print Connector',
      '100+ free PDF & print tools included'
    ],
    upgradeMessage: 'Upgrade to Starter (₹99/mo, billed annually) for 400 orders/month and 2 printers.'
  },
  starter: {
    id: 'starter',
    name: 'Starter',
    price: 1188,
    monthlyEquivalent: 99,
    priceLabel: '₹99/mo (₹1,188/year)',
    billingCycle: 'yearly',
    autoRenew: true,
    badge: 'Billed Annually • 2 Printers',
    savingsLabel: '₹1,188 billed yearly',
    orderLimit: 400,
    orderLimitPeriod: 'month',
    orderLimitLabel: '400 orders/month',
    printerLimit: 2,
    printerLimitLabel: 'Up to 2 printers',
    description: 'For neighborhood stationery & photocopy counters billed annually.',
    features: [
      'Up to 400 orders/month',
      'Up to 2 connected printers',
      'Billed annually (₹1,188/year)',
      'Auto-print relay & QR ordering portal',
      'Custom per-page rates & volume discounts',
      'Choose Online PG or Pay-at-Shop mode'
    ],
    upgradeMessage: 'Upgrade to Growth (₹199/mo, billed annually) for 500 orders/month and 3 printers.'
  },
  growth: {
    id: 'growth',
    name: 'Growth',
    price: 2388,
    monthlyEquivalent: 199,
    priceLabel: '₹199/mo (₹2,388/year)',
    billingCycle: 'yearly',
    autoRenew: true,
    badge: 'Billed Annually • 3 Printers',
    savingsLabel: '₹2,388 billed yearly',
    orderLimit: 500,
    orderLimitPeriod: 'month',
    orderLimitLabel: '500 orders/month',
    printerLimit: 3,
    printerLimitLabel: 'Up to 3 printers',
    description: 'Built for growing shops running multiple printers and steady daily volume.',
    features: [
      'Up to 500 orders/month',
      'Up to 3 connected printers',
      'Billed annually (₹2,388/year)',
      'Multi-printer B&W / Color routing',
      'Choose Online PG or Pay-at-Shop mode',
      'Nightly auto file cleanup & reports'
    ],
    upgradeMessage: 'Upgrade to Unlimited (₹399/mo, billed annually) for unlimited orders and 10 printers.'
  },
  business: {
    id: 'business',
    name: 'Unlimited',
    price: 4788,
    monthlyEquivalent: 399,
    priceLabel: '₹399/mo (₹4,788/year)',
    billingCycle: 'yearly',
    autoRenew: true,
    badge: 'Best Value • 10 Printers',
    savingsLabel: '₹4,788 billed yearly',
    orderLimit: null,
    orderLimitPeriod: 'month',
    orderLimitLabel: 'Unlimited orders',
    printerLimit: 10,
    printerLimitLabel: 'Up to 10 printers',
    popular: true,
    description: 'Unlimited orders and up to 10 printers — full automation billed annually.',
    features: [
      'UNLIMITED print orders (no cap)',
      'Up to 10 connected printers',
      'Billed annually (₹4,788/year)',
      'Multi-printer B&W / Color auto-routing',
      'Choose Online PG or Pay-at-Shop mode',
      'Sunday UPI settlements & nightly cleanup',
      '100+ free built-in PDF & print shop tools'
    ],
    upgradeMessage: 'All features unlocked for 10 printers with zero order caps.'
  },
  business_annual: {
    id: 'business_annual',
    name: 'Unlimited (Legacy Yearly)',
    price: 4788,
    monthlyEquivalent: 399,
    priceLabel: '₹399/mo (₹4,788/year)',
    billingCycle: 'yearly',
    autoRenew: true,
    badge: 'Unlimited • 10 Printers',
    savingsLabel: '₹4,788 billed yearly',
    orderLimit: null,
    orderLimitPeriod: 'month',
    orderLimitLabel: 'Unlimited orders',
    printerLimit: 10,
    printerLimitLabel: 'Up to 10 printers',
    description: 'Legacy yearly plan mapped to Unlimited orders and up to 10 printers.',
    features: [
      'UNLIMITED print orders (no cap)',
      'Up to 10 connected printers',
      'Billed annually (₹4,788/year)',
      'Multi-printer B&W / Color auto-routing',
      'Sunday UPI settlements & nightly cleanup'
    ]
  },
  business_plus: {
    id: 'business_plus',
    name: 'Business Plus (VIP)',
    price: 17988,
    monthlyEquivalent: 1499,
    priceLabel: '₹1,499/mo (₹17,988/year)',
    billingCycle: 'yearly',
    autoRenew: true,
    badge: 'VIP Support • 10 Printers',
    orderLimit: null,
    orderLimitPeriod: 'month',
    orderLimitLabel: 'Unlimited + VIP Support',
    printerLimit: 10,
    printerLimitLabel: 'Up to 10 printers',
    description: 'Legacy VIP enterprise tier with dedicated support and 10 printers.',
    features: [
      'All Unlimited features included',
      'Up to 10 connected printers',
      'Billed annually',
      'Dedicated phone & WhatsApp support desk',
      '1-on-1 remote printer installation & training'
    ]
  }
};

/**
 * Subscription/plan pricing is hidden from new and unverified users until the
 * admin explicitly approves/verifies their shop in Master Admin.
 */
export function isShopVerifiedForPricing(
  shop?: Shop | null,
  userEmail?: string | null
): boolean {
  if (userEmail && userEmail.toLowerCase().trim() === 'edwinmoothedan2006@gmail.com') {
    return true;
  }
  return Boolean(shop && shop.status === 'approved');
}

export const OFFICIAL_WHATSAPP_DISPLAY = '9048639020';
export const OFFICIAL_WHATSAPP_E164 = '919048639020';

/**
 * Returns the shop's 6-character uppercase verification code (e.g. EP4K92).
 * Uses `existingCode` when stored on the shop document; otherwise derives a stable
 * code from `shopId` so existing shops also get a consistent code immediately.
 */
export function getShopVerificationCode(shopId: string, existingCode?: string | null): string {
  const clean = String(existingCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (/^[A-Z0-9]{4,12}$/.test(clean)) return clean;
  const raw = String(shopId || 'SHOP').trim();
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  let n = hash >>> 0;
  for (let i = 0; i < 4; i++) {
    suffix += alphabet[n % alphabet.length];
    n = Math.floor(n / alphabet.length) ^ (i * 7 + 3);
  }
  return `EP${suffix}`;
}

export function buildShopVerificationMessage(shopCode: string): string {
  return `Hi EaziPrint\nVerify my number ${String(shopCode || '').trim().toUpperCase()}`;
}

export function buildShopVerificationWhatsAppUrl(shopCode: string): string {
  const msg = buildShopVerificationMessage(shopCode);
  return `https://wa.me/${OFFICIAL_WHATSAPP_E164}?text=${encodeURIComponent(msg)}`;
}



