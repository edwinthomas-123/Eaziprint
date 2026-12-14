import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { collection, doc, getDoc, onSnapshot, updateDoc } from 'firebase/firestore';
import {
  ArrowLeft,
  Eye,
  FileText,
  Loader2,
  Printer,
  AlertCircle,
  AlertTriangle,
  CreditCard,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { auth, db } from '../firebase';
import { PrintSettings, Shop } from '../types';
import { parseResponseJson } from '../utils/api';
import { loadRazorpayScript, openRazorpayModal, unlockPageScroll } from '../utils/razorpay';
import { getRelayDocId } from '../utils/printerConnectorScripts';
import {
  TESTING_SKIP_PAYMENT,
  dispatchOrderToConnectedPrinter,
  getTestDemoRemainingMs,
  formatDemoCountdown,
  evaluateRelayPrinterReadiness,
  PrinterReadinessState,
} from '../utils/printDispatch';
import {
  FilePreviewModal,
  FilePreviewSource,
  generateCompactPreviewPages,
} from '../components/FilePreviewModal';

function sanitizeForFirestore(val: any): any {
  if (val === undefined || typeof val === 'function') return null;
  if (val === null) return null;
  if (typeof File !== 'undefined' && val instanceof File) return null;
  if (typeof Blob !== 'undefined' && val instanceof Blob) return null;
  if (Array.isArray(val)) {
    return val.map(sanitizeForFirestore).filter((item) => item !== undefined);
  }
  if (typeof val === 'object') {
    const res: Record<string, any> = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined && typeof v !== 'function') {
        const cleaned = sanitizeForFirestore(v);
        if (cleaned !== undefined) res[k] = cleaned;
      }
    }
    return res;
  }
  return val;
}

type ReviewFile = {
  file: File;
  fileName: string;
  fileSize: number;
  fileType: string;
  pagesCount: number;
  settings: PrintSettings;
  price: number;
  shopPrice?: number;
  fileUrl?: string;
  filePath?: string;
};

export function Review() {
  const { shopId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();

  const state = location.state as {
    uploadFiles: ReviewFile[];
    shop?: Shop | null;
    price: number;
    shopNetAmount?: number;
    platformFeeAmount?: number;
  } | null;

  const [loading, setLoading] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [shop, setShop] = useState<Shop | null>(() => {
    if (state?.shop && state.shop.id === shopId) return state.shop;
    if (shopId && shopId !== 'demo-local-shop') {
      try {
        const cached = sessionStorage.getItem(`eaziprints_shop_${shopId}`);
        if (cached) return JSON.parse(cached) as Shop;
      } catch {}
    }
    return null;
  });
  const [error, setError] = useState<string | null>(null);
  const [previewSource, setPreviewSource] = useState<FilePreviewSource | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [relayData, setRelayData] = useState<any | null>(null);
  const [printerChecking, setPrinterChecking] = useState<boolean>(
    () => Boolean(shopId && shopId !== 'demo-local-shop')
  );
  // Reuse already-uploaded order on payment retry so users don't wait for re-upload
  const createdOrderRef = useRef<{
    orderId: string;
    token: string;
    price: number;
  } | null>(null);

  // Preload Razorpay Checkout script immediately & ensure page scroll is always unlocked
  useEffect(() => {
    unlockPageScroll(true);
    void loadRazorpayScript();
    return () => {
      unlockPageScroll(true);
    };
  }, []);

  useEffect(() => {
    if (!loading) {
      unlockPageScroll(true);
    }
  }, [loading]);

  useEffect(() => {
    if (!shopId || shopId === 'demo-local-shop') return;
    getDoc(doc(db, 'shops', shopId))
      .then((snap) => {
        if (snap.exists()) {
          const loadedShop = { id: snap.id, ...snap.data() } as Shop;
          setShop(loadedShop);
          try {
            sessionStorage.setItem(`eaziprints_shop_${shopId}`, JSON.stringify(loadedShop));
          } catch {}
        }
      })
      .catch(() => {});
  }, [shopId]);

  useEffect(() => {
    if (!shopId || shopId === 'demo-local-shop') {
      setPrinterChecking(false);
      return;
    }
    setPrinterChecking(true);
    const unsub = onSnapshot(
      doc(db, 'device_sessions', getRelayDocId(shopId)),
      (snap) => {
        setRelayData(snap.exists() ? snap.data() : null);
        setPrinterChecking(false);
      },
      () => {
        setRelayData(null);
        setPrinterChecking(false);
      }
    );
    return () => unsub();
  }, [shopId]);

  useEffect(() => {
    const isDemoCounting = Boolean(shop?.testDemoUntil && shop.testDemoUntil > Date.now());
    const intervalMs = isDemoCounting ? 1000 : 15000;
    const t = setInterval(() => setNowTick(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [shop?.testDemoUntil]);

  const demoRemainingMs = getTestDemoRemainingMs(shop, nowTick);
  const isFreeDemoActive = TESTING_SKIP_PAYMENT || demoRemainingMs > 0;

  const printerReadiness: PrinterReadinessState =
    !shopId || shopId === 'demo-local-shop'
      ? {
          ready: true,
          online: true,
          reasonCode: 'READY',
          statusLabel: 'Printer Ready',
          message: 'Demo printer is ready.',
          printerName: 'Demo Printer',
        }
      : evaluateRelayPrinterReadiness(relayData, nowTick);

  if (!state || !state.uploadFiles || state.uploadFiles.length === 0) {
    return (
      <div className="max-w-md mx-auto mt-12 p-8 bg-white rounded-2xl border border-slate-200 text-center space-y-4">
        <p className="text-sm font-semibold text-slate-700">No files selected yet.</p>
        <button
          type="button"
          onClick={() => navigate(shopId ? `/shop/${shopId}/upload` : '/')}
          className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-semibold transition cursor-pointer"
        >
          Back to Upload
        </button>
      </div>
    );
  }

  const createOrderAndUpload = async (requestDemoMode: boolean, initiatePayment = false) => {
    const token = Math.random().toString(36).substring(2, 8).toUpperCase();
    const customerId =
      auth.currentUser?.uid || 'guest_' + Math.random().toString(36).substring(2, 9);

    const orderRef = doc(collection(db, 'orders'));

    // Upload files and generate lightweight preview thumbnails IN PARALLEL for fast checkout
    const uploadedFiles = await Promise.all(
      state.uploadFiles.map(async (uf, idx) => {
        const inferredType =
          uf.fileType ||
          uf.file?.type ||
          (uf.fileName?.toLowerCase().endsWith('.png')
            ? 'image/png'
            : uf.fileName?.toLowerCase().endsWith('.jpg') || uf.fileName?.toLowerCase().endsWith('.jpeg')
            ? 'image/jpeg'
            : 'application/pdf');

        const uploadPromise =
          uf.file && uf.file.size <= 4 * 1024 * 1024
            ? (async () => {
                try {
                  const formData = new FormData();
                  formData.append('file', uf.file);
                  formData.append('orderId', orderRef.id);
                  formData.append('shopId', shopId || '');
                  formData.append('purpose', 'print_order');
                  const apiRes = await fetch('/api/upload', { method: 'POST', body: formData });
                  const apiData = await parseResponseJson(apiRes, `Upload failed for ${uf.fileName}`);
                  return {
                    url: apiData.url || `/uploads/${uf.file.name}`,
                    path: apiData.path || `uploads/${uf.file.name}`,
                  };
                } catch (uploadErr) {
                  console.warn('File upload fallback:', uploadErr);
                  return { url: uf.fileUrl || '', path: uf.filePath || '' };
                }
              })()
            : Promise.resolve({ url: uf.fileUrl || '', path: uf.filePath || '' });

        const previewPromise =
          uf.file && idx < 4
            ? generateCompactPreviewPages(uf.file, 1)
                .then((raw) => raw.filter((p) => p.length <= 160_000))
                .catch(() => [] as string[])
            : Promise.resolve([] as string[]);

        const [uploadRes, compactPreviews] = await Promise.all([uploadPromise, previewPromise]);

        return {
          fileName: uf.fileName || uf.file?.name || 'Document.pdf',
          fileType: inferredType,
          fileUrl: uploadRes.url,
          filePath: uploadRes.path,
          pageCount: Number(uf.pagesCount) || 1,
          previewPages: compactPreviews,
          settings: uf.settings ? sanitizeForFirestore(uf.settings) : {},
        };
      })
    );

    const payload = sanitizeForFirestore({
      id: orderRef.id,
      customerId,
      shopId: shopId || '',
      token,
      requestDemoMode,
      files: uploadedFiles,
      settings: state.uploadFiles[0]?.settings
        ? sanitizeForFirestore(state.uploadFiles[0].settings)
        : {},
    });

    const createRes = await fetch('/api/orders/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderData: payload, initiatePayment }),
    });
    const createData = await parseResponseJson(createRes, 'Could not create print order');
    if (!createRes.ok || !createData.success) {
      throw new Error(createData.error || 'Could not create print order');
    }

    const finalOrderId = createData.orderId || orderRef.id;
    const finalToken = createData.token || token;

    if (shopId) {
      fetch(`/api/shops/${encodeURIComponent(shopId)}/enforce-order-retention`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ latestOrderId: finalOrderId }),
      }).catch(() => {});
    }
    try {
      localStorage.setItem('lastOrderId', finalOrderId);
    } catch {}

    return {
      orderId: finalOrderId,
      token: finalToken,
      price: Number(createData.price ?? state.price),
      isDemoFree: Boolean(createData.isDemoFree),
      payment: createData.payment || null,
    };
  };

  const handleTestModePrintNow = async () => {
    if (printerChecking) {
      setError('Checking shop printer status. Please wait a moment...');
      return;
    }
    if (!printerReadiness.ready) {
      setError(printerReadiness.message);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setStatusText('Uploading files...');
      const { orderId, token, isDemoFree } = await createOrderAndUpload(true);

      if (!isDemoFree) {
        throw new Error('Free demo mode has expired for this shop. Please complete payment to print.');
      }

      setStatusText('Sending to printer...');
      const dispatchResult = await dispatchOrderToConnectedPrinter({
        shopId: shopId || '',
        orderId,
        orderToken: token,
        files: state.uploadFiles.map((uf) => ({
          file: uf.file,
          fileName: uf.fileName,
          fileType: uf.fileType || uf.file?.type,
          settings: uf.settings,
        })),
        primarySettings: state.uploadFiles[0]?.settings,
      });

      if (dispatchResult.ok) {
        if (dispatchResult.needsAgentUpdate) {
          toast(dispatchResult.message, { duration: 7000 });
        } else {
          toast.success(dispatchResult.message);
        }
      } else {
        // Allow ShopDashboard backup auto-print to pick it up if customer-side dispatch failed
        await updateDoc(doc(db, 'orders', orderId), { printJobDispatched: false }).catch(() => {});
        toast(dispatchResult.message);
      }

      navigate(`/track/${orderId}`, {
        state: { dispatchResult },
      });
    } catch (e: any) {
      console.error('Print order error:', e);
      setError(e?.message || 'Could not submit print order. Please try again.');
      setLoading(false);
      setStatusText('');
    }
  };

  const handleRazorpayPayment = async () => {
    if (printerChecking) {
      setError('Checking shop printer status. Please wait a moment...');
      return;
    }
    if (!printerReadiness.ready) {
      setError(printerReadiness.message);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      let orderId: string;
      let token: string;
      let paymentData: {
        orderId: string;
        amount: number;
        currency?: string;
        keyId: string;
        shopName?: string;
      } | null = null;

      if (createdOrderRef.current) {
        // Instant retry path: reuse uploaded order and only refresh payment session
        orderId = createdOrderRef.current.orderId;
        token = createdOrderRef.current.token;
        setStatusText('Opening payment...');
      } else {
        setStatusText('Preparing payment...');
        const created = await createOrderAndUpload(false, true);
        orderId = created.orderId;
        token = created.token;
        paymentData = created.payment;
        createdOrderRef.current = {
          orderId,
          token,
          price: created.price,
        };
      }

      if (!paymentData) {
        const res = await fetch(`/api/orders/${orderId}/create-payment`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orderId }),
        });
        const data = await parseResponseJson(res, 'Payment initiation failed');
        if (!res.ok || !data.success) {
          throw new Error(data.error || 'Failed to start payment');
        }
        paymentData = data;
      }

      const checkoutResult = await openRazorpayModal({
        key: paymentData.keyId,
        amount: paymentData.amount,
        currency: paymentData.currency || 'INR',
        name: paymentData.shopName || shop?.name || 'EaziPrints',
        description: `Print Order (₹${state.price.toFixed(2)})`,
        order_id: paymentData.orderId,
        notes: { orderId, shopId: shopId || '' },
        theme: { color: '#4f46e5' },
        handler: async (response) => {
          try {
            setStatusText('Verifying payment...');
            const verifyRes = await fetch(`/api/orders/${orderId}/verify-payment`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                orderId,
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              }),
            });
            const verifyData = await parseResponseJson(verifyRes, 'Payment verification failed');
            if (!verifyRes.ok || !verifyData.success) {
              throw new Error(verifyData.error || 'Payment verification failed');
            }
            createdOrderRef.current = null;
            setStatusText('Sending to printer...');
            const dispatchResult = await dispatchOrderToConnectedPrinter({
              shopId: shopId || '',
              orderId,
              orderToken: token,
              files: state.uploadFiles.map((uf) => ({
                file: uf.file,
                fileName: uf.fileName,
                fileType: uf.fileType || uf.file?.type,
                settings: uf.settings,
              })),
              primarySettings: state.uploadFiles[0]?.settings,
            });
            if (!dispatchResult.ok) {
              await updateDoc(doc(db, 'orders', orderId), { printJobDispatched: false }).catch(() => {});
            }
            unlockPageScroll(true);
            toast.success('Payment verified! Printing now.');
            navigate(`/track/${orderId}`, { state: { dispatchResult } });
          } catch (handlerErr: any) {
            console.error('Payment verification/dispatch error:', handlerErr);
            unlockPageScroll(true);
            setError(handlerErr?.message || 'Payment verification failed. If money was debited, check order status or contact the shop.');
            setLoading(false);
            setStatusText('');
          }
        },
        onPaymentFailed: (failErr) => {
          unlockPageScroll(true);
          setError(failErr?.description || 'Payment failed or was declined. Please try again.');
          setLoading(false);
          setStatusText('');
        },
        modal: {
          ondismiss: () => {
            unlockPageScroll(true);
            setLoading(false);
            setStatusText('');
          },
        },
      });
      if (!checkoutResult.success) {
        throw new Error(checkoutResult.error || 'Could not open checkout');
      }
    } catch (e: any) {
      unlockPageScroll(true);
      setError(e?.message || 'Payment failed');
      setLoading(false);
      setStatusText('');
    }
  };

  const openPreview = (uf: ReviewFile) => {
    setPreviewSource({
      file: uf.file,
      fileUrl: uf.fileUrl,
      fileName: uf.fileName || uf.file?.name || 'Document',
      fileType: uf.fileType || uf.file?.type,
      settings: uf.settings,
    });
  };

  return (
    <div className="max-w-3xl mx-auto pb-12 space-y-5">
      <FilePreviewModal
        source={previewSource}
        onClose={() => setPreviewSource(null)}
      />
      <button
        type="button"
        onClick={() => {
          unlockPageScroll(true);
          navigate(`/shop/${shopId}/upload`, {
            state: { uploadFiles: state.uploadFiles, shop },
          });
        }}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 transition cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to files</span>
      </button>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="px-6 py-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Confirm &amp; Print</h1>
            {shop?.name && (
              <p className="text-xs text-slate-500 mt-0.5 notranslate" translate="no">
                {shop.name}
              </p>
            )}
          </div>
          {isFreeDemoActive && (
            <span className="text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-lg tabular-nums">
              {demoRemainingMs > 0
                ? `Free Demo Mode · ${formatDemoCountdown(demoRemainingMs)} left`
                : 'Test Mode · Payment Disabled'}
            </span>
          )}
        </div>

        <div className="p-6 space-y-6">
          {!printerChecking && !printerReadiness.ready && (
            <div className="p-4 bg-amber-50 border border-amber-300 rounded-xl flex items-start gap-3 text-sm text-amber-950">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-bold text-amber-900">
                  {printerReadiness.statusLabel} — Payments &amp; Printing Paused
                </p>
                <p className="text-xs text-amber-800 leading-relaxed">
                  {printerReadiness.message}
                </p>
                <p className="text-[11px] text-amber-700">
                  No payment will be collected until the shop&apos;s printer is ready again. This screen updates automatically.
                </p>
              </div>
            </div>
          )}

          {error && (
            <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl flex items-center gap-2.5 text-sm text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* File summary list */}
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
            {state.uploadFiles.map((uf, idx) => (
              <div
                key={idx}
                className="p-4 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0 mt-0.5">
                    <FileText className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {uf.fileName}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {uf.settings.color} · {uf.settings.orientation} · {uf.settings.sides}-sided ·{' '}
                      {uf.settings.copies} {uf.settings.copies === 1 ? 'copy' : 'copies'} · Pages:{' '}
                      {uf.settings.pages}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-sm font-semibold text-slate-700 tabular-nums mr-1">
                    ₹{uf.price.toFixed(2)}
                  </span>
                  <button
                    type="button"
                    onClick={() => openPreview(uf)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:bg-indigo-50 px-2.5 py-1.5 rounded-lg transition cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Preview</span>
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Total & Action */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 border-t border-slate-100">
            <div>
              <span className="text-xs text-slate-500 block">
                {isFreeDemoActive ? 'Demo Mode Total' : 'Total Payable'}
              </span>
              <div className="flex items-baseline gap-2 mt-0.5">
                {isFreeDemoActive ? (
                  <>
                    <span className="text-2xl font-bold text-slate-900 tabular-nums">₹0.00</span>
                    <span className="text-sm text-slate-400 line-through tabular-nums">
                      ₹{state.price.toFixed(2)}
                    </span>
                  </>
                ) : (
                  <span className="text-2xl font-bold text-slate-900 tabular-nums">
                    ₹{state.price.toFixed(2)}
                  </span>
                )}
              </div>
            </div>

            {isFreeDemoActive ? (
              <button
                type="button"
                onClick={handleTestModePrintNow}
                disabled={loading || printerChecking || !printerReadiness.ready}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:scale-[0.99] text-white text-sm font-semibold transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{statusText || 'Printing...'}</span>
                  </>
                ) : printerChecking ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Checking Printer...</span>
                  </>
                ) : !printerReadiness.ready ? (
                  <>
                    <AlertTriangle className="w-4 h-4" />
                    <span>Paused ({printerReadiness.statusLabel})</span>
                  </>
                ) : (
                  <>
                    <Printer className="w-4 h-4" />
                    <span>Print Now (Free Demo)</span>
                  </>
                )}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleRazorpayPayment}
                disabled={loading || printerChecking || !printerReadiness.ready}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{statusText || 'Processing...'}</span>
                  </>
                ) : printerChecking ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Checking Printer...</span>
                  </>
                ) : !printerReadiness.ready ? (
                  <>
                    <AlertTriangle className="w-4 h-4" />
                    <span>Payments Paused ({printerReadiness.statusLabel})</span>
                  </>
                ) : (
                  <>
                    <CreditCard className="w-4 h-4" />
                    <span>Pay ₹{state.price.toFixed(2)} &amp; Print</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
