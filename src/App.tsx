/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { lazy, Suspense, useEffect, useState, ComponentType } from 'react';
import { BrowserRouter, HashRouter, Routes, Route, Link, useLocation, useNavigate } from 'react-router-dom';
import { Toaster, toast } from 'react-hot-toast';
import { onAuthStateChanged, User } from 'firebase/auth';
import { Store, LogOut, Loader2, MessageCircle } from 'lucide-react';
import { auth, signInWithGoogle, logOut } from './firebase';
import { adminService, DEFAULT_ADMIN_EMAILS } from './services/adminService';
import { EaziPrintAppIcon } from './components/EaziPrintAppIcon';
import { CookieConsentBanner } from './components/CookieConsentBanner';
import { LanguageSwitcher } from './components/LanguageSwitcher';
import { AdminProtectedGuard } from './components/admin/AdminProtectedGuard';
import { unlockPageScroll } from './utils/razorpay';
import { Track } from './pages/Track';
import { APP_WHATSAPP_SUPPORT_URL } from './constants/contact';
import { trackPageView } from './services/analyticsService';

function isChunkLoadError(err: unknown): boolean {
  const msg = String((err as any)?.message || err || '');
  return (
    msg.includes('Failed to fetch dynamically imported module') ||
    msg.includes('Importing a module script failed') ||
    msg.includes('error loading dynamically imported module') ||
    msg.includes('ChunkLoadError')
  );
}

/**
 * Resilient React.lazy wrapper: retries once on brief mobile network blips,
 * and if a fresh Vercel deploy replaced old chunk hashes, automatically reloads
 * once (guarded by a 15s cooldown) so users never see an error screen.
 */
function lazyWithRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>
) {
  return lazy(async () => {
    try {
      return await factory();
    } catch (firstErr) {
      if (!isChunkLoadError(firstErr)) throw firstErr;
      // Retry once after a short delay (handles brief mobile reconnect after UPI switch)
      await new Promise((r) => setTimeout(r, 350));
      try {
        return await factory();
      } catch (secondErr) {
        if (typeof window !== 'undefined' && isChunkLoadError(secondErr)) {
          try {
            const lastReload = Number(sessionStorage.getItem('eaziprints_chunk_reload_ts') || '0');
            if (Date.now() - lastReload > 15_000) {
              sessionStorage.setItem('eaziprints_chunk_reload_ts', String(Date.now()));
              window.location.reload();
              return new Promise<{ default: T }>(() => {});
            }
          } catch {}
        }
        throw secondErr;
      }
    }
  });
}

// Route-level code splitting so scanning a Counter QR (/shop/:shopId/upload)
// downloads only the tiny core shell + Upload page instead of all 36 pages.
const Home = lazyWithRetry(() => import('./pages/Home').then((m) => ({ default: m.Home })));
const ShopProfile = lazyWithRetry(() => import('./pages/ShopProfile').then((m) => ({ default: m.ShopProfile })));
const Upload = lazyWithRetry(() => import('./pages/Upload').then((m) => ({ default: m.Upload })));
const Review = lazyWithRetry(() => import('./pages/Review').then((m) => ({ default: m.Review })));
const Profile = lazyWithRetry(() => import('./pages/Profile').then((m) => ({ default: m.Profile })));
const ShopDashboard = lazyWithRetry(() => import('./pages/ShopDashboard').then((m) => ({ default: m.ShopDashboard })));
const ShopSetup = lazyWithRetry(() => import('./pages/ShopSetup').then((m) => ({ default: m.ShopSetup })));
const Tools = lazyWithRetry(() => import('./pages/Tools').then((m) => ({ default: m.Tools })));
const OrderCoverPage = lazyWithRetry(() => import('./pages/OrderCoverPage').then((m) => ({ default: m.OrderCoverPage })));
const PrivacyPolicy = lazyWithRetry(() => import('./pages/PrivacyPolicy').then((m) => ({ default: m.PrivacyPolicy })));
const TermsAndConditions = lazyWithRetry(() => import('./pages/TermsAndConditions').then((m) => ({ default: m.TermsAndConditions })));
const RefundPolicy = lazyWithRetry(() => import('./pages/RefundPolicy').then((m) => ({ default: m.RefundPolicy })));
const DataDeletion = lazyWithRetry(() => import('./pages/DataDeletion').then((m) => ({ default: m.DataDeletion })));
const AboutUs = lazyWithRetry(() => import('./pages/AboutUs').then((m) => ({ default: m.AboutUs })));
const ContactUs = lazyWithRetry(() => import('./pages/ContactUs').then((m) => ({ default: m.ContactUs })));
const CookiePolicy = lazyWithRetry(() => import('./pages/CookiePolicy').then((m) => ({ default: m.CookiePolicy })));
const AcceptableUsePolicy = lazyWithRetry(() => import('./pages/AcceptableUsePolicy').then((m) => ({ default: m.AcceptableUsePolicy })));
const Disclaimer = lazyWithRetry(() => import('./pages/Disclaimer').then((m) => ({ default: m.Disclaimer })));
const FAQ = lazyWithRetry(() => import('./pages/FAQ').then((m) => ({ default: m.FAQ })));
const ShopPricing = lazyWithRetry(() => import('./pages/ShopPricing').then((m) => ({ default: m.ShopPricing })));
const Pricing = lazyWithRetry(() => import('./pages/Pricing').then((m) => ({ default: m.Pricing })));
const StoreHome = lazyWithRetry(() => import('./pages/store/StoreHome').then((m) => ({ default: m.StoreHome })));
const StoreCategories = lazyWithRetry(() => import('./pages/store/StoreCategories').then((m) => ({ default: m.StoreCategories })));
const ProductDetails = lazyWithRetry(() => import('./pages/store/ProductDetails').then((m) => ({ default: m.ProductDetails })));
const StoreCart = lazyWithRetry(() => import('./pages/store/StoreCart').then((m) => ({ default: m.StoreCart })));
const StoreCheckout = lazyWithRetry(() => import('./pages/store/StoreCheckout').then((m) => ({ default: m.StoreCheckout })));
const MyStoreOrders = lazyWithRetry(() => import('./pages/store/MyStoreOrders').then((m) => ({ default: m.MyStoreOrders })));
const StoreOrderDetails = lazyWithRetry(() => import('./pages/store/StoreOrderDetails').then((m) => ({ default: m.StoreOrderDetails })));
const AdminStoreManagement = lazyWithRetry(() => import('./pages/store/AdminStoreManagement').then((m) => ({ default: m.AdminStoreManagement })));
const VendorDashboard = lazyWithRetry(() => import('./pages/store/VendorDashboard').then((m) => ({ default: m.VendorDashboard })));
const PartnerStore = lazyWithRetry(() => import('./pages/store/PartnerStore').then((m) => ({ default: m.PartnerStore })));
const MasterAdmin = lazyWithRetry(() => import('./pages/MasterAdmin').then((m) => ({ default: m.MasterAdmin })));
const AdminWhatsAppInbox = lazyWithRetry(() => import('./pages/AdminWhatsAppInbox').then((m) => ({ default: m.AdminWhatsAppInbox })));
const DeviceAuth = lazyWithRetry(() => import('./pages/DeviceAuth'));
const DesktopLoginModal = lazyWithRetry(() => import('./components/DesktopLoginModal'));

const isFileProtocol = typeof window !== 'undefined' && (
  window.location.protocol === 'file:' ||
  Boolean((window as any).electronAPI?.isElectron)
);
const Router = isFileProtocol ? HashRouter : BrowserRouter;

function RouteLoader() {
  return (
    <div className="min-h-[55vh] flex flex-col items-center justify-center gap-2.5 text-slate-500">
      <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
      <span className="text-xs font-semibold">Loading...</span>
    </div>
  );
}

function AppContent() {
  const location = useLocation();
  const navigate = useNavigate();
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [showDesktopLogin, setShowDesktopLogin] = useState(false);
  const [isAdminUser, setIsAdminUser] = useState(false);

  // Ensure mobile scrolling is never left locked after navigating back from payment or modal overlays
  // and persist any incoming partner referral code (?ref=CODE) across sign-in and page transitions
  useEffect(() => {
    unlockPageScroll(true);
    void trackPageView(location.pathname);
    try {
      const params = new URLSearchParams(location.search);
      const rawRef = params.get('ref') || params.get('referral') || '';
      const cleanRef = rawRef.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32);
      if (cleanRef.length >= 2) {
        localStorage.setItem('eaziprints_referral_code', cleanRef);
      }
    } catch (_) {}
  }, [location.pathname, location.search]);

  useEffect(() => {
    let active = true;
    const email = user?.email?.toLowerCase().trim();
    if (!email) {
      setIsAdminUser(false);
      return;
    }
    if (DEFAULT_ADMIN_EMAILS.map((e) => e.toLowerCase()).includes(email)) {
      setIsAdminUser(true);
      return;
    }
    adminService
      .isSuperAdmin(email)
      .then((ok) => {
        if (active) setIsAdminUser(ok);
      })
      .catch(() => {
        if (active) setIsAdminUser(false);
      });
    return () => {
      active = false;
    };
  }, [user?.email]);

  useEffect(() => {
    const handleOpenModal = () => setShowDesktopLogin(true);
    window.addEventListener('open-desktop-login-modal', handleOpenModal);

    // 1. Check for stored desktop partner session
    const syncLocalSession = () => {
      const stored = localStorage.getItem('eaziprints_partner_session');
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          if (parsed && parsed.email) {
            setUser({
              ...parsed,
              getIdToken: async () => ''
            } as any);
            setAuthLoading(false);
          }
        } catch (_) {}
      }
    };
    syncLocalSession();

    // 2. Real-time event listener when desktop modal completes auth
    const handleAuthUpdated = (e: any) => {
      if (e.detail) {
        setUser({
          ...e.detail,
          getIdToken: async () => ''
        } as any);
        setAuthLoading(false);
        setShowDesktopLogin(false);
        navigate('/dashboard');
      }
    };
    window.addEventListener('eaziprints-auth-updated', handleAuthUpdated);

    // 3. Firebase Auth listener
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      if (currentUser) {
        setUser(currentUser);
        setAuthLoading(false);
        setShowDesktopLogin(false);
        const intendedRole = localStorage.getItem('intendedRole');
        if (intendedRole === 'shop') {
          localStorage.removeItem('intendedRole');
          navigate('/dashboard');
        }
      } else {
        const stored = localStorage.getItem('eaziprints_partner_session');
        if (!stored) {
          setUser(null);
          setAuthLoading(false);
        }
      }
    });

    return () => {
      window.removeEventListener('open-desktop-login-modal', handleOpenModal);
      window.removeEventListener('eaziprints-auth-updated', handleAuthUpdated);
      unsubscribe();
    };
  }, [navigate]);

  const handlePartnerLogin = async () => {
    if (signingIn) return;
    setSigningIn(true);
    localStorage.setItem('intendedRole', 'shop');
    try {
      const u = await signInWithGoogle();
      if (u) {
        toast.success('Signed in to Partner Portal!');
        navigate('/dashboard');
      }
    } catch (err: any) {
      if (
        err?.code !== 'auth/popup-closed-by-user' &&
        err?.code !== 'auth/cancelled-popup-request'
      ) {
        toast.error(err?.message || 'Failed to sign in with Google');
      }
    } finally {
      setSigningIn(false);
    }
  };

  const isWhatsAppInbox = location.pathname.startsWith('/admin/whatsapp');
  const isCustomerPrintPage =
    /^\/shop\/[^/]+(\/(upload|review))?\/?$/.test(location.pathname) ||
    location.pathname.startsWith('/track/');

  return (
    <div className={isWhatsAppInbox ? 'h-[100dvh] w-full overflow-hidden flex flex-col font-sans text-slate-900 antialiased' : 'min-h-screen bg-[#f8f9fb] flex flex-col font-sans text-slate-900 antialiased w-full overflow-x-hidden'}>
      {!isWhatsAppInbox && (
      <header className="bg-white border-b border-slate-200 sticky top-0 z-50 w-full">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          <Link to="/" className="text-base font-bold tracking-tight text-slate-900 flex items-center gap-2 shrink-0 whitespace-nowrap">
            <EaziPrintAppIcon size={26} withText={false} />
            <span>EaziPrints</span>
          </Link>

          {!isCustomerPrintPage && (
            <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
              <Link
                to="/tools"
                className={`hover:text-slate-950 transition-colors whitespace-nowrap shrink-0 ${
                  location.pathname.startsWith('/tools') ? 'text-slate-950 font-semibold' : ''
                }`}
              >
                Tools
              </Link>
              {user && (
                <Link
                  to="/dashboard"
                  className={`hover:text-slate-950 transition-colors whitespace-nowrap shrink-0 ${
                    location.pathname.startsWith('/dashboard') ? 'text-slate-950 font-semibold' : ''
                  }`}
                >
                  Dashboard
                </Link>
              )}
              {isAdminUser && (
                <Link
                  to="/store"
                  className={`hover:text-slate-950 transition-colors whitespace-nowrap shrink-0 ${
                    location.pathname.startsWith('/store') ? 'text-slate-950 font-semibold' : ''
                  }`}
                >
                  Store
                </Link>
              )}
              {isAdminUser && (
                <Link
                  to="/admin"
                  className={`hover:text-slate-950 transition-colors whitespace-nowrap shrink-0 ${
                    location.pathname.startsWith('/admin') ? 'text-slate-950 font-semibold' : ''
                  }`}
                >
                  Admin
                </Link>
              )}
            </nav>
          )}

          <div className="flex items-center gap-2 shrink-0">
            <LanguageSwitcher />

            {!isCustomerPrintPage && (
              user ? (
                <div className="flex items-center gap-1.5">
                  <Link
                    to="/dashboard"
                    className="md:hidden text-xs font-semibold bg-slate-100 text-slate-800 px-3 py-1.5 rounded-lg whitespace-nowrap shrink-0"
                  >
                    Dashboard
                  </Link>
                  <button
                    type="button"
                    onClick={async () => {
                      localStorage.removeItem('eaziprints_partner_session');
                      await logOut();
                      setUser(null);
                      navigate('/');
                      toast.success('Signed out');
                    }}
                    title="Sign Out"
                    className="text-xs font-medium text-slate-600 hover:text-slate-950 px-2.5 py-1.5 rounded-lg hover:bg-slate-100 transition cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Sign Out</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handlePartnerLogin}
                  disabled={signingIn}
                  aria-busy={signingIn}
                  className="text-xs font-semibold px-3.5 py-2 rounded-lg bg-slate-900 text-white hover:bg-slate-800 transition flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  {signingIn ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                      <span>Signing in...</span>
                    </>
                  ) : (
                    <>
                      <Store className="w-3.5 h-3.5 shrink-0" />
                      <span>Partner Login</span>
                    </>
                  )}
                </button>
              )
            )}
          </div>
        </div>
      </header>
      )}

      {/* Cross-Device / Desktop Gmail Login Modal (lazy-loaded only when opened) */}
      {showDesktopLogin && (
        <Suspense fallback={null}>
          <DesktopLoginModal
            isOpen={showDesktopLogin}
            onClose={() => setShowDesktopLogin(false)}
            onSuccess={() => {
              toast.dismiss();
              toast.success('Successfully logged in with Gmail!');
              navigate('/dashboard');
            }}
          />
        </Suspense>
      )}

      <main className={isWhatsAppInbox ? 'flex-1 w-full h-[100dvh] overflow-hidden relative z-0' : 'flex-1 w-full max-w-7xl mx-auto px-3 sm:px-6 py-4 sm:py-8 relative z-0 overflow-x-hidden'}>
        <Suspense fallback={<RouteLoader />}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/tools" element={<Tools />} />
            <Route
              path="/admin/whatsapp"
              element={
                <AdminProtectedGuard user={user}>
                  <AdminWhatsAppInbox user={user} />
                </AdminProtectedGuard>
              }
            />
            <Route
              path="/admin"
              element={
                <AdminProtectedGuard user={user}>
                  <MasterAdmin user={user} />
                </AdminProtectedGuard>
              }
            />
            <Route path="/store" element={<AdminProtectedGuard user={user}><StoreHome user={user} /></AdminProtectedGuard>} />
            <Route path="/store/categories" element={<AdminProtectedGuard user={user}><StoreCategories user={user} /></AdminProtectedGuard>} />
            <Route path="/store/product/:productId" element={<AdminProtectedGuard user={user}><ProductDetails user={user} /></AdminProtectedGuard>} />
            <Route path="/store/cart" element={<AdminProtectedGuard user={user}><StoreCart user={user} /></AdminProtectedGuard>} />
            <Route path="/store/checkout" element={<AdminProtectedGuard user={user}><StoreCheckout user={user} /></AdminProtectedGuard>} />
            <Route path="/store/my-orders" element={<AdminProtectedGuard user={user}><MyStoreOrders user={user} /></AdminProtectedGuard>} />
            <Route path="/store/order/:orderId" element={<AdminProtectedGuard user={user}><StoreOrderDetails user={user} /></AdminProtectedGuard>} />
            <Route
              path="/store/admin"
              element={
                <AdminProtectedGuard user={user}>
                  <AdminStoreManagement user={user} />
                </AdminProtectedGuard>
              }
            />

            <Route path="/store/vendor" element={<AdminProtectedGuard user={user}><VendorDashboard user={user} /></AdminProtectedGuard>} />
            <Route path="/dashboard/partner-store" element={<AdminProtectedGuard user={user}><PartnerStore user={user} /></AdminProtectedGuard>} />
            <Route path="/store/partner" element={<AdminProtectedGuard user={user}><PartnerStore user={user} /></AdminProtectedGuard>} />
            <Route path="/shop/:shopId" element={<ShopProfile />} />
            <Route path="/shop/:shopId/upload" element={<Upload />} />
            <Route path="/shop/:shopId/review" element={<Review />} />
            <Route path="/track/:orderId" element={<Track />} />
            <Route path="/profile" element={<Profile user={user} />} />
            <Route path="/dashboard" element={<ShopDashboard user={user} authLoading={authLoading} />} />
            <Route path="/dashboard/setup" element={<ShopSetup user={user} authLoading={authLoading} />} />
            <Route path="/dashboard/pricing" element={<ShopPricing user={user} />} />
            <Route path="/pricing" element={<Pricing user={user} />} />
            <Route path="/subscription" element={<Pricing user={user} />} />
            <Route path="/shop-setup" element={<ShopSetup user={user} authLoading={authLoading} />} />
            <Route
              path="/r/:code"
              element={
                <ReferralRedirectRoute />
              }
            />
            <Route path="/order/:orderId/cover" element={<OrderCoverPage />} />
            <Route path="/privacy" element={<PrivacyPolicy />} />
            <Route path="/terms" element={<TermsAndConditions />} />
            <Route path="/refund" element={<RefundPolicy />} />
            <Route path="/data-deletion" element={<DataDeletion />} />
            <Route path="/about" element={<AboutUs />} />
            <Route path="/contact" element={<ContactUs />} />
            <Route path="/cookies" element={<CookiePolicy />} />
            <Route path="/aup" element={<AcceptableUsePolicy />} />
            <Route path="/disclaimer" element={<Disclaimer />} />
            <Route path="/device-auth" element={<DeviceAuth user={user} />} />
            <Route path="/faq" element={<FAQ />} />
            <Route path="*" element={<Home />} />
          </Routes>
        </Suspense>
      </main>

      {!isWhatsAppInbox && (
      <footer className="bg-white border-t border-slate-200 mt-auto py-4">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row justify-between items-center gap-2 text-xs text-slate-500">
          <span>&copy; {new Date().getFullYear()} EaziPrints</span>
          <div className="flex flex-wrap justify-center items-center gap-5">
            <Link to="/privacy" className="hover:text-slate-900 transition-colors">Privacy</Link>
            <Link to="/terms" className="hover:text-slate-900 transition-colors">Terms</Link>
            <Link to="/refund" className="hover:text-slate-900 transition-colors">Refunds</Link>
            <Link to="/contact" className="hover:text-slate-900 transition-colors">Contact</Link>
            <a
              href={APP_WHATSAPP_SUPPORT_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-emerald-700 font-semibold hover:text-emerald-800 transition-colors"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>WhatsApp</span>
            </a>
            <Link to="/faq" className="hover:text-slate-900 transition-colors">FAQ</Link>
          </div>
        </div>
      </footer>
      )}
      {!isWhatsAppInbox && <CookieConsentBanner />}
    </div>
  );
}

function ReferralRedirectRoute() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    const rawCode = pathname.split('/r/')[1]?.split('/')[0] || '';
    const cleanCode = decodeURIComponent(rawCode).trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32);
    if (cleanCode.length >= 2) {
      try {
        localStorage.setItem('eaziprints_referral_code', cleanCode);
      } catch (_) {}
      navigate(`/shop-setup?ref=${encodeURIComponent(cleanCode)}`, { replace: true });
    } else {
      navigate('/shop-setup', { replace: true });
    }
  }, [pathname, navigate]);
  return null;
}

export default function App() {
  return (
    <Router>
      <Toaster
        position="top-right"
        toastOptions={{
          className: 'text-sm font-medium bg-white text-slate-900 shadow-md rounded-lg border border-slate-200',
        }}
      />
      <AppContent />
    </Router>
  );
}
