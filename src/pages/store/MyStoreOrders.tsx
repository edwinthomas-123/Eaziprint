import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { 
  Package, Truck, Clock, CheckCircle2, XCircle, 
  ExternalLink, ArrowRight, ShieldCheck, ShoppingBag, Eye 
} from 'lucide-react';
import { User } from 'firebase/auth';
import { StoreHeader } from '../../components/store/StoreHeader';
import { StoreOrder, StoreOrderStatus } from '../../types/store';
import { storeService } from '../../services/storeService';
import { EaziMascot } from '../../components/eazi';

export function MyStoreOrders({ user }: { user: User | null }) {
  const [orders, setOrders] = useState<StoreOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'pending' | 'in_transit' | 'delivered' | 'cancelled'>('all');

  useEffect(() => {
    async function loadOrders() {
      if (!user) {
        setLoading(false);
        return;
      }
      try {
        const data = await storeService.getMyStoreOrders(user.uid);
        setOrders(data);
      } catch (err) {
        console.error('Failed to load store orders:', err);
      } finally {
        setLoading(false);
      }
    }
    loadOrders();
  }, [user]);

  const filteredOrders = orders.filter((o) => {
    if (filter === 'all') return true;
    if (filter === 'pending') {
      return ['ORDER_RECEIVED', 'CONFIRMED', 'DESIGN_REVIEW', 'PROCESSING', 'PRINTING', 'PENDING_CONFIRMATION', 'ACCEPTED'].includes(o.orderStatus);
    }
    if (filter === 'in_transit') {
      return ['PACKED', 'DISPATCHED', 'OUT_FOR_DELIVERY'].includes(o.orderStatus);
    }
    if (filter === 'delivered') {
      return o.orderStatus === 'DELIVERED';
    }
    if (filter === 'cancelled') {
      return o.orderStatus === 'CANCELLED' || o.orderStatus === 'RETURNED';
    }
    return true;
  });

  const getStatusBadge = (status: StoreOrderStatus) => {
    switch (status) {
      case 'ORDER_RECEIVED':
      case 'PENDING_CONFIRMATION':
        return <span className="bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold px-2 py-0.5 rounded-full">Order Received</span>;
      case 'CONFIRMED':
      case 'ACCEPTED':
        return <span className="bg-blue-50 text-blue-800 border border-blue-200 text-[10px] font-bold px-2 py-0.5 rounded-full">Confirmed</span>;
      case 'DESIGN_REVIEW':
        return <span className="bg-violet-50 text-violet-800 border border-violet-200 text-[10px] font-bold px-2 py-0.5 rounded-full">Design Review</span>;
      case 'PROCESSING':
        return <span className="bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10px] font-bold px-2 py-0.5 rounded-full">Processing</span>;
      case 'PRINTING':
        return <span className="bg-cyan-50 text-cyan-800 border border-cyan-200 text-[10px] font-semibold px-2 py-0.5 rounded-md">Printing</span>;
      case 'PACKED':
        return <span className="bg-purple-50 text-purple-800 border border-purple-200 text-[10px] font-bold px-2 py-0.5 rounded-full">Packed</span>;
      case 'DISPATCHED':
        return <span className="bg-sky-50 text-sky-800 border border-sky-200 text-[10px] font-bold px-2 py-0.5 rounded-full">Dispatched</span>;
      case 'OUT_FOR_DELIVERY':
        return <span className="bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-semibold px-2 py-0.5 rounded-md">Out for Delivery</span>;
      case 'DELIVERED':
        return <span className="bg-emerald-100 text-emerald-900 border border-emerald-300 text-[10px] font-bold px-2 py-0.5 rounded-full">Delivered</span>;
      case 'CANCELLED':
        return <span className="bg-rose-50 text-rose-800 border border-rose-200 text-[10px] font-bold px-2 py-0.5 rounded-full">Cancelled</span>;
      case 'RETURNED':
        return <span className="bg-slate-100 text-slate-800 border border-slate-200 text-[10px] font-bold px-2 py-0.5 rounded-full">Returned</span>;
      default:
        return <span className="bg-slate-100 text-slate-700 text-[10px] font-bold px-2 py-0.5 rounded-full">{status}</span>;
    }
  };

  const getPaymentBadge = (status: string) => {
    switch (status) {
      case 'COD_COLLECTED':
        return <span className="bg-emerald-100 text-emerald-800 text-[10px] font-bold px-2 py-0.5 rounded-full border border-emerald-200">COD Collected (Paid)</span>;
      case 'SETTLED':
        return <span className="bg-indigo-100 text-indigo-800 text-[10px] font-bold px-2 py-0.5 rounded-full border border-indigo-200">Settled</span>;
      case 'COLLECTION_FAILED':
        return <span className="bg-rose-100 text-rose-800 text-[10px] font-bold px-2 py-0.5 rounded-full border border-rose-200">Collection Failed</span>;
      case 'COD_PENDING':
      default:
        return <span className="bg-amber-100 text-amber-800 text-[10px] font-bold px-2 py-0.5 rounded-full border border-amber-200">Cash Due on Delivery</span>;
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      <StoreHeader user={user} />

      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-slate-200/80 pb-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
            My Store Orders
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Track wholesale orders, delivery milestones, and Cash on Delivery payments.
          </p>
        </div>

        <Link
          to="/store"
          className="text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-2 rounded-xl transition flex items-center gap-1.5 shadow-xs"
        >
          <ShoppingBag className="w-3.5 h-3.5" />
          <span>New Supplies Order</span>
        </Link>
      </div>

      {/* Status Filter Chips */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
        {[
          { id: 'all', label: 'All Orders' },
          { id: 'pending', label: 'Processing' },
          { id: 'in_transit', label: 'In Transit' },
          { id: 'delivered', label: 'Delivered' },
          { id: 'cancelled', label: 'Cancelled' },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setFilter(tab.id as any)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap ${
              filter === tab.id
                ? 'bg-slate-900 text-white shadow-xs'
                : 'bg-white border border-slate-200/80 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Orders List */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="bg-white rounded-2xl border border-slate-200 p-6 animate-pulse space-y-3">
              <div className="h-5 bg-slate-200 rounded w-1/4" />
              <div className="h-4 bg-slate-200 rounded w-1/2" />
            </div>
          ))}
        </div>
      ) : filteredOrders.length > 0 ? (
        <div className="space-y-4">
          {filteredOrders.map((order) => {
            const dateStr = new Date(order.createdAt).toLocaleDateString('en-IN', {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit'
            });

            return (
              <div
                key={order.id}
                className="bg-white rounded-2xl border border-slate-200/90 shadow-xs hover:border-indigo-300 transition-all p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-5"
              >
                {/* Order summary */}
                <div className="space-y-2 flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-extrabold text-sm text-slate-900 font-mono">
                      #{order.orderNumber}
                    </span>
                    <span className={`text-[10px] font-black px-2 py-0.5 rounded-full border ${
                      order.orderType === 'PARTNER_STORE'
                        ? 'bg-amber-100 text-amber-900 border-amber-300'
                        : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                    }`}>
                      {order.orderType === 'PARTNER_STORE' ? 'Partner Supply' : 'Public Printable'}
                    </span>
                    {getStatusBadge(order.orderStatus)}
                    {getPaymentBadge(order.paymentStatus)}
                    {order.assignedPartnerName && (
                      <span className="text-[10px] font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                        Assigned: {order.assignedPartnerName}
                      </span>
                    )}
                  </div>

                  <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span>Ordered on: <strong className="text-slate-700">{dateStr}</strong></span>
                    <span>•</span>
                    <span>Supplier: <strong className="text-slate-700">{order.supplierName}</strong></span>
                    <span>•</span>
                    <span>{order.items?.length || 0} items</span>
                  </div>

                  {/* Quick preview of items */}
                  <div className="text-xs text-slate-600 line-clamp-1">
                    {order.items?.map(i => `${i.name} (x${i.quantity})`).join(', ')}
                  </div>
                </div>

                {/* Amount & Actions */}
                <div className="flex items-center justify-between w-full md:w-auto gap-6 border-t md:border-t-0 pt-3 md:pt-0 border-slate-100">
                  <div className="text-left md:text-right">
                    <span className="text-[11px] text-slate-400 font-medium block">Total (COD):</span>
                    <span className="text-lg font-black text-slate-900 tracking-tight">
                      ₹{order.totalAmount.toLocaleString('en-IN')}
                    </span>
                  </div>

                  <Link
                    to={`/store/order/${order.id}`}
                    className="inline-flex items-center gap-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 px-3.5 py-2 rounded-xl text-xs font-bold transition shadow-xs"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>View Details</span>
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-white rounded-3xl border border-slate-200 p-8 sm:p-12 text-center max-w-md mx-auto my-8 space-y-4 flex flex-col items-center">
          <EaziMascot pose="order" size={64} animate={true} />
          <div>
            <h2 className="text-base font-extrabold text-slate-900">No Orders Found</h2>
            <p className="text-xs text-slate-500 mt-1 max-w-xs mx-auto leading-relaxed">
              You haven't placed any store orders under this filter yet. Ready to stock up on paper or inks?
            </p>
          </div>
          <Link
            to="/store"
            className="inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-5 py-2.5 rounded-xl text-xs shadow-sm hover:shadow-md transition active:scale-98"
          >
            <span>Browse Supplies Store</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      )}
    </div>
  );
}
