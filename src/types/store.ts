export type StoreCategoryType = 
  // Public Printables Categories
  | 'cards-stationery'
  | 'photos-portraits'
  | 'marketing-promotions'
  | 'invitations-events'
  | 'apparel-gifts'
  | 'hospitality-menus'
  | 'id-pvc'
  | 'books-catalogues'
  // Partner & Wholesale Raw Supplies Categories
  | 'paper'
  | 'printer-supplies'
  | 'lamination'
  | 'binding'
  | 'sublimation'
  | 't-shirt-printing'
  | 'id-card-supplies'
  | 'photo-products'
  | 'stationery'
  | 'packaging'
  | 'computer-accessories'
  | 'other-supplies';

export interface StoreCategory {
  id: string;
  name: string;
  slug: string;
  description: string;
  iconName: string;
  subcategories: string[];
  order: number;
  active: boolean;
  storeTarget?: 'PUBLIC_STORE' | 'PARTNER_STORE' | 'BOTH';
}

export type StoreVisibility = 'PUBLIC_STORE' | 'PARTNER_STORE' | 'BOTH';
export type PartnerDiscountType = 'fixed' | 'percentage';

export interface CustomizationField {
  id: string;
  label: string;
  type: 'text' | 'textarea' | 'number' | 'select' | 'image_upload' | 'pdf_upload' | 'file_upload';
  required: boolean;
  options?: string[]; // for dropdowns
  placeholder?: string;
  helpText?: string;
}

export interface ProductPackageOption {
  id: string;
  name: string; // e.g. "100 Pieces", "250 Pieces", "500 Pieces", "1,000 Pieces"
  quantity: number;
  actualPrice?: number; // 1. Actual Price (MRP / Retail reference price, e.g. ₹2,999)
  originalPrice?: number; // Alias
  publicPrice: number; // 2. Money I Need (Selling Price / Store Price, e.g. ₹1,999)
  partnerPrice?: number; // 3. Partner Price (Exclusive Wholesale Price, e.g. ₹1,499)
  isDefault?: boolean;
}

export interface StoreProduct {
  id: string;
  sku: string;
  name: string;
  description: string;
  categoryId: string;
  categoryName: string;
  images: string[];
  
  // 3-Tier Pricing Structure:
  // 1. actualPrice = higher amount (MRP / Retail price, e.g. ₹2,999) shown crossed out like Flipkart
  // 2. publicPrice / price = money I need (selling price, e.g. ₹1,999)
  // 3. partnerPrice = price only for partner (wholesale discount, e.g. ₹1,499)
  actualPrice?: number; // MRP / Retail reference price (e.g. ₹2,999)
  originalPrice?: number; // Alias for actualPrice
  mrp?: number; // Alias for actualPrice
  price: number; // Base public selling price in INR (₹)
  publicPrice?: number; // Selling price (Money I Need)
  partnerPrice?: number; // Exclusive partner price
  partnerDiscountType?: PartnerDiscountType; // 'fixed' | 'percentage'
  partnerDiscountValue?: number; // e.g. 20 (percent) or 50 (rupees off)
  partnerPriceEnabled?: boolean; // Whether partner discount applies

  // Visibility Controls
  visibility: StoreVisibility; // 'PUBLIC_STORE' | 'PARTNER_STORE' | 'BOTH'
  isPublicPrintable?: boolean;
  isPartnerSupply?: boolean;

  unit: string; // e.g. "per box", "per 100 pcs", "per piece", "per ream"
  moq: number; // Minimum Order Quantity
  stock: number;
  inStock: boolean;
  
  supplierId: string;
  supplierName: string;

  // Fulfilment & Production
  assignedPartnerId?: string;
  assignedPartnerName?: string;
  assignedPartnerDistrict?: string;
  productionDays?: number;

  deliveryInfo: string;
  deliveryCharge: number;
  serviceableDistricts?: string[]; // Kerala districts, or ['All Kerala']
  serviceablePinCodes?: string[];

  // Configurable options & customer upload fields
  options?: ProductPackageOption[];
  customizationFields?: CustomizationField[];
  specifications?: Record<string, string>;

  active: boolean;
  featured?: boolean;
  salesCount: number;
  isDemo?: boolean;
  createdAt: number;
  updatedAt?: number;
}

export interface StoreSupplier {
  id: string;
  businessName: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  district?: string;
  state: string;
  pinCode: string;
  serviceableDistricts?: string[];
  serviceablePinCodes: string[];
  rating: number;
  commissionMarginPercent: number;
  status: 'active' | 'suspended' | 'pending_approval';
  totalOrders: number;
  codCollectedTotal: number;
  settledTotal: number;
  createdAt: number;
}

export interface CartCustomizationFile {
  fieldId: string;
  fieldLabel: string;
  fileName: string;
  fileUrl: string;
  fileType: string;
  fileSize?: number;
}

export interface CartItem {
  product: StoreProduct;
  quantity: number;
  selectedOptionId?: string;
  selectedOptionName?: string;
  unitPrice: number; // Authoritative price computed for current user
  publicPriceSnapshot?: number;
  partnerDiscountSnapshot?: number;
  subtotal: number;
  customizationData?: Record<string, any>;
  customizationFiles?: CartCustomizationFile[];
}

export type StoreOrderStatus =
  | 'ORDER_RECEIVED'
  | 'CONFIRMED'
  | 'DESIGN_REVIEW'
  | 'PROCESSING'
  | 'PRINTING'
  | 'PACKED'
  | 'DISPATCHED'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED'
  | 'RETURNED'
  // Legacy compatibility
  | 'PENDING_CONFIRMATION'
  | 'ACCEPTED';

export type StorePaymentStatus =
  | 'COD_PENDING'
  | 'COD_COLLECTED'
  | 'PAID'
  | 'SETTLED'
  | 'COLLECTION_FAILED'
  | 'REFUND_OR_ADJUSTMENT_PENDING';

export type StoreOrderType = 'PUBLIC_STORE' | 'PARTNER_STORE';

export interface StoreDeliveryAddress {
  contactName: string;
  shopName?: string;
  phone: string;
  email?: string;
  houseBuilding?: string; // Kerala address standard
  address: string;
  locality: string;
  postOffice?: string;
  district: string; // 14 Kerala districts
  state: string; // Defaults to Kerala
  pinCode: string;
  coordinates?: { lat: number; lng: number; accuracy?: number };
  deliveryInstructions?: string;
  orderNotes?: string;
}

export interface StoreOrderItem {
  productId: string;
  sku: string;
  name: string;
  unit: string;
  quantity: number;
  selectedOption?: string;
  unitPrice: number; // Snapshot of the exact price applied
  publicPriceSnapshot?: number;
  partnerDiscountSnapshot?: number;
  subtotal: number;
  image?: string;
  customizationData?: Record<string, any>;
  customizationFiles?: CartCustomizationFile[];
}

export interface StoreOrder {
  id: string;
  orderNumber: string;
  orderType: StoreOrderType; // 'PUBLIC_STORE' or 'PARTNER_STORE'
  
  customerId?: string; // UID of user who placed order
  customerEmail?: string;
  customerName?: string;

  shopId?: string; // Partner shop ID if partner store order
  shopName?: string;

  // Assigned Fulfilment Partner (e.g. Kerala Print Shop assigned by Admin)
  assignedPartnerId?: string;
  assignedPartnerName?: string;
  assignedPartnerDistrict?: string;

  supplierId: string;
  supplierName: string;
  items: StoreOrderItem[];
  
  subtotal: number;
  deliveryCharges: number;
  partnerDiscountTotal?: number;
  totalAmount: number;
  
  orderStatus: StoreOrderStatus;
  paymentMethod: 'ONLINE_UPI' | 'ONLINE_CARD' | 'ONLINE_NETBANKING' | 'COD' | 'RAZORPAY' | 'PARTNER_INVOICE';
  paymentStatus: StorePaymentStatus;
  deliveryAddress: StoreDeliveryAddress;
  deliveryLocation?: { lat: number; lng: number; accuracy?: number; timestamp?: number };
  transactionId?: string;
  onlinePaymentDetails?: {
    method: string;
    transactionId: string;
    paidAt: number;
    payerUpiId?: string;
    cardLast4?: string;
    bankName?: string;
  };

  statusTimestamps: Record<string, number | undefined>;
  
  codCollection?: {
    amount?: number;
    collectedAt?: number;
    collectedBy?: string;
    referenceNotes?: string;
  };
  
  auditHistory: {
    timestamp: number;
    action: string;
    performedBy: string;
    notes?: string;
  }[];
  
  createdAt: number;
  updatedAt?: number;
}

// 14 Official Districts of Kerala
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
  'Wayanad'
] as const;

export type KeralaDistrict = typeof KERALA_DISTRICTS[number];

// Helper to determine product price for customer vs partner with Flipkart-style MRP strikethrough and discount %
export function getProductDisplayPrice(product: StoreProduct, isPartner: boolean) {
  const publicPrice = Number(product.publicPrice || product.price) || 0;
  
  // 1. Actual Price (MRP / Higher Reference Price)
  const rawActual = Number(product.actualPrice || product.originalPrice || product.mrp);
  const actualPrice = rawActual && rawActual > publicPrice ? rawActual : 0;

  // 2. Partner Price
  let partnerPrice = publicPrice;

  if (product.partnerPriceEnabled !== false) {
    if (product.partnerPrice !== undefined && product.partnerPrice !== null && Number(product.partnerPrice) > 0) {
      partnerPrice = Number(product.partnerPrice);
    } else if (product.partnerDiscountType === 'percentage' && product.partnerDiscountValue) {
      const discount = (publicPrice * Number(product.partnerDiscountValue)) / 100;
      partnerPrice = Math.max(0, Math.round(publicPrice - discount));
    } else if (product.partnerDiscountType === 'fixed' && product.partnerDiscountValue) {
      partnerPrice = Math.max(0, publicPrice - Number(product.partnerDiscountValue));
    }
  }

  // Partner savings relative to public price
  const hasPartnerDiscount = product.partnerPriceEnabled !== false && partnerPrice < publicPrice;
  const partnerSavings = hasPartnerDiscount ? publicPrice - partnerPrice : 0;
  const partnerSavingsPercent = publicPrice > 0 ? Math.round((partnerSavings / publicPrice) * 100) : 0;

  // Public customer savings relative to Actual Price (MRP)
  const hasActualPriceDiscount = actualPrice > publicPrice;
  const mrpSavings = hasActualPriceDiscount ? actualPrice - publicPrice : 0;
  const mrpDiscountPercent = hasActualPriceDiscount && actualPrice > 0
    ? Math.round(((actualPrice - publicPrice) / actualPrice) * 100)
    : 0;

  // Effective price for current visitor
  const isPartnerPriceApplied = isPartner && hasPartnerDiscount;
  const effectivePrice = isPartnerPriceApplied ? partnerPrice : publicPrice;

  // Total discount from MRP for partner
  const referenceBase = actualPrice > 0 ? actualPrice : publicPrice;
  const totalSavings = Math.max(0, referenceBase - effectivePrice);
  const totalDiscountPercent = referenceBase > 0 && totalSavings > 0
    ? Math.round((totalSavings / referenceBase) * 100)
    : 0;

  return {
    effectivePrice,
    publicPrice,
    actualPrice,
    partnerPrice,
    hasDiscount: hasPartnerDiscount,
    savings: isPartnerPriceApplied ? partnerSavings : mrpSavings,
    partnerSavings,
    partnerSavingsPercent,
    hasActualPriceDiscount,
    mrpSavings,
    mrpDiscountPercent,
    totalSavings,
    totalDiscountPercent,
    isPartnerPriceApplied
  };
}
