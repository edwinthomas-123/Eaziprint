import { 
  collection, 
  doc, 
  getDoc, 
  getDocs, 
  getCountFromServer,
  setDoc, 
  updateDoc, 
  deleteDoc, 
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
import { Shop, PrintOrder, PaymentAuditLog, ShopSettlementRecord, SettlementRequest } from '../types';
import { StoreOrder, StoreProduct } from '../types/store';
import { getOrderSettlementBreakdown } from '../utils/pricingAdjustment';

// Default authorized super admin emails
export const DEFAULT_ADMIN_EMAILS = [
  'edwinmoothedan2006@gmail.com'
];

export interface PaginatedResult<T> {
  items: T[];
  lastDoc: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
}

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
    growth: number;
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

  // Cursor-paginated shops fetch
  async getShopsPage(pageSize: number = 100, cursor?: QueryDocumentSnapshot<DocumentData> | null): Promise<PaginatedResult<Shop>> {
    try {
      const q = cursor
        ? query(collection(db, 'shops'), orderBy(documentId()), startAfter(cursor), limit(pageSize + 1))
        : query(collection(db, 'shops'), orderBy(documentId()), limit(pageSize + 1));
      const snap = await getDocs(q);
      const hasMore = snap.docs.length > pageSize;
      const docs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
      return {
        items: docs.map(d => ({ id: d.id, ...d.data() } as Shop)),
        lastDoc: docs.length > 0 ? docs[docs.length - 1] : null,
        hasMore,
      };
    } catch (err) {
      console.warn('Could not fetch paginated shops:', err);
      return { items: [], lastDoc: null, hasMore: false };
    }
  },

  // Bounded shops fetch (replaces unbounded full-collection reads)
  async getAllShops(limitCount: number = 250): Promise<Shop[]> {
    const page = await this.getShopsPage(limitCount);
    return page.items;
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

  // Atomically delete a shop, its private/relay docs, and write the audit log in one writeBatch
  async deleteShopByAdmin(shopId: string, shopName?: string, adminEmail?: string): Promise<void> {
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'shops', shopId));
      batch.delete(doc(db, 'shop_private_settings', shopId));
      batch.delete(doc(db, 'device_sessions', `relay_${shopId}`));

      const auditId = `audit_del_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      batch.set(doc(db, 'payment_audit_logs', auditId), {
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
      });

      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `shops/${shopId}`);
      throw err;
    }
  },

  // Cursor-paginated print orders sorted newest-first on Firestore
  async getPrintOrdersPage(pageSize: number = 100, cursor?: QueryDocumentSnapshot<DocumentData> | null): Promise<PaginatedResult<PrintOrder>> {
    try {
      const q = cursor
        ? query(collection(db, 'orders'), orderBy('createdAt', 'desc'), startAfter(cursor), limit(pageSize + 1))
        : query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(pageSize + 1));
      const snap = await getDocs(q);
      const hasMore = snap.docs.length > pageSize;
      const docs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
      return {
        items: docs.map(d => ({ id: d.id, ...d.data() } as PrintOrder)),
        lastDoc: docs.length > 0 ? docs[docs.length - 1] : null,
        hasMore,
      };
    } catch (err) {
      console.warn('Could not list paginated print orders:', err);
      return { items: [], lastDoc: null, hasMore: false };
    }
  },

  // Bounded global print orders fetch (newest first via Firestore index)
  async getAllPrintOrders(limitCount: number = 150): Promise<PrintOrder[]> {
    const safeLimit = limitCount > 0 ? limitCount : 150;
    const page = await this.getPrintOrdersPage(safeLimit);
    return page.items;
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

  // Fetch early settlement requests (newest first)
  async getSettlementRequests(limitCount: number = 100): Promise<SettlementRequest[]> {
    try {
      const snap = await getDocs(
        query(collection(db, 'settlement_requests'), orderBy('createdAt', 'desc'), limit(limitCount))
      );
      return snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) } as SettlementRequest));
    } catch (err) {
      console.warn('Could not load settlement requests:', err);
      return [];
    }
  },

  // Fetch ALL verified PAID orders (avoids missing unsettled orders beyond the latest 100 global orders)
  async getAllPaidOrders(limitCount: number = 1000): Promise<PrintOrder[]> {
    try {
      const snap = await getDocs(
        query(collection(db, 'orders'), where('paymentStatus', '==', 'PAID'), limit(limitCount))
      );
      return snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as any) } as PrintOrder))
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    } catch (err) {
      console.warn('Could not fetch paid orders for settlement audit:', err);
      return [];
    }
  },

  // Fetch all orders for a specific shop (used in Admin Order Audit modal)
  async getAllOrdersForShop(shopId: string, limitCount: number = 500): Promise<PrintOrder[]> {
    try {
      const snap = await getDocs(
        query(collection(db, 'orders'), where('shopId', '==', shopId), limit(limitCount))
      );
      return snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as any) } as PrintOrder))
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    } catch (err) {
      console.warn('Could not fetch orders for shop:', err);
      return [];
    }
  },

  // Fetch unsettled paid orders for a specific shop
  async getPendingOrdersForShop(shopId: string, limitCount: number = 500): Promise<PrintOrder[]> {
    try {
      const orders = await this.getAllOrdersForShop(shopId, limitCount);
      return orders.filter((ord) => getOrderSettlementBreakdown(ord).isSettleable);
    } catch (err) {
      console.warn('Could not fetch pending orders for shop:', err);
      return [];
    }
  },

  // Reject / decline an early settlement request
  async rejectSettlementRequest(
    requestId: string,
    adminEmail?: string,
    adminNote?: string
  ): Promise<void> {
    const now = Date.now();
    try {
      await updateDoc(doc(db, 'settlement_requests', requestId), {
        status: 'rejected',
        settledBy: adminEmail || 'master_admin',
        ...(adminNote ? { adminNote: adminNote.slice(0, 400) } : {}),
        updatedAt: now,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `settlement_requests/${requestId}`);
      throw err;
    }
  },

  // Mark all pending paid orders for a shop as settled atomically using writeBatch
  async markShopOrdersSettled(
    shop: Shop,
    pendingOrders: PrintOrder[],
    settledBy: string,
    reference?: string,
    options?: {
      expressFee?: number;
      settlementRequestId?: string;
    }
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

    const expressFee =
      options?.expressFee && options.expressFee > 0
        ? Number(options.expressFee.toFixed(2))
        : 0;
    const netPayout = Number(Math.max(0, totalShopNet - expressFee).toFixed(2));

    const settledAt = Date.now();
    const batchId = `STL-${settledAt.toString(36).toUpperCase()}`;
    const cleanRef = (reference || '').trim();

    const record: ShopSettlementRecord = {
      id: batchId,
      amount: netPayout,
      grossAmount: totalShopNet,
      ...(expressFee > 0
        ? { expressFee, payoutType: 'express_24h' as const }
        : { payoutType: 'sunday_free' as const }),
      ...(options?.settlementRequestId
        ? { settlementRequestId: options.settlementRequestId }
        : {}),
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

    try {
      // Chunk into batches of <= 445 operations (leaving room for shop & optional settlement_requests update)
      const CHUNK_SIZE = 445;
      for (let start = 0; start < settleable.length; start += CHUNK_SIZE) {
        const chunk = settleable.slice(start, start + CHUNK_SIZE);
        const isLastChunk = start + CHUNK_SIZE >= settleable.length;
        const batch = writeBatch(db);

        chunk.forEach((ord) => {
          const docId = ord.id || ord.token;
          batch.update(doc(db, 'orders', docId), {
            settlementStatus: 'SETTLED',
            settledAt,
            settlementBatchId: batchId,
            ...(cleanRef ? { settlementReference: cleanRef } : {}),
            updatedAt: settledAt,
          });
        });

        if (isLastChunk) {
          batch.update(doc(db, 'shops', shop.id), {
            settlementHistory: updatedHistory,
            updatedAt: settledAt,
          });
          if (options?.settlementRequestId) {
            batch.update(doc(db, 'settlement_requests', options.settlementRequestId), {
              status: 'settled',
              settledAt,
              settledBy: settledBy || 'master_admin',
              settlementBatchId: batchId,
              ...(cleanRef ? { reference: cleanRef } : {}),
              updatedAt: settledAt,
            });
          }
        }

        await batch.commit();
      }

      return record;
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `shops/${shop.id}`);
      throw err;
    }
  },

  // Compute global platform metrics reusing already-fetched shops/orders and server counts
  async getGlobalStats(preloaded?: {
    shops?: Shop[];
    orders?: PrintOrder[];
  }): Promise<GlobalPlatformStats> {
    const [
      shops,
      orders,
      storeOrdersSnap,
      shopsCountSnap,
      openShopsCountSnap,
      ordersCountSnap,
      storeOrdersCountSnap,
      productsCountSnap,
    ] = await Promise.all([
      preloaded?.shops ? Promise.resolve(preloaded.shops) : this.getAllShops(250),
      preloaded?.orders ? Promise.resolve(preloaded.orders) : this.getAllPrintOrders(150),
      getDocs(query(collection(db, 'store_orders'), orderBy('createdAt', 'desc'), limit(200))).catch(() => null),
      getCountFromServer(collection(db, 'shops')).catch(() => null),
      getCountFromServer(query(collection(db, 'shops'), where('isOpen', '==', true))).catch(() => null),
      getCountFromServer(collection(db, 'orders')).catch(() => null),
      getCountFromServer(collection(db, 'store_orders')).catch(() => null),
      getCountFromServer(collection(db, 'store_products')).catch(() => null),
    ]);

    const storeOrders = storeOrdersSnap
      ? storeOrdersSnap.docs.map(d => ({ id: d.id, ...d.data() } as StoreOrder))
      : [];

    const planBreakdown = {
      free: 0,
      starter: 0,
      growth: 0,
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
      totalShops: shopsCountSnap ? shopsCountSnap.data().count : shops.length,
      openShops: openShopsCountSnap ? openShopsCountSnap.data().count : shops.filter(s => s.isOpen !== false).length,
      totalPrintOrders: ordersCountSnap ? ordersCountSnap.data().count : orders.length,
      totalPrintRevenue,
      totalStoreOrders: storeOrdersCountSnap ? storeOrdersCountSnap.data().count : storeOrders.length,
      totalStoreRevenue,
      totalProducts: productsCountSnap ? productsCountSnap.data().count : 0,
      planBreakdown
    };
  },

  // Bounded Store orders fetch
  async getAllStoreOrders(limitCount: number = 100): Promise<StoreOrder[]> {
    try {
      const snap = await getDocs(
        query(collection(db, 'store_orders'), orderBy('createdAt', 'desc'), limit(limitCount))
      );
      return snap.docs.map(d => ({ id: d.id, ...d.data() } as StoreOrder));
    } catch (e) {
      return [];
    }
  },

  // Bounded Store products fetch
  async getAllStoreProducts(limitCount: number = 150): Promise<StoreProduct[]> {
    try {
      const snap = await getDocs(query(collection(db, 'store_products'), limit(limitCount)));
      return snap.docs.map(d => ({ id: d.id, ...d.data() } as StoreProduct));
    } catch (e) {
      return [];
    }
  },

  // Cursor-paginated Payment Audit Logs (sorted newest-first in Firestore)
  async getPaymentAuditLogsPage(pageSize: number = 50, cursor?: QueryDocumentSnapshot<DocumentData> | null): Promise<PaginatedResult<PaymentAuditLog>> {
    try {
      const q = cursor
        ? query(collection(db, 'payment_audit_logs'), orderBy('createdAt', 'desc'), startAfter(cursor), limit(pageSize + 1))
        : query(collection(db, 'payment_audit_logs'), orderBy('createdAt', 'desc'), limit(pageSize + 1));
      const snap = await getDocs(q);
      const hasMore = snap.docs.length > pageSize;
      const docs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
      return {
        items: docs.map(d => ({ id: d.id, ...d.data() } as PaymentAuditLog)),
        lastDoc: docs.length > 0 ? docs[docs.length - 1] : null,
        hasMore,
      };
    } catch (e) {
      return { items: [], lastDoc: null, hasMore: false };
    }
  },

  // Bounded Payment Audit Logs
  async getPaymentAuditLogs(limitCount: number = 50): Promise<PaymentAuditLog[]> {
    const page = await this.getPaymentAuditLogsPage(limitCount);
    return page.items;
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
  },

  async saveMailCampaign(campaign: {
    id: string;
    mailbox: 'sales' | 'info' | 'noreply' | 'edwinthomas' | 'edwin';
    subject: string;
    versionTag?: string;
    headline: string;
    audience?: string;
    totalRecipients: number;
    sentCount: number;
    simulatedCount: number;
    failedCount: number;
    sentBy?: string;
    createdAt: number;
  }): Promise<void> {
    try {
      const cleanId = campaign.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120) || `cmp_${Date.now()}`;
      await setDoc(doc(db, 'mail_campaigns', cleanId), {
        id: cleanId,
        mailbox: campaign.mailbox,
        subject: String(campaign.subject || '').slice(0, 240),
        versionTag: String(campaign.versionTag || '').slice(0, 40),
        headline: String(campaign.headline || '').slice(0, 240),
        audience: String(campaign.audience || 'custom').slice(0, 60),
        totalRecipients: Math.max(0, Number(campaign.totalRecipients || 0)),
        sentCount: Math.max(0, Number(campaign.sentCount || 0)),
        simulatedCount: Math.max(0, Number(campaign.simulatedCount || 0)),
        failedCount: Math.max(0, Number(campaign.failedCount || 0)),
        sentBy: String(campaign.sentBy || '').slice(0, 200),
        createdAt: Number(campaign.createdAt || Date.now()),
      });
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, `mail_campaigns/${campaign.id}`);
    }
  },

  async getMailCampaigns(limitCount: number = 25): Promise<Array<{
    id: string;
    mailbox: 'sales' | 'info' | 'noreply' | 'edwinthomas' | 'edwin';
    subject: string;
    versionTag?: string;
    headline: string;
    audience?: string;
    totalRecipients: number;
    sentCount: number;
    simulatedCount: number;
    failedCount: number;
    sentBy?: string;
    createdAt: number;
  }>> {
    try {
      const snap = await getDocs(
        query(collection(db, 'mail_campaigns'), orderBy('createdAt', 'desc'), limit(limitCount))
      );
      return snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
    } catch {
      return [];
    }
  }
};


