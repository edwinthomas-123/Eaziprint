import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { 
  ShoppingCart, Trash2, ArrowRight, ShieldCheck, Truck, 
  ArrowLeft, Building2, AlertTriangle, Package, Check, 
  FileText, SlidersHorizontal, Sparkles, MapPin 
} from 'lucide-react';
import toast from 'react-hot-toast';
import { User } from 'firebase/auth';
import { StoreHeader } from '../../components/store/StoreHeader';
import { CartItem } from '../../types/store';
import { storeService } from '../../services/storeService';
import { checkPartnerStatus } from '../../utils/partner';

export function StoreCart({ user }: { user: User | null }) {
  const navigate = useNavigate();
  const [cart, setCart] = useState<CartItem[]>([]);
  const [totals, setTotals] = useState({ subtotal: 0, deliveryCharges: 0, partnerSavingsTotal: 0, total: 0, itemCount: 0 });
  const [isPartner, setIsPartner] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    checkPartnerStatus(user).then(res => setIsPartner(res.isPartner));
    refreshCart();
  }, [user]);

  const refreshCart = () => {
    const items = storeService.getCart('PUBLIC_STORE');
    setCart(items);
    setTotals(storeService.getCartTotals('PUBLIC_STORE'));
  };

  const handleQuantity = (productId: string, newQty: number, selectedOptionId?: string) => {
    storeService.updateCartQuantity(productId, newQty, selectedOptionId, 'PUBLIC_STORE');
    refreshCart();
  };

  const handleRemove = (productId: string, productName: string, selectedOptionId?: string) => {
    storeService.removeFromCart(productId, selectedOptionId, 'PUBLIC_STORE');
    refreshCart();
    toast.success(`Removed ${productName} from cart`);
  };

  const handleClear = () => {
    storeService.clearCart('PUBLIC_STORE');
    setConfirmClear(false);
    refreshCart();
    toast.success('Cart cleared');
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      <StoreHeader user={user} />

      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <ShoppingCart className="w-6 h-6 text-indigo-600" />
            <span>Public Store Cart</span>
            <span className="text-xs font-bold bg-indigo-50 text-indigo-700 px-2.5 py-0.5 rounded-full border border-indigo-200">
              {totals.itemCount} items
            </span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">Custom printable products & printing orders</p>
        </div>

        {cart.length > 0 && (
          confirmClear ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleClear}
                className="text-xs bg-rose-600 hover:bg-rose-700 text-white font-bold px-3 py-1.5 rounded-lg cursor-pointer"
              >
                Confirm Empty
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="text-xs text-slate-600 hover:text-slate-800 font-semibold px-2 py-1.5 cursor-pointer"
              >
                Keep
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="text-xs text-rose-600 hover:text-rose-700 font-semibold cursor-pointer flex items-center gap-1 p-1"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Empty Cart</span>
            </button>
          )
        )}
      </div>

      {cart.length === 0 ? (
        <div className="bg-white rounded-3xl border border-slate-200/90 p-12 text-center max-w-md mx-auto space-y-4 my-8 shadow-xs">
          <div className="w-16 h-16 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto">
            <ShoppingCart className="w-8 h-8 text-indigo-400" />
          </div>
          <div className="space-y-1">
            <h3 className="font-black text-lg text-slate-900">Your Cart is Empty</h3>
            <p className="text-xs text-slate-500">
              Browse visiting cards, passport photos, custom t-shirts, mugs and restaurant menus across Kerala.
            </p>
          </div>
          <Link
            to="/store"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs transition shadow-sm"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Browse Printables Catalog</span>
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 lg:gap-8 items-start">
          {/* Cart Items List */}
          <div className="lg:col-span-2 space-y-3.5">
            {cart.map((item, idx) => (
              <div
                key={`${item.product.id}-${item.selectedOptionId || idx}`}
                className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-xs flex flex-col sm:flex-row gap-4 justify-between"
              >
                <div className="flex gap-3.5">
                  <div className="w-20 h-20 rounded-xl bg-slate-100 overflow-hidden shrink-0 border border-slate-200">
                    <img
                      src={item.product.images?.[0] || 'https://images.unsplash.com/photo-1589070340819-218a02a76f64?auto=format&fit=crop&w=400&q=80'}
                      alt={item.product.name}
                      className="w-full h-full object-cover"
                    />
                  </div>

                  <div className="space-y-1 text-xs">
                    <Link
                      to={`/store/product/${item.product.id}`}
                      className="font-bold text-slate-900 hover:text-indigo-600 text-sm line-clamp-1"
                    >
                      {item.product.name}
                    </Link>

                    {item.selectedOptionName && (
                      <span className="inline-block font-semibold bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded text-[10px] border border-indigo-150">
                        {item.selectedOptionName}
                      </span>
                    )}

                    <div className="flex items-center gap-2 text-slate-500">
                      <span>Rate: ₹{item.unitPrice}</span>
                      {item.partnerDiscountSnapshot ? (
                        <span className="text-emerald-600 font-bold text-[10px]">
                          (Saved ₹{item.partnerDiscountSnapshot} partner discount)
                        </span>
                      ) : null}
                    </div>

                    {/* Customization Details Summary */}
                    {item.customizationData && Object.keys(item.customizationData).length > 0 && (
                      <div className="pt-1.5 space-y-0.5 text-[11px] text-slate-600">
                        {Object.entries(item.customizationData).map(([k, v]) => (
                          <div key={k} className="flex gap-1.5">
                            <span className="font-semibold text-slate-500 capitalize">{k.replace(/_/g, ' ')}:</span>
                            <span className="font-medium text-slate-900">{String(v)}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Uploaded Files Summary */}
                    {item.customizationFiles && item.customizationFiles.length > 0 && (
                      <div className="pt-1 flex flex-wrap gap-1.5">
                        {item.customizationFiles.map((f, fIdx) => (
                          <span
                            key={fIdx}
                            className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-50 text-emerald-800 rounded border border-emerald-200 text-[10px] font-semibold"
                          >
                            <FileText className="w-3 h-3 text-emerald-600" />
                            <span className="truncate max-w-[130px]">{f.fileName}</span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Quantity & Actions */}
                <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-between pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                  <span className="font-black text-slate-900 text-base">
                    ₹{item.subtotal}
                  </span>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleQuantity(item.product.id, item.quantity - 1, item.selectedOptionId)}
                      className="w-7 h-7 rounded-lg border border-slate-200 bg-slate-50 font-bold hover:bg-slate-100 cursor-pointer flex items-center justify-center text-xs"
                    >
                      -
                    </button>
                    <span className="w-8 text-center font-bold text-xs">{item.quantity}</span>
                    <button
                      type="button"
                      onClick={() => handleQuantity(item.product.id, item.quantity + 1, item.selectedOptionId)}
                      className="w-7 h-7 rounded-lg border border-slate-200 bg-slate-50 font-bold hover:bg-slate-100 cursor-pointer flex items-center justify-center text-xs"
                    >
                      +
                    </button>

                    <button
                      type="button"
                      onClick={() => handleRemove(item.product.id, item.product.name, item.selectedOptionId)}
                      className="text-slate-400 hover:text-rose-600 p-1 ml-1 cursor-pointer transition"
                      title="Remove item"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Order Summary Side Card */}
          <div className="bg-white p-6 rounded-3xl border border-slate-200/90 shadow-sm space-y-4">
            <h2 className="font-bold text-base text-slate-900 border-b border-slate-100 pb-3">
              Order Summary
            </h2>

            <div className="space-y-2.5 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Items Subtotal:</span>
                <span className="font-bold text-slate-900">₹{totals.subtotal}</span>
              </div>

              <div className="flex justify-between text-slate-600">
                <span className="flex items-center gap-1">
                  <span>Kerala Delivery:</span>
                  <span className="text-[10px] text-slate-400">(Flat Rate)</span>
                </span>
                {totals.deliveryCharges === 0 ? (
                  <span className="font-bold text-emerald-600">FREE</span>
                ) : (
                  <span className="font-bold text-slate-900">₹{totals.deliveryCharges}</span>
                )}
              </div>

              {totals.deliveryCharges > 0 && (
                <div className="p-2 bg-indigo-50/70 border border-indigo-100 rounded-xl text-[11px] text-indigo-900 flex items-center gap-1.5">
                  <Truck className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                  <span>Add ₹{999 - totals.subtotal} more to qualify for <strong>FREE Kerala Delivery</strong>!</span>
                </div>
              )}

              {totals.partnerSavingsTotal > 0 && (
                <div className="flex justify-between text-emerald-700 bg-emerald-50 px-2 py-1.5 rounded-xl border border-emerald-200 text-xs font-bold">
                  <span>Partner Discount Applied:</span>
                  <span>- ₹{totals.partnerSavingsTotal}</span>
                </div>
              )}

              <div className="border-t border-slate-200 pt-3 flex justify-between items-baseline text-sm">
                <span className="font-bold text-slate-900">Total Order Amount:</span>
                <span className="text-xl font-black text-slate-950">₹{totals.total}</span>
              </div>
            </div>

            <div className="p-3 bg-slate-50 border border-slate-200/80 rounded-2xl text-[11px] text-slate-600 space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-slate-900">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span>Cash on Delivery (COD)</span>
              </div>
              <p>Pay upon delivery in cash to the courier agent after verifying your package.</p>
            </div>

            <Link
              to="/store/checkout"
              className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs transition flex items-center justify-center gap-2 shadow-md shadow-indigo-600/20 active:scale-98"
            >
              <span>Proceed to Checkout</span>
              <ArrowRight className="w-4 h-4" />
            </Link>

            <Link
              to="/store"
              className="w-full py-2 rounded-xl text-center text-xs font-semibold text-slate-600 hover:text-slate-900 block transition"
            >
              ← Continue Shopping
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
