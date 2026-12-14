// Client-side helper for loading and launching Razorpay Checkout.
// Supports instant modal checkout, UPI-only display, aggressive mobile scroll unlock,
// and automatic Razorpay Hosted Checkout fallback for QR-scanner WebViews & restricted browsers
// where Razorpay's iframe modal otherwise shows "This browser is not supported".

declare global {
  interface Window {
    Razorpay: any;
  }
}

let razorpayScriptPromise: Promise<boolean> | null = null;

/**
 * Detects restricted mobile WebViews and browsers (Mi Browser, Vivo/Oppo/HeyTap,
 * UC Browser, Opera Mini, Instagram/Facebook/WhatsApp in-app WebViews, Android `; wv)`)
 * where Razorpay's embedded checkout.js iframe commonly throws "This browser is not supported".
 */
export function isRestrictedMobileBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /MiuiBrowser|XiaoMi|VivoBrowser|HeyTapBrowser|OppoBrowser|UCBrowser|Opera Mini|OPR\/.*Mini|FBAN|FBAV|Instagram|Line\/|Snapchat|; wv\)/i.test(
    ua
  );
}

/**
 * Restores page scrolling on html/body and removes any stuck Razorpay modal overlays.
 */
export function unlockPageScroll(removeStaleOverlays = false): void {
  if (typeof document === 'undefined') return;
  const targets = [document.documentElement, document.body];
  for (const el of targets) {
    if (!el) continue;
    el.style.overflow = '';
    el.style.overflowY = '';
    el.style.overflowX = '';
    el.style.position = '';
    el.style.height = '';
    el.style.width = '';
    el.style.top = '';
    el.style.touchAction = '';
    el.style.paddingRight = '';
  }

  if (removeStaleOverlays) {
    document
      .querySelectorAll('.razorpay-container, .razorpay-backdrop')
      .forEach((node) => {
        const htmlNode = node as HTMLElement;
        const computed = window.getComputedStyle(htmlNode);
        if (
          computed.display === 'none' ||
          computed.visibility === 'hidden' ||
          computed.opacity === '0' ||
          !htmlNode.querySelector('iframe')
        ) {
          htmlNode.remove();
        }
      });
  }
}

function scheduleScrollUnlock(): void {
  unlockPageScroll(false);
  if (typeof window === 'undefined') return;
  window.setTimeout(() => unlockPageScroll(true), 120);
  window.setTimeout(() => unlockPageScroll(true), 450);
  window.setTimeout(() => unlockPageScroll(true), 900);
}

export function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);

  if (razorpayScriptPromise) return razorpayScriptPromise;

  razorpayScriptPromise = new Promise((resolve) => {
    const existing = document.querySelector('script[src*="checkout.razorpay.com"]');
    if (existing) {
      if (window.Razorpay) {
        resolve(true);
        return;
      }
      existing.addEventListener('load', () => resolve(true));
      existing.addEventListener('error', () => {
        razorpayScriptPromise = null;
        resolve(false);
      });
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => {
      console.error('Failed to load Razorpay SDK checkout.js');
      razorpayScriptPromise = null;
      resolve(false);
    };
    document.body.appendChild(script);
  });

  return razorpayScriptPromise;
}

/**
 * Opens Razorpay's official top-level Hosted Checkout via form POST.
 * Runs as a normal page (no iframe / third-party cookies required), so it works in
 * 100% of QR-scanner WebViews and mobile browsers that reject checkout.js modals.
 */
export function openRazorpayHostedCheckout(params: {
  key: string;
  order_id: string;
  name?: string;
  description?: string;
  callbackUrl: string;
  cancelUrl?: string;
  notes?: Record<string, string>;
  themeColor?: string;
}): boolean {
  if (typeof document === 'undefined' || !params.key || !params.order_id) return false;
  try {
    const form = document.createElement('form');
    form.method = 'POST';
    form.action = 'https://api.razorpay.com/v1/checkout/embedded';
    form.style.display = 'none';

    const addField = (name: string, value: string) => {
      const input = document.createElement('input');
      input.type = 'hidden';
      input.name = name;
      input.value = value;
      form.appendChild(input);
    };

    addField('key_id', params.key);
    addField('order_id', params.order_id);
    if (params.name) addField('name', params.name);
    if (params.description) addField('description', params.description);
    addField('callback_url', params.callbackUrl);
    if (params.cancelUrl) addField('cancel_url', params.cancelUrl);
    if (params.themeColor) addField('theme[color]', params.themeColor);
    if (params.notes) {
      for (const [k, v] of Object.entries(params.notes)) {
        if (v !== undefined && v !== null) addField(`notes[${k}]`, String(v));
      }
    }

    document.body.appendChild(form);
    form.submit();
    return true;
  } catch (err) {
    console.error('Hosted Razorpay checkout fallback failed:', err);
    return false;
  }
}

export interface RazorpayCheckoutOptions {
  key: string;
  amount?: number; // in paise (optional when subscription_id is provided)
  currency?: string;
  name?: string;
  description?: string;
  image?: string;
  order_id?: string;
  subscription_id?: string; // Razorpay Subscriptions / Autopay Mandates
  recurring?: boolean;
  /** Restrict Razorpay checkout strictly to UPI apps / QR / UPI ID */
  upiOnly?: boolean;
  /** Server callback URL used automatically if browser is unsupported/restricted WebView */
  callbackUrl?: string;
  /** Return URL when hosted checkout is cancelled */
  cancelUrl?: string;
  prefill?: {
    name?: string;
    email?: string;
    contact?: string;
  };
  notes?: Record<string, string>;
  theme?: {
    color?: string;
  };
  handler?: (response: {
    razorpay_payment_id: string;
    razorpay_order_id?: string;
    razorpay_subscription_id?: string;
    razorpay_signature: string;
  }) => void | Promise<void>;
  onSuccess?: (response: {
    razorpay_payment_id: string;
    razorpay_order_id?: string;
    razorpay_subscription_id?: string;
    razorpay_signature: string;
  }) => void | Promise<void>;
  onDismiss?: () => void;
  onPaymentFailed?: (error: { code?: string; description?: string; reason?: string }) => void;
  modal?: {
    ondismiss?: () => void;
    escape?: boolean;
    backdropclose?: boolean;
  };
}

export async function openRazorpayModal(
  options: RazorpayCheckoutOptions
): Promise<{ success: boolean; hostedRedirect?: boolean; error?: string }> {
  try {
    if (!options.key || !options.key.startsWith('rzp_')) {
      return { success: false, error: 'Payment gateway key is not configured.' };
    }
    if (options.order_id && options.order_id.startsWith('order_fallback_')) {
      return {
        success: false,
        error: 'Payment gateway could not initialize a valid order. Please check server Razorpay credentials.',
      };
    }

    const canUseHostedFallback = Boolean(options.order_id && options.callbackUrl);

    // Automatically route known restricted/QR-scanner WebViews straight to top-level Hosted Checkout
    // so the customer NEVER hits Razorpay's "This browser is not supported" iframe error.
    if (canUseHostedFallback && isRestrictedMobileBrowser()) {
      const redirected = openRazorpayHostedCheckout({
        key: options.key,
        order_id: options.order_id!,
        name: options.name,
        description: options.description,
        callbackUrl: options.callbackUrl!,
        cancelUrl: options.cancelUrl,
        notes: options.notes,
        themeColor: options.theme?.color || '#4f46e5',
      });
      if (redirected) return { success: true, hostedRedirect: true };
    }

    const loaded = window.Razorpay ? true : await loadRazorpayScript();
    if (!loaded || !window.Razorpay) {
      if (canUseHostedFallback) {
        const redirected = openRazorpayHostedCheckout({
          key: options.key,
          order_id: options.order_id!,
          name: options.name,
          description: options.description,
          callbackUrl: options.callbackUrl!,
          cancelUrl: options.cancelUrl,
          notes: options.notes,
          themeColor: options.theme?.color || '#4f46e5',
        });
        if (redirected) return { success: true, hostedRedirect: true };
      }
      return {
        success: false,
        error: 'Razorpay SDK could not be loaded. Please check your internet connection.',
      };
    }

    const { onPaymentFailed, onSuccess, onDismiss, upiOnly, callbackUrl, cancelUrl, ...restOptions } = options;
    const rawHandler = options.handler || onSuccess;
    const rawDismiss = options.modal?.ondismiss || onDismiss;

    let cleanedUp = false;
    const cleanupLifecycle = () => {
      if (cleanedUp) return;
      cleanedUp = true;
      window.removeEventListener('popstate', handleBackOrRestore);
      document.removeEventListener('visibilitychange', handleVisibilityReturn);
      scheduleScrollUnlock();
    };

    const handleBackOrRestore = () => {
      scheduleScrollUnlock();
    };

    const handleVisibilityReturn = () => {
      if (document.visibilityState === 'visible') {
        window.setTimeout(() => {
          const activeModal = document.querySelector('.razorpay-container');
          if (!activeModal || window.getComputedStyle(activeModal).display === 'none') {
            unlockPageScroll(true);
          }
        }, 350);
      }
    };

    window.addEventListener('popstate', handleBackOrRestore);
    document.addEventListener('visibilitychange', handleVisibilityReturn);

    const upiOnlyConfig = upiOnly
      ? {
          config: {
            display: {
              blocks: {
                upi_apps: {
                  name: 'Pay via UPI App',
                  instruments: [
                    {
                      method: 'upi',
                    },
                  ],
                },
              },
              sequence: ['block.upi_apps'],
              preferences: {
                show_default_blocks: false,
              },
            },
          },
        }
      : {};

    const config = {
      ...restOptions,
      ...upiOnlyConfig,
      handler: (response: any) => {
        cleanupLifecycle();
        return rawHandler?.(response);
      },
      modal: {
        escape: true,
        backdropclose: true,
        ...options.modal,
        ondismiss: () => {
          cleanupLifecycle();
          rawDismiss?.();
        },
      },
    };

    const rzp = new window.Razorpay(config);

    rzp.on('payment.failed', function (response: any) {
      console.warn('Razorpay payment failed:', response?.error);
      cleanupLifecycle();
      if (typeof onPaymentFailed === 'function') {
        onPaymentFailed(response?.error || {});
      }
    });

    rzp.open();
    return { success: true };
  } catch (err: any) {
    scheduleScrollUnlock();
    // If checkout.js throws a browser-not-supported error at open time, seamlessly fall back to Hosted Checkout
    if (options.order_id && options.callbackUrl) {
      const redirected = openRazorpayHostedCheckout({
        key: options.key,
        order_id: options.order_id,
        name: options.name,
        description: options.description,
        callbackUrl: options.callbackUrl,
        cancelUrl: options.cancelUrl,
        notes: options.notes,
        themeColor: options.theme?.color || '#4f46e5',
      });
      if (redirected) return { success: true, hostedRedirect: true };
    }
    console.error('Error opening Razorpay modal:', err);
    return { success: false, error: err.message || 'Failed to open payment gateway' };
  }
}
