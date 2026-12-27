import {
  collection,
  doc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import { db } from '../firebase';

export type AnalyticsDevice = 'mobile' | 'tablet' | 'desktop';
export type AnalyticsSource =
  | 'direct'
  | 'google'
  | 'whatsapp'
  | 'instagram'
  | 'facebook'
  | 'youtube'
  | 'other';

export interface SiteAnalyticsDailyDoc {
  date: string; // YYYY-MM-DD
  pageViews?: number;
  visits?: number;
  newVisitors?: number;
  returningVisitors?: number;
  toolOpens?: number;
  qrScans?: number;
  devices?: Partial<Record<AnalyticsDevice, number>>;
  sources?: Partial<Record<AnalyticsSource, number>>;
  pages?: Record<string, number>;
  tools?: Record<string, number>;
  updatedAt: number;
}

export interface SiteAnalyticsEventDoc {
  id: string;
  type: 'visit' | 'tool_open' | 'qr_scan';
  visitorTag: string;
  isNew: boolean;
  page?: string;
  path?: string;
  toolSlug?: string;
  toolTitle?: string;
  toolCategory?: string;
  device: AnalyticsDevice;
  source: AnalyticsSource;
  browser?: string;
  dateKey: string;
  createdAt: number;
}

const VID_KEY = 'eaziprints_vid';
const SID_KEY = 'eaziprints_sid';
const S_IS_NEW_KEY = 'eaziprints_sid_is_new';
const S_VISITED_PATHS_KEY = 'eaziprints_visited_paths';
const S_TOOL_TS_KEY = 'eaziprints_tool_ts';

const BOT_PATTERN = /bot|crawler|spider|slurp|lighthouse|headlesschrome|pingdom|uptimerobot|bingpreview|facebookexternalhit|whatsapp/i;

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof navigator !== 'undefined';
}

function isBot(): boolean {
  if (!isBrowser()) return true;
  try {
    return BOT_PATTERN.test(navigator.userAgent || '');
  } catch {
    return false;
  }
}

/** Local IST date key YYYY-MM-DD so daily buckets match shop owners in India. */
export function getAnalyticsDateKey(ts: number = Date.now()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date(ts));
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // fallback to UTC date
  }
  return new Date(ts).toISOString().slice(0, 10);
}

function sanitizeKey(raw: string, maxLen = 64): string {
  return (raw || 'unknown')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, maxLen) || 'unknown';
}

function detectDevice(): AnalyticsDevice {
  if (!isBrowser()) return 'desktop';
  const ua = (navigator.userAgent || '').toLowerCase();
  const w = window.innerWidth || 1024;
  if (/ipad|tablet|playbook|silk/.test(ua) || (/android/.test(ua) && !/mobile/.test(ua))) {
    return 'tablet';
  }
  if (/mobi|iphone|ipod|android|opera mini|iemobile/.test(ua) || w < 768) {
    return 'mobile';
  }
  if (w < 1024) return 'tablet';
  return 'desktop';
}

function detectBrowser(): string {
  if (!isBrowser()) return 'Unknown';
  const ua = navigator.userAgent || '';
  if (/Edg\//i.test(ua)) return 'Edge';
  if (/OPR\/|Opera/i.test(ua)) return 'Opera';
  if (/SamsungBrowser/i.test(ua)) return 'Samsung Internet';
  if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) return 'Chrome';
  if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) return 'Safari';
  if (/Firefox\//i.test(ua)) return 'Firefox';
  return 'Browser';
}

function detectSource(): AnalyticsSource {
  if (!isBrowser()) return 'direct';
  try {
    const params = new URLSearchParams(window.location.search);
    const utm = (params.get('utm_source') || params.get('ref') || '').toLowerCase();
    const ref = (document.referrer || '').toLowerCase();
    const combined = `${utm} ${ref}`;

    if (combined.includes('whatsapp') || combined.includes('wa.me')) return 'whatsapp';
    if (combined.includes('instagram')) return 'instagram';
    if (combined.includes('facebook') || combined.includes('fb.com') || combined.includes('fbclid')) return 'facebook';
    if (combined.includes('youtube') || combined.includes('youtu.be')) return 'youtube';
    if (combined.includes('google.') || combined.includes('google ')) return 'google';

    if (!ref) return 'direct';
    try {
      const refHost = new URL(ref).hostname.toLowerCase();
      if (refHost === window.location.hostname.toLowerCase()) return 'direct';
    } catch {
      return 'direct';
    }
    return 'other';
  } catch {
    return 'direct';
  }
}

function randomShortId(len = 8): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let out = '';
  try {
    const buf = new Uint8Array(len);
    crypto.getRandomValues(buf);
    for (let i = 0; i < len; i++) out += chars[buf[i] % chars.length];
    return out;
  } catch {
    for (let i = 0; i < len; i++) out += chars[Math.floor(Math.random() * chars.length)];
    return out;
  }
}

function getOrCreateVisitorSession(): {
  visitorTag: string;
  isNewSession: boolean;
  isNewVisitor: boolean;
} {
  try {
    let vid = localStorage.getItem(VID_KEY);
    let createdVisitor = false;
    if (!vid || !/^[a-zA-Z0-9_-]{4,24}$/.test(vid)) {
      vid = `v_${randomShortId(8)}`;
      localStorage.setItem(VID_KEY, vid);
      createdVisitor = true;
    }

    let sid = sessionStorage.getItem(SID_KEY);
    let isNewSession = false;
    if (!sid) {
      sid = `s_${randomShortId(8)}`;
      sessionStorage.setItem(SID_KEY, sid);
      sessionStorage.setItem(S_IS_NEW_KEY, createdVisitor ? '1' : '0');
      isNewSession = true;
    }

    const isNewVisitor = sessionStorage.getItem(S_IS_NEW_KEY) === '1';
    return {
      visitorTag: vid.slice(0, 24),
      isNewSession,
      isNewVisitor,
    };
  } catch {
    return {
      visitorTag: 'v_guest',
      isNewSession: false,
      isNewVisitor: false,
    };
  }
}

export function normalizePageKey(pathname: string): string {
  const p = (pathname || '/').toLowerCase().replace(/\/+$/, '') || '/';
  if (p === '/') return 'home';
  if (p.startsWith('/tools')) return 'tools';
  if (p.startsWith('/pricing') || p.startsWith('/subscription')) return 'pricing';
  if (/^\/shop\/[^/]+\/upload/.test(p)) return 'upload_qr';
  if (/^\/shop\/[^/]+\/review/.test(p)) return 'review';
  if (p.startsWith('/shop/')) return 'shop_profile';
  if (p.startsWith('/track/')) return 'track';
  if (p.startsWith('/dashboard/setup') || p.startsWith('/shop-setup')) return 'shop_setup';
  if (p.startsWith('/dashboard')) return 'dashboard';
  if (p.startsWith('/profile')) return 'profile';
  if (p.startsWith('/about')) return 'about';
  if (p.startsWith('/contact')) return 'contact';
  if (p.startsWith('/faq')) return 'faq';
  return 'other';
}

function shouldSkipPath(pathname: string): boolean {
  const p = (pathname || '/').toLowerCase();
  // Never pollute public traffic stats with admin panel navigation
  if (p.startsWith('/admin') || p.startsWith('/store/admin')) return true;
  if (p.startsWith('/device-auth')) return true;
  return false;
}

function makeEventId(prefix: string): string {
  return `${prefix}_${Date.now()}_${randomShortId(6)}`;
}

async function writeAnalyticsEvent(payload: Omit<SiteAnalyticsEventDoc, 'id' | 'dateKey' | 'createdAt'>): Promise<void> {
  const now = Date.now();
  const dateKey = getAnalyticsDateKey(now);
  const id = makeEventId('evt');
  const docData: SiteAnalyticsEventDoc = {
    id,
    ...payload,
    dateKey,
    createdAt: now,
  };
  await setDoc(doc(db, 'site_analytics_events', id), docData);
}

/**
 * Tracks a route page view, counting unique sessions and new vs returning visitors.
 * Fails silently so analytics never block or disturb users.
 */
export async function trackPageView(pathname: string): Promise<void> {
  if (!isBrowser() || isBot() || shouldSkipPath(pathname)) return;

  try {
    const pageKey = normalizePageKey(pathname);
    const isQrScan = pageKey === 'upload_qr';
    const { visitorTag, isNewSession, isNewVisitor } = getOrCreateVisitorSession();

    // Prevent repeated writes for identical routes within 60s (avoids React StrictMode & tab bounce inflation)
    const lastKey = `${pathname}`;
    const rawVisited = sessionStorage.getItem(S_VISITED_PATHS_KEY);
    const visitedMap: Record<string, number> = rawVisited ? JSON.parse(rawVisited) : {};
    const now = Date.now();
    if (!isNewSession && visitedMap[lastKey] && now - visitedMap[lastKey] < 60000) {
      return;
    }
    visitedMap[lastKey] = now;
    // Keep map compact
    const keys = Object.keys(visitedMap);
    if (keys.length > 25) {
      delete visitedMap[keys[0]];
    }
    sessionStorage.setItem(S_VISITED_PATHS_KEY, JSON.stringify(visitedMap));

    const dateKey = getAnalyticsDateKey(now);
    const device = detectDevice();
    const source = detectSource();
    const browser = detectBrowser();

    const dailyPatch: Record<string, any> = {
      date: dateKey,
      pageViews: increment(1),
      pages: {
        [pageKey]: increment(1),
      },
      updatedAt: now,
    };

    if (isNewSession) {
      dailyPatch.visits = increment(1);
      if (isNewVisitor) {
        dailyPatch.newVisitors = increment(1);
      } else {
        dailyPatch.returningVisitors = increment(1);
      }
      dailyPatch.devices = { [device]: increment(1) };
      dailyPatch.sources = { [source]: increment(1) };
    }

    if (isQrScan) {
      dailyPatch.qrScans = increment(1);
    }

    await setDoc(doc(db, 'site_analytics_daily', dateKey), dailyPatch, { merge: true });

    if (isNewSession || isQrScan) {
      const safePath = pathname.slice(0, 120);
      await writeAnalyticsEvent({
        type: isQrScan ? 'qr_scan' : 'visit',
        visitorTag,
        isNew: isNewVisitor,
        page: pageKey,
        path: safePath,
        device,
        source,
        browser,
      });
    }
  } catch {
    // Analytics must never interrupt normal user experience
  }
}

/**
 * Tracks when a visitor opens a specific free/studio tool.
 * Cooldown (60s per tool per tab) prevents accidental spam.
 */
export async function trackToolOpen(
  toolSlug: string,
  toolTitle: string,
  toolCategory: string
): Promise<void> {
  if (!isBrowser() || isBot()) return;

  try {
    const safeSlug = sanitizeKey(toolSlug, 64);
    const now = Date.now();

    const rawTs = sessionStorage.getItem(S_TOOL_TS_KEY);
    const toolTsMap: Record<string, number> = rawTs ? JSON.parse(rawTs) : {};
    if (toolTsMap[safeSlug] && now - toolTsMap[safeSlug] < 60_000) {
      return;
    }
    toolTsMap[safeSlug] = now;
    sessionStorage.setItem(S_TOOL_TS_KEY, JSON.stringify(toolTsMap));

    const { visitorTag, isNewVisitor } = getOrCreateVisitorSession();
    const dateKey = getAnalyticsDateKey(now);
    const device = detectDevice();
    const source = detectSource();
    const browser = detectBrowser();

    await setDoc(
      doc(db, 'site_analytics_daily', dateKey),
      {
        date: dateKey,
        toolOpens: increment(1),
        tools: {
          [safeSlug]: increment(1),
        },
        updatedAt: now,
      },
      { merge: true }
    );

    await writeAnalyticsEvent({
      type: 'tool_open',
      visitorTag,
      isNew: isNewVisitor,
      page: 'tools',
      path: `/tools?tool=${toolSlug}`.slice(0, 120),
      toolSlug: safeSlug,
      toolTitle: (toolTitle || toolSlug).slice(0, 120),
      toolCategory: sanitizeKey(toolCategory || 'general', 40),
      device,
      source,
      browser,
    });
  } catch {
    // Fail silently
  }
}

/**
 * Admin-only read helper: fetches daily rollup documents for the last N days
 * plus the most recent anonymous activity events.
 */
export async function fetchWebsiteAnalytics(days: number = 30): Promise<{
  daily: SiteAnalyticsDailyDoc[];
  recentEvents: SiteAnalyticsEventDoc[];
}> {
  const safeDays = Math.max(1, Math.min(90, Math.round(days)));
  const startDateKey = getAnalyticsDateKey(Date.now() - (safeDays - 1) * 86_400_000);

  const dailyQuery = query(
    collection(db, 'site_analytics_daily'),
    where('date', '>=', startDateKey),
    orderBy('date', 'asc'),
    limit(safeDays + 2)
  );

  const eventsQuery = query(
    collection(db, 'site_analytics_events'),
    orderBy('createdAt', 'desc'),
    limit(50)
  );

  const [dailySnap, eventsSnap] = await Promise.all([
    getDocs(dailyQuery),
    getDocs(eventsQuery),
  ]);

  const daily = dailySnap.docs.map((d) => ({
    ...(d.data() as SiteAnalyticsDailyDoc),
    date: d.id,
  }));

  const recentEvents = eventsSnap.docs.map((d) => ({
    ...(d.data() as SiteAnalyticsEventDoc),
    id: d.id,
  }));

  return { daily, recentEvents };
}
