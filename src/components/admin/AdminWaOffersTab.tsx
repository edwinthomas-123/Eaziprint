import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { collection, getDocs, limit, query } from 'firebase/firestore';
import toast from 'react-hot-toast';
import {
  BellRing,
  CheckCircle2,
  Clock,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  Megaphone,
  RefreshCw,
  Save,
  Send,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import { db } from '../../firebase';
import { PARTNER_PLANS, Shop, SubscriptionPlanId } from '../../types';
import { normalizeWaPhoneClient } from '../../utils/whatsappUtils';

interface Props {
  getAdminHeaders: () => Promise<Record<string, string>>;
}

interface PartnerRow {
  phone: string;
  name?: string;
  status?: string;
  partnerCode?: string;
}

type InnerTab = 'reminders' | 'offers';
type ExpiryBucket = 'all' | 'tomorrow' | 'soon_3d' | 'expired';
type AudienceMode =
  | 'verified_shops'
  | 'active_partners'
  | 'both'
  | 'paid_shops'
  | 'free_shops'
  | 'expiring_soon';

const DEFAULT_REMINDER_TEXT =
  'Hi {{SHOP_NAME}}, your EaziPrints {{PLAN}} ends tomorrow! ⚠️\n\nRecharge today for uninterrupted auto-prints & instant UPI orders:\nhttps://eaziprints.com/pricing';

function getShopExpiryMs(shop: Shop): number | null {
  const raw: unknown = shop.subscription?.periodEnd || shop.subscription?.nextBillingAt;
  if (!raw) return null;
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'object' && 'seconds' in raw && typeof (raw as { seconds?: unknown }).seconds === 'number') {
    return (raw as { seconds: number }).seconds * 1000;
  }
  const parsed = Date.parse(String(raw));
  return Number.isFinite(parsed) ? parsed : null;
}

function getPlanLabel(shop: Shop): string {
  const pid = String(shop.plan || shop.subscription?.plan || 'free').toLowerCase() as SubscriptionPlanId;
  return PARTNER_PLANS[pid]?.name || pid.toUpperCase();
}

function isPaidShop(shop: Shop): boolean {
  const pid = String(shop.plan || shop.subscription?.plan || 'free').toLowerCase();
  return pid !== 'free' && pid !== '';
}

function formatDateTime(ms?: number | null): string {
  if (!ms) return '—';
  try {
    return new Date(ms).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

export function AdminWaOffersTab({ getAdminHeaders }: Props) {
  const [innerTab, setInnerTab] = useState<InnerTab>('reminders');
  const [loading, setLoading] = useState(true);
  const [shops, setShops] = useState<Shop[]>([]);
  const [partners, setPartners] = useState<PartnerRow[]>([]);
  const [optOutPhones, setOptOutPhones] = useState<Set<string>>(new Set());

  // Reminder settings & selection
  const [expiryFilter, setExpiryFilter] = useState<ExpiryBucket>('tomorrow');
  const [selectedShopIds, setSelectedShopIds] = useState<Set<string>>(new Set());
  const [reminderEnabled, setReminderEnabled] = useState(true);
  const [reminderText, setReminderText] = useState(DEFAULT_REMINDER_TEXT);
  const [reminderTemplateName, setReminderTemplateName] = useState('');
  const [reminderTemplateLang, setReminderTemplateLang] = useState('en');
  const [savingReminderCfg, setSavingReminderCfg] = useState(false);
  const [sendingReminders, setSendingReminders] = useState(false);
  const [sendingSingleId, setSendingSingleId] = useState<string | null>(null);
  const [reminderSummary, setReminderSummary] = useState<{
    sent: number;
    failed: number;
    errors: string[];
  } | null>(null);

  // Offer broadcast state
  const [audience, setAudience] = useState<AudienceMode>('active_partners');
  const [offerTitle, setOfferTitle] = useState('Partner Store Opened For You!');
  const [offerDiscount, setOfferDiscount] = useState('50% Discount — Only for Partners');
  const [offerBody, setOfferBody] = useState(
    'Hi {{NAME}}, our new EaziPrints Partner Store is now live with exclusive tools, branding kits, and discounts only for registered partners.'
  );
  const [offerRedirectUrl, setOfferRedirectUrl] = useState('https://eaziprints.com');
  const [offerTemplateName, setOfferTemplateName] = useState('');
  const [offerTemplateLang, setOfferTemplateLang] = useState('en');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [mediaId, setMediaId] = useState('');
  const [mediaFilename, setMediaFilename] = useState('');
  const [mediaPreviewUrl, setMediaPreviewUrl] = useState('');
  const [sendingOffer, setSendingOffer] = useState(false);
  const [offerSummary, setOfferSummary] = useState<{
    sent: number;
    failed: number;
    errors: string[];
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [shopsSnap, partnersSnap, optOutSnap, headers] = await Promise.all([
        getDocs(query(collection(db, 'shops'), limit(1000))),
        getDocs(query(collection(db, 'wa_partners'), limit(500))).catch(() => null),
        getDocs(query(collection(db, 'wa_opt_outs'), limit(1000))).catch(() => null),
        getAdminHeaders(),
      ]);

      const shopList = shopsSnap.docs.map((d) => ({ id: d.id, ...d.data() } as Shop));
      setShops(shopList);

      if (partnersSnap) {
        setPartners(
          partnersSnap.docs.map((d) => {
            const data = d.data() as any;
            return {
              phone: normalizeWaPhoneClient(data.phone || d.id),
              name: data.name || '',
              status: data.status || 'active',
              partnerCode: data.partnerCode || '',
            };
          })
        );
      }

      if (optOutSnap) {
        const set = new Set<string>();
        optOutSnap.docs.forEach((d) => {
          const norm = normalizeWaPhoneClient((d.data() as any)?.phone || d.id);
          if (norm) set.add(norm);
        });
        setOptOutPhones(set);
      }

      const cfgRes = await fetch('/api/admin/whatsapp/automation', { headers });
      if (cfgRes.ok) {
        const data = await cfgRes.json();
        const cfg = data?.config;
        if (cfg) {
          if (typeof cfg.expiryReminderEnabled === 'boolean') {
            setReminderEnabled(cfg.expiryReminderEnabled);
          }
          if (typeof cfg.expiryReminderText === 'string' && cfg.expiryReminderText.trim()) {
            setReminderText(cfg.expiryReminderText);
          }
          if (typeof cfg.expiryReminderTemplateName === 'string') {
            setReminderTemplateName(cfg.expiryReminderTemplateName);
          }
          if (typeof cfg.expiryReminderTemplateLang === 'string' && cfg.expiryReminderTemplateLang.trim()) {
            setReminderTemplateLang(cfg.expiryReminderTemplateLang);
          }
        }
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load reminder & offer data');
    } finally {
      setLoading(false);
    }
  }, [getAdminHeaders]);

  const didInitialLoadRef = useRef(false);
  useEffect(() => {
    if (didInitialLoadRef.current) return;
    didInitialLoadRef.current = true;
    void loadData();
  }, [loadData]);

  useEffect(() => {
    return () => {
      if (mediaPreviewUrl) URL.revokeObjectURL(mediaPreviewUrl);
    };
  }, [mediaPreviewUrl]);

  const nowMs = Date.now();
  const DAY_MS = 24 * 60 * 60 * 1000;

  const classifiedShops = useMemo(() => {
    return shops.map((s) => {
      const expiryMs = getShopExpiryMs(s);
      const waPhone = normalizeWaPhoneClient(s.whatsappPhone || s.phone);
      const verified = Boolean(waPhone);
      const optedOut = Boolean(waPhone && optOutPhones.has(waPhone));
      const paid = isPaidShop(s);
      const diffMs = expiryMs ? expiryMs - nowMs : null;

      let bucket: 'tomorrow' | 'soon_3d' | 'expired' | 'ok' | 'none' = 'none';
      if (diffMs !== null) {
        if (diffMs > 0 && diffMs <= DAY_MS) bucket = 'tomorrow';
        else if (diffMs > DAY_MS && diffMs <= 3 * DAY_MS) bucket = 'soon_3d';
        else if (diffMs <= 0 && paid) bucket = 'expired';
        else bucket = 'ok';
      }
      return { shop: s, expiryMs, diffMs, bucket, waPhone, verified, optedOut, paid, planLabel: getPlanLabel(s) };
    });
  }, [shops, optOutPhones, nowMs]);

  const counts = useMemo(() => {
    let tomorrow = 0;
    let soon3d = 0;
    let expired = 0;
    let verifiedCount = 0;
    classifiedShops.forEach((c) => {
      if (c.bucket === 'tomorrow') tomorrow++;
      if (c.bucket === 'soon_3d') soon3d++;
      if (c.bucket === 'expired') expired++;
      if (c.verified) verifiedCount++;
    });
    return { tomorrow, soon3d, expired, verifiedCount };
  }, [classifiedShops]);

  const visibleShops = useMemo(() => {
    const list = classifiedShops.filter((c) => {
      if (expiryFilter === 'all') return true;
      return c.bucket === expiryFilter;
    });
    return list.sort((a, b) => {
      if (a.expiryMs && b.expiryMs) return a.expiryMs - b.expiryMs;
      if (a.expiryMs) return -1;
      if (b.expiryMs) return 1;
      return String(a.shop.name || '').localeCompare(String(b.shop.name || ''));
    });
  }, [classifiedShops, expiryFilter]);

  const toggleShop = (shopId: string) => {
    setSelectedShopIds((prev) => {
      const next = new Set(prev);
      if (next.has(shopId)) next.delete(shopId);
      else next.add(shopId);
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    const eligibleIds = visibleShops.filter((c) => c.verified && !c.optedOut).map((c) => c.shop.id);
    if (eligibleIds.length === 0) return;
    const allSelected = eligibleIds.every((id) => selectedShopIds.has(id));
    setSelectedShopIds((prev) => {
      const next = new Set(prev);
      eligibleIds.forEach((id) => (allSelected ? next.delete(id) : next.add(id)));
      return next;
    });
  };

  const handleSaveReminderDefaults = async () => {
    setSavingReminderCfg(true);
    try {
      const headers = await getAdminHeaders();
      const res = await fetch('/api/admin/whatsapp/automation', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          expiryReminderEnabled: reminderEnabled,
          expiryReminderText: reminderText.trim(),
          expiryReminderTemplateName: reminderTemplateName.trim(),
          expiryReminderTemplateLang: reminderTemplateLang.trim() || 'en',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Could not save reminder settings');
      toast.success('Reminder defaults saved');
    } catch (err: any) {
      toast.error(err?.message || 'Save failed');
    } finally {
      setSavingReminderCfg(false);
    }
  };

  const sendRemindersFor = async (
    targets: Array<{ shopId: string; shopName: string; phone: string; planLabel: string }>,
    singleId?: string
  ) => {
    if (targets.length === 0) {
      toast.error('Select at least one opted-in shop with a phone number.');
      return;
    }
    if (singleId) setSendingSingleId(singleId);
    else setSendingReminders(true);
    setReminderSummary(null);

    try {
      const headers = await getAdminHeaders();
      const res = await fetch('/api/admin/whatsapp/send-expiry-reminders', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipients: targets,
          messageTemplate: reminderText,
          templateName: reminderTemplateName.trim(),
          templateLanguage: reminderTemplateLang.trim() || 'en',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to send reminders');

      const errs = Array.isArray(data.results)
        ? data.results
            .filter((r: any) => !r.ok)
            .slice(0, 8)
            .map((r: any) => `${r.phone || r.shopId}: ${r.error || 'Failed'}`)
        : [];
      setReminderSummary({ sent: data.sent || 0, failed: data.failed || 0, errors: errs });
      if (data.sent > 0) {
        toast.success(`Sent ${data.sent} reminder${data.sent === 1 ? '' : 's'}`);
        const sentIds = new Set(
          (data.results || []).filter((r: any) => r.ok && r.shopId).map((r: any) => r.shopId)
        );
        const now = Date.now();
        setShops((prev) =>
          prev.map((s) => (sentIds.has(s.id) ? { ...s, lastExpiryReminderAt: now } : s))
        );
      } else {
        toast.error('No reminders delivered. Check error details below.');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Reminder send failed');
    } finally {
      setSendingSingleId(null);
      setSendingReminders(false);
    }
  };

  // Deduplicated audience recipients for offer broadcast
  const offerRecipients = useMemo(() => {
    const byPhone = new Map<string, { phone: string; name: string; shopName?: string }>();
    const add = (rawPhone: string, name: string, shopName?: string) => {
      const phone = normalizeWaPhoneClient(rawPhone);
      if (!phone || optOutPhones.has(phone) || byPhone.has(phone)) return;
      byPhone.set(phone, { phone, name: name || shopName || 'Partner', ...(shopName ? { shopName } : {}) });
    };

    const includeShops =
      audience === 'verified_shops' ||
      audience === 'both' ||
      audience === 'paid_shops' ||
      audience === 'free_shops' ||
      audience === 'expiring_soon';
    const includePartners = audience === 'active_partners' || audience === 'both';

    if (includeShops) {
      classifiedShops.forEach((c) => {
        if (!c.verified || c.optedOut) return;
        if (audience === 'paid_shops' && !c.paid) return;
        if (audience === 'free_shops' && c.paid) return;
        if (audience === 'expiring_soon' && c.bucket !== 'tomorrow' && c.bucket !== 'soon_3d') return;
        add(c.waPhone, c.shop.name || 'Partner', c.shop.name);
      });
    }

    if (includePartners) {
      partners.forEach((p) => {
        if (p.status === 'paused' || !p.phone) return;
        add(p.phone, p.name || 'Partner');
      });
    }

    return Array.from(byPhone.values());
  }, [audience, classifiedShops, partners, optOutPhones]);

  const handleImageUpload = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      toast.error('Please upload an image file (JPG, PNG, or WebP).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Image must be under 5 MB.');
      return;
    }
    setUploadingImage(true);
    try {
      const headers = await getAdminHeaders();
      const form = new FormData();
      form.append('file', file);
      const res = await fetch('/api/admin/whatsapp/upload-template-media', {
        method: 'POST',
        headers,
        body: form,
      });
      const data = await res.json();
      if (!res.ok || !data.success || !data.mediaId) {
        throw new Error(data.error || 'Image upload to Meta failed');
      }
      if (mediaPreviewUrl) URL.revokeObjectURL(mediaPreviewUrl);
      setMediaPreviewUrl(URL.createObjectURL(file));
      setMediaId(String(data.mediaId));
      setMediaFilename(data.filename || file.name);
      toast.success('Image uploaded to WhatsApp Cloud!');
    } catch (err: any) {
      toast.error(err?.message || 'Upload failed');
    } finally {
      setUploadingImage(false);
    }
  };

  const clearUploadedImage = () => {
    if (mediaPreviewUrl) URL.revokeObjectURL(mediaPreviewUrl);
    setMediaPreviewUrl('');
    setMediaId('');
    setMediaFilename('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSendOffer = async () => {
    const trimmedRedirect = offerRedirectUrl.trim();
    if (trimmedRedirect && !/^https?:\/\/\S+$/i.test(trimmedRedirect)) {
      toast.error('Redirect link must start with https:// or http://');
      return;
    }
    if (!offerTitle.trim() && !offerBody.trim()) {
      toast.error('Enter an offer headline or message body.');
      return;
    }
    if (offerRecipients.length === 0) {
      toast.error('No eligible recipients in the selected audience.');
      return;
    }

    setSendingOffer(true);
    setOfferSummary(null);
    try {
      const headers = await getAdminHeaders();
      const res = await fetch('/api/admin/whatsapp/send-offer-broadcast', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: offerTitle.trim(),
          discountText: offerDiscount.trim(),
          body: offerBody.trim(),
          redirectUrl: trimmedRedirect,
          mediaId,
          templateName: offerTemplateName.trim(),
          templateLanguage: offerTemplateLang.trim() || 'en',
          recipients: offerRecipients,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Broadcast failed');

      const errs = Array.isArray(data.results)
        ? data.results
            .filter((r: any) => !r.ok)
            .slice(0, 8)
            .map((r: any) => `${r.phone || 'unknown'}: ${r.error || 'Failed'}`)
        : [];
      setOfferSummary({ sent: data.sent || 0, failed: data.failed || 0, errors: errs });
      if (data.sent > 0) {
        toast.success(`Offer sent to ${data.sent} recipient${data.sent === 1 ? '' : 's'}`);
      } else {
        toast.error('No messages delivered. Check Meta error details below.');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to send offer broadcast');
    } finally {
      setSendingOffer(false);
    }
  };

  const previewText = useMemo(() => {
    const parts: string[] = [];
    if (offerTitle.trim()) parts.push(offerTitle.trim());
    if (offerDiscount.trim()) parts.push(`🔥 ${offerDiscount.trim()}`);
    if (offerBody.trim()) {
      parts.push(
        offerBody
          .trim()
          .replace(/\{\{\s*NAME\s*\}\}/gi, 'Rahul')
          .replace(/\{\{\s*SHOP_NAME\s*\}\}/gi, 'Star Print Hub')
      );
    }
    if (offerRedirectUrl.trim()) parts.push(`👉 ${offerRedirectUrl.trim()}`);
    return parts.join('\n\n');
  }, [offerTitle, offerDiscount, offerBody, offerRedirectUrl]);

  return (
    <div className="space-y-5">
      {/* Header Switcher */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
          <button
            type="button"
            onClick={() => setInnerTab('reminders')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition inline-flex items-center gap-1.5 cursor-pointer ${
              innerTab === 'reminders' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <BellRing className="w-3.5 h-3.5" />
            <span>Expiry Reminders</span>
          </button>
          <button
            type="button"
            onClick={() => setInnerTab('offers')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition inline-flex items-center gap-1.5 cursor-pointer ${
              innerTab === 'offers' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Megaphone className="w-3.5 h-3.5" />
            <span>New Offers &amp; Updates</span>
          </button>
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-600 tabular-nums">
          <span>
            Shops with number: <strong className="text-slate-900">{counts.verifiedCount}</strong>
          </span>
          <span className="text-slate-300">|</span>
          <span>
            Active partners:{' '}
            <strong className="text-slate-900">{partners.filter((p) => p.status !== 'paused').length}</strong>
          </span>
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Meta 24h Window Reminder */}
      <div className="bg-amber-50/70 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-900 leading-relaxed">
        <strong>Meta delivery note:</strong> Free-form text/images reach contacts who messaged your WhatsApp within the last 24 hours. For shops or partners outside that 24-hour window, enter an approved Meta Utility/Marketing <strong>template name</strong> below so Meta delivers reliably.
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 flex items-center justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-emerald-600" />
        </div>
      ) : innerTab === 'reminders' ? (
        <div className="space-y-5">
          {/* Metric Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { id: 'tomorrow' as ExpiryBucket, label: 'Expiring Tomorrow', count: counts.tomorrow, tone: 'text-amber-700' },
              { id: 'soon_3d' as ExpiryBucket, label: 'Expiring in 3 Days', count: counts.soon3d, tone: 'text-slate-900' },
              { id: 'expired' as ExpiryBucket, label: 'Expired (Paid)', count: counts.expired, tone: 'text-rose-700' },
              { id: 'all' as ExpiryBucket, label: 'All Shops', count: shops.length, tone: 'text-slate-900' },
            ].map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => {
                  setExpiryFilter(b.id);
                  setSelectedShopIds(new Set());
                }}
                className={`text-left bg-white rounded-xl border p-4 transition cursor-pointer ${
                  expiryFilter === b.id ? 'border-slate-900 ring-1 ring-slate-900' : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <p className="text-xs text-slate-500">{b.label}</p>
                <p className={`text-2xl font-bold mt-0.5 tabular-nums ${b.tone}`}>{b.count}</p>
              </button>
            ))}
          </div>

          {/* Reminder Message Composer */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Plan Expiry Reminder Message</h3>
                <p className="text-xs text-slate-500">
                  Supports <code className="bg-slate-100 px-1 rounded">{'{{SHOP_NAME}}'}</code> and{' '}
                  <code className="bg-slate-100 px-1 rounded">{'{{PLAN}}'}</code>.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={reminderEnabled}
                  onChange={(e) => setReminderEnabled(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span>Reminders enabled</span>
              </label>
            </div>

            <textarea
              rows={4}
              value={reminderText}
              onChange={(e) => setReminderText(e.target.value)}
              className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-200 focus:border-slate-400 outline-none leading-relaxed"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Meta Approved Template Name (optional, for &gt;24h)
                </label>
                <input
                  type="text"
                  value={reminderTemplateName}
                  onChange={(e) => setReminderTemplateName(e.target.value)}
                  placeholder="e.g. eaziprints_plan_expiry_reminder"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:border-slate-400 outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Template Language</label>
                <input
                  type="text"
                  value={reminderTemplateLang}
                  onChange={(e) => setReminderTemplateLang(e.target.value)}
                  placeholder="en"
                  className="w-full sm:w-40 px-3 py-2 text-xs rounded-lg border border-slate-200 focus:border-slate-400 outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={handleSaveReminderDefaults}
                disabled={savingReminderCfg}
                className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {savingReminderCfg ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>Save Default</span>
              </button>

              <button
                type="button"
                disabled={sendingReminders || selectedShopIds.size === 0}
                onClick={() => {
                  const targets = classifiedShops
                    .filter((c) => selectedShopIds.has(c.shop.id) && c.verified && !c.optedOut)
                    .map((c) => ({
                      shopId: c.shop.id,
                      shopName: c.shop.name || 'Print Shop',
                      phone: c.waPhone,
                      planLabel: c.planLabel,
                    }));
                  void sendRemindersFor(targets);
                }}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {sendingReminders ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                <span>Send to Selected ({selectedShopIds.size})</span>
              </button>
            </div>

            {reminderSummary && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs space-y-1">
                <p className="font-semibold text-slate-900">
                  Sent: <span className="text-emerald-700">{reminderSummary.sent}</span> · Failed:{' '}
                  <span className="text-rose-700">{reminderSummary.failed}</span>
                </p>
                {reminderSummary.errors.length > 0 && (
                  <ul className="text-[11px] text-rose-700 list-disc pl-4 space-y-0.5">
                    {reminderSummary.errors.map((e, i) => (
                      <li key={i}>{e}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          {/* Shops Table */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-900">
                Showing {visibleShops.length} shop{visibleShops.length === 1 ? '' : 's'}
              </p>
              <button
                type="button"
                onClick={toggleSelectAllVisible}
                className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
              >
                Select / Deselect all with number
              </button>
            </div>

            {visibleShops.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                No shops match this expiry filter right now.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs min-w-[740px]">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 font-medium bg-slate-50/70">
                      <th className="py-2.5 px-4 w-10"></th>
                      <th className="py-2.5 px-3">Shop</th>
                      <th className="py-2.5 px-3">WhatsApp</th>
                      <th className="py-2.5 px-3">Plan</th>
                      <th className="py-2.5 px-3">Expires</th>
                      <th className="py-2.5 px-3">Last Reminded</th>
                      <th className="py-2.5 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    {visibleShops.map((c) => {
                      const canSend = c.verified && !c.optedOut;
                      return (
                        <tr key={c.shop.id} className="hover:bg-slate-50/60">
                          <td className="py-3 px-4">
                            <input
                              type="checkbox"
                              disabled={!canSend}
                              checked={selectedShopIds.has(c.shop.id)}
                              onChange={() => toggleShop(c.shop.id)}
                              className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 disabled:opacity-40"
                            />
                          </td>
                          <td className="py-3 px-3">
                            <p className="font-semibold text-slate-900">{c.shop.name || 'Unnamed Shop'}</p>
                            {c.shop.shopCode && (
                              <p className="text-[11px] text-slate-400 font-mono">{c.shop.shopCode}</p>
                            )}
                          </td>
                          <td className="py-3 px-3">
                            {c.verified ? (
                              <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                                <span>+{c.waPhone}</span>
                              </span>
                            ) : (
                              <span className="text-amber-700 font-medium">No Number</span>
                            )}
                            {c.optedOut && (
                              <span className="ml-2 text-[10px] font-semibold text-rose-600">STOP</span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-slate-700">{c.planLabel}</td>
                          <td className="py-3 px-3">
                            <span
                              className={`font-medium ${
                                c.bucket === 'expired'
                                  ? 'text-rose-700'
                                  : c.bucket === 'tomorrow'
                                  ? 'text-amber-700'
                                  : 'text-slate-700'
                              }`}
                            >
                              {formatDateTime(c.expiryMs)}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-slate-500">
                            {c.shop.lastExpiryReminderAt ? (
                              <span className="inline-flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                {formatDateTime(c.shop.lastExpiryReminderAt)}
                              </span>
                            ) : (
                              'Never'
                            )}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              disabled={!canSend || sendingSingleId === c.shop.id || sendingReminders}
                              onClick={() =>
                                void sendRemindersFor(
                                  [
                                    {
                                      shopId: c.shop.id,
                                      shopName: c.shop.name || 'Print Shop',
                                      phone: c.waPhone,
                                      planLabel: c.planLabel,
                                    },
                                  ],
                                  c.shop.id
                                )
                              }
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-[11px] font-semibold text-slate-800 inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              {sendingSingleId === c.shop.id ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Send className="w-3 h-3" />
                              )}
                              <span>Remind</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* ==================== NEW OFFERS & UPDATES ==================== */
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Send Offer or Product Update</h3>
                <p className="text-xs text-slate-500">
                  Promote partner store launches, exclusive discounts, and redirect links with an image banner.
                </p>
              </div>
              <span className="text-xs font-semibold text-emerald-700 tabular-nums shrink-0">
                {offerRecipients.length} eligible recipient{offerRecipients.length === 1 ? '' : 's'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Audience</label>
                <select
                  value={audience}
                  onChange={(e) => setAudience(e.target.value as AudienceMode)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white outline-none focus:border-slate-400"
                >
                  <option value="active_partners">All Active Partners</option>
                  <option value="verified_shops">All Shops with Number</option>
                  <option value="both">Both Shops &amp; Partners</option>
                  <option value="paid_shops">Paid Plan Shops Only</option>
                  <option value="free_shops">Free Plan Shops Only</option>
                  <option value="expiring_soon">Expiring Soon (≤ 3 Days)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Discount Highlight</label>
                <input
                  type="text"
                  value={offerDiscount}
                  onChange={(e) => setOfferDiscount(e.target.value)}
                  placeholder="50% Discount — Only for Partners"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:border-slate-400 outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Offer Headline</label>
              <input
                type="text"
                value={offerTitle}
                onChange={(e) => setOfferTitle(e.target.value)}
                placeholder="Partner Store Opened For You!"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:border-slate-400 outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Message Body{' '}
                <span className="font-normal text-slate-400">
                  (supports {'{{NAME}}'} and {'{{SHOP_NAME}}'})
                </span>
              </label>
              <textarea
                rows={4}
                value={offerBody}
                onChange={(e) => setOfferBody(e.target.value)}
                className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-200 focus:border-slate-400 outline-none leading-relaxed"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Redirect Link</label>
              <input
                type="url"
                value={offerRedirectUrl}
                onChange={(e) => setOfferRedirectUrl(e.target.value)}
                placeholder="https://eaziprints.com/store"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:border-slate-400 outline-none"
              />
            </div>

            {/* Image Upload */}
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0 overflow-hidden">
                  {mediaPreviewUrl ? (
                    <img src={mediaPreviewUrl} alt="Banner preview" className="w-full h-full object-cover" />
                  ) : (
                    <ImageIcon className="w-4 h-4 text-slate-400" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 truncate">
                    {mediaFilename || 'Banner Image (optional)'}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {mediaId ? (
                      <span className="text-emerald-700 inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" /> Ready for WhatsApp Cloud
                      </span>
                    ) : (
                      'JPG, PNG, or WebP under 5 MB'
                    )}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleImageUpload(f);
                  }}
                />
                {mediaId && (
                  <button
                    type="button"
                    onClick={clearUploadedImage}
                    className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 cursor-pointer"
                    title="Remove image"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  disabled={uploadingImage}
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {uploadingImage ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                  <span>{mediaId ? 'Change Image' : 'Upload Image'}</span>
                </button>
              </div>
            </div>

            {/* Optional Meta template for >24h */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Meta Approved Template Name (optional, for &gt;24h)
                </label>
                <input
                  type="text"
                  value={offerTemplateName}
                  onChange={(e) => setOfferTemplateName(e.target.value)}
                  placeholder="e.g. eaziprints_partner_store_offer"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:border-slate-400 outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Template Language</label>
                <input
                  type="text"
                  value={offerTemplateLang}
                  onChange={(e) => setOfferTemplateLang(e.target.value)}
                  placeholder="en"
                  className="w-full sm:w-40 px-3 py-2 text-xs rounded-lg border border-slate-200 focus:border-slate-400 outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-end pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={sendingOffer || offerRecipients.length === 0}
                onClick={handleSendOffer}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {sendingOffer ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                <span>
                  {sendingOffer
                    ? 'Sending broadcast…'
                    : `Send to ${offerRecipients.length} Recipient${offerRecipients.length === 1 ? '' : 's'}`}
                </span>
              </button>
            </div>

            {offerSummary && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1">
                <p className="font-semibold text-slate-900">
                  Delivered: <span className="text-emerald-700">{offerSummary.sent}</span> · Failed:{' '}
                  <span className="text-rose-700">{offerSummary.failed}</span>
                </p>
                {offerSummary.errors.length > 0 && (
                  <ul className="text-[11px] text-rose-700 list-disc pl-4 space-y-0.5">
                    {offerSummary.errors.map((e, i) => (
                      <li key={i}>{e}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          {/* Live WhatsApp Preview */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 lg:sticky lg:top-4">
            <p className="text-xs font-bold text-slate-900">WhatsApp Preview</p>
            <div className="rounded-xl bg-[#efeae2] p-3.5">
              <div className="bg-white rounded-xl rounded-tl-sm shadow-xs overflow-hidden max-w-[290px]">
                {mediaPreviewUrl ? (
                  <img src={mediaPreviewUrl} alt="Offer preview" className="w-full max-h-44 object-cover" />
                ) : (
                  <div className="h-24 bg-slate-100 flex items-center justify-center text-[11px] text-slate-400">
                    No banner image attached
                  </div>
                )}
                <div className="p-3 text-xs text-slate-800 whitespace-pre-wrap leading-relaxed break-words">
                  {previewText || 'Your message preview appears here…'}
                </div>
                {offerRedirectUrl.trim() && /^https?:\/\/\S+$/i.test(offerRedirectUrl.trim()) && (
                  <div className="border-t border-slate-100 px-3 py-2 flex items-center justify-center gap-1.5 text-[11px] font-semibold text-emerald-700">
                    <ExternalLink className="w-3 h-3" />
                    <span>Open Link</span>
                  </div>
                )}
              </div>
            </div>
            <p className="text-[11px] text-slate-500">
              Opted-out (STOP) contacts are automatically excluded from every broadcast.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
