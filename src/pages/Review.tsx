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
  Banknote,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { auth, db } from '../firebase';
import { PaymentCollectionMode, PrintSettings, Shop, StagedPrintGroup } from '../types';
import { getShopPaymentCollectionMode } from '../utils/pricingAdjustment';
import { parseResponseJson } from '../utils/api';
import {
  loadRazorpayScript,
  openRazorpayModal,
  openRazorpayHostedCheckout,
  isRestrictedMobileBrowser,
  unlockPageScroll,
} from '../utils/razorpay';
import { getRelayDocId } from '../utils/printerConnectorScripts';
import {
  TESTING_SKIP_PAYMENT,
  dispatchOrderToConnectedPrinter,
  stageOrderPrintPages,
  getTestDemoRemainingMs,
  formatDemoCountdown,
  evaluateRelayPrinterReadiness,
  PrinterReadinessState,
} from '../utils/printDispatch';
import {
  savePendingPayment,
  getPendingPayment,
  clearPendingPayment,
  syncAndRecoverOrderPayment,
  PendingPaymentRecord,
} from '../utils/pendingPayment';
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
    paymentCollectionMode?: PaymentCollectionMode;
    feeLabel?: string;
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
  // Reuse already-prewarmed / created order so Pay click opens Razorpay in ~0ms (instant!)
  const createdOrderRef = useRef<{
    orderId: string;
    token: string;
    price: number;
    payment?: {
      orderId: string;
      amount: number;
      currency?: string;
      keyId: string;
      shopName?: string;
    } | null;
  } | null>(null);
  const prewarmPromiseRef = useRef<Promise<{
    orderId: string;
    token: string;
    price: number;
    payment: {
      orderId: string;
      amount: number;
      currency?: string;
      keyId: string;
      shopName?: string;
    } | null;
  }> | null>(null);
  const stagingPromiseRef = useRef<Promise<{
    stagedPageDocIds: string[];
    stagedCopiesForDriver: number;
    stagedPrintGroups: StagedPrintGroup[];
  }> | null>(null);
  const assetsPromiseRef = useRef<Promise<void> | null>(null);
  const activePaymentOrderRef = useRef<{ orderId: string; token: string } | null>(null);
  const paymentHandledRef = useRef<boolean>(false);

  const [pendingRecovery, setPendingRecovery] = useState<PendingPaymentRecord | null>(() =>
    getPendingPayment(shopId)
  );
  const [checkingRecovery, setCheckingRecovery] = useState<boolean>(false);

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

  // Auto-recover payment when returning from a mobile UPI app (GPay / PhonePe / Paytm)
  useEffect(() => {
    let cancelled = false;

    const checkActiveOrPending = async (targetOrderId: string) => {
      if (cancelled || paymentHandledRef.current) return false;
      const sync = await syncAndRecoverOrderPayment(targetOrderId, shopId);
      if (!cancelled && sync.paid && !paymentHandledRef.current) {
        paymentHandledRef.current = true;
        activePaymentOrderRef.current = null;
        createdOrderRef.current = null;
        setPendingRecovery(null);
        unlockPageScroll(true);
        toast.success('Payment confirmed! Printing now.');
        navigate(`/track/${targetOrderId}`, {
          replace: true,
          state: { dispatchResult: sync.dispatchResult },
        });
        return true;
      }
      return false;
    };

    // Case 1: Page reloaded after UPI app switch and React Router state was lost
    const hasFiles = Boolean(state && state.uploadFiles && state.uploadFiles.length > 0);
    if (!hasFiles && pendingRecovery?.orderId) {
      setCheckingRecovery(true);
      const runRetries = async () => {
        const delays = [0, 2000, 3000];
        for (const ms of delays) {
          if (cancelled || paymentHandledRef.current) return;
          if (ms > 0) await new Promise((r) => setTimeout(r, ms));
          const recovered = await checkActiveOrPending(pendingRecovery.orderId);
          if (recovered) return;
        }
        if (!cancelled) setCheckingRecovery(false);
      };
      void runRetries();
    }

    // Case 2: User returned from UPI app while Review page stayed open
    const handleReturnFromUpiApp = () => {
      if (document.visibilityState === 'hidden') return;
      const targetId = activePaymentOrderRef.current?.orderId || pendingRecovery?.orderId;
      if (!targetId || paymentHandledRef.current) return;
      window.setTimeout(() => {
        void checkActiveOrPending(targetId);
      }, 1200);
    };

    document.addEventListener('visibilitychange', handleReturnFromUpiApp);
    window.addEventListener('focus', handleReturnFromUpiApp);
    window.addEventListener('pageshow', handleReturnFromUpiApp);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleReturnFromUpiApp);
      window.removeEventListener('focus', handleReturnFromUpiApp);
      window.removeEventListener('pageshow', handleReturnFromUpiApp);
    };
  }, [shopId, pendingRecovery?.orderId, state, navigate]);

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
  const effectivePaymentMode: PaymentCollectionMode =
    shop ? getShopPaymentCollectionMode(shop) : state?.paymentCollectionMode || 'automatic_pg';
  const isDirectHandover = !isFreeDemoActive && effectivePaymentMode === 'direct_handover';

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
      : evaluateRelayPrinterReadiness(relayData, nowTick, shop?.printers);

  // Instant Checkout Pre-Warmer:
  // As soon as the Review screen opens with a ready printer, silently pre-create the Razorpay
  // payment order (~350ms) AND render/stage the 300-DPI print pages in the background.
  // When the user taps "Pay via UPI & Print", Razorpay opens IMMEDIATELY (0ms wait!).
  const ensurePrewarmedPaymentSession = () => {
    if (createdOrderRef.current?.payment) {
      return Promise.resolve({
        orderId: createdOrderRef.current.orderId,
        token: createdOrderRef.current.token,
        price: createdOrderRef.current.price,
        payment: createdOrderRef.current.payment,
      });
    }
    if (prewarmPromiseRef.current) return prewarmPromiseRef.current;

    const uploadFiles = state?.uploadFiles || [];
    const token = Math.random().toString(36).substring(2, 8).toUpperCase();
    const customerId =
      auth.currentUser?.uid || 'guest_' + Math.random().toString(36).substring(2, 9);
    const orderRef = doc(collection(db, 'orders'));

    // 1. FAST CRITICAL PATH: Create Firestore order + Razorpay order in ONE quick call (no file upload/canvas wait!)
    const lightFiles = uploadFiles.map((uf) => {
      const inferredType =
        uf.fileType ||
        uf.file?.type ||
        (uf.fileName?.toLowerCase().endsWith('.png')
          ? 'image/png'
          : uf.fileName?.toLowerCase().endsWith('.jpg') || uf.fileName?.toLowerCase().endsWith('.jpeg')
          ? 'image/jpeg'
          : 'application/pdf');
      return {
        fileName: uf.fileName || uf.file?.name || 'Document.pdf',
        fileType: inferredType,
        fileUrl: uf.fileUrl || '',
        filePath: uf.filePath || '',
        pageCount: Number(uf.pagesCount) || 1,
        previewPages: [] as string[],
        settings: uf.settings ? sanitizeForFirestore(uf.settings) : {},
      };
    });

    const payload = sanitizeForFirestore({
      id: orderRef.id,
      customerId,
      ...(auth.currentUser?.email ? { customerEmail: auth.currentUser.email } : {}),
      shopId: shopId || '',
      token,
      requestDemoMode: false,
      files: lightFiles,
      settings: uploadFiles[0]?.settings ? sanitizeForFirestore(uploadFiles[0].settings) : {},
    });

    const createPromise = (async () => {
      const createRes = await fetch('/api/orders/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderData: payload, initiatePayment: !isDirectHandover }),
      });
      const createData = await parseResponseJson(createRes, 'Could not create print order');
      if (!createRes.ok || !createData.success) {
        prewarmPromiseRef.current = null;
        throw new Error(createData.error || 'Could not create print order');
      }

      const finalOrderId = createData.orderId || orderRef.id;
      const finalToken = createData.token || token;
      const finalPrice = Number(createData.price ?? state?.price ?? 0);
      const payment = createData.payment || null;

      createdOrderRef.current = {
        orderId: finalOrderId,
        token: finalToken,
        price: finalPrice,
        payment,
      };
      try {
        localStorage.setItem('lastOrderId', finalOrderId);
      } catch {}

      if (shopId) {
        fetch(`/api/shops/${encodeURIComponent(shopId)}/enforce-order-retention`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ latestOrderId: finalOrderId }),
        }).catch(() => {});
      }

      return { orderId: finalOrderId, token: finalToken, price: finalPrice, payment };
    })();

    prewarmPromiseRef.current = createPromise;

    // 2. NON-BLOCKING BACKGROUND PIPELINE A: Stage full 300-DPI print pages into Firestore
    // Runs silently while the customer reviews & enters their UPI PIN — NEVER delays Razorpay opening!
    if (shopId && shopId !== 'demo-local-shop' && uploadFiles.length > 0 && !stagingPromiseRef.current) {
      stagingPromiseRef.current = (async () => {
        try {
          const staged = await stageOrderPrintPages({
            shopId,
            orderId: orderRef.id,
            files: uploadFiles.map((uf) => ({
              file: uf.file,
              fileName: uf.fileName,
              fileType: uf.fileType || uf.file?.type,
              settings: uf.settings,
            })),
            primarySettings: uploadFiles[0]?.settings,
          });
          // Ensure order doc exists before attaching stagedPageDocIds & stagedPrintGroups
          const created = await createPromise.catch(() => null);
          if (created && (staged.stagedPageDocIds.length > 0 || staged.stagedPrintGroups.length > 0)) {
            await updateDoc(doc(db, 'orders', created.orderId), {
              stagedPageDocIds: staged.stagedPageDocIds,
              stagedCopiesForDriver: staged.stagedCopiesForDriver,
              stagedPrintGroups: staged.stagedPrintGroups,
              updatedAt: Date.now(),
            }).catch(() => {});
          }
          return staged;
        } catch {
          return {
            stagedPageDocIds: [] as string[],
            stagedCopiesForDriver: 1,
            stagedPrintGroups: [] as StagedPrintGroup[],
          };
        }
      })();
    }

    // 3. NON-BLOCKING BACKGROUND PIPELINE B: Generate Shop Dashboard previews + upload original files
    // Ensures Shop Dashboard ALWAYS shows crisp thumbnails/previews AND can print each file separately!
    if (uploadFiles.length > 0 && !assetsPromiseRef.current) {
      assetsPromiseRef.current = (async () => {
        try {
          const maxPreviewCharsPerFile = Math.max(
            45_000,
            Math.floor(480_000 / Math.max(1, uploadFiles.length))
          );

          // Step B1: Fast compact thumbnails (~150ms) so previews appear immediately in Shop Dashboard
          const previewsList = await Promise.all(
            uploadFiles.map((uf) =>
              uf.file
                ? generateCompactPreviewPages(uf.file, 1)
                    .then((raw) => raw.filter((p) => p.length <= maxPreviewCharsPerFile))
                    .catch(() => [] as string[])
                : Promise.resolve([] as string[])
            )
          );

          const buildFilesArray = (
            uploads?: Array<{ url: string; path: string }>
          ) =>
            uploadFiles.map((uf, idx) => {
              const base = lightFiles[idx];
              return sanitizeForFirestore({
                ...base,
                fileUrl: uploads?.[idx]?.url || base.fileUrl || '',
                filePath: uploads?.[idx]?.path || base.filePath || '',
                previewPages: previewsList[idx] || [],
                price: Number(uf.price || 0),
                shopPrice: Number(uf.shopPrice ?? uf.price ?? 0),
              });
            });

          const created = await createPromise.catch(() => null);
          if (!created) return;

          if (previewsList.some((arr) => arr.length > 0)) {
            await updateDoc(doc(db, 'orders', created.orderId), {
              files: buildFilesArray(),
              updatedAt: Date.now(),
            }).catch(() => {});
          }

          // Step B2: Upload full original files to server for high-res Dashboard Preview, PDF compile & Per-File Print
          const uploadResults = await Promise.all(
            uploadFiles.map(async (uf) => {
              if (!uf.file) return { url: uf.fileUrl || '', path: uf.filePath || '' };
              try {
                const formData = new FormData();
                formData.append('file', uf.file);
                formData.append('orderId', created.orderId);
                formData.append('shopId', shopId || '');
                formData.append('purpose', 'print_order');
                const apiRes = await fetch('/api/upload', {
                  method: 'POST',
                  body: formData,
                  signal: AbortSignal.timeout(12000),
                });
                const apiData = await parseResponseJson(apiRes, `Upload failed for ${uf.fileName}`);
                return {
                  url: apiData.url || '',
                  path: apiData.path || '',
                };
              } catch {
                return { url: uf.fileUrl || '', path: uf.filePath || '' };
              }
            })
          );

          if (uploadResults.some((r) => Boolean(r.url))) {
            await updateDoc(doc(db, 'orders', created.orderId), {
              files: buildFilesArray(uploadResults),
              updatedAt: Date.now(),
            }).catch(() => {});
          }
        } catch {}
      })();
    }

    return createPromise;
  };

  useEffect(() => {
    if (
      !state ||
      !state.uploadFiles ||
      state.uploadFiles.length === 0 ||
      isFreeDemoActive ||
      isDirectHandover ||
      printerChecking ||
      !printerReadiness.ready ||
      !shopId ||
      shopId === 'demo-local-shop'
    ) {
      return;
    }
    if (!createdOrderRef.current && !prewarmPromiseRef.current) {
      void ensurePrewarmedPaymentSession().catch(() => {
        // Silently allow user click to retry and surface any real error
        prewarmPromiseRef.current = null;
      });
    }
  }, [shopId, isFreeDemoActive, isDirectHandover, printerChecking, printerReadiness.ready, state]);

  if (!state || !state.uploadFiles || state.uploadFiles.length === 0) {
    const handleManualVerifyRecovery = async () => {
      if (!pendingRecovery?.orderId) return;
      setCheckingRecovery(true);
      const sync = await syncAndRecoverOrderPayment(pendingRecovery.orderId, shopId);
      if (sync.paid) {
        paymentHandledRef.current = true;
        setPendingRecovery(null);
        unlockPageScroll(true);
        toast.success('Payment confirmed! Printing now.');
        navigate(`/track/${pendingRecovery.orderId}`, {
          replace: true,
          state: { dispatchResult: sync.dispatchResult },
        });
        return;
      }
      setCheckingRecovery(false);
      toast('Payment not confirmed by UPI yet. If money was debited, wait a few seconds and tap again.');
    };

    if (pendingRecovery) {
      return (
        <div className="max-w-md mx-auto mt-12 p-8 bg-white rounded-2xl border border-indigo-200 text-center space-y-4">
          {checkingRecovery ? (
            <>
              <Loader2 className="w-8 h-8 animate-spin text-indigo-600 mx-auto" />
              <h2 className="text-base font-bold text-slate-900">Verifying your UPI payment...</h2>
              <p className="text-xs text-slate-500">
                Checking order <span className="font-mono font-semibold">#{pendingRecovery.token}</span> (₹{pendingRecovery.price.toFixed(2)}). Your print will start automatically as soon as UPI confirms.
              </p>
            </>
          ) : (
            <>
              <h2 className="text-base font-bold text-slate-900">Did you just complete UPI payment?</h2>
              <p className="text-xs text-slate-500">
                Order <span className="font-mono font-semibold">#{pendingRecovery.token}</span> · ₹{pendingRecovery.price.toFixed(2)}
              </p>
              <div className="flex flex-col gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={handleManualVerifyRecovery}
                  className="w-full px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-semibold transition cursor-pointer"
                >
                  Verify Payment &amp; Print Now
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearPendingPayment(pendingRecovery.orderId);
                    setPendingRecovery(null);
                    navigate(shopId ? `/shop/${shopId}/upload` : '/');
                  }}
                  className="w-full px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-sm font-semibold transition cursor-pointer"
                >
                  Start New Upload
                </button>
              </div>
            </>
          )}
        </div>
      );
    }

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

    // Pre-stage crisp 300-DPI printable pages in Firestore for BOTH Real Paid AND Free Demo orders
    // so there is ZERO quality or dispatch difference between Demo and Real prints!
    const stagePromise =
      shopId && shopId !== 'demo-local-shop'
        ? stageOrderPrintPages({
            shopId,
            orderId: orderRef.id,
            files: state.uploadFiles.map((uf) => ({
              file: uf.file,
              fileName: uf.fileName,
              fileType: uf.fileType || uf.file?.type,
              settings: uf.settings,
            })),
            primarySettings: state.uploadFiles[0]?.settings,
          })
        : Promise.resolve({
            stagedPageDocIds: [] as string[],
            stagedCopiesForDriver: 1,
            stagedPrintGroups: [] as StagedPrintGroup[],
          });

    // Upload files and generate lightweight preview thumbnails IN PARALLEL for fast checkout
    const uploadedFilesPromise = Promise.all(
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
          uf.file
            ? (async () => {
                try {
                  const formData = new FormData();
                  formData.append('file', uf.file);
                  formData.append('orderId', orderRef.id);
                  formData.append('shopId', shopId || '');
                  formData.append('purpose', 'print_order');
                  const apiRes = await fetch('/api/upload', {
                    method: 'POST',
                    body: formData,
                    signal: AbortSignal.timeout(12000),
                  });
                  const apiData = await parseResponseJson(apiRes, `Upload failed for ${uf.fileName}`);
                  return {
                    url: apiData.url || '',
                    path: apiData.path || '',
                  };
                } catch (uploadErr) {
                  console.warn('File upload fallback:', uploadErr);
                  return { url: uf.fileUrl || '', path: uf.filePath || '' };
                }
              })()
            : Promise.resolve({ url: uf.fileUrl || '', path: uf.filePath || '' });

        const maxPreviewCharsPerFile = Math.max(
          45_000,
          Math.floor(480_000 / Math.max(1, state.uploadFiles.length))
        );
        const previewPromise = uf.file
          ? generateCompactPreviewPages(uf.file, 1)
              .then((raw) => raw.filter((p) => p.length <= maxPreviewCharsPerFile))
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

    const [uploadedFiles, stagedResult] = await Promise.all([uploadedFilesPromise, stagePromise]);

    const payload = sanitizeForFirestore({
      id: orderRef.id,
      customerId,
      ...(auth.currentUser?.email ? { customerEmail: auth.currentUser.email } : {}),
      shopId: shopId || '',
      token,
      requestDemoMode,
      files: uploadedFiles,
      settings: state.uploadFiles[0]?.settings
        ? sanitizeForFirestore(state.uploadFiles[0].settings)
        : {},
      stagedPageDocIds: stagedResult.stagedPageDocIds,
      stagedCopiesForDriver: stagedResult.stagedCopiesForDriver,
      stagedPrintGroups: stagedResult.stagedPrintGroups,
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
      serverDispatched: Boolean(createData.serverDispatched),
      printerName: String(createData.printerName || ''),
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
      setStatusText('Preparing 300-DPI print pages...');
      const { orderId, token, isDemoFree, serverDispatched, printerName } =
        await createOrderAndUpload(true);

      if (!isDemoFree) {
        throw new Error('Free demo mode has expired for this shop. Please complete payment to print.');
      }

      let dispatchResult: any;
      if (serverDispatched) {
        dispatchResult = {
          ok: true,
          channel: 'cloud',
          printerName: printerName || 'Shop Printer',
          pageCount: state.uploadFiles.length,
          agentOnline: true,
          message: `Sent to ${printerName || 'Shop Printer'}`,
        };
        toast.success(dispatchResult.message);
      } else {
        setStatusText('Sending to printer...');
        dispatchResult = await dispatchOrderToConnectedPrinter({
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
          await updateDoc(doc(db, 'orders', orderId), { printJobDispatched: false }).catch(() => {});
          toast(dispatchResult.message);
        }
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

  const handleDirectHandoverOrder = async () => {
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
    setStatusText('Submitting order...');
    try {
      const prewarmed = await ensurePrewarmedPaymentSession();
      const orderId = prewarmed.orderId;

      if (stagingPromiseRef.current) {
        setStatusText('Preparing print pages...');
        await Promise.race([
          stagingPromiseRef.current,
          new Promise((r) => setTimeout(r, 4000)),
        ]);
      }

      const confirmRes = await fetch(`/api/orders/${encodeURIComponent(orderId)}/confirm-direct-handover`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const confirmData = await parseResponseJson(confirmRes, 'Could not confirm pay-at-shop order');
      if (!confirmRes.ok || !confirmData.success) {
        throw new Error(confirmData.error || 'Could not confirm pay-at-shop order');
      }

      clearPendingPayment(orderId);
      toast.success('Order placed! Pay directly at the shop counter to collect your prints.');
      navigate(`/track/${orderId}`, {
        state: { isDirectHandover: true },
      });
    } catch (e: any) {
      console.error('Direct handover order error:', e);
      setError(e?.message || 'Could not place your order. Please try again.');
      setLoading(false);
      setStatusText('');
    }
  };

  const handleRazorpayPayment = async (forceHostedRedirect = false) => {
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

      if (createdOrderRef.current?.payment) {
        // ZERO-WAIT FAST PATH: Order & Razorpay order_id were pre-warmed on page mount!
        orderId = createdOrderRef.current.orderId;
        token = createdOrderRef.current.token;
        paymentData = createdOrderRef.current.payment;
        setStatusText('Opening UPI...');
      } else {
        setStatusText('Opening UPI...');
        const prewarmed = await ensurePrewarmedPaymentSession();
        orderId = prewarmed.orderId;
        token = prewarmed.token;
        paymentData = prewarmed.payment;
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
        if (createdOrderRef.current) {
          createdOrderRef.current.payment = paymentData;
        }
      }

      // Persist pending payment BEFORE opening Razorpay so mobile UPI app switch / tab reload / Back press never loses the order
      paymentHandledRef.current = false;
      activePaymentOrderRef.current = { orderId, token };
      savePendingPayment({
        orderId,
        razorpayOrderId: paymentData.orderId,
        shopId: shopId || '',
        token,
        price: Number(createdOrderRef.current?.price ?? state.price),
      });

      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      const callbackUrl = origin ? `${origin}/api/orders/${encodeURIComponent(orderId)}/razorpay-callback` : undefined;
      const cancelUrl = origin && shopId ? `${origin}/shop/${encodeURIComponent(shopId)}/upload` : undefined;

      // If browser is a restricted WebView (Mi / Vivo / QR scanner) OR user explicitly tapped Direct Browser Checkout,
      // wait briefly for 300-DPI staging to finish before leaving the page for Razorpay Hosted Checkout.
      if ((forceHostedRedirect || isRestrictedMobileBrowser()) && callbackUrl) {
        if (stagingPromiseRef.current) {
          setStatusText('Preparing print & UPI...');
          await Promise.race([
            stagingPromiseRef.current,
            new Promise((r) => setTimeout(r, 3500)),
          ]);
        }
        const redirected = openRazorpayHostedCheckout({
          key: paymentData.keyId,
          order_id: paymentData.orderId,
          name: paymentData.shopName || shop?.name || 'EaziPrints',
          description: `Print Order (₹${state.price.toFixed(2)})`,
          callbackUrl,
          cancelUrl,
          notes: { orderId, shopId: shopId || '' },
          themeColor: '#4f46e5',
        });
        if (redirected) return;
      }

      const checkoutResult = await openRazorpayModal({
        key: paymentData.keyId,
        amount: paymentData.amount,
        currency: paymentData.currency || 'INR',
        name: paymentData.shopName || shop?.name || 'EaziPrints',
        description: `Print Order (₹${state.price.toFixed(2)})`,
        order_id: paymentData.orderId,
        upiOnly: true,
        callbackUrl,
        cancelUrl,
        notes: { orderId, shopId: shopId || '' },
        theme: { color: '#4f46e5' },
        handler: async (response) => {
          if (paymentHandledRef.current) return;
          paymentHandledRef.current = true;
          activePaymentOrderRef.current = null;
          try {
            setStatusText('Confirming payment...');
            // Ensure background 300-DPI page staging has attached stagedPageDocIds & stagedPrintGroups before server verifies & dispatches
            // (almost always already finished while user was entering UPI PIN -> 0ms wait!)
            if (stagingPromiseRef.current) {
              await Promise.race([
                stagingPromiseRef.current,
                new Promise((r) => setTimeout(r, 10000)),
              ]);
            }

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
            prewarmPromiseRef.current = null;
            stagingPromiseRef.current = null;
            assetsPromiseRef.current = null;
            clearPendingPayment(orderId);

            let dispatchResult: any;
            if (verifyData.serverDispatched) {
              dispatchResult = {
                ok: true,
                channel: 'cloud',
                printerName: verifyData.printerName || 'Shop Printer',
                pageCount: state.uploadFiles.length,
                agentOnline: true,
                message: `Sent to ${verifyData.printerName || 'Shop Printer'}`,
              };
            } else {
              setStatusText('Sending to printer...');
              dispatchResult = await dispatchOrderToConnectedPrinter({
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
            }
            unlockPageScroll(true);
            toast.success('Payment confirmed! Printing now.');
            navigate(`/track/${orderId}`, { state: { dispatchResult } });
          } catch (handlerErr: any) {
            console.error('Payment verification/dispatch error:', handlerErr);
            const recovered = await syncAndRecoverOrderPayment(orderId, shopId);
            if (recovered.paid) {
              createdOrderRef.current = null;
              prewarmPromiseRef.current = null;
              stagingPromiseRef.current = null;
              unlockPageScroll(true);
              toast.success('Payment verified! Printing now.');
              navigate(`/track/${orderId}`, { state: { dispatchResult: recovered.dispatchResult } });
              return;
            }
            paymentHandledRef.current = false;
            unlockPageScroll(true);
            setError(handlerErr?.message || 'Payment verification failed. If money was debited, check order status or contact the shop.');
            setLoading(false);
            setStatusText('');
          }
        },
        onPaymentFailed: async (failErr) => {
          unlockPageScroll(true);
          const recovered = await syncAndRecoverOrderPayment(orderId, shopId);
          if (recovered.paid && !paymentHandledRef.current) {
            paymentHandledRef.current = true;
            activePaymentOrderRef.current = null;
            createdOrderRef.current = null;
            prewarmPromiseRef.current = null;
            stagingPromiseRef.current = null;
            toast.success('Payment confirmed! Printing now.');
            navigate(`/track/${orderId}`, { state: { dispatchResult: recovered.dispatchResult } });
            return;
          }
          setError(failErr?.description || 'UPI payment failed or was declined. Please try again.');
          setLoading(false);
          setStatusText('');
        },
        modal: {
          ondismiss: async () => {
            unlockPageScroll(true);
            if (!paymentHandledRef.current) {
              setStatusText('Checking payment...');
              const recovered = await syncAndRecoverOrderPayment(orderId, shopId);
              if (recovered.paid && !paymentHandledRef.current) {
                paymentHandledRef.current = true;
                activePaymentOrderRef.current = null;
                createdOrderRef.current = null;
                prewarmPromiseRef.current = null;
                stagingPromiseRef.current = null;
                toast.success('Payment confirmed! Printing now.');
                navigate(`/track/${orderId}`, { state: { dispatchResult: recovered.dispatchResult } });
                return;
              }
            }
            setLoading(false);
            setStatusText('');
          },
        },
      });
      if (!checkoutResult.success) {
        activePaymentOrderRef.current = null;
        throw new Error(checkoutResult.error || 'Could not open checkout');
      }
    } catch (e: any) {
      activePaymentOrderRef.current = null;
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
                      {uf.settings.scaleOption === 'custom'
                        ? `Custom ${Math.round(uf.settings.customScalePercent || 100)}%`
                        : uf.settings.scaleOption === 'actual' || uf.settings.fitToPage === false
                        ? 'Actual Size'
                        : 'Fit to Page'}{' '}
                      · {uf.settings.copies} {uf.settings.copies === 1 ? 'copy' : 'copies'} · Pages:{' '}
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
                {isFreeDemoActive ? 'Demo Mode Total' : isDirectHandover ? 'Total Payable at Shop' : 'Total Payable'}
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
              {!isFreeDemoActive && (
                <p className="text-[11px] text-slate-500 mt-1">
                  {isDirectHandover
                    ? 'Incl. 3.5% fee (rounded)'
                    : 'Incl. 2.5% fee (rounded)'}
                </p>
              )}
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
            ) : isDirectHandover ? (
              <div className="w-full sm:w-auto flex flex-col items-stretch sm:items-end gap-1.5">
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 sm:max-w-xs text-left sm:text-right">
                  Pay directly at the shop counter — the shop will collect payment and hand over your prints.
                </p>
                <button
                  type="button"
                  onClick={handleDirectHandoverOrder}
                  disabled={loading || printerChecking || !printerReadiness.ready}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{statusText || 'Placing order...'}</span>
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
                      <Banknote className="w-4 h-4" />
                      <span>Confirm Order (Pay at Shop)</span>
                    </>
                  )}
                </button>
              </div>
            ) : (
              <div className="w-full sm:w-auto flex flex-col items-stretch sm:items-end gap-1.5">
                <button
                  type="button"
                  onClick={() => handleRazorpayPayment(false)}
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
                      <span>Pay ₹{state.price.toFixed(2)} via UPI &amp; Print</span>
                    </>
                  )}
                </button>
                {!loading && !printerChecking && printerReadiness.ready && (
                  <button
                    type="button"
                    onClick={() => handleRazorpayPayment(true)}
                    className="text-[11px] font-medium text-slate-500 hover:text-indigo-600 transition cursor-pointer text-center sm:text-right"
                  >
                    Payment popup blocked or browser unsupported? Open Direct Checkout
                  </button>
                )}
              </div>
            )}
          </div>

        </div>
      </div>
    </div>
  );
}
