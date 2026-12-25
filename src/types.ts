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
  plan?: 'free' | 'starter' | 'business' | 'business_annual' | 'business_plus';
  paidOrderCount?: number;
  businessPlusPrice?: number;
  subscription?: {
    plan: 'free' | 'starter' | 'business' | 'business_annual' | 'business_plus';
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

export type SubscriptionPlanId = 'free' | 'starter' | 'business' | 'business_annual' | 'business_plus';

export interface PartnerPlan {
  id: SubscriptionPlanId;
  name: string;
  price: number;
  priceLabel: string;
  billingCycle: 'monthly' | 'yearly';
  autoRenew?: boolean;
  badge?: string;
  savingsLabel?: string;
  orderLimit: number | null; // null represents Unlimited
  orderLimitLabel: string;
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
    priceLabel: '₹0 (7 Days Unlimited, then 10/mo)',
    billingCycle: 'monthly',
    badge: '7 Days Free • Then 10/mo',
    orderLimit: 10,
    orderLimitLabel: '7 days unlimited, then 10 orders/month',
    description: '7 days free with unlimited orders, then continue free with up to 10 orders every month.',
    features: [
      '7 days FREE with UNLIMITED orders',
      'Then 10 FREE orders every month forever',
      'Counter QR code order portal',
      'Windows 1-Click Auto-Print Connector',
      '100+ free PDF tools & live pickup queue'
    ],
    upgradeMessage: 'After 7 days, continue with 10 free orders/month or claim Business Unlimited (₹499/mo) for just ₹199 first month with code WELCOME199.'
  },
  starter: {
    id: 'starter',
    name: 'Starter',
    price: 99,
    priceLabel: '₹99/month',
    billingCycle: 'monthly',
    autoRenew: true,
    badge: 'Auto-Pay Required',
    orderLimit: 200,
    orderLimitLabel: '200 orders/month',
    description: 'For small neighborhood stationery & photocopy counters.',
    features: [
      'Up to 200 orders/month',
      'Auto-Renew required via UPI or Card Autopay',
      'All Free features included',
      'Windows 1-Click Auto-Print Connector',
      'Custom per-page rates & volume discounts',
      'Automatic printing for paid orders',
      'Shop profile & Google Maps directions'
    ],
    upgradeMessage: 'Upgrade to Business Unlimited (₹499/mo) for unlimited orders with zero caps.'
  },
  business: {
    id: 'business',
    name: 'Business Unlimited',
    price: 499,
    priceLabel: '₹499/month',
    billingCycle: 'monthly',
    autoRenew: true,
    badge: 'Auto-Renew • Unlimited',
    orderLimit: null,
    orderLimitLabel: 'Unlimited orders/month',
    popular: true,
    description: 'Replace a ₹20,000/mo counter operator with full QR auto-printing — just ₹499/mo.',
    features: [
      'UNLIMITED print orders every month (no cap)',
      'Auto-Renew enabled via UPI & Card Autopay',
      'Zero extra staff needed — customers upload & pay themselves',
      'No manual page counting or bill calculations',
      'No WhatsApp clutter — auto file cleanup every night',
      'No counter queues — instant token & auto-print queue',
      'Multi-printer routing (B&W / Color) & weekly Sunday UPI payouts',
      '100+ free built-in PDF, ID card & print shop tools'
    ],
    upgradeMessage: 'Save ₹989/year with the ₹4,999 Yearly Plan (2 months free)!'
  },
  business_annual: {
    id: 'business_annual',
    name: 'Business Yearly (1 Year)',
    price: 4999,
    priceLabel: '₹4,999/year',
    billingCycle: 'yearly',
    autoRenew: true,
    badge: 'BEST VALUE • 2 MONTHS FREE • AUTO-PAY',
    savingsLabel: 'Save ₹989/yr (Only ₹417/mo)',
    orderLimit: null,
    orderLimitLabel: 'Unlimited orders (Full Year)',
    popular: true,
    description: 'Every single Unlimited feature of the ₹499 plan locked in for 1 full year — save ₹989!',
    features: [
      'Everything in ₹499 Business Unlimited for 12 full months',
      'UNLIMITED print orders all year (zero monthly limits)',
      'Auto-Renew yearly via UPI or Card Autopay (cancel anytime)',
      'Effectively ₹417/month — 2 full months completely FREE',
      'Zero staff needed — replaces ₹2,40,000/yr operator salary',
      'No manual calculations, no WhatsApp files, no queues',
      'Multi-printer auto-routing & automatic nightly file cleanup',
      'Automatic Sunday UPI settlements & revenue reports',
      '100+ free PDF, ID card & document tools included'
    ]
  },
  business_plus: {
    id: 'business_plus',
    name: 'Business Plus (VIP Support)',
    price: 1499,
    priceLabel: '₹1,499/month',
    billingCycle: 'monthly',
    autoRenew: true,
    badge: 'VIP Support • Auto-Pay',
    orderLimit: null,
    orderLimitLabel: 'Unlimited + VIP Special Support',
    description: 'For multi-branch chains wanting dedicated 1-on-1 phone support, custom setup & Passport Studio.',
    features: [
      'All Unlimited Business features included',
      'Auto-Renew required via UPI or Card Autopay',
      'Dedicated Special App Support & priority phone/WhatsApp desk',
      '1-on-1 remote printer installation & staff training',
      'Passport Photo & Attire Studio (Included)',
      'Multi-counter operator access & enterprise SLA',
      'Dedicated account manager & custom enterprise billing'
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



