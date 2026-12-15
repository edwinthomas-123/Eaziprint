import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { doc, getDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { Shop, getShopColorCapabilities } from '../types';
import { MapPin, Clock, FileUp, Loader2, Phone } from 'lucide-react';
import { isShopCurrentlyOpen } from '../utils';
import { getTestDemoRemainingMs, formatDemoCountdown } from '../utils/printDispatch';

export function ShopProfile() {
  const { shopId } = useParams();
  const [shop, setShop] = useState<Shop | null>(null);
  const [loading, setLoading] = useState(true);
  const [isOpenNow, setIsOpenNow] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    if (!shop?.testDemoUntil || shop.testDemoUntil <= Date.now()) return;
    const t = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(t);
  }, [shop?.testDemoUntil]);

  useEffect(() => {
    async function loadShop() {
      if (!shopId) return;
      if (shopId === 'demo-local-shop') {
        setShop({
          id: 'demo-local-shop',
          name: 'Demo Print Shop',
          address: '123 Main Street',
          ownerId: 'demo',
          rating: 4.8,
          isOpen: true,
          phone: '+91 98765 43210',
          openingHours: { open: '09:00', close: '21:00' },
          services: ['Black & White Printing', 'Color Printing'],
        });
        setLoading(false);
        return;
      }
      try {
        const docSnap = await getDoc(doc(db, 'shops', shopId));
        if (docSnap.exists()) {
          const shopData = { id: docSnap.id, ...docSnap.data() } as Shop;
          setShop(shopData);
          setIsOpenNow(isShopCurrentlyOpen(shopData));
        } else {
          setError('Shop not found.');
        }
      } catch (e: any) {
        setError(e.message || 'Could not load shop details.');
        try {
          handleFirestoreError(e, OperationType.GET, `shops/${shopId}`);
        } catch {}
      } finally {
        setLoading(false);
      }
    }
    loadShop();
  }, [shopId]);

  if (loading) {
    return (
      <div className="flex justify-center p-12">
        <Loader2 className="animate-spin text-slate-400 w-7 h-7" />
      </div>
    );
  }

  if (!shop) {
    return (
      <div className="max-w-md mx-auto mt-12 p-8 bg-white rounded-2xl border border-slate-200 text-center space-y-4">
        <h2 className="text-lg font-bold text-slate-900">Shop Not Found</h2>
        <p className="text-slate-500 text-sm">{error || 'Please check the QR code or link.'}</p>
        <Link
          to="/"
          className="inline-block px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-semibold transition"
        >
          Go Home
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-xl mx-auto pb-12">
      <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 space-y-6">
        <div className="flex items-start gap-4">
          <div className="w-16 h-16 bg-slate-100 text-slate-800 rounded-xl flex items-center justify-center text-xl font-bold shrink-0 overflow-hidden border border-slate-200">
            {shop.logo ? (
              <img
                src={shop.logo}
                alt={shop.name}
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.display = 'none';
                }}
                className="w-full h-full object-contain bg-white"
              />
            ) : (
              shop.name.charAt(0)
            )}
          </div>

          <div className="min-w-0 flex-1">
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 notranslate" translate="no">
              {shop.name}
            </h1>
            {shop.address && (
              <p className="text-sm text-slate-500 mt-0.5 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{shop.address}</span>
              </p>
            )}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 mt-2">
              <span className={isOpenNow ? 'font-semibold text-emerald-700' : 'font-semibold text-rose-600'}>
                {isOpenNow ? 'Open Now' : 'Closed'}
              </span>
              {shop.openingHours && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                    {shop.openingHours.open} – {shop.openingHours.close}
                  </span>
                </>
              )}
              {shop.phone && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <Phone className="w-3.5 h-3.5 text-slate-400" />
                    {shop.phone}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {(() => {
          const caps = getShopColorCapabilities(shop);
          const displayServices: string[] = [];
          if (caps.supportsBw) displayServices.push('Black & White Printing');
          if (caps.supportsColor) displayServices.push('Color Printing');
          if (shop.services?.includes('Double-Sided Printing')) {
            displayServices.push('Double-Sided Printing');
          }
          if (shop.services?.includes('Document Binding')) {
            displayServices.push('Document Binding');
          }
          if (displayServices.length === 0) return null;
          return (
            <div className="pt-4 border-t border-slate-100">
              <p className="text-xs font-semibold text-slate-500 mb-2">Available Services</p>
              <p className="text-sm text-slate-700">{displayServices.join(' · ')}</p>
            </div>
          );
        })()}

        {getTestDemoRemainingMs(shop, nowTick) > 0 && (
          <div className="px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-2 text-xs text-emerald-900">
            <span className="font-semibold">Free Demo Mode active — upload &amp; print for free</span>
            <span className="font-mono font-bold tabular-nums shrink-0">
              {formatDemoCountdown(getTestDemoRemainingMs(shop, nowTick))} left
            </span>
          </div>
        )}

        <div className="pt-2 flex flex-col sm:flex-row gap-3">
          <Link
            to={`/shop/${shopId}/upload`}
            className="flex-1 inline-flex items-center justify-center gap-2 bg-slate-900 hover:bg-slate-800 text-white px-6 py-3 rounded-xl font-semibold text-sm transition"
          >
            <FileUp className="w-4 h-4" />
            <span>Upload &amp; Print</span>
          </Link>

          {shop.mapLink && (
            <a
              href={shop.mapLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-semibold transition"
            >
              <MapPin className="w-4 h-4" />
              <span>Directions</span>
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
