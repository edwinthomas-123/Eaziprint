import React, { useState, useEffect } from 'react';
import { 
  CreditCard, Smartphone, Building2, ShieldCheck, Check, 
  Lock, ArrowRight, Loader2, QrCode, AlertCircle, X, Sparkles, CheckCircle2
} from 'lucide-react';
import toast from 'react-hot-toast';

export interface PaymentSuccessResult {
  paymentMethod: 'ONLINE_UPI' | 'ONLINE_CARD' | 'ONLINE_NETBANKING';
  transactionId: string;
  payerUpiId?: string;
  cardLast4?: string;
  bankName?: string;
  paidAt: number;
}

interface OnlinePaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  amount: number;
  customerName: string;
  customerPhone: string;
  orderNumber?: string;
  onPaymentSuccess: (res: PaymentSuccessResult) => void;
}

export function OnlinePaymentModal({
  isOpen,
  onClose,
  amount,
  customerName,
  customerPhone,
  orderNumber = 'PH-ORDER',
  onPaymentSuccess
}: OnlinePaymentModalProps) {
  const [processing, setProcessing] = useState(false);
  const [sdkLoaded, setSdkLoaded] = useState(false);

  // Load official Razorpay checkout script
  useEffect(() => {
    if (!isOpen) return;

    if ((window as any).Razorpay) {
      setSdkLoaded(true);
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => setSdkLoaded(true);
    script.onerror = () => {
      console.error('Failed to load Razorpay Checkout script');
      toast.error('Unable to load payment gateway. Please check your internet connection.');
    };
    document.body.appendChild(script);

    return () => {
      // Keep script cached in page
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleLaunchRazorpay = async () => {
    setProcessing(true);
    const toastId = toast.loading('Initializing secure payment gateway...');

    try {
      // 1. Create order on server via platform Razorpay account
      const res = await fetch('/api/store/create-razorpay-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount,
          customerName,
          customerPhone,
          orderNotes: `Order #${orderNumber}`
        })
      });

      const orderData = await res.json();
      if (!res.ok || !orderData.success) {
        throw new Error(orderData.error || 'Failed to initialize payment order');
      }

      toast.dismiss(toastId);

      if (!orderData.keyId) {
        throw new Error('Payment gateway key is not configured on the server.');
      }

      // 2. Configure official Razorpay Checkout options
      const options = {
        key: orderData.keyId,
        amount: orderData.amount,
        currency: orderData.currency || 'INR',
        name: 'EaziPrints',
        description: `Order Payment for ${customerName}`,
        image: '/app-icon.png',
        order_id: orderData.orderId,
        prefill: {
          name: customerName,
          contact: customerPhone.replace(/\D/g, '').slice(-10),
        },
        notes: {
          orderNumber,
          purpose: 'EaziPrints Public Store Order Payment'
        },
        theme: {
          color: '#4f46e5',
        },
        handler: async (response: any) => {
          const verifyToast = toast.loading('Verifying secure payment authorization...');
          try {
            // 3. Cryptographically verify signature with server
            const verifyRes = await fetch('/api/store/verify-razorpay-payment', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              })
            });

            const verifyResult = await verifyRes.json();
            if (!verifyRes.ok || !verifyResult.success) {
              throw new Error(verifyResult.error || 'Payment signature verification failed');
            }

            toast.success(`Payment of ₹${amount} completed (ID: ${response.razorpay_payment_id.slice(-8)}).`, { id: verifyToast });
            setProcessing(false);

            onPaymentSuccess({
              paymentMethod: verifyResult.method === 'card' ? 'ONLINE_CARD' : 'ONLINE_UPI',
              transactionId: response.razorpay_payment_id,
              payerUpiId: verifyResult.payerContact || `${customerPhone}@upi`,
              paidAt: Date.now()
            });
          } catch (verErr: any) {
            console.error('Payment verification error:', verErr);
            toast.error(verErr.message || 'Payment verification failed', { id: verifyToast });
            setProcessing(false);
          }
        },
        modal: {
          ondismiss: () => {
            setProcessing(false);
            toast('Payment window closed. You can retry when ready.');
          }
        }
      };

      const razorpayInstance = new (window as any).Razorpay(options);
      razorpayInstance.on('payment.failed', function (resp: any) {
        console.error('Razorpay payment failed:', resp.error);
        toast.error(`Payment failed: ${resp.error?.description || 'Declined'}`);
        setProcessing(false);
      });
      razorpayInstance.open();

    } catch (err: any) {
      console.error('Razorpay launch error:', err);
      toast.error(err.message || 'Payment initiation failed', { id: toastId });
      setProcessing(false);
    }
  };

  const formattedAmount = amount.toLocaleString('en-IN');

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-md w-full p-6 sm:p-7 space-y-6 shadow-2xl border border-slate-100 animate-scale-up">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center font-black shadow-xs">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-black text-slate-900 text-base">
                Secure Online Payment
              </h3>
              <p className="text-[11px] text-slate-500">Instant UPI, Cards & Net Banking</p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={processing}
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Order Summary Pill */}
        <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
              Total Payable Amount
            </span>
            <span className="text-2xl font-black text-slate-900 tracking-tight">
              ₹{formattedAmount}
            </span>
          </div>
          <span className="text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-1 rounded-full flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            <span>Direct to Store</span>
          </span>
        </div>

        {/* Supported Payment Channels */}
        <div className="space-y-3">
          <span className="text-xs font-bold text-slate-700 block">Accepted Payment Modes:</span>
          
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="p-3 rounded-xl border border-slate-200 bg-white flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold text-xs shrink-0">
                UPI
              </div>
              <div>
                <span className="font-bold text-slate-900 block leading-tight">Google Pay, PhonePe</span>
                <span className="text-[10px] text-slate-500">Paytm & BHIM UPI</span>
              </div>
            </div>

            <div className="p-3 rounded-xl border border-slate-200 bg-white flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <CreditCard className="w-4 h-4" />
              </div>
              <div>
                <span className="font-bold text-slate-900 block leading-tight">Debit & Credit Cards</span>
                <span className="text-[10px] text-slate-500">Visa, RuPay, MC</span>
              </div>
            </div>
          </div>
        </div>

        {/* Customer Details Snapshot */}
        <div className="bg-indigo-50/60 rounded-xl p-3 border border-indigo-100/80 text-[11px] text-slate-600 space-y-1">
          <div className="flex justify-between">
            <span className="font-medium text-slate-500">Customer Name:</span>
            <span className="font-bold text-slate-800">{customerName}</span>
          </div>
          <div className="flex justify-between">
            <span className="font-medium text-slate-500">Contact Phone:</span>
            <span className="font-bold text-slate-800">{customerPhone}</span>
          </div>
          <div className="flex justify-between">
            <span className="font-medium text-slate-500">Gateway:</span>
            <span className="font-bold text-indigo-700">Direct UPI & Card Gateway</span>
          </div>
        </div>

        {/* Action Button */}
        <div className="space-y-2 pt-2">
          <button
            onClick={handleLaunchRazorpay}
            disabled={processing}
            className="w-full py-3.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white font-black text-sm transition flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/25 cursor-pointer active:scale-98"
          >
            {processing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Connecting to Payment...</span>
              </>
            ) : (
              <>
                <Lock className="w-4 h-4" />
                <span>Pay ₹{formattedAmount} Online</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>

          <p className="text-[10px] text-center text-slate-400 flex items-center justify-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
            <span>Payments processed securely directly to merchant account</span>
          </p>
        </div>
      </div>
    </div>
  );
}
