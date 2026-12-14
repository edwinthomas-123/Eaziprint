// Client-side helper for loading and launching Razorpay Checkout
// Includes aggressive scroll-unlock & backdrop cleanup so mobile users can always scroll after payment close/failure.

declare global {
  interface Window {
    Razorpay: any;
  }
}

let razorpayScriptPromise: Promise<boolean> | null = null;

/**
 * Restores page scrolling on html/body and removes any stuck Razorpay modal overlays.
 * Fixes the well-known mobile Chrome/Android Razorpay bug where closing or backing out
 * of a failed Razorpay checkout leaves `overflow: hidden` / `position: fixed` stuck on body.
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
  /** Restrict Razorpay checkout strictly to UPI apps / QR / UPI ID (hides cards, EMI, netbanking, wallets, paylater) */
  upiOnly?: boolean;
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
): Promise<{ success: boolean; error?: string }> {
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

    const loaded = await loadRazorpayScript();
    if (!loaded || !window.Razorpay) {
      return {
        success: false,
        error: 'Razorpay SDK could not be loaded. Please check your internet connection.',
      };
    }

    const { onPaymentFailed, onSuccess, onDismiss, upiOnly, ...restOptions } = options;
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
        // When returning from a UPI app after cancel/failure, ensure scroll isn't locked once modal is gone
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
          method: {
            upi: true,
            card: false,
            netbanking: false,
            wallet: false,
            emi: false,
            paylater: false,
          },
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
    console.error('Error opening Razorpay modal:', err);
    return { success: false, error: err.message || 'Failed to open payment gateway' };
  }
}
