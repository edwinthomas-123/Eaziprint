import React, { useState } from 'react';
import { 
  ShieldCheck, ShoppingCart, Truck, Check, Eye, 
  Sparkles, Layers, DollarSign, Tag, Building2, Package
} from 'lucide-react';
import { StoreProduct, StoreVisibility, PartnerDiscountType } from '../../types/store';

interface LiveProductPreviewCardProps {
  product: Partial<StoreProduct>;
}

export function LiveProductPreviewCard({ product }: LiveProductPreviewCardProps) {
  const [previewAudience, setPreviewAudience] = useState<'customer' | 'partner'>('customer');
  const [activeImageIndex, setActiveImageIndex] = useState(0);

  const name = product.name || 'Untitled Product';
  const sku = product.sku || 'PHS-SAMPLE';
  const categoryName = product.categoryName || 'General Printables';
  const unit = product.unit || 'per piece';
  const moq = product.moq || 1;
  const stock = product.stock ?? 100;
  const publicPrice = Number(product.publicPrice || product.price || 0);
  const rawActual = Number(product.actualPrice || product.originalPrice || product.mrp || 0);
  const actualPrice = rawActual && rawActual > publicPrice ? rawActual : 0;
  const hasActualPriceDiscount = actualPrice > publicPrice;
  const mrpSavings = hasActualPriceDiscount ? actualPrice - publicPrice : 0;
  const mrpDiscountPercent = hasActualPriceDiscount && actualPrice > 0
    ? Math.round(((actualPrice - publicPrice) / actualPrice) * 100)
    : 0;

  const partnerPriceEnabled = product.partnerPriceEnabled !== false;
  const discountType = product.partnerDiscountType || 'fixed';
  const discountValue = Number(product.partnerDiscountValue || 0);

  // Calculate effective partner price
  let partnerPrice = publicPrice;
  if (partnerPriceEnabled) {
    if (product.partnerPrice !== undefined && product.partnerPrice !== null && Number(product.partnerPrice) > 0) {
      partnerPrice = Number(product.partnerPrice);
    } else if (discountType === 'percentage') {
      partnerPrice = Math.max(0, Math.round(publicPrice * (1 - discountValue / 100)));
    } else {
      partnerPrice = Math.max(0, publicPrice - discountValue);
    }
  }

  const savings = Math.max(0, publicPrice - partnerPrice);
  const savingsPercent = publicPrice > 0 ? Math.round((savings / publicPrice) * 100) : 0;
  const partnerTotalSavings = actualPrice > 0 ? actualPrice - partnerPrice : savings;
  const partnerTotalDiscountPercent = actualPrice > 0 
    ? Math.round(((actualPrice - partnerPrice) / actualPrice) * 100)
    : savingsPercent;

  const imagesList = product.images && product.images.length > 0 ? product.images : [];
  const imageUrl = imagesList[activeImageIndex] || imagesList[0] || '';
  const visibility = product.visibility || 'BOTH';

  return (
    <div className="bg-slate-900 text-white rounded-3xl p-5 space-y-4 shadow-lg border border-slate-800">
      <div className="flex items-center justify-between border-b border-slate-800 pb-3">
        <div className="flex items-center gap-2">
          <Eye className="w-4 h-4 text-emerald-400" />
          <span className="text-xs font-bold uppercase tracking-wider text-slate-200">
            Live Storefront Card Preview
          </span>
        </div>

        {/* Audience Toggle */}
        <div className="flex items-center gap-1 bg-slate-800 p-0.5 rounded-xl text-[10px] font-bold">
          <button
            type="button"
            onClick={() => setPreviewAudience('customer')}
            className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
              previewAudience === 'customer'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Public Customer View
          </button>
          <button
            type="button"
            onClick={() => setPreviewAudience('partner')}
            className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
              previewAudience === 'partner'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Partner Wholesale View
          </button>
        </div>
      </div>

      {/* Simulated Store Card */}
      <div className="bg-white rounded-2xl overflow-hidden border border-slate-200 text-slate-900 shadow-md">
        {/* Card Image (1:1 Square Ratio) */}
        <div className="relative aspect-square bg-slate-100 overflow-hidden flex items-center justify-center">
          {imageUrl ? (
            <img
              src={imageUrl}
              alt={name}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="text-center p-6 text-slate-400 space-y-1">
              <Package className="w-8 h-8 mx-auto text-slate-300" />
              <p className="text-xs font-semibold">Select or upload image to preview</p>
            </div>
          )}

          {/* Badges Overlay */}
          <div className="absolute top-2.5 left-2.5 flex flex-col gap-1 items-start">
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-white/95 text-indigo-700 backdrop-blur-xs shadow-xs border border-indigo-100">
              {categoryName}
            </span>
            <span className={`text-[9px] font-black px-2 py-0.5 rounded-md uppercase tracking-wider text-white shadow-xs ${
              visibility === 'BOTH' ? 'bg-purple-600' :
              visibility === 'PARTNER_STORE' ? 'bg-amber-600' : 'bg-blue-600'
            }`}>
              {visibility === 'BOTH' ? 'Both Stores' : visibility === 'PARTNER_STORE' ? 'Partner Only' : 'Public Only'}
            </span>
          </div>

          <div className="absolute top-2.5 right-2.5 flex flex-col items-end gap-1">
            {previewAudience === 'partner' && partnerPriceEnabled && savings > 0 && (
              <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-emerald-600 text-white shadow-xs">
                Save ₹{savings} ({savingsPercent}% OFF)
              </span>
            )}
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-900/80 text-white backdrop-blur-xs">
              MOQ: {moq} {unit.replace(/^per\s+/i, '')}
            </span>
          </div>

          {/* Multi-Image Dots / Indicator */}
          {imagesList.length > 1 && (
            <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex items-center gap-1.5 bg-slate-950/60 backdrop-blur-xs px-2 py-1 rounded-full z-10">
              {imagesList.map((_, dotIdx) => (
                <button
                  key={dotIdx}
                  type="button"
                  onClick={() => setActiveImageIndex(dotIdx)}
                  className={`w-2 h-2 rounded-full transition-all cursor-pointer ${
                    activeImageIndex === dotIdx ? 'bg-white w-3' : 'bg-white/50 hover:bg-white/80'
                  }`}
                  title={`View image ${dotIdx + 1}`}
                />
              ))}
            </div>
          )}
        </div>

        {/* Card Body */}
        <div className="p-4 space-y-2.5">
          <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono">
            <span>{sku}</span>
            <span>{stock > 0 ? `${stock} in stock` : 'Out of stock'}</span>
          </div>

          <h4 className="font-bold text-slate-900 text-sm line-clamp-1">
            {name}
          </h4>

          <p className="text-xs text-slate-500 line-clamp-2 leading-relaxed">
            {product.description || 'Professional commercial printing & delivery across all 14 Kerala districts.'}
          </p>

          {/* Pricing Row */}
          <div className="pt-2 border-t border-slate-100 flex items-baseline justify-between">
            <div>
              {previewAudience === 'partner' && partnerPriceEnabled ? (
                <div>
                  <div className="flex items-baseline gap-1.5 flex-wrap">
                    <span className="text-lg font-black text-amber-600">
                      ₹{partnerPrice}
                    </span>
                    <span className="text-xs text-slate-400 line-through font-semibold">
                      ₹{publicPrice}
                    </span>
                    {actualPrice > publicPrice && (
                      <span className="text-[11px] text-slate-400 line-through font-normal">
                        ₹{actualPrice}
                      </span>
                    )}
                    <span className="text-xs font-extrabold text-emerald-600">
                      {partnerTotalDiscountPercent > 0 ? `${partnerTotalDiscountPercent}% off` : 'Partner Deal'}
                    </span>
                    <span className="text-[11px] text-slate-500 font-normal">
                      / {unit.replace(/^per\s+/i, '')}
                    </span>
                  </div>
                  <span className="text-[10px] font-bold text-amber-700 block">
                    ★ Partner Wholesale Rate (Save ₹{partnerTotalSavings})
                  </span>
                </div>
              ) : (
                <div>
                  <div className="flex items-baseline gap-1.5 flex-wrap">
                    <span className="text-lg font-black text-slate-950">
                      ₹{publicPrice}
                    </span>
                    {hasActualPriceDiscount ? (
                      <>
                        <span className="text-xs text-slate-400 line-through font-semibold">
                          ₹{actualPrice}
                        </span>
                        <span className="text-xs font-extrabold text-emerald-600">
                          {mrpDiscountPercent}% off
                        </span>
                      </>
                    ) : null}
                    <span className="text-[11px] text-slate-500 font-normal">
                      / {unit.replace(/^per\s+/i, '')}
                    </span>
                  </div>
                  {hasActualPriceDiscount ? (
                    <span className="text-[10px] font-bold text-emerald-600 block">
                      Save ₹{mrpSavings} ({mrpDiscountPercent}% OFF MRP)
                    </span>
                  ) : (
                    <span className="text-[10px] text-slate-400 font-medium block">
                      Public Customer Price
                    </span>
                  )}
                </div>
              )}
            </div>

            <span className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200">
              {product.productionDays ? `${product.productionDays}d turnaround` : 'Instant dispatch'}
            </span>
          </div>
        </div>
      </div>

      {/* Helpful preview info */}
      <div className="text-[11px] text-slate-400 space-y-1 bg-slate-950/50 p-3 rounded-xl border border-slate-800">
        <div className="flex items-center justify-between">
          <span>Assigned Fulfilment Shop:</span>
          <span className="font-bold text-slate-200">
            {product.assignedPartnerName || 'Central Hub'} ({product.assignedPartnerDistrict || 'Ernakulam'})
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span>Kerala Delivery Coverage:</span>
          <span className="text-emerald-400 font-medium">All 14 Districts (₹{product.deliveryCharge ?? 60})</span>
        </div>
      </div>
    </div>
  );
}
