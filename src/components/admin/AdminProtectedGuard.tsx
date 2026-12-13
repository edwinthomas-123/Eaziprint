import React, { useState, useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { 
  Lock, KeyRound, ShieldAlert, AlertTriangle, ArrowLeft, Home, 
  ShoppingBag, FileText, CheckCircle2, XCircle, X, Shield, RefreshCw 
} from 'lucide-react';
import { User } from 'firebase/auth';
import toast from 'react-hot-toast';
import { adminService } from '../../services/adminService';
import { signInWithGoogle } from '../../firebase';

const VAULT_SESSION_KEY = '__ph_admin_vault_session__';

export const lockAdminVault = () => {
  try {
    sessionStorage.removeItem(VAULT_SESSION_KEY);
    window.dispatchEvent(new CustomEvent('ph_admin_lock'));
  } catch (e) {
    // ignore
  }
};

interface AdminProtectedGuardProps {
  user: User | null;
  children: React.ReactNode;
}

export function AdminProtectedGuard({ user, children }: AdminProtectedGuardProps) {
  const location = useLocation();
  const [isUnlocked, setIsUnlocked] = useState<boolean>(false);
  const [isChecking, setIsChecking] = useState<boolean>(true);
  
  // Unlock Modal State
  const [showUnlockModal, setShowUnlockModal] = useState<boolean>(false);
  const [pinInput, setPinInput] = useState<string>('');
  const [pinError, setPinError] = useState<string>('');
  const [isVerifying, setIsVerifying] = useState<boolean>(false);
  const [isSigningIn, setIsSigningIn] = useState<boolean>(false);

  // Secret multi-click detector
  const clickCountRef = useRef<number>(0);
  const lastClickTimeRef = useRef<number>(0);

  // Validate session and admin privileges
  useEffect(() => {
    let isMounted = true;

    const evaluateAccess = async () => {
      setIsChecking(true);
      try {
        const sessionActive = sessionStorage.getItem(VAULT_SESSION_KEY) === 'active';
        if (!user) {
          if (isMounted) setIsUnlocked(false);
          return;
        }

        const isSuper = await adminService.isSuperAdmin(user.email);
        if (isMounted) {
          if (isSuper && sessionActive) {
            setIsUnlocked(true);
          } else {
            setIsUnlocked(false);
          }
        }
      } catch (err) {
        if (isMounted) setIsUnlocked(false);
      } finally {
        if (isMounted) setIsChecking(false);
      }
    };

    evaluateAccess();

    const handleLockEvent = () => {
      setIsUnlocked(false);
      toast.success('Admin session locked');
    };

    window.addEventListener('ph_admin_lock', handleLockEvent);
    return () => {
      isMounted = false;
      window.removeEventListener('ph_admin_lock', handleLockEvent);
    };
  }, [user]);

  // Keyboard shortcut listener: Ctrl+Shift+A or Alt+Shift+A to trigger unlock modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey || e.altKey) && e.shiftKey && (e.key === 'A' || e.key === 'a')) {
        e.preventDefault();
        setShowUnlockModal(prev => !prev);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Update document title when locked
  useEffect(() => {
    if (!isUnlocked && !isChecking) {
      const prevTitle = document.title;
      document.title = '404 - Page Not Found | EaziPrints';
      return () => {
        document.title = prevTitle;
      };
    }
  }, [isUnlocked, isChecking]);

  // Secret click handler: 5 clicks within 3 seconds on the 404 heading
  const handleSecretClick = () => {
    const now = Date.now();
    if (now - lastClickTimeRef.current < 1000) {
      clickCountRef.current += 1;
    } else {
      clickCountRef.current = 1;
    }
    lastClickTimeRef.current = now;

    if (clickCountRef.current >= 5) {
      clickCountRef.current = 0;
      setShowUnlockModal(true);
    }
  };

  const handleGoogleSignIn = async () => {
    setIsSigningIn(true);
    try {
      const signedInUser = await signInWithGoogle();
      if (signedInUser) {
        const isSuper = await adminService.isSuperAdmin(signedInUser.email);
        if (!isSuper) {
          toast.error('This account is not authorized for administrative access.');
        } else {
          toast.success(`Identity confirmed: ${signedInUser.email}`);
        }
      }
    } catch (err: any) {
      toast.error(err.message || 'Authentication failed');
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleVerifyPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinInput.trim()) {
      setPinError('Please enter the security PIN');
      return;
    }

    if (!user) {
      setPinError('Please verify your admin Google account first');
      return;
    }

    setIsVerifying(true);
    setPinError('');

    try {
      const isSuper = await adminService.isSuperAdmin(user.email);
      if (!isSuper) {
        setPinError('Access denied: Unauthorized account.');
        setIsVerifying(false);
        return;
      }

      const isValidPin = await adminService.verifyAdminPin(pinInput.trim());
      if (isValidPin) {
        sessionStorage.setItem(VAULT_SESSION_KEY, 'active');
        setIsUnlocked(true);
        setShowUnlockModal(false);
        setPinInput('');
        toast.success('Admin session unlocked');
      } else {
        setPinError('Incorrect admin PIN.');
      }
    } catch (err: any) {
      setPinError('Verification error. Please try again.');
    } finally {
      setIsVerifying(false);
    }
  };

  // If unlocked, render protected admin application
  if (isUnlocked) {
    return <>{children}</>;
  }

  // If checking, show blank clean minimal skeleton
  if (isChecking) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <div className="w-6 h-6 border-2 border-slate-300 border-t-slate-700 rounded-full animate-spin" />
      </div>
    );
  }

  // FAKE ERROR SCREEN (Authentic 404 Page Not Found)
  return (
    <div className="min-h-[75vh] flex flex-col items-center justify-center px-4 py-12 relative select-none">
      <div className="max-w-md w-full text-center space-y-6">
        
        {/* Fake 404 Badge with secret click detector */}
        <div 
          onClick={handleSecretClick}
          className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-100 border border-slate-200 text-slate-500 text-xs font-semibold cursor-default"
          title="HTTP 404"
        >
          <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
          <span>Error 404: Route Not Found</span>
        </div>

        {/* Big 404 numbers with secret click detector */}
        <h1 
          onClick={handleSecretClick}
          className="text-7xl sm:text-8xl font-black text-slate-800 tracking-tight cursor-default select-none"
        >
          404
        </h1>

        {/* Realistic Error Message */}
        <div className="space-y-2">
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900">
            Page Not Found
          </h2>
          <p className="text-sm text-slate-500 max-w-sm mx-auto leading-relaxed">
            The page you are looking for doesn't exist, has been removed, or is temporarily unavailable.
          </p>
        </div>

        {/* Helpful navigation buttons */}
        <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-2.5">
          <Link
            to="/"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs transition shadow-sm"
          >
            <Home className="w-3.5 h-3.5" />
            <span>Back to Home</span>
          </Link>
          <Link
            to="/tools"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-600 font-medium text-xs transition shadow-xs"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Free Print Tools</span>
          </Link>
        </div>

        {/* Subtle route footer with discreet admin unlock trigger */}
        <div className="pt-6 text-[11px] text-slate-400 flex items-center justify-center gap-1.5 select-none">
          <span>EaziPrints</span>
          <span
            onClick={() => setShowUnlockModal(true)}
            className="cursor-default hover:text-slate-500 transition"
            title="Admin"
          >
            ·
          </span>
          <span className="font-mono text-[10px]">{location.pathname}</span>
        </div>
      </div>

      {/* SECRET ADMIN ACCESS GATEWAY MODAL */}
      {showUnlockModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-sm w-full p-6 text-white shadow-2xl relative">
            
            <button
              onClick={() => {
                setShowUnlockModal(false);
                setPinError('');
                setPinInput('');
              }}
              className="absolute top-5 right-5 text-slate-400 hover:text-white transition p-1.5 rounded-xl hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>

            {/* Modal Header */}
            <div className="flex items-center gap-3 mb-5">
              <div className="w-10 h-10 rounded-xl bg-slate-800 border border-slate-700 text-slate-200 flex items-center justify-center">
                <Shield className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white tracking-tight">
                  Admin Sign In
                </h3>
                <p className="text-xs text-slate-400">
                  Authorized administrators only
                </p>
              </div>
            </div>

            <div className="space-y-4">
              {/* Account Status / Login */}
              {!user ? (
                <div className="p-4 bg-slate-800/60 rounded-2xl border border-slate-700/60 space-y-3">
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Identity unverified. Please authenticate with your Super Admin Google account.
                  </p>
                  <button
                    onClick={handleGoogleSignIn}
                    disabled={isSigningIn}
                    className="w-full py-2.5 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs transition flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-indigo-600/30"
                  >
                    {isSigningIn ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Shield className="w-3.5 h-3.5" />
                    )}
                    <span>Sign in with Google</span>
                  </button>
                </div>
              ) : (
                <div className="p-3 bg-slate-800/60 rounded-xl border border-slate-700/60 text-xs space-y-1">
                  <div className="text-slate-400 text-[11px]">Authorized Operator:</div>
                  <div className="font-semibold text-slate-200 truncate">{user.email}</div>
                </div>
              )}

              {/* Master PIN Form */}
              <form onSubmit={handleVerifyPin} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Admin PIN
                  </label>
                  <div className="relative">
                    <input
                      type="password"
                      autoFocus
                      maxLength={8}
                      placeholder="••••"
                      value={pinInput}
                      onChange={(e) => {
                        setPinInput(e.target.value);
                        setPinError('');
                      }}
                      className="w-full px-4 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500 font-mono tracking-widest text-center text-lg"
                    />
                    <KeyRound className="w-4 h-4 text-slate-500 absolute right-3.5 top-3.5 pointer-events-none" />
                  </div>
                </div>

                {pinError && (
                  <div className="p-2.5 bg-rose-500/10 border border-rose-500/20 rounded-xl text-xs text-rose-400 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{pinError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isVerifying || !pinInput.trim()}
                  className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-bold text-xs transition flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-indigo-600/30"
                >
                  {isVerifying ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Lock className="w-3.5 h-3.5" />
                  )}
                  <span>Unlock Admin Panel</span>
                </button>
              </form>

              <div className="text-[10px] text-center text-slate-500">
                Unauthorized access attempts are monitored and recorded.
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
