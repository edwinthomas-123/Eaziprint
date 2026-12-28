import React, { useState, useEffect, useRef, useMemo, lazy, Suspense } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { doc, getDoc, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import { PrintSettings, Shop, getShopColorCapabilities } from '../types';
import {
  UploadCloud,
  File as FileIcon,
  ChevronRight,
  X,
  Loader2,
  Shield,
  Plus,
  Minus,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  LayoutGrid,
  Eye,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { getPdfPageCount, parsePageRange } from '../utils';
import { getRelayDocId } from '../utils/printerConnectorScripts';
import {
  TESTING_SKIP_PAYMENT,
  getTestDemoRemainingMs,
  formatDemoCountdown,
  evaluateRelayPrinterReadiness,
  PrinterReadinessState,
} from '../utils/printDispatch';
import {
  getPendingPayment,
  clearPendingPayment,
  syncAndRecoverOrderPayment,
  PendingPaymentRecord,
} from '../utils/pendingPayment';
import {
  applyPlatformPriceDistribution,
  getShopPaymentCollectionMode,
} from '../utils/pricingAdjustment';
import {
  PdfSheetPreview,
  FilePreviewModal,
  FilePreviewSource,
  isPdfFile,
} from '../components/FilePreviewModal';
import { PrintSettingsGrid } from '../components/PrintSettingsUI';

const IDCardPrintWorkflow = lazy(() =>
  import('../components/IDCardPrintWorkflow').then((m) => ({ default: m.IDCardPrintWorkflow }))
);
const CollagePrintWorkflow = lazy(() =>
  import('../components/CollagePrintWorkflow').then((m) => ({ default: m.CollagePrintWorkflow }))
);

export type UploadFile = {
  id: string;
  file: File;
  pagesCount: number;
  settings: PrintSettings;
  previewUrl?: string;
  isIdCard?: boolean;
  isCollage?: boolean;
};

export function Upload() {
  const { shopId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();

  const [shop, setShop] = useState<Shop | null>(() => {
    const passedShop = (location.state as any)?.shop as Shop | undefined;
    if (passedShop && passedShop.id === shopId) return passedShop;
    if (shopId && shopId !== 'demo-local-shop') {
      try {
        const cached = sessionStorage.getItem(`eaziprints_shop_${shopId}`);
        if (cached) return JSON.parse(cached) as Shop;
      } catch {}
    }
    return null;
  });
  const [loading, setLoading] = useState<boolean>(() => !shop);
  const [processingFiles, setProcessingFiles] = useState(false);
  const [activeTab, setActiveTab] = useState<'upload' | 'idcard' | 'collage'>('upload');
  const [copiesInputs, setCopiesInputs] = useState<Record<string, string>>({});
  const [expandedAdvancedIds, setExpandedAdvancedIds] = useState<Record<string, boolean>>({});
  const [showAddMoreMenu, setShowAddMoreMenu] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewSource, setPreviewSource] = useState<FilePreviewSource | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [relayData, setRelayData] = useState<any | null>(null);
  const [printerChecking, setPrinterChecking] = useState<boolean>(
    () => Boolean(shopId && shopId !== 'demo-local-shop')
  );
  const [pendingPayment, setPendingPayment] = useState<PendingPaymentRecord | null>(() =>
    getPendingPayment(shopId)
  );
  const [checkingPendingPayment, setCheckingPendingPayment] = useState<boolean>(false);

  // If the customer's mobile browser popped back to /upload after completing UPI payment,
  // automatically verify with Razorpay, print the staged pages, and redirect to Track!
  useEffect(() => {
    let cancelled = false;

    const verifyPending = async (showSpinner: boolean) => {
      const latest = getPendingPayment(shopId);
      if (!latest) {
        if (!cancelled) setPendingPayment(null);
        return;
      }
      if (!cancelled) setPendingPayment(latest);
      if (showSpinner && !cancelled) setCheckingPendingPayment(true);

      const delays = showSpinner ? [0, 2200] : [0];
      for (const ms of delays) {
        if (cancelled) return;
        if (ms > 0) await new Promise((r) => setTimeout(r, ms));
        const sync = await syncAndRecoverOrderPayment(latest.orderId, shopId);
        if (!cancelled && sync.paid) {
          setPendingPayment(null);
          setCheckingPendingPayment(false);
          toast.success('Payment confirmed! Printing your document now.');
          navigate(`/track/${latest.orderId}`, {
            replace: true,
            state: { dispatchResult: sync.dispatchResult },
          });
          return;
        }
      }
      if (!cancelled) setCheckingPendingPayment(false);
    };

    void verifyPending(true);

    const handleReturn = () => {
      if (document.visibilityState === 'hidden') return;
      void verifyPending(false);
    };
    document.addEventListener('visibilitychange', handleReturn);
    window.addEventListener('pageshow', handleReturn);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleReturn);
      window.removeEventListener('pageshow', handleReturn);
    };
  }, [shopId, navigate]);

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
      : evaluateRelayPrinterReadiness(relayData, nowTick, shop?.printers);

  const [uploadFiles, setUploadFiles] = useState<UploadFile[]>(() => {
    if (location.state && location.state.uploadFiles) {
      return location.state.uploadFiles.map((f: any) => {
        let previewUrl: string | undefined = f.previewUrl;
        if (!previewUrl && f.file && f.file.type.startsWith('image/')) {
          previewUrl = URL.createObjectURL(f.file);
        }
        return {
          id: Math.random().toString(36).substring(7),
          file: f.file,
          pagesCount: f.pagesCount,
          settings: {
            fitToPage: true,
            scaleOption: 'fit',
            ...f.settings,
          },
          previewUrl,
          isIdCard: f.isIdCard || f.settings?.isIdCard || false,
          isCollage: f.isCollage || f.settings?.isCollage || false,
        };
      });
    }
    return [];
  });

  const colorCapabilities = useMemo(() => getShopColorCapabilities(shop), [shop]);

  const clampColorToShop = (requested: 'Black & White' | 'Color'): 'Black & White' | 'Color' => {
    if (requested === 'Color' && !colorCapabilities.supportsColor && colorCapabilities.supportsBw) {
      return 'Black & White';
    }
    if (requested === 'Black & White' && !colorCapabilities.supportsBw && colorCapabilities.supportsColor) {
      return 'Color';
    }
    return requested;
  };

  const defaultSettings: PrintSettings = useMemo(
    () => ({
      color: colorCapabilities.supportsBw ? 'Black & White' : 'Color',
      paperSize: 'A4',
      paperType: 'Plain',
      orientation: 'Portrait',
      sides: 'Single',
      copies: 1,
      pages: 'All',
      fitToPage: true,
      scaleOption: 'fit',
    }),
    [colorCapabilities.supportsBw]
  );

  // Always keep uploaded files aligned with A4 Plain paper and the shop's printer color support
  useEffect(() => {
    setUploadFiles((prev) => {
      let changed = false;
      const next = prev.map((uf) => {
        const clampedColor = clampColorToShop(uf.settings.color);
        if (
          uf.settings.color !== clampedColor ||
          uf.settings.paperSize !== 'A4' ||
          uf.settings.paperType !== 'Plain'
        ) {
          changed = true;
          return {
            ...uf,
            settings: {
              ...uf.settings,
              color: clampedColor,
              paperSize: 'A4' as const,
              paperType: 'Plain' as const,
            },
          };
        }
        return uf;
      });
      return changed ? next : prev;
    });
  }, [colorCapabilities.supportsBw, colorCapabilities.supportsColor]);

  const filesRef = useRef<UploadFile[]>([]);
  const addMoreInputRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    filesRef.current = uploadFiles;
  }, [uploadFiles]);

  useEffect(() => {
    return () => {
      filesRef.current.forEach((f) => {
        if (f.previewUrl && !f.previewUrl.startsWith('data:')) {
          URL.revokeObjectURL(f.previewUrl);
        }
      });
    };
  }, []);

  useEffect(() => {
    async function loadShop() {
      if (!shopId) return;
      if (shopId === 'demo-local-shop') {
        setShop({
          id: 'demo-local-shop',
          name: 'Demo Print Shop',
          address: '123 Main Street',
          ownerId: 'demo',
          rating: 4.8,
          isOpen: true,
          pricing: {
            bwBase: 2,
            bwDoubleSide: 3,
            bwPage1: 5,
            bwPage2To15: 3,
            bwPage16Plus: 2,
            colorBase: 7,
            colorDoubleSide: 12,
            colorPage1: 10,
            colorPage2To15: 8,
            colorPage16Plus: 7,
          },
        });
        setLoading(false);
        return;
      }
      try {
        const docSnap = await getDoc(doc(db, 'shops', shopId));
        if (docSnap.exists()) {
          const loadedShop = { id: docSnap.id, ...docSnap.data() } as Shop;
          setShop(loadedShop);
          try {
            sessionStorage.setItem(`eaziprints_shop_${shopId}`, JSON.stringify(loadedShop));
          } catch {}
        } else {
          setError('Shop not found.');
        }
      } catch {
        if (!shop) setError('Could not load shop details.');
      } finally {
        setLoading(false);
      }
    }
    loadShop();
  }, [shopId]);

  const handleFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    if (!e.target.files) return;

    const selectedFiles = Array.from(e.target.files) as File[];
    const validFiles: File[] = [];
    const MAX_SIZE = 30 * 1024 * 1024;
    const allowedTypes = [
      'application/pdf',
      'image/jpeg',
      'image/png',
      'image/webp',
    ];

    const allowedExts = ['.pdf', '.jpg', '.jpeg', '.png', '.webp'];

    for (const file of selectedFiles) {
      const lowerName = file.name.toLowerCase();
      if (lowerName.endsWith('.doc') || lowerName.endsWith('.docx')) {
        setError(`"${file.name}" is a Word document. Please export or save it as a PDF first so your page layout prints accurately.`);
        continue;
      }
      const hasAllowedExt = allowedExts.some((ext) => lowerName.endsWith(ext));
      if (!allowedTypes.includes(file.type) && !hasAllowedExt) {
        setError(`Unsupported file: ${file.name}. Only PDF, JPG, PNG, and WEBP files can be printed.`);
        continue;
      }
      if (file.size > MAX_SIZE) {
        setError(`${file.name} is over 30 MB.`);
        continue;
      }
      if (file.size === 0) {
        setError(`${file.name} is empty.`);
        continue;
      }
      validFiles.push(file);
    }

    if (validFiles.length === 0) {
      e.target.value = '';
      return;
    }

    setProcessingFiles(true);
    const newUploads: UploadFile[] = await Promise.all(
      validFiles.map(async (file) => {
        const pagesCount = await getPdfPageCount(file);
        let previewUrl: string | undefined;
        if (file.type.startsWith('image/')) {
          previewUrl = URL.createObjectURL(file);
        }
        return {
          id: Math.random().toString(36).substring(7),
          file,
          pagesCount,
          settings: { ...defaultSettings },
          previewUrl,
        };
      })
    );
    const hadExistingFiles = filesRef.current.length > 0;
    setUploadFiles((prev) => [...prev, ...newUploads]);
    setProcessingFiles(false);
    e.target.value = '';
    if (hadExistingFiles && newUploads.length > 0) {
      toast.success(
        `Added ${newUploads.length} more ${newUploads.length === 1 ? 'document' : 'documents'}`
      );
    }
  };

  const removeFile = (id: string) => {
    setUploadFiles((prev) => {
      const target = prev.find((f) => f.id === id);
      if (target?.previewUrl && !target.previewUrl.startsWith('data:')) {
        URL.revokeObjectURL(target.previewUrl);
      }
      return prev.filter((f) => f.id !== id);
    });
    setCopiesInputs((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setExpandedAdvancedIds((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const updateFileSettings = (id: string, updates: Partial<PrintSettings>) => {
    setUploadFiles((prev) =>
      prev.map((f) => (f.id === id ? { ...f, settings: { ...f.settings, ...updates } } : f))
    );
  };

  const getCopiesDisplay = (fileId: string, currentCopies: number): string =>
    copiesInputs[fileId] !== undefined ? copiesInputs[fileId] : String(currentCopies || 1);

  const handleCopiesChange = (fileId: string, text: string) => {
    const clean = text.replace(/[^0-9]/g, '');
    setCopiesInputs((prev) => ({ ...prev, [fileId]: clean }));
    if (clean !== '') {
      const val = parseInt(clean, 10);
      if (!isNaN(val) && val >= 1) updateFileSettings(fileId, { copies: val });
    }
  };

  const handleCopiesBlur = (fileId: string, fallback = 1) => {
    const raw = copiesInputs[fileId];
    if (raw === undefined) return;
    const parsed = parseInt(raw, 10);
    const finalVal = isNaN(parsed) || parsed < 1 ? fallback : parsed;
    setCopiesInputs((prev) => ({ ...prev, [fileId]: String(finalVal) }));
    updateFileSettings(fileId, { copies: finalVal });
  };

  const stepCopies = (fileId: string, currentCopies: number, delta: number) => {
    const next = Math.max(1, currentCopies + delta);
    setCopiesInputs((prev) => ({ ...prev, [fileId]: String(next) }));
    updateFileSettings(fileId, { copies: next });
  };

  const getOddPages = (total: number) => {
    const odds: number[] = [];
    for (let i = 1; i <= Math.min(total, 50); i += 2) odds.push(i);
    return odds.join(', ');
  };

  const getEvenPages = (total: number) => {
    const evens: number[] = [];
    for (let i = 2; i <= Math.min(total, 50); i += 2) evens.push(i);
    return evens.length > 0 ? evens.join(', ') : '2';
  };

  const handleIDCardComplete = (
    file: File,
    previewUrl: string,
    settings: Partial<PrintSettings>
  ) => {
    const requestedColor = settings.color === 'Black & White' ? 'Black & White' : 'Color';
    setUploadFiles((prev) => [
      ...prev,
      {
        id: Math.random().toString(36).substring(7),
        file,
        pagesCount: 1,
        settings: {
          ...defaultSettings,
          isIdCard: true,
          ...settings,
          color: clampColorToShop(requestedColor),
          paperSize: 'A4',
          paperType: 'Plain',
        },
        previewUrl,
        isIdCard: true,
      },
    ]);
    setActiveTab('upload');
  };

  const handleCollageComplete = async (
    file: File,
    previewUrl: string,
    settings: Partial<PrintSettings>
  ) => {
    let pagesCount = 1;
    try {
      pagesCount = await getPdfPageCount(file);
    } catch {}
    const requestedColor = settings.color === 'Black & White' ? 'Black & White' : 'Color';
    setUploadFiles((prev) => [
      ...prev,
      {
        id: Math.random().toString(36).substring(7),
        file,
        pagesCount,
        settings: {
          ...defaultSettings,
          isCollage: true,
          ...settings,
          color: clampColorToShop(requestedColor),
          paperSize: 'A4',
          paperType: 'Plain',
        },
        previewUrl,
        isCollage: true,
      },
    ]);
    setActiveTab('upload');
  };

  const { rawFilePrices, priceDistribution } = useMemo(() => {
    if (!shop || uploadFiles.length === 0) {
      return {
        rawFilePrices: [] as number[],
        priceDistribution: applyPlatformPriceDistribution([]),
      };
    }

    const pricing = shop.pricing || {
      bwBase: 2,
      bwDoubleSide: 3,
      bwPage1: 5,
      bwPage2To15: 3,
      bwPage16Plus: 2,
      colorBase: 7,
      colorDoubleSide: 12,
      colorPage1: 10,
      colorPage2To15: 8,
      colorPage16Plus: 7,
    };

    let totalColorPages = 0;
    let totalBwPages = 0;
    const perFilePages = uploadFiles.map((uf) => {
      let pagesToPrint = uf.pagesCount;
      if (uf.settings.pages && uf.settings.pages.toLowerCase() !== 'all') {
        pagesToPrint = parsePageRange(uf.settings.pages, uf.pagesCount);
      }
      const weighted = pagesToPrint * uf.settings.copies;
      if (uf.settings.color === 'Color') totalColorPages += weighted;
      else totalBwPages += weighted;
      return pagesToPrint;
    });

    const raw = uploadFiles.map((uf, idx) => {
      const { settings } = uf;
      const pagesToPrint = perFilePages[idx];
      const isColor = settings.color === 'Color';
      const isDouble = settings.sides === 'Double';
      const totalMatchingPages = isColor ? totalColorPages : totalBwPages;

      let sheetPrice = 0;
      if (isColor) {
        const p1 = pricing.colorPage1 ?? pricing.colorBase ?? 10;
        const p2 = pricing.colorPage2To15 ?? pricing.colorBase ?? 8;
        const p16 = pricing.colorPage16Plus ?? pricing.colorBase ?? 7;
        const base = totalMatchingPages === 1 ? p1 : totalMatchingPages <= 15 ? p2 : p16;
        sheetPrice = isDouble ? pricing.colorDoubleSide || base * 1.5 : base;
      } else {
        const p1 = pricing.bwPage1 ?? pricing.bwBase ?? 5;
        const p2 = pricing.bwPage2To15 ?? pricing.bwBase ?? 3;
        const p16 = pricing.bwPage16Plus ?? pricing.bwBase ?? 2;
        const base = totalMatchingPages === 1 ? p1 : totalMatchingPages <= 15 ? p2 : p16;
        sheetPrice = isDouble ? pricing.bwDoubleSide || base * 1.5 : base;
      }

      const sheets = isDouble ? Math.ceil(pagesToPrint / 2) : pagesToPrint;
      return sheetPrice * sheets * settings.copies;
    });

    const paymentCollectionMode = getShopPaymentCollectionMode(shop);
    return {
      rawFilePrices: raw,
      priceDistribution: applyPlatformPriceDistribution(raw, {
        waivePlatformFee: false,
        paymentCollectionMode,
      }),
    };
  }, [shop, uploadFiles]);

  const handleContinue = () => {
    if (uploadFiles.length === 0) return;
    if (!printerChecking && !printerReadiness.ready) {
      setError(printerReadiness.message);
      return;
    }
    setError(null);

    const filesForReview = uploadFiles.map((uf, idx) => ({
      file: uf.file,
      fileName: uf.file.name,
      fileSize: uf.file.size,
      fileType: uf.file.type || 'application/octet-stream',
      pagesCount: uf.pagesCount,
      settings: {
        ...uf.settings,
        color: clampColorToShop(uf.settings.color),
        paperSize: 'A4' as const,
        paperType: 'Plain' as const,
      },
      price: priceDistribution.adjustedFilePrices[idx] ?? rawFilePrices[idx] ?? 0,
      shopPrice: priceDistribution.rawFilePrices[idx] ?? rawFilePrices[idx] ?? 0,
      fileUrl: '',
      filePath: '',
      isIdCard: uf.isIdCard,
    }));

    navigate(`/shop/${shopId}/review`, {
      state: {
        uploadFiles: filesForReview,
        shop,
        price: priceDistribution.customerTotal,
        shopNetAmount: priceDistribution.shopNetTotal,
        platformFeeAmount: priceDistribution.platformFee,
        paymentCollectionMode: priceDistribution.paymentCollectionMode,
        feeLabel: priceDistribution.feeLabel,
      },
    });
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center p-16">
        <Loader2 className="animate-spin text-indigo-600 w-8 h-8" />
      </div>
    );
  }

  if (!shop) {
    return (
      <div className="max-w-md mx-auto mt-12 p-8 bg-white rounded-2xl border border-slate-200 text-center space-y-4">
        <h2 className="text-lg font-bold text-slate-900">Shop Not Found</h2>
        <p className="text-slate-500 text-sm">{error || 'Please check the QR code or shop link.'}</p>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-semibold transition cursor-pointer"
        >
          Go Home
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-16">
      <FilePreviewModal
        source={previewSource}
        onClose={() => setPreviewSource(null)}
      />
      {/* Shop Header + Single Mode Selector */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 notranslate" translate="no">
            {shop.name}
          </h1>
          {shop.address && (
            <p className="text-xs text-slate-500 mt-0.5">{shop.address}</p>
          )}
        </div>

        <div className="flex items-center p-1 bg-slate-100 rounded-xl gap-1 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setActiveTab('upload')}
            className={`flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
              activeTab === 'upload'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileIcon className="w-3.5 h-3.5" />
            <span>Documents</span>
            {uploadFiles.length > 0 && (
              <span className="ml-0.5 text-[11px] font-bold text-indigo-600">
                ({uploadFiles.length})
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('idcard')}
            className={`flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
              activeTab === 'idcard'
                ? 'bg-white text-indigo-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            <span>ID Card</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('collage')}
            className={`flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
              activeTab === 'collage'
                ? 'bg-white text-indigo-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>Collage</span>
          </button>
        </div>
      </div>

      {pendingPayment && (
        <div className="bg-indigo-50 border border-indigo-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            {checkingPendingPayment ? (
              <Loader2 className="w-5 h-5 text-indigo-600 animate-spin shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
            )}
            <div className="space-y-0.5">
              <p className="text-sm font-bold text-indigo-950">
                {checkingPendingPayment
                  ? 'Checking your recent UPI payment...'
                  : `Just paid ₹${pendingPayment.price.toFixed(2)} for Order #${pendingPayment.token}?`}
              </p>
              <p className="text-xs text-indigo-800">
                {checkingPendingPayment
                  ? 'Your print will start automatically as soon as payment confirms.'
                  : 'Tap Verify & Print to confirm your UPI payment and start printing immediately.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={checkingPendingPayment}
              onClick={async () => {
                setCheckingPendingPayment(true);
                const sync = await syncAndRecoverOrderPayment(pendingPayment.orderId, shopId);
                if (sync.paid) {
                  setPendingPayment(null);
                  toast.success('Payment confirmed! Printing now.');
                  navigate(`/track/${pendingPayment.orderId}`, {
                    replace: true,
                    state: { dispatchResult: sync.dispatchResult },
                  });
                } else {
                  setCheckingPendingPayment(false);
                  toast('Payment not received by Razorpay yet. Wait a few seconds and tap again if debited.');
                }
              }}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition cursor-pointer disabled:opacity-60"
            >
              {checkingPendingPayment ? 'Checking...' : 'Verify & Print'}
            </button>
            <button
              type="button"
              onClick={() => {
                clearPendingPayment(pendingPayment.orderId);
                setPendingPayment(null);
              }}
              className="p-2 rounded-lg text-indigo-500 hover:bg-indigo-100 transition cursor-pointer"
              title="Dismiss"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {!printerChecking && printerReadiness.ready && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl px-4 py-2.5 flex items-center gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <p className="text-xs font-semibold text-emerald-900 truncate">
            Printer Ready
            {printerReadiness.printerName ? ` · ${printerReadiness.printerName}` : ''} — instant printing active
          </p>
        </div>
      )}

      {!printerChecking && !printerReadiness.ready && (
        <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <p className="text-sm font-bold text-amber-950">
              {printerReadiness.statusLabel} — Printing &amp; Payments Temporarily Paused
            </p>
            <p className="text-xs text-amber-800 leading-relaxed">
              {printerReadiness.message}
            </p>
          </div>
        </div>
      )}

      {/* ID Card Mode */}
      {activeTab === 'idcard' && (
        <Suspense
          fallback={
            <div className="flex items-center justify-center p-12 bg-white rounded-2xl border border-slate-200">
              <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
            </div>
          }
        >
          <IDCardPrintWorkflow
            shop={shop}
            onComplete={handleIDCardComplete}
            onCancel={() => setActiveTab('upload')}
          />
        </Suspense>
      )}

      {/* Collage Mode */}
      {activeTab === 'collage' && (
        <Suspense
          fallback={
            <div className="flex items-center justify-center p-12 bg-white rounded-2xl border border-slate-200">
              <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
            </div>
          }
        >
          <CollagePrintWorkflow
            shop={shop}
            onComplete={handleCollageComplete}
            onCancel={() => setActiveTab('upload')}
          />
        </Suspense>
      )}

      {/* Standard Document Mode */}
      {activeTab === 'upload' && (
        <div className="space-y-5">
          {/* Clean Drop Zone */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5">
            <label
              className={`border-2 border-dashed ${
                processingFiles
                  ? 'border-indigo-400 bg-indigo-50/40'
                  : 'border-slate-300 bg-slate-50/50 hover:border-indigo-400 hover:bg-indigo-50/20'
              } rounded-xl p-8 flex flex-col items-center justify-center cursor-pointer transition`}
            >
              {processingFiles ? (
                <Loader2 className="w-8 h-8 text-indigo-600 animate-spin mb-2" />
              ) : (
                <UploadCloud className="w-8 h-8 text-indigo-600 mb-2" />
              )}
              <span className="font-semibold text-slate-900 text-sm">
                {processingFiles ? 'Preparing files...' : 'Drop files here or click to browse'}
              </span>
              <span className="text-xs text-slate-500 mt-1">
                PDF, JPG, PNG · up to 30 MB
              </span>
              <input
                ref={addMoreInputRef}
                type="file"
                multiple
                className="hidden"
                onChange={handleFiles}
                accept=".pdf,.jpg,.jpeg,.png,.webp"
                disabled={processingFiles}
              />
            </label>

            {error && (
              <div className="mt-3 p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}
          </div>

          {/* Uploaded Files & Settings */}
          {uploadFiles.length > 0 && (
            <div className="space-y-4">
              {uploadFiles.map((uf, fileIdx) => {
                const isLand = uf.settings.orientation === 'Landscape';
                const scaleMode: 'fit' | 'actual' | 'custom' =
                  uf.settings.scaleOption === 'custom'
                    ? 'custom'
                    : uf.settings.scaleOption === 'actual' ||
                      uf.settings.scaleOption === 'fill' ||
                      uf.settings.fitToPage === false
                    ? 'actual'
                    : 'fit';
                const customPct = Math.max(
                  50,
                  Math.min(200, Math.round(Number(uf.settings.customScalePercent || 100)))
                );
                const ratio = 210 / 297;
                const effectiveRatio = isLand ? 1 / ratio : ratio;
                const boxW = isLand ? 268 : 204;
                const boxH = Math.min(296, Math.max(120, Math.round(boxW / effectiveRatio)));
                const isExpanded = Boolean(expandedAdvancedIds[uf.id]);

                return (
                  <div
                    key={uf.id}
                    className="bg-white border border-slate-200 rounded-3xl overflow-hidden shadow-xs"
                  >
                    {/* File Header */}
                    <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-100 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 truncate">
                          {uf.file.name}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                          {uf.pagesCount} {uf.pagesCount === 1 ? 'page' : 'pages'}
                          {uf.isIdCard ? ' · ID Card' : ''}
                          {uf.isCollage ? ' · Collage' : ''}
                        </p>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <span className="text-base font-extrabold text-slate-950 tabular-nums">
                          ₹{(priceDistribution.adjustedFilePrices[fileIdx] ?? 0).toFixed(2)}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeFile(uf.id)}
                          className="w-9 h-9 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-2xl flex items-center justify-center transition cursor-pointer"
                          aria-label="Remove file"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Body: Large Preview + Big Curvy 2x2 Settings */}
                    <div className="p-4 sm:p-5 flex flex-col md:flex-row gap-5">
                      {/* Large Live Sheet Preview */}
                      <div className="w-full md:w-72 lg:w-80 shrink-0 flex flex-col items-center justify-center bg-slate-50 border border-slate-100 rounded-3xl p-4 sm:p-5">
                        {uf.previewUrl ? (
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewSource({
                                file: uf.file,
                                fileName: uf.file.name,
                                fileType: uf.file.type,
                                settings: uf.settings,
                              })
                            }
                            className="group relative bg-white border border-slate-300 rounded-md shadow-sm overflow-hidden flex items-center justify-center transition-all cursor-pointer"
                            style={{
                              width: `${boxW}px`,
                              height: `${boxH}px`,
                              filter:
                                uf.settings.color === 'Black & White' ? 'grayscale(100%)' : 'none',
                            }}
                            aria-label="Zoom preview"
                          >
                            <img
                              src={uf.previewUrl}
                              alt="Live print preview"
                              className={
                                scaleMode === 'actual'
                                  ? 'w-full h-full object-cover transition-transform duration-150'
                                  : 'max-w-full max-h-full object-contain p-1.5 transition-transform duration-150'
                              }
                              style={
                                scaleMode === 'custom'
                                  ? {
                                      transform: `scale(${customPct / 100})`,
                                      transformOrigin: 'center center',
                                    }
                                  : undefined
                              }
                            />
                            <span className="absolute bottom-2 right-2 w-8 h-8 rounded-full bg-slate-900/75 text-white flex items-center justify-center shadow-sm transition group-hover:bg-slate-900">
                              <Eye className="w-4 h-4" />
                            </span>
                          </button>
                        ) : isPdfFile(uf.file.name, uf.file.type) ? (
                          <PdfSheetPreview
                            file={uf.file}
                            settings={uf.settings}
                            totalPages={uf.pagesCount}
                            onOpenFullPreview={() =>
                              setPreviewSource({
                                file: uf.file,
                                fileName: uf.file.name,
                                fileType: uf.file.type,
                                settings: uf.settings,
                              })
                            }
                          />
                        ) : (
                          <div
                            className="bg-white border border-slate-300 rounded-md shadow-sm overflow-hidden flex flex-col items-center justify-center transition-all p-3 text-center"
                            style={{ width: `${boxW}px`, height: `${boxH}px` }}
                          >
                            <FileIcon className="w-8 h-8 text-slate-400 mb-1.5" />
                            <span className="text-xs font-semibold text-slate-500">
                              {uf.pagesCount}p
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Big Curvy Settings Grid */}
                      <div className="flex-1 flex flex-col justify-center">
                        <PrintSettingsGrid
                          color={uf.settings.color === 'Black & White' ? 'Black & White' : 'Color'}
                          onColorChange={(mode) => updateFileSettings(uf.id, { color: mode })}
                          supportsBw={colorCapabilities.supportsBw}
                          supportsColor={colorCapabilities.supportsColor}
                          copies={uf.settings.copies}
                          copiesDisplay={getCopiesDisplay(uf.id, uf.settings.copies)}
                          onCopiesStep={(delta) => stepCopies(uf.id, uf.settings.copies, delta)}
                          onCopiesInputChange={(val) => handleCopiesChange(uf.id, val)}
                          onCopiesBlur={() => handleCopiesBlur(uf.id, uf.settings.copies || 1)}
                          sides={uf.settings.sides === 'Double' ? 'Double' : 'Single'}
                          onSidesChange={(side) => updateFileSettings(uf.id, { sides: side })}
                          orientation={
                            uf.settings.orientation === 'Landscape' ? 'Landscape' : 'Portrait'
                          }
                          onOrientationChange={(ori) =>
                            updateFileSettings(uf.id, { orientation: ori })
                          }
                          scaleMode={scaleMode}
                          onScaleModeChange={(mode) => {
                            if (mode === 'fit') {
                              updateFileSettings(uf.id, { fitToPage: true, scaleOption: 'fit' });
                            } else if (mode === 'actual' || mode === 'fill') {
                              updateFileSettings(uf.id, {
                                fitToPage: false,
                                scaleOption: 'actual',
                              });
                            } else {
                              updateFileSettings(uf.id, {
                                fitToPage: true,
                                scaleOption: 'custom',
                                customScalePercent:
                                  uf.settings.customScalePercent &&
                                  uf.settings.customScalePercent !== 100
                                    ? uf.settings.customScalePercent
                                    : 120,
                              });
                            }
                          }}
                          customPercentLabel={`${customPct}%`}
                          expanded={isExpanded}
                          onToggleExpanded={() =>
                            setExpandedAdvancedIds((prev) => ({
                              ...prev,
                              [uf.id]: !prev[uf.id],
                            }))
                          }
                          extraAdvanced={
                            <>
                              {scaleMode === 'custom' && (
                                <div className="p-3.5 bg-indigo-50/70 border border-indigo-200/80 rounded-3xl space-y-2.5">
                                  <div className="flex items-center justify-between gap-2 px-1">
                                    <span className="text-xs font-bold text-indigo-950">
                                      Scale
                                    </span>
                                    <div className="flex items-center gap-2">
                                      <span className="text-xs font-extrabold text-indigo-700 bg-white border border-indigo-200 px-2.5 py-0.5 rounded-full tabular-nums">
                                        {customPct}%
                                      </span>
                                      {customPct !== 100 && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            updateFileSettings(uf.id, { customScalePercent: 100 })
                                          }
                                          className="text-xs font-semibold text-slate-600 hover:text-indigo-700 cursor-pointer"
                                        >
                                          Reset
                                        </button>
                                      )}
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateFileSettings(uf.id, {
                                          customScalePercent: Math.max(50, customPct - 10),
                                        })
                                      }
                                      className="w-10 h-10 rounded-2xl bg-white border border-indigo-200 hover:bg-indigo-100 text-indigo-700 flex items-center justify-center transition cursor-pointer shrink-0"
                                      aria-label="Decrease size"
                                    >
                                      <Minus className="w-4 h-4" />
                                    </button>
                                    <input
                                      type="range"
                                      min={50}
                                      max={200}
                                      step={5}
                                      value={customPct}
                                      onChange={(e) =>
                                        updateFileSettings(uf.id, {
                                          scaleOption: 'custom',
                                          customScalePercent: Number(e.target.value),
                                        })
                                      }
                                      className="flex-1 accent-indigo-600 cursor-pointer"
                                    />
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateFileSettings(uf.id, {
                                          customScalePercent: Math.min(200, customPct + 10),
                                        })
                                      }
                                      className="w-10 h-10 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white flex items-center justify-center transition cursor-pointer shrink-0"
                                      aria-label="Increase size"
                                    >
                                      <Plus className="w-4 h-4" />
                                    </button>
                                  </div>

                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    {[75, 100, 125, 150, 175, 200].map((preset) => (
                                      <button
                                        key={preset}
                                        type="button"
                                        onClick={() =>
                                          updateFileSettings(uf.id, {
                                            scaleOption: 'custom',
                                            customScalePercent: preset,
                                          })
                                        }
                                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer tabular-nums ${
                                          customPct === preset
                                            ? 'bg-indigo-600 text-white'
                                            : 'bg-white border border-slate-200 text-slate-700 hover:border-indigo-300'
                                        }`}
                                      >
                                        {preset}%
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {uf.pagesCount > 1 && (
                                <div className="bg-slate-100/90 border border-slate-200/80 rounded-3xl p-2.5 space-y-2">
                                  <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 px-1.5">
                                    Pages
                                  </span>
                                  <div className="flex flex-col sm:flex-row gap-2">
                                    <input
                                      type="text"
                                      placeholder="All or 1-3, 5"
                                      className="flex-1 h-11 bg-white border border-slate-200 rounded-2xl px-3.5 text-sm font-semibold focus:ring-2 focus:ring-indigo-500 outline-none"
                                      value={uf.settings.pages}
                                      onChange={(e) =>
                                        updateFileSettings(uf.id, { pages: e.target.value })
                                      }
                                    />
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      {[
                                        { label: `All (${uf.pagesCount})`, val: 'All' },
                                        { label: '1', val: '1' },
                                        { label: 'Odd', val: getOddPages(uf.pagesCount) },
                                        { label: 'Even', val: getEvenPages(uf.pagesCount) },
                                      ].map((opt) => (
                                        <button
                                          key={opt.label}
                                          type="button"
                                          onClick={() =>
                                            updateFileSettings(uf.id, { pages: opt.val })
                                          }
                                          className={`px-3.5 h-11 rounded-2xl text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                                            uf.settings.pages === opt.val
                                              ? 'bg-indigo-600 text-white'
                                              : 'bg-white hover:bg-slate-50 text-slate-700 border border-slate-200'
                                          }`}
                                        >
                                          {opt.label}
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                </div>
                              )}
                            </>
                          }
                        />
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Clean Bottom Summary Bar */}
              <div className="bg-white p-5 rounded-2xl border border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="text-center sm:text-left">
                  <span className="text-xs text-slate-500">
                    {uploadFiles.length} {uploadFiles.length === 1 ? 'file' : 'files'}
                    {isFreeDemoActive
                      ? demoRemainingMs > 0
                        ? ` · Free Demo (${formatDemoCountdown(demoRemainingMs)} left)`
                        : ' · Test Mode (Free)'
                      : ''}
                  </span>
                  <div className="flex items-baseline justify-center sm:justify-start gap-2 mt-0.5">
                    {isFreeDemoActive ? (
                      <>
                        <span className="text-2xl font-bold text-slate-900 tabular-nums">
                          ₹0.00
                        </span>
                        <span className="text-sm text-slate-400 line-through tabular-nums">
                          ₹{priceDistribution.customerTotal.toFixed(2)}
                        </span>
                      </>
                    ) : (
                      <span className="text-2xl font-bold text-slate-900 tabular-nums">
                        ₹{priceDistribution.customerTotal.toFixed(2)}
                      </span>
                    )}
                  </div>
                  {!isFreeDemoActive && priceDistribution.platformFee > 0 && (
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {priceDistribution.paymentCollectionMode === 'direct_handover'
                        ? 'Pay at shop · Incl. 3.5% fee (rounded)'
                        : 'Incl. 2.5% fee (rounded)'}
                    </p>
                  )}
                </div>

                <div className="w-full sm:w-auto flex flex-col gap-2.5 sm:min-w-[230px]">
                  <button
                    type="button"
                    onClick={() => setShowAddMoreMenu(true)}
                    disabled={processingFiles}
                    className="w-full inline-flex items-center justify-center gap-1.5 bg-slate-100 hover:bg-slate-200 active:scale-[0.99] border border-slate-200 text-slate-800 px-6 py-2.5 rounded-xl font-semibold text-sm transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
                  >
                    {processingFiles ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Plus className="w-4 h-4" />
                    )}
                    <span>{processingFiles ? 'Adding Documents...' : 'Add More Documents'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleContinue}
                    disabled={!printerChecking && !printerReadiness.ready}
                    className="w-full inline-flex items-center justify-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 active:scale-[0.99] text-white px-6 py-3 rounded-xl font-semibold text-sm transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
                  >
                    {!printerChecking && !printerReadiness.ready ? (
                      <>
                        <AlertTriangle className="w-4 h-4" />
                        <span>Paused ({printerReadiness.statusLabel})</span>
                      </>
                    ) : (
                      <>
                        <span>
                          {isFreeDemoActive
                            ? 'Review & Print'
                            : priceDistribution.paymentCollectionMode === 'direct_handover'
                            ? 'Review & Order'
                            : 'Review & Pay'}
                        </span>
                        <ChevronRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Big Curvy Add More Type Chooser */}
      {showAddMoreMenu && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-4"
          onClick={() => setShowAddMoreMenu(false)}
        >
          <div
            className="w-full max-w-md bg-white rounded-3xl p-5 shadow-2xl border border-slate-200 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-1">
              <h3 className="text-lg font-extrabold text-slate-950">Add More</h3>
              <button
                type="button"
                onClick={() => setShowAddMoreMenu(false)}
                aria-label="Close"
                className="w-9 h-9 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <button
                type="button"
                onClick={() => {
                  setShowAddMoreMenu(false);
                  addMoreInputRef.current?.click();
                }}
                className="min-h-[116px] rounded-3xl bg-slate-100 hover:bg-indigo-50 border-2 border-transparent hover:border-indigo-400 active:scale-[0.97] p-3 flex flex-col items-center justify-center gap-2.5 transition cursor-pointer"
              >
                <div className="w-12 h-12 rounded-2xl bg-white shadow-xs flex items-center justify-center text-slate-900">
                  <FileIcon className="w-6 h-6" />
                </div>
                <span className="text-sm font-bold text-slate-900 leading-none">Documents</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowAddMoreMenu(false);
                  setActiveTab('idcard');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="min-h-[116px] rounded-3xl bg-slate-100 hover:bg-indigo-50 border-2 border-transparent hover:border-indigo-400 active:scale-[0.97] p-3 flex flex-col items-center justify-center gap-2.5 transition cursor-pointer"
              >
                <div className="w-12 h-12 rounded-2xl bg-white shadow-xs flex items-center justify-center text-indigo-600">
                  <Shield className="w-6 h-6" />
                </div>
                <span className="text-sm font-bold text-slate-900 leading-none">ID Card</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowAddMoreMenu(false);
                  setActiveTab('collage');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="min-h-[116px] rounded-3xl bg-slate-100 hover:bg-indigo-50 border-2 border-transparent hover:border-indigo-400 active:scale-[0.97] p-3 flex flex-col items-center justify-center gap-2.5 transition cursor-pointer"
              >
                <div className="w-12 h-12 rounded-2xl bg-white shadow-xs flex items-center justify-center text-indigo-600">
                  <LayoutGrid className="w-6 h-6" />
                </div>
                <span className="text-sm font-bold text-slate-900 leading-none">Collage</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
