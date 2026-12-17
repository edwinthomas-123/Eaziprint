import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { 
  Package, Truck, CheckCircle2, Clock, XCircle, ArrowLeft, 
  Printer, Building2, MapPin, Phone, ShieldCheck, AlertCircle, FileText, Ban 
} from 'lucide-react';
import toast from 'react-hot-toast';
import { User } from 'firebase/auth';
import { StoreHeader } from '../../components/store/StoreHeader';
import { StoreOrder, StoreOrderStatus, StorePaymentStatus } from '../../types/store';
import { storeService } from '../../services/storeService';

const STATUS_STEPS: StoreOrderStatus[] = [
  'ORDER_RECEIVED',
  'CONFIRMED',
  'DESIGN_REVIEW',
  'PROCESSING',
  'PRINTING',
  'PACKED',
  'DISPATCHED',
  'OUT_FOR_DELIVERY',
  'DELIVERED'
];

export function StoreOrderDetails({ user }: { user: User | null }) {
  const { orderId } = useParams<{ orderId: string }>();
  const [order, setOrder] = useState<StoreOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [cancelling, setCancelling] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);

  useEffect(() => {
    if (!orderId) return;
    loadOrder(orderId);
  }, [orderId]);

  const loadOrder = async (id: string) => {
    setLoading(true);
    try {
      const data = await storeService.getOrderById(id);
      setOrder(data);
    } catch (err) {
      console.error('Failed to load store order details:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleCancelOrder = async () => {
    if (!order) return;
    setConfirmCancel(false);
    setCancelling(true);
    const toastId = toast.loading('Cancelling order...');
    try {
      await storeService.updateOrderStatus(
        order.id, 
        'CANCELLED', 
        user?.displayName || 'Shop Owner', 
        'Order cancelled by customer before dispatch'
      );
      toast.success('Order cancelled successfully', { id: toastId });
      loadOrder(order.id);
    } catch (err: any) {
      toast.error(err.message || 'Failed to cancel order', { id: toastId });
    } finally {
      setCancelling(false);
    }
  };

  const handlePrintReceipt = () => {
    window.print();
  };

  if (loading) {
    return (
      <div className="space-y-6 max-w-7xl mx-auto pb-16">
        <StoreHeader user={user} />
        <div className="bg-white rounded-3xl border border-slate-200 p-10 animate-pulse space-y-4">
          <div className="h-6 bg-slate-200 rounded w-1/4" />
          <div className="h-10 bg-slate-200 rounded w-full" />
          <div className="h-32 bg-slate-200 rounded" />
        </div>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="space-y-6 max-w-7xl mx-auto pb-16">
        <StoreHeader user={user} />
        <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center max-w-md mx-auto space-y-4 my-8">
          <AlertCircle className="w-12 h-12 text-rose-500 mx-auto" />
          <h2 className="text-lg font-bold text-slate-900">Order Not Found</h2>
          <p className="text-xs text-slate-500">The store order you requested could not be located.</p>
          <Link
            to="/store/my-orders"
            className="inline-flex items-center gap-1.5 bg-indigo-600 text-white font-bold px-4 py-2 rounded-xl text-xs"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to My Orders</span>
          </Link>
        </div>
      </div>
    );
  }

  const normalizedStatus = order.orderStatus === 'PENDING_CONFIRMATION' ? 'ORDER_RECEIVED' 
    : order.orderStatus === 'ACCEPTED' ? 'CONFIRMED' 
    : order.orderStatus;
  const currentStepIndex = Math.max(0, STATUS_STEPS.indexOf(normalizedStatus));
  const isCancelled = order.orderStatus === 'CANCELLED' || order.orderStatus === 'RETURNED';
  const canCancel = !isCancelled && currentStepIndex <= 2; // can cancel if in early review stages

  const dateFormatted = new Date(order.createdAt).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-16" id="printable-order-receipt">
      <div className="print:hidden">
        <StoreHeader user={user} />
      </div>

      {/* Top Bar / Actions */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-slate-200/80 pb-4 print:border-none">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
              Order #{order.orderNumber}
            </h1>
            <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${
              order.orderType === 'PARTNER_STORE'
                ? 'bg-amber-50 text-amber-900 border-amber-200'
                : 'bg-indigo-50 text-indigo-700 border-indigo-200'
            }`}>
              {order.orderType === 'PARTNER_STORE' ? 'Partner Supply Order' : 'Public Print Store Order'}
            </span>
          </div>
          <p className="text-xs text-slate-500">Placed on {dateFormatted}</p>
        </div>

        <div className="flex items-center gap-2 print:hidden">
          <button
            onClick={handlePrintReceipt}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs flex items-center gap-1.5 transition cursor-pointer shadow-xs"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Receipt</span>
          </button>

          {canCancel && (
            confirmCancel ? (
              <div className="flex items-center gap-1.5">
                <button
                  onClick={handleCancelOrder}
                  disabled={cancelling}
                  className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs transition cursor-pointer"
                >
                  Confirm Cancel
                </button>
                <button
                  onClick={() => setConfirmCancel(false)}
                  className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-600 font-semibold text-xs cursor-pointer"
                >
                  Keep
                </button>
              </div>
            ) : (
              <button
                onClick={() => setConfirmCancel(true)}
                disabled={cancelling}
                className="px-3 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-xs flex items-center gap-1.5 transition cursor-pointer"
              >
                <Ban className="w-3.5 h-3.5" />
                <span>Cancel Order</span>
              </button>
            )
          )}

          <Link
            to="/store/my-orders"
            className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs flex items-center gap-1.5 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>My Orders</span>
          </Link>
        </div>
      </div>

      {/* STATUS TIMELINE TRACKER */}
      <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-6 space-y-5 print:border-none">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-bold text-slate-400 uppercase tracking-wider">
            Fulfilment Status Progress
          </h2>
          {isCancelled ? (
            <span className="bg-rose-100 text-rose-800 text-xs font-bold px-3 py-1 rounded-full border border-rose-200">
              Order {order.orderStatus}
            </span>
          ) : (
            <span className="bg-indigo-50 text-indigo-700 text-xs font-bold px-3 py-1 rounded-full border border-indigo-200">
              Current: {order.orderStatus.replace(/_/g, ' ')}
            </span>
          )}
        </div>

        {/* Stepper Progress Bar */}
        {!isCancelled ? (
          <div className="relative pt-2 pb-2">
            <div className="overflow-hidden h-1.5 mb-6 flex rounded bg-slate-100">
              <div
                style={{ width: `${Math.min(100, Math.max(10, ((currentStepIndex + 1) / STATUS_STEPS.length) * 100))}%` }}
                className="bg-indigo-600 transition-all duration-500 rounded"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 text-center">
              {STATUS_STEPS.map((step, idx) => {
                const isPassed = currentStepIndex >= idx;
                const isCurrent = currentStepIndex === idx;

                return (
                  <div key={step} className="flex flex-col items-center space-y-1">
                    <div
                      className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold ${
                        isPassed
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 text-slate-400'
                      } ${isCurrent ? 'ring-2 ring-indigo-400 ring-offset-2' : ''}`}
                    >
                      {isPassed ? <CheckCircle2 className="w-3.5 h-3.5" /> : idx + 1}
                    </div>
                    <span className={`text-[10px] font-semibold leading-tight ${
                      isCurrent ? 'text-indigo-700 font-bold' : isPassed ? 'text-slate-800' : 'text-slate-400'
                    }`}>
                      {step.replace(/_/g, ' ')}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="p-4 bg-rose-50 rounded-2xl border border-rose-200 text-xs text-rose-800 flex items-center gap-2">
            <XCircle className="w-5 h-5 text-rose-600 shrink-0" />
            <span>This order was marked as <strong>{order.orderStatus}</strong>. Reserved inventory was restored to the catalogue.</span>
          </div>
        )}
      </div>

      {/* PAYMENT & COD CARD */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* COD Status */}
        <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-6 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-600" />
              <h2 className="font-bold text-sm text-slate-900">Payment Status (COD)</h2>
            </div>
            <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${
              order.paymentStatus === 'COD_COLLECTED'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}>
              {order.paymentStatus === 'COD_COLLECTED' ? 'Cash Collected & Verified' : 'Cash on Delivery Pending'}
            </span>
          </div>

          <div className="space-y-2 text-xs text-slate-600 pt-1">
            <div className="flex justify-between">
              <span>Payment Mode:</span>
              <strong className="text-slate-900">Cash on Delivery (COD)</strong>
            </div>
            <div className="flex justify-between">
              <span>Amount Due:</span>
              <strong className="text-slate-900 text-sm">₹{order.totalAmount.toLocaleString('en-IN')}</strong>
            </div>
            {order.codCollection?.collectedAt && (
              <div className="flex justify-between">
                <span>Collection Time:</span>
                <span>{new Date(order.codCollection.collectedAt).toLocaleString('en-IN')}</span>
              </div>
            )}
            {order.codCollection?.collectedBy && (
              <div className="flex justify-between">
                <span>Received By:</span>
                <span>{order.codCollection.collectedBy}</span>
              </div>
            )}
          </div>

          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/80 text-[11px] text-slate-600">
            {order.paymentStatus === 'COD_COLLECTED'
              ? 'Payment collected in cash and verified.'
              : 'Please hand over the exact cash amount to the delivery partner upon delivery.'}
          </div>
        </div>

        {/* Delivery Address & Supplier info */}
        <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-6 space-y-3">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <MapPin className="w-5 h-5 text-indigo-600" />
            <h2 className="font-bold text-sm text-slate-900">Delivery Information</h2>
          </div>

          <div className="text-xs text-slate-700 space-y-1">
            <p className="font-bold text-slate-900 text-sm">{order.deliveryAddress?.shopName || order.shopName}</p>
            <p><strong>Attn:</strong> {order.deliveryAddress?.contactName}</p>
            <p><strong>Phone:</strong> {order.deliveryAddress?.phone}</p>
            <p className="text-slate-600">
              {order.deliveryAddress?.address}
              {order.deliveryAddress?.locality ? `, ${order.deliveryAddress.locality}` : ''}
              {order.deliveryAddress?.district ? `, ${order.deliveryAddress.district}` : ''}
              {order.deliveryAddress?.state ? `, ${order.deliveryAddress.state}` : ''} - {order.deliveryAddress?.pinCode}
            </p>
            {order.deliveryAddress?.deliveryInstructions && (
              <p className="text-slate-500 italic pt-1">
                <strong>Instructions:</strong> {order.deliveryAddress.deliveryInstructions}
              </p>
            )}
          </div>

          <div className="pt-2 border-t border-slate-100 flex flex-col gap-1 text-xs text-slate-500">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-slate-400" />
              <span>Fulfilled by Wholesale Supplier: <strong>{order.supplierName}</strong></span>
            </div>
            {order.assignedPartnerName && (
              <div className="flex items-center gap-2 text-emerald-800 font-semibold pt-1">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span>Assigned Local Print Partner: <strong>{order.assignedPartnerName}</strong> ({order.assignedPartnerDistrict || 'Kerala'})</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ITEM DETAILS TABLE */}
      <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Package className="w-5 h-5 text-indigo-600" />
            <h2 className="font-bold text-sm text-slate-900">Ordered Products & Customization ({order.items?.length || 0})</h2>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-100">
              <tr>
                <th className="py-3 px-4">Item & Customization</th>
                <th className="py-3 px-4">Unit of Sale</th>
                <th className="py-3 px-4 text-right">Quantity</th>
                <th className="py-3 px-4 text-right">Unit Price</th>
                <th className="py-3 px-4 text-right">Subtotal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {order.items?.map((item, idx) => (
                <tr key={idx} className="hover:bg-slate-50/50">
                  <td className="py-3 px-4">
                    <p className="font-bold text-slate-900">{item.name}</p>
                    <span className="font-mono text-[10px] text-slate-400">SKU: {item.sku}</span>
                    {item.selectedOption && (
                      <span className="block text-[11px] font-semibold text-indigo-700">Option: {item.selectedOption}</span>
                    )}
                    {item.customizationData && Object.keys(item.customizationData).length > 0 && (
                      <div className="mt-1 p-2 bg-slate-50 rounded-lg text-[10px] text-slate-600 space-y-0.5 border border-slate-100">
                        {Object.entries(item.customizationData).map(([k, v]) => (
                          <div key={k}><strong className="capitalize">{k.replace(/_/g, ' ')}:</strong> {String(v)}</div>
                        ))}
                      </div>
                    )}
                    {item.customizationFiles && item.customizationFiles.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {item.customizationFiles.map((file, fIdx) => (
                          <a
                            key={fIdx}
                            href={file.fileUrl}
                            download={file.fileName}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[10px] bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold px-2 py-0.5 rounded border border-indigo-200"
                          >
                            <FileText className="w-3 h-3" />
                            <span>Download {file.fileName}</span>
                          </a>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-4 text-slate-600 font-medium">
                    {item.unit}
                  </td>
                  <td className="py-3 px-4 text-right font-bold text-slate-900">
                    {item.quantity}
                  </td>
                  <td className="py-3 px-4 text-right text-slate-700">
                    ₹{item.unitPrice.toLocaleString('en-IN')}
                  </td>
                  <td className="py-3 px-4 text-right font-extrabold text-slate-900">
                    ₹{item.subtotal.toLocaleString('en-IN')}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-slate-50/80 border-t border-slate-200 text-xs">
              <tr>
                <td colSpan={4} className="py-2.5 px-4 text-right font-semibold text-slate-600">
                  Items Subtotal:
                </td>
                <td className="py-2.5 px-4 text-right font-bold text-slate-900">
                  ₹{order.subtotal.toLocaleString('en-IN')}
                </td>
              </tr>
              <tr>
                <td colSpan={4} className="py-2.5 px-4 text-right font-semibold text-slate-600">
                  Delivery Charges:
                </td>
                <td className="py-2.5 px-4 text-right font-bold text-slate-900">
                  {order.deliveryCharges === 0 ? 'FREE' : `₹${order.deliveryCharges}`}
                </td>
              </tr>
              <tr className="border-t border-slate-200">
                <td colSpan={4} className="py-3 px-4 text-right font-black text-sm text-slate-900">
                  Total Payable Amount (Cash on Delivery):
                </td>
                <td className="py-3 px-4 text-right font-black text-base text-indigo-700">
                  ₹{order.totalAmount.toLocaleString('en-IN')}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* AUDIT LOG TIMELINE */}
      {order.auditHistory && order.auditHistory.length > 0 && (
        <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-6 space-y-3 print:hidden">
          <h2 className="font-bold text-xs text-slate-400 uppercase tracking-wider">
            Order Audit History & Notes
          </h2>
          <div className="space-y-2 text-xs divide-y divide-slate-100">
            {order.auditHistory.map((audit, idx) => (
              <div key={idx} className="pt-2 first:pt-0 flex items-baseline justify-between gap-4">
                <div>
                  <span className="font-bold text-slate-800">{audit.action}</span>
                  <span className="text-slate-400 ml-2">by {audit.performedBy}</span>
                  {audit.notes && (
                    <p className="text-slate-500 text-[11px] mt-0.5">{audit.notes}</p>
                  )}
                </div>
                <span className="text-[11px] text-slate-400 font-mono shrink-0">
                  {new Date(audit.timestamp).toLocaleTimeString('en-IN')}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
