import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { doc, getDoc, onSnapshot } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { PrintOrder, Shop } from '../types';
import { Loader2, CheckCircle2, Clock, Printer, Plus, RefreshCw, Phone, Store, Banknote } from 'lucide-react';
import { clearPendingPayment, syncAndRecoverOrderPayment } from '../utils/pendingPayment';

export function Track() {
  const { orderId } = useParams();
  const location = useLocation();
  const [order, setOrder] = useState<PrintOrder | null>(null);
  const [shop, setShop] = useState<Shop | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [syncingPayment, setSyncingPayment] = useState<boolean>(false);
  const prevStatus = useRef<string | null>(null);

  const dispatchResult = (location.state as any)?.dispatchResult;

  useEffect(() => {
    if (!orderId) return;
    const unsubscribe = onSnapshot(
      doc(db, 'orders', orderId),
      (docSnap) => {
        setError(null);
        if (docSnap.exists()) {
          const data = docSnap.data() as PrintOrder;
          setOrder({ id: docSnap.id, ...data });
          if (data.paymentStatus === 'PAID') {
            clearPendingPayment(docSnap.id);
          }
          if (prevStatus.current && prevStatus.current !== data.status) {
            toast.success(`Order status: ${data.status}`);
          }
          prevStatus.current = data.status;
        } else {
          setError('Order not found');
        }
      },
      (err) => {
        setError(err?.message || String(err));
        handleFirestoreError(err, OperationType.GET, `orders/${orderId}`);
      }
    );
    return () => unsubscribe();
  }, [orderId]);

  useEffect(() => {
    if (!order?.shopId || order.shopId === 'demo-local-shop') return;
    let active = true;
    getDoc(doc(db, 'shops', order.shopId))
      .then((snap) => {
        if (active && snap.exists()) {
          setShop({ id: snap.id, ...snap.data() } as Shop);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [order?.shopId]);

  // If the customer landed on Track while order is still PAYMENT_PENDING, automatically sync with Razorpay
  useEffect(() => {
    if (!orderId || !order) return;
    if (
      order.paymentStatus === 'PAID' ||
      (order as any).testModeNoPayment ||
      (order as any).paymentMode === 'direct_handover'
    ) {
      return;
    }

    let cancelled = false;
    const poll = async () => {
      setSyncingPayment(true);
      for (let attempt = 0; attempt < 5; attempt++) {
        if (cancelled) return;
        if (attempt > 0) await new Promise((r) => setTimeout(r, 3000));
        const res = await syncAndRecoverOrderPayment(orderId, order.shopId);
        if (!cancelled && res.paid) {
          toast.success('Payment verified! Printing now.');
          setSyncingPayment(false);
          return;
        }
      }
      if (!cancelled) setSyncingPayment(false);
    };
    void poll();
    return () => {
      cancelled = true;
    };
  }, [orderId, order?.paymentStatus, order?.shopId, (order as any)?.paymentMode]);

  if (error) {
    return (
      <div className="max-w-md mx-auto bg-white p-8 rounded-2xl border border-slate-200 text-center my-8 space-y-4">
        <h1 className="text-lg font-bold text-slate-900">Unable to load order</h1>
        <p className="text-slate-500 text-sm">{error}</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="bg-indigo-600 hover:bg-indigo-700 text-white px-5 py-2.5 rounded-xl text-sm font-semibold transition cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="flex justify-center p-12">
        <Loader2 className="animate-spin text-slate-400 w-7 h-7" />
      </div>
    );
  }

  const isDirectHandover = (order as any).paymentMode === 'direct_handover';
  const isPaymentPending =
    !isDirectHandover && order.paymentStatus !== 'PAID' && !(order as any).testModeNoPayment;

  const steps = [
    { label: 'Order Placed', match: ['Uploaded', 'Payment Complete', 'Waiting'] },
    { label: 'Printing', match: ['Printing Started', 'Printing Completed'] },
    { label: 'Ready for Pickup', match: ['Ready for Pickup'] },
    { label: 'Completed', match: ['Completed'] },
  ];

  const activeIdx = Math.max(
    0,
    steps.findIndex((s) => s.match.includes(order.status))
  );

  return (
    <div className="max-w-md mx-auto bg-white p-6 sm:p-8 rounded-2xl border border-slate-200 space-y-6">
      <div className="text-center space-y-2">
        <span className="text-xs font-medium text-slate-500">Pickup Token</span>
        <div className="text-3xl font-mono font-bold tracking-widest text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-xl py-2.5 px-4 tabular-nums">
          {order.token}
        </div>
        {(order as any).printedOnPrinter ? (
          <p className="text-xs text-emerald-700 font-medium flex items-center justify-center gap-1.5 pt-1">
            <Printer className="w-3.5 h-3.5" />
            <span>Printing on {(order as any).printedOnPrinter}</span>
          </p>
        ) : dispatchResult?.message ? (
          <p className="text-xs text-slate-600 pt-1">{dispatchResult.message}</p>
        ) : null}
      </div>

      {isDirectHandover && order.paymentStatus !== 'PAID' && (
        <div className="p-4 bg-amber-50 border border-amber-300 rounded-xl flex items-start gap-3">
          <Banknote className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          <div className="text-xs text-amber-950 space-y-0.5">
            <p className="font-bold">
              Pay ₹{Number(order.price ?? 0).toFixed(2)} directly at the shop counter
            </p>
            <p className="text-amber-800 leading-relaxed">
              Show token <strong className="font-mono">#{order.token}</strong> and pay at the counter. The shop will print and hand over your documents.
            </p>
          </div>
        </div>
      )}

      {isPaymentPending && (
        <div className="p-4 bg-indigo-50 border border-indigo-200 rounded-xl flex items-center justify-between gap-3">
          <div className="text-xs text-indigo-900">
            <p className="font-semibold">
              {syncingPayment ? 'Confirming UPI payment...' : 'Waiting for UPI confirmation'}
            </p>
            <p className="text-indigo-700 mt-0.5">
              Printing starts automatically once UPI confirms.
            </p>
          </div>
          <button
            type="button"
            disabled={syncingPayment}
            onClick={async () => {
              if (!orderId) return;
              setSyncingPayment(true);
              const res = await syncAndRecoverOrderPayment(orderId, order.shopId);
              setSyncingPayment(false);
              if (res.paid) {
                toast.success('Payment verified! Printing now.');
              } else {
                toast('Still waiting for UPI confirmation. Try again in a few seconds.');
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shrink-0 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingPayment ? 'animate-spin' : ''}`} />
            <span>{syncingPayment ? 'Checking' : 'Verify'}</span>
          </button>
        </div>
      )}

      <div className="space-y-4 pt-2">
        {steps.map((step, i) => {
          const isDone = i < activeIdx || order.status === 'Completed';
          const isCurrent = i === activeIdx && order.status !== 'Completed';

          return (
            <div key={step.label} className="flex items-center gap-3.5">
              <div
                className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
                  isDone
                    ? 'bg-emerald-100 text-emerald-700'
                    : isCurrent
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 text-slate-400'
                }`}
              >
                {isDone ? (
                  <CheckCircle2 className="w-4 h-4" />
                ) : (
                  <Clock className="w-3.5 h-3.5" />
                )}
              </div>
              <span
                className={`text-sm ${
                  isCurrent
                    ? 'font-semibold text-indigo-700'
                    : isDone
                    ? 'font-medium text-slate-800'
                    : 'text-slate-400'
                }`}
              >
                {step.label}
              </span>
            </div>
          );
        })}
      </div>

      {order.status === 'Ready for Pickup' && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-sm text-emerald-900">
          Show token <strong className="font-mono">{order.token}</strong> at the counter to collect your prints.
        </div>
      )}

      <div className="p-3.5 bg-slate-50 border border-slate-200/80 rounded-xl text-xs text-slate-600 space-y-2">
        <p className="leading-relaxed">
          <strong className="text-slate-800">Any issue with your print?</strong> No refunds are provided for taking prints — please connect directly with the shop owner.
        </p>
        {shop && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/70">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
              <Store className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
              <span>{shop.name}</span>
            </span>
            {shop.phone && (
              <a
                href={`tel:${shop.phone}`}
                className="inline-flex items-center gap-1 font-semibold text-indigo-600 hover:text-indigo-700 hover:underline"
              >
                <Phone className="w-3.5 h-3.5" />
                <span>Call Shop Owner</span>
              </a>
            )}
          </div>
        )}
      </div>

      {order.shopId && (
        <div className="pt-2 border-t border-slate-100 flex justify-center">
          <Link
            to={`/shop/${order.shopId}/upload`}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600 hover:text-indigo-700"
          >
            <Plus className="w-4 h-4" />
            <span>Print Another Document</span>
          </Link>
        </div>
      )}
    </div>
  );
}
