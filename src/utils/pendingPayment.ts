import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { PrintOrder } from '../types';
import { dispatchExistingOrderToPrinter, PrintDispatchResult } from './printDispatch';

const STORAGE_KEY = 'eaziprints_pending_payment_v1';
const PENDING_TTL_MS = 30 * 60 * 1000; // 30 minutes

export interface PendingPaymentRecord {
  orderId: string;
  razorpayOrderId: string;
  shopId: string;
  token: string;
  price: number;
  createdAt: number;
}

export function savePendingPayment(record: Omit<PendingPaymentRecord, 'createdAt'>): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: PendingPaymentRecord = {
      ...record,
      createdAt: Date.now(),
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {}
}

export function getPendingPayment(shopId?: string): PendingPaymentRecord | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingPaymentRecord;
    if (!parsed || !parsed.orderId || !parsed.shopId) {
      localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    if (Date.now() - Number(parsed.createdAt || 0) > PENDING_TTL_MS) {
      localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    if (shopId && parsed.shopId !== shopId) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearPendingPayment(orderId?: string): void {
  if (typeof window === 'undefined') return;
  try {
    if (!orderId) {
      localStorage.removeItem(STORAGE_KEY);
      return;
    }
    const current = getPendingPayment();
    if (!current || current.orderId === orderId) {
      localStorage.removeItem(STORAGE_KEY);
    }
  } catch {}
}

export interface PaymentSyncCheckResult {
  paid: boolean;
  orderId: string;
  recovered?: boolean;
  serverDispatched?: boolean;
  printerName?: string;
  dispatchResult?: PrintDispatchResult;
}

/**
 * Queries the server to check Razorpay's authoritative payment status for an order.
 * If paid, ensures the print job is dispatched (server-side auto-dispatch or client fallback)
 * and clears the pending payment marker.
 */
export async function syncAndRecoverOrderPayment(
  orderId: string,
  shopId?: string
): Promise<PaymentSyncCheckResult> {
  if (!orderId) return { paid: false, orderId: '' };

  try {
    const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/sync-payment-status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.paid) {
      return { paid: false, orderId };
    }

    clearPendingPayment(orderId);

    // If the server already dispatched the pre-staged pages, we're done immediately!
    if (data.serverDispatched) {
      return {
        paid: true,
        orderId,
        recovered: Boolean(data.recovered),
        serverDispatched: true,
        printerName: data.printerName || '',
        dispatchResult: {
          ok: true,
          channel: 'cloud',
          printerName: data.printerName || 'Shop Printer',
          pageCount: 1,
          agentOnline: true,
          message: `Payment confirmed! Sent to ${data.printerName || 'Shop Printer'}.`,
        },
      };
    }

    // Fallback: dispatch via client helper if the order wasn't dispatched on the server yet
    let dispatchResult: PrintDispatchResult | undefined;
    try {
      const snap = await getDoc(doc(db, 'orders', orderId));
      if (snap.exists()) {
        const order = { id: snap.id, ...snap.data() } as PrintOrder;
        if (!(order as any).printJobDispatched && !order.autoPrinted) {
          dispatchResult = await dispatchExistingOrderToPrinter(order, shopId || order.shopId);
        }
      }
    } catch {}

    return {
      paid: true,
      orderId,
      recovered: Boolean(data.recovered),
      serverDispatched: false,
      printerName: data.printerName || dispatchResult?.printerName || '',
      dispatchResult,
    };
  } catch {
    return { paid: false, orderId };
  }
}
