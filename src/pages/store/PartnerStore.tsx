import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { 
  Building2, ShieldCheck, Truck, ShoppingCart, Check, 
  ArrowLeft, Package, AlertCircle, Sparkles, FileText, ChevronRight,
  Search, SlidersHorizontal, RefreshCw, X, Plus, Minus, ArrowRight,
  ShieldAlert, Lock, CheckCircle2, DollarSign, Store, Tag, MapPin, ExternalLink, Clock
} from 'lucide-react';
import toast from 'react-hot-toast';
import { User } from 'firebase/auth';
import { StoreProduct, StoreCategory, CartItem, StoreOrder, getProductDisplayPrice, KERALA_DISTRICTS } from '../../types/store';
import { storeService } from '../../services/storeService';
import { checkPartnerStatus } from '../../utils/partner';
import { Shop } from '../../types';

export function PartnerStore({ user }: { user: User | null }) {
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [authChecking, setAuthChecking] = useState(true);
  const [isPartner, setIsPartner] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [shop, setShop] = useState<Shop | null>(null);

  // Active view tab: catalogue | cart | orders
  const [activeTab, setActiveTab] = useState<'catalogue' | 'cart' | 'orders'>('catalogue');

  // Catalogue data
  const [products, setProducts] = useState<StoreProduct[]>([]);
  const [categories, setCategories] = useState<StoreCategory[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortBy, setSortBy] = useState<'popularity' | 'price-asc' | 'price-desc'>('popularity');
  const [inStockOnly, setInStockOnly] = useState<boolean>(false);

  // Cart state
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartTotals, setCartTotals] = useState({ subtotal: 0, deliveryCharges: 0, partnerSavingsTotal: 0, total: 0, itemCount: 0 });

  // Partner Order History state
  const [orders, setOrders] = useState<StoreOrder[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);

  // Checkout modal / state
  const [showCheckoutModal, setShowCheckoutModal] = useState(false);
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [deliveryAddress, setDeliveryAddress] = useState({
    contactName: user?.displayName || '',
    shopName: '',
    phone: '',
    houseBuilding: '',
    address: '',
    locality: '',
    postOffice: '',
    district: 'Ernakulam',
    state: 'Kerala',
    pinCode: '',
    deliveryInstructions: '',
    orderNotes: ''
  });

  useEffect(() => {
    verifyPartnerAccess();
  }, [user]);

  const verifyPartnerAccess = async () => {
    setAuthChecking(true);
    if (!user) {
      setIsPartner(false);
      setAuthChecking(false);
      setLoading(false);
      return;
    }

    try {
      const res = await checkPartnerStatus(user);
      setIsPartner(res.isPartner);
      setIsPending(res.isPending);
      setShop(res.shop);

      if (res.shop) {
        setDeliveryAddress(prev => ({
          ...prev,
          shopName: res.shop?.name || '',
          contactName: prev.contactName || res.shop?.name || '',
          phone: res.shop?.phone || prev.phone || '',
          address: res.shop?.address || prev.address || '',
          district: res.shop?.district || 'Ernakulam'
        }));
      }

      if (res.isPartner) {
        await loadPartnerCatalog();
        updateCartState();
      }
    } catch (e) {
      console.error('Error verifying partner status:', e);
      setIsPartner(false);
      setIsPending(false);
    } finally {
      setAuthChecking(false);
      setLoading(false);
    }
  };

  const loadPartnerCatalog = async () => {
    try {
      const [cats, prods] = await Promise.all([
        storeService.getCategories('PARTNER_STORE'),
        storeService.getProducts({
          storeType: 'PARTNER_STORE',
          isPartner: true
        })
      ]);
      setCategories(cats);
      setProducts(prods);
    } catch (err) {
      console.error('Failed to load partner store supplies:', err);
    }
  };

  const updateCartState = () => {
    const items = storeService.getCart('PARTNER_STORE');
    setCart(items);
    setCartTotals(storeService.getCartTotals('PARTNER_STORE'));
  };

  const loadPartnerOrders = async () => {
    if (!user) return;
    setLoadingOrders(true);
    try {
      const ords = await storeService.getMyStoreOrders(user.uid, shop?.id);
      // Filter for wholesale / partner orders
      setOrders(ords.filter(o => o.orderType === 'PARTNER_STORE' || o.shopId));
    } catch (e) {
      console.error('Failed to load partner supply orders:', e);
    } finally {
      setLoadingOrders(false);
    }
  };

  const handleAddToCart = (product: StoreProduct) => {
    const pricing = getProductDisplayPrice(product, true);
    const moq = product.moq || 1;
    storeService.addToCart({
      product,
      quantity: moq,
      customUnitPrice: pricing.effectivePrice,
      storeType: 'PARTNER_STORE',
      isPartner: true
    });
    updateCartState();
    toast.success(`Added ${moq} ${product.unit || 'units'} of ${product.name} to Partner Cart!`);
  };

  const handleUpdateQuantity = (productId: string, qty: number) => {
    storeService.updateCartQuantity(productId, qty, undefined, 'PARTNER_STORE');
    updateCartState();
  };

  const handleRemoveItem = (productId: string) => {
    storeService.removeFromCart(productId, undefined, 'PARTNER_STORE');
    updateCartState();
    toast.success('Item removed from cart');
  };

  const handlePlacePartnerOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      toast.error('Sign in required');
      return;
    }
    if (cart.length === 0) {
      toast.error('Cart is empty');
      return;
    }
    if (!deliveryAddress.phone || deliveryAddress.phone.replace(/\D/g, '').length < 10) {
      toast.error('Please enter a valid 10-digit mobile number for dispatch coordination');
      return;
    }
    if (!deliveryAddress.address.trim()) {
      toast.error('Please provide your print shop delivery address');
      return;
    }
    if (!deliveryAddress.pinCode.trim() || deliveryAddress.pinCode.length < 6) {
      toast.error('Please enter a valid 6-digit PIN code');
      return;
    }

    setSubmittingOrder(true);
    const toastId = toast.loading('Submitting wholesale order with Cash on Delivery...');
    try {
      const result = await storeService.placeOrder({
        orderType: 'PARTNER_STORE',
        customerId: user.uid,
        customerEmail: user.email || undefined,
        customerName: deliveryAddress.contactName || shop?.name || 'Partner Shop',
        shopId: shop?.id || user.uid,
        shopName: deliveryAddress.shopName || shop?.name || 'Partner Print Shop',
        items: cart,
        deliveryAddress: deliveryAddress as any
      });

      if (!result.success || !result.order) {
        throw new Error(result.error || 'Failed to place partner order');
      }

      toast.success(`Wholesale order #${result.order.orderNumber} placed.`, { id: toastId });
      setShowCheckoutModal(false);
      updateCartState();
      setActiveTab('orders');
      loadPartnerOrders();
    } catch (err: any) {
      console.error('Partner checkout error:', err);
      toast.error(err.message || 'Could not place wholesale order', { id: toastId });
    } finally {
      setSubmittingOrder(false);
    }
  };

  // Filtered products
  const filteredProducts = products.filter(p => {
    if (selectedCategory !== 'all' && p.categoryId !== selectedCategory) {
      return false;
    }
    if (inStockOnly && (!p.inStock || p.stock <= 0)) {
      return false;
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.categoryName.toLowerCase().includes(q)
      );
    }
    return true;
  }).sort((a, b) => {
    const aPricing = getProductDisplayPrice(a, true);
    const bPricing = getProductDisplayPrice(b, true);
    if (sortBy === 'price-asc') return aPricing.effectivePrice - bPricing.effectivePrice;
    if (sortBy === 'price-desc') return bPricing.effectivePrice - aPricing.effectivePrice;
    return (b.salesCount || 0) - (a.salesCount || 0);
  });

  // Access Restriction Gate for non-partner users
  if (authChecking) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center space-y-3">
        <div className="w-8 h-8 border-3 border-indigo-600 border-t-transparent rounded-full animate-spin" />
        <p className="text-xs font-semibold text-slate-500">Checking Partner Authorization...</p>
      </div>
    );
  }

  if (!isPartner) {
    if (isPending && shop) {
      return (
        <div className="max-w-2xl mx-auto py-12 px-4">
          <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-8 sm:p-10 text-center space-y-6">
            <div className="w-16 h-16 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-600 flex items-center justify-center mx-auto shadow-xs">
              <Clock className="w-8 h-8" />
            </div>

            <div className="space-y-2">
              <span className="text-[11px] font-black uppercase tracking-wider bg-amber-100 text-amber-900 px-3 py-1 rounded-full border border-amber-200">
                Application Under Review
              </span>
              <h1 className="text-2xl font-black text-slate-900 tracking-tight">
                Partner Shop Pending Admin Approval
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed max-w-lg mx-auto">
                Your shop <strong>{shop.name}</strong> ({shop.district || 'Kerala'}) is registered and currently pending verification by the EaziPrints Master Admin. Wholesale catalog pricing will unlock as soon as your shop is approved.
              </p>
            </div>

            {/* Application Progress Timeline */}
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 text-left space-y-3 text-xs">
              <h3 className="font-bold text-slate-800 uppercase tracking-wider text-[11px]">Approval Progress</h3>
              <div className="space-y-2.5">
                <div className="flex items-center gap-2.5 text-emerald-700 font-semibold">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Shop Account Created & Storefront Registered</span>
                </div>
                <div className="flex items-center gap-2.5 text-amber-700 font-semibold">
                  <div className="w-4 h-4 rounded-full border-2 border-amber-500 flex items-center justify-center">
                    <div className="w-1.5 h-1.5 bg-amber-500 rounded-full animate-ping" />
                  </div>
                  <span>Master Admin Review & Partner Agreement Verification</span>
                </div>
                <div className="flex items-center gap-2.5 text-slate-400 font-medium">
                  <div className="w-4 h-4 rounded-full border border-slate-300" />
                  <span>Wholesale Discount Pricing & Mill Dispatch Activated</span>
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
              <Link
                to="/dashboard"
                className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs shadow-xs transition flex items-center justify-center gap-2 active:scale-95"
              >
                <Building2 className="w-4 h-4" />
                <span>Go to Partner Dashboard & Profile</span>
              </Link>
              <Link
                to="/store"
                className="w-full sm:w-auto px-6 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-xs transition flex items-center justify-center gap-2"
              >
                <Store className="w-4 h-4" />
                <span>Browse Public Print Store</span>
              </Link>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="max-w-2xl mx-auto py-12 px-4">
        <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-8 sm:p-10 text-center space-y-6">
          <div className="w-16 h-16 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-600 flex items-center justify-center mx-auto shadow-xs">
            <Lock className="w-8 h-8" />
          </div>

          <div className="space-y-2">
            <span className="text-[11px] font-black uppercase tracking-wider bg-amber-100 text-amber-900 px-3 py-1 rounded-full border border-amber-200">
              Partner Exclusive Area
            </span>
            <h1 className="text-2xl font-black text-slate-900 tracking-tight">
              Partner Store Access Restricted
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed max-w-lg mx-auto">
              The <strong>EaziPrints Partner Store</strong> offers raw wholesale supplies (copier paper, inks, toners, lamination films, blanks) and exclusive wholesale partner discounts across all catalog products exclusively to registered EaziPrints print shops and partners.
            </p>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-left space-y-2 text-xs text-slate-600">
            <div className="flex items-center gap-2 font-bold text-slate-800">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>Looking for printable products?</span>
            </div>
            <p>
              Normal customers can order visiting cards, t-shirts, custom mugs, passport photos, and photo gifts from our open <strong>Public Print Store</strong> with delivery across Kerala.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            <Link
              to="/store"
              className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-xs transition flex items-center justify-center gap-2 active:scale-95"
            >
              <Store className="w-4 h-4" />
              <span>Browse Public Print Store</span>
            </Link>

            {user ? (
              <Link
                to="/dashboard"
                className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs shadow-xs transition flex items-center justify-center gap-2 active:scale-95"
              >
                <Building2 className="w-4 h-4" />
                <span>Go to Partner Dashboard</span>
              </Link>
            ) : (
              <Link
                to="/pricing"
                className="w-full sm:w-auto px-6 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-xs transition flex items-center justify-center gap-2"
              >
                <span>Become an EaziPrints Partner</span>
              </Link>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      {/* Top Partner Branding Header */}
      <div className="bg-gradient-to-r from-slate-950 via-slate-900 to-indigo-950 text-white rounded-3xl p-6 sm:p-8 shadow-sm relative overflow-hidden">
        <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="bg-amber-400/20 text-amber-300 font-black px-2.5 py-0.5 rounded-full border border-amber-400/30 flex items-center gap-1.5 text-[11px] tracking-wide">
                <ShieldCheck className="w-3.5 h-3.5 text-amber-400" />
                <span>STORE 2 — PARTNER-ONLY WHOLESALE STORE</span>
              </span>
              <span className="bg-emerald-500/20 text-emerald-300 font-bold px-2 py-0.5 rounded-full border border-emerald-500/30 text-[10px] flex items-center gap-1">
                <span>Verified Partner: {shop?.name || user?.displayName || 'Print Shop'}</span>
              </span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
              All Products & Wholesale Partner Discount Store
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl leading-relaxed">
              Verified partner access to ALL items with exclusive partner discounts: wholesale paper, inks, toners, lamination, blanks, plus visiting cards, custom mugs, t-shirts, banners, and print products! Direct dispatch across Kerala.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              to="/dashboard"
              className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/15 text-xs font-bold transition flex items-center gap-1.5 backdrop-blur-xs"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Partner Dashboard</span>
            </Link>

            <button
              onClick={() => setActiveTab('cart')}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-black transition flex items-center gap-2 shadow-sm cursor-pointer active:scale-95"
            >
              <ShoppingCart className="w-4 h-4" />
              <span>Partner Cart</span>
              {cartTotals.itemCount > 0 && (
                <span className="bg-slate-950 text-white text-[10px] font-black px-2 py-0.5 rounded-full">
                  {cartTotals.itemCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Feature Pills */}
        <div className="mt-6 pt-4 border-t border-white/10 grid grid-cols-2 sm:grid-cols-4 gap-3 text-[11px] text-slate-300">
          <div className="flex items-center gap-2">
            <Truck className="w-4 h-4 text-indigo-400 shrink-0" />
            <span>Free Delivery on ₹1,500+</span>
          </div>
          <div className="flex items-center gap-2">
            <DollarSign className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>100% Cash on Delivery</span>
          </div>
          <div className="flex items-center gap-2">
            <Tag className="w-4 h-4 text-amber-400 shrink-0" />
            <span>Exclusive Partner Discounts</span>
          </div>
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-sky-400 shrink-0" />
            <span>All 14 Kerala Districts</span>
          </div>
        </div>
      </div>

      {/* Tabs Switcher: Catalogue vs Cart vs Order History */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
        <button
          onClick={() => setActiveTab('catalogue')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
            activeTab === 'catalogue'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Package className="w-3.5 h-3.5" />
          <span>Wholesale Supplies Catalogue</span>
          <span className="text-[10px] bg-indigo-500/20 text-indigo-700 px-1.5 py-0.2 rounded-full">
            {products.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('cart')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
            activeTab === 'cart'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <ShoppingCart className="w-3.5 h-3.5" />
          <span>Wholesale Cart</span>
          {cartTotals.itemCount > 0 && (
            <span className="text-[10px] bg-amber-500 text-slate-950 font-black px-1.5 py-0.2 rounded-full">
              {cartTotals.itemCount}
            </span>
          )}
        </button>

        <button
          onClick={() => {
            setActiveTab('orders');
            loadPartnerOrders();
          }}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
            activeTab === 'orders'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <FileText className="w-3.5 h-3.5" />
          <span>My Supply Orders</span>
        </button>
      </div>

      {/* TAB 1: CATALOGUE */}
      {activeTab === 'catalogue' && (
        <div className="space-y-6">
          {/* Search & Category Filter Toolbar */}
          <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs space-y-3">
            <div className="flex flex-col sm:flex-row items-center gap-3">
              <div className="relative flex-1 w-full">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search wholesale paper, Epson ink, toners, lamination, sublimation mugs..."
                  className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600"
                />
                {searchQuery && (
                  <button onClick={() => setSearchQuery('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as any)}
                  className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold bg-white cursor-pointer"
                >
                  <option value="popularity">Most Popular Supplies</option>
                  <option value="price-asc">Price: Low to High</option>
                  <option value="price-desc">Price: High to Low</option>
                </select>

                <label className="flex items-center gap-1.5 text-xs text-slate-600 font-semibold cursor-pointer select-none bg-slate-50 px-3 py-2 rounded-xl border border-slate-200">
                  <input
                    type="checkbox"
                    checked={inStockOnly}
                    onChange={(e) => setInStockOnly(e.target.checked)}
                    className="rounded text-indigo-600 cursor-pointer"
                  />
                  <span>In Stock Only</span>
                </label>
              </div>
            </div>

            {/* Categories horizontal pill bar */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar text-xs">
              <button
                onClick={() => setSelectedCategory('all')}
                className={`px-3 py-1.5 rounded-xl font-bold transition whitespace-nowrap cursor-pointer ${
                  selectedCategory === 'all'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                All Supplies ({products.length})
              </button>
              {categories.map((c) => (
                <button
                  key={c.id}
                  onClick={() => setSelectedCategory(c.id)}
                  className={`px-3 py-1.5 rounded-xl font-bold transition whitespace-nowrap cursor-pointer ${
                    selectedCategory === c.id
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {c.name}
                </button>
              ))}
            </div>
          </div>

          {/* Supplies Grid */}
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {[1, 2, 3, 4, 5, 6, 7, 8].map(i => (
                <div key={i} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 animate-pulse">
                  <div className="h-44 bg-slate-100 rounded-xl" />
                  <div className="h-4 bg-slate-100 rounded w-3/4" />
                  <div className="h-3 bg-slate-100 rounded w-1/2" />
                </div>
              ))}
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center max-w-md mx-auto space-y-3">
              <Package className="w-12 h-12 text-slate-300 mx-auto" />
              <h3 className="text-base font-bold text-slate-800">No Supplies Match Filter</h3>
              <p className="text-xs text-slate-500">Try clearing search terms or selecting another wholesale category.</p>
              <button
                onClick={() => { setSelectedCategory('all'); setSearchQuery(''); setInStockOnly(false); }}
                className="px-4 py-2 bg-indigo-600 text-white font-bold text-xs rounded-xl hover:bg-indigo-700"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5">
              {filteredProducts.map((prod) => {
                const pricing = getProductDisplayPrice(prod, true);
                const cartItem = cart.find(c => c.product.id === prod.id);
                const discountPercent = prod.publicPrice && pricing.savings > 0 
                  ? Math.round((pricing.savings / Number(prod.publicPrice)) * 100) 
                  : (prod.partnerDiscountValue || 35);

                return (
                  <div
                    key={prod.id}
                    className="bg-white rounded-2xl border border-slate-200/90 hover:border-indigo-500/40 hover:shadow-md transition-all duration-200 overflow-hidden flex flex-col justify-between group"
                  >
                    <div>
                      {/* Product Image & Badges (1:1 Square Ratio) */}
                      <div className="relative aspect-square bg-slate-100 overflow-hidden">
                        <img
                          src={prod.images?.[0] || 'https://images.unsplash.com/photo-1586075010923-2dd4570fb338?auto=format&fit=crop&w=800&q=80'}
                          alt={prod.name}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          loading="lazy"
                        />
                        <div className="absolute top-2.5 left-2.5 flex flex-col gap-1 items-start">
                          <span className="text-[10px] font-black uppercase tracking-wider bg-slate-950/90 text-amber-300 px-2 py-0.5 rounded-md backdrop-blur-xs flex items-center gap-1 shadow-xs">
                            <Tag className="w-3 h-3 text-amber-400" />
                            <span>PARTNER WHOLESALE</span>
                          </span>
                          <span className="text-[10px] font-black bg-emerald-600 text-white px-2 py-0.5 rounded-md shadow-xs flex items-center gap-1">
                            <span>Save {discountPercent}% Partner Discount</span>
                          </span>
                        </div>

                        {prod.moq > 1 && (
                          <div className="absolute bottom-2.5 left-2.5">
                            <span className="text-[10px] font-bold bg-white/95 text-slate-800 px-2 py-0.5 rounded-md shadow-xs backdrop-blur-xs border border-slate-200/50">
                              MOQ: {prod.moq} {prod.unit || 'units'}
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Content */}
                      <div className="p-4 space-y-2">
                        <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500">
                          <span className="font-mono">{prod.sku}</span>
                          <span className="font-semibold text-slate-600 truncate">{prod.categoryName}</span>
                        </div>

                        <h3 className="font-bold text-xs sm:text-sm text-slate-900 line-clamp-2 leading-snug group-hover:text-indigo-600 transition-colors">
                          {prod.name}
                        </h3>

                        <p className="text-[11px] text-slate-500 line-clamp-2 leading-relaxed">
                          {prod.description}
                        </p>

                        {/* Supplier Info */}
                        <div className="text-[10px] text-slate-500 flex items-center gap-1 pt-1">
                          <Building2 className="w-3 h-3 text-slate-400" />
                          <span>Supplier: {prod.supplierName || 'Apex Print Solutions'}</span>
                        </div>
                      </div>
                    </div>

                    {/* Pricing & Add to Cart */}
                    <div className="p-4 pt-2 border-t border-slate-100 space-y-3">
                      <div className="flex items-baseline justify-between">
                        <div>
                          <div className="flex items-baseline gap-2 flex-wrap">
                            <span className="text-xl font-black text-slate-900">
                              ₹{pricing.effectivePrice}
                            </span>
                            {pricing.publicPrice > pricing.effectivePrice && (
                              <span className="text-xs text-slate-400 line-through font-medium">
                                Store ₹{pricing.publicPrice}
                              </span>
                            )}
                            {pricing.actualPrice > 0 && pricing.actualPrice > pricing.publicPrice && (
                              <span className="text-[11px] text-slate-400 line-through font-normal">
                                MRP ₹{pricing.actualPrice}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <span className="text-[10px] text-slate-500 font-medium">
                              {prod.unit || 'per unit'}
                            </span>
                            {pricing.savings > 0 && (
                              <span className="text-[10px] font-black text-emerald-700 bg-emerald-50 px-1.5 py-0.2 rounded border border-emerald-200">
                                Save ₹{pricing.savings}
                              </span>
                            )}
                          </div>
                        </div>

                        {prod.inStock && prod.stock > 0 ? (
                          <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                            {prod.stock} in stock
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
                            Out of stock
                          </span>
                        )}
                      </div>

                      {/* Add Button */}
                      {cartItem ? (
                        <div className="flex items-center justify-between bg-indigo-50 border border-indigo-200 rounded-xl p-1">
                          <button
                            onClick={() => handleUpdateQuantity(prod.id, cartItem.quantity - 1)}
                            className="w-7 h-7 rounded-lg bg-white text-indigo-700 font-black flex items-center justify-center hover:bg-indigo-100 transition cursor-pointer shadow-xs"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="text-xs font-black text-indigo-900">
                            {cartItem.quantity} in cart
                          </span>
                          <button
                            onClick={() => handleUpdateQuantity(prod.id, cartItem.quantity + 1)}
                            className="w-7 h-7 rounded-lg bg-indigo-600 text-white font-black flex items-center justify-center hover:bg-indigo-700 transition cursor-pointer shadow-xs"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          disabled={!prod.inStock || prod.stock <= 0}
                          onClick={() => handleAddToCart(prod)}
                          className="w-full py-2 px-3 rounded-xl bg-slate-900 hover:bg-indigo-600 disabled:bg-slate-200 disabled:text-slate-400 text-white font-bold text-xs transition flex items-center justify-center gap-1.5 cursor-pointer shadow-xs active:scale-98"
                        >
                          <ShoppingCart className="w-3.5 h-3.5" />
                          <span>Add to Partner Cart</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: PARTNER SUPPLY CART */}
      {activeTab === 'cart' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <div>
              <h2 className="text-lg font-black text-slate-900">Wholesale Supplies Shopping Cart</h2>
              <p className="text-xs text-slate-500">Restock inventory for {shop?.name || 'Your Print Shop'}</p>
            </div>

            {cart.length > 0 && (
              <button
                onClick={() => {
                  storeService.clearCart('PARTNER_STORE');
                  updateCartState();
                }}
                className="text-xs text-rose-600 hover:underline font-semibold cursor-pointer"
              >
                Clear Cart
              </button>
            )}
          </div>

          {cart.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center max-w-md mx-auto space-y-4">
              <ShoppingCart className="w-12 h-12 text-slate-300 mx-auto" />
              <h3 className="text-base font-bold text-slate-800">Your Wholesale Cart is Empty</h3>
              <p className="text-xs text-slate-500">Add paper reams, ink cartridges, lamination films, or blanks from the catalogue.</p>
              <button
                onClick={() => setActiveTab('catalogue')}
                className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl shadow-xs transition"
              >
                Browse Supplies Catalogue
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
              {/* Items List */}
              <div className="lg:col-span-2 space-y-3">
                {cart.map((item) => (
                  <div
                    key={item.product.id}
                    className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-xs"
                  >
                    <div className="flex items-center gap-3">
                      <img
                        src={item.product.images?.[0] || 'https://images.unsplash.com/photo-1586075010923-2dd4570fb338?auto=format&fit=crop&w=800&q=80'}
                        alt={item.product.name}
                        className="w-16 h-16 rounded-xl object-cover shrink-0 border border-slate-100"
                      />
                      <div>
                        <span className="text-[10px] font-mono text-slate-400">{item.product.sku}</span>
                        <h4 className="font-bold text-xs sm:text-sm text-slate-900">{item.product.name}</h4>
                        <div className="flex items-center gap-2 pt-0.5 text-xs">
                          <span className="font-black text-indigo-700">₹{item.unitPrice}</span>
                          <span className="text-slate-400 text-[11px]">/{item.product.unit || 'unit'}</span>
                          {item.partnerDiscountSnapshot && item.partnerDiscountSnapshot > 0 && (
                            <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.2 rounded">
                              Save ₹{item.partnerDiscountSnapshot}/unit
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end w-full sm:w-auto gap-4">
                      {/* Quantity Controls */}
                      <div className="flex items-center border border-slate-200 rounded-xl bg-slate-50 p-1">
                        <button
                          onClick={() => handleUpdateQuantity(item.product.id, item.quantity - 1)}
                          className="w-6 h-6 rounded-lg bg-white text-slate-700 font-bold flex items-center justify-center hover:bg-slate-200 transition cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="w-10 text-center font-black text-xs text-slate-900">
                          {item.quantity}
                        </span>
                        <button
                          onClick={() => handleUpdateQuantity(item.product.id, item.quantity + 1)}
                          className="w-6 h-6 rounded-lg bg-white text-slate-700 font-bold flex items-center justify-center hover:bg-slate-200 transition cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>

                      <div className="text-right min-w-[70px]">
                        <span className="font-black text-sm text-slate-900">
                          ₹{item.subtotal}
                        </span>
                      </div>

                      <button
                        onClick={() => handleRemoveItem(item.product.id)}
                        className="text-slate-400 hover:text-rose-600 transition cursor-pointer p-1"
                        title="Remove item"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Order Summary & Checkout Trigger */}
              <div className="bg-white rounded-3xl border border-slate-200 p-6 space-y-4 shadow-sm">
                <h3 className="font-black text-sm text-slate-900 border-b border-slate-100 pb-3">
                  Wholesale Order Summary
                </h3>

                <div className="space-y-2 text-xs">
                  <div className="flex justify-between text-slate-600">
                    <span>Supplies Subtotal ({cartTotals.itemCount} items)</span>
                    <span className="font-bold text-slate-900">₹{cartTotals.subtotal}</span>
                  </div>

                  {cartTotals.partnerSavingsTotal > 0 && (
                    <div className="flex justify-between text-emerald-700 font-bold bg-emerald-50 p-2 rounded-xl border border-emerald-200">
                      <span>Total Partner Discount</span>
                      <span>-₹{cartTotals.partnerSavingsTotal}</span>
                    </div>
                  )}

                  <div className="flex justify-between text-slate-600">
                    <span className="flex items-center gap-1">
                      <span>Warehouse Delivery</span>
                      {cartTotals.deliveryCharges === 0 && (
                        <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 px-1 rounded">FREE</span>
                      )}
                    </span>
                    <span className="font-bold text-slate-900">
                      {cartTotals.deliveryCharges === 0 ? 'FREE' : `₹${cartTotals.deliveryCharges}`}
                    </span>
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex justify-between items-baseline">
                    <span className="font-bold text-sm text-slate-900">Total Payable</span>
                    <span className="font-black text-xl text-indigo-700">₹{cartTotals.total}</span>
                  </div>

                  <p className="text-[11px] text-slate-500 pt-1">
                    Payment Method: <strong>Cash on Delivery (COD)</strong> upon stock arrival at shop counter.
                  </p>
                </div>

                <button
                  onClick={() => setShowCheckoutModal(true)}
                  className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs shadow-sm transition flex items-center justify-center gap-2 cursor-pointer active:scale-98"
                >
                  <span>Proceed to Wholesale Checkout</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: PARTNER SUPPLY ORDER HISTORY */}
      {activeTab === 'orders' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <div>
              <h2 className="text-lg font-black text-slate-900">Wholesale Supply Orders</h2>
              <p className="text-xs text-slate-500">Track shipments from Apex Print Mills and Kerala wholesale depots.</p>
            </div>
            <button
              onClick={loadPartnerOrders}
              className="text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-1.5 rounded-xl transition flex items-center gap-1"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh</span>
            </button>
          </div>

          {loadingOrders ? (
            <div className="p-8 text-center text-xs text-slate-500">Loading your wholesale orders...</div>
          ) : orders.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center max-w-md mx-auto space-y-3">
              <Package className="w-12 h-12 text-slate-300 mx-auto" />
              <h3 className="text-base font-bold text-slate-800">No Wholesale Orders Yet</h3>
              <p className="text-xs text-slate-500">You haven't placed any wholesale supply orders for your shop yet.</p>
              <button
                onClick={() => setActiveTab('catalogue')}
                className="px-4 py-2 bg-indigo-600 text-white font-bold text-xs rounded-xl hover:bg-indigo-700"
              >
                Order Paper & Supplies Now
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {orders.map((ord) => (
                <div key={ord.id} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                    <div>
                      <span className="font-mono font-black text-sm text-indigo-700">#{ord.orderNumber}</span>
                      <span className="text-xs text-slate-500 ml-2">
                        {new Date(ord.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                        {ord.orderStatus}
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                        {ord.paymentStatus}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1.5 text-xs">
                    {ord.items?.map((item, idx) => (
                      <div key={idx} className="flex justify-between text-slate-700">
                        <span>{item.quantity}x {item.name} ({item.unit})</span>
                        <span className="font-bold">₹{item.subtotal}</span>
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                    <span className="text-slate-500">Destination: {ord.deliveryAddress?.district}, Kerala</span>
                    <div className="flex items-center gap-3">
                      <span className="font-black text-sm text-slate-900">Total: ₹{ord.totalAmount}</span>
                      <Link
                        to={`/store/order/${ord.id}`}
                        className="text-xs font-bold text-indigo-600 hover:underline flex items-center gap-1"
                      >
                        <span>View Details</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* CHECKOUT MODAL FOR WHOLESALE ORDER */}
      {showCheckoutModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-xl w-full p-6 sm:p-8 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-black text-base text-slate-900">Wholesale Shop Delivery Address</h3>
                <p className="text-xs text-slate-500">Confirm delivery address for courier & warehouse transport</p>
              </div>
              <button onClick={() => setShowCheckoutModal(false)} className="text-slate-400 hover:text-slate-600 font-bold">
                ✕
              </button>
            </div>

            <form onSubmit={handlePlacePartnerOrder} className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Shop / Business Name</label>
                  <input
                    type="text"
                    required
                    value={deliveryAddress.shopName}
                    onChange={(e) => setDeliveryAddress({ ...deliveryAddress, shopName: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                    placeholder="e.g. Cochin Digital Prints"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Contact Person Name</label>
                  <input
                    type="text"
                    required
                    value={deliveryAddress.contactName}
                    onChange={(e) => setDeliveryAddress({ ...deliveryAddress, contactName: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                    placeholder="e.g. Arun Kumar"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Mobile Phone (For Delivery Driver)</label>
                <input
                  type="tel"
                  required
                  value={deliveryAddress.phone}
                  onChange={(e) => setDeliveryAddress({ ...deliveryAddress, phone: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  placeholder="10-digit mobile number"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Shop Building & Street Address</label>
                <input
                  type="text"
                  required
                  value={deliveryAddress.address}
                  onChange={(e) => setDeliveryAddress({ ...deliveryAddress, address: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  placeholder="Shop No. 4, MG Road Commercial Complex..."
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">District</label>
                  <select
                    value={deliveryAddress.district}
                    onChange={(e) => setDeliveryAddress({ ...deliveryAddress, district: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                  >
                    {KERALA_DISTRICTS.map(d => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">State</label>
                  <input
                    type="text"
                    disabled
                    value="Kerala"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-500 font-bold"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">PIN Code</label>
                  <input
                    type="text"
                    required
                    maxLength={6}
                    value={deliveryAddress.pinCode}
                    onChange={(e) => setDeliveryAddress({ ...deliveryAddress, pinCode: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                    placeholder="682001"
                  />
                </div>
              </div>

              <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3 text-amber-900 text-xs space-y-1">
                <div className="flex items-center gap-1 font-bold">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <span>Cash on Delivery Confirmed</span>
                </div>
                <p className="text-[11px] text-amber-800">
                  Total of <strong>₹{cartTotals.total}</strong> will be collected in cash upon delivery to your print shop counter.
                </p>
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCheckoutModal(false)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingOrder}
                  className="flex-1 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer shadow-xs disabled:opacity-50"
                >
                  {submittingOrder ? 'Placing Order...' : `Confirm Order (₹${cartTotals.total})`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
