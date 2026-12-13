import React from 'react';
import toast from 'react-hot-toast';
import { Bell, X } from 'lucide-react';

export interface OrderNotificationOptions {
  title: string;
  body: string;
  orderNumber?: string;
  token?: string;
  amount?: number;
  url?: string;
  onClick?: () => void;
}

/**
 * Checks if Browser Notifications are supported in current environment.
 */
export function isNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

/**
 * Returns current Notification permission state.
 */
export function getNotificationPermission(): NotificationPermission {
  if (!isNotificationSupported()) return 'denied';
  return Notification.permission;
}

/**
 * Requests browser notification permission.
 */
export async function requestNotificationPermission(): Promise<NotificationPermission> {
  if (!isNotificationSupported()) {
    toast.error('Browser notifications are not supported by this browser.');
    return 'denied';
  }

  try {
    const permission = await Notification.requestPermission();
    if (permission === 'granted') {
      playOrderAlertSound();
      toast.success('Order alerts enabled. You will be notified when new orders arrive.');
      showOrderNotification({
        title: 'Order Alerts Active',
        body: 'Notifications are enabled. You will hear a chime when new orders arrive.'
      });
    } else if (permission === 'denied') {
      toast.error('Notifications blocked. Please enable notifications in your browser address bar settings.');
    }
    return permission;
  } catch (err) {
    console.warn('Error requesting notification permission:', err);
    return Notification.permission;
  }
}

/**
 * Plays a pleasant, high-fidelity synthesizer chime using the Web Audio API.
 * Works 100% reliably in all modern browsers without external audio dependencies.
 */
export function playOrderAlertSound() {
  try {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return;

    const ctx = new AudioContextClass();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;

    // First Note: D5 (587.33 Hz) -> A5 (880 Hz)
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(587.33, now);
    osc1.frequency.exponentialRampToValueAtTime(880, now + 0.12);
    gain1.gain.setValueAtTime(0.35, now);
    gain1.gain.exponentialRampToValueAtTime(0.01, now + 0.35);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.35);

    // Second Note: D6 (1174.66 Hz) resonant chime
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(880, now + 0.15);
    osc2.frequency.exponentialRampToValueAtTime(1174.66, now + 0.28);
    gain2.gain.setValueAtTime(0.3, now + 0.15);
    gain2.gain.exponentialRampToValueAtTime(0.005, now + 0.65);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(now + 0.15);
    osc2.stop(now + 0.65);
  } catch (err) {
    console.warn('[NotificationSound] Web Audio note:', err);
  }
}

/**
 * Dispatches a native desktop/browser notification and plays an audio chime.
 */
export function showOrderNotification(options: OrderNotificationOptions) {
  // 1. Play alert sound chime
  playOrderAlertSound();

  // 2. Dispatch native Browser notification if permission granted
  if (isNotificationSupported() && Notification.permission === 'granted') {
    try {
      const notif = new Notification(options.title, {
        body: options.body,
        icon: './app-icon.png',
        badge: './favicon.png',
        requireInteraction: true, // Keeps alert visible until partner acknowledges
        silent: false,
        tag: `order-${options.orderNumber || options.token || Date.now()}`
      });

      notif.onclick = () => {
        window.focus();
        if (options.onClick) {
          options.onClick();
        } else if (options.url) {
          window.location.href = options.url;
        }
        notif.close();
      };
    } catch (err) {
      console.warn('Native notification dispatch note:', err);
    }
  }

  // 3. Also show high-visibility in-app toast
  toast.custom(
    (t) => (
      <div
        className={`${
          t.visible ? 'animate-enter' : 'animate-leave'
        } max-w-md w-full bg-slate-900 border-2 border-indigo-500 shadow-2xl rounded-2xl pointer-events-auto flex ring-1 ring-black ring-opacity-5 text-white p-3.5 gap-3 items-center`}
        onClick={() => {
          toast.dismiss(t.id);
          if (options.onClick) options.onClick();
        }}
      >
        <div className="w-9 h-9 rounded-xl bg-slate-800 border border-slate-700 text-white flex items-center justify-center shrink-0">
          <Bell className="w-4 h-4" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-semibold tracking-tight text-white truncate">
            {options.title}
          </p>
          <p className="text-[11px] text-slate-300 mt-0.5 line-clamp-2">
            {options.body}
          </p>
        </div>
        <button
          onClick={(e) => {
            e.stopPropagation();
            toast.dismiss(t.id);
          }}
          className="text-slate-400 hover:text-white p-1 rounded-lg"
          aria-label="Dismiss notification"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    ),
    { duration: 8000 }
  );
}
