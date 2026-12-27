import { 
  collection, 
  doc, 
  getDoc, 
  getDocs, 
  setDoc, 
  updateDoc, 
  writeBatch,
  query, 
  where, 
  orderBy, 
  limit,
  startAfter,
  documentId,
  QueryDocumentSnapshot,
  DocumentData
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { 
  StoreCategory, 
  StoreProduct, 
  StoreSupplier, 
  StoreOrder, 
  CartItem, 
  StoreDeliveryAddress,
  StoreOrderStatus,
  StorePaymentStatus,
  StoreOrderType,
  StoreVisibility,
  CartCustomizationFile,
  getProductDisplayPrice,
  KERALA_DISTRICTS
} from '../types/store';
import { 
  DEFAULT_STORE_CATEGORIES, 
  DEFAULT_STORE_SUPPLIERS, 
  DEMO_STORE_PRODUCTS 
} from '../data/storeSeedData';
import { sanitizeImageUrlForFirestore } from '../utils/imageUtils';

const PUBLIC_CART_KEY = 'eaziprints_public_store_cart_v2';
const PARTNER_CART_KEY = 'eaziprints_partner_store_cart_v2';

// In-memory fallback cache + TTL cache to minimize Firestore reads while staying fresh on edits
const STORE_CACHE_TTL_MS = 5 * 60 * 1000;
let localProductsCache: StoreProduct[] = [...DEMO_STORE_PRODUCTS];
let localCategoriesCache: StoreCategory[] = [...DEFAULT_STORE_CATEGORIES];
let localSuppliersCache: StoreSupplier[] = [...DEFAULT_STORE_SUPPLIERS];
let categoriesFetchedAt = 0;
let suppliersFetchedAt = 0;
let productsFetchedAt = 0;
let categoriesInFlight: Promise<StoreCategory[]> | null = null;
let suppliersInFlight: Promise<StoreSupplier[]> | null = null;
let productsInFlight: Promise<StoreProduct[]> | null = null;

function invalidateStoreCatalogCache(scope: 'all' | 'categories' | 'suppliers' | 'products' = 'all') {
  if (scope === 'all' || scope === 'categories') categoriesFetchedAt = 0;
  if (scope === 'all' || scope === 'suppliers') suppliersFetchedAt = 0;
  if (scope === 'all' || scope === 'products') productsFetchedAt = 0;
}

export const storeService = {
  // --- Categories ---
  async getCategories(targetStore?: 'PUBLIC_STORE' | 'PARTNER_STORE'): Promise<StoreCategory[]> {
    const now = Date.now();
    if (!categoriesFetchedAt || now - categoriesFetchedAt > STORE_CACHE_TTL_MS) {
      if (!categoriesInFlight) {
        categoriesInFlight = (async () => {
          try {
            const snap = await getDocs(query(collection(db, 'store_categories'), limit(100)));
            if (!snap.empty) {
              const categories = snap.docs.map(d => ({ id: d.id, ...d.data() } as StoreCategory));
              localCategoriesCache = categories.sort((a, b) => (a.order || 0) - (b.order || 0));
            }
            categoriesFetchedAt = Date.now();
          } catch (err) {
            console.warn('Could not fetch store categories from Firestore, using default:', err);
          } finally {
            categoriesInFlight = null;
          }
          return localCategoriesCache;
        })();
      }
      await categoriesInFlight;
    }

    if (targetStore === 'PUBLIC_STORE') {
      return localCategoriesCache.filter(c => c.storeTarget === 'PUBLIC_STORE' || c.storeTarget === 'BOTH');
    }
    // In partner store, verified partners have access to ALL categories (supplies & retail print items)
    if (targetStore === 'PARTNER_STORE') {
      return localCategoriesCache;
    }
    return localCategoriesCache;
  },

  async saveCategory(category: Partial<StoreCategory> & { id: string }): Promise<void> {
    try {
      await setDoc(doc(db, 'store_categories', category.id), category, { merge: true });
      const idx = localCategoriesCache.findIndex(c => c.id === category.id);
      if (idx >= 0) {
        localCategoriesCache[idx] = { ...localCategoriesCache[idx], ...category } as StoreCategory;
      } else {
        localCategoriesCache.push(category as StoreCategory);
      }
      invalidateStoreCatalogCache('categories');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `store_categories/${category.id}`);
    }
  },

  // --- Suppliers & Fulfilment Providers ---
  async getSuppliers(): Promise<StoreSupplier[]> {
    const now = Date.now();
    if (!suppliersFetchedAt || now - suppliersFetchedAt > STORE_CACHE_TTL_MS) {
      if (!suppliersInFlight) {
        suppliersInFlight = (async () => {
          try {
            const snap = await getDocs(query(collection(db, 'store_suppliers'), limit(100)));
            if (!snap.empty) {
              localSuppliersCache = snap.docs.map(d => ({ id: d.id, ...d.data() } as StoreSupplier));
            }
            suppliersFetchedAt = Date.now();
          } catch (err) {
            console.warn('Could not fetch store suppliers from Firestore, using default:', err);
          } finally {
            suppliersInFlight = null;
          }
          return localSuppliersCache;
        })();
      }
      await suppliersInFlight;
    }
    return localSuppliersCache;
  },

  async saveSupplier(supplier: Partial<StoreSupplier> & { id: string }): Promise<void> {
    try {
      await setDoc(doc(db, 'store_suppliers', supplier.id), supplier, { merge: true });
      const idx = localSuppliersCache.findIndex(s => s.id === supplier.id);
      if (idx >= 0) {
        localSuppliersCache[idx] = { ...localSuppliersCache[idx], ...supplier } as StoreSupplier;
      } else {
        localSuppliersCache.push(supplier as StoreSupplier);
      }
      invalidateStoreCatalogCache('suppliers');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `store_suppliers/${supplier.id}`);
    }
  },

  // --- Products ---
  async getProducts(filters?: {
    storeType?: 'PUBLIC_STORE' | 'PARTNER_STORE' | 'ALL';
    categoryId?: string;
    search?: string;
    inStockOnly?: boolean;
    minPrice?: number;
    maxPrice?: number;
    supplierId?: string;
    district?: string;
    isPartner?: boolean;
    sortBy?: 'price-asc' | 'price-desc' | 'newest' | 'popularity';
    limitCount?: number;
  }): Promise<StoreProduct[]> {
    let products: StoreProduct[] = [];
    const now = Date.now();
    const canUseFullCache = !filters?.supplierId && (!filters?.limitCount || filters.limitCount <= 200);
    if (canUseFullCache) {
      if (!productsFetchedAt || now - productsFetchedAt > STORE_CACHE_TTL_MS) {
        if (!productsInFlight) {
          productsInFlight = (async () => {
            try {
              const snap = await getDocs(query(collection(db, 'store_products'), limit(200)));
              if (!snap.empty) {
                localProductsCache = snap.docs.map(d => ({ id: d.id, ...d.data() } as StoreProduct));
              }
              productsFetchedAt = Date.now();
            } catch (err) {
              console.warn('Fetching products from Firestore failed, using cached demo data:', err);
            } finally {
              productsInFlight = null;
            }
            return localProductsCache;
          })();
        }
        await productsInFlight;
      }
      products = [...localProductsCache];
    } else {
      try {
        const constraints: any[] = [];
        if (filters?.supplierId) {
          constraints.push(where('supplierId', '==', filters.supplierId));
        } else if (filters?.storeType && filters.storeType !== 'ALL') {
          constraints.push(where('active', '==', true));
        }
        constraints.push(limit(filters?.limitCount || 200));

        const snap = await getDocs(query(collection(db, 'store_products'), ...constraints));
        if (!snap.empty) {
          products = snap.docs.map(d => ({ id: d.id, ...d.data() } as StoreProduct));
        } else {
          products = [...localProductsCache];
        }
      } catch (err) {
        console.warn('Fetching products from Firestore failed, using cached demo data:', err);
        products = [...localProductsCache];
      }
    }

    // 1. Enforce Store Isolation / Visibility
    const storeType = filters?.storeType || 'ALL';
    if (storeType === 'PUBLIC_STORE') {
      // In public store: ONLY show items for public. Do NOT show uploaded image items or raw supplies.
      products = products.filter(p => {
        const isPublic = (p.visibility === 'PUBLIC_STORE' || p.visibility === 'BOTH' || p.isPublicPrintable) && !p.isPartnerSupply;
        if (!isPublic) return false;

        // Strictly exclude raw wholesale partner supplies
        const nameLower = (p.name || '').toLowerCase();
        if (
          nameLower.includes('copier paper') ||
          nameLower.includes('toner cartridge') ||
          nameLower.includes('laminating pouches') ||
          nameLower.includes('binding coils') ||
          nameLower.includes('sublimation blank') ||
          nameLower.includes('courier security') ||
          nameLower.includes('refill dye ink') ||
          nameLower.includes('blank cr80 pvc') ||
          nameLower.includes('plain 180 gsm')
        ) {
          return false;
        }

        // Do NOT show uploaded image items
        if ((p as any).isUploadedImageItem || (p as any).isUserUploaded || p.id.startsWith('uploaded-')) {
          return false;
        }
        if (p.images && p.images.some(img => typeof img === 'string' && (img.startsWith('data:image') || img.startsWith('blob:')))) {
          return false;
        }

        return true;
      });
    } else if (storeType === 'PARTNER_STORE') {
      // In partner store: show ALL items with partner discount!
      products = products.map(p => {
        const publicPrice = Number(p.publicPrice || p.price) || 0;
        let partnerPrice = p.partnerPrice;
        if (!partnerPrice || partnerPrice >= publicPrice) {
          partnerPrice = Math.max(1, Math.round(publicPrice * 0.75));
        }
        return {
          ...p,
          partnerPrice,
          partnerPriceEnabled: true,
          partnerDiscountType: p.partnerDiscountType || 'percentage',
          partnerDiscountValue: p.partnerDiscountValue || 25
        };
      });
    }

    // 2. Active products only unless in admin mode
    if (storeType !== 'ALL') {
      products = products.filter(p => p.active !== false);
    }

    // 3. Category Filter
    if (filters?.categoryId && filters.categoryId !== 'all') {
      products = products.filter(p => p.categoryId === filters.categoryId);
    }

    // 4. Supplier Filter
    if (filters?.supplierId) {
      products = products.filter(p => p.supplierId === filters.supplierId);
    }

    // 5. In-Stock Filter
    if (filters?.inStockOnly) {
      products = products.filter(p => p.inStock && p.stock > 0);
    }

    // 6. District Serviceability (Kerala)
    if (filters?.district && filters.district !== 'All Kerala') {
      products = products.filter(p => {
        if (!p.serviceableDistricts || p.serviceableDistricts.length === 0) return true;
        return p.serviceableDistricts.includes('All Kerala') || p.serviceableDistricts.includes(filters.district!);
      });
    }

    // 7. Search Filter
    if (filters?.search && filters.search.trim()) {
      const q = filters.search.toLowerCase().trim();
      products = products.filter(p => 
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.categoryName.toLowerCase().includes(q) ||
        p.supplierName.toLowerCase().includes(q)
      );
    }

    // 8. Sorting
    switch (filters?.sortBy) {
      case 'price-asc':
        products.sort((a, b) => a.price - b.price);
        break;
      case 'price-desc':
        products.sort((a, b) => b.price - a.price);
        break;
      case 'newest':
        products.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        break;
      case 'popularity':
      default:
        products.sort((a, b) => (b.salesCount || 0) - (a.salesCount || 0));
        break;
    }

    return products;
  },

  async getProductById(productId: string): Promise<StoreProduct | null> {
    if (productsFetchedAt && Date.now() - productsFetchedAt <= STORE_CACHE_TTL_MS) {
      const cached = localProductsCache.find(p => p.id === productId);
      if (cached) return cached;
    }
    try {
      const snap = await getDoc(doc(db, 'store_products', productId));
      if (snap.exists()) {
        return { id: snap.id, ...snap.data() } as StoreProduct;
      }
    } catch (err) {
      console.warn(`Could not get product ${productId} from Firestore:`, err);
    }
    const found = localProductsCache.find(p => p.id === productId);
    return found || null;
  },

  async saveProduct(product: Partial<StoreProduct> & { id: string }): Promise<void> {
    try {
      let sanitizedImages = product.images;
      if (product.images && product.images.length > 0) {
        sanitizedImages = await Promise.all(
          product.images.map(img => sanitizeImageUrlForFirestore(img))
        );
      }

      const productToSave = {
        ...product,
        images: sanitizedImages,
        updatedAt: Date.now()
      };

      await setDoc(doc(db, 'store_products', product.id), productToSave, { merge: true });
      const idx = localProductsCache.findIndex(p => p.id === product.id);
      if (idx >= 0) {
        localProductsCache[idx] = { ...localProductsCache[idx], ...productToSave } as StoreProduct;
      } else {
        localProductsCache.push(productToSave as StoreProduct);
      }
      invalidateStoreCatalogCache('products');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `store_products/${product.id}`);
    }
  },

  async deleteProduct(productId: string): Promise<void> {
    try {
      await updateDoc(doc(db, 'store_products', productId), {
        active: false,
        updatedAt: Date.now()
      });
      localProductsCache = localProductsCache.map(p => p.id === productId ? { ...p, active: false } : p);
      invalidateStoreCatalogCache('products');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `store_products/${productId}`);
    }
  },

  // Seed / Reset demo products in Firestore
  async seedDemoCatalog(): Promise<number> {
    try {
      const res = await fetch('/api/store/seed-demo', { method: 'POST' });
      if (res.ok) {
        const data = await res.json();
        invalidateStoreCatalogCache('all');
        return data.count || DEMO_STORE_PRODUCTS.length;
      }
    } catch {
      // fallback
    }

    const batch = writeBatch(db);
    for (const cat of DEFAULT_STORE_CATEGORIES) {
      batch.set(doc(db, 'store_categories', cat.id), cat, { merge: true });
    }
    for (const sup of DEFAULT_STORE_SUPPLIERS) {
      batch.set(doc(db, 'store_suppliers', sup.id), sup, { merge: true });
    }
    for (const prod of DEMO_STORE_PRODUCTS) {
      batch.set(doc(db, 'store_products', prod.id), prod, { merge: true });
    }
    try {
      await batch.commit();
      invalidateStoreCatalogCache('all');
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, 'store_products');
    }

    return DEMO_STORE_PRODUCTS.length;
  },

  // --- Shopping Cart (Isolated Public vs Partner Carts) ---
  getCart(storeType: StoreOrderType = 'PUBLIC_STORE'): CartItem[] {
    const key = storeType === 'PARTNER_STORE' ? PARTNER_CART_KEY : PUBLIC_CART_KEY;
    try {
      const raw = localStorage.getItem(key);
      if (raw) return JSON.parse(raw);
    } catch (e) {
      console.error('Error reading cart from localStorage', e);
    }
    return [];
  },

  saveCart(items: CartItem[], storeType: StoreOrderType = 'PUBLIC_STORE'): void {
    const key = storeType === 'PARTNER_STORE' ? PARTNER_CART_KEY : PUBLIC_CART_KEY;
    try {
      localStorage.setItem(key, JSON.stringify(items));
      window.dispatchEvent(new CustomEvent('store-cart-updated', { detail: { storeType, items } }));
    } catch (e) {
      console.error('Error saving cart to localStorage', e);
    }
  },

  addToCart(params: {
    product: StoreProduct;
    quantity?: number;
    selectedOptionId?: string;
    selectedOptionName?: string;
    customUnitPrice?: number;
    customizationData?: Record<string, any>;
    customizationFiles?: CartCustomizationFile[];
    storeType?: StoreOrderType;
    isPartner?: boolean;
  }): CartItem[] {
    const storeType = params.storeType || 'PUBLIC_STORE';
    const cart = this.getCart(storeType);
    const qty = params.quantity || params.product.moq || 1;

    // Calculate authoritative price
    let effectiveUnitPrice = params.customUnitPrice;
    if (effectiveUnitPrice === undefined) {
      const pricing = getProductDisplayPrice(params.product, !!params.isPartner);
      effectiveUnitPrice = pricing.effectivePrice;
    }

    // Match by product ID and chosen package option
    const existingIndex = cart.findIndex(item => 
      item.product.id === params.product.id && 
      (item.selectedOptionId || '') === (params.selectedOptionId || '')
    );

    if (existingIndex >= 0) {
      const nextQty = cart[existingIndex].quantity + qty;
      const cappedQty = Math.min(nextQty, params.product.stock > 0 ? params.product.stock : nextQty);
      cart[existingIndex].quantity = cappedQty;
      cart[existingIndex].unitPrice = effectiveUnitPrice;
      cart[existingIndex].subtotal = cappedQty * effectiveUnitPrice;
      if (params.customizationData) {
        cart[existingIndex].customizationData = { ...cart[existingIndex].customizationData, ...params.customizationData };
      }
      if (params.customizationFiles) {
        cart[existingIndex].customizationFiles = params.customizationFiles;
      }
    } else {
      const initialQty = Math.max(qty, params.product.moq || 1);
      const publicPrice = Number(params.product.publicPrice || params.product.price) || 0;
      cart.push({
        product: params.product,
        quantity: initialQty,
        selectedOptionId: params.selectedOptionId,
        selectedOptionName: params.selectedOptionName,
        unitPrice: effectiveUnitPrice,
        publicPriceSnapshot: publicPrice,
        partnerDiscountSnapshot: Math.max(0, publicPrice - effectiveUnitPrice),
        subtotal: initialQty * effectiveUnitPrice,
        customizationData: params.customizationData || {},
        customizationFiles: params.customizationFiles || []
      });
    }

    this.saveCart(cart, storeType);
    return cart;
  },

  updateCartQuantity(productId: string, quantity: number, selectedOptionId?: string, storeType: StoreOrderType = 'PUBLIC_STORE'): CartItem[] {
    let cart = this.getCart(storeType);
    const item = cart.find(i => i.product.id === productId && (i.selectedOptionId || '') === (selectedOptionId || ''));
    if (!item) return cart;

    if (quantity <= 0) {
      cart = cart.filter(i => !(i.product.id === productId && (i.selectedOptionId || '') === (selectedOptionId || '')));
    } else {
      const moq = item.product.moq || 1;
      const validQty = Math.max(quantity, moq);
      const cappedQty = Math.min(validQty, item.product.stock > 0 ? item.product.stock : validQty);
      item.quantity = cappedQty;
      item.subtotal = cappedQty * item.unitPrice;
    }

    this.saveCart(cart, storeType);
    return cart;
  },

  removeFromCart(productId: string, selectedOptionId?: string, storeType: StoreOrderType = 'PUBLIC_STORE'): CartItem[] {
    const cart = this.getCart(storeType).filter(i => !(i.product.id === productId && (i.selectedOptionId || '') === (selectedOptionId || '')));
    this.saveCart(cart, storeType);
    return cart;
  },

  clearCart(storeType: StoreOrderType = 'PUBLIC_STORE'): void {
    this.saveCart([], storeType);
  },

  getCartTotals(storeType: StoreOrderType = 'PUBLIC_STORE', district?: string): {
    subtotal: number;
    deliveryCharges: number;
    partnerSavingsTotal: number;
    total: number;
    itemCount: number;
  } {
    const cart = this.getCart(storeType);
    const subtotal = cart.reduce((acc, i) => acc + (i.unitPrice * i.quantity), 0);
    const partnerSavingsTotal = cart.reduce((acc, i) => acc + ((i.partnerDiscountSnapshot || 0) * i.quantity), 0);
    
    // Free delivery on orders > ₹999 for public or ₹1,500 for partner supplies, else ₹60 flat Kerala standard
    const threshold = storeType === 'PUBLIC_STORE' ? 999 : 1500;
    const standardFee = storeType === 'PUBLIC_STORE' ? 60 : 80;
    const deliveryCharges = subtotal >= threshold || subtotal === 0 ? 0 : standardFee;
    const total = subtotal + deliveryCharges;
    const itemCount = cart.reduce((acc, i) => acc + i.quantity, 0);

    return { subtotal, deliveryCharges, partnerSavingsTotal, total, itemCount };
  },

  // --- Orders & Checkout ---
  async placeOrder(orderData: {
    orderType: StoreOrderType;
    customerId?: string;
    customerEmail?: string;
    customerName?: string;
    shopId?: string;
    shopName?: string;
    items: CartItem[];
    deliveryAddress: StoreDeliveryAddress;
    idempotencyKey?: string;
    paymentMethod?: 'ONLINE_UPI' | 'ONLINE_CARD' | 'ONLINE_NETBANKING' | 'COD' | 'RAZORPAY' | 'PARTNER_INVOICE';
    paymentStatus?: 'COD_PENDING' | 'PAID' | 'COD_COLLECTED';
    transactionId?: string;
    onlinePaymentDetails?: any;
    deliveryLocation?: { lat: number; lng: number; accuracy?: number; timestamp?: number };
  }): Promise<{ success: boolean; order?: StoreOrder; error?: string }> {
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      try {
        const { auth } = await import('../firebase');
        const token = await auth.currentUser?.getIdToken();
        if (token) {
          headers['Authorization'] = `Bearer ${token}`;
        }
      } catch (tokenErr) {
        // continue
      }

      const res = await fetch('/api/store/checkout', {
        method: 'POST',
        headers,
        body: JSON.stringify(orderData)
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || `Server responded with ${res.status}`);
      }

      // Clear the respective cart upon success
      this.clearCart(orderData.orderType);
      return { success: true, order: data.order };
    } catch (err: any) {
      console.error('Checkout error:', err);
      return { success: false, error: err.message || 'Failed to place order' };
    }
  },

  // Legacy COD helper alias
  async placeCODOrder(orderData: any) {
    return this.placeOrder({
      ...orderData,
      orderType: orderData.orderType || (orderData.shopId ? 'PARTNER_STORE' : 'PUBLIC_STORE')
    });
  },

  // Fetch bounded store orders strictly scoped to customer / shop via Firestore queries
  async getMyStoreOrders(userId: string, shopId?: string, limitCount: number = 50): Promise<StoreOrder[]> {
    if (!userId && !shopId) return [];
    try {
      const fetchScoped = async (field: 'customerId' | 'shopId', val: string) => {
        try {
          return await getDocs(
            query(
              collection(db, 'store_orders'),
              where(field, '==', val),
              orderBy('createdAt', 'desc'),
              limit(limitCount)
            )
          );
        } catch (err: any) {
          if (err?.code === 'failed-precondition' || /requires an index/i.test(String(err?.message || ''))) {
            return await getDocs(query(collection(db, 'store_orders'), where(field, '==', val), limit(limitCount))).catch(() => null);
          }
          return null;
        }
      };

      const queriesToRun: Array<Promise<any>> = [];
      if (userId) {
        queriesToRun.push(fetchScoped('customerId', userId));
      }
      const shopLookupId = shopId || userId;
      if (shopLookupId) {
        queriesToRun.push(fetchScoped('shopId', shopLookupId));
      }

      const snaps = await Promise.all(queriesToRun);
      const map = new Map<string, StoreOrder>();
      for (const snap of snaps) {
        if (!snap) continue;
        snap.docs.forEach((d: any) => {
          map.set(d.id, { id: d.id, ...d.data() } as StoreOrder);
        });
      }

      return Array.from(map.values())
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
        .slice(0, limitCount);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'store_orders');
      return [];
    }
  },

  // Alias for backward compatibility
  async getShopOrders(shopId: string): Promise<StoreOrder[]> {
    return this.getMyStoreOrders(shopId, shopId);
  },

  async getSupplierOrders(supplierId: string, limitCount: number = 50): Promise<StoreOrder[]> {
    if (!supplierId) return [];
    try {
      const snap = await getDocs(
        query(
          collection(db, 'store_orders'),
          where('supplierId', '==', supplierId),
          orderBy('createdAt', 'desc'),
          limit(limitCount)
        )
      );
      return snap.docs.map(d => ({ id: d.id, ...d.data() } as StoreOrder));
    } catch (err: any) {
      if (err?.code === 'failed-precondition' || /requires an index/i.test(String(err?.message || ''))) {
        try {
          const fallbackSnap = await getDocs(
            query(collection(db, 'store_orders'), where('supplierId', '==', supplierId), limit(limitCount))
          );
          return fallbackSnap.docs
            .map(d => ({ id: d.id, ...d.data() } as StoreOrder))
            .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        } catch (fallbackErr) {
          handleFirestoreError(fallbackErr, OperationType.LIST, 'store_orders');
          return [];
        }
      }
      handleFirestoreError(err, OperationType.LIST, 'store_orders');
      return [];
    }
  },

  async getOrderById(orderId: string): Promise<StoreOrder | null> {
    try {
      const snap = await getDoc(doc(db, 'store_orders', orderId));
      if (snap.exists()) {
        return { id: snap.id, ...snap.data() } as StoreOrder;
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `store_orders/${orderId}`);
    }
    return null;
  },

  async getStoreOrdersPage(
    pageSize: number = 50,
    cursor?: QueryDocumentSnapshot<DocumentData> | null
  ): Promise<{ items: StoreOrder[]; lastDoc: QueryDocumentSnapshot<DocumentData> | null; hasMore: boolean }> {
    try {
      const q = cursor
        ? query(collection(db, 'store_orders'), orderBy('createdAt', 'desc'), startAfter(cursor), limit(pageSize + 1))
        : query(collection(db, 'store_orders'), orderBy('createdAt', 'desc'), limit(pageSize + 1));
      const snap = await getDocs(q);
      const hasMore = snap.docs.length > pageSize;
      const docs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
      return {
        items: docs.map(d => ({ id: d.id, ...d.data() } as StoreOrder)),
        lastDoc: docs.length > 0 ? docs[docs.length - 1] : null,
        hasMore,
      };
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'store_orders');
      return { items: [], lastDoc: null, hasMore: false };
    }
  },

  async getAllOrders(limitCount: number = 50): Promise<StoreOrder[]> {
    const page = await this.getStoreOrdersPage(limitCount);
    return page.items;
  },

  async updateOrderStatus(
    orderId: string, 
    orderStatus: StoreOrderStatus, 
    performedBy: string, 
    notes?: string
  ): Promise<void> {
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      try {
        const { auth } = await import('../firebase');
        const token = await auth.currentUser?.getIdToken();
        if (token) headers['Authorization'] = `Bearer ${token}`;
      } catch {}

      const res = await fetch('/api/store/order/status', {
        method: 'POST',
        headers,
        body: JSON.stringify({ orderId, orderStatus, performedBy, notes })
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Failed to update order status');
      }
    } catch (err: any) {
      const timestampKey = `${orderStatus.toLowerCase()}At`;
      const updatePayload: any = {
        orderStatus,
        updatedAt: Date.now(),
        [`statusTimestamps.${timestampKey}`]: Date.now()
      };
      await updateDoc(doc(db, 'store_orders', orderId), updatePayload);
    }
  },

  async assignFulfilmentPartner(
    orderId: string,
    partnerId: string,
    partnerName: string,
    partnerDistrict?: string,
    performedBy?: string
  ): Promise<void> {
    try {
      const res = await fetch('/api/store/order/assign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId, partnerId, partnerName, partnerDistrict, performedBy })
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Failed to assign fulfilment partner');
      }
    } catch (err) {
      await updateDoc(doc(db, 'store_orders', orderId), {
        assignedPartnerId: partnerId,
        assignedPartnerName: partnerName,
        assignedPartnerDistrict: partnerDistrict || '',
        updatedAt: Date.now(),
        'statusTimestamps.assignedAt': Date.now()
      });
    }
  },

  async recordCODCollection(
    orderId: string, 
    amount: number, 
    collectedBy: string, 
    notes?: string
  ): Promise<void> {
    try {
      const res = await fetch('/api/store/order/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          orderId, 
          paymentStatus: 'COD_COLLECTED', 
          codAmount: amount, 
          performedBy: collectedBy, 
          notes 
        })
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Failed to record COD collection');
      }
    } catch (err) {
      await updateDoc(doc(db, 'store_orders', orderId), {
        paymentStatus: 'COD_COLLECTED',
        updatedAt: Date.now(),
        'statusTimestamps.codCollectedAt': Date.now(),
        'codCollection.amount': amount,
        'codCollection.collectedAt': Date.now(),
        'codCollection.collectedBy': collectedBy,
        'codCollection.referenceNotes': notes || 'Cash received upon delivery'
      });
    }
  }
};
