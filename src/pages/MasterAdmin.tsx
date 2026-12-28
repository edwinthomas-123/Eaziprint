import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import { 
  ShieldCheck, Building2, Package, Users, DollarSign, Store, 
  Settings, RefreshCw, Search, CheckCircle2, XCircle, AlertTriangle, 
  ExternalLink, Eye, Edit, Trash2, Plus, ArrowRight, Printer, 
  CreditCard, Sparkles, Megaphone, Lock, ChevronRight, Check, Ban, ShoppingCart, MapPin, Clock,
  Play, Square, Copy, Wallet, Calendar, AlertCircle, Loader2, MessageSquareWarning, MessageCircle, ShieldAlert
} from 'lucide-react';
import toast from 'react-hot-toast';
import { User } from 'firebase/auth';
import { collection, limit, onSnapshot, orderBy, query, QueryDocumentSnapshot, DocumentData } from 'firebase/firestore';
import { db } from '../firebase';
import { adminService, GlobalPlatformStats, PlatformAnnouncement } from '../services/adminService';
import { Shop, PrintOrder, PaymentAuditLog, PARTNER_PLANS, SubscriptionPlanId, ShopSettlementRecord, SettlementRequest } from '../types';
import { lockAdminVault } from '../components/admin/AdminProtectedGuard';
import { AdminShopDetailsModal, AdminRequestDetailsModal } from '../components/admin/AdminShopModals';
import { AdminWhatsAppCenter } from '../components/admin/AdminWhatsAppCenter';
import { AdminAnalyticsPanel } from '../components/admin/AdminAnalyticsPanel';
import { AdminSpamAlertsPanel, SpamFlagRecordClient } from '../components/admin/AdminSpamAlertsPanel';
import {
  TEST_DEMO_DURATION_MS,
  getTestDemoRemainingMs,
  formatDemoCountdown,
} from '../utils/printDispatch';
import {
  getOrderSettlementBreakdown,
  getNextSundayLabel,
} from '../utils/pricingAdjustment';

export function MasterAdmin({ user }: { user: User | null }) {
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [authChecking, setAuthChecking] = useState(true);

  // Security Master PIN state
  const [newPinInput, setNewPinInput] = useState('');
  const [updatingPin, setUpdatingPin] = useState(false);

  const [activeTab, setActiveTab] = useState<'overview' | 'analytics' | 'shops' | 'settlements' | 'orders' | 'store' | 'audit' | 'whatsapp' | 'spam' | 'settings'>('overview');
  const [spamFlags, setSpamFlags] = useState<SpamFlagRecordClient[]>([]);

  // Data states
  const [stats, setStats] = useState<GlobalPlatformStats | null>(null);
  const [shops, setShops] = useState<Shop[]>([]);
  const [printOrders, setPrintOrders] = useState<PrintOrder[]>([]);
  const [auditLogs, setAuditLogs] = useState<PaymentAuditLog[]>([]);
  const [adminEmails, setAdminEmails] = useState<string[]>([]);
  const [announcement, setAnnouncement] = useState<PlatformAnnouncement | null>(null);
  const [loading, setLoading] = useState(true);
  const [shopsCursor, setShopsCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMoreShops, setHasMoreShops] = useState(false);
  const [loadingMoreShops, setLoadingMoreShops] = useState(false);
  const [ordersCursor, setOrdersCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMoreOrders, setHasMoreOrders] = useState(false);
  const [loadingMoreOrders, setLoadingMoreOrders] = useState(false);
  const [auditCursor, setAuditCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMoreAudit, setHasMoreAudit] = useState(false);
  const [loadingMoreAudit, setLoadingMoreAudit] = useState(false);

  // Filters
  const [shopSearch, setShopSearch] = useState('');
  const [shopPlanFilter, setShopPlanFilter] = useState('all');
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState('all');

  // Edit Shop Plan Modal
  const [editingShop, setEditingShop] = useState<Shop | null>(null);
  const [selectedPlan, setSelectedPlan] = useState<SubscriptionPlanId>('free');
  const [customPlusPrice, setCustomPlusPrice] = useState<number>(1499);

  // Full View/Edit Shop Details Modal & Request Details Modal
  const [inspectingShop, setInspectingShop] = useState<Shop | null>(null);
  const [requestingDetailsShop, setRequestingDetailsShop] = useState<Shop | null>(null);

  // Delete Shop Modal (Password/PIN-Confirmed)
  const [deletingShop, setDeletingShop] = useState<Shop | null>(null);
  const [deleteConfirmPassword, setDeleteConfirmPassword] = useState('');
  const [deleteModalError, setDeleteModalError] = useState<string | null>(null);
  const [isDeletingShop, setIsDeletingShop] = useState(false);

  // Reject Shop Modal
  const [rejectingShop, setRejectingShop] = useState<Shop | null>(null);
  const [rejectReason, setRejectReason] = useState('Location verification or incomplete store details');
  const [isRejectingShop, setIsRejectingShop] = useState(false);

  // New Admin Email Modal
  const [newAdminInput, setNewAdminInput] = useState('');

  // Announcement Form State
  const [broadcastMessage, setBroadcastMessage] = useState('');
  const [broadcastActive, setBroadcastActive] = useState(false);
  const [broadcastType, setBroadcastType] = useState<'info' | 'warning' | 'success'>('info');

  const [demoNow, setDemoNow] = useState(() => Date.now());
  const [togglingDemoId, setTogglingDemoId] = useState<string | null>(null);

  // Weekly Settlements State
  const [settlementSearch, setSettlementSearch] = useState('');
  const [settlementFilter, setSettlementFilter] = useState<'all' | 'pending'>('all');
  const [settlementRequests, setSettlementRequests] = useState<SettlementRequest[]>([]);
  const [confirmingRejectReqId, setConfirmingRejectReqId] = useState<string | null>(null);
  const [rejectingReqId, setRejectingReqId] = useState<string | null>(null);
  const [settlingTarget, setSettlingTarget] = useState<{
    shop: Shop;
    pendingOrders: PrintOrder[];
    customerCollected: number;
    platformFee: number;
    shopPayout: number;
    grossPayout?: number;
    expressFee?: number;
    settlementRequestId?: string;
  } | null>(null);
  const [settlementReferenceInput, setSettlementReferenceInput] = useState('');
  const [markingSettled, setMarkingSettled] = useState(false);
  const [copiedUpiId, setCopiedUpiId] = useState<string | null>(null);
  const [settlementPaidOrders, setSettlementPaidOrders] = useState<PrintOrder[]>([]);
  const [refreshingSettlements, setRefreshingSettlements] = useState(false);
  const [openingSettleShopId, setOpeningSettleShopId] = useState<string | null>(null);
  const [auditingShop, setAuditingShop] = useState<Shop | null>(null);
  const [auditModalOrders, setAuditModalOrders] = useState<PrintOrder[]>([]);
  const [loadingAuditOrders, setLoadingAuditOrders] = useState(false);

  useEffect(() => {
    const hasActiveDemo = shops.some((s) => Number(s.testDemoUntil || 0) > Date.now());
    if (!hasActiveDemo) return;
    const timer = setInterval(() => setDemoNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [shops]);

  useEffect(() => {
    checkAdminAccess();
  }, [user]);

  const checkAdminAccess = async () => {
    setAuthChecking(true);
    if (!user) {
      setIsAdmin(false);
      setAuthChecking(false);
      return;
    }


    const permitted = await adminService.isSuperAdmin(user.email);
    setIsAdmin(permitted);
    setAuthChecking(false);

    if (permitted) {
      loadDashboard();
    }
  };

  useEffect(() => {
    if (!isAdmin) return;
    const reqQuery = query(
      collection(db, 'settlement_requests'),
      orderBy('createdAt', 'desc'),
      limit(100)
    );
    const unsub = onSnapshot(
      reqQuery,
      (snap) => {
        setSettlementRequests(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) } as SettlementRequest))
        );
      },
      (err) => {
        console.warn('Could not subscribe to settlement requests:', err?.message);
      }
    );
    return () => unsub();
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin) return;
    let initialLoadDone = false;
    const seenIds = new Set<string>();
    const spamQuery = query(
      collection(db, 'spam_account_flags'),
      orderBy('updatedAt', 'desc'),
      limit(200)
    );
    const unsub = onSnapshot(
      spamQuery,
      (snap) => {
        const rows: SpamFlagRecordClient[] = snap.docs.map((d) => ({
          ...(d.data() as any),
          shopId: d.id,
        }));
        if (initialLoadDone) {
          rows.forEach((r) => {
            if (!seenIds.has(r.shopId) && r.status !== 'cleared') {
              toast.error(`Spam account detected: ${r.shopName || r.shopId}`, { duration: 7000 });
            }
          });
        }
        rows.forEach((r) => seenIds.add(r.shopId));
        initialLoadDone = true;
        setSpamFlags(rows);
      },
      (err) => {
        console.warn('Could not subscribe to spam account flags:', err?.message);
      }
    );
    return () => unsub();
  }, [isAdmin]);

  const loadDashboard = async () => {
    setLoading(true);
    try {
      const [shopsPage, ordersPage, auditPage, admins, ann, reqList, allPaidOrders] = await Promise.all([
        adminService.getShopsPage(100),
        adminService.getPrintOrdersPage(100),
        adminService.getPaymentAuditLogsPage(50),
        adminService.getAdminEmails(),
        adminService.getAnnouncement(),
        adminService.getSettlementRequests(100),
        adminService.getAllPaidOrders(1000)
      ]);

      setShops(shopsPage.items);
      setShopsCursor(shopsPage.lastDoc);
      setHasMoreShops(shopsPage.hasMore);

      setPrintOrders(ordersPage.items);
      setOrdersCursor(ordersPage.lastDoc);
      setHasMoreOrders(ordersPage.hasMore);

      setSettlementPaidOrders(allPaidOrders);

      setAuditLogs(auditPage.items);
      setAuditCursor(auditPage.lastDoc);
      setHasMoreAudit(auditPage.hasMore);

      setSettlementRequests(reqList);

      setAdminEmails(admins);
      if (ann) {
        setAnnouncement(ann);
        setBroadcastMessage(ann.message || '');
        setBroadcastActive(ann.active || false);
        setBroadcastType(ann.type || 'info');
      }

      // Compute stats reusing already-fetched shops & orders (zero duplicate full scans)
      const st = await adminService.getGlobalStats({
        shops: shopsPage.items,
        orders: ordersPage.items,
      });
      setStats(st);
    } catch (e) {
      console.error('Failed to load master admin dashboard:', e);
    } finally {
      setLoading(false);
    }
  };

  const handleLoadMoreShops = async () => {
    if (!shopsCursor || loadingMoreShops) return;
    setLoadingMoreShops(true);
    try {
      const page = await adminService.getShopsPage(100, shopsCursor);
      setShops((prev) => {
        const seen = new Set(prev.map((s) => s.id));
        return [...prev, ...page.items.filter((s) => !seen.has(s.id))];
      });
      setShopsCursor(page.lastDoc);
      setHasMoreShops(page.hasMore);
    } finally {
      setLoadingMoreShops(false);
    }
  };

  const handleLoadMoreOrders = async () => {
    if (!ordersCursor || loadingMoreOrders) return;
    setLoadingMoreOrders(true);
    try {
      const page = await adminService.getPrintOrdersPage(100, ordersCursor);
      setPrintOrders((prev) => {
        const seen = new Set(prev.map((o) => o.id));
        return [...prev, ...page.items.filter((o) => !seen.has(o.id))];
      });
      setOrdersCursor(page.lastDoc);
      setHasMoreOrders(page.hasMore);
    } finally {
      setLoadingMoreOrders(false);
    }
  };

  const handleLoadMoreAuditLogs = async () => {
    if (!auditCursor || loadingMoreAudit) return;
    setLoadingMoreAudit(true);
    try {
      const page = await adminService.getPaymentAuditLogsPage(50, auditCursor);
      setAuditLogs((prev) => {
        const seen = new Set(prev.map((l) => l.id));
        return [...prev, ...page.items.filter((l) => !seen.has(l.id))];
      });
      setAuditCursor(page.lastDoc);
      setHasMoreAudit(page.hasMore);
    } finally {
      setLoadingMoreAudit(false);
    }
  };

  const userRef = useRef(user);
  userRef.current = user;

  const getAdminHeaders = useCallback(async () => {
    let token = '';
    try {
      const currentUser = userRef.current;
      if (currentUser) {
        token = await currentUser.getIdToken();
      }
    } catch (e) {
      console.warn('Could not retrieve auth token:', e);
    }
    return {
      'Content-Type': 'application/json',
      ...(token ? { 'Authorization': `Bearer ${token}` } : {})
    };
  }, []);

  const triggerAdminMailEvent = async (payload: Record<string, any>) => {
    try {
      const headers = await getAdminHeaders();
      await fetch('/api/admin/mail/trigger-event', {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });
    } catch {
      // Non-blocking background notification
    }
  };

  // Update shop plan or status via verified server endpoint (stamps serverProof)
  const handleSaveShopChanges = async () => {
    if (!editingShop) return;
    const toastId = toast.loading('Updating shop configuration...');
    try {
      const headers = await getAdminHeaders();
      const res = await fetch(`/api/shops/${encodeURIComponent(editingShop.id)}/plan`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          plan: selectedPlan,
          businessPlusPrice: customPlusPrice
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to update shop plan');
      }
      toast.success(`Updated ${editingShop.name} to ${PARTNER_PLANS[selectedPlan]?.name || selectedPlan}!`, { id: toastId });
      setEditingShop(null);
      loadDashboard();
    } catch (err: any) {
      toast.error(err.message || 'Failed to update shop', { id: toastId });
    }
  };

  const handleToggleShopOpen = async (shop: Shop) => {
    const nextStatus = shop.isOpen === false ? true : false;
    const toastId = toast.loading(`Setting shop to ${nextStatus ? 'OPEN' : 'PAUSED'}...`);
    try {
      await adminService.updateShopByAdmin(shop.id, { isOpen: nextStatus });
      toast.success(`${shop.name} is now ${nextStatus ? 'Open' : 'Paused'}`, { id: toastId });
      loadDashboard();
    } catch (err: any) {
      toast.error(err.message || 'Failed to update shop status', { id: toastId });
    }
  };

  const handleToggleTestDemo = async (shop: Shop) => {
    if (togglingDemoId === shop.id) return;
    setTogglingDemoId(shop.id);
    const activeRemaining = getTestDemoRemainingMs(shop);
    const nextUntil = activeRemaining > 0 ? 0 : Date.now() + TEST_DEMO_DURATION_MS;
    const toastId = toast.loading(
      activeRemaining > 0
        ? `Stopping Test Demo for ${shop.name}...`
        : `Starting 10-minute Test Demo for ${shop.name}...`
    );
    try {
      await adminService.updateShopByAdmin(shop.id, { testDemoUntil: nextUntil });
      setShops((prev) =>
        prev.map((s) => (s.id === shop.id ? { ...s, testDemoUntil: nextUntil } : s))
      );
      setDemoNow(Date.now());
      toast.success(
        nextUntil > 0
          ? `Test Demo active for 10 min on "${shop.name}" — anyone can print via QR for free.`
          : `Test Demo ended for "${shop.name}".`,
        { id: toastId }
      );
    } catch (err: any) {
      toast.error(err.message || 'Failed to toggle Test Demo', { id: toastId });
    } finally {
      setTogglingDemoId(null);
    }
  };

  const handleApproveShop = async (shop: Shop) => {
    const toastId = toast.loading(`Approving partner shop "${shop.name}"...`);
    try {
      await adminService.updateShopByAdmin(shop.id, {
        status: 'approved',
        approvedAt: Date.now(),
        approvedBy: user?.email || 'master_admin',
        isOpen: true,
        adminVerificationRequest: null,
        adminRequestDismissedId: '',
      });
      void triggerAdminMailEvent({ eventType: 'SHOP_APPROVED', shop });
      toast.success(`Partner shop "${shop.name}" verified & live! Pricing/plans are now unlocked for this shop.`, { id: toastId });
      loadDashboard();
    } catch (err: any) {
      toast.error(err.message || 'Failed to approve shop', { id: toastId });
    }
  };

  const handleClearAdminRequest = async (shop: Shop) => {
    const toastId = toast.loading(`Clearing verification request for "${shop.name}"...`);
    try {
      await adminService.updateShopByAdmin(shop.id, {
        adminVerificationRequest: null,
        adminRequestDismissedId: '',
      });
      setShops((prev) =>
        prev.map((s) =>
          s.id === shop.id
            ? { ...s, adminVerificationRequest: null, adminRequestDismissedId: '' }
            : s
        )
      );
      toast.success('Verification request cleared.', { id: toastId });
    } catch (err: any) {
      toast.error(err?.message || 'Failed to clear request', { id: toastId });
    }
  };

  const handleRejectShop = (shop: Shop) => {
    setRejectingShop(shop);
    setRejectReason('Location verification or incomplete store details');
  };

  const handleConfirmRejectShop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectingShop) return;
    const target = rejectingShop;
    const finalReason = rejectReason.trim() || 'Requirements not met';

    setIsRejectingShop(true);
    const toastId = toast.loading(`Rejecting partner application...`);
    try {
      await adminService.updateShopByAdmin(target.id, {
        status: 'rejected',
        rejectionReason: finalReason,
        isOpen: false
      });
      void triggerAdminMailEvent({
        eventType: 'SHOP_REJECTED',
        shop: target,
        reason: finalReason,
      });
      toast.success(`Shop "${target.name}" marked as rejected.`, { id: toastId });
      setRejectingShop(null);
      loadDashboard();
    } catch (err: any) {
      toast.error(err.message || 'Failed to reject shop', { id: toastId });
    } finally {
      setIsRejectingShop(false);
    }
  };

  const openDeleteShopModal = (shop: Shop) => {
    setDeletingShop(shop);
    setDeleteConfirmPassword('');
    setDeleteModalError(null);
  };

  const handleConfirmDeleteShop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deletingShop) return;
    setDeleteModalError(null);

    const entered = deleteConfirmPassword.trim();
    if (!entered) {
      setDeleteModalError('Enter your admin password to confirm deletion.');
      return;
    }

    if (!user?.email) {
      setDeleteModalError('You must be signed in with your authorized Admin email.');
      return;
    }

    setIsDeletingShop(true);
    const toastId = toast.loading(`Deleting "${deletingShop.name || 'shop'}"...`);
    try {
      const idToken = await user.getIdToken();
      let deletedOnServer = false;

      // 1. Try server-verified deletion endpoint first (also cleans up server disk uploads & env-configured password)
      try {
        const res = await fetch(`/api/admin/shops/${encodeURIComponent(deletingShop.id)}/delete`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ password: entered }),
        });

        const contentType = res.headers.get('content-type') || '';
        const data = contentType.includes('application/json') ? await res.json().catch(() => ({})) : {};

        if (res.ok && data.success) {
          deletedOnServer = true;
        } else if (res.status === 403) {
          throw new Error(data.error || 'Incorrect admin password. Shop was not deleted.');
        } else if (res.status === 401) {
          throw new Error(data.error || 'Authorized admin login required.');
        }
        // If 412 (notConfigured on server yet) or 404/405/5xx, verify against existing Master Security PIN & delete via Firestore SDK
      } catch (serverErr: any) {
        if (
          serverErr?.message?.toLowerCase().includes('incorrect admin password') ||
          serverErr?.message?.toLowerCase().includes('authorized admin')
        ) {
          throw serverErr;
        }
      }

      if (!deletedOnServer) {
        const isPinValid = await adminService.verifyAdminPin(entered);
        if (!isPinValid) {
          throw new Error('Incorrect admin password. Shop was not deleted.');
        }
        await adminService.deleteShopByAdmin(
          deletingShop.id,
          deletingShop.name,
          user.email
        );
      }

      const removedId = deletingShop.id;
      const removedName = deletingShop.name || 'Shop';
      setShops((prev) => prev.filter((s) => s.id !== removedId));
      setDeletingShop(null);
      setDeleteConfirmPassword('');
      toast.success(`"${removedName}" permanently deleted.`, { id: toastId });
      loadDashboard();
    } catch (err: any) {
      const msg = err?.message || 'Failed to delete shop';
      setDeleteModalError(msg);
      toast.error(msg, { id: toastId });
    } finally {
      setIsDeletingShop(false);
    }
  };

  // Force update print order status
  const handleUpdatePrintStatus = async (orderId: string, status: PrintOrder['status']) => {
    const toastId = toast.loading(`Updating order status to ${status}...`);
    try {
      await adminService.updatePrintOrderStatus(orderId, status);
      toast.success(`Order status updated to ${status}`, { id: toastId });
      loadDashboard();
    } catch (err: any) {
      toast.error(err.message || 'Failed to update order', { id: toastId });
    }
  };

  // Add new admin email
  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAdminInput.trim() || !newAdminInput.includes('@')) {
      toast.error('Please enter a valid email address');
      return;
    }
    const toastId = toast.loading('Adding administrator...');
    try {
      await adminService.addAdminEmail(newAdminInput.trim());
      toast.success(`Added ${newAdminInput} as Super Admin`, { id: toastId });
      setNewAdminInput('');
      loadDashboard();
    } catch (err: any) {
      toast.error(err.message || 'Failed to add admin', { id: toastId });
    }
  };

  // Save platform announcement
  const handleSaveAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    const toastId = toast.loading('Saving platform announcement...');
    try {
      await adminService.setAnnouncement({
        active: broadcastActive,
        message: broadcastMessage,
        type: broadcastType
      });
      toast.success('Platform announcement updated live!', { id: toastId });
      loadDashboard();
    } catch (err: any) {
      toast.error(err.message || 'Failed to update announcement', { id: toastId });
    }
  };

  // Update Master Security PIN
  const handleUpdatePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPinInput.trim() || newPinInput.trim().length < 4) {
      toast.error('PIN must be at least 4 digits');
      return;
    }
    setUpdatingPin(true);
    const toastId = toast.loading('Updating Master Security PIN...');
    try {
      await adminService.updateAdminPin(newPinInput.trim());
      toast.success('Master Security PIN updated successfully!', { id: toastId });
      setNewPinInput('');
    } catch (err: any) {
      toast.error(err.message || 'Failed to update PIN', { id: toastId });
    } finally {
      setUpdatingPin(false);
    }
  };

  const handleCopyUpi = async (upi: string) => {
    if (!upi) return;
    try {
      await navigator.clipboard.writeText(upi);
      setCopiedUpiId(upi);
      toast.success(`Copied UPI ID: ${upi}`);
      setTimeout(() => setCopiedUpiId((cur) => (cur === upi ? null : cur)), 2000);
    } catch {
      toast.error('Could not copy UPI ID');
    }
  };

  const handleOpenRequestSettlementModal = async (req: SettlementRequest) => {
    const row = settlementSummary.rows.find((r) => r.shop.id === req.shopId);
    const shopObj: Shop = row?.shop || ({
      id: req.shopId,
      name: req.shopName || 'Partner Print Shop',
      upiId: req.upiId,
      upiName: req.upiName,
      settlementHistory: [],
    } as any);

    let pendingOrders = row?.pendingOrders || [];
    if (pendingOrders.length === 0) {
      const loadingId = toast.loading(`Loading pending orders for ${req.shopName}...`);
      pendingOrders = await adminService.getPendingOrdersForShop(req.shopId, 250);
      toast.dismiss(loadingId);
    }

    if (pendingOrders.length === 0) {
      toast.error('All orders for this shop are already marked settled.');
      return;
    }

    let customerCollected = 0;
    let platformFee = 0;
    let grossPayout = 0;
    pendingOrders.forEach((ord) => {
      const b = getOrderSettlementBreakdown(ord);
      if (!b.isSettleable) return;
      customerCollected += b.customerPaid;
      platformFee += b.platformFee;
      grossPayout += b.shopNet;
    });

    const fee = Number(req.expressFee || 5);
    const netPayout = Number(Math.max(0, grossPayout - fee).toFixed(2));

    setSettlingTarget({
      shop: {
        ...shopObj,
        upiId: shopObj.upiId || req.upiId,
        upiName: shopObj.upiName || req.upiName,
      },
      pendingOrders,
      customerCollected: Number(customerCollected.toFixed(2)),
      platformFee: Number(platformFee.toFixed(2)),
      grossPayout: Number(grossPayout.toFixed(2)),
      expressFee: fee,
      shopPayout: netPayout,
      settlementRequestId: req.id,
    });
    setSettlementReferenceInput('');
  };

  const handleDeclineSettlementRequest = async (req: SettlementRequest) => {
    if (rejectingReqId) return;
    setRejectingReqId(req.id);
    const toastId = toast.loading(`Declining settlement request from ${req.shopName}...`);
    try {
      await adminService.rejectSettlementRequest(
        req.id,
        user?.email || 'master_admin',
        'Declined by admin'
      );
      setSettlementRequests((prev) =>
        prev.map((item) =>
          item.id === req.id ? { ...item, status: 'rejected', updatedAt: Date.now() } : item
        )
      );
      setConfirmingRejectReqId(null);
      toast.success('Settlement request declined.', { id: toastId });
    } catch (err: any) {
      toast.error(err?.message || 'Could not decline settlement request', { id: toastId });
    } finally {
      setRejectingReqId(null);
    }
  };

  const handleConfirmMarkSettled = async () => {
    if (!settlingTarget || markingSettled) return;
    setMarkingSettled(true);
    const toastId = toast.loading(
      `Marking ₹${settlingTarget.shopPayout.toFixed(2)} as settled for ${settlingTarget.shop.name}...`
    );
    try {
      const record = await adminService.markShopOrdersSettled(
        settlingTarget.shop,
        settlingTarget.pendingOrders,
        user?.email || 'master_admin',
        settlementReferenceInput,
        {
          expressFee: settlingTarget.expressFee,
          settlementRequestId: settlingTarget.settlementRequestId,
        }
      );

      void triggerAdminMailEvent({
        eventType: 'SETTLEMENT_PAID',
        shop: settlingTarget.shop,
        record,
      });

      const settledOrderIds = new Set(
        settlingTarget.pendingOrders.map((o) => o.id || o.token)
      );

      setPrintOrders((prev) =>
        prev.map((o) =>
          settledOrderIds.has(o.id || o.token)
            ? {
                ...o,
                settlementStatus: 'SETTLED',
                settledAt: record.settledAt,
                settlementBatchId: record.id,
                ...(record.reference ? { settlementReference: record.reference } : {}),
              }
            : o
        )
      );

      setSettlementPaidOrders((prev) =>
        prev.map((o) =>
          settledOrderIds.has(o.id || o.token)
            ? {
                ...o,
                settlementStatus: 'SETTLED',
                settledAt: record.settledAt,
                settlementBatchId: record.id,
                ...(record.reference ? { settlementReference: record.reference } : {}),
              }
            : o
        )
      );

      setShops((prev) =>
        prev.map((s) =>
          s.id === settlingTarget.shop.id
            ? {
                ...s,
                settlementHistory: [record, ...(s.settlementHistory || [])],
              }
            : s
        )
      );

      if (settlingTarget.settlementRequestId) {
        const reqId = settlingTarget.settlementRequestId;
        setSettlementRequests((prev) =>
          prev.map((item) =>
            item.id === reqId
              ? {
                  ...item,
                  status: 'settled',
                  settledAt: record.settledAt,
                  settlementBatchId: record.id,
                  ...(record.reference ? { reference: record.reference } : {}),
                }
              : item
          )
        );
      }

      toast.success(
        `Settled ₹${record.amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} for ${settlingTarget.shop.name} (${record.orderCount} orders).`,
        { id: toastId }
      );
      setSettlingTarget(null);
      setSettlementReferenceInput('');
    } catch (err: any) {
      toast.error(err.message || 'Failed to mark orders as settled', { id: toastId });
    } finally {
      setMarkingSettled(false);
    }
  };

  const handleRefreshSettlements = async () => {
    setRefreshingSettlements(true);
    try {
      const [allPaid, reqList, shopsPage] = await Promise.all([
        adminService.getAllPaidOrders(1000),
        adminService.getSettlementRequests(100),
        adminService.getShopsPage(200),
      ]);
      setSettlementPaidOrders(allPaid);
      setSettlementRequests(reqList);
      setShops((prev) => {
        const byId = new Map(prev.map((s) => [s.id, s]));
        shopsPage.items.forEach((s) => byId.set(s.id, s));
        return Array.from(byId.values());
      });
      toast.success(`Synced ${allPaid.length} verified paid order(s) from database.`);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to refresh settlements');
    } finally {
      setRefreshingSettlements(false);
    }
  };

  const handleOpenAuditOrders = async (shop: Shop) => {
    setAuditingShop(shop);
    setLoadingAuditOrders(true);
    setAuditModalOrders([]);
    try {
      const orders = await adminService.getAllOrdersForShop(shop.id, 500);
      setAuditModalOrders(orders);
    } catch (err: any) {
      toast.error(err?.message || 'Could not load shop orders for audit');
    } finally {
      setLoadingAuditOrders(false);
    }
  };

  const handleOpenVerifiedSettleModal = async (shop: Shop) => {
    setOpeningSettleShopId(shop.id);
    const toastId = toast.loading(`Verifying live pending orders for ${shop.name}...`);
    try {
      const freshPending = await adminService.getPendingOrdersForShop(shop.id, 500);
      if (freshPending.length === 0) {
        toast.success('No unsettled verified paid orders remain for this shop.', { id: toastId });
        void handleRefreshSettlements();
        return;
      }
      let customerCollected = 0;
      let platformFee = 0;
      let shopPayout = 0;
      freshPending.forEach((ord) => {
        const b = getOrderSettlementBreakdown(ord);
        if (!b.isSettleable) return;
        customerCollected += b.customerPaid;
        platformFee += b.platformFee;
        shopPayout += b.shopNet;
      });
      toast.dismiss(toastId);
      setSettlingTarget({
        shop,
        pendingOrders: freshPending,
        customerCollected: Number(customerCollected.toFixed(2)),
        platformFee: Number(platformFee.toFixed(2)),
        shopPayout: Number(shopPayout.toFixed(2)),
      });
      setSettlementReferenceInput('');
    } catch (err: any) {
      toast.error(err?.message || 'Could not verify pending orders', { id: toastId });
    } finally {
      setOpeningSettleShopId(null);
    }
  };

  // Duplicate mobile number check across all shops (surfaces at payout / settlement time)
  const duplicatePhoneMatchesByShopId = useMemo(() => {
    const normalizePhoneKey = (raw: unknown): string => {
      const digits = String(raw || '').replace(/\D+/g, '');
      if (digits.length < 10) return '';
      return digits.slice(-10);
    };
    const shopsByPhone = new Map<string, Shop[]>();
    shops.forEach((s) => {
      const keys = new Set<string>();
      const k1 = normalizePhoneKey(s.phone);
      const k2 = normalizePhoneKey(s.whatsappPhone);
      if (k1) keys.add(k1);
      if (k2) keys.add(k2);
      keys.forEach((k) => {
        const list = shopsByPhone.get(k);
        if (list) list.push(s);
        else shopsByPhone.set(k, [s]);
      });
    });

    const result: Record<string, Array<{ shop: Shop; matchedPhone: string }>> = {};
    shops.forEach((s) => {
      const seenIds = new Set<string>();
      const matches: Array<{ shop: Shop; matchedPhone: string }> = [];
      const keys = new Set<string>();
      const k1 = normalizePhoneKey(s.phone);
      const k2 = normalizePhoneKey(s.whatsappPhone);
      if (k1) keys.add(k1);
      if (k2) keys.add(k2);
      keys.forEach((k) => {
        (shopsByPhone.get(k) || []).forEach((other) => {
          if (other.id === s.id || seenIds.has(other.id)) return;
          seenIds.add(other.id);
          matches.push({ shop: other, matchedPhone: k });
        });
      });
      if (matches.length > 0) {
        matches.sort((a, b) => Number(a.shop.createdAt || 0) - Number(b.shop.createdAt || 0));
        result[s.id] = matches;
      }
    });
    return result;
  }, [shops]);

  // Exact weekly settlement summary per shop (uses ALL verified PAID orders, never capped to latest 100 global)
  const settlementSummary = useMemo(() => {
    const mergedById = new Map<string, PrintOrder>();
    printOrders.forEach((ord) => {
      const key = ord.id || `${ord.shopId}_${ord.token}_${ord.createdAt}`;
      mergedById.set(key, ord);
    });
    settlementPaidOrders.forEach((ord) => {
      const key = ord.id || `${ord.shopId}_${ord.token}_${ord.createdAt}`;
      mergedById.set(key, ord);
    });

    const ordersByShop = new Map<string, PrintOrder[]>();
    mergedById.forEach((ord) => {
      if (!ord.shopId) return;
      const list = ordersByShop.get(ord.shopId) || [];
      list.push(ord);
      ordersByShop.set(ord.shopId, list);
    });

    const rows = shops.map((shop) => {
      const shopOrders = ordersByShop.get(shop.id) || [];
      const pendingOrders: PrintOrder[] = [];
      let pendingCustomerCollected = 0;
      let pendingPlatformFee = 0;
      let pendingShopPayout = 0;
      let settledOrdersTotal = 0;
      let settledOrderCount = 0;
      let needsReviewCount = 0;

      shopOrders.forEach((ord) => {
        if (ord.shopId !== shop.id) return;
        const b = getOrderSettlementBreakdown(ord);
        if (b.needsReview) {
          needsReviewCount += 1;
          return;
        }
        if (!b.isPaid) return;
        if (b.isSettleable) {
          pendingOrders.push(ord);
          pendingCustomerCollected += b.customerPaid;
          pendingPlatformFee += b.platformFee;
          pendingShopPayout += b.shopNet;
        } else if (b.isSettled) {
          settledOrdersTotal += b.shopNet;
          settledOrderCount += 1;
        }
      });

      const history = shop.settlementHistory || [];
      const historySettledTotal = history.reduce((sum, h) => sum + (Number(h.amount) || 0), 0);
      // Use exact transferred payout history when available (avoids mixing net vs gross via Math.max)
      const totalSettled = Number(
        (history.length > 0 ? historySettledTotal : settledOrdersTotal).toFixed(2)
      );
      const lastSettledAt = history[0]?.settledAt || null;

      return {
        shop,
        pendingOrders,
        pendingOrderCount: pendingOrders.length,
        pendingCustomerCollected: Number(pendingCustomerCollected.toFixed(2)),
        pendingPlatformFee: Number(pendingPlatformFee.toFixed(2)),
        pendingShopPayout: Number(pendingShopPayout.toFixed(2)),
        totalSettled,
        settledOrderCount,
        needsReviewCount,
        lastSettledAt,
      };
    });

    rows.sort((a, b) => {
      if (b.pendingShopPayout !== a.pendingShopPayout) {
        return b.pendingShopPayout - a.pendingShopPayout;
      }
      if (b.needsReviewCount !== a.needsReviewCount) {
        return b.needsReviewCount - a.needsReviewCount;
      }
      if (b.totalSettled !== a.totalSettled) {
        return b.totalSettled - a.totalSettled;
      }
      return (a.shop.name || '').localeCompare(b.shop.name || '');
    });

    const totalPendingPayout = Number(
      rows.reduce((sum, r) => sum + r.pendingShopPayout, 0).toFixed(2)
    );
    const totalPendingCollected = Number(
      rows.reduce((sum, r) => sum + r.pendingCustomerCollected, 0).toFixed(2)
    );
    const totalPendingPlatformFee = Number(
      rows.reduce((sum, r) => sum + r.pendingPlatformFee, 0).toFixed(2)
    );
    const totalPendingOrders = rows.reduce((sum, r) => sum + r.pendingOrderCount, 0);
    const totalSettledAllTime = Number(
      rows.reduce((sum, r) => sum + r.totalSettled, 0).toFixed(2)
    );
    const shopsAwaitingCount = rows.filter((r) => r.pendingShopPayout > 0).length;

    const recentBatches: Array<ShopSettlementRecord & { shopName: string; shopId: string }> = [];
    shops.forEach((shop) => {
      (shop.settlementHistory || []).forEach((rec) => {
        recentBatches.push({
          ...rec,
          shopName: shop.name || 'Unnamed Shop',
          shopId: shop.id,
        });
      });
    });
    recentBatches.sort((a, b) => (b.settledAt || 0) - (a.settledAt || 0));

    return {
      rows,
      totalPendingPayout,
      totalPendingCollected,
      totalPendingPlatformFee,
      totalPendingOrders,
      totalSettledAllTime,
      shopsAwaitingCount,
      recentBatches,
    };
  }, [shops, printOrders, settlementPaidOrders]);

  const filteredSettlementRows = useMemo(() => {
    return settlementSummary.rows.filter((row) => {
      if (settlementFilter === 'pending' && row.pendingShopPayout <= 0) return false;
      if (settlementSearch.trim()) {
        const q = settlementSearch.toLowerCase().trim();
        return (
          (row.shop.name || '').toLowerCase().includes(q) ||
          (row.shop.upiId || '').toLowerCase().includes(q) ||
          (row.shop.upiName || '').toLowerCase().includes(q) ||
          (row.shop.id || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [settlementSummary.rows, settlementFilter, settlementSearch]);

  // ACCESS GATE SCREEN
  if (authChecking) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
          <span className="text-xs font-bold text-slate-500">Verifying Super Admin Authorization...</span>
        </div>
      </div>
    );
  }

  if (!isAdmin) {
    return null;
  }


  // Filtered lists
  const pendingShops = shops.filter(s => s.status === 'pending');
  const pendingSettlementRequests = settlementRequests.filter(r => r.status === 'pending');

  const filteredShops = shops.filter(s => {
    if (shopPlanFilter !== 'all' && (s.plan || s.subscription?.plan || 'free') !== shopPlanFilter) return false;
    if (shopSearch.trim()) {
      const q = shopSearch.toLowerCase().trim();
      return (
        (s.name || '').toLowerCase().includes(q) ||
        (s.address || '').toLowerCase().includes(q) ||
        (s.city || '').toLowerCase().includes(q) ||
        (s.district || '').toLowerCase().includes(q) ||
        (s.phone || '').toLowerCase().includes(q) ||
        (s.referralCode || '').toLowerCase().includes(q) ||
        (s.id || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const filteredPrintOrders = printOrders.filter(o => {
    if (orderStatusFilter !== 'all' && o.status !== orderStatusFilter) return false;
    if (orderSearch.trim()) {
      const q = orderSearch.toLowerCase().trim();
      return (
        (o.token || '').toLowerCase().includes(q) ||
        (o.id || '').toLowerCase().includes(q) ||
        (o.shopId || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      {/* Top Super Admin Header */}
      <div className="bg-slate-950 text-white p-6 rounded-3xl shadow-md border border-slate-800 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-indigo-700 flex items-center justify-center shadow-xs">
              <ShieldCheck className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
                EaziPrints Admin
              </h1>
              <div className="flex items-center gap-2 mt-0.5">
                <span className="text-[10px] font-extrabold uppercase tracking-wider bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded-full border border-emerald-400/30">
                  Super Administrator
                </span>
                <span className="text-xs text-slate-400">
                  {user?.email || 'Authorized Super Admin'}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/admin/whatsapp"
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition shadow-xs flex items-center gap-1.5"
            title="Open full-screen WhatsApp Business Inbox"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span>Open WhatsApp</span>
          </Link>

          <Link
            to="/store"
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs transition border border-slate-700 flex items-center gap-1.5"
          >
            <Store className="w-3.5 h-3.5 text-indigo-400" />
            <span>Store</span>
          </Link>

          <Link
            to="/dashboard"
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs transition border border-slate-700 flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5 text-emerald-400" />
            <span>Partner Dashboard</span>
          </Link>

          <button
            onClick={loadDashboard}
            className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs transition cursor-pointer shadow-xs flex items-center gap-1.5"
            title="Refresh database records"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh Data</span>
          </button>

          <button
            onClick={lockAdminVault}
            className="px-3.5 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300 font-bold text-xs transition cursor-pointer shadow-xs flex items-center gap-1.5"
            title="Immediately lock the admin vault"
          >
            <Lock className="w-3.5 h-3.5 text-rose-400" />
            <span>Lock Session</span>
          </button>
        </div>
      </div>


      {/* PLATFORM METRICS SUMMARY */}
      {stats && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-xs space-y-1">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Registered Print Shops</span>
            <div className="text-2xl font-black text-slate-900">{stats.totalShops}</div>
            <p className="text-[11px] text-emerald-600 font-semibold">{stats.openShops} currently open for orders</p>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-xs space-y-1">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Global Print Jobs</span>
            <div className="text-2xl font-black text-indigo-700">{stats.totalPrintOrders}</div>
            <p className="text-[11px] text-slate-500">₹{stats.totalPrintRevenue.toLocaleString('en-IN')} customer volume</p>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-xs space-y-1">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">B2B Store Supplies Orders</span>
            <div className="text-2xl font-black text-slate-900">{stats.totalStoreOrders}</div>
            <p className="text-[11px] text-emerald-600 font-semibold">₹{stats.totalStoreRevenue.toLocaleString('en-IN')} COD turnover</p>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-xs space-y-1">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Active Subscription Plans</span>
            <div className="text-2xl font-black text-slate-900">
              {stats.planBreakdown.starter + (stats.planBreakdown.growth || 0) + stats.planBreakdown.business + (stats.planBreakdown.business_annual || 0) + stats.planBreakdown.business_plus} <span className="text-xs font-normal text-slate-500">paid</span>
            </div>
            <p className="text-[11px] text-slate-500">
              {stats.planBreakdown.starter} Starter • {stats.planBreakdown.growth || 0} Growth • {stats.planBreakdown.business + (stats.planBreakdown.business_annual || 0)} Unlimited
            </p>
          </div>
        </div>
      )}

      {/* INSTANT SPAM ACCOUNT ALERT BANNER */}
      {(() => {
        const activeSpamCount = spamFlags.filter((f) => f.status !== 'cleared').length;
        if (activeSpamCount === 0 || activeTab === 'spam') return null;
        return (
          <div className="bg-rose-50 border border-rose-300 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0">
                <ShieldAlert className="w-4 h-4" />
              </div>
              <div>
                <p className="text-sm font-bold text-rose-950">
                  {activeSpamCount} Spam / Duplicate {activeSpamCount === 1 ? 'Account' : 'Accounts'} Detected
                </p>
                <p className="text-xs text-rose-800 mt-0.5">
                  These accounts remain unrestricted. Their referral commission is automatically locked on payment.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('spam')}
              className="h-9 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold whitespace-nowrap cursor-pointer"
            >
              Review Spam Alerts
            </button>
          </div>
        );
      })()}

      {/* MASTER ADMIN TABS */}
      <div className="flex items-center gap-2 border-b border-slate-200/80 pb-2 overflow-x-auto">
        {[
          { id: 'overview', label: 'Platform Overview' },
          { id: 'analytics', label: 'Website Analytics' },
          { id: 'shops', label: `Print Shops (${shops.length})`, badge: pendingShops.length > 0 ? `${pendingShops.length} Pending` : undefined },
          {
            id: 'settlements',
            label: 'Settlements',
            badge:
              pendingSettlementRequests.length > 0
                ? `${pendingSettlementRequests.length} New Req`
                : settlementSummary.totalPendingPayout > 0
                ? `₹${settlementSummary.totalPendingPayout.toLocaleString('en-IN')} Due`
                : undefined,
          },
          { id: 'orders', label: `Customer Print Jobs (${printOrders.length})` },
          { id: 'store', label: 'B2B Store Controls' },
          { id: 'audit', label: `Payment Audit Trail (${auditLogs.length})` },
          { id: 'whatsapp', label: 'WhatsApp Campaigns' },
          {
            id: 'spam',
            label: 'Spam Alerts',
            badge: (() => {
              const c = spamFlags.filter((f) => f.status !== 'cleared').length;
              return c > 0 ? `${c} New` : undefined;
            })(),
            danger: spamFlags.some((f) => f.status !== 'cleared'),
          },
          { id: 'settings', label: 'System & Super Admins' },
        ].map((tab: any) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as any)}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap flex items-center gap-2 ${
              activeTab === tab.id
                ? tab.danger
                  ? 'bg-rose-700 text-white shadow-xs'
                  : 'bg-slate-900 text-white shadow-xs'
                : tab.danger
                ? 'bg-rose-50 border border-rose-200 text-rose-800 hover:bg-rose-100'
                : 'bg-white border border-slate-200/80 text-slate-600 hover:bg-slate-50'
            }`}
          >
            <span>{tab.label}</span>
            {tab.badge && (
              <span
                className={`font-bold text-[10px] px-2 py-0.5 rounded-md ${
                  tab.danger ? 'bg-rose-600 text-white' : 'bg-amber-500 text-slate-950'
                }`}
              >
                {tab.badge}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {pendingSettlementRequests.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
                  <Wallet className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    {pendingSettlementRequests.length} New Early Settlement{' '}
                    {pendingSettlementRequests.length === 1 ? 'Request' : 'Requests'} (24h Credit SLA)
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    ₹5 express charge applies per urgent payout request. Review and transfer via UPI within 24 hours.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('settlements')}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition cursor-pointer shrink-0"
              >
                Review Requests
              </button>
            </div>
          )}
          {/* Quick Action Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="bg-gradient-to-br from-indigo-50 to-white p-6 rounded-3xl border border-indigo-100 shadow-xs space-y-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center">
                <Building2 className="w-5 h-5" />
              </div>
              <h2 className="font-black text-base text-slate-900">Manage Print Shops</h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                Review verified print partner shops, change subscription tiers, adjust custom pricing, and pause or resume shops.
              </p>
              <button
                onClick={() => setActiveTab('shops')}
                className="text-xs font-bold text-indigo-700 hover:text-indigo-800 flex items-center gap-1 cursor-pointer pt-1"
              >
                <span>Open Shops Directory</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="bg-gradient-to-br from-emerald-50 to-white p-6 rounded-3xl border border-emerald-100 shadow-xs space-y-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center">
                <Store className="w-5 h-5" />
              </div>
              <h2 className="font-black text-base text-slate-900">B2B Supplies Store</h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                Add new products, adjust wholesale prices in ₹, manage stock, configure 12 supply categories, and review COD orders.
              </p>
              <Link
                to="/store/admin?tab=products&action=new"
                className="text-xs font-bold text-emerald-700 hover:text-emerald-800 flex items-center gap-1 pt-1"
              >
                <span>Add Product & Price</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="bg-gradient-to-br from-amber-50 to-white p-6 rounded-3xl border border-amber-100 shadow-xs space-y-3">
              <div className="w-10 h-10 rounded-xl bg-amber-600 text-white flex items-center justify-center">
                <Megaphone className="w-5 h-5" />
              </div>
              <h2 className="font-black text-base text-slate-900">Platform Announcements</h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                Broadcast instant notification banners to all customer and print partner screens across the country.
              </p>
              <button
                onClick={() => setActiveTab('settings')}
                className="text-xs font-bold text-amber-800 hover:text-amber-900 flex items-center gap-1 cursor-pointer pt-1"
              >
                <span>Configure Announcements</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Subscription Breakdown */}
          {stats && (
            <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-6 space-y-4">
              <h2 className="font-bold text-sm text-slate-900">Partner Subscription Distribution</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-center">
                  <span className="text-xs text-slate-500 font-semibold block">Free</span>
                  <span className="text-2xl font-black text-slate-900">{stats.planBreakdown.free}</span>
                  <span className="text-[10px] text-slate-400 block mt-0.5">10/day • 1 printer</span>
                </div>
                <div className="p-4 rounded-2xl bg-blue-50 border border-blue-200 text-center">
                  <span className="text-xs text-blue-800 font-semibold block">Starter (₹99/mo)</span>
                  <span className="text-2xl font-black text-blue-900">{stats.planBreakdown.starter}</span>
                  <span className="text-[10px] text-blue-600 block mt-0.5">400/mo • 2 printers</span>
                </div>
                <div className="p-4 rounded-2xl bg-violet-50 border border-violet-200 text-center">
                  <span className="text-xs text-violet-800 font-semibold block">Growth (₹199/mo)</span>
                  <span className="text-2xl font-black text-violet-900">{stats.planBreakdown.growth || 0}</span>
                  <span className="text-[10px] text-violet-600 block mt-0.5">500/mo • 3 printers</span>
                </div>
                <div className="p-4 rounded-2xl bg-indigo-50 border border-indigo-200 text-center">
                  <span className="text-xs text-indigo-800 font-semibold block">Unlimited (₹399/mo)</span>
                  <span className="text-2xl font-black text-indigo-900">{stats.planBreakdown.business}</span>
                  <span className="text-[10px] text-indigo-600 block mt-0.5">Unlimited • 10 printers</span>
                </div>
                <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-center">
                  <span className="text-xs text-emerald-800 font-semibold block">Legacy Yearly</span>
                  <span className="text-2xl font-black text-emerald-900">{stats.planBreakdown.business_annual || 0}</span>
                  <span className="text-[10px] text-emerald-700 block mt-0.5">Unlimited • 10 printers</span>
                </div>
                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-center">
                  <span className="text-xs text-amber-800 font-semibold block">VIP Plus</span>
                  <span className="text-2xl font-black text-amber-900">{stats.planBreakdown.business_plus}</span>
                  <span className="text-[10px] text-amber-600 block mt-0.5">Custom Annual</span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: PRINT SHOPS DIRECTORY & CONTROL */}
      {activeTab === 'shops' && (
        <div className="space-y-6">
          {/* PENDING APPROVALS SECTION */}
          {pendingShops.length > 0 && (
            <div className="bg-amber-50 border-2 border-amber-300 rounded-3xl p-6 space-y-4 shadow-sm">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-amber-500 text-white flex items-center justify-center font-black shadow-xs">
                    <Clock className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-black text-slate-900 text-base">
                      Action Required: Pending Partner Shop Applications ({pendingShops.length})
                    </h3>
                    <p className="text-xs text-slate-600">
                      Verify physical address and GPS storefront pin before activating print partners.
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {pendingShops.map((pShop) => {
                  const pMapHref =
                    (pShop.mapLink || '').trim() ||
                    (pShop.location
                      ? `https://www.google.com/maps?q=${pShop.location.lat},${pShop.location.lng}`
                      : '');
                  return (
                    <div key={pShop.id} className="bg-white rounded-2xl border border-amber-200 p-4 space-y-3 shadow-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h4 className="font-black text-slate-900 text-sm truncate">{pShop.name}</h4>
                          <p className="text-xs text-slate-500">{pShop.address || 'Address not specified'}</p>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1">
                            {pShop.city && (
                              <span className="text-[10px] font-bold bg-slate-100 text-slate-700 px-2 py-0.5 rounded">
                                {pShop.city}
                              </span>
                            )}
                            <span className="text-[10px] font-bold bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded">
                              {pShop.district || 'Kerala'}
                            </span>
                            {pShop.pinCode && (
                              <span className="text-[10px] font-mono font-bold text-slate-500">
                                PIN: {pShop.pinCode}
                              </span>
                            )}
                            {pShop.phone && (
                              <span className="text-[10px] font-semibold text-slate-500">
                                • {pShop.phone}
                              </span>
                            )}
                          </div>
                          {pShop.upiId && (
                            <p className="text-[10px] text-slate-500 mt-1">
                              UPI: <span className="font-mono font-bold text-slate-700">{pShop.upiId}</span>
                              {pShop.upiName ? ` (${pShop.upiName})` : ''}
                            </p>
                          )}
                        </div>
                        <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 shrink-0">
                          Pending
                        </span>
                      </div>

                      {/* Google Maps verification row + Request Details shortcut */}
                      <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-1.5 text-slate-700 min-w-0">
                          <MapPin className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                          {pMapHref ? (
                            <a
                              href={pMapHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 inline-flex items-center gap-1 truncate"
                            >
                              <span>Open Google Maps Link</span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                          ) : (
                            <span className="text-[11px] font-bold text-rose-600">No Google Maps link submitted</span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setRequestingDetailsShop(pShop)}
                          className="text-[11px] font-bold text-amber-800 bg-amber-100 hover:bg-amber-200 border border-amber-300 px-2.5 py-1 rounded-lg inline-flex items-center gap-1 cursor-pointer transition shrink-0"
                        >
                          <MessageSquareWarning className="w-3 h-3" />
                          <span>Request Details</span>
                        </button>
                      </div>

                      {pShop.adminVerificationRequest && (
                        <div className="text-[11px] bg-amber-50/80 border border-amber-200 rounded-xl px-2.5 py-1.5 text-amber-900 flex items-center justify-between gap-2">
                          <span className="truncate">
                            <strong>Requested:</strong> {pShop.adminVerificationRequest.title}
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-[10px] font-bold text-amber-700">
                              {pShop.adminRequestDismissedId === pShop.adminVerificationRequest.id ? 'Seen' : 'Pending Popup'}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleClearAdminRequest(pShop)}
                              className="text-[10px] font-bold text-rose-600 hover:text-rose-800 underline cursor-pointer"
                            >
                              Clear
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Approval Action Buttons */}
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          onClick={() => handleApproveShop(pShop)}
                          className="flex-1 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Approve</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setInspectingShop(pShop)}
                          className="py-2 px-3 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 font-bold text-xs transition cursor-pointer flex items-center gap-1"
                        >
                          <Edit className="w-3.5 h-3.5" />
                          <span>View / Edit</span>
                        </button>
                        <button
                          onClick={() => handleRejectShop(pShop)}
                          className="py-2 px-3 rounded-xl border border-slate-200 hover:bg-rose-50 hover:text-rose-700 text-slate-600 font-bold text-xs transition cursor-pointer"
                        >
                          Reject
                        </button>
                        <button
                          type="button"
                          onClick={() => openDeleteShopModal(pShop)}
                          title="Permanently delete this shop"
                          className="py-2 px-2.5 rounded-xl bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 font-bold text-xs transition cursor-pointer flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-6 space-y-4">
            <div className="flex flex-col sm:flex-row gap-3 items-center justify-between">
              <div className="relative w-full sm:w-80">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={shopSearch}
                  onChange={(e) => setShopSearch(e.target.value)}
                  placeholder="Search shops by name, city, referral code, or ID..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <span className="text-xs font-semibold text-slate-500">Plan Filter:</span>
                <select
                  value={shopPlanFilter}
                  onChange={(e) => setShopPlanFilter(e.target.value)}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold bg-white cursor-pointer"
                >
                  <option value="all">All Plans</option>
                  <option value="free">Free (10/day)</option>
                  <option value="starter">Starter (₹99/mo • ₹1,188/yr)</option>
                  <option value="growth">Growth (₹199/mo • ₹2,388/yr)</option>
                  <option value="business">Unlimited (₹399/mo • ₹4,788/yr)</option>
                  <option value="business_annual">Legacy Yearly (₹4,788/yr)</option>
                  <option value="business_plus">VIP Plus (Custom)</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-100">
                  <tr>
                    <th className="py-2.5 px-3">Shop Name & Address</th>
                    <th className="py-2.5 px-3">Approval Status</th>
                    <th className="py-2.5 px-3">Plan</th>
                    <th className="py-2.5 px-3">Store Status</th>
                    <th className="py-2.5 px-3">Google Maps</th>
                    <th className="py-2.5 px-3">Hardware</th>
                    <th className="py-2.5 px-3 text-right">Master Controls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredShops.map((shop) => {
                    const currentPlan = (shop.plan || shop.subscription?.plan || 'free') as SubscriptionPlanId;
                    const isOpen = shop.isOpen !== false;
                    const isApproved = shop.status === 'approved' || (!shop.status && shop.id);
                    const isPending = shop.status === 'pending';
                    const shopMapHref =
                      (shop.mapLink || '').trim() ||
                      (shop.location
                        ? `https://www.google.com/maps?q=${shop.location.lat},${shop.location.lng}`
                        : '');

                    return (
                      <tr key={shop.id} className="hover:bg-slate-50/50">
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-2">
                            <p className="font-bold text-slate-900 text-sm">{shop.name || 'Unnamed Shop'}</p>
                            {shop.adminVerificationRequest && (
                              <span
                                title={`Details requested: ${shop.adminVerificationRequest.title}`}
                                className="inline-flex items-center gap-1 text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200"
                              >
                                <span>Info Requested</span>
                                <button
                                  type="button"
                                  onClick={() => handleClearAdminRequest(shop)}
                                  title="Clear verification request"
                                  className="text-rose-600 hover:text-rose-900 font-black ml-0.5 cursor-pointer"
                                >
                                  ×
                                </button>
                              </span>
                            )}
                          </div>
                          <p className="text-slate-500 text-[11px] truncate max-w-xs">{shop.address || 'No address set'}</p>
                          <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                            <span className="font-mono text-[10px] text-slate-400">ID: {shop.id.slice(0, 10)}</span>
                            {shop.city && (
                              <span className="text-[10px] font-semibold text-slate-700 bg-slate-100 px-1.5 py-0.2 rounded">
                                {shop.city}
                              </span>
                            )}
                            {shop.district && (
                              <span className="text-[10px] font-semibold text-indigo-600 bg-indigo-50 px-1.5 py-0.2 rounded">
                                {shop.district}
                              </span>
                            )}
                            {shop.referralCode && (
                              <span className="font-mono text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.2 rounded">
                                Ref: {shop.referralCode}
                              </span>
                            )}
                            {shop.nameboardImage && (
                              <span className="text-[10px] font-semibold text-sky-700 bg-sky-50 border border-sky-200 px-1.5 py-0.2 rounded">
                                Board Photo
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          {isApproved ? (
                            <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200 flex items-center gap-1 w-fit">
                              <Check className="w-3 h-3" />
                              <span>Approved</span>
                            </span>
                          ) : isPending ? (
                            <span className="text-[10px] font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full border border-amber-300 flex items-center gap-1 w-fit">
                              <Clock className="w-3 h-3" />
                              <span>Pending</span>
                            </span>
                          ) : (
                            <span className="text-[10px] font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded-full border border-rose-200 w-fit">
                              Rejected
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          <span className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full border ${
                            currentPlan === 'business_annual' ? 'bg-emerald-100 text-emerald-900 border-emerald-300' :
                            currentPlan === 'business_plus' ? 'bg-amber-100 text-amber-900 border-amber-300' :
                            currentPlan === 'business' ? 'bg-indigo-100 text-indigo-900 border-indigo-200' :
                            currentPlan === 'growth' ? 'bg-violet-100 text-violet-900 border-violet-200' :
                            currentPlan === 'starter' ? 'bg-blue-100 text-blue-900 border-blue-200' :
                            'bg-slate-100 text-slate-700 border-slate-200'
                          }`}>
                            {PARTNER_PLANS[currentPlan]?.name || currentPlan}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          <button
                            onClick={() => handleToggleShopOpen(shop)}
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full cursor-pointer transition ${
                              isOpen ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'
                            }`}
                            title="Click to toggle shop open/pause"
                          >
                            {isOpen ? 'Open' : 'Paused'}
                          </button>
                        </td>
                        <td className="py-3 px-3">
                          {shopMapHref ? (
                            <a
                              href={shopMapHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 inline-flex items-center gap-1"
                            >
                              <MapPin className="w-3 h-3" />
                              <span>Open Map</span>
                              <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          ) : (
                            <span className="text-[10px] font-semibold text-rose-500">Missing Link</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-slate-600">
                          {shop.printers?.length ? `${shop.printers.length} printer(s)` : 'None mapped'}
                        </td>
                        <td className="py-3 px-3 text-right space-x-1.5 whitespace-nowrap">
                          {isPending && (
                            <button
                              onClick={() => handleApproveShop(shop)}
                              className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[10px] font-bold cursor-pointer transition shadow-xs"
                            >
                              Approve
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setInspectingShop(shop)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-[10px] font-bold cursor-pointer transition shadow-xs"
                            title="View and edit all shop details"
                          >
                            <Edit className="w-3 h-3" />
                            <span>View / Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setRequestingDetailsShop(shop)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 rounded-lg text-[10px] font-bold cursor-pointer transition"
                            title="Request corrected details or Google Maps link (pops up on shop dashboard)"
                          >
                            <MessageSquareWarning className="w-3 h-3" />
                            <span>Request Info</span>
                          </button>
                          {(() => {
                            const remainingMs = getTestDemoRemainingMs(shop, demoNow);
                            const demoActive = remainingMs > 0;
                            return (
                              <button
                                type="button"
                                onClick={() => handleToggleTestDemo(shop)}
                                disabled={togglingDemoId === shop.id}
                                title={
                                  demoActive
                                    ? 'Click to stop free Test Demo early'
                                    : 'Enable 10-minute free QR printing demo for this shop'
                                }
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold cursor-pointer transition shadow-xs disabled:opacity-60 ${
                                  demoActive
                                    ? 'bg-amber-500 hover:bg-amber-600 text-white'
                                    : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                }`}
                              >
                                {demoActive ? (
                                  <>
                                    <Square className="w-2.5 h-2.5 fill-current" />
                                    <span className="tabular-nums">
                                      Demo {formatDemoCountdown(remainingMs)}
                                    </span>
                                  </>
                                ) : (
                                  <>
                                    <Play className="w-2.5 h-2.5 fill-current" />
                                    <span>Test Demo</span>
                                  </>
                                )}
                              </button>
                            );
                          })()}
                          <button
                            onClick={() => {
                              setEditingShop(shop);
                              setSelectedPlan(currentPlan);
                              setCustomPlusPrice(shop.businessPlusPrice || 1499);
                            }}
                            className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[10px] font-bold cursor-pointer transition shadow-xs"
                          >
                            Plan
                          </button>
                          <button
                            type="button"
                            onClick={() => openDeleteShopModal(shop)}
                            className="inline-flex items-center gap-1 px-2 py-1 bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 rounded-lg text-[10px] font-bold cursor-pointer transition"
                            title="Delete shop permanently (requires admin password)"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                          <Link
                            to={`/shop/${shop.id}`}
                            target="_blank"
                            className="p-1 text-slate-500 hover:text-indigo-600 rounded inline-block"
                            title="View public shop page"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {hasMoreShops && (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  onClick={handleLoadMoreShops}
                  disabled={loadingMoreShops}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-bold text-slate-700 transition cursor-pointer disabled:opacity-60"
                >
                  {loadingMoreShops && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{loadingMoreShops ? 'Loading shops...' : 'Load More Shops'}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2B: WEEKLY PARTNER SETTLEMENTS */}
      {activeTab === 'settlements' && (
        <div className="space-y-6">
          {/* NEW EARLY SETTLEMENT REQUESTS QUEUE (24h Express • ₹5 Charge) */}
          <div className={`rounded-3xl border shadow-xs p-6 space-y-4 ${
            pendingSettlementRequests.length > 0
              ? 'bg-amber-50/70 border-amber-300'
              : 'bg-white border-slate-200/90'
          }`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  pendingSettlementRequests.length > 0
                    ? 'bg-amber-500 text-white'
                    : 'bg-slate-100 text-slate-600'
                }`}>
                  <Clock className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-black text-base text-slate-900">
                    New Early Settlement Requests ({pendingSettlementRequests.length} Pending)
                  </h2>
                  <p className="text-xs text-slate-600">
                    Shops requesting urgent payout within 24 hours (₹5.00 express fee deducted from payout).
                  </p>
                </div>
              </div>
              {pendingSettlementRequests.length > 0 && (
                <span className="text-xs font-bold bg-amber-500 text-slate-950 px-3 py-1 rounded-full">
                  Credit within 24 hrs
                </span>
              )}
            </div>

            {settlementRequests.length === 0 ? (
              <div className="bg-slate-50 border border-dashed border-slate-200 rounded-2xl p-6 text-center text-xs text-slate-500">
                No early settlement requests from shops yet. All regular settlements happen free every Sunday.
              </div>
            ) : (
              <div className="overflow-x-auto bg-white rounded-2xl border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-100">
                    <tr>
                      <th className="py-2.5 px-3">Requested</th>
                      <th className="py-2.5 px-3">Print Shop</th>
                      <th className="py-2.5 px-3">UPI Details</th>
                      <th className="py-2.5 px-3 text-center">Orders</th>
                      <th className="py-2.5 px-3 text-right">Gross</th>
                      <th className="py-2.5 px-3 text-right">₹5 Fee</th>
                      <th className="py-2.5 px-3 text-right">Net Payout</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {settlementRequests.slice(0, 30).map((req) => {
                      const isPending = req.status === 'pending';
                      return (
                        <tr key={req.id} className={isPending ? 'bg-amber-50/40 hover:bg-amber-50/80' : 'hover:bg-slate-50/50'}>
                          <td className="py-3 px-3 whitespace-nowrap text-slate-600">
                            <div className="font-semibold text-slate-800">
                              {new Date(req.createdAt).toLocaleDateString('en-IN', {
                                day: 'numeric',
                                month: 'short',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </div>
                          </td>
                          <td className="py-3 px-3 font-bold text-slate-900">
                            <div>{req.shopName || req.shopId}</div>
                            {(duplicatePhoneMatchesByShopId[req.shopId]?.length || 0) > 0 && (
                              <div className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold text-rose-800 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded">
                                <AlertTriangle className="w-3 h-3 shrink-0" />
                                <span>
                                  Duplicate # ({duplicatePhoneMatchesByShopId[req.shopId][0].matchedPhone}) with{' '}
                                  {duplicatePhoneMatchesByShopId[req.shopId][0].shop.name || 'another shop'}
                                </span>
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3">
                            <div className="inline-flex items-center gap-1.5">
                              <span className="font-mono font-bold text-slate-800">{req.upiId}</span>
                              <button
                                type="button"
                                onClick={() => handleCopyUpi(req.upiId)}
                                className="text-slate-400 hover:text-indigo-600 cursor-pointer"
                                title="Copy UPI ID"
                              >
                                {copiedUpiId === req.upiId ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                            <div className="text-[11px] text-slate-500">{req.upiName}</div>
                          </td>
                          <td className="py-3 px-3 text-center font-bold text-slate-700 tabular-nums">
                            {req.orderCount}
                          </td>
                          <td className="py-3 px-3 text-right tabular-nums text-slate-600">
                            ₹{Number(req.grossAmount || 0).toFixed(2)}
                          </td>
                          <td className="py-3 px-3 text-right tabular-nums text-rose-600 font-semibold">
                            −₹{Number(req.expressFee || 5).toFixed(2)}
                          </td>
                          <td className="py-3 px-3 text-right tabular-nums font-black text-emerald-700 text-sm">
                            ₹{Number(req.netPayoutAmount || 0).toFixed(2)}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                              req.status === 'settled'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : req.status === 'rejected'
                                ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                : 'bg-amber-100 text-amber-900 border border-amber-300'
                            }`}>
                              {req.status === 'settled'
                                ? 'Settled'
                                : req.status === 'rejected'
                                ? 'Declined'
                                : 'New • 24h Due'}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-right whitespace-nowrap">
                            {isPending ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleOpenRequestSettlementModal(req)}
                                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] transition cursor-pointer"
                                >
                                  Pay &amp; Settle
                                </button>
                                {confirmingRejectReqId === req.id ? (
                                  <button
                                    type="button"
                                    disabled={rejectingReqId === req.id}
                                    onClick={() => handleDeclineSettlementRequest(req)}
                                    className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] transition cursor-pointer disabled:opacity-50"
                                  >
                                    {rejectingReqId === req.id ? '...' : 'Confirm Decline'}
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmingRejectReqId(req.id)}
                                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 font-semibold text-[11px] transition cursor-pointer"
                                  >
                                    Decline
                                  </button>
                                )}
                              </div>
                            ) : (
                              <span className="font-mono text-[10px] text-slate-400">
                                {req.reference || req.settlementBatchId || '—'}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Top Sunday Settlement KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-emerald-50/80 border border-emerald-200 rounded-2xl p-4 space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider">
                  Exact Payout Owed (Sunday)
                </span>
                <Wallet className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="text-2xl font-black text-emerald-950 tabular-nums">
                ₹{settlementSummary.totalPendingPayout.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
              <p className="text-[11px] text-emerald-700 font-semibold">
                {settlementSummary.shopsAwaitingCount} shop(s) awaiting payout • Next: {getNextSundayLabel()}
              </p>
            </div>

            <div className="bg-white border border-slate-200/90 rounded-2xl p-4 space-y-1">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                Customer Collected (Pending)
              </span>
              <div className="text-2xl font-black text-slate-900 tabular-nums">
                ₹{settlementSummary.totalPendingCollected.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
              <p className="text-[11px] text-slate-500 font-medium">
                Across {settlementSummary.totalPendingOrders} unsettled paid order(s)
              </p>
            </div>

            <div className="bg-indigo-50/70 border border-indigo-200 rounded-2xl p-4 space-y-1">
              <span className="text-[11px] font-bold text-indigo-800 uppercase tracking-wider">
                Platform Margin Kept (&gt;₹25, 3.5% Rounded)
              </span>
              <div className="text-2xl font-black text-indigo-950 tabular-nums">
                ₹{settlementSummary.totalPendingPlatformFee.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
              <p className="text-[11px] text-indigo-700 font-medium">
                Retained in platform Razorpay account
              </p>
            </div>

            <div className="bg-white border border-slate-200/90 rounded-2xl p-4 space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  Total Settled All-Time
                </span>
                <Calendar className="w-4 h-4 text-slate-400" />
              </div>
              <div className="text-2xl font-black text-slate-900 tabular-nums">
                ₹{settlementSummary.totalSettledAllTime.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
              <p className="text-[11px] text-slate-500 font-medium">
                {settlementSummary.recentBatches.length} completed payout batch(es)
              </p>
            </div>
          </div>

          {/* Per-Shop Exact Settlement Table */}
          <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-6 space-y-4">
            <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
              <div>
                <h2 className="font-black text-base text-slate-900">Shop Sunday UPI Settlements</h2>
                <p className="text-xs text-slate-500">
                  Transfer the exact payout amount to each shop&apos;s UPI ID every Sunday, then click <strong>Mark as Settled</strong>.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <div className="relative flex-1 sm:w-64">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={settlementSearch}
                    onChange={(e) => setSettlementSearch(e.target.value)}
                    placeholder="Search shop name or UPI ID..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <select
                  value={settlementFilter}
                  onChange={(e) => setSettlementFilter(e.target.value as 'all' | 'pending')}
                  className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold bg-white cursor-pointer"
                >
                  <option value="all">All Shops ({settlementSummary.rows.length})</option>
                  <option value="pending">Pending Only ({settlementSummary.shopsAwaitingCount})</option>
                </select>
                <button
                  type="button"
                  disabled={refreshingSettlements}
                  onClick={() => void handleRefreshSettlements()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${refreshingSettlements ? 'animate-spin' : ''}`} />
                  <span>Sync DB</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-100">
                  <tr>
                    <th className="py-2.5 px-3">Print Shop</th>
                    <th className="py-2.5 px-3">Payout UPI ID</th>
                    <th className="py-2.5 px-3 text-center">Unsettled Orders</th>
                    <th className="py-2.5 px-3 text-right">Customer Collected</th>
                    <th className="py-2.5 px-3 text-right">Platform Margin</th>
                    <th className="py-2.5 px-3 text-right">Exact Amount to Settle</th>
                    <th className="py-2.5 px-3 text-right">Settled So Far</th>
                    <th className="py-2.5 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredSettlementRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-slate-400 font-medium">
                        No shops match the current settlement filter.
                      </td>
                    </tr>
                  ) : (
                    filteredSettlementRows.map((row) => {
                      const hasPending = row.pendingShopPayout > 0;
                      const upi = (row.shop.upiId || '').trim();
                      return (
                        <tr key={row.shop.id} className={hasPending ? 'bg-emerald-50/30 hover:bg-emerald-50/60' : 'hover:bg-slate-50/50'}>
                          <td className="py-3.5 px-3">
                            <p className="font-bold text-slate-900 text-sm">{row.shop.name || 'Unnamed Shop'}</p>
                            <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                              <span className="font-mono text-[10px] text-slate-400">ID: {row.shop.id.slice(0, 10)}</span>
                              {row.shop.referralCode && (
                                <span className="font-mono text-[10px] font-semibold text-indigo-700 bg-indigo-50 border border-indigo-100 px-1.5 py-0.5 rounded">
                                  Ref: {row.shop.referralCode}
                                </span>
                              )}
                              {row.lastSettledAt && (
                                <span className="text-[10px] text-slate-500">
                                  • Last paid {new Date(row.lastSettledAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                                </span>
                              )}
                            </div>
                            {(duplicatePhoneMatchesByShopId[row.shop.id]?.length || 0) > 0 && (
                              <div className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold text-rose-800 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded">
                                <AlertTriangle className="w-3 h-3 shrink-0" />
                                <span>
                                  Duplicate mobile # ({duplicatePhoneMatchesByShopId[row.shop.id][0].matchedPhone}) with{' '}
                                  {duplicatePhoneMatchesByShopId[row.shop.id][0].shop.name || 'another shop'}
                                  {duplicatePhoneMatchesByShopId[row.shop.id][0].shop.referralCode
                                    ? ` [${duplicatePhoneMatchesByShopId[row.shop.id][0].shop.referralCode}]`
                                    : ''}
                                </span>
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-3">
                            {upi ? (
                              <div className="space-y-0.5">
                                <div className="inline-flex items-center gap-1.5 bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-lg">
                                  <span className="font-mono font-bold text-slate-800 text-[11px]">{upi}</span>
                                  <button
                                    type="button"
                                    onClick={() => handleCopyUpi(upi)}
                                    className="text-slate-400 hover:text-indigo-600 cursor-pointer"
                                    title="Copy UPI ID"
                                  >
                                    {copiedUpiId === upi ? (
                                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                                    ) : (
                                      <Copy className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                </div>
                                {row.shop.upiName && (
                                  <p className="text-[11px] font-semibold text-slate-600 pl-0.5">
                                    {row.shop.upiName}
                                  </p>
                                )}
                              </div>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-800 bg-amber-100 border border-amber-200 px-2 py-0.5 rounded-full">
                                <AlertTriangle className="w-3 h-3" />
                                Missing UPI ID
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-3 text-center">
                            <span className={`font-bold tabular-nums px-2 py-0.5 rounded-full ${hasPending ? 'bg-indigo-100 text-indigo-800' : 'text-slate-400'}`}>
                              {row.pendingOrderCount}
                            </span>
                          </td>
                          <td className="py-3.5 px-3 text-right font-semibold text-slate-700 tabular-nums">
                            ₹{row.pendingCustomerCollected.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                          <td className="py-3.5 px-3 text-right font-semibold text-indigo-700 tabular-nums">
                            ₹{row.pendingPlatformFee.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                          <td className="py-3.5 px-3 text-right">
                            <span className={`text-sm font-black tabular-nums ${hasPending ? 'text-emerald-700' : 'text-slate-400'}`}>
                              ₹{row.pendingShopPayout.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </span>
                          </td>
                          <td className="py-3.5 px-3 text-right font-semibold text-slate-600 tabular-nums">
                            ₹{row.totalSettled.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                          <td className="py-3.5 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {row.needsReviewCount > 0 && (
                                <button
                                  type="button"
                                  onClick={() => void handleOpenAuditOrders(row.shop)}
                                  className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold hover:bg-amber-100 cursor-pointer"
                                  title="Orders excluded pending manual review"
                                >
                                  <AlertTriangle className="w-3 h-3" />
                                  <span>{row.needsReviewCount} review</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => void handleOpenAuditOrders(row.shop)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-[11px] transition cursor-pointer"
                                title="Inspect exact orders behind this balance"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Inspect</span>
                              </button>
                              {hasPending ? (
                                <button
                                  type="button"
                                  disabled={openingSettleShopId === row.shop.id}
                                  onClick={() => void handleOpenVerifiedSettleModal(row.shop)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] transition cursor-pointer shadow-xs disabled:opacity-60"
                                >
                                  {openingSettleShopId === row.shop.id ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                  )}
                                  <span>Mark as Settled</span>
                                </button>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-400 bg-slate-100 px-2.5 py-1 rounded-lg">
                                  <Check className="w-3 h-3" />
                                  Settled
                                </span>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Completed Settlements Audit Log */}
          <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm text-slate-900">Completed Sunday Settlement Batches</h3>
                <p className="text-xs text-slate-500">Permanent record of all partner UPI payouts marked as settled.</p>
              </div>
              <span className="text-xs font-bold text-slate-500">
                {settlementSummary.recentBatches.length} batch(es)
              </span>
            </div>

            {settlementSummary.recentBatches.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                No payouts have been marked as settled yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-100">
                    <tr>
                      <th className="py-2.5 px-3">Date & Batch ID</th>
                      <th className="py-2.5 px-3">Shop</th>
                      <th className="py-2.5 px-3">UPI ID</th>
                      <th className="py-2.5 px-3 text-center">Orders</th>
                      <th className="py-2.5 px-3 text-right">Collected</th>
                      <th className="py-2.5 px-3 text-right">Margin Kept</th>
                      <th className="py-2.5 px-3 text-right">Paid to Shop</th>
                      <th className="py-2.5 px-3">UTR / Ref</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {settlementSummary.recentBatches.slice(0, 50).map((batch) => (
                      <tr key={`${batch.shopId}-${batch.id}`} className="hover:bg-slate-50/50">
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="font-semibold text-slate-800">
                            {new Date(batch.settledAt).toLocaleDateString('en-IN', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </div>
                          <div className="font-mono text-[10px] text-slate-400">{batch.id}</div>
                        </td>
                        <td className="py-3 px-3 font-bold text-slate-900">{batch.shopName}</td>
                        <td className="py-3 px-3">
                          <div className="font-mono text-[11px] text-slate-700">{batch.upiId}</div>
                          {batch.upiName && (
                            <div className="text-[10px] font-semibold text-slate-500">{batch.upiName}</div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-center font-bold text-slate-700">{batch.orderCount}</td>
                        <td className="py-3 px-3 text-right tabular-nums text-slate-600">
                          ₹{Number(batch.customerCollected || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums text-indigo-700 font-semibold">
                          ₹{Number(batch.platformFee || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums font-black text-emerald-700">
                          <div>₹{Number(batch.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
                          {batch.expressFee && batch.expressFee > 0 && (
                            <div className="text-[10px] font-semibold text-amber-700">
                              Express (−₹{Number(batch.expressFee).toFixed(0)})
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 font-mono text-[11px] text-slate-600">
                          {batch.reference || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: CUSTOMER PRINT JOBS (GLOBAL QUEUE) */}
      {activeTab === 'orders' && (
        <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-6 space-y-4">
          <div className="flex flex-col sm:flex-row gap-3 items-center justify-between">
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                placeholder="Search by order token (e.g. PH-1234)..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <span className="text-xs font-semibold text-slate-500">Status:</span>
              <select
                value={orderStatusFilter}
                onChange={(e) => setOrderStatusFilter(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold bg-white cursor-pointer"
              >
                <option value="all">All Statuses</option>
                <option value="Payment Complete">Payment Complete</option>
                <option value="Printing Started">Printing Started</option>
                <option value="Ready for Pickup">Ready for Pickup</option>
                <option value="Completed">Completed</option>
                <option value="Cancelled">Cancelled</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-100">
                <tr>
                  <th className="py-2.5 px-3">Token</th>
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Shop Destination</th>
                  <th className="py-2.5 px-3">Files / Pages</th>
                  <th className="py-2.5 px-3">Amount</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Master Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredPrintOrders.map((ord) => {
                  const shop = shops.find(s => s.id === ord.shopId);
                  return (
                    <tr key={ord.id || ord.token} className="hover:bg-slate-50/50">
                      <td className="py-3 px-3 font-mono font-black text-indigo-700">
                        <Link to={`/track/${ord.id || ord.token}`} className="hover:underline">
                          #{ord.token}
                        </Link>
                      </td>
                      <td className="py-3 px-3 text-slate-500 whitespace-nowrap">
                        {new Date(ord.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                      </td>
                      <td className="py-3 px-3">
                        <p className="font-bold text-slate-800">{shop?.name || ord.shopId}</p>
                      </td>
                      <td className="py-3 px-3 text-slate-600">
                        {ord.files?.length || 0} file(s)
                      </td>
                      <td className="py-3 px-3 font-bold text-slate-900">
                        ₹{(ord.price || 0).toFixed(2)}
                      </td>
                      <td className="py-3 px-3">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                          ord.status === 'Completed' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
                          ord.status === 'Cancelled' ? 'bg-rose-50 text-rose-700 border border-rose-200' :
                          'bg-indigo-50 text-indigo-700 border border-indigo-200'
                        }`}>
                          {ord.status}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right space-x-1 whitespace-nowrap">
                        {ord.status !== 'Completed' && (
                          <button
                            onClick={() => handleUpdatePrintStatus(ord.id || ord.token, 'Completed')}
                            className="px-2 py-0.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[10px] font-bold cursor-pointer"
                          >
                            Mark Done
                          </button>
                        )}
                        {ord.status !== 'Cancelled' && (
                          <button
                            onClick={() => handleUpdatePrintStatus(ord.id || ord.token, 'Cancelled')}
                            className="px-2 py-0.5 bg-rose-100 hover:bg-rose-200 text-rose-800 rounded text-[10px] font-bold cursor-pointer"
                          >
                            Cancel
                          </button>
                        )}
                        <Link
                          to={`/order/${ord.id || ord.token}/cover`}
                          target="_blank"
                          className="px-2 py-0.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[10px] font-bold inline-block"
                        >
                          Cover Page
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {hasMoreOrders && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={handleLoadMoreOrders}
                disabled={loadingMoreOrders}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-bold text-slate-700 transition cursor-pointer disabled:opacity-60"
              >
                {loadingMoreOrders && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{loadingMoreOrders ? 'Loading orders...' : 'Load More Print Orders'}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: STORE MANAGEMENT CONTROL HUB (PUBLIC PRINT STORE & PARTNER DISCOUNT STORE) */}
      {activeTab === 'store' && (
        <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-6 space-y-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="text-[10px] font-black uppercase tracking-wider bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded-full border border-indigo-200">
                  DUAL-STORE ENGINE
                </span>
                <span className="text-[10px] font-black uppercase tracking-wider bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded-full border border-emerald-200">
                  KERALA STATEWIDE
                </span>
              </div>
              <h2 className="font-black text-lg text-slate-900">Store Management Central Suite</h2>
              <p className="text-xs text-slate-500">
                Manage Public Printables Store & Partner-Only Wholesale Store, dual pricing, order routing, and Kerala partner fulfilment.
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <Link
                to="/store/admin?tab=products&action=new"
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>+ Add Product & Price</span>
              </Link>
              <Link
                to="/store/admin"
                className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs transition"
              >
                <Store className="w-3.5 h-3.5" />
                <span>Open Full Store Admin Suite</span>
              </Link>
            </div>
          </div>

          {/* Dual Store Overview Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="p-5 rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50/60 to-white space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase tracking-wider bg-indigo-100 text-indigo-800 px-2 py-0.5 rounded">
                  STORE 1 — PUBLIC PRINT STORE
                </span>
                <Link to="/store" target="_blank" className="text-xs font-bold text-indigo-600 hover:underline flex items-center gap-1">
                  <span>Visit Live</span>
                  <ExternalLink className="w-3 h-3" />
                </Link>
              </div>
              <h3 className="font-black text-base text-slate-900">Customer Printables & Custom Printing</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Visiting cards, passport photos, custom mugs, t-shirts, invitations & brochures for customers across Kerala.
              </p>
              <div className="pt-2 flex items-center gap-3 text-xs">
                <Link to="/store/admin?tab=products" className="font-bold text-indigo-700 hover:underline">
                  Public Products →
                </Link>
                <Link to="/store/admin?tab=orders" className="font-bold text-slate-600 hover:underline">
                  Public Orders →
                </Link>
              </div>
            </div>

            <div className="p-5 rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50/60 to-white space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase tracking-wider bg-amber-200 text-amber-950 px-2 py-0.5 rounded">
                  STORE 2 — PARTNER-ONLY STORE
                </span>
                <Link to="/dashboard/partner-store" target="_blank" className="text-xs font-bold text-amber-900 hover:underline flex items-center gap-1">
                  <span>Visit Live</span>
                  <ExternalLink className="w-3 h-3" />
                </Link>
              </div>
              <h3 className="font-black text-base text-slate-900">Wholesale Supplies & Partner Discounts</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Copier paper (A4/A3), inks, toners, lamination films & blanks strictly restricted to verified print shops.
              </p>
              <div className="pt-2 flex items-center gap-3 text-xs">
                <Link to="/store/admin?tab=pricing" className="font-bold text-amber-900 hover:underline">
                  Partner Pricing & Margins →
                </Link>
                <Link to="/store/admin?tab=orders" className="font-bold text-slate-600 hover:underline">
                  Wholesale Orders →
                </Link>
              </div>
            </div>
          </div>

          {/* Quick Management Links Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
            <Link
              to="/store/admin?tab=products"
              className="p-4 rounded-xl border border-slate-200 hover:border-indigo-400 bg-slate-50/50 hover:bg-white transition space-y-1"
            >
              <Package className="w-4 h-4 text-indigo-600" />
              <div className="font-bold text-xs text-slate-900">Products & Visibility</div>
              <p className="text-[10px] text-slate-500">Edit titles, stock, public prices</p>
            </Link>

            <Link
              to="/store/admin?tab=pricing"
              className="p-4 rounded-xl border border-slate-200 hover:border-emerald-400 bg-slate-50/50 hover:bg-white transition space-y-1"
            >
              <DollarSign className="w-4 h-4 text-emerald-600" />
              <div className="font-bold text-xs text-slate-900">Partner Discounts</div>
              <p className="text-[10px] text-slate-500">Fixed ₹ off or % margin rules</p>
            </Link>

            <Link
              to="/store/admin?tab=orders"
              className="p-4 rounded-xl border border-slate-200 hover:border-sky-400 bg-slate-50/50 hover:bg-white transition space-y-1"
            >
              <ShoppingCart className="w-4 h-4 text-sky-600" />
              <div className="font-bold text-xs text-slate-900">Orders & Fulfilment</div>
              <p className="text-[10px] text-slate-500">Assign jobs to Kerala partners</p>
            </Link>

            <Link
              to="/store/admin?tab=delivery"
              className="p-4 rounded-xl border border-slate-200 hover:border-amber-400 bg-slate-50/50 hover:bg-white transition space-y-1"
            >
              <MapPin className="w-4 h-4 text-amber-600" />
              <div className="font-bold text-xs text-slate-900">Kerala Delivery</div>
              <p className="text-[10px] text-slate-500">14 districts & COD logistics</p>
            </Link>
          </div>
        </div>
      )}

      {/* TAB 5: PAYMENT AUDIT TRAIL */}
      {activeTab === 'audit' && (
        <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h2 className="font-bold text-sm text-slate-900">Cryptographic Payment Audit Log</h2>
              <p className="text-xs text-slate-500">Immutable ledger of all online customer and partner subscription transactions.</p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-100">
                <tr>
                  <th className="py-2.5 px-3">Timestamp</th>
                  <th className="py-2.5 px-3">Order / Reference</th>
                  <th className="py-2.5 px-3">Gateway Order ID</th>
                  <th className="py-2.5 px-3">Gateway Payment ID</th>
                  <th className="py-2.5 px-3">Source</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono text-[11px]">
                {auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/50">
                    <td className="py-2.5 px-3 text-slate-500 whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 px-3 text-slate-800 font-sans font-bold">
                      {log.orderId}
                    </td>
                    <td className="py-2.5 px-3 text-slate-500">{log.razorpayOrderId}</td>
                    <td className="py-2.5 px-3 text-slate-500">{log.razorpayPaymentId || '—'}</td>
                    <td className="py-2.5 px-3">
                      <span className="font-sans px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px]">
                        {log.source}
                      </span>
                    </td>
                    <td className="py-2.5 px-3">
                      <span className={`font-sans text-[10px] font-bold px-2 py-0.5 rounded ${
                        log.paymentStatus === 'PAID' ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800'
                      }`}>
                        {log.paymentStatus}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-black text-slate-900 font-sans">
                      ₹{log.amount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {hasMoreAudit && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={handleLoadMoreAuditLogs}
                disabled={loadingMoreAudit}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-bold text-slate-700 transition cursor-pointer disabled:opacity-60"
              >
                {loadingMoreAudit && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{loadingMoreAudit ? 'Loading logs...' : 'Load More Audit Logs'}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB 6B: OFFICIAL META WHATSAPP CAMPAIGNS */}
      {activeTab === 'whatsapp' && (
        <AdminWhatsAppCenter
          userEmail={user?.email || ''}
          getAdminHeaders={getAdminHeaders}
          spamFlags={spamFlags}
        />
      )}

      {/* TAB 6C: STEALTH SPAM ACCOUNT ALERTS (ADMIN ONLY) */}
      {activeTab === 'spam' && (
        <AdminSpamAlertsPanel
          flags={spamFlags}
          getAdminHeaders={getAdminHeaders}
        />
      )}

      {/* TAB 1B: WEBSITE ANALYTICS & TOOL USAGE */}
      {activeTab === 'analytics' && <AdminAnalyticsPanel />}

      {/* TAB 7: SYSTEM & ANNOUNCEMENT & ADMIN ROLES */}
      {activeTab === 'settings' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Announcement Broadcaster */}
          <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-6 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <Megaphone className="w-5 h-5 text-indigo-600" />
              <h2 className="font-bold text-sm text-slate-900">Broadcast Platform Announcement</h2>
            </div>

            <form onSubmit={handleSaveAnnouncement} className="space-y-3 text-xs">
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="ann-active"
                  checked={broadcastActive}
                  onChange={(e) => setBroadcastActive(e.target.checked)}
                  className="w-4 h-4 rounded text-indigo-600"
                />
                <label htmlFor="ann-active" className="font-bold text-slate-800 cursor-pointer">
                  Activate Announcement Banner Live
                </label>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Banner Type</label>
                <select
                  value={broadcastType}
                  onChange={(e: any) => setBroadcastType(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
                >
                  <option value="info">Information (Blue)</option>
                  <option value="warning">Warning / Alert (Amber)</option>
                  <option value="success">Success / Promotion (Emerald)</option>
                </select>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Announcement Message</label>
                <textarea
                  rows={3}
                  value={broadcastMessage}
                  onChange={(e) => setBroadcastMessage(e.target.value)}
                  placeholder="e.g. Scheduled server maintenance tonight from 2 AM - 3 AM IST."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                />
              </div>

              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer transition shadow-xs"
              >
                Save Live Announcement
              </button>
            </form>
          </div>

          {/* Super Admin Team */}
          <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-6 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <Users className="w-5 h-5 text-indigo-600" />
              <h2 className="font-bold text-sm text-slate-900">Authorized Super Administrators</h2>
            </div>

            <div className="space-y-2">
              {adminEmails.map((email) => (
                <div
                  key={email}
                  className="p-3 bg-slate-50 rounded-xl border border-slate-200/80 flex items-center justify-between text-xs"
                >
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    <span className="font-bold text-slate-900">{email}</span>
                  </div>
                  {email === 'edwinmoothedan2006@gmail.com' ? (
                    <span className="text-[10px] font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200">
                      Primary Super Admin
                    </span>
                  ) : (
                    <button
                      onClick={() => adminService.removeAdminEmail(email).then(loadDashboard)}
                      className="text-rose-600 hover:text-rose-700 text-xs font-semibold cursor-pointer"
                    >
                      Revoke
                    </button>
                  )}
                </div>
              ))}
            </div>

            <form onSubmit={handleAddAdmin} className="pt-2 flex gap-2">
              <input
                type="email"
                value={newAdminInput}
                onChange={(e) => setNewAdminInput(e.target.value)}
                placeholder="Add super admin by email..."
                className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-xs"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs cursor-pointer"
              >
                Add Admin
              </button>
            </form>
          </div>

          {/* Master Security Vault & PIN Card */}
          <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Lock className="w-5 h-5 text-rose-600" />
                <h2 className="font-bold text-sm text-slate-900">Master Security Vault & PIN</h2>
              </div>
              <span className="text-[10px] font-extrabold uppercase tracking-wider bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded-full border border-emerald-200">
                Stealth Shield Active
              </span>
            </div>

            <p className="text-xs text-slate-500 leading-relaxed">
              When unauthorized users navigate to <code className="bg-slate-100 px-1 py-0.5 rounded text-slate-700 font-mono">/admin</code> or <code className="bg-slate-100 px-1 py-0.5 rounded text-slate-700 font-mono">/store/admin</code>, they encounter an authentic 404 Page Not Found error with zero trace of administrative routes.
            </p>

            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-700">Covert Unlock Shortcut:</span>
                <span className="font-mono bg-white px-2 py-0.5 rounded border border-slate-200 text-[11px] font-bold text-slate-900">
                  Ctrl + Shift + A
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-700">Covert Click Trigger:</span>
                <span className="text-slate-600 text-[11px]">5 rapid clicks on "404"</span>
              </div>
            </div>

            <form onSubmit={handleUpdatePin} className="space-y-3 pt-1">
              <div>
                <label className="font-bold text-slate-700 text-xs block mb-1">
                  Change Master Security PIN (4-8 digits)
                </label>
                <div className="flex gap-2">
                  <input
                    type="password"
                    maxLength={8}
                    value={newPinInput}
                    onChange={(e) => setNewPinInput(e.target.value)}
                    placeholder="Enter new PIN..."
                    className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono"
                  />
                  <button
                    type="submit"
                    disabled={updatingPin || !newPinInput.trim()}
                    className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-bold text-xs cursor-pointer shadow-xs transition"
                  >
                    {updatingPin ? 'Updating...' : 'Update PIN'}
                  </button>
                </div>
              </div>
            </form>

            <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
              <span className="text-[11px] text-slate-400">Lock vault immediately for this browser tab</span>
              <button
                type="button"
                onClick={lockAdminVault}
                className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-rose-50 hover:text-rose-600 text-slate-700 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Lock Vault Now</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PLAN MODAL */}
      {editingShop && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-xl border border-slate-200">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-bold text-slate-900 text-sm">Change Partner Subscription</h3>
                <p className="text-xs text-slate-500">{editingShop.name}</p>
              </div>
              <button
                onClick={() => setEditingShop(null)}
                className="text-slate-400 hover:text-slate-600 text-xs font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Select Subscription Tier</label>
                <div className="space-y-2">
                  {(['free', 'starter', 'growth', 'business', 'business_annual', 'business_plus'] as SubscriptionPlanId[]).map((planKey) => {
                    const plan = PARTNER_PLANS[planKey];
                    const isSelected = selectedPlan === planKey;

                    return (
                      <div
                        key={planKey}
                        onClick={() => setSelectedPlan(planKey)}
                        className={`p-3 rounded-xl border-2 cursor-pointer transition flex items-center justify-between ${
                          isSelected ? 'border-indigo-600 bg-indigo-50/50' : 'border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div>
                          <p className="font-bold text-slate-900">{plan.name}</p>
                          <span className="text-[11px] text-slate-500">{plan.orderLimitLabel}</span>
                        </div>
                        <span className="font-extrabold text-indigo-700">{plan.priceLabel}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {selectedPlan === 'business_plus' && (
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Custom Business Plus Monthly Rate (₹)</label>
                  <input
                    type="number"
                    value={customPlusPrice}
                    onChange={(e) => setCustomPlusPrice(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                  />
                  <p className="text-[10px] text-slate-400 mt-1">Configurable enterprise rate for this shop.</p>
                </div>
              )}

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingShop(null)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveShopChanges}
                  className="flex-1 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer"
                >
                  Apply Plan Update
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MARK AS SETTLED CONFIRMATION MODAL */}
      {settlingTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-xl border border-slate-200">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-black text-slate-900 text-base">
                  {settlingTarget.expressFee ? 'Confirm 24h Early Settlement' : 'Confirm Sunday UPI Settlement'}
                </h3>
                <p className="text-xs text-slate-500">{settlingTarget.shop.name}</p>
              </div>
              <button
                type="button"
                onClick={() => !markingSettled && setSettlingTarget(null)}
                className="text-slate-400 hover:text-slate-600 text-xs font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex items-center justify-between">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                    Exact Amount to Transfer
                  </p>
                  <p className="text-2xl font-black text-emerald-950 tabular-nums mt-0.5">
                    ₹{settlingTarget.shopPayout.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </p>
                </div>
                <span className="text-xs font-bold bg-white text-emerald-800 border border-emerald-200 px-2.5 py-1 rounded-xl">
                  {settlingTarget.pendingOrders.length} order(s)
                </span>
              </div>

              {(duplicatePhoneMatchesByShopId[settlingTarget.shop.id]?.length || 0) > 0 && (
                <div className="bg-rose-50 border border-rose-200 rounded-2xl p-3.5 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-rose-800 font-bold text-xs">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Duplicate Mobile Number Shop Detected</span>
                  </div>
                  <p className="text-[11px] text-rose-700 leading-relaxed">
                    This shop shares a mobile number with another registered shop. Verify before transferring payout.
                  </p>
                  <div className="space-y-1 pt-0.5">
                    {duplicatePhoneMatchesByShopId[settlingTarget.shop.id].map(({ shop: m, matchedPhone }) => (
                      <div key={m.id} className="bg-white/90 border border-rose-200 rounded-lg px-2.5 py-1.5 text-[11px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-900">{m.name || 'Unnamed Shop'}</span>
                          <span className="font-mono font-bold text-rose-700">{matchedPhone}</span>
                        </div>
                        <p className="text-[10px] text-slate-500">
                          {m.referralCode ? `Ref: ${m.referralCode} • ` : ''}
                          {m.email || 'No email'}
                          {m.createdAt
                            ? ` • Joined ${new Date(m.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`
                            : ''}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 font-medium">Shop Payout UPI ID</span>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono font-bold text-slate-900">
                      {settlingTarget.shop.upiId || 'Not configured'}
                    </span>
                    {settlingTarget.shop.upiId && (
                      <button
                        type="button"
                        onClick={() => handleCopyUpi(settlingTarget.shop.upiId!)}
                        className="text-indigo-600 hover:text-indigo-800 cursor-pointer"
                        title="Copy UPI ID"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                {settlingTarget.shop.upiName && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 font-medium">UPI Registered Name</span>
                    <span className="font-bold text-slate-900">{settlingTarget.shop.upiName}</span>
                  </div>
                )}
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 font-medium">Total Customer Collected</span>
                  <span className="font-bold text-slate-800 tabular-nums">
                    ₹{settlingTarget.customerCollected.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 font-medium">Platform Margin Retained</span>
                  <span className="font-bold text-indigo-700 tabular-nums">
                    ₹{settlingTarget.platformFee.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>
                {settlingTarget.expressFee && settlingTarget.expressFee > 0 && (
                  <div className="flex items-center justify-between border-t border-slate-200 pt-1.5">
                    <span className="text-amber-800 font-semibold">Express 24h Charge Deducted</span>
                    <span className="font-bold text-rose-600 tabular-nums">
                      −₹{settlingTarget.expressFee.toFixed(2)}
                    </span>
                  </div>
                )}
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  UPI UTR / Payment Reference (Optional)
                </label>
                <input
                  type="text"
                  value={settlementReferenceInput}
                  onChange={(e) => setSettlementReferenceInput(e.target.value)}
                  placeholder="e.g. 431209876543 or Google Pay ref"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs font-mono focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                />
                <p className="text-[10px] text-slate-400 mt-1">
                  Saved in both Admin history and the shop&apos;s Settlements tab.
                </p>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  disabled={markingSettled}
                  onClick={() => setSettlingTarget(null)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={markingSettled}
                  onClick={handleConfirmMarkSettled}
                  className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{markingSettled ? 'Settling...' : 'Confirm Mark as Settled'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PASSWORD-CONFIRMED DELETE SHOP MODAL */}
      {deletingShop && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-xl border border-rose-200">
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
                  <Trash2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-black text-slate-900 text-base">Delete Shop Permanently</h3>
                  <p className="text-[11px] text-slate-500">Admin password verification required</p>
                </div>
              </div>
              <button
                type="button"
                disabled={isDeletingShop}
                onClick={() => setDeletingShop(null)}
                className="text-slate-400 hover:text-slate-600 text-xs font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="bg-rose-50/70 border border-rose-200 rounded-2xl p-3.5 space-y-1 text-xs">
              <p className="font-bold text-rose-950 text-sm">{deletingShop.name || 'Unnamed Shop'}</p>
              <p className="text-rose-800/90 text-[11px]">
                {deletingShop.address || 'No address'}{deletingShop.district ? ` • ${deletingShop.district}` : ''}
              </p>
              <p className="font-mono text-[10px] text-rose-700/80 pt-0.5">
                Shop ID: {deletingShop.id}
              </p>
            </div>

            <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-[11px]">
              <span className="text-slate-500 font-medium">Logged-in Admin</span>
              <span className="font-bold text-slate-800 truncate max-w-[220px]">{user?.email || 'Admin'}</span>
            </div>

            {deleteModalError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{deleteModalError}</span>
              </div>
            )}

            <form onSubmit={handleConfirmDeleteShop} className="space-y-3 text-xs">
              <p className="text-[11px] text-slate-600 leading-relaxed">
                This permanently deletes the shop profile, counter QR page, and settings. This action cannot be undone.
              </p>
              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Confirm Admin Password / PIN
                </label>
                <input
                  type="password"
                  required
                  autoFocus
                  value={deleteConfirmPassword}
                  onChange={(e) => setDeleteConfirmPassword(e.target.value)}
                  placeholder="Enter your admin password"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-rose-500 focus:outline-none"
                />
              </div>
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  disabled={isDeletingShop}
                  onClick={() => setDeletingShop(null)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isDeletingShop || !deleteConfirmPassword.trim()}
                  className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5"
                >
                  {isDeletingShop ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="w-3.5 h-3.5" />
                  )}
                  <span>{isDeletingShop ? 'Deleting...' : 'Delete Shop'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* REJECT SHOP MODAL */}
      {rejectingShop && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-xl border border-amber-200">
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-black text-slate-900 text-base">Reject Shop Verification</h3>
                <p className="text-[11px] text-slate-500">{rejectingShop.name || 'Print Shop'}</p>
              </div>
              <button
                type="button"
                disabled={isRejectingShop}
                onClick={() => setRejectingShop(null)}
                className="text-slate-400 hover:text-slate-600 text-xs font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleConfirmRejectShop} className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Reason sent to shop owner
                </label>
                <textarea
                  rows={3}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="Enter reason for rejection..."
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-amber-500 focus:outline-none"
                />
              </div>
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  disabled={isRejectingShop}
                  onClick={() => setRejectingShop(null)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isRejectingShop}
                  className="flex-1 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  {isRejectingShop ? 'Rejecting...' : 'Confirm Reject'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* FULL SHOP DETAILS VIEW & EDIT MODAL */}
      <AdminShopDetailsModal
        shop={inspectingShop}
        onClose={() => setInspectingShop(null)}
        onSaved={(updatedShop) => {
          setShops((prev) => prev.map((s) => (s.id === updatedShop.id ? updatedShop : s)));
        }}
        onOpenRequestDetails={(shop) => setRequestingDetailsShop(shop)}
      />

      {/* ADMIN REQUEST DETAILS / MAP LINK ISSUE MODAL */}
      <AdminRequestDetailsModal
        shop={requestingDetailsShop}
        adminEmail={user?.email}
        onClose={() => setRequestingDetailsShop(null)}
        onUpdated={(shopId, request) => {
          setShops((prev) =>
            prev.map((s) =>
              s.id === shopId
                ? { ...s, adminVerificationRequest: request, adminRequestDismissedId: '' }
                : s
            )
          );
        }}
      />
      {/* SETTLEMENT ORDER AUDIT MODAL */}
      {auditingShop && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-4xl w-full max-h-[85vh] flex flex-col shadow-xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
              <div>
                <h3 className="font-black text-slate-900 text-base">
                  Order Audit — {auditingShop.name || 'Unnamed Shop'}
                </h3>
                <p className="text-[11px] text-slate-500 font-mono">
                  Shop ID: {auditingShop.id} · Signup:{' '}
                  {auditingShop.createdAt
                    ? new Date(auditingShop.createdAt).toLocaleString('en-IN')
                    : 'Unknown'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAuditingShop(null);
                  setAuditModalOrders([]);
                }}
                className="text-slate-400 hover:text-slate-700 text-sm font-bold px-2 py-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5 text-xs">
              {loadingAuditOrders ? (
                <div className="py-12 flex items-center justify-center gap-2 text-slate-500">
                  <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
                  <span>Loading all orders from database…</span>
                </div>
              ) : auditModalOrders.length === 0 ? (
                <div className="py-10 text-center text-slate-500 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                  Zero orders found in Firestore for this shop ID.
                </div>
              ) : (
                (() => {
                  const verifiedPending: Array<{ ord: PrintOrder; b: ReturnType<typeof getOrderSettlementBreakdown> }> = [];
                  const excludedOrders: Array<{ ord: PrintOrder; b: ReturnType<typeof getOrderSettlementBreakdown> }> = [];
                  const settledOrders: Array<{ ord: PrintOrder; b: ReturnType<typeof getOrderSettlementBreakdown> }> = [];
                  auditModalOrders.forEach((ord) => {
                    const b = getOrderSettlementBreakdown(ord);
                    if (b.isSettleable) verifiedPending.push({ ord, b });
                    else if (b.isSettled && b.isPaid) settledOrders.push({ ord, b });
                    else excludedOrders.push({ ord, b });
                  });
                  const shopCreatedAt = Number(auditingShop.createdAt || 0);
                  return (
                    <>
                      <div className="grid grid-cols-3 gap-3 tabular-nums">
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                          <p className="text-[11px] font-semibold text-emerald-800">Included (Pending Payout)</p>
                          <p className="text-lg font-black text-emerald-950">{verifiedPending.length}</p>
                        </div>
                        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                          <p className="text-[11px] font-semibold text-amber-800">Excluded / Non-Settleable</p>
                          <p className="text-lg font-black text-amber-950">{excludedOrders.length}</p>
                        </div>
                        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                          <p className="text-[11px] font-semibold text-slate-600">Already Settled</p>
                          <p className="text-lg font-black text-slate-900">{settledOrders.length}</p>
                        </div>
                      </div>

                      {verifiedPending.length > 0 && (
                        <div className="space-y-2">
                          <h4 className="font-bold text-emerald-800">Verified Pending Orders (Counted in Payout)</h4>
                          <div className="overflow-x-auto border border-emerald-200 rounded-xl">
                            <table className="w-full text-left text-[11px] min-w-[640px]">
                              <thead className="bg-emerald-50 text-emerald-900 font-bold">
                                <tr>
                                  <th className="py-2 px-3">Token / Date</th>
                                  <th className="py-2 px-3">Razorpay Payment ID</th>
                                  <th className="py-2 px-3">Status</th>
                                  <th className="py-2 px-3 text-right">Paid</th>
                                  <th className="py-2 px-3 text-right">Margin</th>
                                  <th className="py-2 px-3 text-right">Shop Net</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-emerald-100 tabular-nums">
                                {verifiedPending.map(({ ord, b }) => {
                                  const preSignup = shopCreatedAt > 0 && Number(ord.createdAt || 0) < shopCreatedAt;
                                  return (
                                    <tr key={ord.id || ord.token}>
                                      <td className="py-2 px-3">
                                        <span className="font-bold text-slate-900">#{ord.token}</span>
                                        {preSignup && (
                                          <span className="ml-1.5 text-[9px] font-bold bg-rose-100 text-rose-700 px-1.5 py-0.5 rounded">
                                            Pre-signup
                                          </span>
                                        )}
                                        <div className="text-[10px] text-slate-500">
                                          {new Date(ord.paidAt || ord.createdAt).toLocaleString('en-IN')}
                                        </div>
                                      </td>
                                      <td className="py-2 px-3 font-mono text-slate-700">{ord.razorpayPaymentId}</td>
                                      <td className="py-2 px-3 text-slate-600">{ord.status}</td>
                                      <td className="py-2 px-3 text-right">₹{b.customerPaid.toFixed(2)}</td>
                                      <td className="py-2 px-3 text-right text-indigo-700">₹{b.platformFee.toFixed(2)}</td>
                                      <td className="py-2 px-3 text-right font-bold text-emerald-700">₹{b.shopNet.toFixed(2)}</td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}

                      {excludedOrders.length > 0 && (
                        <div className="space-y-2">
                          <h4 className="font-bold text-amber-800">Excluded Orders (NOT Counted in Payout)</h4>
                          <div className="overflow-x-auto border border-amber-200 rounded-xl">
                            <table className="w-full text-left text-[11px] min-w-[640px]">
                              <thead className="bg-amber-50 text-amber-900 font-bold">
                                <tr>
                                  <th className="py-2 px-3">Token / Date</th>
                                  <th className="py-2 px-3">Payment / Mode</th>
                                  <th className="py-2 px-3 text-right">Order Price</th>
                                  <th className="py-2 px-3">Why Excluded</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-amber-100 tabular-nums">
                                {excludedOrders.map(({ ord, b }) => (
                                  <tr key={ord.id || ord.token}>
                                    <td className="py-2 px-3">
                                      <span className="font-bold text-slate-900">#{ord.token}</span>
                                      <div className="text-[10px] text-slate-500">
                                        {new Date(ord.createdAt).toLocaleString('en-IN')}
                                      </div>
                                    </td>
                                    <td className="py-2 px-3 font-mono text-slate-600">
                                      {ord.paymentStatus || 'UNPAID'} · {ord.paymentMode || 'online'}
                                      {ord.razorpayPaymentId ? ` (${ord.razorpayPaymentId})` : ''}
                                    </td>
                                    <td className="py-2 px-3 text-right text-slate-600">
                                      ₹{Number(ord.amountPaid ?? ord.price ?? 0).toFixed(2)}
                                    </td>
                                    <td className="py-2 px-3 font-semibold text-amber-800">
                                      {b.excludeReason || 'Not eligible'}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}

                      {settledOrders.length > 0 && (
                        <div className="space-y-2">
                          <h4 className="font-bold text-slate-700">Already Settled Orders</h4>
                          <div className="overflow-x-auto border border-slate-200 rounded-xl">
                            <table className="w-full text-left text-[11px] min-w-[640px]">
                              <thead className="bg-slate-50 text-slate-600 font-bold">
                                <tr>
                                  <th className="py-2 px-3">Token / Date</th>
                                  <th className="py-2 px-3">Razorpay Payment ID</th>
                                  <th className="py-2 px-3">Batch ID</th>
                                  <th className="py-2 px-3 text-right">Shop Net</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100 tabular-nums">
                                {settledOrders.map(({ ord, b }) => (
                                  <tr key={ord.id || ord.token}>
                                    <td className="py-2 px-3">
                                      <span className="font-bold text-slate-900">#{ord.token}</span>
                                      <div className="text-[10px] text-slate-500">
                                        {new Date(ord.paidAt || ord.createdAt).toLocaleString('en-IN')}
                                      </div>
                                    </td>
                                    <td className="py-2 px-3 font-mono text-slate-600">{ord.razorpayPaymentId}</td>
                                    <td className="py-2 px-3 font-mono text-slate-500">{ord.settlementBatchId || '—'}</td>
                                    <td className="py-2 px-3 text-right font-bold text-slate-800">₹{b.shopNet.toFixed(2)}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}
                    </>
                  );
                })()
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
