import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { 
  Building2, Package, Truck, CheckCircle2, Clock, ShieldCheck, 
  AlertCircle, DollarSign, Layers, Eye, RefreshCw, ChevronRight,
  Bell, Volume2, VolumeX, Sparkles, Printer
} from 'lucide-react';
import toast from 'react-hot-toast';
import { User } from 'firebase/auth';
import { collection, query, where, onSnapshot, orderBy, limit, documentId } from 'firebase/firestore';
import { db } from '../../firebase';
import { StoreHeader } from '../../components/store/StoreHeader';
import { StoreOrder, StoreProduct, StoreSupplier, StoreOrderStatus } from '../../types/store';
import { PrintOrder } from '../../types';
import { storeService } from '../../services/storeService';
import { DEFAULT_STORE_SUPPLIERS } from '../../data/storeSeedData';
import { 
  requestNotificationPermission, 
  showOrderNotification, 
  playOrderAlertSound, 
  getNotificationPermission, 
  isNotificationSupported 
} from '../../utils/notificationService';

export function VendorDashboard({ user }: { user: User | null }) {
  const [suppliers, setSuppliers] = useState<StoreSupplier[]>(DEFAULT_STORE_SUPPLIERS);
  const [selectedSupplierId, setSelectedSupplierId] = useState<string>('supplier-apex');
  const [products, setProducts] = useState<StoreProduct[]>([]);
  const [orders, setOrders] = useState<StoreOrder[]>([]);
  const [loading, setLoading] = useState(true);

  // Notification States
  const [notifPermission, setNotifPermission] = useState<NotificationPermission>(getNotificationPermission());
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    return localStorage.getItem('eaziprints_vendor_sound_enabled') !== 'false';
  });
  const [recentAlertCount, setRecentAlertCount] = useState<number>(0);

  // Track already seen orders to only chime on genuinely NEW incoming orders
  const knownStoreOrderIdsRef = useRef<Set<string>>(new Set());
  const knownPrintOrderIdsRef = useRef<Set<string>>(new Set());
  const isInitialStoreLoadRef = useRef<boolean>(true);
  const isInitialPrintLoadRef = useRef<boolean>(true);

  // Sync notification permission on mount and focus
  useEffect(() => {
    const updatePerm = () => setNotifPermission(getNotificationPermission());
    updatePerm();
    window.addEventListener('focus', updatePerm);
    return () => window.removeEventListener('focus', updatePerm);
  }, []);

  const handleToggleSound = () => {
    const nextVal = !soundEnabled;
    setSoundEnabled(nextVal);
    localStorage.setItem('eaziprints_vendor_sound_enabled', String(nextVal));
    if (nextVal) {
      playOrderAlertSound();
      toast.success('Order alert chime enabled');
    } else {
      toast('Order alert chime muted');
    }
  };

  const handleEnableNotifications = async () => {
    const perm = await requestNotificationPermission();
    setNotifPermission(perm);
  };

  const handleTestAlert = () => {
    if (soundEnabled) playOrderAlertSound();
    showOrderNotification({
      title: 'Test Order Alert',
      body: 'Notifications are active. New customer print jobs and supply orders will trigger this alert.',
      orderNumber: 'TEST-999',
      amount: 450
    });
    setRecentAlertCount(prev => prev + 1);
  };

  useEffect(() => {
    loadSupplierData();
  }, [selectedSupplierId]);

  // Real-time listener for store_orders for this supplier
  useEffect(() => {
    if (!selectedSupplierId || !user?.uid) return;
    isInitialStoreLoadRef.current = true;
    const handleStoreSnap = (snapshot: any) => {
      const liveOrders: StoreOrder[] = [];
      snapshot.forEach((docSnap: any) => {
        liveOrders.push({ id: docSnap.id, ...docSnap.data() } as StoreOrder);
      });
      liveOrders.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      setOrders(liveOrders);

      // Check for new orders
      if (isInitialStoreLoadRef.current) {
        liveOrders.forEach(o => knownStoreOrderIdsRef.current.add(o.id));
        isInitialStoreLoadRef.current = false;
      } else {
        liveOrders.forEach((o) => {
          if (!knownStoreOrderIdsRef.current.has(o.id)) {
            knownStoreOrderIdsRef.current.add(o.id);
            setRecentAlertCount(prev => prev + 1);

            if (soundEnabled) playOrderAlertSound();
            showOrderNotification({
              title: 'New Wholesale Order Received',
              body: `Order #${o.orderNumber} for ₹${o.totalAmount.toLocaleString('en-IN')} from ${o.deliveryAddress?.shopName || 'Partner Shop'}.`,
              orderNumber: o.orderNumber,
              amount: o.totalAmount,
              url: `/store/order/${o.id}`
            });
          }
        });
      }
    };

    let activeUnsub: (() => void) | null = null;
    const qStoreOrders = query(
      collection(db, 'store_orders'),
      where('supplierId', '==', selectedSupplierId),
      orderBy('createdAt', 'desc'),
      limit(50)
    );

    activeUnsub = onSnapshot(
      qStoreOrders,
      handleStoreSnap,
      (err) => {
        if (err?.code === 'failed-precondition' || /requires an index/i.test(String(err?.message || ''))) {
          const qFallback = query(
            collection(db, 'store_orders'),
            where('supplierId', '==', selectedSupplierId),
            limit(50)
          );
          activeUnsub = onSnapshot(qFallback, handleStoreSnap, (fErr) => {
            console.warn('Real-time store_orders listener note:', fErr?.message || fErr);
          });
          return;
        }
        console.warn('Real-time store_orders listener note:', err?.message || err);
      }
    );

    return () => {
      if (activeUnsub) activeUnsub();
    };
  }, [selectedSupplierId, soundEnabled, user?.uid]);

  // Real-time listener for print orders (strictly gated on authenticated shop UID + bounded)
  useEffect(() => {
    if (!user?.uid) return;
    isInitialPrintLoadRef.current = true;
    const handlePrintSnap = (snapshot: any) => {
      const livePrintOrders: PrintOrder[] = [];
      snapshot.forEach((docSnap: any) => {
        livePrintOrders.push({ id: docSnap.id, ...docSnap.data() } as PrintOrder);
      });
      livePrintOrders.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

      if (isInitialPrintLoadRef.current) {
        livePrintOrders.forEach(po => po.id && knownPrintOrderIdsRef.current.add(po.id));
        isInitialPrintLoadRef.current = false;
      } else {
        livePrintOrders.forEach((po) => {
          if (po.id && !knownPrintOrderIdsRef.current.has(po.id)) {
            knownPrintOrderIdsRef.current.add(po.id);
            const isPaid = po.paymentStatus === 'PAID' || po.status === 'Payment Complete' || po.status === 'Waiting';
            if (isPaid) {
              setRecentAlertCount(prev => prev + 1);
              if (soundEnabled) playOrderAlertSound();
              const orderAmount = po.price ?? po.amount ?? 0;
              showOrderNotification({
                title: 'New Print Order Received',
                body: `Order #${po.token || po.id.slice(0, 6)} • ₹${orderAmount} (${po.settings?.color || 'B&W'}, ${po.settings?.copies || 1} copies).`,
                orderNumber: po.token || po.id.slice(0, 6),
                amount: orderAmount
              });
            }
          }
        });
      }
    };

    let activeUnsub: (() => void) | null = null;
    const qPrintOrders = query(
      collection(db, 'orders'),
      where('shopId', '==', user.uid),
      orderBy('createdAt', 'desc'),
      limit(25)
    );

    activeUnsub = onSnapshot(
      qPrintOrders,
      handlePrintSnap,
      (err) => {
        if (err?.code === 'failed-precondition' || /requires an index/i.test(String(err?.message || ''))) {
          const qFallback = query(
            collection(db, 'orders'),
            where('shopId', '==', user.uid),
            limit(25)
          );
          activeUnsub = onSnapshot(qFallback, handlePrintSnap, (fErr) => {
            console.warn('Real-time print orders listener note:', fErr?.message || fErr);
          });
          return;
        }
        console.warn('Real-time print orders listener note:', err?.message || err);
      }
    );

    return () => {
      if (activeUnsub) activeUnsub();
    };
  }, [user?.uid, soundEnabled]);

  const loadSupplierData = async () => {
    setLoading(true);
    try {
      const [supList, allProds] = await Promise.all([
        storeService.getSuppliers(),
        storeService.getProducts({ supplierId: selectedSupplierId })
      ]);
      if (supList.length > 0) {
        setSuppliers(supList);
      }
      setProducts(allProds);
    } catch (err) {
      console.error('Failed to load vendor data:', err);
    } finally {
      setLoading(false);
    }
  };

  const currentSupplier = suppliers.find(s => s.id === selectedSupplierId) || suppliers[0];

  const handleUpdateFulfillment = async (orderId: string, nextStatus: StoreOrderStatus) => {
    const toastId = toast.loading(`Updating order fulfillment to ${nextStatus}...`);
    try {
      await storeService.updateOrderStatus(
        orderId, 
        nextStatus, 
        currentSupplier.businessName, 
        `Supplier marked fulfillment as ${nextStatus}`
      );
      toast.success(`Order updated to ${nextStatus}`, { id: toastId });
      loadSupplierData();
    } catch (err: any) {
      toast.error(err.message || 'Failed to update order', { id: toastId });
    }
  };

  // KPIs
  const totalVendorOrders = orders.length;
  const pendingOrders = orders.filter(o => o.orderStatus === 'ACCEPTED' || o.orderStatus === 'PROCESSING').length;
  const dispatchedOrders = orders.filter(o => o.orderStatus === 'DISPATCHED' || o.orderStatus === 'OUT_FOR_DELIVERY').length;
  const deliveredOrders = orders.filter(o => o.orderStatus === 'DELIVERED').length;
  const totalRevenue = orders
    .filter(o => o.orderStatus !== 'CANCELLED')
    .reduce((acc, o) => acc + (o.totalAmount || 0), 0);

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      <StoreHeader user={user} />

      {/* Order Notification Control Strip */}
      <div className="bg-slate-900 text-white rounded-2xl p-4 sm:p-5 border border-slate-800 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-200 shrink-0">
            <Bell className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-bold tracking-tight text-white">
                Order Notifications
              </h3>
              <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-300">
                Active
              </span>
              {recentAlertCount > 0 && (
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 border border-slate-700 tabular-nums">
                  {recentAlertCount} alert{recentAlertCount > 1 ? 's' : ''}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-300 mt-0.5">
              Audio chime and desktop alerts for new print jobs and supply orders.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap w-full md:w-auto">
          {notifPermission !== 'granted' && isNotificationSupported() && (
            <button
              onClick={handleEnableNotifications}
              className="px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <Bell className="w-3.5 h-3.5" />
              <span>Enable Browser Alerts</span>
            </button>
          )}

          <button
            onClick={handleToggleSound}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition flex items-center gap-1.5 cursor-pointer ${
              soundEnabled
                ? 'bg-slate-800/80 hover:bg-slate-700 text-white border-slate-700'
                : 'bg-rose-500/20 text-rose-300 border-rose-500/40 hover:bg-rose-500/30'
            }`}
            title={soundEnabled ? 'Mute Alert Chime' : 'Unmute Alert Chime'}
          >
            {soundEnabled ? (
              <>
                <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                <span>Sound ON</span>
              </>
            ) : (
              <>
                <VolumeX className="w-3.5 h-3.5" />
                <span>Sound MUTED</span>
              </>
            )}
          </button>

          <button
            onClick={handleTestAlert}
            className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-900 text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer"
          >
            <Bell className="w-3.5 h-3.5" />
            <span>Test Alert Sound</span>
          </button>
        </div>
      </div>

      {/* Supplier Profile Header & Switcher */}
      <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 border border-indigo-100 text-indigo-700 flex items-center justify-center font-black text-lg shadow-xs">
            <Building2 className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg sm:text-xl font-black text-slate-900 tracking-tight">
                {currentSupplier.businessName}
              </h1>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                Verified Wholesaler
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Contact: {currentSupplier.contactPerson} • {currentSupplier.phone} • {currentSupplier.city}, {currentSupplier.state}
            </p>
          </div>
        </div>

        {/* Switch Supplier (For demo testing across suppliers) */}
        <div className="flex items-center gap-2 w-full md:w-auto bg-slate-50 p-2 rounded-2xl border border-slate-200">
          <span className="text-xs font-semibold text-slate-500 whitespace-nowrap">Supplier Account:</span>
          <select
            value={selectedSupplierId}
            onChange={(e) => setSelectedSupplierId(e.target.value)}
            className="text-xs font-bold text-slate-900 bg-white border border-slate-200 rounded-xl px-3 py-1.5 focus:outline-none cursor-pointer"
          >
            {suppliers.map(s => (
              <option key={s.id} value={s.id}>{s.businessName}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-xs space-y-1">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Fulfilment Orders</span>
          <div className="text-2xl font-black text-slate-900">{totalVendorOrders}</div>
          <p className="text-[11px] text-slate-500">{pendingOrders} awaiting dispatch</p>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-xs space-y-1">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Dispatched / In Transit</span>
          <div className="text-2xl font-black text-indigo-700">{dispatchedOrders}</div>
          <p className="text-[11px] text-slate-500">Out for delivery</p>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-xs space-y-1">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Gross Order Value</span>
          <div className="text-2xl font-black text-slate-900">₹{totalRevenue.toLocaleString('en-IN')}</div>
          <p className="text-[11px] text-slate-500">Cash on Delivery orders</p>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-xs space-y-1">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Platform Margin</span>
          <div className="text-2xl font-black text-emerald-600">{currentSupplier.commissionMarginPercent}%</div>
          <p className="text-[11px] text-slate-500">Agreed wholesale fee</p>
        </div>
      </div>

      {/* Orders Assigned To This Supplier */}
      <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Package className="w-5 h-5 text-indigo-600" />
            <h2 className="font-bold text-sm text-slate-900">
              Orders Assigned for Fulfilment ({orders.length})
            </h2>
          </div>
          <span className="text-xs text-slate-400">Cash on Delivery only</span>
        </div>

        {orders.length === 0 ? (
          <div className="p-8 text-center text-slate-400 text-xs">
            No orders assigned to this supplier yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-100">
                <tr>
                  <th className="py-2.5 px-3">Order Number</th>
                  <th className="py-2.5 px-3">Print Shop Destination</th>
                  <th className="py-2.5 px-3">Items Summary</th>
                  <th className="py-2.5 px-3">COD Amount</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Fulfilment Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orders.map((o) => (
                  <tr key={o.id} className="hover:bg-slate-50/50">
                    <td className="py-3 px-3 font-mono font-bold text-slate-900">
                      <Link to={`/store/order/${o.id}`} className="hover:text-indigo-600">
                        #{o.orderNumber}
                      </Link>
                    </td>
                    <td className="py-3 px-3">
                      <p className="font-bold text-slate-800">{o.deliveryAddress?.shopName || o.shopName}</p>
                      <span className="text-slate-400 text-[10px] block">
                        {o.deliveryAddress?.locality}, {o.deliveryAddress?.district} ({o.deliveryAddress?.pinCode})
                      </span>
                    </td>
                    <td className="py-3 px-3 text-slate-600">
                      <p className="font-semibold">{o.items?.length || 0} item(s)</p>
                      <span className="text-[10px] text-slate-400 line-clamp-1">
                        {o.items?.map(i => `${i.name} (x${i.quantity})`).join(', ')}
                      </span>
                    </td>
                    <td className="py-3 px-3 font-extrabold text-slate-900">
                      ₹{o.totalAmount.toLocaleString('en-IN')}
                    </td>
                    <td className="py-3 px-3">
                      <span className="bg-indigo-50 text-indigo-700 font-bold px-2 py-0.5 rounded text-[10px] border border-indigo-200">
                        {o.orderStatus}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right space-x-1.5 whitespace-nowrap">
                      {o.orderStatus === 'ACCEPTED' && (
                        <button
                          onClick={() => handleUpdateFulfillment(o.id, 'PACKED')}
                          className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[10px] font-bold cursor-pointer"
                        >
                          Mark Packed
                        </button>
                      )}
                      {o.orderStatus === 'PACKED' && (
                        <button
                          onClick={() => handleUpdateFulfillment(o.id, 'DISPATCHED')}
                          className="px-2.5 py-1 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-[10px] font-bold cursor-pointer"
                        >
                          Dispatch
                        </button>
                      )}
                      {o.orderStatus === 'DISPATCHED' && (
                        <button
                          onClick={() => handleUpdateFulfillment(o.id, 'OUT_FOR_DELIVERY')}
                          className="px-2.5 py-1 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-[10px] font-bold cursor-pointer"
                        >
                          Out for Delivery
                        </button>
                      )}
                      <Link
                        to={`/store/order/${o.id}`}
                        className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-[10px] font-bold inline-block"
                      >
                        View Details
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Supplier's Catalog & Stock Management */}
      <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Layers className="w-5 h-5 text-indigo-600" />
            <h2 className="font-bold text-sm text-slate-900">
              Assigned Product Catalogue ({products.length} items)
            </h2>
          </div>
          <span className="text-xs text-slate-400">Inventory & Minimum Order Quantities</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-100">
              <tr>
                <th className="py-2.5 px-3">Product Title & SKU</th>
                <th className="py-2.5 px-3">Category</th>
                <th className="py-2.5 px-3">Price / Unit</th>
                <th className="py-2.5 px-3">MOQ</th>
                <th className="py-2.5 px-3">Available Stock</th>
                <th className="py-2.5 px-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {products.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50/50">
                  <td className="py-3 px-3">
                    <p className="font-bold text-slate-900">{p.name}</p>
                    <span className="font-mono text-[10px] text-slate-400">SKU: {p.sku}</span>
                  </td>
                  <td className="py-3 px-3 text-slate-600">{p.categoryName}</td>
                  <td className="py-3 px-3 font-bold text-slate-900">
                    ₹{p.price} / {p.unit.replace(/^per\s+/i, '')}
                  </td>
                  <td className="py-3 px-3 text-slate-700">{p.moq}</td>
                  <td className="py-3 px-3 font-bold">
                    <span className={p.stock <= 20 ? 'text-amber-600' : 'text-slate-900'}>
                      {p.stock} units
                    </span>
                  </td>
                  <td className="py-3 px-3">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                      Active
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
