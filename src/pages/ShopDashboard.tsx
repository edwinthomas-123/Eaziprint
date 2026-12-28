import toast from 'react-hot-toast';
import { User } from 'firebase/auth';
import React, { useEffect, useState, useRef, useCallback } from 'react';
import { collection, query, where, onSnapshot, doc, updateDoc, setDoc, getDoc, getDocs, orderBy, limit, startAfter, documentId, QueryDocumentSnapshot, DocumentData } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType, signInWithGoogle, logOut } from '../firebase';
import {
  PrintOrder,
  PrintSettings,
  Shop,
  UserProfile,
  SubscriptionPlanId,
  PARTNER_PLANS,
  KERALA_DISTRICTS,
  isValidGoogleMapsLink,
  parseCoordsFromMapLink,
  PrinterColorMode,
  getPrinterColorMode,
  mappedServicesForColorMode,
  isShopVerifiedForPricing,
  getPlanPrinterLimit,
  PaymentCollectionMode,
} from '../types';
import { 
  Loader2, QrCode, Printer, Check, Settings, FileText, Store, Clock, Eye, 
  CheckCircle2, Download, ImageIcon, AlertCircle, Crown, CreditCard, ExternalLink, RefreshCw,
  MessageSquareWarning, X, Banknote
} from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { isShopCurrentlyOpen } from '../utils';
import { parseResponseJson } from '../utils/api';
import { syncShopAccountSignals } from '../utils/deviceSignals';
import { prepareShopLogoDataUrl, prepareShopBannerDataUrl } from '../utils/shopMediaUpload';
import { PrintBridgeModal } from '../components/PrintBridgeModal';
import { CounterQRPosterModal } from '../components/CounterQRPosterModal';
import { FilePreviewModal, FilePreviewSource, isImageFile } from '../components/FilePreviewModal';
import { ShopSettlementsPanel } from '../components/ShopSettlementsPanel';
import {
  getOrderSettlementBreakdown,
  getShopPaymentCollectionMode,
  FREE_DAILY_ORDER_LIMIT,
} from '../utils/pricingAdjustment';
import { WindowsPrinterManager, isFakeMockPrinter, loadDeletedPrinterNames, saveDeletedPrinterNames } from '../components/WindowsPrinterManager';
import {
  LOCAL_AGENT_URL,
  AGENT_VERSION,
  RELAY_ONLINE_TIMEOUT_MS,
  getOrCreateLocalAgentToken,
  getRelayDocId,
  buildWindowsCmdInstaller,
  triggerFileDownload,
} from '../utils/printerConnectorScripts';
import {
  dispatchExistingOrderToPrinter,
  dispatchSingleOrderFileToPrinter,
  isPaidOrder,
  isSuccessfulPrintOrder,
  evaluateRelayPrinterReadiness,
  parseRelayPrinters,
  hasOrderAlreadyBeenDispatchedOrPrinted,
  pickBestPrinterForSettings,
} from '../utils/printDispatch';
import { PartnerPlansDashboardView } from '../components/PartnerPlansDashboardView';
import { playOrderAlertSound, showOrderNotification } from '../utils/notificationService';
import { calculateTotalTimeSavedMinutes, formatTimeSaved } from '../utils/timeSaved';

// Silent In-Browser Print Helper via hidden iframe
function printPdfInBrowser(blobUrl: string): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      iframe.src = blobUrl;
      document.body.appendChild(iframe);

      iframe.onload = () => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
          resolve(true);
        } catch (_) {
          resolve(false);
        } finally {
          setTimeout(() => {
            try { document.body.removeChild(iframe); } catch (_) {}
          }, 30000);
        }
      };
      iframe.onerror = () => resolve(false);
    } catch (_) {
      resolve(false);
    }
  });
}

// In-Browser Test Sheet Generator via hidden iframe
function printTestPageInBrowser(printerName: string) {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) return;

  doc.open();
  doc.write(`
    <!DOCTYPE html>
    <html>
      <head>
        <title>EaziPrints Test Page - ${printerName}</title>
        <style>
          @page { size: A4; margin: 15mm; }
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #0f172a; margin: 0; padding: 20px; }
          .header { border-bottom: 3px solid #4f46e5; padding-bottom: 12px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: center; }
          .title { font-size: 22px; font-weight: 800; color: #1e1b4b; }
          .badge { background: #dcfce7; color: #166534; padding: 4px 12px; border-radius: 999px; font-size: 11px; font-weight: bold; border: 1px solid #86efac; }
          .box { border: 1px solid #cbd5e1; border-radius: 12px; padding: 16px; margin-bottom: 20px; background: #f8fafc; }
          .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; font-size: 13px; }
          .label { color: #64748b; font-weight: 600; font-size: 11px; text-transform: uppercase; }
          .val { font-weight: 700; color: #0f172a; margin-top: 2px; }
          .test-pattern { border: 2px dashed #94a3b8; height: 120px; border-radius: 12px; display: flex; align-items: center; justify-content: center; font-size: 13px; font-weight: bold; color: #475569; letter-spacing: 2px; margin-bottom: 20px; }
          .c-bars { display: flex; height: 20px; border-radius: 4px; overflow: hidden; margin-top: 10px; }
          .c-cyan { flex: 1; background: #06b6d4; }
          .c-magenta { flex: 1; background: #ec4899; }
          .c-yellow { flex: 1; background: #eab308; }
          .c-black { flex: 1; background: #0f172a; }
          .footer { margin-top: 30px; font-size: 11px; color: #94a3b8; text-align: center; border-top: 1px solid #e2e8f0; padding-top: 12px; }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <div class="title">EaziPrints Printer Test Sheet</div>
            <div style="font-size: 12px; color: #64748b; margin-top: 4px;">Counter Printer Alignment &amp; Connection Check</div>
          </div>
          <div class="badge">CONNECTED</div>
        </div>
        <div class="box">
          <div class="grid">
            <div>
              <div class="label">Target Printer</div>
              <div class="val">${printerName}</div>
            </div>
            <div>
              <div class="label">Timestamp</div>
              <div class="val">${new Date().toLocaleString()}</div>
            </div>
            <div>
              <div class="label">Print Spooler Mode</div>
              <div class="val">Hardware Auto-Spool (Continuous Active)</div>
            </div>
            <div>
              <div class="label">Connection Health</div>
              <div class="val" style="color: #16a34a;">PASS - Ready to print customer orders</div>
            </div>
          </div>
        </div>
        <div class="test-pattern">
          [ EAZIPRINTS HARDWARE ALIGNMENT TEST OK ]
        </div>
        <div style="margin-bottom: 6px; font-size: 11px; font-weight: bold; color: #64748b; text-transform: uppercase;">Color & Grayscale Calibration:</div>
        <div class="c-bars">
          <div class="c-cyan"></div>
          <div class="c-magenta"></div>
          <div class="c-yellow"></div>
          <div class="c-black"></div>
        </div>
        <div class="footer">
          EaziPrints Technologies • Hardware Auto-Spooler Active • Ready for Live Counter Jobs
        </div>
      </body>
    </html>
  `);
  doc.close();

  setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } catch (_) {}
    setTimeout(() => {
      try { document.body.removeChild(iframe); } catch (_) {}
    }, 30000);
  }, 400);
}

const DEFAULT_PRICING = {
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

type OrderFilter = 'all' | 'waiting' | 'processing' | 'ready' | 'completed';

type DashboardTab = 'overview' | 'companion' | 'payments' | 'pricing' | 'settings' | 'plans';

function resolveTabFromParam(param: string | null): DashboardTab | null {
  if (!param) return null;
  if (param === 'printers' || param === 'companion') return 'companion';
  if (param === 'overview' || param === 'payments' || param === 'pricing' || param === 'settings' || param === 'plans') {
    return param;
  }
  return null;
}

export function ShopDashboard({ user, authLoading }: { user: User | null; authLoading?: boolean }) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [shop, setShop] = useState<Shop | null>(null);
  const [serverVerifiedPlan, setServerVerifiedPlan] = useState<SubscriptionPlanId | null>(null);
  const autoReconciledShopRef = useRef<string>('');
  const [liveOrders, setLiveOrders] = useState<PrintOrder[]>([]);
  const [olderOrders, setOlderOrders] = useState<PrintOrder[]>([]);
  const [orders, setOrders] = useState<PrintOrder[]>([]);
  const [lastLiveOrderSnap, setLastLiveOrderSnap] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMoreOlderOrders, setHasMoreOlderOrders] = useState(false);
  const [loadingOlderOrders, setLoadingOlderOrders] = useState(false);
  const [loading, setLoading] = useState(true);
  const [pricing, setPricing] = useState(DEFAULT_PRICING);
  const [shopStatus, setShopStatus] = useState<'Open' | 'Closed'>('Closed');
  const [showQRModal, setShowQRModal] = useState(false);
  const [logoLoadFailed, setLogoLoadFailed] = useState(false);
  const [dashboardPreview, setDashboardPreview] = useState<{
    source: FilePreviewSource;
    order: PrintOrder;
    fileIndex: number;
  } | null>(null);
  const [compilingOrderId, setCompilingOrderId] = useState<string | null>(null);
  const [printingFileKey, setPrintingFileKey] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<DashboardTab>(
    () => resolveTabFromParam(searchParams.get('tab')) ?? 'overview'
  );
  const [orderFilter, setOrderFilter] = useState<OrderFilter>('all');
  const [partnerSigningIn, setPartnerSigningIn] = useState(false);

  // Form states for Settings / Edit Profile
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editCity, setEditCity] = useState('');
  const [editDistrict, setEditDistrict] = useState('');
  const [editPinCode, setEditPinCode] = useState('');
  const [editLocation, setEditLocation] = useState<{ lat: number; lng: number } | undefined>(undefined);
  const [editMapLink, setEditMapLink] = useState('');
  const [showAdminRequestModal, setShowAdminRequestModal] = useState(false);
  const [dismissedAdminReqId, setDismissedAdminReqId] = useState<string>('');
  const [editLogo, setEditLogo] = useState<string | null>(null);
  const [editCover, setEditCover] = useState<string | null>(null);
  const [editServices, setEditServices] = useState<string[]>([]);
  const [editPrinters, setEditPrinters] = useState<{ id: string, name: string, mappedServices: string[], colorMode?: PrinterColorMode, testPrinted: boolean }[]>(() => {
    try {
      const saved = localStorage.getItem('eaziprints_saved_printers');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed
            .filter((p: any) => !isFakeMockPrinter(p.name || p))
            .map((p: any) => {
              const mode = getPrinterColorMode(p);
              return {
                id: p.id || `prn_${(p.name || p).replace(/[^a-zA-Z0-9]/g, '_')}`,
                name: p.name || p,
                colorMode: mode,
                mappedServices: mappedServicesForColorMode(mode),
                testPrinted: Boolean(p.testPrinted)
              };
            });
        }
      }
      return [];
    } catch (_) {
      return [];
    }
  });
  const [editOpeningHours, setEditOpeningHours] = useState({ open: '09:00', close: '18:00' });
  const [editWorkingDays, setEditWorkingDays] = useState<string[]>([]);
  const [savingSettings, setSavingSettings] = useState(false);
  const [savingPaymentMode, setSavingPaymentMode] = useState(false);
  const [markingCashOrderId, setMarkingCashOrderId] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [isBridgeOnline, setIsBridgeOnline] = useState<boolean>(() => {
    return Boolean((window as any).electronAPI?.isElectron);
  });
  const [agentVersion, setAgentVersion] = useState<string | null>(null);
  const [lastAgentError, setLastAgentError] = useState<string>('');
  const [relaySnapshotData, setRelaySnapshotData] = useState<any | null>(null);
  const [printerNowTick, setPrinterNowTick] = useState<number>(() => Date.now());
  const relaySnapshotRef = useRef<any | null>(null);
  const shopPrintersRef = useRef<any[]>([]);
  const lastLocalAliveAtRef = useRef<number>(0);
  const lastCloudMirrorAtRef = useRef<number>(0);
  const lastHandledOrderDoneRef = useRef<string>('');
  const [showBridgeModal, setShowBridgeModal] = useState<boolean>(false);

  const syncBridgeOnlineState = (hintOnline?: boolean) => {
    const localAlive =
      Boolean((window as any).electronAPI?.isElectron) ||
      Date.now() - lastLocalAliveAtRef.current < 35_000;
    const snapPing = Number(relaySnapshotRef.current?.lastPing || 0);
    const cloudAlive = snapPing > 0 && Date.now() - snapPing < RELAY_ONLINE_TIMEOUT_MS;
    const nextOnline = Boolean(hintOnline || localAlive || cloudAlive);
    setIsBridgeOnline((prev) => (prev === nextOnline ? prev : nextOnline));
  };

  const fileInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);

  // Auto-Print: Defaults to true once set up, stays connected and active until user explicitly toggles it off
  const [autoPrintEnabled, setAutoPrintEnabled] = useState<boolean>(() => {
    return localStorage.getItem('autoPrintEnabled') !== 'false';
  });
  const autoPrintRef = useRef(autoPrintEnabled);
  useEffect(() => {
    autoPrintRef.current = autoPrintEnabled;
  }, [autoPrintEnabled]);

  const [autoPrintedCount, setAutoPrintedCount] = useState<number>(0);

  useEffect(() => {
    try {
      localStorage.removeItem('eaziprints_autoprint_count');
    } catch (_) {}
    setAutoPrintedCount(0);
  }, [shop?.id]);

  const refreshServerPlanStatus = useCallback(async (shopId?: string) => {
    const targetId = shopId || shop?.id;
    if (!targetId || !user) return;
    try {
      const token = await user.getIdToken();
      const res = await fetch(`/api/shops/${encodeURIComponent(targetId)}/plan-usage`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = await res.json();
      const verifiedPlan = String(data?.usage?.plan || '').toLowerCase();
      if (verifiedPlan && verifiedPlan in PARTNER_PLANS) {
        setServerVerifiedPlan(verifiedPlan as SubscriptionPlanId);
      }
    } catch (_) {}
  }, [shop?.id, user]);

  useEffect(() => {
    if (!user || !shop?.id) return;
    refreshServerPlanStatus(shop.id);
  }, [user, shop?.id, shop?.plan, shop?.subscription?.serverProof, refreshServerPlanStatus]);

  useEffect(() => {
    if (!user || !shop?.id) return;
    if (autoReconciledShopRef.current === shop.id) return;
    const isCurrentlyFree =
      (serverVerifiedPlan || (shop.plan || shop.subscription?.plan || 'free').toLowerCase()) === 'free';
    if (!isCurrentlyFree) return;

    let pendingSubId = '';
    try {
      pendingSubId = localStorage.getItem(`eaziprints_pending_sub_${shop.id}`) || '';
    } catch (_) {}
    if (!pendingSubId) return;

    autoReconciledShopRef.current = shop.id;
    (async () => {
      try {
        const token = await user.getIdToken();
        const res = await fetch('/api/razorpay/reconcile-subscription', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ shopId: shop.id, subscriptionId: pendingSubId }),
        });
        if (!res.ok) return;
        const data = await res.json();
        if (data?.success && (data.activated || data.alreadyActive)) {
          try {
            localStorage.removeItem(`eaziprints_pending_sub_${shop.id}`);
          } catch (_) {}
          if (data.activated) {
            toast.success(data.message || 'Your paid plan has been activated!', { duration: 5000 });
          }
          refreshServerPlanStatus(shop.id);
        }
      } catch (_) {}
    })();
  }, [user, shop?.id, shop?.plan, shop?.subscription?.plan, serverVerifiedPlan, refreshServerPlanStatus]);

  const printedOrderIdsRef = useRef<Set<string>>(
    new Set(
      (() => {
        try {
          const saved = localStorage.getItem('eaziprints_printed_orders');
          return saved ? JSON.parse(saved) : [];
        } catch (_) {
          return [];
        }
      })()
    )
  );

  const toggleAutoPrint = (val: boolean) => {
    setAutoPrintEnabled(val);
    localStorage.setItem('autoPrintEnabled', val ? 'true' : 'false');
    if (user?.uid) {
      setDoc(doc(db, 'shops', user.uid), { autoPrintEnabled: val, updatedAt: Date.now() }, { merge: true }).catch(() => {});
    }
    if (val) {
      toast.success('Auto-print enabled for incoming orders.');
    } else {
      toast('Auto-print paused.');
    }
  };

  const updateStatus = async (orderId: string, status: string) => {
    try {
      await updateDoc(doc(db, 'orders', orderId), {
        status,
        updatedAt: new Date()
      });
      toast.success(`Order #${orderId.slice(0, 5)} updated to "${status}"`);
    } catch (e: any) {
      toast.error('Failed to update order status');
    }
  };

  // Silently sync device ID, browser hardware hint, phone history & printers once per session
  const lastSignalSyncShopRef = useRef<string | null>(null);
  useEffect(() => {
    if (!user || !shop?.id || lastSignalSyncShopRef.current === shop.id) return;
    lastSignalSyncShopRef.current = shop.id;
    const sessKey = `ezp_sig_sync_${shop.id}`;
    try {
      if (sessionStorage.getItem(sessKey) === '1') return;
      sessionStorage.setItem(sessKey, '1');
    } catch {}
    user.getIdToken()
      .then((token) =>
        syncShopAccountSignals(token, {
          phone: shop.whatsappPhone || shop.phone,
          district: shop.district || shop.city,
          printers: shop.printers,
        })
      )
      .catch(() => {});
  }, [user, shop?.id, shop?.phone, shop?.whatsappPhone, shop?.district, shop?.city, shop?.printers]);

  const toggleShopOpenStatus = async () => {
    if (!shop || !user) return;
    try {
      const nextState = !shop.isOpen;
      await updateDoc(doc(db, 'shops', user.uid), {
        isOpen: nextState
      });
      toast.success(nextState ? 'Store is now OPEN and accepting customer orders!' : 'Store is paused / closed.');
    } catch (e: any) {
      toast.error('Failed to update shop status');
    }
  };

  const compilePdfHelper = async (order: PrintOrder) => {
    try {
      const res = await fetch(`/api/companion/download-pdf/${order.id}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      return { blob };
    } catch (err) {
      console.error('Error compiling PDF helper:', err);
      return null;
    }
  };

  const compilePrintJob = async (order: PrintOrder) => {
    if (!order.id) return;
    setCompilingOrderId(order.id);
    const toastId = toast.loading(`Compiling unified print job for #${order.token}...`);
    try {
      const res = await fetch(`/api/companion/download-pdf/${order.id}`);
      if (!res.ok) {
        throw new Error(`Failed to compile print job (Status ${res.status})`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `EaziPrints_Job_${order.token}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success(`Print document ready!`, { id: toastId });
    } catch (err: any) {
      console.error('compilePrintJob error:', err);
      toast.error(`Compile failed: ${err.message || err}`, { id: toastId });
    } finally {
      setCompilingOrderId(null);
    }
  };

  const getRoutedPrinter = (order: PrintOrder) => {
    const list = editPrinters.length > 0 ? editPrinters : (shop?.printers || []);
    if (!list || list.length === 0) return null;
    const hasAnyColor =
      order.settings?.color === 'Color' ||
      (Array.isArray(order.files) && order.files.some((f: any) => f?.settings?.color === 'Color'));
    const bestName = pickBestPrinterForSettings(
      list,
      undefined,
      {
        color: hasAnyColor ? 'Color' : 'Black & White',
        paperSize: order.settings?.paperSize,
        paperType: order.settings?.paperType,
      }
    );
    return list.find((p) => p.name === bestName) || list[0];
  };

  // Live Auto-Print Engine: Dispatches customer print orders directly to connected physical printer (Local + Cloud Sync)
  const triggerLiveAutoPrint = async (order: PrintOrder, forceManual = false) => {
    if (!order.id) return;
    if (!forceManual && (printedOrderIdsRef.current.has(order.id) || hasOrderAlreadyBeenDispatchedOrPrinted(order))) {
      return;
    }

    // For automatic triggers, re-verify live Firestore order state BEFORE dispatching so
    // an order already printed while the dashboard was closed is NEVER printed a second time!
    if (!forceManual) {
      try {
        const latestSnap = await getDoc(doc(db, 'orders', order.id));
        if (latestSnap.exists()) {
          const latestData = latestSnap.data() as any;
          if (hasOrderAlreadyBeenDispatchedOrPrinted(latestData)) {
            printedOrderIdsRef.current.add(order.id);
            return;
          }
        }
      } catch {}
    }

    // Hardware readiness gate: Do not dispatch print jobs while printer is crashed, out of paper, jammed, or errored
    const currentReadiness = evaluateRelayPrinterReadiness(
      relaySnapshotRef.current,
      Date.now(),
      shopPrintersRef.current
    );
    const hasHardwareFault =
      currentReadiness.reasonCode === 'OUT_OF_PAPER' ||
      currentReadiness.reasonCode === 'PAPER_JAM' ||
      currentReadiness.reasonCode === 'PRINTER_ERROR' ||
      currentReadiness.reasonCode === 'PRINTER_PAUSED' ||
      currentReadiness.reasonCode === 'NOT_READY';

    if (!forceManual && !currentReadiness.ready) {
      return;
    }
    if (forceManual && hasHardwareFault) {
      toast.error(`${currentReadiness.statusLabel}: ${currentReadiness.message}`);
      return;
    }

    // Server-verified payment gate: NEVER print an order unless payment (or active Admin Test Demo) is verified
    try {
      const authRes = await fetch(`/api/orders/${encodeURIComponent(order.id)}/authorize-print`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const authData = await authRes.json().catch(() => ({ authorized: false }));
      if (!authRes.ok || !authData.authorized) {
        if (forceManual) {
          toast.error(authData.error || 'Payment not verified for this order. Printing blocked.');
        }
        return;
      }
    } catch (authErr) {
      if (forceManual) {
        toast.error('Could not verify payment status. Please try again.');
      }
      return;
    }

    printedOrderIdsRef.current.add(order.id);
    try {
      localStorage.setItem('eaziprints_printed_orders', JSON.stringify(Array.from(printedOrderIdsRef.current)));
    } catch (_) {}

    const targetPrinterObj = getRoutedPrinter(order);
    const targetPrinter = targetPrinterObj?.name || '';
    const displayPrinter = targetPrinter || 'Connected Printer';
    const toastId = toast.loading(`Sending order #${order.token} to ${displayPrinter}...`);

    try {
      const dispatch = await dispatchExistingOrderToPrinter(
        order,
        shop?.id || user?.uid || '',
        targetPrinter || undefined,
        forceManual
      );

      if (!dispatch.ok) {
        if (forceManual) {
          // Only fall back to browser print dialog on explicit manual Reprint click
          const compiled = await compilePdfHelper(order);
          if (compiled?.blob) {
            const blobUrl = URL.createObjectURL(compiled.blob);
            await printPdfInBrowser(blobUrl);
          } else {
            throw new Error(dispatch.message);
          }
        } else {
          // Do NOT silently print blurry thumbnails or open browser print popups on background auto-print
          toast.dismiss(toastId);
          return;
        }
      }

      playOrderAlertSound();
      showOrderNotification({
        title: `Order #${order.token} Dispatched`,
        body: `Sent to ${dispatch.printerName || displayPrinter}`,
        orderNumber: order.token,
        amount: order.shopNetAmount ?? order.price ?? 0
      });

      if (dispatch.channel === 'local' || !dispatch.ok) {
        await updateDoc(doc(db, 'orders', order.id), {
          status: 'Printing Started',
          autoPrinted: true,
          printJobDispatched: true,
          printedAt: Date.now(),
          printedOnPrinter: dispatch.printerName || displayPrinter,
          updatedAt: Date.now()
        }).catch(() => {});

        setAutoPrintedCount(prev => prev + 1);

        toast.success(`Order #${order.token} printing on ${dispatch.printerName || displayPrinter}.`, { id: toastId });
      } else if (dispatch.needsAgentUpdate) {
        toast(dispatch.message, { id: toastId, duration: 7000 });
      } else {
        toast.success(`Order #${order.token} sent to ${dispatch.printerName || displayPrinter}.`, { id: toastId });
      }
    } catch (err: any) {
      console.error('Auto-print error:', err);
      toast.error(`Print failed for #${order.token}: ${err?.message || 'Check printer connection'}`, { id: toastId });
    }
  };

  // Print a SINGLE specific file from a customer order (with its own exact color/size/copies settings)
  const handlePrintSingleFile = async (order: PrintOrder, fileIndex: number) => {
    if (!order.id) return;
    const fileEntry = order.files?.[fileIndex];
    if (!fileEntry) return;

    const currentReadiness = evaluateRelayPrinterReadiness(
      relaySnapshotRef.current,
      Date.now(),
      shopPrintersRef.current
    );
    const hasHardwareFault =
      currentReadiness.reasonCode === 'OUT_OF_PAPER' ||
      currentReadiness.reasonCode === 'PAPER_JAM' ||
      currentReadiness.reasonCode === 'PRINTER_ERROR' ||
      currentReadiness.reasonCode === 'PRINTER_PAUSED' ||
      currentReadiness.reasonCode === 'NOT_READY';

    if (hasHardwareFault) {
      toast.error(`${currentReadiness.statusLabel}: ${currentReadiness.message}`);
      return;
    }

    const key = `${order.id}_${fileIndex}`;
    setPrintingFileKey(key);

    try {
      const authRes = await fetch(`/api/orders/${encodeURIComponent(order.id)}/authorize-print`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const authData = await authRes.json().catch(() => ({ authorized: false }));
      if (!authRes.ok || !authData.authorized) {
        toast.error(authData.error || 'Payment not verified for this order. Printing blocked.');
        return;
      }

      const fileSettings: Partial<PrintSettings> = fileEntry.settings || order.settings || {};
      const list = editPrinters.length > 0 ? editPrinters : (shop?.printers || []);
      const routedPrinterName =
        list.length > 0
          ? pickBestPrinterForSettings(list, undefined, {
              color: fileSettings.color,
              paperSize: fileSettings.paperSize,
              paperType: fileSettings.paperType,
            })
          : '';
      const displayPrinter = routedPrinterName || 'Connected Printer';
      const label = fileEntry.fileName || `File ${fileIndex + 1}`;
      const toastId = toast.loading(`Sending "${label}" to ${displayPrinter}...`);

      const dispatch = await dispatchSingleOrderFileToPrinter(
        order,
        fileIndex,
        shop?.id || user?.uid || '',
        routedPrinterName || undefined
      );

      if (!dispatch.ok) {
        toast.error(dispatch.message || `Could not print "${label}"`, { id: toastId });
        return;
      }

      if (dispatch.channel === 'local') {
        await updateDoc(doc(db, 'orders', order.id), {
          status: order.status === 'Completed' || order.status === 'Ready for Pickup' ? order.status : 'Printing Started',
          autoPrinted: true,
          printJobDispatched: true,
          printedAt: Date.now(),
          printedOnPrinter: dispatch.printerName || displayPrinter,
          updatedAt: Date.now(),
        }).catch(() => {});
      }

      toast.success(
        `Printed "${label}" (${fileSettings.color || 'B&W'}) on ${dispatch.printerName || displayPrinter}`,
        { id: toastId }
      );
    } catch (err: any) {
      console.error('Single-file print error:', err);
      toast.error(`Print failed: ${err?.message || 'Check printer connection'}`);
    } finally {
      setPrintingFileKey(null);
    }
  };

  const handleQuickDownloadConnectorUpdate = async () => {
    if (!shop?.id) return;
    const token = getOrCreateLocalAgentToken(shop.id);
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const cmd = await buildWindowsCmdInstaller({ shopId: shop.id, agentToken: token, origin });
    triggerFileDownload(`EaziPrints-Printer-Connector-v${AGENT_VERSION}.cmd`, cmd, 'text/plain;charset=utf-8');
    toast.success(`Downloaded Connector v${AGENT_VERSION}! Double-click it to finish updating.`);
  };

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setLoading(false);
      setShop(null);
      setOrders([]);
      return;
    }
    
    setLoading(true);
    
    // Subscribe to shop details
    const shopRef = doc(db, 'shops', user.uid);
    const unsubscribeShop = onSnapshot(shopRef, (docSnap) => {
      if (docSnap.exists()) {
        const shopData = { id: docSnap.id, ...docSnap.data() } as Shop;
        setShop(shopData);
        if (shopData.pricing) {
          setPricing(shopData.pricing);
        }
        setShopStatus(isShopCurrentlyOpen(shopData) ? 'Open' : 'Closed');
      } else {
        const isOwner = user.email?.toLowerCase() === 'edwinmoothedan2006@gmail.com';
        if (isOwner) {
          console.log('[ShopDashboard] Auto-initializing primary partner shop for owner:', user.email);
          const initialShop = {
            name: 'EaziPrints Partner Hub',
            address: 'City Center Hub',
            district: 'Ernakulam',
            pinCode: '682001',
            location: { lat: 9.9312, lng: 76.2673 },
            status: 'approved',
            isOpen: true,
            ownerId: user.uid,
            rating: 5.0,
            services: ['Black & White Printing', 'Color Printing'],
            paperSizes: ['A4'],
            printers: [],
            pricing: DEFAULT_PRICING,
            subscription: {
              plan: 'business_plus',
              periodStart: Date.now(),
              periodEnd: Date.now() + 365 * 24 * 60 * 60 * 1000,
              businessPlusPrice: 1499
            },
            createdAt: Date.now(),
            updatedAt: Date.now(),
            openingHours: { open: '08:00', close: '22:00' },
            workingDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
          };
          setDoc(shopRef, initialShop, { merge: true }).catch(console.warn);
        } else {
          setShop(null);
        }
      }
      setLoading(false);
    }, (err) => {
      console.warn("Could not load shop details from Firestore:", err?.message || err);
      setLoading(false);
    });

    // Reset paginated older orders when switching shop user
    setOlderOrders([]);
    setLastLiveOrderSnap(null);
    setHasMoreOlderOrders(false);

    // Subscribe to the latest 50 orders for this shop (older orders load on demand via cursor)
    const LIVE_ORDER_LIMIT = 50;
    const handleOrdersSnapshot = (snap: any, indexedMode: boolean) => {
      const loadedOrders: PrintOrder[] = [];
      snap.forEach((docSnap: any) => {
        loadedOrders.push({ id: docSnap.id, ...docSnap.data() } as PrintOrder);
      });
      loadedOrders.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      setLiveOrders(loadedOrders);
      if (indexedMode) {
        setLastLiveOrderSnap((prev) => prev || (snap.docs.length === LIVE_ORDER_LIMIT ? snap.docs[snap.docs.length - 1] : null));
        setHasMoreOlderOrders((prev) => prev || snap.docs.length === LIVE_ORDER_LIMIT);
      } else {
        setHasMoreOlderOrders(false);
      }

      // LIVE AUTO-PRINT BACKUP TRIGGER:
      // Strictly print ONLY fresh (<10 min old) verified PAID orders that were NOT already dispatched/printed
      // by the cloud server or printer connector while the dashboard was closed!
      if (autoPrintRef.current) {
        const nowMs = Date.now();
        loadedOrders.forEach((ord) => {
          if (!ord.id) return;
          const isPaid = ord.paymentStatus === 'PAID' && ord.status !== 'Waiting';
          const alreadyHandled =
            hasOrderAlreadyBeenDispatchedOrPrinted(ord) ||
            printedOrderIdsRef.current.has(ord.id);
          if (alreadyHandled) {
            printedOrderIdsRef.current.add(ord.id);
            return;
          }
          const orderTimestamp = Number((ord as any).paidAt || ord.createdAt || 0);
          const paidAgeMs = nowMs - orderTimestamp;
          // Never auto-print stale/historical orders on dashboard login!
          if (!orderTimestamp || paidAgeMs < 0 || paidAgeMs > 10 * 60 * 1000) {
            return;
          }

          if (isPaid) {
            // Give server atomic dispatch 6 seconds to finish first so ShopDashboard never races or duplicates
            if (paidAgeMs < 6000) {
              setTimeout(() => {
                triggerLiveAutoPrint(ord, false);
              }, Math.max(1500, 6200 - paidAgeMs));
            } else {
              triggerLiveAutoPrint(ord, false);
            }
          }
        });
      }
    };

    let activeOrdersUnsub: (() => void) | null = null;
    const qOrders = query(
      collection(db, 'orders'),
      where('shopId', '==', user.uid),
      orderBy('createdAt', 'desc'),
      limit(LIVE_ORDER_LIMIT)
    );
    activeOrdersUnsub = onSnapshot(
      qOrders,
      (snap) => handleOrdersSnapshot(snap, true),
      (err) => {
        if (err?.code === 'failed-precondition' || /requires an index/i.test(String(err?.message || ''))) {
          const qFallback = query(
            collection(db, 'orders'),
            where('shopId', '==', user.uid),
            limit(LIVE_ORDER_LIMIT)
          );
          activeOrdersUnsub = onSnapshot(
            qFallback,
            (snap) => handleOrdersSnapshot(snap, false),
            (fallbackErr) => {
              console.warn("Could not load orders from Firestore:", fallbackErr?.message || fallbackErr);
            }
          );
          return;
        }
        console.warn("Could not load orders from Firestore:", err?.message || err);
      }
    );

    return () => {
      unsubscribeShop();
      if (activeOrdersUnsub) activeOrdersUnsub();
    };
  }, [user, authLoading]);

  // Merge live top-50 orders with any paginated older orders
  useEffect(() => {
    const map = new Map<string, PrintOrder>();
    liveOrders.forEach((o) => { if (o.id) map.set(o.id, o); });
    olderOrders.forEach((o) => { if (o.id && !map.has(o.id)) map.set(o.id, o); });
    setOrders(Array.from(map.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)));
  }, [liveOrders, olderOrders]);

  const handleLoadOlderOrders = async () => {
    if (!user?.uid || !lastLiveOrderSnap || loadingOlderOrders) return;
    setLoadingOlderOrders(true);
    try {
      const PAGE_SIZE = 50;
      const snap = await getDocs(
        query(
          collection(db, 'orders'),
          where('shopId', '==', user.uid),
          orderBy('createdAt', 'desc'),
          startAfter(lastLiveOrderSnap),
          limit(PAGE_SIZE + 1)
        )
      );
      const hasMore = snap.docs.length > PAGE_SIZE;
      const docs = hasMore ? snap.docs.slice(0, PAGE_SIZE) : snap.docs;
      const next = docs.map((d) => ({ id: d.id, ...d.data() } as PrintOrder));
      setOlderOrders((prev) => [...prev, ...next]);
      setLastLiveOrderSnap(docs.length > 0 ? docs[docs.length - 1] : null);
      setHasMoreOlderOrders(hasMore);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'orders');
    } finally {
      setLoadingOlderOrders(false);
    }
  };

  // Background Razorpay reconciliation for recent PAYMENT_PENDING orders (recovers mobile UPI payments even if customer closed their browser)
  const lastReconcileAtRef = useRef<number>(0);
  useEffect(() => {
    if (!user || !shop?.id) return;
    const cutoff = Date.now() - 30 * 60 * 1000;
    const hasRecentPending = orders.some(
      (ord) =>
        ord.paymentStatus !== 'PAID' &&
        ord.status !== 'Cancelled' &&
        Number(ord.createdAt || 0) > cutoff &&
        Boolean((ord as any).razorpayOrderId)
    );
    if (!hasRecentPending) return;

    const runReconcile = async () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      const now = Date.now();
      if (now - lastReconcileAtRef.current < 28_000) return;
      lastReconcileAtRef.current = now;
      try {
        const idToken = await user.getIdToken();
        await fetch(`/api/shops/${encodeURIComponent(shop.id)}/reconcile-pending-payments`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
        });
      } catch {}
    };

    void runReconcile();
    const timer = setInterval(() => {
      void runReconcile();
    }, 30_000);
    return () => clearInterval(timer);
  }, [user, shop?.id, orders]);

  // Sync shop's verified paidOrderCount (for the 20-order fee-free quota) if missing or behind
  const lastQuotaSyncCountRef = useRef<number>(-1);
  useEffect(() => {
    if (!user || !shop?.id) return;
    const realPaidLoadedCount = orders.filter(
      (ord) =>
        isPaidOrder(ord) &&
        !ord.testModeNoPayment &&
        ord.paymentMode !== 'testing_free' &&
        Number(ord.price || 0) > 0
    ).length;
    const recorded = Number(shop.paidOrderCount ?? -1);
    if (recorded >= realPaidLoadedCount && recorded >= 0) return;
    if (lastQuotaSyncCountRef.current === realPaidLoadedCount) return;
    lastQuotaSyncCountRef.current = realPaidLoadedCount;

    let cancelled = false;
    (async () => {
      try {
        const idToken = await user.getIdToken();
        if (cancelled) return;
        await fetch(`/api/shops/${encodeURIComponent(shop.id)}/plan-usage`, {
          headers: { Authorization: `Bearer ${idToken}` },
        });
      } catch {}
    })();
    return () => {
      cancelled = true;
    };
  }, [user, shop?.id, shop?.paidOrderCount, orders]);

  // Real-Time Firestore Relay Sync + Local Agent Check
  useEffect(() => {
    const t = setInterval(() => setPrinterNowTick(Date.now()), 10_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!shop?.id) return;
    const relayDocId = getRelayDocId(shop.id);
    const unsub = onSnapshot(
      doc(db, 'device_sessions', relayDocId),
      (snap) => {
        if (!snap.exists()) {
          relaySnapshotRef.current = null;
          setRelaySnapshotData((prev: any) => (prev === null ? prev : null));
          syncBridgeOnlineState(false);
          return;
        }
        const data = snap.data() as any;
        const lastPing = Number(data?.lastPing || 0);
        const cloudOnline = lastPing > 0 && Date.now() - lastPing < RELAY_ONLINE_TIMEOUT_MS;
        const localStillAlive =
          Boolean((window as any).electronAPI?.isElectron) ||
          Date.now() - lastLocalAliveAtRef.current < 35_000;

        // If local agent was just verified live and Firestore ping is missing/stale, keep local live snapshot
        if (!cloudOnline && localStillAlive && relaySnapshotRef.current) {
          relaySnapshotRef.current = {
            ...data,
            ...relaySnapshotRef.current,
            lastPing: Math.max(lastPing, lastLocalAliveAtRef.current),
          };
        } else {
          relaySnapshotRef.current = data;
          setRelaySnapshotData(data);
        }

        const online = cloudOnline || localStillAlive;
        syncBridgeOnlineState(online);
        if (data?.version) setAgentVersion(String(data.version));
        setLastAgentError(String(data?.lastOrderError || ''));

        if (data?.lastOrderDoneId && data.lastOrderDoneId !== lastHandledOrderDoneRef.current) {
          const isInitial = lastHandledOrderDoneRef.current === '';
          lastHandledOrderDoneRef.current = String(data.lastOrderDoneId);
          if (!isInitial) {
            if (data?.lastOrderError) {
              toast.error(String(data.lastOrderError), { duration: 7000 });
            } else if (data?.lastOrderMessage) {
              toast.success(String(data.lastOrderMessage));
              setAutoPrintedCount((prev) => prev + 1);
            }
          }
        }

        if (online) {
          const savedShopNames = new Set(
            shopPrintersRef.current.map((p: any) => String(p?.name || '').trim().toLowerCase()).filter(Boolean)
          );
          const rawDeleted = loadDeletedPrinterNames(shop.id);
          const prunedDeleted = rawDeleted.filter((n) => !savedShopNames.has(n));
          if (prunedDeleted.length !== rawDeleted.length) {
            saveDeletedPrinterNames(shop.id, prunedDeleted);
          }
          const deletedSet = new Set(prunedDeleted);
          const nonFake = parseRelayPrinters(data);
          let visibleRaw = nonFake.filter((p: any) => !deletedSet.has(p.name.toLowerCase()));
          if (visibleRaw.length === 0 && nonFake.length > 0 && shopPrintersRef.current.length === 0) {
            visibleRaw = nonFake;
            saveDeletedPrinterNames(shop.id, []);
          }
          const cleaned = visibleRaw.map((p: any) => ({
            id: p.id || `prn_${p.name.replace(/[^a-zA-Z0-9]/g, '_')}`,
            name: p.name,
            colorMode: 'both' as PrinterColorMode,
            mappedServices: ['Black & White Printing', 'Color Printing'],
            testPrinted: true,
            isDefault: Boolean(p.isDefault),
            status: p.status,
            isReady: p.isReady,
          }));
          if (cleaned.length > 0) {
            let nextMergedForSync: any[] | null = null;
            setEditPrinters((prev) => {
              const prevSig = prev
                .map((x: any) => `${x.name}:${Boolean(x.isDefault)}:${x.status || ''}:${x.isReady !== false}`)
                .join('|');
              const nextSig = cleaned
                .map((x: any) => `${x.name}:${Boolean(x.isDefault)}:${x.status || ''}:${x.isReady !== false}`)
                .join('|');
              const prevMap = new Map<string, (typeof prev)[number]>(
                prev.map((x) => [x.name.toLowerCase(), x])
              );
              const merged = cleaned.map((c: any) => {
                const existing = prevMap.get(c.name.toLowerCase());
                if (!existing) return c;
                const mode = getPrinterColorMode(existing);
                return {
                  ...c,
                  id: existing.id || c.id,
                  colorMode: mode,
                  mappedServices: mappedServicesForColorMode(mode),
                };
              });
              nextMergedForSync = merged;
              try {
                localStorage.setItem('eaziprints_saved_printers', JSON.stringify(merged));
              } catch (_) {}
              if (prevSig === nextSig) return prev;
              return merged;
            });
            if (nextMergedForSync && shopPrintersRef.current.length === 0) {
              shopPrintersRef.current = nextMergedForSync;
              setDoc(
                doc(db, 'shops', shop.id),
                { printers: nextMergedForSync, paperSizes: ['A4'], updatedAt: Date.now() },
                { merge: true }
              ).catch(() => {});
            }
          }
        }
      },
      () => {}
    );
    return () => unsub();
  }, [shop?.id]);

  // Live Local Agent (127.0.0.1:17777) + Electron Check
  useEffect(() => {
    let isMounted = true;
    const pollLocalHardware = async () => {
      const deletedSet = new Set(loadDeletedPrinterNames(shop?.id || ''));

      // 1. Check Self-Contained Local Printer Agent (127.0.0.1:17777)
      try {
        const res = await fetch(`${LOCAL_AGENT_URL}/status`, { signal: AbortSignal.timeout(2500) });
        if (res.ok && isMounted) {
          const data = await res.json();
          if (data?.ok) {
            const now = Date.now();
            lastLocalAliveAtRef.current = now;
            syncBridgeOnlineState(true);
            if (data.version) setAgentVersion(String(data.version));
            if (data.lastOrderError) {
              setLastAgentError(String(data.lastOrderError));
            } else if (data.cloudSynced === false && data.cloudError) {
              setLastAgentError(`Background cloud sync paused (${String(data.cloudError)}). Closing tabs may show printer offline.`);
            } else if (data.cloudSynced === true) {
              setLastAgentError((prev) => (prev.startsWith('Background cloud sync paused') ? '' : prev));
            }
            const savedShopNames = new Set(
              shopPrintersRef.current.map((p: any) => String(p?.name || '').trim().toLowerCase()).filter(Boolean)
            );
            const nonFakeRaw = (data.printers || []).filter(
              (p: any) => p?.name && !isFakeMockPrinter(p.name)
            );
            let filteredRaw = nonFakeRaw.filter(
              (p: any) => savedShopNames.has(p.name.toLowerCase()) || !deletedSet.has(p.name.toLowerCase())
            );
            if (filteredRaw.length === 0 && nonFakeRaw.length > 0 && shopPrintersRef.current.length === 0) {
              filteredRaw = nonFakeRaw;
              saveDeletedPrinterNames(shop?.id || '', []);
            }
            const effectivePrinters =
              filteredRaw.length > 0
                ? filteredRaw
                : shopPrintersRef.current.filter((p: any) => p?.name && !isFakeMockPrinter(p.name));
            const nextPrintersJson = JSON.stringify(effectivePrinters);
            const syntheticRelay = {
              shopId: shop?.id || data.shopId || '',
              hostName: data.hostName || 'Windows PC',
              platform: data.platform || 'win32',
              version: data.version || AGENT_VERSION,
              lastPing: now,
              printersJson: nextPrintersJson,
            };
            const curPing = Number(relaySnapshotRef.current?.lastPing || 0);
            const printersChanged = relaySnapshotRef.current?.printersJson !== nextPrintersJson;
            if (!curPing || now - curPing >= 20_000 || printersChanged || data.cloudSynced === false) {
              relaySnapshotRef.current = { ...(relaySnapshotRef.current || {}), ...syntheticRelay };
              setRelaySnapshotData((prev: any) => ({ ...(prev || {}), ...syntheticRelay }));
            }
            if (
              shop?.id &&
              (data.cloudSynced === false ||
                (printersChanged && effectivePrinters.length > 0) ||
                now - lastCloudMirrorAtRef.current >= 45_000)
            ) {
              lastCloudMirrorAtRef.current = now;
              setDoc(doc(db, 'device_sessions', getRelayDocId(shop.id)), syntheticRelay, { merge: true }).catch(() => {});
            }
            const cleaned = filteredRaw
              .map((p: any) => ({
                id: p.id || `prn_${p.name.replace(/[^a-zA-Z0-9]/g, '_')}`,
                name: p.name,
                colorMode: 'both' as PrinterColorMode,
                mappedServices: ['Black & White Printing', 'Color Printing'],
                testPrinted: true,
                isDefault: Boolean(p.isDefault),
                status: p.status,
                isReady: p.isReady,
              }));
            if (cleaned.length > 0) {
              let nextMergedForSync: any[] | null = null;
              setEditPrinters((prev) => {
                const prevSig = prev
                  .map((x: any) => `${x.name}:${Boolean(x.isDefault)}:${x.status || ''}:${x.isReady !== false}`)
                  .join('|');
                const nextSig = cleaned
                  .map((x: any) => `${x.name}:${Boolean(x.isDefault)}:${x.status || ''}:${x.isReady !== false}`)
                  .join('|');
                const prevMap = new Map<string, (typeof prev)[number]>(
                  prev.map((x) => [x.name.toLowerCase(), x])
                );
                const merged = cleaned.map((c: any) => {
                  const existing = prevMap.get(c.name.toLowerCase());
                  if (!existing) return c;
                  const mode = getPrinterColorMode(existing);
                  return {
                    ...c,
                    id: existing.id || c.id,
                    colorMode: mode,
                    mappedServices: mappedServicesForColorMode(mode),
                  };
                });
                nextMergedForSync = merged;
                if (prevSig !== nextSig) {
                  try {
                    localStorage.setItem('eaziprints_saved_printers', JSON.stringify(merged));
                  } catch (_) {}
                  return merged;
                }
                return prev;
              });
              if (shop?.id && nextMergedForSync && shopPrintersRef.current.length === 0) {
                shopPrintersRef.current = nextMergedForSync;
                setDoc(
                  doc(db, 'shops', shop.id),
                  { printers: nextMergedForSync, paperSizes: ['A4'], updatedAt: Date.now() },
                  { merge: true }
                ).catch(() => {});
              }
            }
            return;
          }
        }
      } catch (_) {}

      // 2. Check Native Electron Spooler if running inside desktop app
      const electronAPI = (window as any).electronAPI;
      if (electronAPI?.getWindowsPrinters) {
        try {
          const res = await electronAPI.getWindowsPrinters();
          if (res?.success && res.printers && isMounted) {
            lastLocalAliveAtRef.current = Date.now();
            const real = res.printers.filter((p: any) => !isFakeMockPrinter(p.name) && !deletedSet.has(p.name.toLowerCase()));
            if (real.length > 0) {
              handlePrintersImportedDashboard(real, false);
            }
            syncBridgeOnlineState(true);
            return;
          }
        } catch (_) {}
      }

      if (isMounted) {
        syncBridgeOnlineState();
      }
    };

    pollLocalHardware();
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      pollLocalHardware();
    }, 15_000);
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [user, shop?.id]);

  useEffect(() => {
    if (shop) {
      setEditName(shop.name || '');
      setEditPhone(shop.phone || '');
      setEditAddress(shop.address || '');
      setEditCity(shop.city || '');
      setEditDistrict(shop.district || '');
      setEditPinCode(shop.pinCode || '');
      const isLegacyDemoLoc = Boolean(
        shop.location &&
        Math.abs(shop.location.lat - 9.9312) < 0.0001 &&
        Math.abs(shop.location.lng - 76.2673) < 0.0001
      );
      const isLegacyDemoLink =
        (shop.mapLink || '').trim() === 'https://www.google.com/maps?q=9.9312,76.2673';
      setEditLocation(isLegacyDemoLoc ? undefined : shop.location);
      setEditMapLink(isLegacyDemoLink ? '' : (shop.mapLink || ''));
      setEditLogo(shop.logo || null);
      setLogoLoadFailed(false);
      setEditCover(shop.coverImage || null);
      setEditServices(shop.services || ['Black & White Printing', 'Color Printing']);
      const rawDeleted = loadDeletedPrinterNames(shop.id);
      if (shop.printers && shop.printers.length > 0) {
        const cleaned = shop.printers.filter((p) => p?.name && !isFakeMockPrinter(p.name));
        const configuredNames = new Set(cleaned.map((p) => p.name.toLowerCase()));
        const nextDeleted = rawDeleted.filter((n) => !configuredNames.has(n));
        if (nextDeleted.length !== rawDeleted.length) {
          saveDeletedPrinterNames(shop.id, nextDeleted);
        }
        shopPrintersRef.current = cleaned;
        setEditPrinters((prev) => {
          const prevMap = new Map(prev.map((x) => [x.name.toLowerCase(), x]));
          const merged = cleaned.map((p: any) => {
            const live = prevMap.get(p.name.toLowerCase()) as any;
            return {
              ...p,
              status: p.status ?? live?.status,
              isReady: p.isReady ?? live?.isReady,
              isDefault: p.isDefault ?? live?.isDefault,
            };
          });
          const prevSig = prev.map((x: any) => `${x.id}:${x.name}:${getPrinterColorMode(x)}:${x.status || ''}:${x.isReady !== false}`).join('|');
          const nextSig = merged.map((x: any) => `${x.id}:${x.name}:${getPrinterColorMode(x)}:${x.status || ''}:${x.isReady !== false}`).join('|');
          if (prevSig === nextSig) return prev;
          try {
            localStorage.setItem('eaziprints_saved_printers', JSON.stringify(merged));
          } catch (_) {}
          return merged;
        });
        if (cleaned.length !== shop.printers.length) {
          setDoc(doc(db, 'shops', shop.id), { printers: cleaned, updatedAt: Date.now() }, { merge: true }).catch(() => {});
        }
      } else {
        const deletedSet = new Set(rawDeleted);
        shopPrintersRef.current = [];
        let fallbackPrinters: typeof editPrinters = [];
        // Check live relay snapshot first, then localStorage
        const relayRaw = relaySnapshotRef.current;
        const nonFakeRelay = parseRelayPrinters(relayRaw);
        if (nonFakeRelay.length > 0) {
          const filteredRelay = nonFakeRelay.filter((p: any) => !deletedSet.has(p.name.toLowerCase()));
          const useRelay = filteredRelay.length > 0 ? filteredRelay : nonFakeRelay;
          fallbackPrinters = useRelay.map((p: any) => ({
            id: p.id || `prn_${p.name.replace(/[^a-zA-Z0-9]/g, '_')}`,
            name: p.name,
            colorMode: 'both' as PrinterColorMode,
            mappedServices: ['Black & White Printing', 'Color Printing'],
            testPrinted: true,
            isDefault: Boolean(p.isDefault),
            status: p.status,
            isReady: p.isReady,
          }));
        }
        if (fallbackPrinters.length === 0) {
          try {
            const savedLocal = localStorage.getItem('eaziprints_saved_printers');
            if (savedLocal) {
              const parsed = JSON.parse(savedLocal);
              if (Array.isArray(parsed)) {
                fallbackPrinters = parsed.filter(
                  (p: any) => p?.name && !isFakeMockPrinter(p.name) && !deletedSet.has(p.name.toLowerCase())
                );
              }
            }
          } catch (_) {}
        }
        if (fallbackPrinters.length > 0) {
          shopPrintersRef.current = fallbackPrinters;
          setEditPrinters((prev) => {
            const prevSig = prev.map((x: any) => `${x.id}:${x.name}:${getPrinterColorMode(x)}`).join('|');
            const nextSig = fallbackPrinters.map((x: any) => `${x.id}:${x.name}:${getPrinterColorMode(x)}`).join('|');
            return prevSig === nextSig ? prev : fallbackPrinters;
          });
          try {
            localStorage.setItem('eaziprints_saved_printers', JSON.stringify(fallbackPrinters));
          } catch (_) {}
          setDoc(doc(db, 'shops', shop.id), { printers: fallbackPrinters, updatedAt: Date.now() }, { merge: true }).catch(() => {});
        } else {
          setEditPrinters((prev) => (prev.length === 0 ? prev : []));
        }
      }
      setEditOpeningHours(shop.openingHours || { open: '09:00', close: '18:00' });
      setEditWorkingDays(shop.workingDays || ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']);
    }
  }, [shop]);

  // Auto-open Admin Verification Request popup ONLY when admin explicitly sent a valid request and shop is not yet approved
  useEffect(() => {
    const req = shop?.adminVerificationRequest;
    const isValidExplicitRequest = Boolean(
      shop?.id &&
      shop.status !== 'approved' &&
      req &&
      typeof req === 'object' &&
      typeof req.id === 'string' &&
      req.id.startsWith('req_') &&
      typeof req.message === 'string' &&
      req.message.trim().length > 0 &&
      Number(req.requestedAt || 0) > 0
    );

    if (!isValidExplicitRequest || !req) {
      setShowAdminRequestModal(false);
      return;
    }

    let localDismissed = '';
    try {
      localDismissed = localStorage.getItem(`eaziprints_dismissed_admin_req_${shop!.id}`) || '';
    } catch (_) {}

    if (
      shop!.adminRequestDismissedId !== req.id &&
      dismissedAdminReqId !== req.id &&
      localDismissed !== req.id
    ) {
      setShowAdminRequestModal(true);
    } else {
      setShowAdminRequestModal(false);
    }
  }, [shop?.id, shop?.status, shop?.adminVerificationRequest?.id, shop?.adminVerificationRequest?.message, shop?.adminRequestDismissedId, dismissedAdminReqId]);

  // Sync activeTab with URL ?tab= query param (e.g., /dashboard?tab=printers)
  useEffect(() => {
    const requested = resolveTabFromParam(searchParams.get('tab'));
    if (requested) {
      setActiveTab(requested);
    }
  }, [searchParams]);

  const selectTab = (tab: DashboardTab) => {
    setActiveTab(tab);
    if (searchParams.has('tab') || searchParams.has('onboarding')) {
      setSearchParams({}, { replace: true });
    }
  };

  // Never allow unverified shops to remain on the subscription Plans tab
  const isVerifiedForPricing = isShopVerifiedForPricing(shop, user?.email);
  useEffect(() => {
    if (!isVerifiedForPricing && activeTab === 'plans') {
      setActiveTab('overview');
    }
  }, [isVerifiedForPricing, activeTab]);

  const handleDismissAdminRequest = async (targetTab?: 'settings' | 'payments') => {
    const reqId = shop?.adminVerificationRequest?.id;
    setShowAdminRequestModal(false);
    if (targetTab) {
      setActiveTab(targetTab);
    }
    if (!shop?.id || !reqId) return;

    setDismissedAdminReqId(reqId);
    try {
      localStorage.setItem(`eaziprints_dismissed_admin_req_${shop.id}`, reqId);
    } catch (_) {}
    try {
      await setDoc(
        doc(db, 'shops', shop.id),
        { adminRequestDismissedId: reqId, updatedAt: Date.now() },
        { merge: true }
      );
    } catch (_) {}
  };

  const handlePrintersImportedDashboard = (imported: Array<{ name: string; isDefault?: boolean }>, showToast = true) => {
    const realImported = imported.filter(p => !isFakeMockPrinter(p.name));
    if (realImported.length === 0) return;

    const planIdForLimit: SubscriptionPlanId =
      serverVerifiedPlan || ((shop?.plan || shop?.subscription?.plan || 'free').toLowerCase() as SubscriptionPlanId);
    const maxPrinters = getPlanPrinterLimit(planIdForLimit);
    let trimmedCount = 0;

    const newPrinters = realImported.map((p) => ({
      id: `prn_${p.name.replace(/[^a-zA-Z0-9]/g, '_')}`,
      name: p.name,
      colorMode: 'both' as PrinterColorMode,
      mappedServices: ['Black & White Printing', 'Color Printing'],
      testPrinted: true
    }));
    setEditPrinters(prev => {
      const existingNames = new Set(prev.map(p => p.name.toLowerCase()));
      const filtered = newPrinters.filter(np => !existingNames.has(np.name.toLowerCase()));
      const rawCombined = [...prev, ...filtered].filter(p => !isFakeMockPrinter(p.name));
      const combined = rawCombined.slice(0, maxPrinters);
      trimmedCount = Math.max(0, rawCombined.length - combined.length);
      shopPrintersRef.current = combined;
      try {
        localStorage.setItem('eaziprints_saved_printers', JSON.stringify(combined));
      } catch (_) {}
      const targetShopId = shop?.id || user?.uid;
      if (targetShopId) {
        setDoc(doc(db, 'shops', targetShopId), { printers: combined, updatedAt: Date.now() }, { merge: true }).catch(() => {});
      }
      return combined;
    });
    lastLocalAliveAtRef.current = Date.now();
    syncBridgeOnlineState(true);
    if (trimmedCount > 0) {
      toast.error(`Your plan allows up to ${maxPrinters} printer${maxPrinters === 1 ? '' : 's'}. Upgrade your plan to connect more.`);
    } else if (showToast) {
      toast.success(`Connected ${newPrinters.length} printer(s)! Hardware Spooler active.`);
    }
  };

  const scanLocalPrintersDashboard = async () => {
    setIsScanning(true);
    const toastId = toast.loading("Checking live printer connection...");
    const deletedSet = new Set(loadDeletedPrinterNames(shop?.id || ''));

    // 1. Check Self-Contained Local Agent (127.0.0.1:17777)
    try {
      const res = await fetch(`${LOCAL_AGENT_URL}/status?refresh=1`, { signal: AbortSignal.timeout(2500) });
      if (res.ok) {
        const data = await res.json();
        if (data?.ok) {
          lastLocalAliveAtRef.current = Date.now();
          syncBridgeOnlineState(true);
          const parsed = parseRelayPrinters(data);
          const real = parsed.filter((p: any) => !deletedSet.has(p.name.toLowerCase()));
          if (real.length > 0 || parsed.length > 0) {
            const effective = real.length > 0 ? real : parsed;
            handlePrintersImportedDashboard(effective, false);
            toast.success(`Printer Ready! Found ${effective.length} physical printer${effective.length === 1 ? '' : 's'}.`, { id: toastId });
            setIsScanning(false);
            return;
          }
        }
      }
    } catch (_) {}

    // 2. Check Direct Cloud Relay Sync in Firestore (works inside cross-origin preview iframes)
    if (shop?.id) {
      try {
        const snap = await getDoc(doc(db, 'device_sessions', getRelayDocId(shop.id)));
        if (snap.exists()) {
          const data = snap.data() as any;
          const lastPing = Number(data?.lastPing || 0);
          if (lastPing > 0 && Date.now() - lastPing < RELAY_ONLINE_TIMEOUT_MS) {
            setIsBridgeOnline(true);
            const parsed = parseRelayPrinters(data, shopPrintersRef.current);
            const real = parsed.filter((p: any) => !deletedSet.has(p.name.toLowerCase()));
            const effective = real.length > 0 ? real : parsed;
            if (effective.length > 0) {
              handlePrintersImportedDashboard(effective, false);
              toast.success(`Printer Ready! Connected (${effective.length} physical printer${effective.length === 1 ? '' : 's'}).`, { id: toastId });
              setIsScanning(false);
              return;
            }
            toast.success('Connector is online! Plug in a physical USB or Wi-Fi printer.', { id: toastId });
            setIsScanning(false);
            return;
          }
        }
      } catch (_) {}
    }

    // 3. Check Legacy Cloud Print Relay (/api/relay/status)
    if (user && shop?.id) {
      try {
        const idToken = await user.getIdToken();
        const res = await fetch(`/api/relay/status?shopId=${encodeURIComponent(shop.id)}`, {
          headers: { Authorization: `Bearer ${idToken}` },
        });
        if (res.ok) {
          const data = await res.json();
          setIsBridgeOnline(Boolean(data.online));
          const real = (data.printers || []).filter((p: any) => p?.name && !isFakeMockPrinter(p.name) && !deletedSet.has(p.name.toLowerCase()));
          if (data.online && real.length > 0) {
            handlePrintersImportedDashboard(real, false);
            toast.success(`Live Relay connected (${real.length} physical printer${real.length === 1 ? '' : 's'})!`, { id: toastId });
            setIsScanning(false);
            return;
          }
        }
      } catch (_) {}
    }

    // 2. Native Electron Windows Spooler detection
    if (window.electronAPI?.getWindowsPrinters) {
      try {
        const res = await window.electronAPI.getWindowsPrinters();
        if (res.success && res.printers) {
          const real = res.printers.filter(p => !isFakeMockPrinter(p.name));
          if (real.length > 0) {
            handlePrintersImportedDashboard(real, true);
            setIsBridgeOnline(true);
            toast.success(`Found ${real.length} connected Windows printer(s)!`, { id: toastId });
            setIsScanning(false);
            return;
          }
        }
      } catch (e: any) {
        console.warn('Native printer scan error:', e);
      }
    }

    // 3. Fallback to local PrintBridge port 1337
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2000);
      const response = await fetch('http://127.0.0.1:1337/printers', { signal: controller.signal });
      clearTimeout(timeoutId);
      
      const contentType = response.headers.get('content-type') || '';
      if (response.ok && contentType.includes('application/json')) {
        const data = await response.json();
        const list = Array.isArray(data) ? data : data.printers || [];
        const real = list.filter((p: any) => !isFakeMockPrinter(typeof p === 'string' ? p : p.name));
        if (real.length > 0) {
          handlePrintersImportedDashboard(real);
          setIsBridgeOnline(true);
          toast.success(`Found ${real.length} printer(s)!`, { id: toastId });
          setIsScanning(false);
          return;
        }
      }
    } catch (_) {}

    // Never inject fake mock printers — guide user to 1-click setup instead
    toast('No active printer connector detected yet. Opening printer setup.', { id: toastId });
    setShowBridgeModal(true);
    setIsScanning(false);
  };

  const removePrinterDashboard = (id: string) => {
    const printerToRemove = editPrinters.find(p => p.id === id);
    const updated = editPrinters.filter(p => p.id !== id);
    setEditPrinters(updated);
    try {
      localStorage.setItem('eaziprints_saved_printers', JSON.stringify(updated));
      if (updated.length === 0) {
        localStorage.removeItem('eaziprints_bridge_online');
        setIsBridgeOnline(false);
      }
    } catch (_) {}
    if (shop?.id) {
      setDoc(doc(db, 'shops', shop.id), { printers: updated, updatedAt: Date.now() }, { merge: true })
        .then(() => toast.success(`Deleted "${printerToRemove?.name || 'printer'}" and synced!`))
        .catch((e) => console.error("Error updating printers in Firestore:", e));
    } else {
      toast.success('Printer removed');
    }
  };

  const updatePrinterDashboard = (id: string, updates: any) => {
    setEditPrinters(editPrinters.map(p => p.id === id ? { ...p, ...updates } : p));
  };

  const testPrintDashboard = async (id: string) => {
    const printer = editPrinters.find(p => p.id === id) || editPrinters[0];
    updatePrinterDashboard(id, { testPrinted: true });
    const toastId = toast.loading(`Sending test page to ${printer?.name || 'printer'}...`);

    // 1. Direct Local Agent Test Print (127.0.0.1:17777 — Instant, Zero Popups!)
    try {
      const localToken = getOrCreateLocalAgentToken(shop?.id || 'shop');
      const lRes = await fetch(`${LOCAL_AGENT_URL}/test-print`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-EaziPrints-Token': localToken,
        },
        body: JSON.stringify({ printerName: printer?.name || '' }),
        signal: AbortSignal.timeout(2500),
      });
      if (lRes.ok) {
        toast.success(`Test page printed on ${printer?.name || 'your printer'}! Check tray.`, { id: toastId });
        return;
      }
    } catch (_) {}

    // 2. Cloud Firestore Relay Test Print (Works inside preview iframes & across any network!)
    if (shop?.id && isBridgeOnline) {
      try {
        const localToken = getOrCreateLocalAgentToken(shop.id);
        await setDoc(
          doc(db, 'device_sessions', getRelayDocId(shop.id)),
          {
            testJobJson: JSON.stringify({
              id: `t_${Date.now()}`,
              printerName: printer?.name || '',
              token: localToken,
              requestedAt: Date.now(),
            }),
          },
          { merge: true }
        );
        toast.success(`Test page dispatched to ${printer?.name || 'your printer'}! Printing in ~3 seconds.`, { id: toastId });
        return;
      } catch (_) {}
    }

    // 2. Native Electron printTestPage
    if (window.electronAPI?.printTestPage && printer?.name) {
      try {
        const res = await window.electronAPI.printTestPage(printer.name);
        if (res.success) {
          toast.success(`Test page printed on ${printer.name}! Check tray.`, { id: toastId });
          return;
        }
      } catch (err: any) {
        console.warn('Electron test print note:', err);
      }
    }

    // 3. Fallback to local PrintBridge
    try {
      const res = await fetch(`http://127.0.0.1:1337/test-print?printer=${encodeURIComponent(printer?.name || '')}`);
      if (res.ok) {
        toast.success("Test sheet dispatched to printer!", { id: toastId });
        return;
      }
    } catch (_) {}

    // 4. In-Browser Print Dialog Fallback
    try {
      printTestPageInBrowser(printer?.name || 'Physical Printer');
      toast.success(`Browser print dialog opened for ${printer?.name || 'printer'}.`, { id: toastId });
    } catch (err: any) {
      toast.error("Printer test dispatch failed. Check printer connection.", { id: toastId });
    }
  };

  const handleCoverUploadDashboard = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user || !shop) return;
    const toastId = toast.loading("Saving store banner...");
    try {
      const dataUrl = await prepareShopBannerDataUrl(file);
      setEditCover(dataUrl);
      await setDoc(
        doc(db, 'shops', shop.id),
        { coverImage: dataUrl, updatedAt: Date.now() },
        { merge: true }
      );
      toast.success("Store banner saved!", { id: toastId });
    } catch (err: any) {
      toast.error(err?.message || "Failed to save store banner", { id: toastId });
    }
  };

  const handleLogoUploadDashboard = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user || !shop) return;
    const toastId = toast.loading("Saving store logo...");
    try {
      const dataUrl = await prepareShopLogoDataUrl(file);
      setLogoLoadFailed(false);
      setEditLogo(dataUrl);
      await setDoc(
        doc(db, 'shops', shop.id),
        { logo: dataUrl, updatedAt: Date.now() },
        { merge: true }
      );
      toast.success("Store logo saved!", { id: toastId });
    } catch (err: any) {
      toast.error(err?.message || "Failed to save store logo", { id: toastId });
    }
  };

  const handleRemoveLogoDashboard = async () => {
    if (!shop) return;
    setEditLogo(null);
    setLogoLoadFailed(false);
    try {
      await setDoc(doc(db, 'shops', shop.id), { logo: null, updatedAt: Date.now() }, { merge: true });
      toast.success("Store logo removed");
    } catch (err: any) {
      toast.error(err?.message || "Failed to remove logo");
    }
  };

  const handleRemoveCoverDashboard = async () => {
    if (!shop) return;
    setEditCover(null);
    try {
      await setDoc(doc(db, 'shops', shop.id), { coverImage: null, updatedAt: Date.now() }, { merge: true });
      toast.success("Store banner removed");
    } catch (err: any) {
      toast.error(err?.message || "Failed to remove banner");
    }
  };

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shop) return;

    const cleanCity = editCity.trim();
    const cleanDistrict = editDistrict.trim();
    const cleanMapLink = editMapLink.trim();

    if (!cleanCity) {
      toast.error('Please enter your City / Town name.');
      return;
    }
    if (!cleanDistrict) {
      toast.error('Please select your District from the list.');
      return;
    }
    if (!cleanMapLink || !isValidGoogleMapsLink(cleanMapLink)) {
      toast.error('Please enter a valid Google Maps link for your shop (required for verification).');
      return;
    }

    setSavingSettings(true);
    const toastId = toast.loading("Saving changes...");
    
    try {
      const parsedCoords = parseCoordsFromMapLink(cleanMapLink);
      const shopData: Record<string, any> = {
        name: editName.trim(),
        phone: editPhone.trim(),
        address: editAddress.trim(),
        city: cleanCity,
        district: cleanDistrict,
        pinCode: editPinCode.trim(),
        location: parsedCoords || editLocation || null,
        mapLink: cleanMapLink,
        logo: editLogo,
        coverImage: editCover,
        services: editServices,
        paperSizes: ['A4'],
        printers: editPrinters,
        openingHours: editOpeningHours,
        workingDays: editWorkingDays,
        razorpayKeyId: shop?.razorpayKeyId || '',
        razorpayEnabled: getShopPaymentCollectionMode(shop) === 'direct_handover' ? false : shop?.razorpayEnabled !== false,
        paymentCollectionMode: getShopPaymentCollectionMode(shop),
        upiId: shop?.upiId || '',
        upiName: shop?.upiName || '',
        upiEnabled: Boolean(shop?.upiEnabled),
        ...(shop?.adminVerificationRequest?.id
          ? { adminRequestDismissedId: shop.adminVerificationRequest.id }
          : {}),
        updatedAt: Date.now()
      };
      
      await setDoc(doc(db, 'shops', shop.id), shopData, { merge: true });
      if (user) {
        user.getIdToken()
          .then((token) =>
            syncShopAccountSignals(token, {
              phone: shopData.phone || shop.phone,
              district: shopData.district || shopData.city,
              printers: shopData.printers,
            })
          )
          .catch(() => {});
      }
      if (shop?.adminVerificationRequest?.id) {
        setDismissedAdminReqId(shop.adminVerificationRequest.id);
        setShowAdminRequestModal(false);
        try {
          localStorage.setItem(`eaziprints_dismissed_admin_req_${shop.id}`, shop.adminVerificationRequest.id);
        } catch (_) {}
      }
      toast.success("Shop profile updated successfully!", { id: toastId });
    } catch (err: any) {
      toast.error(`Error: ${err.message || err}`, { id: toastId });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSavePaymentCollectionMode = async (mode: PaymentCollectionMode) => {
    if (!shop || !user) return;
    setSavingPaymentMode(true);
    const toastId = toast.loading(
      mode === 'direct_handover'
        ? 'Switching to Pay Directly at Shop...'
        : 'Switching to Full Automatic Online Payments...'
    );
    try {
      const idToken = await user.getIdToken();
      const res = await fetch(`/api/shops/${encodeURIComponent(shop.id)}/payment-settings`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          paymentCollectionMode: mode,
          razorpayEnabled: mode === 'automatic_pg',
          razorpayKeyId: shop.razorpayKeyId || '',
          upiEnabled: Boolean(shop.upiEnabled),
          upiId: shop.upiId || '',
          upiName: shop.upiName || '',
          cashOnCounterEnabled: mode === 'direct_handover',
        }),
      });
      const data = await parseResponseJson(res, 'Could not update payment mode');
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to update payment mode');
      }
      setShop((prev) =>
        prev
          ? {
              ...prev,
              paymentCollectionMode: mode,
              razorpayEnabled: mode === 'automatic_pg',
              cashOnCounterEnabled: mode === 'direct_handover',
            }
          : prev
      );
      toast.success(
        mode === 'direct_handover'
          ? 'Updated! Online payment gateway is now disabled. Customers will pay at your counter.'
          : 'Updated! Full automatic online payment & auto-print is now active.',
        { id: toastId }
      );
    } catch (err: any) {
      toast.error(err?.message || 'Could not update payment mode', { id: toastId });
    } finally {
      setSavingPaymentMode(false);
    }
  };

  const handleMarkCashCollected = async (order: PrintOrder) => {
    if (!order.id || !user) return;
    setMarkingCashOrderId(order.id);
    const toastId = toast.loading(`Confirming cash collection for #${order.token}...`);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch(`/api/orders/${encodeURIComponent(order.id)}/mark-cash-collected`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
      });
      const data = await parseResponseJson(res, 'Could not confirm cash collection');
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to confirm cash collection');
      }
      toast.success(
        data.serverDispatched
          ? `Cash collected for #${order.token}! Printing started.`
          : `Cash collected for #${order.token}! Ready to print.`,
        { id: toastId }
      );
      if (!data.serverDispatched) {
        await triggerLiveAutoPrint(order, true);
      }
    } catch (err: any) {
      toast.error(err?.message || 'Could not confirm cash collection', { id: toastId });
    } finally {
      setMarkingCashOrderId(null);
    }
  };

  // Verified online-paid or cash-collected orders (used strictly for revenue & Sunday UPI settlements)
  const paidOrders = orders.filter(isPaidOrder);
  // Active dashboard orders include uncollected direct-handover counter orders so shop staff can collect & print
  const activeOrders = orders.filter(
    (o) => isPaidOrder(o) || ((o as any).paymentMode === 'direct_handover' && o.status !== 'Cancelled')
  );
  const currentPaymentMode: PaymentCollectionMode = getShopPaymentCollectionMode(shop);

  // Live hardware printer readiness (evaluated from active relay heartbeat + hardware fault codes)
  const configuredPrintersFallback = editPrinters.length > 0 ? editPrinters : shop?.printers;
  const printerReadiness = evaluateRelayPrinterReadiness(
    relaySnapshotData,
    printerNowTick,
    configuredPrintersFallback
  );

  const isToday = (timestamp?: number) => {
    if (!timestamp) return false;
    const d = new Date(timestamp);
    const now = new Date();
    return d.getDate() === now.getDate() &&
           d.getMonth() === now.getMonth() &&
           d.getFullYear() === now.getFullYear();
  };

  // Metrics (show today's exact shop earnings from verified paid orders only)
  const todayRevenue = paidOrders
    .filter((curr) => isToday((curr as any).paidAt || curr.createdAt))
    .reduce((acc, curr) => {
      const breakdown = getOrderSettlementBreakdown(curr);
      return acc + (breakdown.isPaid ? breakdown.shopNet : 0);
    }, 0);

  const waitingOrders = activeOrders.filter(o => o.status === 'Payment Complete' || o.status === 'Waiting' || o.status === 'Uploaded');
  const processingOrders = activeOrders.filter(o => o.status === 'Printing Started' || o.status === 'Printing Completed');
  const readyOrders = activeOrders.filter(o => o.status === 'Ready for Pickup');
  const completedOrdersAll = activeOrders.filter(o => o.status === 'Completed');
  const completedToday = completedOrdersAll.filter(o => isToday(o.createdAt));

  const totalTimeSavedMinutes = calculateTotalTimeSavedMinutes(paidOrders);
  const todayTimeSavedMinutes = calculateTotalTimeSavedMinutes(
    paidOrders.filter((curr) => isToday((curr as any).paidAt || curr.createdAt))
  );
  const totalTimeSavedLabel = formatTimeSaved(totalTimeSavedMinutes);
  const todayTimeSavedLabel = formatTimeSaved(todayTimeSavedMinutes);

  // Plan limits: Free = 10/day (calendar day), Starter = 400/mo, Growth = 500/mo, Business = Unlimited
  const activePlanId: SubscriptionPlanId =
    serverVerifiedPlan || ((shop?.plan || shop?.subscription?.plan || 'free').toLowerCase() as SubscriptionPlanId);
  const currentPlanConfig = PARTNER_PLANS[activePlanId] || PARTNER_PLANS.free;
  const printerLimit = getPlanPrinterLimit(activePlanId);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfCurrentMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const isDailyFreePlan = activePlanId === 'free';
  const billingCycleStart = isDailyFreePlan
    ? startOfToday
    : shop?.subscription?.periodStart && shop.subscription.periodStart <= Date.now()
    ? shop.subscription.periodStart
    : startOfCurrentMonth;
  const currentWindowBillableOrders = activeOrders.filter(
    (o) =>
      (o.createdAt || 0) >= billingCycleStart &&
      (isSuccessfulPrintOrder(o) || ((o as any).paymentMode === 'direct_handover' && o.status !== 'Uploaded' && o.status !== 'Cancelled'))
  );
  const ordersUsed = currentWindowBillableOrders.length;
  const orderLimit = !isVerifiedForPricing
    ? null
    : isDailyFreePlan
    ? FREE_DAILY_ORDER_LIMIT
    : currentPlanConfig.orderLimit;
  const ordersRemaining = orderLimit !== null ? Math.max(0, orderLimit - ordersUsed) : null;
  const isOrderLimitReached = isVerifiedForPricing && orderLimit !== null && ordersUsed >= orderLimit;
  const usagePercent =
    orderLimit !== null && orderLimit > 0
      ? Math.min(100, Math.round((ordersUsed / orderLimit) * 100))
      : 100;

  // Show all loaded active orders (online-paid + pay-at-shop counter orders)
  const retainedOrders = activeOrders;
  const filteredOrders = retainedOrders.filter(o => {
    if (orderFilter === 'waiting') return o.status === 'Payment Complete' || o.status === 'Waiting' || o.status === 'Uploaded';
    if (orderFilter === 'processing') return o.status === 'Printing Started' || o.status === 'Printing Completed';
    if (orderFilter === 'ready') return o.status === 'Ready for Pickup';
    if (orderFilter === 'completed') return o.status === 'Completed';
    return true;
  });

  if (authLoading || loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[380px] p-8 bg-white rounded-2xl border border-slate-200/80 shadow-xs">
        <Loader2 className="w-7 h-7 text-indigo-600 animate-spin mb-3" />
        <p className="text-slate-500 text-xs font-semibold uppercase tracking-wider">Loading Partner Dashboard...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-md mx-auto my-14 bg-white rounded-2xl border border-slate-200/80 p-8 shadow-sm text-center space-y-5 relative overflow-hidden">
        {/* Subtle loading overlay when partner signing in */}
        {partnerSigningIn && (
          <div className="absolute inset-0 z-10 bg-white/85 backdrop-blur-[2px] rounded-2xl flex flex-col items-center justify-center p-6 text-center space-y-3 animate-fade-in">
            <div className="w-12 h-12 rounded-2xl bg-indigo-50 border border-indigo-200 flex items-center justify-center text-indigo-600 shadow-sm">
              <Loader2 className="w-6 h-6 animate-spin" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-slate-900 tracking-tight">Verifying Partner Account</h4>
              <p className="text-xs text-slate-500 mt-0.5">Authenticating with Google Services...</p>
            </div>
            <div className="w-48 h-1.5 bg-slate-100 rounded-full overflow-hidden border border-slate-200">
              <div className="h-full w-2/5 bg-gradient-to-r from-indigo-500 to-indigo-600 rounded-full animate-progress" />
            </div>
          </div>
        )}

        <div className="w-14 h-14 bg-indigo-50 border border-indigo-100 text-indigo-600 rounded-2xl flex items-center justify-center mx-auto">
          <Store className="w-7 h-7" />
        </div>
        <div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">Partner Portal</h2>
          <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
            Sign in with your authorized Google account to access your live order queue, payments, and print bridge.
          </p>
        </div>
        <button
          onClick={async () => {
            if (partnerSigningIn) return;
            setPartnerSigningIn(true);
            try {
              await signInWithGoogle();
            } catch (err: any) {
              if (err?.code !== 'auth/popup-closed-by-user' && err?.code !== 'auth/cancelled-popup-request') {
                toast.error(err?.message || 'Sign in failed');
              }
            } finally {
              setPartnerSigningIn(false);
            }
          }}
          disabled={partnerSigningIn}
          aria-busy={partnerSigningIn}
          className={`w-full relative overflow-hidden inline-flex items-center justify-center gap-2.5 font-semibold px-5 py-3 rounded-xl transition text-xs cursor-pointer shadow-xs ${
            partnerSigningIn
              ? 'bg-slate-800 text-slate-200 ring-2 ring-indigo-500/40 cursor-not-allowed shadow-inner'
              : 'bg-slate-900 hover:bg-slate-800 text-white disabled:opacity-60'
          }`}
        >
          {partnerSigningIn ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin text-indigo-400 shrink-0" />
              <span className="font-bold">Verifying Partner Account...</span>
              {/* Indeterminate In-Flight Progress Bar */}
              <div className="absolute bottom-0 left-0 right-0 h-1 bg-slate-950/80 overflow-hidden rounded-b-xl">
                <div className="h-full w-1/2 bg-gradient-to-r from-indigo-500 via-purple-400 to-indigo-300 animate-progress rounded-full" />
              </div>
            </>
          ) : (
            <>
              <img src="https://www.google.com/favicon.ico" alt="Google" className="w-4 h-4 bg-white rounded-full p-0.5" />
              <span>Sign In as Partner</span>
            </>
          )}
        </button>
      </div>
    );
  }

  if (!shop) {
    return (
      <div className="max-w-lg mx-auto my-12 bg-white rounded-2xl border border-slate-200 p-8 shadow-sm text-center space-y-6">
        <div className="w-14 h-14 bg-indigo-50 border border-indigo-100 text-indigo-600 rounded-2xl flex items-center justify-center mx-auto">
          <Store className="w-7 h-7" />
        </div>
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-600">Partner Registration</p>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight mt-1">
            Create Your Print Shop Account
          </h2>
          <p className="text-xs text-slate-500 mt-2 leading-relaxed max-w-sm mx-auto">
            Complete your shop details, print rates, and UPI payout ID so customers can scan your counter QR and print directly.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2 text-left bg-slate-50 border border-slate-100 rounded-xl p-3.5 text-[11px]">
          <div>
            <p className="font-bold text-slate-800">1. Shop Details</p>
            <p className="text-slate-500 mt-0.5">Name, address & hours</p>
          </div>
          <div>
            <p className="font-bold text-slate-800">2. Rates &amp; UPI</p>
            <p className="text-slate-500 mt-0.5">Print rates &amp; weekly payout</p>
          </div>
          <div>
            <p className="font-bold text-slate-800">3. Go Live</p>
            <p className="text-slate-500 mt-0.5">Print your counter QR</p>
          </div>
        </div>

        <div className="pt-1">
          <Link
            to="/shop-setup"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold px-6 py-3 rounded-xl text-xs transition shadow-sm"
          >
            <Store className="w-4 h-4" />
            <span>Create Shop Account</span>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 max-w-6xl mx-auto pb-24">

      {/* Branded Printable Counter QR Standee Modal */}
      <CounterQRPosterModal
        isOpen={showQRModal}
        onClose={() => setShowQRModal(false)}
        shopId={shop.id}
        shopName={shop.name}
        shopCity={shop.city || shop.district || ''}
        connectedPrinterName={editPrinters[0]?.name || printerReadiness.printerName}
        isPrinterOnline={isBridgeOnline || printerReadiness.online}
      />

      {/* Admin Verification Details Request Auto-Popup Modal */}
      {showAdminRequestModal && shop.adminVerificationRequest && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
          onClick={() => handleDismissAdminRequest()}
        >
          <div
            className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-amber-200 overflow-hidden animate-fade-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-amber-50 border-b border-amber-200 flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-xs">
                  <MessageSquareWarning className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-amber-800">
                    Message from EaziPrints Verification Team
                  </p>
                  <h3 className="text-sm font-black text-slate-900 mt-0.5">
                    {shop.adminVerificationRequest.title || 'Details Required for Verification'}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleDismissAdminRequest()}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-amber-100/70 transition cursor-pointer"
                aria-label="Close message"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                {shop.adminVerificationRequest.message}
              </div>

              {shop.adminVerificationRequest.requestedAt && (
                <p className="text-[11px] text-slate-400">
                  Sent on{' '}
                  {new Date(shop.adminVerificationRequest.requestedAt).toLocaleString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </p>
              )}

              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => handleDismissAdminRequest()}
                  className="flex-1 py-2.5 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleDismissAdminRequest(
                      shop.adminVerificationRequest?.category === 'upi' ? 'payments' : 'settings'
                    )
                  }
                  className="flex-1 py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition cursor-pointer shadow-xs"
                >
                  Update Details Now
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* In-Dashboard Customer File Preview Modal */}
      <FilePreviewModal
        source={dashboardPreview?.source || null}
        onClose={() => setDashboardPreview(null)}
        onPrintNow={
          dashboardPreview
            ? () => handlePrintSingleFile(dashboardPreview.order, dashboardPreview.fileIndex)
            : undefined
        }
      />

      {/* PENDING VERIFICATION INFO BANNER (shop stays active and usable while admin verifies) */}
      {shop && shop.status === 'pending' && user?.email?.toLowerCase() !== 'edwinmoothedan2006@gmail.com' && (
        <div className="bg-indigo-50/70 border border-indigo-200/80 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Shop Active — Verification in Progress
              </h2>
              <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                <strong>{shop.name}</strong> is ready to use. Connect your printer, print your counter QR, and start accepting orders right away while our team verifies your shop profile.
              </p>
            </div>
          </div>

          <button
            onClick={() => setActiveTab('settings')}
            className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition shrink-0 cursor-pointer"
          >
            Edit Shop Profile
          </button>
        </div>
      )}

      {/* TOP HEADER */}
      <header className="bg-white rounded-2xl border border-slate-200 px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-slate-900 text-white font-semibold flex items-center justify-center text-sm shrink-0 overflow-hidden">
            {shop.logo && !logoLoadFailed ? (
              <img
                src={shop.logo}
                alt={shop.name}
                onError={() => setLogoLoadFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <span>{shop.name ? shop.name.slice(0, 2).toUpperCase() : 'EP'}</span>
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight truncate notranslate" translate="no">
                {shop.name}
              </h1>
              {shop.status === 'pending' && user?.email?.toLowerCase() !== 'edwinmoothedan2006@gmail.com' && (
                <span className="text-xs font-medium text-amber-700 shrink-0">
                  · Pending approval
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 truncate mt-0.5">
              {shop.address || 'Print shop dashboard'}
            </p>
          </div>
        </div>

        {/* Clean Single-Row Header Actions */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={toggleShopOpenStatus}
            className={`px-3 py-2 rounded-lg text-xs font-medium border transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
              shop.isOpen !== false
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
            }`}
            title="Toggle store open or paused for customers"
          >
            <span className={`w-1.5 h-1.5 rounded-full ${shop.isOpen !== false ? 'bg-emerald-600' : 'bg-slate-400'}`} />
            <span>{shop.isOpen !== false ? 'Open' : 'Paused'}</span>
          </button>

          <button
            onClick={() => setShowQRModal(true)}
            className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <QrCode className="w-3.5 h-3.5" />
            <span>Counter QR</span>
          </button>
        </div>
      </header>

      {/* KPI METRIC STRIP */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-col justify-between gap-1.5">
          <span className="text-xs font-medium text-slate-500">Today&apos;s revenue</span>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold text-slate-900 tracking-tight tabular-nums">₹{todayRevenue.toFixed(2)}</span>
            <span className="text-xs text-emerald-700 font-medium">Live</span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-col justify-between gap-1.5">
          <span className="text-xs font-medium text-slate-500">Active queue</span>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold text-slate-900 tracking-tight tabular-nums">{waitingOrders.length + processingOrders.length}</span>
            <span className="text-xs text-slate-500 tabular-nums truncate">
              {waitingOrders.length} new · {processingOrders.length} printing
            </span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-col justify-between gap-1.5">
          <span className="text-xs font-medium text-slate-500">Ready for pickup</span>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold text-slate-900 tracking-tight tabular-nums">{readyOrders.length}</span>
            <span className="text-xs text-slate-500 tabular-nums">{completedToday.length} done</span>
          </div>
        </div>

        {isVerifiedForPricing ? (
          <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-col justify-between gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">Plan usage</span>
              <button
                onClick={() => setActiveTab('plans')}
                className="text-xs text-slate-900 font-medium hover:underline cursor-pointer truncate"
              >
                {activePlanId === 'free' ? 'Free (10/day)' : currentPlanConfig.name}
              </button>
            </div>
            <div>
              <div className="flex items-center justify-between text-xs text-slate-700 font-semibold mb-1.5 tabular-nums">
                <span>
                  {ordersUsed} / {orderLimit === null ? '∞' : orderLimit}
                  {isDailyFreePlan ? ' today' : ''}
                </span>
                <span className={`font-medium ${isOrderLimitReached ? 'text-rose-600' : 'text-slate-500'}`}>
                  {orderLimit === null
                    ? 'Unlimited'
                    : isOrderLimitReached
                    ? 'Limit hit'
                    : `${ordersRemaining} left`}
                </span>
              </div>
              <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    isOrderLimitReached ? 'bg-rose-600' : usagePercent > 80 ? 'bg-amber-500' : 'bg-slate-900'
                  }`}
                  style={{ width: `${Math.min(100, Math.max(4, usagePercent))}%` }}
                />
              </div>
              <p className="text-[11px] text-slate-500 mt-1.5 tabular-nums">
                Printers: <span className="font-semibold text-slate-800">{editPrinters.length} / {printerLimit}</span>
              </p>
            </div>
          </div>
        ) : (
          <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-col justify-between gap-1.5">
            <span className="text-xs font-medium text-slate-500">Account status</span>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-lg font-bold text-slate-900">Active</span>
              <span className="text-xs text-slate-500">Pending review</span>
            </div>
          </div>
        )}
      </div>

      {/* MINIMAL TIME SAVED BAR */}
      <div className="flex items-center justify-between gap-3 px-1 text-xs text-slate-500">
        <div className="flex items-center gap-2 min-w-0">
          <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <span className="truncate">
            Saved <span className="font-semibold text-slate-900 tabular-nums">{totalTimeSavedLabel}</span> with automated ordering
          </span>
        </div>
        {todayTimeSavedMinutes > 0 && (
          <span className="text-slate-500 tabular-nums whitespace-nowrap shrink-0">
            {todayTimeSavedLabel} today
          </span>
        )}
      </div>

      {/* CLEAN UNDERLINE NAVIGATION TABS */}
      <nav className="flex items-center gap-1 overflow-x-auto border-b border-slate-200" aria-label="Dashboard sections">
        <button
          onClick={() => selectTab('overview')}
          className={`px-3.5 py-2.5 text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 border-b-2 -mb-px ${
            activeTab === 'overview'
              ? 'border-slate-900 text-slate-900'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          <span>Orders</span>
          {waitingOrders.length > 0 && (
            <span className="text-xs font-semibold text-emerald-700 tabular-nums">
              {waitingOrders.length}
            </span>
          )}
        </button>

        <button
          onClick={() => selectTab('companion')}
          className={`px-3.5 py-2.5 text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 border-b-2 -mb-px ${
            activeTab === 'companion'
              ? 'border-slate-900 text-slate-900'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          <span>Printers</span>
        </button>

        <button
          onClick={() => selectTab('payments')}
          className={`px-3.5 py-2.5 text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 border-b-2 -mb-px ${
            activeTab === 'payments'
              ? 'border-slate-900 text-slate-900'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          <span>Settlements</span>
        </button>

        <button
          onClick={() => selectTab('pricing')}
          className={`px-3.5 py-2.5 text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 border-b-2 -mb-px ${
            activeTab === 'pricing'
              ? 'border-slate-900 text-slate-900'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          <span>Print rates</span>
        </button>

        <button
          onClick={() => selectTab('settings')}
          className={`px-3.5 py-2.5 text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 border-b-2 -mb-px ${
            activeTab === 'settings'
              ? 'border-slate-900 text-slate-900'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          <span>Profile</span>
        </button>

        {isVerifiedForPricing && (
          <button
            onClick={() => selectTab('plans')}
            className={`px-3.5 py-2.5 text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 border-b-2 -mb-px ${
              activeTab === 'plans'
                ? 'border-slate-900 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            <span>Plans</span>
          </button>
        )}
      </nav>

      {/* TAB 1: ORDERS & QUEUE */}
      {activeTab === 'overview' && (
        <div className="space-y-4 animate-fade-in">
          {/* Compact Printer Status Bar */}
          <div className="bg-white rounded-xl border border-slate-200 px-4 py-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                  printerReadiness.ready
                    ? 'bg-emerald-50 text-emerald-700'
                    : isBridgeOnline
                    ? 'bg-rose-50 text-rose-600'
                    : 'bg-slate-100 text-slate-600'
                }`}>
                  <Printer className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-semibold text-slate-900 truncate">
                      {editPrinters[0]?.name || printerReadiness.printerName || 'No printer connected'}
                    </span>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span className={`font-medium whitespace-nowrap ${
                      printerReadiness.ready
                        ? 'text-emerald-700'
                        : isBridgeOnline
                        ? 'text-rose-600'
                        : 'text-amber-700'
                    }`}>
                      {printerReadiness.ready ? 'Ready' : printerReadiness.statusLabel}
                    </span>
                  </div>
                  {autoPrintedCount > 0 && (
                    <span className="text-xs text-slate-500 tabular-nums">
                      {autoPrintedCount} printed this session
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-2 cursor-pointer select-none pr-1" title="Auto-print incoming orders">
                  <span className="text-xs font-medium text-slate-600 whitespace-nowrap">Auto-print</span>
                  <div className="relative inline-flex items-center">
                    <input
                      type="checkbox"
                      checked={autoPrintEnabled}
                      onChange={(e) => toggleAutoPrint(e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-8 h-4.5 bg-slate-200 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-3.5 after:w-3.5 after:transition-all peer-checked:bg-emerald-600"></div>
                  </div>
                </label>

                {isBridgeOnline ? (
                  <>
                    {(editPrinters.length > 0 || Boolean(printerReadiness.printerName)) && (
                      <button
                        onClick={() => testPrintDashboard(editPrinters[0]?.id || `prn_${printerReadiness.printerName.replace(/[^a-zA-Z0-9]/g, '_')}`)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-medium transition cursor-pointer whitespace-nowrap"
                      >
                        Test page
                      </button>
                    )}
                    <button
                      onClick={scanLocalPrintersDashboard}
                      disabled={isScanning}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-medium transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} />
                      <span>{isScanning ? 'Checking...' : 'Refresh'}</span>
                    </button>
                  </>
                ) : (
                  <button
                    onClick={() => setShowBridgeModal(true)}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Connect printer</span>
                  </button>
                )}
              </div>
            </div>

            {isBridgeOnline && agentVersion && agentVersion !== AGENT_VERSION && (
              <div className="bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 flex items-center justify-between gap-2 text-xs">
                <span className="text-amber-900 font-medium">
                  Connector update available (v{agentVersion} → v{AGENT_VERSION})
                </span>
                <button
                  onClick={handleQuickDownloadConnectorUpdate}
                  className="px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs shrink-0 flex items-center gap-1 cursor-pointer transition"
                >
                  <Download className="w-3 h-3" />
                  <span>Update</span>
                </button>
              </div>
            )}

            {!printerReadiness.ready && (
              <div className="bg-amber-50/70 border border-amber-200 rounded-lg px-3 py-2 text-xs text-amber-900 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
                <span>
                  <span className="font-semibold">Orders paused ({printerReadiness.statusLabel}):</span>{' '}
                  {printerReadiness.message}
                </span>
              </div>
            )}

            {lastAgentError && (
              <div className="bg-rose-50 border border-rose-200 rounded-lg px-3 py-1.5 text-xs text-rose-700 flex items-center gap-2">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 text-rose-500" />
                <span className="truncate">{lastAgentError}</span>
              </div>
            )}
          </div>

          {/* Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap gap-1">
              {[
                { id: 'all', label: 'All', count: activeOrders.length },
                { id: 'waiting', label: 'Waiting', count: waitingOrders.length },
                { id: 'processing', label: 'Printing', count: processingOrders.length },
                { id: 'ready', label: 'Ready', count: readyOrders.length },
                { id: 'completed', label: 'Completed', count: completedOrdersAll.length },
              ].map(tab => (
                <button
                  key={tab.id}
                  onClick={() => setOrderFilter(tab.id as OrderFilter)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer whitespace-nowrap tabular-nums ${
                    orderFilter === tab.id
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {tab.label} · {tab.count}
                </button>
              ))}
            </div>

            <Link
              to={`/shop/${shop.id}/upload`}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-900 text-xs font-medium transition flex items-center gap-1.5 whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Test order</span>
            </Link>
          </div>

          {/* Orders List */}
          {filteredOrders.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-10 text-center flex flex-col items-center justify-center space-y-2">
              <div className="w-10 h-10 rounded-lg bg-slate-100 text-slate-500 flex items-center justify-center mb-1">
                <Printer className="w-5 h-5" />
              </div>
              <h3 className="font-semibold text-slate-900 text-sm">No print orders yet</h3>
              <p className="text-xs text-slate-500">New customer jobs appear here automatically.</p>
            </div>
          ) : (
            <div className="grid gap-2.5">
              {filteredOrders.map(order => {
                const routedPrinter = getRoutedPrinter(order);
                const isPaid = order.status === 'Payment Complete' || order.status === 'Printing Started' || order.status === 'Ready for Pickup' || order.status === 'Completed';

                return (
                  <div 
                    key={order.id} 
                    className="bg-white rounded-xl border border-slate-200 p-4 hover:border-slate-300 transition flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-slate-900 tabular-nums">
                          #{order.token}
                        </span>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        
                        <span className={`font-semibold ${
                          order.status === 'Completed'
                            ? 'text-emerald-700'
                            : order.status === 'Ready for Pickup'
                            ? 'text-blue-700'
                            : order.status === 'Printing Started'
                            ? 'text-slate-900'
                            : 'text-amber-700'
                        }`}>
                          {order.status}
                        </span>

                        {(order as any).paymentMode === 'direct_handover' && order.paymentStatus !== 'PAID' ? (
                          <span className="text-[10px] font-bold text-amber-800 bg-amber-50 border border-amber-300 px-1.5 py-0.5 rounded tabular-nums">
                            Pay at Shop · Collect ₹{Number(order.price ?? order.shopNetAmount ?? 0).toFixed(2)}
                          </span>
                        ) : (order as any).paymentMode === 'direct_handover' && order.paymentStatus === 'PAID' ? (
                          <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                            Cash Paid at Shop
                          </span>
                        ) : isPaid ? (
                          <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                            {(order as any).paymentMode === 'testing_free' ? 'Test Mode' : 'Paid'}
                          </span>
                        ) : null}

                        {routedPrinter && (
                          <span className="text-[10px] text-slate-500 font-medium hidden sm:inline">
                            Printer: {routedPrinter.name}
                          </span>
                        )}
                        
                        <span className="text-[10px] text-slate-400 ml-auto md:ml-0">
                          {order.createdAt ? new Date(order.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
                        </span>
                      </div>

                      {/* Files list with live previews & separate per-file printing */}
                      <div className="space-y-1.5">
                        {order.files?.map((f, i) => {
                          const isPurged = Boolean(order.filesPurged);
                          const previewArr = Array.isArray((f as any).previewPages) ? (f as any).previewPages : [];
                          const thumb =
                            !isPurged && previewArr[0]
                              ? previewArr[0]
                              : !isPurged && f.fileUrl && isImageFile(f.fileName, f.fileType)
                              ? f.fileUrl
                              : null;
                          const canPreview = !isPurged && Boolean(f.fileUrl || thumb);
                          const hasMultipleFiles = (order.files?.length || 0) > 1;
                          const filePrintKey = `${order.id}_${i}`;
                          const isPrintingThisFile = printingFileKey === filePrintKey;
                          const fSettings = f.settings || order.settings;
                          const isColorFile = fSettings?.color === 'Color';
                          const openThisFilePreview = () =>
                            setDashboardPreview({
                              order,
                              fileIndex: i,
                              source: {
                                fileUrl: f.fileUrl,
                                fallbackPdfUrl:
                                  !hasMultipleFiles && order.id
                                    ? `/api/companion/download-pdf/${order.id}`
                                    : undefined,
                                previewPages: previewArr,
                                fileName: f.fileName || `File ${i + 1}`,
                                fileType: f.fileType,
                                settings: fSettings,
                                orderToken: order.token,
                              },
                            });

                          return (
                            <div key={i} className="flex items-center justify-between bg-slate-50 p-2 rounded-lg text-xs border border-slate-100 gap-2">
                              <div className="flex items-center gap-2.5 min-w-0">
                                {thumb ? (
                                  <button
                                    type="button"
                                    onClick={openThisFilePreview}
                                    className="w-9 h-11 rounded-md border border-slate-200 bg-white overflow-hidden shrink-0 cursor-pointer hover:border-indigo-400 hover:shadow-xs transition relative group"
                                    title="Click to inspect full preview"
                                  >
                                    <img
                                      src={thumb}
                                      alt={f.fileName || `File ${i + 1}`}
                                      className={`w-full h-full object-cover ${!isColorFile ? 'grayscale' : ''}`}
                                    />
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={!canPreview}
                                    onClick={canPreview ? openThisFilePreview : undefined}
                                    className="w-9 h-11 rounded-md border border-slate-200 bg-white flex items-center justify-center shrink-0 text-slate-400 disabled:cursor-default cursor-pointer hover:border-indigo-400 hover:text-indigo-600 transition"
                                    title={canPreview ? 'Click to preview file' : 'Preview unavailable'}
                                  >
                                    <FileText className="w-4 h-4" />
                                  </button>
                                )}
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    {hasMultipleFiles && (
                                      <span className="text-[10px] font-bold text-slate-500 bg-white border border-slate-200 px-1.5 py-0.2 rounded shrink-0">
                                        #{i + 1}
                                      </span>
                                    )}
                                    <span className="font-medium text-slate-800 truncate">{f.fileName || `Document ${i + 1}`}</span>
                                  </div>
                                  {fSettings && (
                                    <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[10px] text-slate-500">
                                      <span
                                        className={`font-semibold px-1.5 py-0.2 rounded ${
                                          isColorFile
                                            ? 'bg-indigo-50 text-indigo-700 border border-indigo-200/70'
                                            : 'bg-slate-200/70 text-slate-700'
                                        }`}
                                      >
                                        {isColorFile ? 'Color' : 'B&W'}
                                      </span>
                                      <span>{fSettings.orientation || 'Portrait'}</span>
                                      <span>•</span>
                                      <span>{fSettings.sides === 'Double' ? 'Double-Sided' : 'Single-Sided'}</span>
                                      {fSettings.scaleOption === 'custom' && fSettings.customScalePercent ? (
                                        <>
                                          <span>•</span>
                                          <span>{fSettings.customScalePercent}%</span>
                                        </>
                                      ) : null}
                                      <span>•</span>
                                      <span>
                                        {fSettings.copies || 1} {(fSettings.copies || 1) === 1 ? 'copy' : 'copies'}
                                      </span>
                                    </div>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                {canPreview ? (
                                  <button
                                    type="button"
                                    onClick={openThisFilePreview}
                                    className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 bg-indigo-50 hover:bg-indigo-100 px-2.5 py-1 rounded-md shrink-0 transition flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                  >
                                    <Eye className="w-3 h-3" />
                                    <span>Preview</span>
                                  </button>
                                ) : isPurged ? (
                                  <span className="text-[10px] font-medium text-slate-400 shrink-0 whitespace-nowrap">
                                    Auto-cleaned
                                  </span>
                                ) : (
                                  <span className="text-[10px] font-medium text-slate-400 shrink-0 whitespace-nowrap">
                                    Preparing...
                                  </span>
                                )}

                                {hasMultipleFiles && canPreview && (
                                  <button
                                    type="button"
                                    disabled={isPrintingThisFile}
                                    onClick={() => handlePrintSingleFile(order, i)}
                                    className="text-[11px] font-semibold text-slate-800 hover:text-white bg-white hover:bg-slate-900 border border-slate-300 hover:border-slate-900 px-2.5 py-1 rounded-md shrink-0 transition flex items-center gap-1 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                                    title={`Print only "${f.fileName || `File ${i + 1}`}" with its own settings`}
                                  >
                                    {isPrintingThisFile ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <Printer className="w-3 h-3" />
                                    )}
                                    <span>Print File</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <div className="flex items-center gap-3 text-xs text-slate-600">
                        <span>Total: <strong className="text-slate-900 font-bold">₹{Number(order.shopNetAmount ?? order.price ?? 0).toFixed(2)}</strong></span>
                      </div>
                    </div>

                    {/* Compact Horizontal Actions */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0 pt-2 md:pt-0 border-t md:border-t-0 border-slate-100">
                      <button
                        onClick={() => compilePrintJob(order)}
                        disabled={compilingOrderId === order.id}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        {compilingOrderId === order.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Download className="w-3 h-3" />}
                        <span>PDF</span>
                      </button>

                      <Link
                        to={`/order/${order.id}/cover`}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold transition text-center whitespace-nowrap"
                      >
                        Slip
                      </Link>

                      {(order as any).paymentMode === 'direct_handover' && order.paymentStatus !== 'PAID' ? (
                        <button
                          onClick={() => handleMarkCashCollected(order)}
                          disabled={markingCashOrderId === order.id}
                          className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                        >
                          {markingCashOrderId === order.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Banknote className="w-3.5 h-3.5" />
                          )}
                          <span>Mark Cash Collected &amp; Print</span>
                        </button>
                      ) : (
                        <button
                          onClick={() => triggerLiveAutoPrint(order, true)}
                          className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>
                            {(order.files?.length || 0) > 1
                              ? order.status === 'Printing Started' || order.status === 'Ready for Pickup'
                                ? `Re-Print All (${order.files!.length})`
                                : `Print All (${order.files!.length})`
                              : order.status === 'Printing Started' || order.status === 'Ready for Pickup'
                              ? 'Re-Print'
                              : 'Print Now'}
                          </span>
                        </button>
                      )}

                      {order.status === 'Printing Started' && (
                        <button
                          onClick={() => updateStatus(order.id!, 'Ready for Pickup')}
                          className="px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Mark Ready</span>
                        </button>
                      )}

                      {order.status === 'Ready for Pickup' && (
                        <button
                          onClick={() => updateStatus(order.id!, 'Completed')}
                          className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold transition flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Hand Over</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {hasMoreOlderOrders && (
            <div className="flex justify-center pt-1">
              <button
                type="button"
                onClick={handleLoadOlderOrders}
                disabled={loadingOlderOrders}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700 shadow-xs transition cursor-pointer disabled:opacity-60"
              >
                {loadingOlderOrders && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{loadingOlderOrders ? 'Loading older orders...' : 'Load Older Orders'}</span>
              </button>
            </div>
          )}

        </div>
      )}

      {/* TAB 2: EASY PRINTER CONNECTION HUB */}
      {activeTab === 'companion' && (
        <div className="space-y-5 animate-fade-in">
          {/* Unified Cloud Print Relay + Auto-Start Installer Hub */}
          <WindowsPrinterManager
            shopId={shop.id}
            mappedPrinters={editPrinters}
            onRelayOnlineChange={(online) => syncBridgeOnlineState(online)}
            onPrintersUpdated={(printers) => {
              const rawNormalized = printers.map((p) => {
                const mode = getPrinterColorMode(p);
                return {
                  id: p.id,
                  name: p.name,
                  colorMode: mode,
                  mappedServices: mappedServicesForColorMode(mode),
                  testPrinted: Boolean(p.testPrinted),
                };
              });
              const normalized = rawNormalized.slice(0, printerLimit);
              if (rawNormalized.length > printerLimit) {
                toast.error(`Your ${currentPlanConfig.name} plan allows up to ${printerLimit} printer${printerLimit === 1 ? '' : 's'}. Upgrade to connect more.`);
              }
              shopPrintersRef.current = normalized;
              setEditPrinters(normalized);
              try {
                localStorage.setItem('eaziprints_saved_printers', JSON.stringify(normalized));
              } catch (_) {}
              setDoc(doc(db, 'shops', shop.id), { printers: normalized, paperSizes: ['A4'], updatedAt: Date.now() }, { merge: true })
                .catch((e) => console.error("Error updating printers:", e));
            }}
          />

          {/* Compact Preferences & Shop Identifier Row */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-white rounded-xl border border-slate-200 p-5 flex items-center justify-between gap-4">
              <div>
                <h4 className="font-semibold text-slate-900 text-sm mb-0.5">Automatic Printing</h4>
                <p className="text-xs text-slate-500">
                  Sends incoming customer orders directly to your connected printer.
                </p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer select-none shrink-0">
                <input
                  type="checkbox"
                  checked={autoPrintEnabled}
                  onChange={(e) => toggleAutoPrint(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
              </label>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs flex items-center justify-between gap-3">
              <div className="min-w-0">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Your Shop Identifier</span>
                <code className="font-mono text-slate-800 font-bold text-xs truncate block mt-0.5">{shop.id}</code>
              </div>
              <button
                onClick={() => {
                  navigator.clipboard.writeText(shop.id);
                  toast.success("Shop ID copied!");
                }}
                className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 px-3 py-1.5 rounded-lg bg-indigo-50 border border-indigo-200 cursor-pointer shrink-0"
              >
                Copy ID
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: PAYMENT MODE & WEEKLY SETTLEMENTS */}
      {activeTab === 'payments' && (
        <div className="space-y-5 animate-fade-in">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3">
            <h3 className="font-bold text-slate-900 text-sm">Payment Mode</h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                disabled={savingPaymentMode}
                onClick={() => handleSavePaymentCollectionMode('automatic_pg')}
                className={`text-left p-4 rounded-xl border-2 transition cursor-pointer disabled:opacity-60 flex items-center gap-3.5 ${
                  currentPaymentMode === 'automatic_pg'
                    ? 'border-slate-900 bg-slate-50/70'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <span className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                  currentPaymentMode === 'automatic_pg' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'
                }`}>
                  {/* Cheetah / fast online payment icon */}
                  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M4 16l2.5-4.5L11 10l4-2.5 3.5-1.5 1.5 2-2 2.5L21 13l-1.5 2-3-.5L14 17l1 3" />
                    <path d="M6.5 11.5L5 9l-2 1" />
                    <path d="M10.5 13l-1.5 4.5" />
                    <circle cx="17.5" cy="8.5" r="0.6" fill="currentColor" stroke="none" />
                    <circle cx="12" cy="11.5" r="0.6" fill="currentColor" stroke="none" />
                    <circle cx="9.2" cy="12.5" r="0.6" fill="currentColor" stroke="none" />
                  </svg>
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm text-slate-900">Online</span>
                    {currentPaymentMode === 'automatic_pg' && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-900 text-white shrink-0">Active</span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">Auto-print · 2.5% fee</p>
                </div>
              </button>

              <button
                type="button"
                disabled={savingPaymentMode}
                onClick={() => handleSavePaymentCollectionMode('direct_handover')}
                className={`text-left p-4 rounded-xl border-2 transition cursor-pointer disabled:opacity-60 flex items-center gap-3.5 ${
                  currentPaymentMode === 'direct_handover'
                    ? 'border-amber-600 bg-amber-50/50'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <span className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                  currentPaymentMode === 'direct_handover' ? 'bg-amber-600 text-white' : 'bg-amber-50 text-amber-700'
                }`}>
                  {/* Turtle / direct counter handover icon */}
                  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M5 14a6 6 0 0 1 12 0Z" />
                    <path d="M17 13h2.2a1.8 1.8 0 0 1 1.8 1.8V15a1 1 0 0 1-1 1h-3" />
                    <path d="M5 14H3.5a1 1 0 0 0-1 1" />
                    <path d="M7.5 14v3" />
                    <path d="M14.5 14v3" />
                    <path d="M8.5 9.5L11 11l2.5-1.5" />
                    <path d="M11 11v3" />
                  </svg>
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm text-slate-900">Pay Direct</span>
                    {currentPaymentMode === 'direct_handover' && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-600 text-white shrink-0">Active</span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">Shop handover · 3.5% fee</p>
                </div>
              </button>
            </div>
          </div>

          <ShopSettlementsPanel
            shop={shop}
            shopId={shop.id}
            orders={paidOrders}
          />
        </div>
      )}

      {/* TAB 4: RATES & PRICING */}
      {activeTab === 'pricing' && (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-xs space-y-6 animate-fade-in">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div>
              <h3 className="font-bold text-slate-900 text-base">Printing Rates Card</h3>
              <p className="text-xs text-slate-500">Active rates charged to customers per page</p>
            </div>
            <Link
              to="/dashboard/pricing"
              className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition shadow-xs"
            >
              Configure Tier Discounts
            </Link>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200/80">
              <span className="text-[11px] font-semibold text-slate-500 block">B&W Single Side</span>
              <span className="text-2xl font-bold text-slate-900 mt-1 block">₹{pricing.bwPage1 || 5}</span>
              <span className="text-[10px] text-slate-400">per sheet</span>
            </div>

            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200/80">
              <span className="text-[11px] font-semibold text-slate-500 block">B&W Bulk (16+ Pages)</span>
              <span className="text-2xl font-bold text-slate-900 mt-1 block">₹{pricing.bwPage16Plus || 2}</span>
              <span className="text-[10px] text-slate-400">discounted rate</span>
            </div>

            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200/80">
              <span className="text-[11px] font-semibold text-slate-500 block">Color Single Side</span>
              <span className="text-2xl font-bold text-slate-900 mt-1 block">₹{pricing.colorPage1 || 10}</span>
              <span className="text-[10px] text-slate-400">per sheet</span>
            </div>

            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200/80">
              <span className="text-[11px] font-semibold text-slate-500 block">Color Bulk (16+ Pages)</span>
              <span className="text-2xl font-bold text-slate-900 mt-1 block">₹{pricing.colorPage16Plus || 7}</span>
              <span className="text-[10px] text-slate-400">discounted rate</span>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: SHOP PROFILE & SETTINGS */}
      {activeTab === 'settings' && (
        <form onSubmit={saveSettings} className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-xs space-y-6 animate-fade-in">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div>
              <h3 className="font-bold text-slate-900 text-base">Shop Profile Settings</h3>
              <p className="text-xs text-slate-500">Update your store details, branding, and operating schedule</p>
            </div>
            <button
              type="submit"
              disabled={savingSettings}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-xs"
            >
              {savingSettings ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              <span>Save Changes</span>
            </button>
          </div>

          {shop.status !== 'approved' &&
            shop.adminVerificationRequest?.id &&
            shop.adminVerificationRequest.id.startsWith('req_') &&
            shop.adminVerificationRequest.message?.trim() &&
            shop.adminRequestDismissedId !== shop.adminVerificationRequest.id && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <MessageSquareWarning className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs">
                  <p className="font-bold text-amber-950">
                    Verification Note from Admin: {shop.adminVerificationRequest.title}
                  </p>
                  <p className="text-amber-900 leading-relaxed">{shop.adminVerificationRequest.message}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleDismissAdminRequest()}
                className="text-[11px] font-bold text-amber-800 hover:text-amber-950 shrink-0 cursor-pointer"
                title="Dismiss note"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">Shop Name</label>
                <input
                  type="text"
                  required
                  placeholder="Enter your print shop name"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-600 focus:outline-none rounded-xl px-3.5 py-2 text-xs font-medium text-slate-800 transition"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">Contact Phone Number</label>
                <input
                  type="tel"
                  placeholder="Enter your shop mobile number"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-600 focus:outline-none rounded-xl px-3.5 py-2 text-xs font-medium text-slate-800 transition"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">Correct Shop Address</label>
                <textarea
                  rows={3}
                  required
                  placeholder="Shop / Building name, street, landmark, town"
                  value={editAddress}
                  onChange={(e) => setEditAddress(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-600 focus:outline-none rounded-xl px-3.5 py-2 text-xs font-medium text-slate-800 resize-none transition"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    City / Town <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Aluva"
                    value={editCity}
                    onChange={(e) => setEditCity(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-600 focus:outline-none rounded-xl px-3.5 py-2 text-xs font-medium text-slate-800 transition"
                  />
                  <p className="text-[10px] text-slate-400 mt-1">Shown on your Counter QR</p>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    District <span className="text-rose-500">*</span>
                  </label>
                  <select
                    required
                    value={editDistrict}
                    onChange={(e) => setEditDistrict(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-600 focus:outline-none rounded-xl px-3 py-2 text-xs font-medium text-slate-800 transition cursor-pointer"
                  >
                    <option value="">Select District</option>
                    {KERALA_DISTRICTS.map((dist) => (
                      <option key={dist} value={dist}>
                        {dist}
                      </option>
                    ))}
                    {editDistrict && !KERALA_DISTRICTS.includes(editDistrict as any) && (
                      <option value={editDistrict}>{editDistrict}</option>
                    )}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">PIN Code</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={10}
                    placeholder="e.g. 683544"
                    value={editPinCode}
                    onChange={(e) => setEditPinCode(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-600 focus:outline-none rounded-xl px-3.5 py-2 text-xs font-medium text-slate-800 transition"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-slate-700">
                    Google Maps Link <span className="text-rose-500">*</span>
                  </label>
                  {editMapLink && isValidGoogleMapsLink(editMapLink) && (
                    <a
                      href={editMapLink}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[11px] font-semibold text-indigo-600 hover:underline flex items-center gap-1"
                    >
                      <span>Open Link</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
                <input
                  type="url"
                  required
                  placeholder="Paste your Google Maps share link (https://maps.app.goo.gl/...)"
                  value={editMapLink}
                  onChange={(e) => {
                    const link = e.target.value;
                    setEditMapLink(link);
                    const coords = parseCoordsFromMapLink(link);
                    if (coords) {
                      setEditLocation(coords);
                    }
                  }}
                  className="w-full bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-600 focus:outline-none rounded-xl px-3.5 py-2 text-xs font-medium text-slate-800 transition"
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  Required for verification. Open Google Maps → tap your shop → Share → Copy link and paste it here.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">Opening Time</label>
                  <input
                    type="time"
                    value={editOpeningHours.open}
                    onChange={(e) => setEditOpeningHours({ ...editOpeningHours, open: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-600 focus:outline-none rounded-xl px-3 py-1.5 text-xs text-slate-800"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">Closing Time</label>
                  <input
                    type="time"
                    value={editOpeningHours.close}
                    onChange={(e) => setEditOpeningHours({ ...editOpeningHours, close: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-600 focus:outline-none rounded-xl px-3 py-1.5 text-xs text-slate-800"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">Store Logo</label>
                <div className="flex items-center gap-3">
                  <div className="w-14 h-14 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden shrink-0">
                    {editLogo && !logoLoadFailed ? (
                      <img
                        src={editLogo}
                        alt={editName || 'Shop'}
                        onError={() => setLogoLoadFailed(true)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <ImageIcon className="w-5 h-5 text-slate-300" />
                    )}
                  </div>
                  <input 
                    type="file" 
                    accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" 
                    ref={fileInputRef} 
                    onChange={handleLogoUploadDashboard} 
                    className="hidden" 
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition cursor-pointer"
                    >
                      {editLogo ? 'Change Logo' : 'Upload Logo'}
                    </button>
                    {editLogo && (
                      <button
                        type="button"
                        onClick={handleRemoveLogoDashboard}
                        className="px-2.5 py-1.5 rounded-lg text-rose-600 hover:bg-rose-50 text-xs font-semibold transition cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">Store Banner</label>
                <div className="w-full h-24 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden relative">
                  {editCover ? (
                    <img src={editCover} alt="Cover" className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-[11px] text-slate-400">No banner image uploaded</span>
                  )}
                </div>
                <input 
                  type="file" 
                  accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" 
                  ref={coverInputRef} 
                  onChange={handleCoverUploadDashboard} 
                  className="hidden" 
                />
                <div className="mt-2 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => coverInputRef.current?.click()}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition cursor-pointer"
                  >
                    {editCover ? 'Change Banner' : 'Upload Banner'}
                  </button>
                  {editCover && (
                    <button
                      type="button"
                      onClick={handleRemoveCoverDashboard}
                      className="px-2.5 py-1.5 rounded-lg text-rose-600 hover:bg-rose-50 text-xs font-semibold transition cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-3 border-t border-slate-100">
            <button
              type="submit"
              disabled={savingSettings}
              className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition cursor-pointer disabled:opacity-50 shadow-xs"
            >
              {savingSettings ? 'Saving...' : 'Save Profile Settings'}
            </button>
          </div>
        </form>
      )}

      {/* TAB 6: PARTNER MEMBERSHIP PLANS (Only shown once admin verifies shop) */}
      {activeTab === 'plans' && shop && isVerifiedForPricing && (
        <div className="animate-fade-in">
          <PartnerPlansDashboardView
            shop={shop}
            user={user}
            serverVerifiedPlan={serverVerifiedPlan}
            onPlanUpdated={() => {
              refreshServerPlanStatus(shop.id);
            }}
          />
        </div>
      )}

      {/* Print Bridge Assistant Modal */}
      <PrintBridgeModal
        isOpen={showBridgeModal}
        onClose={() => setShowBridgeModal(false)}
        shopId={shop.id}
        shopName={shop.name}
        mappedPrinters={editPrinters}
        onRelayOnlineChange={(online) => syncBridgeOnlineState(online)}
        onPrintersImported={handlePrintersImportedDashboard}
        onPrintersUpdated={(printers) => {
          shopPrintersRef.current = printers;
          setEditPrinters(printers);
          try {
            localStorage.setItem('eaziprints_saved_printers', JSON.stringify(printers));
          } catch (_) {}
          setDoc(doc(db, 'shops', shop.id), { printers, updatedAt: Date.now() }, { merge: true }).catch(() => {});
        }}
      />
    </div>
  );
}
