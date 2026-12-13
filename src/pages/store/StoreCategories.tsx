import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { 
  FileText, Printer, Layers, BookOpen, Coffee, Shirt, CreditCard, 
  Image, Paperclip, Package, Laptop, Wrench, ChevronRight, ArrowRight, Sparkles 
} from 'lucide-react';
import { User } from 'firebase/auth';
import { StoreHeader } from '../../components/store/StoreHeader';
import { StoreCategory, StoreProduct } from '../../types/store';
import { storeService } from '../../services/storeService';

const ICON_MAP: Record<string, any> = {
  FileText,
  Printer,
  Layers,
  BookOpen,
  Coffee,
  Shirt,
  CreditCard,
  Image,
  Paperclip,
  Package,
  Laptop,
  Wrench,
};

export function StoreCategories({ user }: { user: User | null }) {
  const [categories, setCategories] = useState<StoreCategory[]>([]);
  const [products, setProducts] = useState<StoreProduct[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadData() {
      try {
        const [cats, prods] = await Promise.all([
          storeService.getCategories(),
          storeService.getProducts()
        ]);
        setCategories(cats);
        setProducts(prods);
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, []);

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      <StoreHeader user={user} />

      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-slate-200/80 pb-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
            Print Shop Supply Categories
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Standard B2B categories covering raw materials, consumables, and commercial finishing supplies.
          </p>
        </div>
        <Link
          to="/store"
          className="text-xs font-bold text-indigo-600 hover:text-indigo-700 bg-indigo-50 px-3.5 py-1.5 rounded-xl border border-indigo-100 flex items-center gap-1.5 transition"
        >
          <span>View All Products</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 animate-pulse">
              <div className="w-12 h-12 bg-slate-200 rounded-xl" />
              <div className="h-5 bg-slate-200 rounded-md w-1/2" />
              <div className="h-4 bg-slate-200 rounded-md w-full" />
              <div className="h-4 bg-slate-200 rounded-md w-3/4" />
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {categories.map((cat) => {
            const IconComponent = ICON_MAP[cat.iconName] || Package;
            const categoryProducts = products.filter(p => p.categoryId === cat.id && p.active);
            const count = categoryProducts.length;

            return (
              <div
                key={cat.id}
                className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs hover:border-indigo-300 hover:shadow-md transition-all flex flex-col justify-between group"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="w-12 h-12 rounded-xl bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center group-hover:scale-110 group-hover:bg-indigo-600 group-hover:text-white transition-all">
                      <IconComponent className="w-6 h-6" />
                    </div>
                    <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                      {count} {count === 1 ? 'item' : 'items'}
                    </span>
                  </div>

                  <div>
                    <h2 className="font-bold text-base text-slate-900 group-hover:text-indigo-600 transition-colors">
                      {cat.name}
                    </h2>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed line-clamp-2">
                      {cat.description}
                    </p>
                  </div>

                  {/* Subcategories Tags */}
                  {cat.subcategories && cat.subcategories.length > 0 && (
                    <div className="pt-2">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1.5">
                        Common Supplies:
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {cat.subcategories.map((sub, idx) => (
                          <span
                            key={idx}
                            className="text-[11px] font-medium px-2 py-0.5 bg-slate-50 text-slate-600 rounded-md border border-slate-200/70"
                          >
                            {sub}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="pt-4 mt-4 border-t border-slate-100 flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-400">Cash on Delivery</span>
                  <Link
                    to={`/store?category=${cat.id}`}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-600 hover:text-indigo-700 group-hover:translate-x-0.5 transition-transform"
                  >
                    <span>Browse {cat.name}</span>
                    <ChevronRight className="w-4 h-4" />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
