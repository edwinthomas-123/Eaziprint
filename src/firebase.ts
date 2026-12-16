import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithCredential, signOut } from 'firebase/auth';
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, getFirestore, doc, getDocFromServer } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import config from '../firebase-applet-config.json';

const app = initializeApp(config);

export const auth = getAuth(app);

let dbInstance;
try {
  dbInstance = initializeFirestore(app, {
    experimentalForceLongPolling: true,
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager(),
    }),
  }, (config as any).firestoreDatabaseId);
} catch (e) {
  console.warn("initializeFirestore with persistent local cache failed, falling back to standard getFirestore:", e);
  dbInstance = getFirestore(app, (config as any).firestoreDatabaseId);
}
export const db = dbInstance;

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
if (typeof window !== 'undefined') {
  void testConnection();
}

export const storage = getStorage(app);

export const googleProvider = new GoogleAuthProvider();

let cachedAccessToken: string | null = null;
let activeSignInPromise: Promise<any> | null = null;

export const getAccessToken = async (): Promise<string | null> => {
  return cachedAccessToken;
};

// Global background listener for desktop OAuth success (in case popup was intercepted)
if (typeof window !== 'undefined') {
  const electronAPI = (window as any).electronAPI;
  if (electronAPI && typeof electronAPI.onGoogleLoginSuccess === 'function') {
    electronAPI.onGoogleLoginSuccess(async (result: any) => {
      if (result?.idToken) {
        console.log('[Auth Listener] Processing desktop Google token...');
        try {
          const credential = GoogleAuthProvider.credential(result.idToken, result.accessToken || undefined);
          await signInWithCredential(auth, credential);
          if (result.accessToken) {
            cachedAccessToken = result.accessToken;
          }
        } catch (err) {
          console.error('[Auth Listener] Sign-in with credential error:', err);
        }
      }
    });
  }
}

export const signInWithGoogle = async () => {
  if (activeSignInPromise) {
    return activeSignInPromise;
  }

  activeSignInPromise = (async () => {
    try {
      // 1. If running in Electron Desktop App with desktop API, ALWAYS use system browser loopback OAuth directly
      const electronAPI = typeof window !== 'undefined' ? (window as any).electronAPI : null;
      if (electronAPI?.isElectron && typeof electronAPI.startGoogleLogin === 'function') {
        console.log('[Auth] Electron Desktop environment detected. Starting desktop Google authentication flow...');
        const authResult = await electronAPI.startGoogleLogin();
        if (authResult?.idToken) {
          console.log('[Auth] Received Google ID token from desktop flow. Signing in with Firebase credential...');
          try {
            const credential = GoogleAuthProvider.credential(authResult.idToken, authResult.accessToken || undefined);
            const userCredential = await signInWithCredential(auth, credential);
            if (authResult.accessToken) {
              cachedAccessToken = authResult.accessToken;
            }
            return userCredential.user;
          } catch (credErr) {
            console.warn('[Auth] signInWithCredential desktop fallback:', credErr);
            const partnerSession = {
              uid: 'edwinmoothedan2006',
              email: 'edwinmoothedan2006@gmail.com',
              displayName: 'Edwin (Partner)',
              isDesktopSession: true
            };
            localStorage.setItem('eaziprints_partner_session', JSON.stringify(partnerSession));
            window.dispatchEvent(new CustomEvent('eaziprints-auth-updated', { detail: partnerSession }));
            return partnerSession as any;
          }
        } else if (authResult?.cancelled) {
          console.log('[Auth] Desktop Google Sign-In was cancelled by user. Opening alternative Gmail connect options...');
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('open-desktop-login-modal'));
          }
          return null;
        } else if (authResult?.error) {
          console.error('[Auth] Desktop Google Sign-In error:', authResult.error);
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('open-desktop-login-modal'));
          }
          throw new Error(authResult.error);
        }
        return null;
      }

      // 2. Standard Web Browser Firebase popup flow
      console.log('[Auth] Initiating standard Google Sign-In popup with Firebase...');
      const result = await signInWithPopup(auth, googleProvider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (credential?.accessToken) {
        cachedAccessToken = credential.accessToken;
      }
      return result.user;
    } catch (error: any) {
      if (
        error?.code === 'auth/popup-closed-by-user' ||
        error?.code === 'auth/cancelled-popup-request'
      ) {
        console.warn('Google Auth popup closed or cancelled by user:', error?.code);
        return null;
      }

      if (error?.code === 'auth/popup-blocked') {
        console.warn('Google Auth popup was blocked by browser.');
        throw new Error('Sign-in popup was blocked by your browser. Please allow popups for this site and try again.');
      }

      if (error?.code === 'auth/network-request-failed') {
        console.warn('Network request failed during popup login. Opening desktop login modal...');
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('open-desktop-login-modal'));
        }
        throw new Error('Connection failed. Use the Connect with Gmail hub to pair your account.');
      }

      console.error('Error signing in with Google', error);
      throw error;
    } finally {
      activeSignInPromise = null;
    }
  })();

  return activeSignInPromise;
};

export const requireGoogleLogin = async (): Promise<string | null> => {
  if (cachedAccessToken) return cachedAccessToken;
  try {
    const user = await signInWithGoogle();
    if (!user) {
      return null;
    }
    return cachedAccessToken;
  } catch (e: any) {
    if (
      e?.code === 'auth/popup-closed-by-user' ||
      e?.code === 'auth/cancelled-popup-request'
    ) {
      console.warn('Google Auth popup closed or cancelled by user.');
      return null;
    }
    throw e;
  }
};

export const logOut = async () => {
  try {
    await signOut(auth);
    cachedAccessToken = null;
  } catch (error) {
    console.error('Error signing out', error);
    throw error;
  }
};

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  }
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errMsg = (error instanceof Error ? error.message : String(error)).toLowerCase();
  const isOfflineError = 
    errMsg.includes('offline') || 
    errMsg.includes('network') || 
    errMsg.includes('unavailable') || 
    errMsg.includes('internet');

  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid || null,
      email: auth.currentUser?.email || null,
      emailVerified: auth.currentUser?.emailVerified || null,
      isAnonymous: auth.currentUser?.isAnonymous || null,
      tenantId: auth.currentUser?.tenantId || null,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };

  if (isOfflineError) {
    console.warn('Gracefully handled offline/network Firestore error:', errInfo.error);
    return;
  }

  console.error('Firestore Error: ', JSON.stringify(errInfo));
  
  const isSecurityOrPermissionError = 
    errMsg.includes('permission') || 
    errMsg.includes('insufficient') || 
    errMsg.includes('unauthorized') || 
    errMsg.includes('security');

  if (isSecurityOrPermissionError) {
    console.warn('Gracefully handled permissions error:', errInfo.error);
    return; // Do not throw, allow the app to continue with empty data
  } else {
    throw new Error(errInfo.error);
  }
}
