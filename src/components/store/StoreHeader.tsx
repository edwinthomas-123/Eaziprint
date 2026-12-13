import React, { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { 
  ShoppingBag, ShoppingCart, Truck, ArrowRight
} from 'lucide-react';
import { User } from 'firebase/auth';
import { storeService } from '../../services/storeService';
import { checkPartnerStatus } from '../../utils/partner';

export function StoreHeader({ user }: { user: User | null }) {
  const location = useLocation();
  const [cartCount, setCartCount] = useState(0);
  const [isPartner, setIsPartner] = useState(false);

  useEffect(() => {
    const updateCount = () => {
      const { itemCount } = storeService.getCartTotals('PUBLIC_STORE');
      setCartCount(itemCount);
    };
    updateCount();

    const handleCartEvent = () => updateCount();
    window.addEventListener('store-cart-updated', handleCartEvent);
    return () => window.removeEventListener('store-cart-updated', handleCartEvent);
  }, []);

  useEffect(() => {
    checkPartnerStatus(user).then(res => setIsPartner(res.isPartner));
  }, [user]);

  const navLinks = [
    { label: 'Public Store', shortLabel: 'Store', path: '/store' },
    { label: 'Categories', shortLabel: 'Categories', path: '/store/categories' },
    { label: 'My Orders', shortLabel: 'Orders', path: '/store/my-orders' },
  ];

  return (
    <div className="mb-6 space-y-3">

      {/* Partner Notice Bar if logged in as Partner */}
      {isPartner && (
        <div className="bg-gradient-to-r from-amber-500/15 via-indigo-500/10 to-amber-500/15 border border-amber-300/40 rounded-2xl p-3 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-950">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-lg bg-amber-500 text-white flex items-center justify-center font-bold text-xs shadow-xs">
              ★
            </span>
            <div>
              <p className="font-bold">
                You are recognized as a verified EaziPrints Print Partner!
              </p>
              <p className="text-[11px] text-slate-600">
                Eligible public products show your exclusive Partner Discount. For wholesale copier paper, inks, and blanks:
              </p>
            </div>
          </div>
          <Link
            to="/dashboard/partner-store"
            className="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-black text-xs transition flex items-center gap-1 shadow-sm active:scale-95"
          >
            <span>Open Partner Supply Store</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      )}

      {/* Store Navigation Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-3 sm:p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link to="/store" className="flex items-center gap-2.5 text-slate-900 group">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 to-indigo-700 text-white flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
              <ShoppingBag className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-extrabold text-base tracking-tight text-slate-900">EaziPrints Store</span>
                <span className="text-[10px] font-black uppercase tracking-wider bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded-full border border-indigo-200">
                  Public Printables
                </span>
                <span className="inline-flex sm:hidden items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                  <Truck className="w-3 h-3 text-emerald-600" />
                  <span>Free Delivery on ₹999+</span>
                </span>
              </div>
              <p className="text-[11px] text-slate-500">Custom business cards, photos, t-shirts, mugs & printables</p>
            </div>
          </Link>
        </div>

        {/* Links, Free Delivery Badge & Cart */}
        <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
          <nav className="flex items-center gap-1 text-xs font-semibold">
            {navLinks.map((link) => {
              const isActive = location.pathname === link.path;
              return (
                <Link
                  key={link.path}
                  to={link.path}
                  className={`px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-lg sm:rounded-xl transition text-xs ${
                    isActive
                      ? 'bg-slate-900 text-white shadow-xs font-bold'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  <span className="hidden sm:inline">{link.label}</span>
                  <span className="sm:hidden">{link.shortLabel}</span>
                </Link>
              );
            })}
          </nav>

          {/* Free Delivery on ₹999+ Highlight */}
          <div className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold shadow-2xs">
            <Truck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>Free Delivery on ₹999+</span>
          </div>

          <div className="h-5 w-px bg-slate-200 hidden sm:block" />

          {/* Cart Button */}
          <Link
            to="/store/cart"
            className="relative px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs transition flex items-center gap-1.5 shadow-sm shadow-indigo-600/20 active:scale-95"
          >
            <ShoppingCart className="w-4 h-4" />
            <span className="hidden sm:inline">Cart</span>
            {cartCount > 0 && (
              <span className="bg-amber-400 text-slate-950 font-black text-[10px] px-1.5 py-0.2 rounded-full shadow-xs">
                {cartCount}
              </span>
            )}
          </Link>
        </div>
      </div>
    </div>
  );
}
