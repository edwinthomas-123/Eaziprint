import React, { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { 
  ShieldCheck, Package, ShoppingCart, TrendingUp, Clock, CheckCircle2, 
  XCircle, Filter, Download, Plus, Edit, Trash2, RefreshCw, Eye, 
  Search, Building2, Layers, DollarSign, AlertCircle, FileText, Check, 
  Image as ImageIcon, MapPin, Truck, ChevronRight, UserCheck, Tag, 
  ExternalLink, ArrowRight, Settings, SlidersHorizontal, ShieldAlert, Sparkles, Lock
} from 'lucide-react';
import toast from 'react-hot-toast';
import { User } from 'firebase/auth';
import type { QueryDocumentSnapshot, DocumentData } from 'firebase/firestore';
import { StoreHeader } from '../../components/store/StoreHeader';
import { lockAdminVault } from '../../components/admin/AdminProtectedGuard';

import { 
  StoreOrder, 
  StoreProduct, 
  StoreCategory, 
  StoreSupplier, 
  StoreOrderStatus, 
  StorePaymentStatus,
  StoreVisibility,
  PartnerDiscountType,
  CustomizationField,
  ProductPackageOption,
  getProductDisplayPrice,
  KERALA_DISTRICTS 
} from '../../types/store';
import { storeService } from '../../services/storeService';
import { checkPartnerStatus } from '../../utils/partner';
import { ProductImageUploader } from '../../components/store/ProductImageUploader';
import { LiveProductPreviewCard } from '../../components/store/LiveProductPreviewCard';
import { getPresetForCategory } from '../../data/productImagePresets';

export function AdminStoreManagement({ user }: { user: User | null }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState<'overview' | 'products' | 'pricing' | 'orders' | 'categories' | 'suppliers' | 'delivery'>('overview');

  const [orders, setOrders] = useState<StoreOrder[]>([]);
  const [ordersCursor, setOrdersCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMoreOrders, setHasMoreOrders] = useState(false);
  const [loadingMoreOrders, setLoadingMoreOrders] = useState(false);
  const [products, setProducts] = useState<StoreProduct[]>([]);
  const [categories, setCategories] = useState<StoreCategory[]>([]);
  const [suppliers, setSuppliers] = useState<StoreSupplier[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters for Products
  const [productSearch, setProductSearch] = useState('');
  const [productCategoryFilter, setProductCategoryFilter] = useState('all');
  const [productVisibilityFilter, setProductVisibilityFilter] = useState<string>('all');
  const [productStatusFilter, setProductStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  // Filters for Orders
  const [orderTypeFilter, setOrderTypeFilter] = useState<'all' | 'PUBLIC_STORE' | 'PARTNER_STORE'>('all');
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>('all');
  const [orderSearch, setOrderSearch] = useState<string>('');

  // Product modal state
  const [showProductModal, setShowProductModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Partial<StoreProduct> | null>(null);

  // Category modal state
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Partial<StoreCategory> | null>(null);

  // COD Collection Record modal
  const [collectionModalOrder, setCollectionModalOrder] = useState<StoreOrder | null>(null);
  const [collectAmount, setCollectAmount] = useState<number>(0);
  const [collectorName, setCollectorName] = useState<string>('');
  const [collectionNotes, setCollectionNotes] = useState<string>('');

  // Order Details / Fulfilment Modal
  const [viewingOrder, setViewingOrder] = useState<StoreOrder | null>(null);
  const [assignPartnerId, setAssignPartnerId] = useState<string>('');
  const [assignPartnerName, setAssignPartnerName] = useState<string>('');
  const [assignPartnerDistrict, setAssignPartnerDistrict] = useState<string>('Ernakulam');
  const [confirmSeedDemo, setConfirmSeedDemo] = useState(false);
  const [confirmDeleteProductId, setConfirmDeleteProductId] = useState<string | null>(null);

  useEffect(() => {
    loadAllData();
  }, []);

  useEffect(() => {
    const tab = searchParams.get('tab');
    if (tab && ['overview', 'products', 'pricing', 'orders', 'categories', 'suppliers', 'delivery'].includes(tab)) {
      setActiveTab(tab as any);
    }
    const action = searchParams.get('action');
    if (action === 'new') {
      setActiveTab('products');
      handleAddNewProduct();
    }
  }, [searchParams]);

  const loadAllData = async () => {
    setLoading(true);
    try {
      const [ordPage, prodList, catList, supList] = await Promise.all([
        storeService.getStoreOrdersPage(50),
        storeService.getProducts({ storeType: 'ALL' }),
        storeService.getCategories(),
        storeService.getSuppliers(),
      ]);
      setOrders(ordPage.items);
      setOrdersCursor(ordPage.lastDoc);
      setHasMoreOrders(ordPage.hasMore);
      setProducts(prodList);
      setCategories(catList);
      setSuppliers(supList);
    } catch (err) {
      console.error('Failed to load admin store data:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleLoadMoreOrders = async () => {
    if (!ordersCursor || loadingMoreOrders) return;
    setLoadingMoreOrders(true);
    try {
      const page = await storeService.getStoreOrdersPage(50, ordersCursor);
      setOrders((prev) => {
        const seen = new Set(prev.map((o) => o.id));
        return [...prev, ...page.items.filter((o) => !seen.has(o.id))];
      });
      setOrdersCursor(page.lastDoc);
      setHasMoreOrders(page.hasMore);
    } finally {
      setLoadingMoreOrders(false);
    }
  };

  const handleSeedDemo = async () => {
    setConfirmSeedDemo(false);
    const toastId = toast.loading('Seeding demo store catalogue...');
    try {
      const count = await storeService.seedDemoCatalog();
      toast.success(`Populated ${count} demo supplies!`, { id: toastId });
      loadAllData();
    } catch (err: any) {
      toast.error(err.message || 'Failed to seed demo data', { id: toastId });
    }
  };

  const handleAddNewProduct = () => {
    const defaultCatId = categories[0]?.id || 'cards-stationery';
    const defaultPreset = getPresetForCategory(defaultCatId);

    setEditingProduct({
      id: `prod_${Date.now()}`,
      sku: `PHS-${Date.now().toString().slice(-6)}`,
      name: '',
      description: '',
      categoryId: defaultCatId,
      categoryName: categories[0]?.name || 'Visiting Cards',
      // 3-Tier Pricing:
      actualPrice: 499, // 1. Actual Price (MRP / Retail reference price, e.g. ₹2,999)
      originalPrice: 499,
      mrp: 499,
      price: 299, // 2. Money I Need (Selling Price / Public Store Price, e.g. ₹1,999)
      publicPrice: 299,
      partnerPrice: 199, // 3. Partner Price (Exclusive Wholesale Price, e.g. ₹1,499)
      partnerDiscountType: 'fixed',
      partnerDiscountValue: 100,
      partnerPriceEnabled: true,
      visibility: 'BOTH',
      unit: 'per piece',
      moq: 1,
      stock: 100,
      inStock: true,
      active: true,
      supplierId: suppliers[0]?.id || 'supplier-apex',
      supplierName: suppliers[0]?.businessName || 'Apex Print Solutions',
      deliveryInfo: 'Fast dispatch within 2 business days across all 14 Kerala districts.',
      deliveryCharge: 60,
      serviceableDistricts: ['All Kerala'],
      productionDays: 2,
      images: [defaultPreset],
      options: [],
      customizationFields: [],
      specifications: {},
      salesCount: 0,
      createdAt: Date.now()
    });
    setShowProductModal(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct || !editingProduct.name) {
      toast.error('Product title is required');
      return;
    }

    const cat = categories.find(c => c.id === editingProduct.categoryId);
    const sup = suppliers.find(s => s.id === editingProduct.supplierId);

    const publicPrice = Number(editingProduct.publicPrice || editingProduct.price) || 0;
    const rawActual = Number(editingProduct.actualPrice || editingProduct.originalPrice || editingProduct.mrp);
    const actualPrice = rawActual && rawActual > 0 ? rawActual : Math.max(publicPrice, Math.round(publicPrice * 1.35));

    let partnerPrice = publicPrice;
    if (editingProduct.partnerPriceEnabled !== false) {
      if (editingProduct.partnerPrice !== undefined && editingProduct.partnerPrice !== null && Number(editingProduct.partnerPrice) > 0) {
        partnerPrice = Number(editingProduct.partnerPrice);
      } else if (editingProduct.partnerDiscountType === 'percentage' && editingProduct.partnerDiscountValue) {
        const disc = (publicPrice * Number(editingProduct.partnerDiscountValue)) / 100;
        partnerPrice = Math.max(0, Math.round(publicPrice - disc));
      } else if (editingProduct.partnerDiscountType === 'fixed' && editingProduct.partnerDiscountValue) {
        partnerPrice = Math.max(0, publicPrice - Number(editingProduct.partnerDiscountValue));
      }
    }

    const payload: Partial<StoreProduct> & { id: string } = {
      ...editingProduct,
      id: editingProduct.id || `prod_${Date.now()}`,
      categoryName: cat?.name || editingProduct.categoryName || 'General',
      supplierName: sup?.businessName || editingProduct.supplierName || 'Apex Print Solutions',
      actualPrice,
      originalPrice: actualPrice,
      mrp: actualPrice,
      price: publicPrice,
      publicPrice,
      partnerPrice,
      partnerDiscountType: 'fixed',
      partnerDiscountValue: Math.max(0, publicPrice - partnerPrice),
      partnerPriceEnabled: true,
      inStock: (editingProduct.stock || 0) > 0,
      updatedAt: Date.now()
    };

    const toastId = toast.loading('Saving product to catalogue...');
    try {
      await storeService.saveProduct(payload);
      toast.success('Product saved successfully!', { id: toastId });
      setShowProductModal(false);
      setEditingProduct(null);
      loadAllData();
    } catch (err: any) {
      toast.error(err.message || 'Failed to save product', { id: toastId });
    }
  };

  const handleToggleProductStatus = async (product: StoreProduct) => {
    try {
      await storeService.saveProduct({
        id: product.id,
        active: !product.active
      });
      toast.success(`Product marked as ${!product.active ? 'ACTIVE' : 'INACTIVE'}`);
      loadAllData();
    } catch (e: any) {
      toast.error(e.message || 'Failed to update status');
    }
  };

  const handleDeleteProduct = async (productId: string) => {
    setConfirmDeleteProductId(null);
    try {
      await storeService.deleteProduct(productId);
      toast.success('Product removed from catalogue');
      loadAllData();
    } catch (e: any) {
      toast.error(e.message || 'Failed to delete product');
    }
  };

  const handleUpdateOrderStatus = async (orderId: string, newStatus: StoreOrderStatus) => {
    const toastId = toast.loading(`Updating order to ${newStatus}...`);
    try {
      await storeService.updateOrderStatus(
        orderId, 
        newStatus, 
        user?.displayName || 'Admin', 
        `Order transitioned to ${newStatus}`
      );
      toast.success(`Order updated to ${newStatus}`, { id: toastId });
      loadAllData();
      if (viewingOrder && viewingOrder.id === orderId) {
        setViewingOrder(prev => prev ? { ...prev, orderStatus: newStatus } : null);
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to update status', { id: toastId });
    }
  };

  const handleAssignFulfilment = async (orderId: string) => {
    if (!assignPartnerName.trim()) {
      toast.error('Please enter or select a partner print shop name');
      return;
    }

    const toastId = toast.loading('Assigning fulfilment partner...');
    try {
      await storeService.assignFulfilmentPartner(
        orderId,
        assignPartnerId || `partner_${Date.now()}`,
        assignPartnerName,
        assignPartnerDistrict,
        user?.displayName || 'Admin'
      );
      toast.success(`Assigned to ${assignPartnerName} (${assignPartnerDistrict})!`, { id: toastId });
      loadAllData();
      if (viewingOrder && viewingOrder.id === orderId) {
        setViewingOrder(prev => prev ? {
          ...prev,
          assignedPartnerId: assignPartnerId || `partner_${Date.now()}`,
          assignedPartnerName: assignPartnerName,
          assignedPartnerDistrict: assignPartnerDistrict
        } : null);
      }
    } catch (e: any) {
      toast.error(e.message || 'Failed to assign fulfilment', { id: toastId });
    }
  };

  const handleRecordCOD = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!collectionModalOrder) return;

    const toastId = toast.loading('Recording COD cash collection...');
    try {
      await storeService.recordCODCollection(
        collectionModalOrder.id,
        collectAmount,
        collectorName || 'Delivery Agent',
        collectionNotes || 'Verified cash received upon handover'
      );
      toast.success(`Recorded ₹${collectAmount} COD collected!`, { id: toastId });
      setCollectionModalOrder(null);
      loadAllData();
    } catch (err: any) {
      toast.error(err.message || 'Failed to record COD', { id: toastId });
    }
  };

  // KPIs
  const totalStoreOrders = orders.length;
  const publicOrdersCount = orders.filter(o => o.orderType === 'PUBLIC_STORE' || !o.orderType).length;
  const partnerOrdersCount = orders.filter(o => o.orderType === 'PARTNER_STORE').length;

  const pendingConfirmation = orders.filter(o => o.orderStatus === 'ORDER_RECEIVED' || o.orderStatus === 'PENDING_CONFIRMATION').length;
  const inProduction = orders.filter(o => ['CONFIRMED', 'DESIGN_REVIEW', 'PROCESSING', 'PRINTING', 'PACKED'].includes(o.orderStatus)).length;
  const inTransit = orders.filter(o => o.orderStatus === 'DISPATCHED' || o.orderStatus === 'OUT_FOR_DELIVERY').length;
  const delivered = orders.filter(o => o.orderStatus === 'DELIVERED').length;

  const totalRevenue = orders
    .filter(o => o.orderStatus !== 'CANCELLED' && o.orderStatus !== 'RETURNED')
    .reduce((acc, o) => acc + (o.totalAmount || 0), 0);

  const codCollectedTotal = orders
    .filter(o => o.paymentStatus === 'COD_COLLECTED' || o.paymentStatus === 'SETTLED' || o.paymentStatus === 'PAID')
    .reduce((acc, o) => acc + (o.codCollection?.amount || o.totalAmount || 0), 0);

  // Filtered Products
  const filteredProducts = products.filter(p => {
    if (productCategoryFilter !== 'all' && p.categoryId !== productCategoryFilter) return false;
    if (productVisibilityFilter !== 'all' && p.visibility !== productVisibilityFilter) return false;
    if (productStatusFilter === 'active' && p.active === false) return false;
    if (productStatusFilter === 'inactive' && p.active !== false) return false;
    if (productSearch.trim()) {
      const q = productSearch.toLowerCase().trim();
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.categoryName?.toLowerCase().includes(q) ||
        p.supplierName?.toLowerCase().includes(q)
      );
    }
    return true;
  });

  // Filtered Orders
  const filteredOrders = orders.filter(o => {
    if (orderTypeFilter !== 'all' && o.orderType !== orderTypeFilter) return false;
    if (orderStatusFilter !== 'all' && o.orderStatus !== orderStatusFilter) return false;
    if (orderSearch.trim()) {
      const q = orderSearch.toLowerCase().trim();
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        o.customerName?.toLowerCase().includes(q) ||
        o.shopName?.toLowerCase().includes(q) ||
        o.deliveryAddress?.phone?.includes(q) ||
        o.deliveryAddress?.district?.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-20">
      {/* Top Breadcrumb & Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-slate-200/90 pb-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
            <Link to="/admin" className="hover:text-indigo-600 font-semibold">Master Admin</Link>
            <span>/</span>
            <span className="text-slate-900 font-bold">Store Management</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <Layers className="w-6 h-6 text-indigo-600" />
            <span>Store Management Suite</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Centralized control over Public Printables Store & Partner-Only Wholesale Store across Kerala.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Link
            to="/store"
            target="_blank"
            className="px-3 py-1.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-100 text-xs font-bold transition flex items-center gap-1.5"
            title="Open Live Public Store"
          >
            <ExternalLink className="w-3.5 h-3.5 text-slate-500" />
            <span>Live Public Store</span>
          </Link>

          <Link
            to="/dashboard/partner-store"
            target="_blank"
            className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 hover:bg-amber-100 text-xs font-bold transition flex items-center gap-1.5"
            title="Open Live Partner Store"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-amber-600" />
            <span>Live Partner Store</span>
          </Link>

          <button
            onClick={handleAddNewProduct}
            className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-xs transition flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add New Product & Price</span>
          </button>

          {confirmSeedDemo ? (
            <div className="flex items-center gap-1.5">
              <button
                onClick={handleSeedDemo}
                className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition cursor-pointer"
              >
                Confirm Seed Demo
              </button>
              <button
                onClick={() => setConfirmSeedDemo(false)}
                className="px-2.5 py-1.5 rounded-xl border border-slate-200 text-slate-600 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              onClick={() => setConfirmSeedDemo(true)}
              className="px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-600 text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer"
              title="Reset default catalogue"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Seed Demo</span>
            </button>
          )}

          <button
            onClick={lockAdminVault}
            className="px-3 py-1.5 rounded-xl bg-rose-50 border border-rose-200 hover:bg-rose-100 text-rose-700 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
            title="Immediately lock the admin vault"
          >
            <Lock className="w-3.5 h-3.5 text-rose-600" />
            <span>Lock Vault</span>
          </button>
        </div>
      </div>


      {/* Main Store Management Navigation Bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar border-b border-slate-200/90 text-xs font-bold">
        {[
          { id: 'overview', label: 'Overview & KPIs', icon: TrendingUp },
          { id: 'products', label: 'Products & Visibility', count: products.length, icon: Package },
          { id: 'pricing', label: 'Pricing & Partner Discounts', icon: DollarSign },
          { id: 'orders', label: 'Orders & Fulfilment', count: orders.length, icon: ShoppingCart },
          { id: 'categories', label: 'Categories', count: categories.length, icon: Layers },
          { id: 'suppliers', label: 'Partners & Vendors', count: suppliers.length, icon: Building2 },
          { id: 'delivery', label: 'Kerala Districts & Delivery', icon: MapPin },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => {
                setActiveTab(tab.id as any);
                searchParams.set('tab', tab.id);
                setSearchParams(searchParams);
              }}
              className={`px-3.5 py-2 rounded-xl transition cursor-pointer flex items-center gap-2 whitespace-nowrap ${
                isActive
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
              {tab.count !== undefined && (
                <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                  isActive ? 'bg-indigo-500 text-white' : 'bg-slate-200 text-slate-700'
                }`}>
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: OVERVIEW & KPIS */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* Key Metrics Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs space-y-1">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Total Store Volume</span>
              <div className="text-2xl sm:text-3xl font-black text-slate-900">₹{totalRevenue.toLocaleString('en-IN')}</div>
              <p className="text-[11px] text-slate-500">{totalStoreOrders} total orders received</p>
            </div>

            <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs space-y-1">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">COD Collected</span>
              <div className="text-2xl sm:text-3xl font-black text-emerald-600">₹{codCollectedTotal.toLocaleString('en-IN')}</div>
              <p className="text-[11px] text-slate-500">Cash settled or collected</p>
            </div>

            <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs space-y-1">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">In Production</span>
              <div className="text-2xl sm:text-3xl font-black text-indigo-600">{inProduction}</div>
              <p className="text-[11px] text-slate-500">Printing / packed in Kerala</p>
            </div>

            <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs space-y-1">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Dispatched & Out</span>
              <div className="text-2xl sm:text-3xl font-black text-sky-600">{inTransit}</div>
              <p className="text-[11px] text-slate-500">Courier / delivery agent transit</p>
            </div>
          </div>

          {/* Store Type Separation Cards: Public Store vs Partner Store */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Store 1: Public Print Store */}
            <div className="bg-white rounded-3xl border border-slate-200 p-6 space-y-4 shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 flex items-center justify-center font-black">
                    S1
                  </div>
                  <div>
                    <h3 className="font-black text-sm text-slate-900">STORE 1 — Public Printables Store</h3>
                    <p className="text-[11px] text-slate-500">Visiting cards, mugs, t-shirts, photos for all Kerala customers</p>
                  </div>
                </div>
                <span className="text-[10px] font-black uppercase tracking-wider bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded-full border border-indigo-200">
                  Open Store
                </span>
              </div>

              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <div className="text-lg font-black text-slate-900">
                    {products.filter(p => p.visibility === 'PUBLIC_STORE' || p.visibility === 'BOTH').length}
                  </div>
                  <div className="text-[10px] text-slate-500 font-semibold">Active Printables</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <div className="text-lg font-black text-indigo-700">{publicOrdersCount}</div>
                  <div className="text-[10px] text-slate-500 font-semibold">Public Orders</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <div className="text-lg font-black text-emerald-700">₹60 / Free</div>
                  <div className="text-[10px] text-slate-500 font-semibold">Standard / ₹999+</div>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs pt-1">
                <Link
                  to="/store"
                  target="_blank"
                  className="font-bold text-indigo-600 hover:underline flex items-center gap-1"
                >
                  <span>Open Public Storefront</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </Link>
                <button
                  onClick={() => {
                    setActiveTab('products');
                    setProductVisibilityFilter('PUBLIC_STORE');
                  }}
                  className="text-slate-600 font-semibold hover:text-slate-900"
                >
                  Manage Public Products →
                </button>
              </div>
            </div>

            {/* Store 2: Partner Wholesale Store */}
            <div className="bg-white rounded-3xl border border-slate-200 p-6 space-y-4 shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-center justify-center font-black">
                    S2
                  </div>
                  <div>
                    <h3 className="font-black text-sm text-slate-900">STORE 2 — Partner-Only Discount Store</h3>
                    <p className="text-[11px] text-slate-500">Copier paper, inks, toners & blanks strictly for verified print shops</p>
                  </div>
                </div>
                <span className="text-[10px] font-black uppercase tracking-wider bg-amber-100 text-amber-950 px-2 py-0.5 rounded-full border border-amber-300">
                  Restricted
                </span>
              </div>

              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <div className="text-lg font-black text-slate-900">
                    {products.filter(p => p.visibility === 'PARTNER_STORE' || p.visibility === 'BOTH').length}
                  </div>
                  <div className="text-[10px] text-slate-500 font-semibold">Wholesale Supplies</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <div className="text-lg font-black text-amber-900">{partnerOrdersCount}</div>
                  <div className="text-[10px] text-slate-500 font-semibold">Partner Orders</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <div className="text-lg font-black text-emerald-700">10-35%</div>
                  <div className="text-[10px] text-slate-500 font-semibold">Wholesale Discount</div>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs pt-1">
                <Link
                  to="/dashboard/partner-store"
                  target="_blank"
                  className="font-bold text-amber-900 hover:underline flex items-center gap-1"
                >
                  <span>Open Partner Storefront</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </Link>
                <button
                  onClick={() => {
                    setActiveTab('products');
                    setProductVisibilityFilter('PARTNER_STORE');
                  }}
                  className="text-slate-600 font-semibold hover:text-slate-900"
                >
                  Manage Wholesale Products →
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: PRODUCTS & VISIBILITY */}
      {activeTab === 'products' && (
        <div className="space-y-4">
          {/* Filters Bar */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex flex-col sm:flex-row gap-3 items-center justify-between">
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                placeholder="Search products by title, SKU, category..."
                className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto text-xs">
              <select
                value={productVisibilityFilter}
                onChange={(e) => setProductVisibilityFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold cursor-pointer"
              >
                <option value="all">All Store Visibilities</option>
                <option value="PUBLIC_STORE">Public Store Only</option>
                <option value="PARTNER_STORE">Partner Store Only</option>
                <option value="BOTH">Both Stores</option>
              </select>

              <select
                value={productCategoryFilter}
                onChange={(e) => setProductCategoryFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold cursor-pointer"
              >
                <option value="all">All Categories</option>
                {categories.map(c => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>

              <select
                value={productStatusFilter}
                onChange={(e) => setProductStatusFilter(e.target.value as any)}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold cursor-pointer"
              >
                <option value="all">All Statuses</option>
                <option value="active">Active Only</option>
                <option value="inactive">Inactive Only</option>
              </select>
            </div>
          </div>

          {/* Products Table */}
          <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">Product Details</th>
                    <th className="py-3 px-3">Category</th>
                    <th className="py-3 px-3">Store Visibility</th>
                    <th className="py-3 px-3">Actual Price (MRP)</th>
                    <th className="py-3 px-3">Selling Price (Money I Need)</th>
                    <th className="py-3 px-3">Partner Price</th>
                    <th className="py-3 px-3">Stock Units</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredProducts.map((p) => {
                    const pricing = getProductDisplayPrice(p, true);
                    return (
                      <tr key={p.id} className="hover:bg-slate-50/60 transition">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            <img
                              src={p.images?.[0] || getPresetForCategory(p.categoryId)}
                              alt={p.name}
                              className="w-12 h-12 rounded-xl object-cover shrink-0 border border-slate-200/80 shadow-xs"
                            />
                            <div>
                              <p className="font-bold text-slate-900 leading-snug line-clamp-1">{p.name}</p>
                              <div className="flex items-center gap-2 text-[10px] text-slate-500 font-mono">
                                <span>{p.sku}</span>
                                <span>•</span>
                                <span>{p.unit}</span>
                                {p.moq > 1 && <span>• MOQ: {p.moq}</span>}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-slate-600 font-medium">
                          {p.categoryName || p.categoryId}
                        </td>
                        <td className="py-3 px-3">
                          <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                            p.visibility === 'BOTH' ? 'bg-purple-50 text-purple-700 border border-purple-200' :
                            p.visibility === 'PARTNER_STORE' ? 'bg-amber-50 text-amber-800 border border-amber-200' :
                            'bg-indigo-50 text-indigo-700 border border-indigo-200'
                          }`}>
                            {p.visibility === 'BOTH' ? 'Both Stores' : p.visibility === 'PARTNER_STORE' ? 'Partner Store' : 'Public Store'}
                          </span>
                        </td>

                        {/* PRICE 1: ACTUAL PRICE (MRP) */}
                        <td className="py-3 px-3">
                          {pricing.actualPrice > 0 ? (
                            <span className="font-bold text-slate-400 line-through text-xs font-mono">
                              ₹{pricing.actualPrice}
                            </span>
                          ) : (
                            <span className="text-slate-400 text-[11px]">—</span>
                          )}
                        </td>

                        {/* PRICE 2: MONEY I NEED (SELLING PRICE) */}
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-black text-slate-950 text-sm">
                              ₹{pricing.publicPrice}
                            </span>
                            {pricing.mrpDiscountPercent > 0 && (
                              <span className="text-[10px] font-extrabold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                                {pricing.mrpDiscountPercent}% OFF
                              </span>
                            )}
                          </div>
                        </td>

                        {/* PRICE 3: PARTNER PRICE */}
                        <td className="py-3 px-3">
                          {p.partnerPriceEnabled ? (
                            <div>
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-black text-amber-600 text-sm">₹{pricing.partnerPrice}</span>
                                {pricing.totalDiscountPercent > 0 && (
                                  <span className="text-[9px] font-black text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                                    {pricing.totalDiscountPercent}% TOTAL OFF
                                  </span>
                                )}
                              </div>
                              {pricing.partnerSavings > 0 && (
                                <span className="block text-[10px] text-emerald-600 font-bold">
                                  Save extra ₹{pricing.partnerSavings}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400 text-[11px]">— Same as public</span>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          <span className={`font-bold ${p.stock <= 10 ? 'text-amber-600' : 'text-slate-700'}`}>
                            {p.stock}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          <button
                            onClick={() => handleToggleProductStatus(p)}
                            className={`text-[10px] font-bold px-2 py-0.5 rounded cursor-pointer transition ${
                              p.active !== false
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
                                : 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100'
                            }`}
                          >
                            {p.active !== false ? 'ACTIVE' : 'INACTIVE'}
                          </button>
                        </td>
                        <td className="py-3 px-4 text-right space-x-1 whitespace-nowrap">
                          <button
                            onClick={() => {
                              setEditingProduct(p);
                              setShowProductModal(true);
                            }}
                            className="p-1.5 text-slate-600 hover:text-indigo-600 hover:bg-slate-100 rounded-lg transition cursor-pointer"
                            title="Edit Product, Prices & Customization"
                          >
                            <Edit className="w-4 h-4" />
                          </button>
                          {confirmDeleteProductId === p.id ? (
                            <span className="inline-flex items-center gap-1">
                              <button
                                onClick={() => handleDeleteProduct(p.id)}
                                className="px-2 py-1 rounded bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold cursor-pointer"
                              >
                                Remove
                              </button>
                              <button
                                onClick={() => setConfirmDeleteProductId(null)}
                                className="px-1.5 py-1 rounded border border-slate-200 text-slate-600 text-[10px] font-semibold cursor-pointer"
                              >
                                Cancel
                              </button>
                            </span>
                          ) : (
                            <button
                              onClick={() => setConfirmDeleteProductId(p.id)}
                              className="p-1.5 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition cursor-pointer"
                              title="Deactivate / Remove Product"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: PRICING & PARTNER DISCOUNTS */}
      {activeTab === 'pricing' && (
        <div className="space-y-4">
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-2">
            <h2 className="text-base font-black text-slate-900">Partner Discount & Pricing Structure</h2>
            <p className="text-xs text-slate-600 max-w-2xl leading-relaxed">
              EaziPrints allows the <strong>same product/service</strong> to have separate Public Prices and Partner Wholesale Prices. 
              Partner prices are protected server-side and returned only to authorized print shops. Configure fixed discount values or percentage margins below.
            </p>
          </div>

          <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">Product Name</th>
                    <th className="py-3 px-3">Public Price (₹)</th>
                    <th className="py-3 px-3">Partner Discount Rule</th>
                    <th className="py-3 px-3">Discount Value</th>
                    <th className="py-3 px-3">Partner Price (₹)</th>
                    <th className="py-3 px-3">Partner Savings</th>
                    <th className="py-3 px-4 text-right">Quick Edit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {products.map((p) => {
                    const pricing = getProductDisplayPrice(p, true);
                    return (
                      <tr key={p.id} className="hover:bg-slate-50/60 transition">
                        <td className="py-3 px-4 font-bold text-slate-900">
                          {p.name}
                        </td>
                        <td className="py-3 px-3 font-mono font-bold">
                          ₹{pricing.publicPrice}
                        </td>
                        <td className="py-3 px-3">
                          {p.partnerPriceEnabled ? (
                            <span className="text-[10px] font-bold bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded border border-indigo-200">
                              {p.partnerDiscountType === 'percentage' ? 'Percentage (%)' : 'Fixed Price (₹)'}
                            </span>
                          ) : (
                            <span className="text-[10px] text-slate-400">Disabled (Public price)</span>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          {p.partnerPriceEnabled ? (
                            <span className="font-semibold text-slate-700">
                              {p.partnerDiscountType === 'percentage' ? `${p.partnerDiscountValue || 0}%` : `₹${p.partnerDiscountValue || 0}`}
                            </span>
                          ) : '—'}
                        </td>
                        <td className="py-3 px-3 font-bold text-emerald-700 font-mono text-sm">
                          ₹{pricing.partnerPrice}
                        </td>
                        <td className="py-3 px-3">
                          {pricing.hasDiscount ? (
                            <span className="text-[10px] font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                              ₹{pricing.savings} ({Math.round((pricing.savings / pricing.publicPrice) * 100)}% off)
                            </span>
                          ) : (
                            <span className="text-[10px] text-slate-400">No discount</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            onClick={() => {
                              setEditingProduct(p);
                              setShowProductModal(true);
                            }}
                            className="text-xs font-bold text-indigo-600 hover:underline cursor-pointer"
                          >
                            Adjust Discount
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: ORDERS & FULFILMENT */}
      {activeTab === 'orders' && (
        <div className="space-y-4">
          {/* Order Filters */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex flex-col sm:flex-row gap-3 items-center justify-between">
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                placeholder="Search orders by #, customer, phone, district..."
                className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto text-xs">
              <select
                value={orderTypeFilter}
                onChange={(e) => setOrderTypeFilter(e.target.value as any)}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold cursor-pointer"
              >
                <option value="all">All Stores (Public & Partner)</option>
                <option value="PUBLIC_STORE">Public Store Orders</option>
                <option value="PARTNER_STORE">Partner Store Wholesale</option>
              </select>

              <select
                value={orderStatusFilter}
                onChange={(e) => setOrderStatusFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold cursor-pointer"
              >
                <option value="all">All Statuses</option>
                <option value="ORDER_RECEIVED">ORDER_RECEIVED</option>
                <option value="CONFIRMED">CONFIRMED</option>
                <option value="DESIGN_REVIEW">DESIGN_REVIEW</option>
                <option value="PROCESSING">PROCESSING</option>
                <option value="PRINTING">PRINTING</option>
                <option value="PACKED">PACKED</option>
                <option value="DISPATCHED">DISPATCHED</option>
                <option value="OUT_FOR_DELIVERY">OUT_FOR_DELIVERY</option>
                <option value="DELIVERED">DELIVERED</option>
                <option value="CANCELLED">CANCELLED</option>
                <option value="RETURNED">RETURNED</option>
              </select>
            </div>
          </div>

          {/* Orders Table */}
          <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">Order Token</th>
                    <th className="py-3 px-3">Date</th>
                    <th className="py-3 px-3">Store Type</th>
                    <th className="py-3 px-3">Customer / Destination</th>
                    <th className="py-3 px-3">Assigned Fulfilment Partner</th>
                    <th className="py-3 px-3">Amount & Payment</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-4 text-right">Master Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredOrders.map((ord) => (
                    <tr key={ord.id} className="hover:bg-slate-50/60 transition">
                      <td className="py-3 px-4 font-mono font-black text-indigo-700">
                        <button
                          onClick={() => {
                            setViewingOrder(ord);
                            setAssignPartnerId(ord.assignedPartnerId || '');
                            setAssignPartnerName(ord.assignedPartnerName || '');
                            setAssignPartnerDistrict(ord.assignedPartnerDistrict || ord.deliveryAddress?.district || 'Ernakulam');
                          }}
                          className="hover:underline cursor-pointer text-left"
                        >
                          #{ord.orderNumber}
                        </button>
                      </td>
                      <td className="py-3 px-3 text-slate-500 whitespace-nowrap">
                        {new Date(ord.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                      </td>
                      <td className="py-3 px-3">
                        <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                          ord.orderType === 'PARTNER_STORE'
                            ? 'bg-amber-100 text-amber-900 border border-amber-200'
                            : 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                        }`}>
                          {ord.orderType === 'PARTNER_STORE' ? 'Partner Supply' : 'Public Printable'}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <p className="font-bold text-slate-900 line-clamp-1">{ord.customerName || ord.deliveryAddress?.contactName}</p>
                        <p className="text-[10px] text-slate-500">{ord.deliveryAddress?.district}, Kerala • {ord.deliveryAddress?.phone}</p>
                        
                        {/* Attachments & Customization Badges */}
                        <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                          {ord.items?.some(i => i.customizationFiles && i.customizationFiles.length > 0) && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[9px] font-bold">
                              <FileText className="w-2.5 h-2.5 text-emerald-600" />
                              <span>Artwork Attached</span>
                            </span>
                          )}
                          {ord.items?.some(i => i.customizationData && Object.keys(i.customizationData).length > 0) && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[9px] font-bold">
                              <Sparkles className="w-2.5 h-2.5 text-indigo-600" />
                              <span>Custom Details</span>
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        {ord.assignedPartnerName ? (
                          <div className="flex items-center gap-1.5 text-emerald-800">
                            <Building2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <div>
                              <p className="font-bold text-[11px]">{ord.assignedPartnerName}</p>
                              <p className="text-[9px] text-slate-500">{ord.assignedPartnerDistrict || 'Kerala'}</p>
                            </div>
                          </div>
                        ) : (
                          <span className="text-[10px] text-slate-400 italic">Unassigned (HQ / Supplier)</span>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-bold text-slate-900">₹{ord.totalAmount}</div>
                        <span className={`text-[9px] font-bold px-1.5 py-0.2 rounded ${
                          ord.paymentStatus === 'COD_COLLECTED' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
                        }`}>
                          {ord.paymentStatus}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <select
                          value={ord.orderStatus}
                          onChange={(e) => handleUpdateOrderStatus(ord.id, e.target.value as any)}
                          className="text-[11px] font-bold py-1 px-2 rounded-lg border border-slate-200 bg-white cursor-pointer"
                        >
                          <option value="ORDER_RECEIVED">ORDER_RECEIVED</option>
                          <option value="CONFIRMED">CONFIRMED</option>
                          <option value="DESIGN_REVIEW">DESIGN_REVIEW</option>
                          <option value="PROCESSING">PROCESSING</option>
                          <option value="PRINTING">PRINTING</option>
                          <option value="PACKED">PACKED</option>
                          <option value="DISPATCHED">DISPATCHED</option>
                          <option value="OUT_FOR_DELIVERY">OUT_FOR_DELIVERY</option>
                          <option value="DELIVERED">DELIVERED</option>
                          <option value="CANCELLED">CANCELLED</option>
                          <option value="RETURNED">RETURNED</option>
                        </select>
                      </td>
                      <td className="py-3 px-4 text-right space-x-1 whitespace-nowrap">
                        <button
                          onClick={() => {
                            setViewingOrder(ord);
                            setAssignPartnerId(ord.assignedPartnerId || '');
                            setAssignPartnerName(ord.assignedPartnerName || '');
                            setAssignPartnerDistrict(ord.assignedPartnerDistrict || ord.deliveryAddress?.district || 'Ernakulam');
                          }}
                          className="px-2 py-1 bg-indigo-50 text-indigo-700 font-bold rounded-lg hover:bg-indigo-100 transition cursor-pointer text-[10px]"
                        >
                          Details & Assign
                        </button>

                        {ord.paymentStatus !== 'COD_COLLECTED' && (
                          <button
                            onClick={() => {
                              setCollectionModalOrder(ord);
                              setCollectAmount(ord.totalAmount);
                              setCollectorName('');
                              setCollectionNotes('');
                            }}
                            className="px-2 py-1 bg-emerald-50 text-emerald-800 font-bold rounded-lg hover:bg-emerald-100 transition cursor-pointer text-[10px]"
                          >
                            Record COD
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {hasMoreOrders && (
              <div className="flex justify-center pt-3">
                <button
                  type="button"
                  onClick={handleLoadMoreOrders}
                  disabled={loadingMoreOrders}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-bold text-slate-700 transition cursor-pointer disabled:opacity-60"
                >
                  <span>{loadingMoreOrders ? 'Loading orders...' : 'Load More Store Orders'}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: CATEGORIES */}
      {activeTab === 'categories' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <div>
              <h2 className="text-base font-black text-slate-900">Store Categories & Target Channels</h2>
              <p className="text-xs text-slate-500">Categories separated for Public Printables vs Partner Supplies</p>
            </div>
            <button
              onClick={() => {
                setEditingCategory({
                  id: `cat_${Date.now()}`,
                  name: '',
                  slug: '',
                  description: '',
                  iconName: 'Package',
                  subcategories: [],
                  order: categories.length + 1,
                  active: true,
                  storeTarget: 'PUBLIC_STORE'
                });
                setShowCategoryModal(true);
              }}
              className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Category</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {categories.map((c) => (
              <div key={c.id} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                      c.storeTarget === 'PARTNER_STORE' ? 'bg-amber-100 text-amber-900' :
                      c.storeTarget === 'BOTH' ? 'bg-purple-100 text-purple-900' :
                      'bg-indigo-100 text-indigo-900'
                    }`}>
                      {c.storeTarget === 'PARTNER_STORE' ? 'Partner Wholesale' : c.storeTarget === 'BOTH' ? 'Both Stores' : 'Public Store'}
                    </span>
                    <h3 className="font-bold text-sm text-slate-900 mt-1">{c.name}</h3>
                  </div>
                  <button
                    onClick={() => {
                      setEditingCategory(c);
                      setShowCategoryModal(true);
                    }}
                    className="p-1 text-slate-400 hover:text-indigo-600 rounded"
                  >
                    <Edit className="w-4 h-4" />
                  </button>
                </div>

                <p className="text-xs text-slate-500 line-clamp-2">{c.description}</p>

                <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-1">
                  {c.subcategories?.map((sub, idx) => (
                    <span key={idx} className="text-[10px] bg-slate-100 text-slate-700 px-2 py-0.5 rounded">
                      {sub}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 6: PARTNERS & VENDORS */}
      {activeTab === 'suppliers' && (
        <div className="space-y-4">
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-2">
            <h2 className="text-base font-black text-slate-900">Fulfilment Partners & Wholesale Vendors</h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              EaziPrints partners can be assigned customer orders for local production in Kerala, while wholesale vendors provide raw materials (copier paper, inks, blanks).
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {suppliers.map((s) => (
              <div key={s.id} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-xs">
                <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
                  <div>
                    <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                      Wholesale Supplier
                    </span>
                    <h3 className="font-bold text-sm text-slate-900 mt-1">{s.businessName}</h3>
                    <p className="text-[11px] text-slate-500">{s.city}, {s.district || s.state}</p>
                  </div>
                </div>

                <div className="space-y-1 text-xs text-slate-600">
                  <p><strong>Contact:</strong> {s.contactPerson}</p>
                  <p><strong>Phone:</strong> {s.phone}</p>
                  <p><strong>Email:</strong> {s.email}</p>
                  <p><strong>Serviceable:</strong> {s.serviceableDistricts?.join(', ') || 'All Kerala'}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 7: KERALA DISTRICTS & DELIVERY */}
      {activeTab === 'delivery' && (
        <div className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 space-y-6 shadow-xs">
          <div>
            <h2 className="text-base sm:text-lg font-black text-slate-900 flex items-center gap-2">
              <MapPin className="w-5 h-5 text-indigo-600" />
              <span>Kerala Statewide Delivery Configuration</span>
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              EaziPrints provides unified Cash on Delivery & Online logistics across all 14 official revenue districts of Kerala.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
            {KERALA_DISTRICTS.map((dist, idx) => (
              <div key={dist} className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="w-6 h-6 rounded-full bg-indigo-100 text-indigo-700 font-bold text-[11px] flex items-center justify-center">
                    {idx + 1}
                  </span>
                  <div>
                    <h4 className="font-bold text-xs text-slate-900">{dist}</h4>
                    <span className="text-[10px] text-emerald-600 font-semibold">Serviceable</span>
                  </div>
                </div>
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-slate-100 text-xs">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
              <span className="font-bold text-slate-700">Public Print Store Delivery</span>
              <p className="text-slate-500 text-[11px]">Flat ₹60 delivery fee. Free delivery on orders over ₹999.</p>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
              <span className="font-bold text-slate-700">Partner Wholesale Dispatch</span>
              <p className="text-slate-500 text-[11px]">Free warehouse transport to verified shop counters on ₹1,500+.</p>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
              <span className="font-bold text-slate-700">Payment Collection</span>
              <p className="text-slate-500 text-[11px]">Cash on Delivery (COD) supported across all 14 districts.</p>
            </div>
          </div>
        </div>
      )}

      {/* FULL PRODUCT CREATE / EDIT MODAL WITH LIVE CARD PREVIEW & AUTHENTIC PHOTOGRAPHY */}
      {showProductModal && editingProduct && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-5xl w-full p-5 sm:p-7 space-y-5 max-h-[92vh] overflow-y-auto shadow-2xl border border-slate-100">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-black text-lg text-slate-900">
                    {editingProduct.id?.startsWith('prod_') ? 'Add New Product & Price' : 'Edit Product'}
                  </h3>
                  <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                    Live Visual Builder
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Set prices, partner discounts, store visibility, authentic print photography, and delivery parameters
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowProductModal(false);
                  setEditingProduct(null);
                }}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-900 font-bold flex items-center justify-center transition cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="grid grid-cols-1 lg:grid-cols-12 gap-6 text-xs">
              {/* LEFT COLUMN: FORM CONTROLS (7 COLS) */}
              <div className="lg:col-span-7 space-y-4">
                {/* Product Title */}
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Product Title</label>
                  <input
                    type="text"
                    required
                    value={editingProduct.name || ''}
                    onChange={(e) => setEditingProduct({ ...editingProduct, name: e.target.value })}
                    placeholder="e.g. Visiting Cards — 350 GSM Matte Lamination"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
                  />
                </div>

                {/* SKU & Category */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">SKU Code</label>
                    <input
                      type="text"
                      required
                      value={editingProduct.sku || ''}
                      onChange={(e) => setEditingProduct({ ...editingProduct, sku: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Category</label>
                    <select
                      value={editingProduct.categoryId || categories[0]?.id || ''}
                      onChange={(e) => {
                        const newCatId = e.target.value;
                        const catObj = categories.find(c => c.id === newCatId);
                        const autoPreset = getPresetForCategory(newCatId);
                        setEditingProduct({ 
                          ...editingProduct, 
                          categoryId: newCatId,
                          categoryName: catObj?.name || editingProduct.categoryName,
                          images: editingProduct.images && editingProduct.images.length > 0 ? editingProduct.images : [autoPreset]
                        });
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-medium"
                    >
                      {categories.map(c => (
                        <option key={c.id} value={c.id}>{c.name} ({c.storeTarget || 'Both'})</option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* STORE VISIBILITY SELECTOR */}
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2">
                  <label className="font-bold text-slate-800 block">
                    Store Visibility Control (Public vs Partner)
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: 'PUBLIC_STORE', label: 'Public Store Only' },
                      { id: 'PARTNER_STORE', label: 'Partner Store Only' },
                      { id: 'BOTH', label: 'Both Stores' },
                    ].map((vis) => (
                      <label
                        key={vis.id}
                        className={`p-2.5 rounded-xl border flex items-center justify-center gap-1.5 cursor-pointer font-bold transition text-center ${
                          editingProduct.visibility === vis.id
                            ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <input
                          type="radio"
                          name="visibility"
                          value={vis.id}
                          checked={editingProduct.visibility === vis.id}
                          onChange={(e) => setEditingProduct({ ...editingProduct, visibility: e.target.value as StoreVisibility })}
                          className="sr-only"
                        />
                        <span>{vis.label}</span>
                      </label>
                    ))}
                  </div>
                </div>

                {/* 3-TIER PRICING SYSTEM: ACTUAL PRICE (MRP), MONEY I NEED (SELLING PRICE), PARTNER PRICE */}
                <div className="border border-indigo-200 bg-gradient-to-br from-indigo-50/70 via-white to-indigo-50/40 rounded-3xl p-5 space-y-4 shadow-xs">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-indigo-100 pb-3">
                    <div>
                      <h4 className="font-extrabold text-sm text-indigo-950 flex items-center gap-2">
                        <DollarSign className="w-4 h-4 text-indigo-600" />
                        <span>3-Tier Pricing System (Flipkart-Style MRP & Discounts)</span>
                      </h4>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Set the reference MRP, your actual selling price, and exclusive wholesale rate for verified partners.
                      </p>
                    </div>

                    {/* Live Flipkart-style Discount Pill */}
                    {Number(editingProduct.actualPrice || 0) > Number(editingProduct.publicPrice || editingProduct.price || 0) && (
                      <span className="text-xs font-black px-3 py-1 rounded-xl bg-emerald-600 text-white shadow-xs self-start sm:self-auto flex items-center gap-1.5">
                        <span>{Math.round(((Number(editingProduct.actualPrice || 0) - Number(editingProduct.publicPrice || editingProduct.price || 0)) / Number(editingProduct.actualPrice || 1)) * 100)}% OFF</span>
                        <span className="text-emerald-200 font-normal">• Save ₹{Number(editingProduct.actualPrice || 0) - Number(editingProduct.publicPrice || editingProduct.price || 0)}</span>
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                    {/* PRICE 1: ACTUAL PRICE (MRP) */}
                    <div className="bg-white p-3.5 rounded-2xl border-2 border-slate-200 hover:border-slate-300 transition space-y-1.5 shadow-2xs">
                      <div className="flex items-center justify-between">
                        <label className="font-bold text-slate-800 text-xs flex items-center gap-1">
                          <span className="w-4 h-4 rounded-full bg-slate-200 text-slate-700 text-[10px] font-black flex items-center justify-center">1</span>
                          <span>1. Actual Price (MRP)</span>
                        </label>
                        {Number(editingProduct.actualPrice || 0) > 0 && (
                          <span className="text-[10px] font-bold text-slate-400 font-mono line-through">
                            ₹{editingProduct.actualPrice}
                          </span>
                        )}
                      </div>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 font-bold text-slate-400 text-xs">₹</span>
                        <input
                          type="number"
                          min={0}
                          value={editingProduct.actualPrice || ''}
                          onChange={(e) => setEditingProduct({
                            ...editingProduct,
                            actualPrice: Number(e.target.value),
                            originalPrice: Number(e.target.value),
                            mrp: Number(e.target.value)
                          })}
                          placeholder="e.g. 2999"
                          className="w-full pl-7 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50/50 font-black text-slate-900 text-sm focus:bg-white focus:ring-2 focus:ring-indigo-500/20"
                        />
                      </div>
                      <p className="text-[10px] text-slate-500 leading-tight">
                        Higher amount bigger than what you ask. Shown crossed-out (<span className="line-through font-semibold text-slate-700">~~₹2,999~~</span>) like Flipkart to highlight the discount.
                      </p>
                    </div>

                    {/* PRICE 2: MONEY I NEED (SELLING PRICE) */}
                    <div className="bg-white p-3.5 rounded-2xl border-2 border-indigo-500 ring-2 ring-indigo-500/10 space-y-1.5 shadow-2xs">
                      <div className="flex items-center justify-between">
                        <label className="font-bold text-indigo-950 text-xs flex items-center gap-1">
                          <span className="w-4 h-4 rounded-full bg-indigo-600 text-white text-[10px] font-black flex items-center justify-center">2</span>
                          <span>2. Money I Need (Selling Price) <span className="text-rose-600">*</span></span>
                        </label>
                        <span className="text-[10px] font-black text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded">
                          Offer Price
                        </span>
                      </div>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 font-bold text-indigo-700 text-xs">₹</span>
                        <input
                          type="number"
                          required
                          min={0}
                          value={editingProduct.publicPrice || editingProduct.price || ''}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setEditingProduct({
                              ...editingProduct,
                              publicPrice: val,
                              price: val
                            });
                          }}
                          placeholder="e.g. 1999"
                          className="w-full pl-7 pr-3 py-2 rounded-xl border border-indigo-300 bg-white font-black text-indigo-950 text-sm focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                      <p className="text-[10px] text-slate-500 leading-tight">
                        The actual price charged to store customers. Displayed prominently in bold text (e.g. <span className="font-bold text-indigo-600">₹1,999</span>).
                      </p>
                    </div>

                    {/* PRICE 3: PARTNER PRICE */}
                    <div className="bg-white p-3.5 rounded-2xl border-2 border-amber-300 hover:border-amber-400 transition space-y-1.5 shadow-2xs">
                      <div className="flex items-center justify-between">
                        <label className="font-bold text-amber-950 text-xs flex items-center gap-1">
                          <span className="w-4 h-4 rounded-full bg-amber-500 text-white text-[10px] font-black flex items-center justify-center">3</span>
                          <span>3. Partner Price (Wholesale)</span>
                        </label>
                        <span className="text-[10px] font-bold text-amber-800 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                          Shops Only
                        </span>
                      </div>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 font-bold text-amber-700 text-xs">₹</span>
                        <input
                          type="number"
                          min={0}
                          value={editingProduct.partnerPrice || ''}
                          onChange={(e) => {
                            const partnerVal = Number(e.target.value);
                            const pub = Number(editingProduct.publicPrice || editingProduct.price || 0);
                            setEditingProduct({
                              ...editingProduct,
                              partnerPrice: partnerVal,
                              partnerDiscountType: 'fixed',
                              partnerDiscountValue: Math.max(0, pub - partnerVal),
                              partnerPriceEnabled: true
                            });
                          }}
                          placeholder="e.g. 1499"
                          className="w-full pl-7 pr-3 py-2 rounded-xl border border-amber-200 bg-white font-black text-amber-950 text-sm focus:ring-2 focus:ring-amber-500"
                        />
                      </div>
                      <p className="text-[10px] text-slate-500 leading-tight">
                        Exclusive B2B rate for verified Kerala print shops (e.g. <span className="font-bold text-amber-600">₹1,499</span>). Only visible to partners.
                      </p>
                    </div>
                  </div>

                  {/* Summary Comparison Calculation */}
                  <div className="p-3 bg-white rounded-2xl border border-indigo-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-3">
                      <span className="text-slate-500">Retail Customer View:</span>
                      <div className="flex items-baseline gap-1.5 font-bold">
                        <span className="text-slate-900 text-sm font-black">₹{editingProduct.publicPrice || editingProduct.price || 0}</span>
                        {Number(editingProduct.actualPrice || 0) > Number(editingProduct.publicPrice || editingProduct.price || 0) && (
                          <>
                            <span className="text-slate-400 line-through text-xs font-mono">₹{editingProduct.actualPrice}</span>
                            <span className="text-emerald-700 bg-emerald-50 px-1.5 py-0.2 rounded text-[10px] font-black border border-emerald-200">
                              {Math.round(((Number(editingProduct.actualPrice || 0) - Number(editingProduct.publicPrice || editingProduct.price || 0)) / Number(editingProduct.actualPrice || 1)) * 100)}% OFF
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    {Number(editingProduct.partnerPrice || 0) > 0 && Number(editingProduct.partnerPrice || 0) < Number(editingProduct.publicPrice || editingProduct.price || 0) && (
                      <div className="flex items-center gap-2">
                        <span className="text-amber-800 font-medium">Partner Saves:</span>
                        <span className="text-amber-700 font-black bg-amber-50 px-2 py-0.5 rounded border border-amber-200 text-xs">
                          Extra ₹{Number(editingProduct.publicPrice || editingProduct.price || 0) - Number(editingProduct.partnerPrice || 0)} Off
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Unit of sale & MOQ */}
                  <div className="grid grid-cols-2 gap-3 pt-1 border-t border-indigo-100/70 text-xs">
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Unit of Sale</label>
                      <input
                        type="text"
                        required
                        value={editingProduct.unit || 'per piece'}
                        onChange={(e) => setEditingProduct({ ...editingProduct, unit: e.target.value })}
                        placeholder="e.g. per 100 cards, per ream, per piece"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-medium"
                      />
                    </div>

                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Min Order Qty (MOQ)</label>
                      <input
                        type="number"
                        min={1}
                        value={editingProduct.moq || 1}
                        onChange={(e) => setEditingProduct({ ...editingProduct, moq: Number(e.target.value) })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-medium"
                      />
                    </div>
                  </div>
                </div>

                {/* Stock & Supplier */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Available Stock Units</label>
                    <input
                      type="number"
                      min={0}
                      value={editingProduct.stock || 0}
                      onChange={(e) => setEditingProduct({ ...editingProduct, stock: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold"
                    />
                  </div>

                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Supplier / Vendor</label>
                    <select
                      value={editingProduct.supplierId || suppliers[0]?.id || ''}
                      onChange={(e) => setEditingProduct({ ...editingProduct, supplierId: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                    >
                      {suppliers.map(s => (
                        <option key={s.id} value={s.id}>{s.businessName}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Fulfilment Partner Assignment */}
                <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200 space-y-2">
                  <label className="font-bold text-slate-800 block">Default Assigned Fulfilment Shop (Optional)</label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={editingProduct.assignedPartnerName || ''}
                      onChange={(e) => setEditingProduct({ ...editingProduct, assignedPartnerName: e.target.value })}
                      placeholder="Partner Print Shop Name (e.g. Ernakulam Print Point)"
                      className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs"
                    />
                    <select
                      value={editingProduct.assignedPartnerDistrict || 'Ernakulam'}
                      onChange={(e) => setEditingProduct({ ...editingProduct, assignedPartnerDistrict: e.target.value })}
                      className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs"
                    >
                      {KERALA_DISTRICTS.map(d => (
                        <option key={d} value={d}>{d}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* PRODUCT PHOTOGRAPHY: UPLOAD FILE OR PICK AUTHENTIC PRINT PRESET */}
                <ProductImageUploader
                  images={editingProduct.images || []}
                  onImagesChange={(images) => setEditingProduct({ ...editingProduct, images })}
                  productName={editingProduct.name}
                  categoryId={editingProduct.categoryId}
                />

                {/* Description */}
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Product Description</label>
                  <textarea
                    rows={2}
                    value={editingProduct.description || ''}
                    onChange={(e) => setEditingProduct({ ...editingProduct, description: e.target.value })}
                    placeholder="Specify materials, paper weight, GSM, lamination finish, turnaround, etc."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs resize-none"
                  />
                </div>
              </div>

              {/* RIGHT COLUMN: STICKY LIVE PREVIEW CARD (5 COLS) */}
              <div className="lg:col-span-5 space-y-4">
                <div className="sticky top-2 space-y-4">
                  <LiveProductPreviewCard product={editingProduct} />

                  {/* Modal Action Buttons */}
                  <div className="flex gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowProductModal(false);
                        setEditingProduct(null);
                      }}
                      className="flex-1 py-3 rounded-2xl border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold cursor-pointer transition text-center shadow-xs"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="flex-1 py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer shadow-md transition text-center flex items-center justify-center gap-1.5"
                    >
                      <Check className="w-4 h-4" />
                      <span>Save Product & Price</span>
                    </button>
                  </div>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ORDER FULFILMENT & DETAILS MODAL */}
      {viewingOrder && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-6 sm:p-8 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="text-[10px] font-mono font-black text-indigo-600 uppercase">
                  #{viewingOrder.orderNumber}
                </span>
                <h3 className="font-black text-base text-slate-900">Order Fulfilment & Production Inspector</h3>
              </div>
              <button onClick={() => setViewingOrder(null)} className="text-slate-400 hover:text-slate-600 font-bold">
                ✕
              </button>
            </div>

            <div className="space-y-4 text-xs">
              {/* Fulfilment Assignment Box */}
              <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 font-bold text-emerald-950">
                    <Building2 className="w-4 h-4 text-emerald-600" />
                    <span>Fulfilment Network Assignment</span>
                  </div>
                  {viewingOrder.assignedPartnerName && (
                    <span className="text-[10px] bg-emerald-600 text-white font-black px-2 py-0.5 rounded-full">
                      Assigned
                    </span>
                  )}
                </div>

                <p className="text-[11px] text-emerald-800 leading-relaxed">
                  Route production and dispatch of this print job to a verified EaziPrints Kerala partner shop.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] font-bold text-slate-600 block mb-0.5">Partner Print Shop Name</label>
                    <input
                      type="text"
                      value={assignPartnerName}
                      onChange={(e) => setAssignPartnerName(e.target.value)}
                      placeholder="e.g. Cochin Print Point & Graphics"
                      className="w-full px-3 py-1.5 rounded-xl border border-emerald-300 bg-white text-xs font-semibold"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-slate-600 block mb-0.5">Kerala District</label>
                    <select
                      value={assignPartnerDistrict}
                      onChange={(e) => setAssignPartnerDistrict(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-xl border border-emerald-300 bg-white text-xs font-semibold"
                    >
                      {KERALA_DISTRICTS.map(d => (
                        <option key={d} value={d}>{d}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleAssignFulfilment(viewingOrder.id)}
                  className="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs transition cursor-pointer shadow-xs"
                >
                  Save Partner Assignment
                </button>
              </div>

              {/* Order Items & Uploaded Customization Files */}
              <div className="space-y-3">
                <h4 className="font-bold text-slate-900">Ordered Items & Customer Uploaded Artwork</h4>
                {viewingOrder.items?.map((item, idx) => (
                  <div key={idx} className="bg-slate-50 rounded-2xl p-3 border border-slate-200 space-y-2">
                    <div className="flex justify-between items-start font-bold">
                      <span>{item.quantity}x {item.name}</span>
                      <span className="font-mono">₹{item.subtotal}</span>
                    </div>

                    {/* Customization Details */}
                    {item.customizationData && Object.keys(item.customizationData).length > 0 && (
                      <div className="bg-white p-3 rounded-xl border border-slate-200 text-xs space-y-2 shadow-2xs">
                        <span className="font-bold text-slate-800 block border-b border-slate-100 pb-1">
                          Customization & Customer Needs Details:
                        </span>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {Object.entries(item.customizationData).map(([k, v]) => (
                            <div key={k} className="p-1.5 bg-slate-50 rounded-lg">
                              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wide block">{k.replace(/_/g, ' ')}:</span>
                              <span className="font-bold text-slate-900 text-xs break-words">{String(v)}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Uploaded Files */}
                    {item.customizationFiles && item.customizationFiles.length > 0 && (
                      <div className="space-y-2 pt-1">
                        <span className="font-bold text-slate-800 block text-xs">Attached Design / Photo Artwork:</span>
                        {item.customizationFiles.map((file, fIdx) => (
                          <div key={fIdx} className="p-3 bg-white rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
                            <div className="flex items-center gap-3 truncate">
                              {file.fileType?.startsWith('image/') || file.fileName?.match(/\.(jpg|jpeg|png|webp)$/i) ? (
                                <img src={file.fileUrl} alt="Artwork" className="w-14 h-14 object-cover rounded-lg border border-slate-200 shrink-0 shadow-xs" />
                              ) : (
                                <div className="w-12 h-12 bg-indigo-50 text-indigo-600 rounded-lg flex items-center justify-center shrink-0">
                                  <FileText className="w-6 h-6" />
                                </div>
                              )}
                              <div className="truncate">
                                <span className="truncate text-slate-900 font-bold block text-xs">{file.fileName}</span>
                                <span className="text-[10px] text-slate-500 block">
                                  {file.fileType || 'File'} • {Math.round((file.fileSize || 0) / 1024)} KB
                                </span>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <a
                                href={file.fileUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-lg transition text-xs"
                              >
                                View File
                              </a>
                              <a
                                href={file.fileUrl}
                                download={file.fileName}
                                target="_blank"
                                rel="noreferrer"
                                className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg transition text-xs shadow-xs"
                              >
                                Download
                              </a>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Delivery Address Details */}
              <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200 space-y-1">
                <span className="font-bold text-slate-800 block">Delivery Address (Kerala):</span>
                <p className="text-slate-700 font-semibold">
                  {viewingOrder.deliveryAddress?.contactName} • 📞 {viewingOrder.deliveryAddress?.phone}
                  {(viewingOrder.deliveryAddress?.email || viewingOrder.customerEmail) && (
                    <span className="text-indigo-600 ml-2">✉️ {viewingOrder.deliveryAddress?.email || viewingOrder.customerEmail}</span>
                  )}
                </p>
                <p className="text-slate-500">{viewingOrder.deliveryAddress?.address}, {viewingOrder.deliveryAddress?.locality}, {viewingOrder.deliveryAddress?.district}, Kerala - {viewingOrder.deliveryAddress?.pinCode}</p>
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  onClick={() => setViewingOrder(null)}
                  className="px-5 py-2 bg-slate-900 text-white font-bold rounded-xl text-xs"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* RECORD COD PAYMENT MODAL */}
      {collectionModalOrder && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-black text-sm text-slate-900">Record Cash on Delivery Collection</h3>
              <button onClick={() => setCollectionModalOrder(null)} className="text-slate-400 hover:text-slate-600 font-bold">
                ✕
              </button>
            </div>

            <form onSubmit={handleRecordCOD} className="space-y-3 text-xs">
              <p className="text-slate-600">
                Confirm receipt of cash for order <strong>#{collectionModalOrder.orderNumber}</strong>.
              </p>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Cash Collected Amount (₹)</label>
                <input
                  type="number"
                  required
                  value={collectAmount}
                  onChange={(e) => setCollectAmount(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-bold font-mono"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Collecting Agent / Driver Name</label>
                <input
                  type="text"
                  required
                  value={collectorName}
                  onChange={(e) => setCollectorName(e.target.value)}
                  placeholder="e.g. Ramesh K. (Courier Agent)"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={collectionNotes}
                  onChange={(e) => setCollectionNotes(e.target.value)}
                  placeholder="Cash verified upon handover..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 resize-none"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCollectionModalOrder(null)}
                  className="flex-1 py-2 rounded-xl border border-slate-200 font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                >
                  Confirm Cash Receipt
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
