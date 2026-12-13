import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ShoppingCart, Check, Truck, Building2, AlertTriangle, Eye, Sparkles, SlidersHorizontal } from 'lucide-react';
import toast from 'react-hot-toast';
import { StoreProduct, getProductDisplayPrice, StoreOrderType } from '../../types/store';
import { storeService } from '../../services/storeService';
import { getPresetForCategory } from '../../data/productImagePresets';

export interface ProductCardProps {
  product: StoreProduct;
  isPartner?: boolean;
  storeType?: StoreOrderType;
  key?: React.Key;
}

export function ProductCard({ product, isPartner = false, storeType = 'PUBLIC_STORE' }: ProductCardProps) {
  const [added, setAdded] = useState(false);

  const priceInfo = getProductDisplayPrice(product, isPartner);
  const hasCustomization = (product.customizationFields && product.customizationFields.length > 0) || (product.options && product.options.length > 1);

  const handleAddToCart = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    // If product requires customization or options, direct to detail page
    if (hasCustomization) {
      window.location.href = `/store/product/${product.id}`;
      return;
    }

    if (!product.inStock || product.stock <= 0) {
      toast.error('This product is currently out of stock');
      return;
    }

    const moq = product.moq || 1;
    storeService.addToCart({
      product,
      quantity: moq,
      storeType,
      isPartner
    });
    setAdded(true);
    toast.success(`Added ${moq} ${product.unit} to cart.`);

    setTimeout(() => {
      setAdded(false);
    }, 1500);
  };

  const isLowStock = product.stock > 0 && product.stock <= 20;
  const isOutOfStock = !product.inStock || product.stock <= 0;

  return (
    <div className="group bg-white rounded-2xl border border-slate-200/80 hover:border-indigo-300 hover:shadow-md transition-all duration-200 flex flex-col overflow-hidden relative">
      {/* Product Image & Badges (1:1 Square Ratio) */}
      <Link to={`/store/product/${product.id}`} className="block relative aspect-square bg-slate-100 overflow-hidden">
        <img
          src={product.images && product.images.length > 0 && product.images[0] ? product.images[0] : getPresetForCategory(product.categoryId)}
          alt={product.name}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
          loading="lazy"
          onError={(e) => {
            const target = e.target as HTMLImageElement;
            target.src = getPresetForCategory(product.categoryId);
          }}
        />

        {/* Product Badges */}
        <div className="absolute top-2.5 left-2.5 flex flex-col gap-1 items-start z-10">
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-600 text-white shadow-xs">
            Custom Print
          </span>
          {product.moq > 1 && (
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-amber-500 text-white shadow-xs">
              MOQ: {product.moq} {product.unit.replace(/^per\s+/i, '')}
            </span>
          )}
        </div>

        {/* Stock / Partner Discount Tag */}
        <div className="absolute top-2.5 right-2.5 z-10 flex flex-col items-end gap-1">
          {isOutOfStock ? (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-rose-600 text-white shadow-xs">
              Out of Stock
            </span>
          ) : priceInfo.isPartnerPriceApplied && priceInfo.savings > 0 ? (
            <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-emerald-600 text-white shadow-xs flex items-center gap-1">
              <span>Save ₹{priceInfo.savings}</span>
            </span>
          ) : priceInfo.hasActualPriceDiscount && priceInfo.mrpDiscountPercent > 0 ? (
            <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-emerald-600 text-white shadow-xs flex items-center gap-1">
              <span>{priceInfo.mrpDiscountPercent}% OFF</span>
            </span>
          ) : isLowStock ? (
            <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-300">
              Only {product.stock} left
            </span>
          ) : null}
        </div>
      </Link>

      {/* Content Details */}
      <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span className="font-mono">{product.sku}</span>
            <span className="truncate max-w-[120px] text-slate-400 font-medium">
              {product.productionDays ? `${product.productionDays}d turnaround` : 'In Stock'}
            </span>
          </div>

          <Link to={`/store/product/${product.id}`} className="block group-hover:text-indigo-600 transition-colors">
            <h3 className="font-bold text-slate-900 text-sm line-clamp-2 leading-snug">
              {product.name}
            </h3>
          </Link>

          <p className="text-xs text-slate-500 line-clamp-2 leading-relaxed">
            {product.description}
          </p>
        </div>

        {/* Pricing & Order Action */}
        <div className="pt-2 border-t border-slate-100 space-y-2.5">
          <div className="flex items-baseline justify-between">
            <div>
              <div className="flex items-baseline gap-1.5 flex-wrap">
                <span className="text-lg font-black text-slate-950">
                  ₹{priceInfo.effectivePrice}
                </span>
                {/* Flipkart style: crossed out MRP / reference price & discount % */}
                {priceInfo.isPartnerPriceApplied ? (
                  <>
                    <span className="text-xs text-slate-400 line-through font-semibold">
                      ₹{priceInfo.publicPrice}
                    </span>
                    {priceInfo.actualPrice > priceInfo.publicPrice && (
                      <span className="text-[11px] text-slate-400 line-through">
                        ₹{priceInfo.actualPrice}
                      </span>
                    )}
                    <span className="text-xs font-extrabold text-emerald-600">
                      {priceInfo.totalDiscountPercent > 0 ? `${priceInfo.totalDiscountPercent}% off` : 'Partner Deal'}
                    </span>
                  </>
                ) : priceInfo.hasActualPriceDiscount ? (
                  <>
                    <span className="text-xs text-slate-400 line-through font-semibold">
                      ₹{priceInfo.actualPrice}
                    </span>
                    <span className="text-xs font-extrabold text-emerald-600">
                      {priceInfo.mrpDiscountPercent}% off
                    </span>
                  </>
                ) : null}
                <span className="text-[11px] text-slate-500 font-normal">
                  / {product.unit.replace(/^per\s+/i, '')}
                </span>
              </div>
              {priceInfo.isPartnerPriceApplied ? (
                <span className="text-[10px] font-bold text-emerald-700 block">
                  Partner Wholesale Rate
                </span>
              ) : priceInfo.hasActualPriceDiscount ? (
                <span className="text-[10px] font-bold text-emerald-600 block">
                  Save ₹{priceInfo.mrpSavings}
                </span>
              ) : null}
            </div>

            {product.deliveryCharge === 0 && (
              <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                Free Delivery
              </span>
            )}
          </div>

          {/* Action button */}
          {hasCustomization ? (
            <Link
              to={`/store/product/${product.id}`}
              className="w-full py-2 px-3 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-xs transition flex items-center justify-center gap-1.5 border border-indigo-200 active:scale-98"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Customize & Order</span>
            </Link>
          ) : (
            <button
              onClick={handleAddToCart}
              disabled={isOutOfStock}
              className={`w-full py-2 px-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer active:scale-98 ${
                isOutOfStock
                  ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                  : added
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm shadow-indigo-600/20'
              }`}
            >
              {added ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Added to Cart!</span>
                </>
              ) : (
                <>
                  <ShoppingCart className="w-3.5 h-3.5" />
                  <span>Add to Cart</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
