import { 
  collection, 
  doc, 
  getDoc, 
  getDocs, 
  setDoc, 
  updateDoc, 
  deleteDoc, 
  query, 
  orderBy, 
  limit 
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { Shop, PrintOrder, PaymentAuditLog, ShopSettlementRecord } from '../types';
import { StoreOrder, StoreProduct } from '../types/store';
import { getOrderSettlementBreakdown } from '../utils/pricingAdjustment';

// Default authorized super admin emails
export const DEFAULT_ADMIN_EMAILS = [
  'edwinmoothedan2006@gmail.com'
];

export interface PlatformAnnouncement {
  id: string;
  active: boolean;
  message: string;
  type: 'info' | 'warning' | 'success';
  createdAt: number;
  updatedAt?: number;
}

export interface GlobalPlatformStats {
  totalShops: number;
  openShops: number;
  totalPrintOrders: number;
  totalPrintRevenue: number;
  totalStoreOrders: number;
  totalStoreRevenue: number;
  totalProducts: number;
  planBreakdown: {
    free: number;
    starter: number;
    business: number;
    business_annual: number;
    business_plus: number;
  };
}

export const adminService = {
  // Check if an email is an authorized super admin
  async isSuperAdmin(email: string | null | undefined): Promise<boolean> {
    if (!email) return false;
    const cleanEmail = email.toLowerCase().trim();
    if (DEFAULT_ADMIN_EMAILS.map(e => e.toLowerCase()).includes(cleanEmail)) {
      return true;
    }

    try {
      const snap = await getDoc(doc(db, 'admin_roles', cleanEmail));
      if (snap.exists() && snap.data().active) {
        return true;
      }
    } catch (e) {
      console.warn('Error checking admin role in Firestore:', e);
    }
    return false;
  },

  // Fetch all registered print shops across India
  async getAllShops(): Promise<Shop[]> {
    try {
      const snap = await getDocs(collection(db, 'shops'));
      return snap.docs.map(d => ({ id: d.id, ...d.data() } as Shop));
    } catch (err) {
      console.warn('Could not fetch shops via Firestore SDK, falling back to empty:', err);
      return [];
    }
  },

  // Update a shop's subscription plan, open/close status, or enterprise pricing
  async updateShopByAdmin(shopId: string, updates: Partial<Shop>): Promise<void> {
    try {
      await updateDoc(doc(db, 'shops', shopId), {
        ...updates,
        updatedAt: Date.now()
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `shops/${shopId}`);
    }
  },

  // Permanently delete a shop and related private/relay docs (Firestore rules enforce isSuperAdmin)
  async deleteShopByAdmin(shopId: string, shopName?: string, adminEmail?: string): Promise<void> {
    try {
      await deleteDoc(doc(db, 'shops', shopId));
      await Promise.allSettled([
        deleteDoc(doc(db, 'shop_private_settings', shopId)),
        deleteDoc(doc(db, 'device_sessions', `relay_${shopId}`)),
      ]);
      const auditId = `audit_del_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      await setDoc(doc(db, 'payment_audit_logs', auditId), {
        id: auditId,
        orderId: `SHOP_DELETED_${shopId}`,
        shopId,
        shopName: shopName || 'Unnamed Shop',
        razorpayOrderId: 'ADMIN_ACTION',
        razorpayPaymentId: (adminEmail || 'super_admin').toLowerCase(),
        amount: 0,
        paymentStatus: 'DELETED',
        source: 'ADMIN_SHOP_DELETE',
        createdAt: Date.now(),
      }).catch(() => {});
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `shops/${shopId}`);
      throw err;
    }
  },

  // Fetch all global print orders across all print shops
  async getAllPrintOrders(limitCount: number = 1000): Promise<PrintOrder[]> {
    try {
      const snap = await getDocs(collection(db, 'orders'));
      const orders = snap.docs.map(d => ({ id: d.id, ...d.data() } as PrintOrder));
      const sorted = orders.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      return limitCount > 0 ? sorted.slice(0, limitCount) : sorted;
    } catch (err) {
      console.warn('Could not list print orders:', err);
      return [];
    }
  },

  // Force update a print order status (e.g. Cancelled, Completed, Ready for Pickup)
  async updatePrintOrderStatus(orderId: string, status: PrintOrder['status']): Promise<void> {
    try {
      await updateDoc(doc(db, 'orders', orderId), {
        status,
        updatedAt: Date.now()
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${orderId}`);
    }
  },

  // Mark all pending paid orders for a shop as settled and append a Sunday payout batch record
  async markShopOrdersSettled(
    shop: Shop,
    pendingOrders: PrintOrder[],
    settledBy: string,
    reference?: string
  ): Promise<ShopSettlementRecord> {
    const settleable = pendingOrders.filter((ord) => {
      if (ord.shopId !== shop.id) return false;
      return getOrderSettlementBreakdown(ord).isSettleable;
    });

    if (settleable.length === 0) {
      throw new Error('No pending paid orders to settle for this shop.');
    }

    let totalShopNet = 0;
    let totalCustomerCollected = 0;
    let totalPlatformFee = 0;

    settleable.forEach((ord) => {
      const breakdown = getOrderSettlementBreakdown(ord);
      totalShopNet += breakdown.shopNet;
      totalCustomerCollected += breakdown.customerPaid;
      totalPlatformFee += breakdown.platformFee;
    });

    totalShopNet = Number(totalShopNet.toFixed(2));
    totalCustomerCollected = Number(totalCustomerCollected.toFixed(2));
    totalPlatformFee = Number(totalPlatformFee.toFixed(2));

    const settledAt = Date.now();
    const batchId = `STL-${settledAt.toString(36).toUpperCase()}`;
    const cleanRef = (reference || '').trim();

    try {
      await Promise.all(
        settleable.map((ord) => {
          const docId = ord.id || ord.token;
          return updateDoc(doc(db, 'orders', docId), {
            settlementStatus: 'SETTLED',
            settledAt,
            settlementBatchId: batchId,
            ...(cleanRef ? { settlementReference: cleanRef } : {}),
            updatedAt: settledAt,
          });
        })
      );

      const record: ShopSettlementRecord = {
        id: batchId,
        amount: totalShopNet,
        customerCollected: totalCustomerCollected,
        platformFee: totalPlatformFee,
        orderCount: settleable.length,
        upiId: shop.upiId || 'Not set',
        ...(shop.upiName ? { upiName: shop.upiName } : {}),
        settledAt,
        settledBy: settledBy || 'master_admin',
        ...(cleanRef ? { reference: cleanRef } : {}),
      };

      const updatedHistory = [record, ...(shop.settlementHistory || [])];
      await updateDoc(doc(db, 'shops', shop.id), {
        settlementHistory: updatedHistory,
        updatedAt: settledAt,
      });

      return record;
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `shops/${shop.id}`);
      throw err;
    }
  },

  // Fetch global platform metrics
  async getGlobalStats(): Promise<GlobalPlatformStats> {
    const [shops, orders, storeOrders, products] = await Promise.all([
      this.getAllShops(),
      this.getAllPrintOrders(500),
      this.getAllStoreOrders(),
      this.getAllStoreProducts()
    ]);

    const planBreakdown = {
      free: 0,
      starter: 0,
      business: 0,
      business_annual: 0,
      business_plus: 0
    };

    shops.forEach(s => {
      const plan = (s.plan || s.subscription?.plan || 'free') as keyof typeof planBreakdown;
      if (planBreakdown[plan] !== undefined) {
        planBreakdown[plan]++;
      } else {
        planBreakdown.free++;
      }
    });

    const totalPrintRevenue = orders
      .filter(o => o.status === 'Payment Complete' || o.paymentStatus === 'PAID')
      .reduce((sum, o) => sum + (o.price || 0), 0);

    const totalStoreRevenue = storeOrders
      .filter(o => o.orderStatus !== 'CANCELLED')
      .reduce((sum, o) => sum + (o.totalAmount || 0), 0);

    return {
      totalShops: shops.length,
      openShops: shops.filter(s => s.isOpen !== false).length,
      totalPrintOrders: orders.length,
      totalPrintRevenue,
      totalStoreOrders: storeOrders.length,
      totalStoreRevenue,
      totalProducts: products.length,
      planBreakdown
    };
  },

  // Store orders
  async getAllStoreOrders(): Promise<StoreOrder[]> {
    try {
      const snap = await getDocs(collection(db, 'store_orders'));
      return snap.docs.map(d => ({ id: d.id, ...d.data() } as StoreOrder));
    } catch (e) {
      return [];
    }
  },

  // Store products
  async getAllStoreProducts(): Promise<StoreProduct[]> {
    try {
      const snap = await getDocs(collection(db, 'store_products'));
      return snap.docs.map(d => ({ id: d.id, ...d.data() } as StoreProduct));
    } catch (e) {
      return [];
    }
  },

  // Payment Audit Logs
  async getPaymentAuditLogs(limitCount: number = 50): Promise<PaymentAuditLog[]> {
    try {
      const snap = await getDocs(collection(db, 'payment_audit_logs'));
      const logs = snap.docs.map(d => ({ id: d.id, ...d.data() } as PaymentAuditLog));
      return logs.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, limitCount);
    } catch (e) {
      return [];
    }
  },

  // Global Platform Announcement Banner
  async getAnnouncement(): Promise<PlatformAnnouncement | null> {
    try {
      const snap = await getDoc(doc(db, 'platform_settings', 'announcement'));
      if (snap.exists()) {
        return snap.data() as PlatformAnnouncement;
      }
    } catch (e) {
      // ignore
    }
    return null;
  },

  async setAnnouncement(announcement: Partial<PlatformAnnouncement>): Promise<void> {
    try {
      await setDoc(doc(db, 'platform_settings', 'announcement'), {
        ...announcement,
        updatedAt: Date.now()
      }, { merge: true });
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, 'platform_settings/announcement');
    }
  },

  // Manage additional Admin emails
  async getAdminEmails(): Promise<string[]> {
    const list = [...DEFAULT_ADMIN_EMAILS];
    try {
      const snap = await getDocs(collection(db, 'admin_roles'));
      snap.docs.forEach(d => {
        if (d.data().active && !list.includes(d.id)) {
          list.push(d.id);
        }
      });
    } catch (e) {
      // ignore
    }
    return list;
  },

  async addAdminEmail(email: string): Promise<void> {
    const cleanEmail = email.toLowerCase().trim();
    try {
      await setDoc(doc(db, 'admin_roles', cleanEmail), {
        email: cleanEmail,
        active: true,
        grantedAt: Date.now()
      });
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, `admin_roles/${cleanEmail}`);
    }
  },

  async removeAdminEmail(email: string): Promise<void> {
    const cleanEmail = email.toLowerCase().trim();
    try {
      await deleteDoc(doc(db, 'admin_roles', cleanEmail));
    } catch (e) {
      handleFirestoreError(e, OperationType.DELETE, `admin_roles/${cleanEmail}`);
    }
  },

  // Admin Master Security PIN management
  async verifyAdminPin(enteredPin: string): Promise<boolean> {
    const cleanPin = enteredPin.trim();
    if (!cleanPin) return false;
    try {
      const snap = await getDoc(doc(db, 'platform_settings', 'security'));
      if (snap.exists() && snap.data().pin) {
        return String(snap.data().pin).trim() === cleanPin;
      }
    } catch (e) {
      // Fallback to default
    }
    // Default fallback PIN if not yet configured in Firestore
    return cleanPin === '2580';
  },

  async updateAdminPin(newPin: string): Promise<void> {
    const cleanPin = newPin.trim();
    if (!cleanPin || cleanPin.length < 4) {
      throw new Error('PIN must be at least 4 digits');
    }
    try {
      await setDoc(doc(db, 'platform_settings', 'security'), {
        pin: cleanPin,
        updatedAt: Date.now()
      }, { merge: true });
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, 'platform_settings/security');
    }
  }
};

