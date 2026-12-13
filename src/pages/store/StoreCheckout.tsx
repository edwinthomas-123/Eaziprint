import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { 
  ShieldCheck, Truck, Building2, User as UserIcon, Phone, MapPin, 
  FileText, CheckCircle2, AlertCircle, ArrowLeft, Loader2, Sparkles, LogIn,
  CreditCard, Smartphone, Lock, Check, Crosshair, Navigation
} from 'lucide-react';
import toast from 'react-hot-toast';
import { User } from 'firebase/auth';
import { db, signInWithGoogle } from '../../firebase';
import { StoreHeader } from '../../components/store/StoreHeader';
import { CartItem, StoreDeliveryAddress, KERALA_DISTRICTS } from '../../types/store';
import { Shop } from '../../types';
import { storeService } from '../../services/storeService';
import { checkPartnerStatus } from '../../utils/partner';
import { OrderLocationDetector } from '../../components/OrderLocationDetector';
import { OnlinePaymentModal, PaymentSuccessResult } from '../../components/store/OnlinePaymentModal';

export function StoreCheckout({ user }: { user: User | null }) {
  const navigate = useNavigate();

  const [cart, setCart] = useState<CartItem[]>([]);
  const [totals, setTotals] = useState({ subtotal: 0, deliveryCharges: 0, partnerSavingsTotal: 0, total: 0, itemCount: 0 });
  const [submitting, setSubmitting] = useState(false);
  const [isPartner, setIsPartner] = useState(false);
  const [partnerShop, setPartnerShop] = useState<Shop | null>(null);

  // Online Payment vs Partner COD State
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [partnerPaymentChoice, setPartnerPaymentChoice] = useState<'COD' | 'ONLINE'>('COD');
  const [deliveryLocation, setDeliveryLocation] = useState<{ lat: number; lng: number; accuracy?: number } | undefined>(undefined);

  // Kerala Delivery Form State
  const [form, setForm] = useState<StoreDeliveryAddress>({
    contactName: user?.displayName || '',
    shopName: '',
    phone: '',
    email: user?.email || '',
    houseBuilding: '',
    address: '',
    locality: '',
    postOffice: '',
    district: localStorage.getItem('eaziprints_kerala_district') || localStorage.getItem('printhub_kerala_district') || 'Ernakulam',
    state: 'Kerala',
    pinCode: '',
    deliveryInstructions: '',
    orderNotes: ''
  });

  // Unique Idempotency Key per checkout session
  const [idempotencyKey] = useState<string>(() => `idemp_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`);

  useEffect(() => {
    const items = storeService.getCart('PUBLIC_STORE');
    if (items.length === 0) {
      toast.error('Your cart is empty. Add products first.');
      navigate('/store');
      return;
    }
    setCart(items);
    setTotals(storeService.getCartTotals('PUBLIC_STORE'));

    checkPartnerStatus(user).then(res => {
      setIsPartner(res.isPartner);
      if (res.shop) {
        setPartnerShop(res.shop);
        setForm(prev => ({
          ...prev,
          shopName: res.shop?.name || '',
          phone: prev.phone || res.shop?.phone || '',
          email: prev.email || res.shop?.email || user?.email || '',
          address: prev.address || res.shop?.address || '',
          district: res.shop?.district || prev.district,
          pinCode: res.shop?.pinCode || prev.pinCode
        }));
        if (res.shop?.location) {
          setDeliveryLocation({
            lat: res.shop.location.lat,
            lng: res.shop.location.lng,
            accuracy: 15
          });
        }
      }
    });
  }, [user]);

  const validateForm = (): boolean => {
    if (!user) {
      toast.error('Please sign in to place your order.');
      return false;
    }

    if (!form.contactName.trim()) {
      toast.error('Please provide a contact recipient name');
      return false;
    }

    if (!form.phone.trim() || form.phone.replace(/\D/g, '').length < 10) {
      toast.error('Please enter a valid 10-digit mobile number');
      return false;
    }

    if (!form.email || !form.email.includes('@')) {
      toast.error('Please enter a valid email address for order notifications');
      return false;
    }

    if (!form.address.trim()) {
      toast.error('Please provide a street or house delivery address');
      return false;
    }

    if (!form.pinCode.trim() || form.pinCode.length < 6) {
      toast.error('Please enter a valid 6-digit Kerala PIN code');
      return false;
    }

    return true;
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!validateForm()) return;

    // For public customer orders: COD is avoided. User MUST pay online!
    if (!isPartner || partnerPaymentChoice === 'ONLINE') {
      setShowPaymentModal(true);
      return;
    }

    // For verified partners choosing wholesale COD:
    await executeOrderPlacement({
      paymentMethod: 'COD',
      paymentStatus: 'COD_PENDING'
    });
  };

  const handleOnlinePaymentSuccess = async (res: PaymentSuccessResult) => {
    setShowPaymentModal(false);
    await executeOrderPlacement({
      paymentMethod: res.paymentMethod,
      paymentStatus: 'PAID',
      transactionId: res.transactionId,
      onlinePaymentDetails: res
    });
  };

  const executeOrderPlacement = async (paymentParams: {
    paymentMethod: 'ONLINE_UPI' | 'ONLINE_CARD' | 'ONLINE_NETBANKING' | 'COD';
    paymentStatus: 'PAID' | 'COD_PENDING';
    transactionId?: string;
    onlinePaymentDetails?: any;
  }) => {
    setSubmitting(true);
    const toastId = toast.loading(
      paymentParams.paymentStatus === 'PAID'
        ? 'Finalizing your verified paid order...'
        : 'Placing your wholesale partner order...'
    );

    try {
      const result = await storeService.placeOrder({
        orderType: 'PUBLIC_STORE',
        customerId: user!.uid,
        customerEmail: form.email || user!.email || undefined,
        customerName: form.contactName,
        shopName: form.shopName || undefined,
        items: cart,
        deliveryAddress: {
          ...form,
          coordinates: deliveryLocation
        },
        idempotencyKey,
        paymentMethod: paymentParams.paymentMethod,
        paymentStatus: paymentParams.paymentStatus,
        transactionId: paymentParams.transactionId,
        onlinePaymentDetails: paymentParams.onlinePaymentDetails,
        deliveryLocation: deliveryLocation ? {
          ...deliveryLocation,
          timestamp: Date.now()
        } : undefined
      });

      if (!result.success || !result.order) {
        throw new Error(result.error || 'Checkout failed');
      }

      toast.success(`Order #${result.order.orderNumber} placed.`, { id: toastId });
      navigate(`/store/order/${result.order.id}`);
    } catch (err: any) {
      console.error('Checkout failed:', err);
      toast.error(err.message || 'Could not place order. Please try again.', { id: toastId });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      <StoreHeader user={user} />

      <div className="flex items-center gap-2 text-xs text-slate-500">
        <Link to="/store" className="hover:text-indigo-600 transition">Store</Link>
        <span>/</span>
        <Link to="/store/cart" className="hover:text-indigo-600 transition">Cart</Link>
        <span>/</span>
        <span className="text-slate-900 font-semibold">Checkout</span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 lg:gap-8 items-start">
        {/* Checkout Form */}
        <div className="lg:col-span-2 space-y-6">
          {/* Guest Login Required Notice */}
          {!user && (
            <div className="bg-amber-50 border border-amber-200 rounded-3xl p-6 space-y-3">
              <div className="flex items-center gap-2 text-amber-900 font-bold">
                <LogIn className="w-5 h-5 text-amber-600" />
                <span>Account Required for Order Tracking</span>
              </div>
              <p className="text-xs text-amber-800 leading-relaxed">
                Please sign in with Google so your customized order files, tracking token, and status updates are linked to your account.
              </p>
              <button
                type="button"
                onClick={() => signInWithGoogle()}
                className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl shadow-xs transition flex items-center gap-2 cursor-pointer active:scale-95"
              >
                <UserIcon className="w-4 h-4" />
                <span>Sign In with Google</span>
              </button>
            </div>
          )}

          <form onSubmit={handleSubmitOrder} className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-6 sm:p-8 space-y-6">
            <div className="border-b border-slate-100 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h1 className="text-lg sm:text-xl font-black text-slate-900 tracking-tight flex items-center gap-2">
                  <MapPin className="w-5 h-5 text-indigo-600" />
                  <span>Kerala Delivery Address</span>
                </h1>
                <p className="text-xs text-slate-500 mt-0.5">Please provide accurate contact details for courier delivery</p>
              </div>

              {!isPartner ? (
                <span className="text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 px-3 py-1 rounded-full flex items-center gap-1.5 self-start sm:self-auto">
                  <Lock className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Online Payment Required</span>
                </span>
              ) : (
                <span className="text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 px-3 py-1 rounded-full flex items-center gap-1.5 self-start sm:self-auto">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Verified Partner Account</span>
                </span>
              )}
            </div>

            {/* Recipient Details */}
            <div className="space-y-4">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">1. Contact Information</h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1 text-xs">
                  <label className="font-bold text-slate-700 block">
                    Full Name / Contact Person <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={form.contactName}
                    onChange={(e) => setForm({ ...form, contactName: e.target.value })}
                    placeholder="e.g. Arun Nair"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600"
                  />
                </div>

                <div className="space-y-1 text-xs">
                  <label className="font-bold text-slate-700 block">
                    Mobile Phone Number <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="tel"
                    required
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="10-digit mobile (e.g. 98470 12345)"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1 text-xs">
                  <label className="font-bold text-slate-700 block">
                    Email Address (For Order Confirmation & Artwork Status) <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="email"
                    required
                    value={form.email || ''}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="e.g. arun.nair@gmail.com"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600"
                  />
                </div>

                <div className="space-y-1 text-xs">
                  <label className="font-bold text-slate-700 block">
                    Company / Organization / Store Name (Optional)
                  </label>
                  <input
                    type="text"
                    value={form.shopName || ''}
                    onChange={(e) => setForm({ ...form, shopName: e.target.value })}
                    placeholder="e.g. Malabar Technologies / ABC High School"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs"
                  />
                </div>
              </div>
            </div>

            {/* Address Details & Live Location Auto-detection */}
            <div className="space-y-4 pt-2 border-t border-slate-100">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">2. Kerala Location Details</h2>

              {/* Instant GPS Location Detector */}
              <OrderLocationDetector
                isPartner={isPartner}
                partnerShop={partnerShop}
                onLocationDetected={(data) => {
                  setDeliveryLocation({
                    lat: data.lat,
                    lng: data.lng,
                    accuracy: data.accuracy
                  });
                  setForm(prev => ({
                    ...prev,
                    houseBuilding: data.houseBuilding || prev.houseBuilding,
                    address: data.street || data.locality || prev.address,
                    locality: data.locality || prev.locality,
                    district: data.district || prev.district,
                    pinCode: data.pinCode || prev.pinCode
                  }));
                }}
              />

              <div className="space-y-1 text-xs">
                <label className="font-bold text-slate-700 block">
                  House / Building Name / Flat No. <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={form.houseBuilding || ''}
                  onChange={(e) => setForm({ ...form, houseBuilding: e.target.value })}
                  placeholder="e.g. Krishna Kripa, Flat 4B / Skyline Apartments"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs"
                />
              </div>

              <div className="space-y-1 text-xs">
                <label className="font-bold text-slate-700 block">
                  Street Address / Landmark <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  placeholder="e.g. Near St. Thomas Church, MG Road"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1 text-xs">
                  <label className="font-bold text-slate-700 block">
                    Locality / Town
                  </label>
                  <input
                    type="text"
                    value={form.locality}
                    onChange={(e) => setForm({ ...form, locality: e.target.value })}
                    placeholder="e.g. Kaloor / Edappally"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs"
                  />
                </div>

                <div className="space-y-1 text-xs">
                  <label className="font-bold text-slate-700 block">
                    Post Office (PO)
                  </label>
                  <input
                    type="text"
                    value={form.postOffice || ''}
                    onChange={(e) => setForm({ ...form, postOffice: e.target.value })}
                    placeholder="e.g. Kaloor SO"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1 text-xs">
                  <label className="font-bold text-slate-700 block">
                    District <span className="text-rose-600">*</span>
                  </label>
                  <select
                    required
                    value={form.district}
                    onChange={(e) => setForm({ ...form, district: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs bg-white cursor-pointer font-semibold"
                  >
                    {KERALA_DISTRICTS.map(d => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1 text-xs">
                  <label className="font-bold text-slate-700 block">
                    State
                  </label>
                  <input
                    type="text"
                    readOnly
                    value="Kerala"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs bg-slate-50 text-slate-600 font-semibold cursor-not-allowed"
                  />
                </div>

                <div className="space-y-1 text-xs">
                  <label className="font-bold text-slate-700 block">
                    PIN Code <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={6}
                    value={form.pinCode}
                    onChange={(e) => setForm({ ...form, pinCode: e.target.value.replace(/\D/g, '') })}
                    placeholder="6-digit PIN (e.g. 682017)"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-mono font-bold"
                  />
                </div>
              </div>
            </div>

            {/* Special Instructions */}
            <div className="space-y-2 pt-2 border-t border-slate-100 text-xs">
              <label className="font-bold text-slate-700 block">
                Delivery Instructions / Landmarks (Optional)
              </label>
              <textarea
                rows={2}
                value={form.deliveryInstructions || ''}
                onChange={(e) => setForm({ ...form, deliveryInstructions: e.target.value })}
                placeholder="e.g. Please call before arrival. Deliver to reception desk."
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs resize-none"
              />
            </div>

            {/* PAYMENT METHOD SELECTION */}
            <div className="space-y-3 pt-2 border-t border-slate-100">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">3. Payment Selection</h2>

              {!isPartner ? (
                /* Public Customer: Enforce Online Payment & Explain Why COD is Avoided */
                <div className="bg-indigo-50/70 border border-indigo-200/80 rounded-2xl p-4 space-y-2 text-xs">
                  <div className="flex items-center gap-2 text-indigo-950 font-bold">
                    <ShieldCheck className="w-4 h-4 text-indigo-600" />
                    <span>Secure Online Payment Required</span>
                  </div>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    Customized personalized printables require upfront online payment to prevent unclaimed printing waste. Cash on Delivery (COD) is not available for regular customer orders.
                  </p>
                  <div className="flex items-center gap-3 text-[11px] text-indigo-800 font-semibold pt-1">
                    <span>✓ UPI (GPay/PhonePe)</span>
                    <span>✓ Debit & Credit Cards</span>
                    <span>✓ Net Banking</span>
                  </div>
                </div>
              ) : (
                /* Partner Choice: Wholesale COD vs Online Payment */
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <button
                    type="button"
                    onClick={() => setPartnerPaymentChoice('COD')}
                    className={`p-3.5 rounded-2xl border text-left transition cursor-pointer ${
                      partnerPaymentChoice === 'COD'
                        ? 'border-indigo-600 bg-indigo-50/70 ring-2 ring-indigo-500/20 shadow-xs'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-bold text-slate-900">Wholesale Pay on Delivery (COD)</span>
                      {partnerPaymentChoice === 'COD' && <Check className="w-4 h-4 text-indigo-600" />}
                    </div>
                    <p className="text-[11px] text-slate-500">Pay cash upon delivery to your verified store counter</p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPartnerPaymentChoice('ONLINE')}
                    className={`p-3.5 rounded-2xl border text-left transition cursor-pointer ${
                      partnerPaymentChoice === 'ONLINE'
                        ? 'border-indigo-600 bg-indigo-50/70 ring-2 ring-indigo-500/20 shadow-xs'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-bold text-slate-900">Instant Online Payment</span>
                      {partnerPaymentChoice === 'ONLINE' && <Check className="w-4 h-4 text-indigo-600" />}
                    </div>
                    <p className="text-[11px] text-slate-500">UPI, Credit/Debit Card or Net Banking</p>
                  </button>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting || !user}
              className="w-full py-3.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-black text-sm transition shadow-md shadow-indigo-600/25 flex items-center justify-center gap-2 cursor-pointer active:scale-98"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Processing Order...</span>
                </>
              ) : !isPartner || partnerPaymentChoice === 'ONLINE' ? (
                <>
                  <Lock className="w-4 h-4" />
                  <span>Proceed to Online Payment • ₹{totals.total}</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  <span>Place Partner Order (Pay on Delivery) • ₹{totals.total}</span>
                </>
              )}
            </button>
          </form>
        </div>

        {/* Order Review Side Card */}
        <div className="space-y-4">
          <div className="bg-white p-6 rounded-3xl border border-slate-200/90 shadow-sm space-y-4">
            <h2 className="font-bold text-sm text-slate-900 border-b border-slate-100 pb-3">
              Order Items ({cart.length})
            </h2>

            <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
              {cart.map((item, idx) => (
                <div key={idx} className="flex gap-3 text-xs border-b border-slate-50 pb-2.5">
                  <div className="w-12 h-12 rounded-lg bg-slate-100 overflow-hidden shrink-0">
                    <img
                      src={item.product.images?.[0] || 'https://images.unsplash.com/photo-1589070340819-218a02a76f64?auto=format&fit=crop&w=200&q=80'}
                      alt=""
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex-1">
                    <h3 className="font-bold text-slate-900 line-clamp-1">{item.product.name}</h3>
                    <p className="text-[11px] text-slate-500">
                      {item.quantity} × ₹{item.unitPrice} {item.selectedOptionName ? `(${item.selectedOptionName})` : ''}
                    </p>
                    {item.customizationFiles && item.customizationFiles.length > 0 && (
                      <span className="text-[10px] text-emerald-700 font-semibold block mt-0.5">
                        ✓ {item.customizationFiles.length} artwork file(s) attached
                      </span>
                    )}
                    {item.customizationData && Object.keys(item.customizationData).length > 0 && (
                      <div className="text-[10px] text-slate-600 bg-slate-50 p-1.5 rounded-lg border border-slate-200/70 mt-1 space-y-0.5 max-w-xs">
                        {Object.entries(item.customizationData).slice(0, 4).map(([k, v]) => (
                          <p key={k} className="truncate">
                            <span className="font-semibold text-slate-500">{k}:</span> {String(v)}
                          </p>
                        ))}
                      </div>
                    )}
                  </div>
                  <span className="font-bold text-slate-900">₹{item.subtotal}</span>
                </div>
              ))}
            </div>

            <div className="space-y-2 text-xs border-t border-slate-100 pt-3">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal:</span>
                <span className="font-bold text-slate-900">₹{totals.subtotal}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Kerala Delivery:</span>
                {totals.deliveryCharges === 0 ? (
                  <span className="font-bold text-emerald-600">FREE</span>
                ) : (
                  <span className="font-bold text-slate-900">₹{totals.deliveryCharges}</span>
                )}
              </div>
              {totals.partnerSavingsTotal > 0 && (
                <div className="flex justify-between text-emerald-700 font-semibold">
                  <span>Partner Savings:</span>
                  <span>- ₹{totals.partnerSavingsTotal}</span>
                </div>
              )}
              <div className="flex justify-between items-baseline pt-2 border-t border-slate-200 text-sm">
                <span className="font-bold text-slate-900">Total Payable:</span>
                <span className="text-xl font-black text-slate-950">₹{totals.total}</span>
              </div>
            </div>

            {!isPartner ? (
              <div className="p-3 bg-indigo-50/70 border border-indigo-200/80 rounded-2xl text-[11px] text-indigo-950 space-y-1">
                <p className="font-bold flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-indigo-600" />
                  <span>100% Secure Online Payment</span>
                </p>
                <p className="text-slate-600 text-[10px]">
                  Encrypted UPI and card checkout. Instant order confirmation and print queue dispatch.
                </p>
              </div>
            ) : (
              <div className="p-3 bg-emerald-50/70 border border-emerald-200/80 rounded-2xl text-[11px] text-emerald-950 space-y-1">
                <p className="font-bold">✓ Verified Partner B2B Terms</p>
                <p className="text-slate-600 text-[10px]">
                  Wholesale orders are delivered directly to your shop address with flexible payment terms.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Online Payment Modal */}
      <OnlinePaymentModal
        isOpen={showPaymentModal}
        onClose={() => setShowPaymentModal(false)}
        amount={totals.total}
        customerName={form.contactName}
        customerPhone={form.phone}
        onPaymentSuccess={handleOnlinePaymentSuccess}
      />
    </div>
  );
}
