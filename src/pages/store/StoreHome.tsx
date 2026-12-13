import React, { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Search, SlidersHorizontal, ArrowUpDown, TrendingUp,
  Clock, Package, RefreshCw, X, ChevronRight, CheckCircle2, AlertCircle,
  ShoppingBag, Plus, MapPin, Truck, ShieldCheck, Heart, Camera, CreditCard, Shirt, Utensils, Printer
} from 'lucide-react';
import { User } from 'firebase/auth';
import { StoreHeader } from '../../components/store/StoreHeader';
import { ProductCard } from '../../components/store/ProductCard';
import { StoreProduct, StoreCategory, KERALA_DISTRICTS } from '../../types/store';
import { storeService } from '../../services/storeService';
import { checkPartnerStatus } from '../../utils/partner';

export function StoreHome({ user }: { user: User | null }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialCategory = searchParams.get('category') || 'all';

  const [products, setProducts] = useState<StoreProduct[]>([]);
  const [categories, setCategories] = useState<StoreCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [isPartner, setIsPartner] = useState(false);

  // Filters & Sorting state
  const [selectedCategory, setSelectedCategory] = useState<string>(initialCategory);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortBy, setSortBy] = useState<'popularity' | 'price-asc' | 'price-desc' | 'newest'>('popularity');
  const [inStockOnly, setInStockOnly] = useState<boolean>(false);
  const [selectedDistrict, setSelectedDistrict] = useState<string>(() => {
    return localStorage.getItem('eaziprints_kerala_district') || localStorage.getItem('printhub_kerala_district') || 'All Kerala';
  });

  useEffect(() => {
    checkPartnerStatus(user).then(res => setIsPartner(res.isPartner));
  }, [user]);

  useEffect(() => {
    loadCatalog();
  }, [selectedDistrict, isPartner]);

  useEffect(() => {
    const cat = searchParams.get('category');
    if (cat) {
      setSelectedCategory(cat);
    }
  }, [searchParams]);

  useEffect(() => {
    const handleDistrict = (e: any) => {
      setSelectedDistrict(e.detail || 'All Kerala');
    };
    window.addEventListener('kerala-district-changed', handleDistrict);
    return () => window.removeEventListener('kerala-district-changed', handleDistrict);
  }, []);

  const loadCatalog = async () => {
    setLoading(true);
    try {
      const [cats, prods] = await Promise.all([
        storeService.getCategories('PUBLIC_STORE'),
        storeService.getProducts({
          storeType: 'PUBLIC_STORE',
          district: selectedDistrict,
          isPartner
        })
      ]);
      setCategories(cats);
      setProducts(prods);
    } catch (err) {
      console.error('Failed to load store catalog:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleCategorySelect = (catId: string) => {
    setSelectedCategory(catId);
    if (catId === 'all') {
      searchParams.delete('category');
    } else {
      searchParams.set('category', catId);
    }
    setSearchParams(searchParams);
  };

  // Filtered and sorted products for display
  const filteredProducts = products.filter(p => {
    // In public store: only show items for public, never uploaded image items or raw supplies
    const isPublic = (p.visibility === 'PUBLIC_STORE' || p.visibility === 'BOTH' || p.isPublicPrintable) && !p.isPartnerSupply;
    if (!isPublic) return false;

    if ((p as any).isUploadedImageItem || (p as any).isUserUploaded || p.id.startsWith('uploaded-')) {
      return false;
    }
    if (p.images && p.images.some(img => typeof img === 'string' && (img.startsWith('data:image') || img.startsWith('blob:')))) {
      return false;
    }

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
        p.description.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.categoryName.toLowerCase().includes(q)
      );
    }
    return true;
  }).sort((a, b) => {
    switch (sortBy) {
      case 'price-asc':
        return a.price - b.price;
      case 'price-desc':
        return b.price - a.price;
      case 'newest':
        return (b.createdAt || 0) - (a.createdAt || 0);
      case 'popularity':
      default:
        return (b.salesCount || 0) - (a.salesCount || 0);
    }
  });

  const featuredProducts = products.filter(p => p.featured && p.active).slice(0, 4);

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-16">
      {/* Store Navigation & Top Header */}
      <StoreHeader user={user} />

      {/* Hero Banner with Kerala Marketplace Highlights */}
      <div className="relative rounded-3xl overflow-hidden bg-gradient-to-br from-indigo-950 via-slate-900 to-indigo-900 text-white p-6 sm:p-10 shadow-xl border border-indigo-800/40">
        <div className="relative z-10 max-w-2xl space-y-4">
          <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight leading-tight">
            Order Custom Visiting Cards, Photos, T-Shirts & Menus Online
          </h1>

          <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
            Order premium business cards, official passport photos, custom ceramic mugs, team t-shirts, 
            restaurant menus, and marketing banners delivered across all 14 Kerala districts.
            <strong className="text-white font-bold ml-1">Pay Online (UPI, GPay, PhonePe, Cards)</strong> directly with door delivery!
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <a
              href="#catalog-section"
              className="bg-white text-indigo-900 font-bold px-5 py-2.5 rounded-xl text-xs sm:text-sm hover:bg-slate-100 transition shadow-sm active:scale-95 cursor-pointer"
            >
              Browse Printables Catalog
            </a>
            <Link
              to="/store/categories"
              className="bg-indigo-800/60 hover:bg-indigo-800 text-white font-semibold px-4 py-2.5 rounded-xl text-xs sm:text-sm transition border border-indigo-700/60"
            >
              View All Categories
            </Link>
            {isPartner && (
              <Link
                to="/dashboard/partner-store"
                className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-4 py-2.5 rounded-xl text-xs sm:text-sm transition flex items-center gap-1.5 shadow-sm active:scale-95"
              >
                <span>Partner Wholesale Store →</span>
              </Link>
            )}
          </div>
        </div>

        {/* Feature Highlights Bar */}
        <div className="relative z-10 mt-6 pt-4 border-t border-white/10 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs text-slate-300">
          <div className="flex items-center gap-2">
            <Truck className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="font-bold text-emerald-300">Free Delivery on ₹999+</span>
          </div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-indigo-300 shrink-0" />
            <span>All 14 Kerala Districts</span>
          </div>
          <div className="flex items-center gap-2">
            <Printer className="w-4 h-4 text-slate-300 shrink-0" />
            <span>High Quality Printing</span>
          </div>
          <div className="flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-sky-300 shrink-0" />
            <span>Online UPI, Cards & COD</span>
          </div>
        </div>

        {/* Decorative Graphic Background */}
        <div className="absolute right-0 bottom-0 top-0 w-1/3 opacity-10 pointer-events-none hidden md:flex items-center justify-center">
          <ShoppingBag className="w-96 h-96 -mr-16 text-white" />
        </div>
      </div>

      {/* Popular Kerala Print Categories Grid */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
              Popular Printables Categories
            </h2>
            <p className="text-xs text-slate-500">Pick a category to customize and order online</p>
          </div>
          <Link
            to="/store/categories"
            className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 flex items-center gap-1"
          >
            <span>All Categories</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
          {[
            { id: 'cards-stationery', name: 'Visiting Cards', icon: CreditCard, color: 'text-blue-600 bg-blue-50' },
            { id: 'photos-portraits', name: 'Passport Photos', icon: Camera, color: 'text-emerald-600 bg-emerald-50' },
            { id: 'apparel-gifts', name: 'T-Shirts & Mugs', icon: Shirt, color: 'text-amber-600 bg-amber-50' },
            { id: 'hospitality-menus', name: 'Restaurant Menus', icon: Utensils, color: 'text-rose-600 bg-rose-50' },
            { id: 'marketing-promotions', name: 'Banners & Flyers', icon: Printer, color: 'text-slate-700 bg-slate-100' },
            { id: 'id-pvc', name: 'PVC ID Cards', icon: ShieldCheck, color: 'text-cyan-600 bg-cyan-50' },
            { id: 'invitations-events', name: 'Wedding Cards', icon: Heart, color: 'text-pink-600 bg-pink-50' },
            { id: 'books-catalogues', name: 'Booklets', icon: Package, color: 'text-indigo-600 bg-indigo-50' },
          ].map((cat) => {
            const Icon = cat.icon;
            const isSelected = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                onClick={() => handleCategorySelect(cat.id)}
                className={`p-3.5 rounded-2xl border text-center transition flex flex-col items-center gap-2 cursor-pointer group active:scale-95 ${
                  isSelected 
                    ? 'border-indigo-600 bg-indigo-50/70 shadow-xs ring-2 ring-indigo-600/20' 
                    : 'border-slate-200/80 bg-white hover:border-indigo-300 hover:shadow-xs'
                }`}
              >
                <div className={`w-10 h-10 rounded-xl ${cat.color} flex items-center justify-center transition-transform group-hover:scale-110 shadow-xs`}>
                  <Icon className="w-5 h-5" />
                </div>
                <span className="text-xs font-bold text-slate-800 line-clamp-1">{cat.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Featured Products Showcase */}
      {featuredProducts.length > 0 && selectedCategory === 'all' && !searchQuery && (
        <div className="space-y-4 pt-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h2 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
                Featured Printables &amp; Top Sellers
              </h2>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
            {featuredProducts.map(p => (
              <ProductCard key={p.id} product={p} isPartner={isPartner} storeType="PUBLIC_STORE" />
            ))}
          </div>
        </div>
      )}

      {/* MAIN CATALOG SECTION */}
      <div id="catalog-section" className="space-y-5 pt-4">
        {/* Controls: Search, Category Bar & Sort */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-xs space-y-3">
          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
            {/* Search Input */}
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search visiting cards, passport photos, t-shirts, mugs, menus..."
                className="w-full pl-10 pr-9 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 bg-slate-50/50"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Sorting & In-Stock filter */}
            <div className="flex items-center gap-2.5">
              <label className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={inStockOnly}
                  onChange={(e) => setInStockOnly(e.target.checked)}
                  className="rounded text-indigo-600 focus:ring-indigo-500 w-3.5 h-3.5"
                />
                <span className="font-medium">In Stock Only</span>
              </label>

              <div className="h-4 w-px bg-slate-200" />

              <div className="flex items-center gap-1.5 text-xs">
                <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
                <select
                  value={sortBy}
                  onChange={(e: any) => setSortBy(e.target.value)}
                  className="bg-transparent font-semibold text-slate-700 focus:outline-none cursor-pointer text-xs"
                >
                  <option value="popularity">Most Popular</option>
                  <option value="price-asc">Price: Low to High</option>
                  <option value="price-desc">Price: High to Low</option>
                  <option value="newest">Newly Added</option>
                </select>
              </div>
            </div>
          </div>

          {/* Quick Category Chips */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 pt-1 scrollbar-none text-xs">
            <button
              onClick={() => handleCategorySelect('all')}
              className={`px-3 py-1.5 rounded-xl font-bold transition whitespace-nowrap cursor-pointer ${
                selectedCategory === 'all'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              All Printables ({products.length})
            </button>
            {categories.map(cat => (
              <button
                key={cat.id}
                onClick={() => handleCategorySelect(cat.id)}
                className={`px-3 py-1.5 rounded-xl font-medium transition whitespace-nowrap cursor-pointer ${
                  selectedCategory === cat.id
                    ? 'bg-indigo-600 text-white font-bold shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>
        </div>

        {/* Product Grid */}
        {loading ? (
          <div className="min-h-[300px] flex items-center justify-center">
            <div className="flex flex-col items-center gap-3">
              <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
              <span className="text-xs font-bold text-slate-500">Loading Kerala Printables Catalog...</span>
            </div>
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="bg-white rounded-3xl border border-slate-200/90 p-12 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto">
              <ShoppingBag className="w-6 h-6" />
            </div>
            <h3 className="font-bold text-base text-slate-900">No print products match your filter</h3>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              Try choosing another category or clearing your search term to see all available printable items.
            </p>
            <button
              onClick={() => {
                setSelectedCategory('all');
                setSearchQuery('');
                setInStockOnly(false);
              }}
              className="px-4 py-2 rounded-xl bg-indigo-600 text-white font-bold text-xs hover:bg-indigo-700 transition cursor-pointer"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
            {filteredProducts.map(p => (
              <ProductCard key={p.id} product={p} isPartner={isPartner} storeType="PUBLIC_STORE" />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
