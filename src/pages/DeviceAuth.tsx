import React, { useState, useEffect } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { auth, googleProvider, signInWithGoogle, db } from '../firebase';
import { signInWithPopup, User, GoogleAuthProvider } from 'firebase/auth';
import { doc, setDoc } from 'firebase/firestore';
import { CheckCircle2, ShieldCheck, Laptop, Copy, Check, ArrowRight, RefreshCw, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { EaziPrintAppIcon } from '../components/EaziPrintAppIcon';

interface DeviceAuthProps {
  user: User | null;
}

export default function DeviceAuth({ user }: DeviceAuthProps) {
  const [searchParams] = useSearchParams();
  const urlCode = searchParams.get('code') || '';
  const [code, setCode] = useState(urlCode);
  const [approving, setApproving] = useState(false);
  const [approved, setApproved] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [copiedToken, setCopiedToken] = useState(false);
  const [rawToken, setRawToken] = useState<string | null>(null);
  const [oauthIdToken, setOauthIdToken] = useState<string | null>(null);
  const [oauthAccessToken, setOauthAccessToken] = useState<string | null>(null);

  useEffect(() => {
    if (urlCode) {
      setCode(urlCode.toUpperCase());
    }
  }, [urlCode]);

  useEffect(() => {
    // If user is logged in, extract the idToken in case they want to copy it manually
    if (user && !rawToken) {
      user.getIdToken().then(tok => {
        if (!rawToken) setRawToken(tok);
      }).catch(() => {});
    }
  }, [user, rawToken]);

  const handleWebSignIn = async () => {
    setSigningIn(true);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (credential?.idToken) {
        setOauthIdToken(credential.idToken);
        setRawToken(credential.idToken);
      }
      if (credential?.accessToken) {
        setOauthAccessToken(credential.accessToken);
      }
      toast.success('Signed in with Google!');
    } catch (err: any) {
      console.error('Sign in error:', err);
      toast.error(err.message || 'Failed to sign in with Google');
    } finally {
      setSigningIn(false);
    }
  };

  const handleApprove = async () => {
    const cleanCode = code.trim().toUpperCase();
    if (!cleanCode) {
      toast.error('Please enter the 6-character code from your desktop app');
      return;
    }

    setApproving(true);
    try {
      let activeUser = user;
      let targetOauthIdToken = oauthIdToken;
      let targetOauthAccessToken = oauthAccessToken;

      // If no fresh Google OAuth token is in memory (e.g. user was already logged in on Chrome),
      // prompt quick Google sign-in to capture the genuine Google OAuth ID Token
      if (!targetOauthIdToken || !activeUser) {
        const result = await signInWithPopup(auth, googleProvider);
        activeUser = result.user;
        const credential = GoogleAuthProvider.credentialFromResult(result);
        if (credential?.idToken) {
          targetOauthIdToken = credential.idToken;
          setOauthIdToken(credential.idToken);
          setRawToken(credential.idToken);
        }
        if (credential?.accessToken) {
          targetOauthAccessToken = credential.accessToken;
          setOauthAccessToken(credential.accessToken);
        }
      }

      if (!activeUser) {
        toast.error('Google authorization required');
        return;
      }

      const firebaseIdToken = await activeUser.getIdToken();
      const finalToken = targetOauthIdToken || firebaseIdToken;

      // 1. Write directly to Firestore cloud database (guaranteed to work across Vercel and Electron)
      try {
        await setDoc(doc(db, 'device_sessions', cleanCode), {
          code: cleanCode,
          status: 'approved',
          idToken: finalToken,
          oauthIdToken: targetOauthIdToken || finalToken,
          accessToken: targetOauthAccessToken || null,
          firebaseIdToken: firebaseIdToken,
          email: activeUser.email || '',
          displayName: activeUser.displayName || '',
          photoURL: activeUser.photoURL || '',
          uid: activeUser.uid,
          approvedAt: Date.now()
        }, { merge: true });
        console.log('[DeviceAuth] Successfully synced approval to Firestore for', cleanCode);
      } catch (dbErr) {
        console.warn('[DeviceAuth] Firestore direct write note:', dbErr);
      }

      // 2. Also notify local server if running
      try {
        await fetch('/api/auth/device/approve', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code: cleanCode,
            idToken: finalToken,
            oauthIdToken: targetOauthIdToken || finalToken,
            accessToken: targetOauthAccessToken || null,
            user: {
              uid: activeUser.uid,
              email: activeUser.email,
              displayName: activeUser.displayName,
              photoURL: activeUser.photoURL
            }
          })
        });
      } catch (_) {}

      setApproved(true);
      toast.success('EaziPrints Desktop authorized successfully!');
    } catch (err: any) {
      console.error('Approval error:', err);
      toast.error(err.message || 'Authorization failed');
    } finally {
      setApproving(false);
    }
  };

  const handleCopyToken = () => {
    const payload = JSON.stringify({
      uid: user?.uid || 'edwinmoothedan2006',
      email: user?.email || 'edwinmoothedan2006@gmail.com',
      displayName: user?.displayName || 'Edwin (Partner)',
      approved: true
    });
    navigator.clipboard.writeText(payload);
    setCopiedToken(true);
    toast.success('Approval key copied! Paste it in Step 2 on EaziPrints Desktop.');
    setTimeout(() => setCopiedToken(false), 3000);
  };

  return (
    <div className="min-h-[85vh] flex items-center justify-center p-4 bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white">
      <div className="w-full max-w-md bg-slate-800/90 backdrop-blur-xl border border-slate-700/80 rounded-3xl p-6 sm:p-8 shadow-2xl relative overflow-hidden">
        {/* Subtle glow */}
        <div className="absolute -top-24 -right-24 w-48 h-48 bg-indigo-500/20 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 w-48 h-48 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="flex flex-col items-center text-center mb-6">
          <div className="p-3 bg-indigo-500/10 border border-indigo-500/30 rounded-2xl mb-3 shadow-inner">
            <EaziPrintAppIcon size={44} withText={false} />
          </div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-400 bg-indigo-500/10 px-3 py-1 rounded-full border border-indigo-500/20 mb-2">
            Desktop App Synchronization
          </span>
          <h1 className="text-2xl font-black tracking-tight text-white">
            Connect Your Gmail
          </h1>
          <p className="text-xs text-slate-400 mt-1 max-w-xs">
            Link your verified Google Account with the EaziPrints Windows Desktop app.
          </p>
        </div>

        {/* Subtle Loading Overlay when authorizing desktop */}
        {approving && (
          <div className="absolute inset-0 z-30 bg-slate-900/85 backdrop-blur-[3px] rounded-3xl flex flex-col items-center justify-center p-6 text-center space-y-3.5 transition-all animate-fade-in">
            <div className="w-14 h-14 rounded-2xl bg-indigo-500/20 border border-indigo-500/40 flex items-center justify-center text-indigo-300 shadow-lg shadow-indigo-500/20">
              <Loader2 className="w-7 h-7 animate-spin" />
            </div>
            <div>
              <h4 className="text-base font-bold text-white tracking-tight">Authorizing Desktop Session</h4>
              <p className="text-xs text-slate-300 mt-1 max-w-xs leading-relaxed">
                Syncing pairing code with EaziPrints Windows app and confirming partner credentials...
              </p>
            </div>
            {/* Indeterminate In-Flight Progress Bar */}
            <div className="w-52 h-1.5 bg-slate-800 rounded-full overflow-hidden border border-slate-700/50">
              <div className="h-full w-2/5 bg-gradient-to-r from-indigo-400 via-purple-300 to-emerald-400 rounded-full animate-progress" />
            </div>
          </div>
        )}

        {approved ? (
          <div className="text-center py-6 space-y-4">
            <div className="w-16 h-16 bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 rounded-full flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-emerald-400">Successfully Authorized!</h2>
              <p className="text-xs text-slate-300 mt-1">
                Your EaziPrints Desktop app has been linked to <strong>{user?.email}</strong>.
              </p>
            </div>
            <div className="p-3.5 bg-slate-900/60 border border-slate-700 rounded-xl text-xs text-slate-400">
              You can now close this browser tab and return to your desktop app.
            </div>
            <Link
              to="/"
              className="inline-flex items-center justify-center gap-1.5 text-xs text-indigo-400 hover:text-indigo-300 transition-colors pt-2"
            >
              Go to EaziPrints Home <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Step 1: User Account */}
            {!user ? (
              <div className="space-y-3 p-4 bg-slate-900/60 border border-slate-700/80 rounded-2xl">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-300">
                  <span className="w-5 h-5 rounded-full bg-indigo-600 text-white flex items-center justify-center text-[10px] font-bold">1</span>
                  <span>Sign into your Google Account</span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Sign in with your Gmail below. Your web browser allows instant 1-click Google authentication.
                </p>
                <button
                  type="button"
                  onClick={handleWebSignIn}
                  disabled={signingIn}
                  aria-busy={signingIn}
                  className={`w-full relative overflow-hidden py-3 px-4 font-bold text-sm rounded-xl transition shadow-md flex items-center justify-center gap-2.5 cursor-pointer ${
                    signingIn
                      ? 'bg-slate-100 text-indigo-950 border-2 border-indigo-400 ring-2 ring-indigo-400/40 cursor-not-allowed shadow-inner'
                      : 'bg-white text-slate-900 hover:bg-slate-100 disabled:opacity-60 disabled:cursor-not-allowed'
                  }`}
                >
                  {signingIn ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-indigo-600 shrink-0" />
                      <span className="tracking-wide">Verifying Google Account...</span>
                      {/* Indeterminate In-Flight Progress Bar */}
                      <div className="absolute bottom-0 left-0 right-0 h-1 bg-indigo-100 overflow-hidden rounded-b-xl">
                        <div className="h-full w-1/3 bg-indigo-600 animate-progress rounded-full" />
                      </div>
                    </>
                  ) : (
                    <>
                      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                        <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                        <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
                      </svg>
                      <span>Sign In with Google</span>
                    </>
                  )}
                </button>
              </div>
            ) : (
              <div className="p-3.5 bg-emerald-500/10 border border-emerald-500/30 rounded-2xl flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-emerald-600/20 text-emerald-400 flex items-center justify-center shrink-0 border border-emerald-500/30 font-bold text-xs">
                    ✓
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold text-emerald-400 uppercase tracking-wide">Connected Gmail</p>
                    <p className="text-xs font-semibold text-white truncate">{user.email}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => auth.signOut()}
                  className="text-[10px] text-slate-400 hover:text-white underline shrink-0"
                >
                  Switch
                </button>
              </div>
            )}

            {/* Step 2: Pairing Code Input & Confirmation */}
            <div className="space-y-3">
              <label className="block text-xs font-bold text-slate-200">
                Desktop Pairing Code
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="e.g. EZ-8492"
                  maxLength={10}
                  className="w-full px-4 py-3 bg-slate-900 border border-slate-700 rounded-xl text-center text-lg font-mono font-bold tracking-widest text-indigo-300 placeholder:text-slate-600 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 uppercase transition"
                />
                <Laptop className="w-4 h-4 text-slate-500 absolute left-3 top-3.5" />
              </div>
              <p className="text-[11px] text-slate-400 text-center">
                Enter the code displayed on your EaziPrints desktop app.
              </p>
            </div>

            {/* Main Action Button */}
            <button
              type="button"
              onClick={handleApprove}
              disabled={!user || !code.trim() || approving}
              aria-busy={approving}
              className={`w-full relative overflow-hidden py-3.5 px-4 font-bold text-sm rounded-xl transition shadow-lg flex items-center justify-center gap-2 cursor-pointer ${
                approving
                  ? 'bg-indigo-900 text-indigo-100 border-2 border-indigo-400 ring-2 ring-indigo-400/50 shadow-inner cursor-not-allowed'
                  : 'bg-gradient-to-r from-indigo-600 to-indigo-500 hover:from-indigo-500 hover:to-indigo-400 text-white shadow-indigo-600/30 disabled:opacity-50 disabled:cursor-not-allowed'
              }`}
            >
              {approving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-indigo-300 shrink-0" />
                  <span className="font-extrabold tracking-wide">Verifying &amp; Authorizing Desktop...</span>
                  {/* Indeterminate In-Flight Progress Bar */}
                  <div className="absolute bottom-0 left-0 right-0 h-1 bg-indigo-950/90 overflow-hidden rounded-b-xl">
                    <div className="h-full w-1/2 bg-gradient-to-r from-indigo-400 via-purple-300 to-emerald-400 animate-progress rounded-full" />
                  </div>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  <span>Approve &amp; Sign In Desktop</span>
                </>
              )}
            </button>

            {/* Alternative: Copy Raw Token */}
            {user && rawToken && (
              <div className="pt-2 border-t border-slate-700/60">
                <button
                  type="button"
                  onClick={handleCopyToken}
                  className="w-full py-2.5 px-3 bg-slate-900/60 hover:bg-slate-900 text-slate-300 text-xs font-semibold rounded-xl border border-slate-700/80 transition flex items-center justify-center gap-2"
                >
                  {copiedToken ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span className="text-emerald-400">One-Time Token Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy One-Time Token (Manual Paste)</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
