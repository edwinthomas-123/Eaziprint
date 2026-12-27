import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import {
  AlertTriangle,
  BellRing,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  Link2,
  Loader2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Save,
  Search,
  Send,
  Trash2,
  Users,
  Video,
  X,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
} from 'firebase/firestore';
import { db } from '../../firebase';
import type { SpamFlagRecordClient } from './AdminSpamAlertsPanel';
import {
  WaAutomationConfig,
  WaEnquiryRule,
  WaPartnerRecord,
  buildPartnerReferralLink,
  downloadCsv,
  isValidPartnerCode,
  isValidUpiId,
  normalizeWaPhoneClient,
  sanitizeHttpUrl,
} from '../../utils/whatsappUtils';
import { PARTNER_PLANS, Shop, SubscriptionPlanId } from '../../types';
import { getFreeTrialStatus } from '../../utils/pricingAdjustment';

interface Props {
  getAdminHeaders: () => Promise<Record<string, string>>;
  spamFlags?: SpamFlagRecordClient[];
}

type InnerView = 'directory' | 'partner_flow' | 'enquiry_rules';

const STEP_LABELS: Record<WaPartnerRecord['step'], string> = {
  completed: 'Code Issued',
  awaiting_details: 'Awaiting Details',
  awaiting_area: 'Awaiting Area',
  awaiting_name: 'Awaiting Name',
  awaiting_upi: 'Awaiting UPI',
};

const SOURCE_LABELS: Record<string, string> = {
  whatsapp_button: 'PARTNER UP button',
  whatsapp_reply: 'WhatsApp reply',
  admin_manual: 'Added manually',
};

const REFERRAL_COMMISSION_MIN_PLAN_PRICE = 499;

const SPAM_SIGNAL_LABELS: Record<string, string> = {
  usb_printer_serial: 'USB Printer Serial',
  printer_id: 'Printer ID',
  printer_profile: 'Same Printer & District',
  machine_guid: 'Machine GUID',
  bios_uuid: 'BIOS UUID',
  board_serial: 'Motherboard Serial',
  device_token: 'Device ID',
  browser_fp: 'Browser Hardware ID',
  phone_number: 'Phone History',
};

const VIRTUAL_PRINTER_CLIENT_RE =
  /\b(microsoft\s+print\s+to\s+pdf|microsoft\s+xps|onenote|fax|send\s+to\s+onenote|adobe\s+pdf|foxit\s+.*pdf|pdfcreator|cutepdf|anydesk|teamviewer|virtual|save\s+as\s+pdf|google\s+cloud\s+print|root\s+print\s+queue)\b/i;

function getShopPlanPrice(shop: Shop): number {
  const pid = String(shop.plan || shop.subscription?.plan || 'free').toLowerCase() as SubscriptionPlanId;
  if (pid === 'business_plus') {
    const custom = Number(shop.businessPlusPrice || shop.subscription?.customBusinessPlusPrice || 0);
    return custom > 0 ? custom : PARTNER_PLANS.business_plus.price;
  }
  return PARTNER_PLANS[pid]?.price ?? 0;
}

function isCommissionEligibleShop(shop: Shop): boolean {
  const pid = String(shop.plan || shop.subscription?.plan || 'free').toLowerCase();
  if (!pid || pid === 'free' || pid === 'starter') return false;
  return getShopPlanPrice(shop) >= REFERRAL_COMMISSION_MIN_PLAN_PRICE;
}

function renderPreviewTemplate(
  cfg: WaAutomationConfig,
  sample: { name: string; area: string; upi: string; code: string }
): string {
  const videoUrl = sanitizeHttpUrl(cfg.partnerVideoUrl) || 'https://youtu.be/ouVW9A6F_J8';
  const refLink = buildPartnerReferralLink(sample.code);
  const comm =
    (cfg.partnerCommissionInfo || '').trim() ||
    'We send ₹400 directly to your UPI ID after a referred shop changes to a paid plan (₹499 or above).';
  const raw = cfg.partnerSuccessTemplate || '';
  const hasRefLink = /\{\{\s*REF_LINK\s*\}\}/i.test(raw);
  const rendered = raw
    .replace(/\{\{\s*NAME\s*\}\}/gi, sample.name)
    .replace(/\{\{\s*AREA\s*\}\}/gi, sample.area)
    .replace(/\s*\|\s*UPI:\s*\{\{\s*UPI\s*\}\}/gi, sample.upi ? ` | UPI: ${sample.upi}` : '')
    .replace(/\{\{\s*UPI\s*\}\}/gi, sample.upi || 'Asked after first ₹499+ payment')
    .replace(/\{\{\s*CODE\s*\}\}/gi, sample.code)
    .replace(/\{\{\s*REF_LINK\s*\}\}/gi, refLink)
    .replace(/\{\{\s*VIDEO_URL\s*\}\}/gi, videoUrl)
    .replace(/\{\{\s*COMMISSION_INFO\s*\}\}/gi, comm);
  return hasRefLink ? rendered : `${rendered}\n\n🔗 *Your Referral Link:* ${refLink}`;
}

export function AdminWaPartnersTab({ getAdminHeaders, spamFlags }: Props) {
  const [innerView, setInnerView] = useState<InnerView>('directory');
  const [partners, setPartners] = useState<WaPartnerRecord[]>([]);
  const [shopRefCounts, setShopRefCounts] = useState<Record<string, number>>({});
  const [allShops, setAllShops] = useState<Shop[]>([]);
  const [referredShopsByCode, setReferredShopsByCode] = useState<Record<string, Shop[]>>({});
  const [expandedPartnerPhone, setExpandedPartnerPhone] = useState<string | null>(null);
  const [sendingAlertKey, setSendingAlertKey] = useState<string | null>(null);
  const [duplicatePayoutModal, setDuplicatePayoutModal] = useState<{
    partner: WaPartnerRecord;
    shop: Shop;
    matches: Array<{ shop: Shop; matchedPhone: string }>;
  } | null>(null);
  const [spamFlagsByShopId, setSpamFlagsByShopId] = useState<Record<string, SpamFlagRecordClient>>({});
  const [loading, setLoading] = useState(true);

  const [config, setConfig] = useState<WaAutomationConfig | null>(null);
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [savingConfig, setSavingConfig] = useState(false);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'in_progress' | 'paused'>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [resendingPhone, setResendingPhone] = useState<string | null>(null);
  const [runningFollowups, setRunningFollowups] = useState(false);
  const [sendingFollowupPhone, setSendingFollowupPhone] = useState<string | null>(null);
  const [confirmDeletePhone, setConfirmDeletePhone] = useState<string | null>(null);

  // Add / Edit Partner modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingPartner, setEditingPartner] = useState<WaPartnerRecord | null>(null);
  const [formPhone, setFormPhone] = useState('');
  const [formName, setFormName] = useState('');
  const [formArea, setFormArea] = useState('');
  const [formUpi, setFormUpi] = useState('');
  const [formCode, setFormCode] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formSendWa, setFormSendWa] = useState(true);
  const [submittingPartner, setSubmittingPartner] = useState(false);

  const loadPartnersAndShops = useCallback(async () => {
    setLoading(true);
    try {
      const [partnerSnap, shopSnap] = await Promise.all([
        getDocs(query(collection(db, 'wa_partners'), orderBy('updatedAt', 'desc'), limit(500))),
        getDocs(query(collection(db, 'shops'), limit(1000))).catch(() => null),
      ]);

      const rows: WaPartnerRecord[] = partnerSnap.docs.map((d) => ({
        ...(d.data() as WaPartnerRecord),
        phone: d.id,
      }));
      setPartners(rows);

      const counts: Record<string, number> = {};
      const byCode: Record<string, Shop[]> = {};
      const shopsList: Shop[] = [];
      if (shopSnap) {
        shopSnap.forEach((docSnap) => {
          const shopData = { id: docSnap.id, ...(docSnap.data() as any) } as Shop;
          shopsList.push(shopData);
          const code = String(shopData.referralCode || '').trim().toUpperCase();
          if (code) {
            counts[code] = (counts[code] || 0) + 1;
            if (!byCode[code]) byCode[code] = [];
            byCode[code].push(shopData);
          }
        });
      }
      Object.values(byCode).forEach((list) =>
        list.sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
      );
      setAllShops(shopsList);
      setShopRefCounts(counts);
      setReferredShopsByCode(byCode);

      // Push persisted partner codes & sessions into server memory so webhook stays 100% collision-free
      try {
        const headers = await getAdminHeaders();
        await fetch('/api/admin/whatsapp/partners/sync-codes', {
          method: 'POST',
          headers,
          body: JSON.stringify({ partners: rows }),
        });
      } catch {
        // Non-blocking
      }
    } catch (err: any) {
      toast.error(err?.message || 'Could not load partners');
    } finally {
      setLoading(false);
    }
  }, [getAdminHeaders]);

  const loadAutomationConfig = useCallback(async () => {
    setLoadingConfig(true);
    try {
      const headers = await getAdminHeaders();
      const resp = await fetch('/api/admin/whatsapp/automation', { headers });
      const data = await resp.json().catch(() => null);
      if (data?.success && data.config) {
        setConfig(data.config as WaAutomationConfig);
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load automation settings');
    } finally {
      setLoadingConfig(false);
    }
  }, [getAdminHeaders]);

  const didInitialLoadRef = useRef(false);
  useEffect(() => {
    if (didInitialLoadRef.current) return;
    didInitialLoadRef.current = true;
    loadPartnersAndShops();
    loadAutomationConfig();
  }, [loadPartnersAndShops, loadAutomationConfig]);

  useEffect(() => {
    if (Array.isArray(spamFlags)) {
      const map: Record<string, SpamFlagRecordClient> = {};
      spamFlags.forEach((rec) => {
        if (rec?.shopId && rec.status !== 'cleared') {
          map[rec.shopId] = rec;
        }
      });
      setSpamFlagsByShopId(map);
      return;
    }
    const q = query(collection(db, 'spam_account_flags'), limit(200));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const map: Record<string, SpamFlagRecordClient> = {};
        snap.forEach((d) => {
          const rec = { ...(d.data() as any), shopId: d.id } as SpamFlagRecordClient;
          if (rec.status !== 'cleared') {
            map[d.id] = rec;
          }
        });
        setSpamFlagsByShopId(map);
      },
      () => {}
    );
    return () => unsub();
  }, [spamFlags]);

  const copyText = (text: string, id: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedId(id);
      toast.success('Copied');
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1600);
    });
  };

  const stats = useMemo(() => {
    const total = partners.length;
    const completed = partners.filter((p) => p.step === 'completed' && p.partnerCode).length;
    const awaiting = partners.filter((p) => p.step !== 'completed' && p.status !== 'paused').length;
    let totalShopsReferred = 0;
    let paidReferred = 0;
    partners.forEach((p) => {
      const code = String(p.partnerCode || '').toUpperCase();
      if (!code) return;
      const list = referredShopsByCode[code] || [];
      totalShopsReferred += list.length;
      paidReferred += list.filter(
        (s) => isCommissionEligibleShop(s) && !spamFlagsByShopId[s.id]
      ).length;
    });
    return { total, completed, awaiting, totalShopsReferred, paidReferred };
  }, [partners, referredShopsByCode, spamFlagsByShopId]);

  const duplicateMatchesByShopId = useMemo(() => {
    const normalizePhoneKey = (raw: unknown): string => {
      const digits = String(raw || '').replace(/\D+/g, '');
      if (digits.length < 10) return '';
      return digits.slice(-10);
    };
    const shopsByPhone = new Map<string, Shop[]>();
    allShops.forEach((s) => {
      const keys = new Set<string>();
      const k1 = normalizePhoneKey(s.phone);
      const k2 = normalizePhoneKey(s.whatsappPhone);
      if (k1) keys.add(k1);
      if (k2) keys.add(k2);
      keys.forEach((k) => {
        const list = shopsByPhone.get(k);
        if (list) list.push(s);
        else shopsByPhone.set(k, [s]);
      });
    });

    const result: Record<string, Array<{ shop: Shop; matchedPhone: string }>> = {};
    allShops.forEach((s) => {
      const seenIds = new Set<string>();
      const matches: Array<{ shop: Shop; matchedPhone: string }> = [];
      const keys = new Set<string>();
      const k1 = normalizePhoneKey(s.phone);
      const k2 = normalizePhoneKey(s.whatsappPhone);
      if (k1) keys.add(k1);
      if (k2) keys.add(k2);
      keys.forEach((k) => {
        const group = shopsByPhone.get(k) || [];
        group.forEach((other) => {
          if (other.id === s.id || seenIds.has(other.id)) return;
          seenIds.add(other.id);
          matches.push({ shop: other, matchedPhone: k });
        });
      });
      if (matches.length > 0) {
        matches.sort((a, b) => Number(a.shop.createdAt || 0) - Number(b.shop.createdAt || 0));
        result[s.id] = matches;
      }
    });
    return result;
  }, [allShops]);

  const duplicatePrinterMatchesByShopId = useMemo(() => {
    const normDist = (raw: unknown) =>
      String(raw || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9 ]+/g, '')
        .replace(/\s+/g, ' ');
    const normPrinter = (raw: unknown) =>
      String(raw || '')
        .trim()
        .toUpperCase()
        .replace(/\s*\(COPY\s*\d+\)\s*/gi, '')
        .replace(/\s+/g, ' ');
    const isRealHardwareId = (raw: unknown, name: string) => {
      const s = String(raw || '').trim();
      if (s.length < 8 || /^prn_/i.test(s)) return false;
      const cid = s.toUpperCase().replace(/[^A-Z0-9]/g, '');
      const cname = name.toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (cname && cid === cname) return false;
      return /[0-9]/.test(cid) && cid.length >= 8;
    };

    const byKey = new Map<string, { label: string; shops: Shop[] }>();
    allShops.forEach((s) => {
      const printers = Array.isArray(s.printers) ? s.printers : [];
      const dist = normDist(s.district || s.city);
      const seenKeys = new Set<string>();
      printers.forEach((p: any) => {
        const pName = typeof p === 'string' ? p : String(p?.name || '');
        if (!pName || pName.length < 3 || VIRTUAL_PRINTER_CLIENT_RE.test(pName)) return;
        const cleanName = normPrinter(pName);
        const hwId =
          p && typeof p === 'object'
            ? p.serialNumber || p.usbSerial || p.deviceId || p.portName || p.id
            : '';
        if (isRealHardwareId(hwId, pName)) {
          const k = `id:${String(hwId).trim().toUpperCase()}`;
          if (!seenKeys.has(k)) {
            seenKeys.add(k);
            const entry = byKey.get(k) || { label: `Printer ID (${pName.trim()})`, shops: [] };
            entry.shops.push(s);
            byKey.set(k, entry);
          }
        }
        if (dist.length >= 3 && cleanName.length >= 4) {
          const k = `dp:${dist}|${cleanName}`;
          if (!seenKeys.has(k)) {
            seenKeys.add(k);
            const entry = byKey.get(k) || { label: pName.trim(), shops: [] };
            entry.shops.push(s);
            byKey.set(k, entry);
          }
        }
      });
    });

    const result: Record<string, Array<{ shop: Shop; label: string }>> = {};
    allShops.forEach((s) => {
      const printers = Array.isArray(s.printers) ? s.printers : [];
      const dist = normDist(s.district || s.city);
      const seenOther = new Set<string>();
      const hits: Array<{ shop: Shop; label: string }> = [];
      printers.forEach((p: any) => {
        const pName = typeof p === 'string' ? p : String(p?.name || '');
        if (!pName || pName.length < 3 || VIRTUAL_PRINTER_CLIENT_RE.test(pName)) return;
        const cleanName = normPrinter(pName);
        const hwId =
          p && typeof p === 'object'
            ? p.serialNumber || p.usbSerial || p.deviceId || p.portName || p.id
            : '';
        const candidateKeys: string[] = [];
        if (isRealHardwareId(hwId, pName)) candidateKeys.push(`id:${String(hwId).trim().toUpperCase()}`);
        if (dist.length >= 3 && cleanName.length >= 4) candidateKeys.push(`dp:${dist}|${cleanName}`);
        candidateKeys.forEach((k) => {
          const entry = byKey.get(k);
          if (!entry) return;
          entry.shops.forEach((other) => {
            if (other.id === s.id || seenOther.has(other.id)) return;
            seenOther.add(other.id);
            hits.push({ shop: other, label: entry.label });
          });
        });
      });
      if (hits.length > 0) {
        hits.sort((a, b) => Number(a.shop.createdAt || 0) - Number(b.shop.createdAt || 0));
        result[s.id] = hits;
      }
    });
    return result;
  }, [allShops]);

  const handleSendReferralAlert = async (
    partner: WaPartnerRecord,
    shop: Shop,
    type: 'signup' | 'reminder' | 'approved' | 'spam_locked'
  ) => {
    const key = `${partner.phone}_${shop.id}_${type}`;
    setSendingAlertKey(key);
    const pid = String(shop.plan || shop.subscription?.plan || 'free').toLowerCase() as SubscriptionPlanId;
    const planLabel = PARTNER_PLANS[pid]?.name || (pid === 'free' ? 'Free Plan' : pid.toUpperCase());
    try {
      const headers = await getAdminHeaders();
      const res = await fetch('/api/admin/whatsapp/partners/send-referral-alert', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type,
          shopId: shop.id,
          partnerPhone: partner.phone,
          partnerName: partner.name || 'Partner',
          partnerArea: partner.area || '',
          partnerCode: partner.partnerCode || '',
          partnerUpiId: partner.upiId || '',
          shopName: shop.name || 'Print Shop',
          planLabel,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Could not deliver WhatsApp message');
      }
      toast.success(
        type === 'approved'
          ? `Sent ₹400 Approved message to ${partner.name || partner.phone}`
          : type === 'spam_locked'
          ? `Sent locked referral notice to ${partner.name || partner.phone}`
          : type === 'signup'
          ? `Sent referral signup alert to ${partner.name || partner.phone}`
          : `Sent ₹400 reminder to ${partner.name || partner.phone}`
      );
    } catch (err: any) {
      toast.error(err?.message || 'WhatsApp send failed');
    } finally {
      setSendingAlertKey(null);
    }
  };

  const filteredPartners = useMemo(() => {
    const q = search.trim().toLowerCase();
    return partners.filter((p) => {
      if (statusFilter === 'completed' && p.step !== 'completed') return false;
      if (statusFilter === 'in_progress' && (p.step === 'completed' || p.status === 'paused')) return false;
      if (statusFilter === 'paused' && p.status !== 'paused') return false;
      if (!q) return true;
      return (
        String(p.phone || '').toLowerCase().includes(q) ||
        String(p.name || '').toLowerCase().includes(q) ||
        String(p.area || '').toLowerCase().includes(q) ||
        String(p.upiId || '').toLowerCase().includes(q) ||
        String(p.partnerCode || '').toLowerCase().includes(q)
      );
    });
  }, [partners, search, statusFilter]);

  const openAddModal = () => {
    setEditingPartner(null);
    setFormPhone('');
    setFormName('');
    setFormArea('');
    setFormUpi('');
    setFormCode('');
    setFormNotes('');
    setFormSendWa(true);
    setShowAddModal(true);
  };

  const openEditModal = (p: WaPartnerRecord) => {
    setEditingPartner(p);
    setFormPhone(p.phone);
    setFormName(p.name || '');
    setFormArea(p.area || '');
    setFormUpi(p.upiId || '');
    setFormCode(p.partnerCode || '');
    setFormNotes(p.notes || '');
    setFormSendWa(false);
    setShowAddModal(true);
  };

  const handleSavePartner = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPhone = normalizeWaPhoneClient(formPhone);
    if (!cleanPhone) {
      toast.error('Enter a valid mobile number (e.g. 9847012345).');
      return;
    }
    if (!formName.trim()) {
      toast.error('Partner name is required.');
      return;
    }
    if (!formArea.trim()) {
      toast.error('Area / City is required.');
      return;
    }
    if (formUpi.trim() && !isValidUpiId(formUpi.trim())) {
      toast.error('Enter a valid UPI ID (e.g. rahul@okicici).');
      return;
    }
    const cleanCustomCode = formCode.trim().toUpperCase();
    if (cleanCustomCode && !isValidPartnerCode(cleanCustomCode)) {
      toast.error('Partner code must be 2 letters + 3 digits (e.g. KL482).');
      return;
    }

    setSubmittingPartner(true);
    try {
      if (editingPartner) {
        if (cleanCustomCode) {
          const duplicate = partners.find(
            (p) =>
              p.phone !== editingPartner.phone &&
              String(p.partnerCode || '').toUpperCase() === cleanCustomCode
          );
          if (duplicate) {
            toast.error(`Code ${cleanCustomCode} is already used by ${duplicate.name || duplicate.phone}.`);
            setSubmittingPartner(false);
            return;
          }
        }
        const now = Date.now();
        const updates: Partial<WaPartnerRecord> = {
          name: formName.trim().slice(0, 120),
          area: formArea.trim().slice(0, 140),
          upiId: formUpi.trim().slice(0, 160),
          partnerCode: cleanCustomCode,
          notes: formNotes.trim().slice(0, 500),
          step: cleanCustomCode ? 'completed' : editingPartner.step,
          updatedAt: now,
          ...(cleanCustomCode && !editingPartner.completedAt ? { completedAt: now } : {}),
        };
        await updateDoc(doc(db, 'wa_partners', editingPartner.phone), updates);
        toast.success('Partner updated');
        setShowAddModal(false);
        await loadPartnersAndShops();
      } else {
        const headers = await getAdminHeaders();
        const existingCodes = partners
          .map((p) => String(p.partnerCode || '').toUpperCase())
          .filter((c) => isValidPartnerCode(c));
        const resp = await fetch('/api/admin/whatsapp/partners', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            phone: cleanPhone,
            name: formName.trim(),
            area: formArea.trim(),
            upiId: formUpi.trim(),
            partnerCode: cleanCustomCode || undefined,
            notes: formNotes.trim(),
            existingCodes,
            sendWhatsApp: formSendWa,
          }),
        });
        const data = await resp.json().catch(() => null);
        if (!resp.ok || !data?.success) {
          toast.error(data?.error || 'Could not create partner');
          return;
        }
        if (formSendWa && data.waSent) {
          toast.success(`Partner created (${data.partner.partnerCode}) & sent on WhatsApp!`);
        } else if (formSendWa && data.waError) {
          toast.success(`Partner created (${data.partner.partnerCode}). WhatsApp send note: ${data.waError}`);
        } else {
          toast.success(`Partner created with code ${data.partner.partnerCode}`);
        }
        setShowAddModal(false);
        await loadPartnersAndShops();
      }
    } catch (err: any) {
      toast.error(err?.message || 'Save failed');
    } finally {
      setSubmittingPartner(false);
    }
  };

  const handleResendCode = async (p: WaPartnerRecord) => {
    setResendingPhone(p.phone);
    try {
      const headers = await getAdminHeaders();
      const resp = await fetch(`/api/admin/whatsapp/partners/${encodeURIComponent(p.phone)}/resend`, {
        method: 'POST',
        headers,
      });
      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data?.success) {
        toast.error(data?.error || 'Could not resend WhatsApp message');
        return;
      }
      toast.success(`Sent code ${data.partnerCode} + setup video to ${p.name || p.phone}`);
      await loadPartnersAndShops();
    } catch (err: any) {
      toast.error(err?.message || 'Resend failed');
    } finally {
      setResendingPhone(null);
    }
  };

  const handleToggleStatus = async (p: WaPartnerRecord) => {
    const nextStatus = p.status === 'paused' ? 'active' : 'paused';
    try {
      await updateDoc(doc(db, 'wa_partners', p.phone), {
        status: nextStatus,
        updatedAt: Date.now(),
      });
      setPartners((prev) => prev.map((x) => (x.phone === p.phone ? { ...x, status: nextStatus } : x)));
      toast.success(nextStatus === 'active' ? 'Partner activated' : 'Partner paused');
    } catch (err: any) {
      toast.error(err?.message || 'Could not update status');
    }
  };

  const handleDeletePartner = async (phone: string) => {
    try {
      await deleteDoc(doc(db, 'wa_partners', phone));
      const headers = await getAdminHeaders();
      fetch(`/api/admin/whatsapp/partners/${encodeURIComponent(phone)}/remove-cache`, {
        method: 'POST',
        headers,
      }).catch(() => null);
      setPartners((prev) => prev.filter((x) => x.phone !== phone));
      setConfirmDeletePhone(null);
      toast.success('Partner removed');
    } catch (err: any) {
      toast.error(err?.message || 'Delete failed');
    }
  };

  const handleRun23hFollowups = async (singlePhone?: string) => {
    if (singlePhone) setSendingFollowupPhone(singlePhone);
    else setRunningFollowups(true);
    try {
      const headers = await getAdminHeaders();
      const resp = await fetch('/api/admin/whatsapp/partners/run-23h-followups', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(singlePhone ? { phone: singlePhone } : {}),
      });
      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data?.success) {
        throw new Error(data?.error || 'Could not run 23h follow-ups');
      }
      if (singlePhone) {
        if (data.sent > 0) {
          toast.success(data.imageUsed ? 'Sent 23h reminder with campaign image!' : 'Sent 23h reminder message!');
        } else if (data.failed > 0) {
          toast.error('Failed to deliver 23h reminder on WhatsApp');
        } else {
          toast.success('Skipped (partner already referred a shop)');
        }
      } else {
        toast.success(
          `23h Follow-Ups: Sent ${data.sent} · Skipped ${data.skipped} · Failed ${data.failed}${data.imageUsed ? ' (with image)' : ''}`
        );
      }
      await loadPartnersAndShops();
    } catch (err: any) {
      toast.error(err?.message || '23h follow-up failed');
    } finally {
      if (singlePhone) setSendingFollowupPhone(null);
      else setRunningFollowups(false);
    }
  };

  const handleExportCsv = () => {
    const headers = ['Partner Code', 'Referral Link', 'Name', 'Phone', 'Area', 'UPI ID', 'Step', 'Status', 'Shops Referred', '23h Reminder', 'Source', 'Updated At'];
    const rows = filteredPartners.map((p) => {
      const code = String(p.partnerCode || '').toUpperCase();
      return [
        code,
        code ? buildPartnerReferralLink(code) : '',
        p.name || '',
        p.phone,
        p.area || '',
        p.upiId || '',
        STEP_LABELS[p.step] || p.step,
        p.status,
        code ? shopRefCounts[code] || 0 : 0,
        p.followup23hSentAt
          ? p.followup23hError
            ? `Failed: ${p.followup23hError}`
            : new Date(p.followup23hSentAt).toLocaleString('en-IN')
          : 'Not sent',
        SOURCE_LABELS[p.source || ''] || p.source || '',
        p.updatedAt ? new Date(p.updatedAt).toLocaleString('en-IN') : '',
      ];
    });
    downloadCsv(`eaziprints-partners-${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
  };

  const handleSaveConfig = async () => {
    if (!config) return;
    if (config.partnerVideoUrl.trim() && !sanitizeHttpUrl(config.partnerVideoUrl)) {
      toast.error('Video link must start with https:// or http://');
      return;
    }
    setSavingConfig(true);
    try {
      const headers = await getAdminHeaders();
      const resp = await fetch('/api/admin/whatsapp/automation', {
        method: 'POST',
        headers,
        body: JSON.stringify(config),
      });
      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data?.success) {
        toast.error(data?.error || 'Could not save automation settings');
        return;
      }
      setConfig(data.config as WaAutomationConfig);
      toast.success('Automation & Partner-Up settings saved!');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save settings');
    } finally {
      setSavingConfig(false);
    }
  };

  const updateRule = (index: number, patch: Partial<WaEnquiryRule>) => {
    setConfig((prev) => {
      if (!prev) return prev;
      const next = [...prev.enquiryRules];
      next[index] = { ...next[index], ...patch };
      return { ...prev, enquiryRules: next };
    });
  };

  const addRule = () => {
    setConfig((prev) => {
      if (!prev) return prev;
      if (prev.enquiryRules.length >= 25) {
        toast.error('Maximum 25 enquiry rules supported.');
        return prev;
      }
      const id = `rule_${Date.now().toString(36)}`;
      return {
        ...prev,
        enquiryRules: [
          ...prev.enquiryRules,
          { id, label: 'New Enquiry Rule', keywords: ['keyword'], reply: 'Enter your automatic reply here.', enabled: true },
        ],
      };
    });
  };

  const removeRule = (index: number) => {
    setConfig((prev) => {
      if (!prev) return prev;
      return { ...prev, enquiryRules: prev.enquiryRules.filter((_, i) => i !== index) };
    });
  };

  return (
    <div className="space-y-6">
      {/* Compact KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Total Partners</p>
          <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{stats.total}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Codes Issued (5-char)</p>
          <p className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">{stats.completed}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Awaiting Area / Name / UPI</p>
          <p className="text-2xl font-bold text-amber-600 mt-1 tabular-nums">{stats.awaiting}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Shops Referred via Codes</p>
          <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {stats.totalShopsReferred}
            <span className="text-xs font-semibold text-emerald-700 ml-2">
              ({stats.paidReferred} paid • ₹{(stats.paidReferred * 400).toLocaleString('en-IN')})
            </span>
          </p>
        </div>
      </div>

      {/* Inner Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {[
            { id: 'directory', label: `Partners (${partners.length})`, icon: Users },
            { id: 'partner_flow', label: 'Partner-Up Bot', icon: Video },
            { id: 'enquiry_rules', label: 'Enquiry Auto-Replies', icon: Bot },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setInnerView(item.id as InnerView)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                  innerView === item.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              loadPartnersAndShops();
              loadAutomationConfig();
            }}
            className="h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          {innerView === 'directory' && (
            <>
              <button
                type="button"
                onClick={() => handleRun23hFollowups()}
                disabled={runningFollowups || loading}
                className="h-9 px-3 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-xs font-semibold text-amber-800 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                title="Send the ₹400 reminder + campaign image to eligible partners with 0 referrals after 23 hours"
              >
                {runningFollowups ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <BellRing className="w-3.5 h-3.5" />
                )}
                <span>Run 23h Follow-Ups</span>
              </button>
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={filteredPartners.length === 0}
                className="h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
              <button
                type="button"
                onClick={openAddModal}
                className="h-9 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Partner</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* ================= VIEW 1: PARTNER DIRECTORY ================= */}
      {innerView === 'directory' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search code, name, phone, area, or UPI…"
                className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-emerald-600"
              />
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              {[
                { id: 'all', label: 'All' },
                { id: 'completed', label: 'Code Issued' },
                { id: 'in_progress', label: 'In Progress' },
                { id: 'paused', label: 'Paused' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatusFilter(f.id as any)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition ${
                    statusFilter === f.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="p-10 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading partners…</span>
            </div>
          ) : filteredPartners.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <Users className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-semibold text-slate-700">No partners yet</p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                When a printer technician clicks <strong>PARTNER UP</strong> or replies <strong>PARTNER</strong> on WhatsApp, the bot <strong>instantly</strong> creates their unique 5-character code and personal Shop Setup link. If they still have 0 referrals after 23 hours, a reminder with your campaign image goes out automatically. Name, Place &amp; UPI ID are requested only after a referred shop pays for a ₹499+ plan.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                    <th className="py-3 px-4">Code</th>
                    <th className="py-3 px-4">Partner</th>
                    <th className="py-3 px-4">Area</th>
                    <th className="py-3 px-4">UPI ID</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-center">Shops</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredPartners.map((p) => {
                    const code = String(p.partnerCode || '').toUpperCase();
                    const refShops = code ? referredShopsByCode[code] || [] : [];
                    const shopCount = refShops.length;
                    const paidCount = refShops.filter(
                      (s) => isCommissionEligibleShop(s) && !spamFlagsByShopId[s.id]
                    ).length;
                    const lockedCount = refShops.filter((s) => Boolean(spamFlagsByShopId[s.id])).length;
                    const dupCount = refShops.filter((s) => (duplicateMatchesByShopId[s.id]?.length || 0) > 0).length;
                    const isExpanded = expandedPartnerPhone === p.phone;
                    const isDeleting = confirmDeletePhone === p.phone;
                    return (
                      <React.Fragment key={p.phone}>
                        <tr className={`hover:bg-slate-50/70 transition ${isExpanded ? 'bg-slate-50/60' : ''}`}>
                          <td className="py-3 px-4 whitespace-nowrap">
                            {code ? (
                              <div className="space-y-1">
                                <div className="inline-flex items-center gap-1.5">
                                  <span className="font-mono font-bold text-sm tracking-wider text-slate-900 bg-slate-100 px-2.5 py-1 rounded-md border border-slate-200">
                                    {code}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => copyText(code, `code_${p.phone}`)}
                                    className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                                    title="Copy partner code"
                                  >
                                    {copiedId === `code_${p.phone}` ? (
                                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                                    ) : (
                                      <Copy className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                </div>
                                <div>
                                  <button
                                    type="button"
                                    onClick={() => copyText(buildPartnerReferralLink(code), `link_${p.phone}`)}
                                    className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 hover:text-emerald-800 hover:underline cursor-pointer"
                                    title={buildPartnerReferralLink(code)}
                                  >
                                    {copiedId === `link_${p.phone}` ? (
                                      <Check className="w-3 h-3" />
                                    ) : (
                                      <Link2 className="w-3 h-3" />
                                    )}
                                    <span>{copiedId === `link_${p.phone}` ? 'Link copied' : 'Copy link'}</span>
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <span className="text-slate-400 italic">Pending</span>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-semibold text-slate-900">{p.name || '—'}</p>
                            <p className="text-[11px] text-slate-500 font-mono">+{p.phone}</p>
                            {p.source && (
                              <p className="text-[10px] text-slate-400 mt-0.5">{SOURCE_LABELS[p.source] || p.source}</p>
                            )}
                          </td>
                          <td className="py-3 px-4 text-slate-700">{p.area || '—'}</td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            {p.upiId ? (
                              <div className="inline-flex items-center gap-1.5">
                                <span className="font-mono text-slate-800">{p.upiId}</span>
                                <button
                                  type="button"
                                  onClick={() => copyText(p.upiId!, `upi_${p.phone}`)}
                                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                                  title="Copy UPI ID"
                                >
                                  {copiedId === `upi_${p.phone}` ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-400 italic">Asked after approval</span>
                            )}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="space-y-1">
                              {p.status === 'paused' ? (
                                <span className="inline-block text-[11px] font-semibold text-slate-600 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-md">
                                  Paused
                                </span>
                              ) : p.step === 'completed' ? (
                                <span className="inline-block text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                                  Code Issued
                                </span>
                              ) : (
                                <span className="inline-block text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md">
                                  {STEP_LABELS[p.step] || p.step}
                                </span>
                              )}
                              {shopCount > 0 ? (
                                <p className="text-[10px] font-medium text-emerald-700">Referred</p>
                              ) : p.followup23hSentAt ? (
                                <p
                                  className={`text-[10px] font-medium ${p.followup23hError ? 'text-rose-600' : 'text-slate-500'}`}
                                  title={p.followup23hError || `Sent ${new Date(p.followup23hSentAt).toLocaleString('en-IN')}`}
                                >
                                  {p.followup23hError ? '23h failed' : '23h sent'}
                                </p>
                              ) : null}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-center">
                            <button
                              type="button"
                              onClick={() => setExpandedPartnerPhone(isExpanded ? null : p.phone)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-bold tabular-nums cursor-pointer transition ${
                                shopCount > 0
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                                  : 'border-slate-200 bg-white text-slate-400 hover:text-slate-700'
                              }`}
                              title="Show referred shops & plans"
                            >
                              <span>{shopCount}</span>
                              {paidCount > 0 && (
                                <span className="text-[10px] font-semibold text-emerald-700">
                                  ({paidCount} paid)
                                </span>
                              )}
                              {dupCount > 0 && (
                                <span
                                  className="inline-flex items-center gap-0.5 text-[10px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-1 py-0.5 rounded"
                                  title={`${dupCount} referred shop(s) share a duplicate phone number`}
                                >
                                  <AlertTriangle className="w-2.5 h-2.5" />
                                  {dupCount}
                                </span>
                              )}
                              {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                            </button>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {isDeleting ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleDeletePartner(p.phone)}
                                  className="px-2 py-1 rounded bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold cursor-pointer"
                                >
                                  Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeletePhone(null)}
                                  className="px-2 py-1 rounded border border-slate-200 text-slate-600 text-[11px] cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={resendingPhone === p.phone}
                                  onClick={() => handleResendCode(p)}
                                  title="Send / Resend Partner Code + Personal Referral Link on WhatsApp"
                                  className="h-7 px-2 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                >
                                  {resendingPhone === p.phone ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <Send className="w-3 h-3" />
                                  )}
                                  <span>Send</span>
                                </button>
                                {code && shopCount === 0 && p.status !== 'paused' && (
                                  <button
                                    type="button"
                                    disabled={sendingFollowupPhone === p.phone}
                                    onClick={() => handleRun23hFollowups(p.phone)}
                                    title="Send the ₹400 reminder + campaign image now"
                                    className="p-1.5 rounded-md border border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100 cursor-pointer disabled:opacity-50"
                                  >
                                    {sendingFollowupPhone === p.phone ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <BellRing className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => openEditModal(p)}
                                  title="Edit partner"
                                  className="p-1.5 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleToggleStatus(p)}
                                  title={p.status === 'paused' ? 'Activate partner' : 'Pause partner'}
                                  className="p-1.5 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
                                >
                                  {p.status === 'paused' ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeletePhone(p.phone)}
                                  title="Remove partner"
                                  className="p-1.5 rounded-md border border-slate-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                        {isExpanded && (
                          <tr className="bg-slate-50/80">
                            <td colSpan={7} className="px-4 py-4">
                              {refShops.length === 0 ? (
                                <p className="text-xs text-slate-500 text-center py-3">
                                  No shops have registered using code <strong className="font-mono">{code || '—'}</strong> yet.
                                </p>
                              ) : (
                                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                    <span className="font-bold text-slate-800">
                                      Referred Shops for {p.name || p.phone} ({code})
                                    </span>
                                    <span className="text-slate-600 tabular-nums">
                                      Approved: <strong className="text-emerald-700">₹{(paidCount * 400).toLocaleString('en-IN')}</strong>
                                      {' · '}
                                      Waiting: <strong className="text-amber-700">₹{Math.max(0, (shopCount - paidCount - lockedCount) * 400).toLocaleString('en-IN')}</strong>
                                      {lockedCount > 0 && (
                                        <>
                                          {' · '}
                                          <strong className="text-rose-700 inline-flex items-center gap-1">
                                            <AlertTriangle className="w-3 h-3" />
                                            {lockedCount} Spam Locked
                                          </strong>
                                        </>
                                      )}
                                      {dupCount > 0 && (
                                        <>
                                          {' · '}
                                          <strong className="text-rose-700 inline-flex items-center gap-1">
                                            <AlertTriangle className="w-3 h-3" />
                                            {dupCount} Duplicate {dupCount === 1 ? 'Number' : 'Numbers'}
                                          </strong>
                                        </>
                                      )}
                                    </span>
                                  </div>
                                  <div className="overflow-x-auto">
                                    <table className="w-full text-left text-[11px] min-w-[680px]">
                                      <thead className="bg-white text-slate-500 border-b border-slate-100">
                                        <tr>
                                          <th className="py-2 px-3">Shop Details</th>
                                          <th className="py-2 px-3">Plan Used</th>
                                          <th className="py-2 px-3">7-Day Trial Status</th>
                                          <th className="py-2 px-3">₹400 Commission</th>
                                          <th className="py-2 px-3 text-right">WhatsApp Alerts</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-slate-100">
                                        {refShops.map((shop) => {
                                          const pid = String(shop.plan || shop.subscription?.plan || 'free').toLowerCase() as SubscriptionPlanId;
                                          const planPrice = getShopPlanPrice(shop);
                                          const isEligiblePaid = isCommissionEligibleShop(shop);
                                          const isStarterPlan = pid === 'starter' || (pid !== 'free' && !isEligiblePaid && planPrice > 0);
                                          const planName = PARTNER_PLANS[pid]?.name || pid.toUpperCase();
                                          const trial = getFreeTrialStatus(shop);
                                          const remKey = `${p.phone}_${shop.id}_reminder`;
                                          const appKey = `${p.phone}_${shop.id}_approved`;
                                          const sigKey = `${p.phone}_${shop.id}_signup`;
                                          const spamFlag = spamFlagsByShopId[shop.id];
                                          const isSpamFlagged = Boolean(spamFlag);
                                          const lockKey = `${p.phone}_${shop.id}_spam_locked`;
                                          const dupMatches = duplicateMatchesByShopId[shop.id] || [];
                                          const isDupNumber = dupMatches.length > 0;
                                          const printerDupMatches = duplicatePrinterMatchesByShopId[shop.id] || [];
                                          const isDupPrinter = printerDupMatches.length > 0;
                                          const displayShopPhone = shop.whatsappPhone || shop.phone || '';
                                          return (
                                            <tr key={shop.id} className={isSpamFlagged || isDupNumber || isDupPrinter ? 'bg-rose-50/45 hover:bg-rose-50/70' : 'hover:bg-slate-50/50'}>
                                              <td className="py-2.5 px-3">
                                                <p className="font-bold text-slate-900">{shop.name || 'Unnamed Shop'}</p>
                                                <p className="text-[10px] text-slate-500">
                                                  {[shop.city, shop.district].filter(Boolean).join(', ') || 'Location not set'}
                                                  {shop.email ? ` • ${shop.email}` : ''}
                                                  {displayShopPhone ? ` • ${displayShopPhone}` : ''}
                                                </p>
                                                <p className="text-[10px] text-slate-400">
                                                  Joined{' '}
                                                  {shop.createdAt
                                                    ? new Date(shop.createdAt).toLocaleDateString('en-IN', {
                                                        day: 'numeric',
                                                        month: 'short',
                                                        year: 'numeric',
                                                      })
                                                    : '—'}
                                                </p>
                                                {isSpamFlagged && (
                                                  <div className="mt-1 space-y-1">
                                                    <div className="inline-flex items-start gap-1 text-[10px] font-bold text-rose-900 bg-rose-100 border border-rose-300 rounded px-1.5 py-0.5">
                                                      <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
                                                      <span>
                                                        Spam Detected (matches {spamFlag.matchedShopName || spamFlag.matchedShopId}
                                                        {spamFlag.matchedOwnerEmail ? ` • ${spamFlag.matchedOwnerEmail}` : ''})
                                                      </span>
                                                    </div>
                                                    {Array.isArray(spamFlag.matchedSignals) && spamFlag.matchedSignals.length > 0 && (
                                                      <div className="flex flex-wrap gap-1">
                                                        {spamFlag.matchedSignals.map((sig) => (
                                                          <span
                                                            key={sig}
                                                            className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-slate-900 text-white"
                                                          >
                                                            {SPAM_SIGNAL_LABELS[sig] || sig}
                                                          </span>
                                                        ))}
                                                      </div>
                                                    )}
                                                  </div>
                                                )}
                                                {isDupNumber && (
                                                  <div className="mt-1 inline-flex items-start gap-1 text-[10px] font-semibold text-rose-800 bg-rose-100/80 border border-rose-200 rounded px-1.5 py-0.5">
                                                    <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
                                                    <span>
                                                      Duplicate number ({dupMatches[0].matchedPhone}) with{' '}
                                                      <strong>{dupMatches[0].shop.name || 'another shop'}</strong>
                                                      {dupMatches[0].shop.referralCode ? ` [${dupMatches[0].shop.referralCode}]` : ''}
                                                      {dupMatches.length > 1 ? ` +${dupMatches.length - 1} more` : ''}
                                                    </span>
                                                  </div>
                                                )}
                                                {isDupPrinter && (
                                                  <div className="mt-1 inline-flex items-start gap-1 text-[10px] font-semibold text-amber-900 bg-amber-100/80 border border-amber-300 rounded px-1.5 py-0.5">
                                                    <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
                                                    <span>
                                                      Same printer ({printerDupMatches[0].label}) with{' '}
                                                      <strong>{printerDupMatches[0].shop.name || 'another shop'}</strong>
                                                      {printerDupMatches.length > 1 ? ` +${printerDupMatches.length - 1} more` : ''}
                                                    </span>
                                                  </div>
                                                )}
                                              </td>
                                              <td className="py-2.5 px-3">
                                                <span
                                                  className={`inline-flex items-center px-2 py-0.5 rounded-md font-semibold border ${
                                                    isEligiblePaid
                                                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                                      : isStarterPlan
                                                      ? 'bg-sky-50 text-sky-800 border-sky-200'
                                                      : 'bg-slate-100 text-slate-700 border-slate-200'
                                                  }`}
                                                >
                                                  {planName}{planPrice > 0 ? ` (₹${planPrice.toLocaleString('en-IN')})` : ''}
                                                </span>
                                              </td>
                                              <td className="py-2.5 px-3">
                                                {isEligiblePaid ? (
                                                  <span className="text-emerald-700 font-semibold">Converted to ₹499+</span>
                                                ) : isStarterPlan ? (
                                                  <span className="text-sky-700 font-semibold">Starter Plan (Below ₹499)</span>
                                                ) : trial.isExpired ? (
                                                  <span className="text-rose-700 font-semibold">7-Day Trial Ended (Still Free)</span>
                                                ) : (
                                                  <span className="text-amber-700 font-semibold tabular-nums">
                                                    {trial.daysRemaining} {trial.daysRemaining === 1 ? 'day' : 'days'} left in trial
                                                  </span>
                                                )}
                                              </td>
                                              <td className="py-2.5 px-3">
                                                {isSpamFlagged ? (
                                                  <span className="inline-flex items-center gap-1 font-bold text-rose-700">
                                                    <AlertTriangle className="w-3.5 h-3.5" />
                                                    Locked (Spam)
                                                  </span>
                                                ) : isEligiblePaid ? (
                                                  <div className="space-y-0.5">
                                                    <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                                      Approved (₹400)
                                                    </span>
                                                    {isDupNumber && (
                                                      <p className="text-[10px] font-bold text-rose-700 flex items-center gap-1">
                                                        <AlertTriangle className="w-3 h-3" />
                                                        Verify duplicate # before payout
                                                      </p>
                                                    )}
                                                  </div>
                                                ) : isStarterPlan ? (
                                                  <div className="space-y-0.5">
                                                    <span className="font-semibold text-slate-600">Not Eligible (₹{planPrice} plan)</span>
                                                    <p className="text-[10px] text-slate-400">₹400 only on ₹499+ plans</p>
                                                  </div>
                                                ) : (
                                                  <span className="font-semibold text-amber-700">Waiting (Free plan)</span>
                                                )}
                                              </td>
                                              <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                                <div className="inline-flex items-center gap-1.5">
                                                  {isSpamFlagged ? (
                                                    <button
                                                      type="button"
                                                      disabled={sendingAlertKey === lockKey}
                                                      onClick={() => void handleSendReferralAlert(p, shop, 'spam_locked')}
                                                      className="px-2.5 py-1 rounded-md border font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 bg-rose-600 hover:bg-rose-700 border-rose-700 text-white"
                                                    >
                                                      {sendingAlertKey === lockKey ? (
                                                        <Loader2 className="w-3 h-3 animate-spin" />
                                                      ) : (
                                                        <AlertTriangle className="w-3 h-3" />
                                                      )}
                                                      <span>{spamFlag.notifiedPartnerLocked ? 'Resend Locked Notice' : 'Send Locked Notice'}</span>
                                                    </button>
                                                  ) : !isEligiblePaid ? (
                                                    <>
                                                      {!isStarterPlan && (
                                                        <button
                                                          type="button"
                                                          disabled={sendingAlertKey === sigKey}
                                                          onClick={() => void handleSendReferralAlert(p, shop, 'signup')}
                                                          className="px-2 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                                        >
                                                          {sendingAlertKey === sigKey ? (
                                                            <Loader2 className="w-3 h-3 animate-spin" />
                                                          ) : (
                                                            <Send className="w-3 h-3" />
                                                          )}
                                                          <span>Signup</span>
                                                        </button>
                                                      )}
                                                      <button
                                                        type="button"
                                                        disabled={sendingAlertKey === remKey}
                                                        onClick={() => void handleSendReferralAlert(p, shop, 'reminder')}
                                                        className="px-2 py-1 rounded-md bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                                      >
                                                        {sendingAlertKey === remKey ? (
                                                          <Loader2 className="w-3 h-3 animate-spin" />
                                                        ) : (
                                                          <BellRing className="w-3 h-3" />
                                                        )}
                                                        <span>{isStarterPlan ? 'Remind Upgrade ₹499+' : 'Remind ₹400'}</span>
                                                      </button>
                                                    </>
                                                  ) : (
                                                    <button
                                                      type="button"
                                                      disabled={sendingAlertKey === appKey}
                                                      onClick={() => {
                                                        if (isDupNumber) {
                                                          setDuplicatePayoutModal({ partner: p, shop, matches: dupMatches });
                                                        } else {
                                                          void handleSendReferralAlert(p, shop, 'approved');
                                                        }
                                                      }}
                                                      className={`px-2.5 py-1 rounded-md border font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                                                        isDupNumber
                                                          ? 'bg-rose-50 hover:bg-rose-100 border-rose-300 text-rose-800'
                                                          : 'bg-emerald-50 hover:bg-emerald-100 border-emerald-200 text-emerald-800'
                                                      }`}
                                                    >
                                                      {sendingAlertKey === appKey ? (
                                                        <Loader2 className="w-3 h-3 animate-spin" />
                                                      ) : isDupNumber ? (
                                                        <AlertTriangle className="w-3 h-3" />
                                                      ) : (
                                                        <CheckCircle2 className="w-3 h-3" />
                                                      )}
                                                      <span>{isDupNumber ? 'Check & Approve ₹400' : 'Send ₹400 Approved'}</span>
                                                    </button>
                                                  )}
                                                </div>
                                              </td>
                                            </tr>
                                          );
                                        })}
                                      </tbody>
                                    </table>
                                  </div>
                                </div>
                              )}
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ================= VIEW 2: PARTNER-UP BOT SETTINGS ================= */}
      {innerView === 'partner_flow' && (
        <div className="space-y-4">
          {loadingConfig || !config ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading Partner-Up bot settings…</span>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
              <div className="lg:col-span-3 bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
                <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Instant Partner Code &amp; Referral Link Flow</h3>
                    <p className="text-xs text-slate-500 mt-1">
                      The moment a technician taps <strong>PARTNER UP</strong> or replies <strong>PARTNER</strong>, the bot instantly generates their unique 5-char code (e.g. <span className="font-mono font-semibold">KL482</span>) and personal Shop Setup link (zero upfront form). Name, Place &amp; UPI ID are requested automatically only after a referred shop pays for a <strong>₹499+</strong> plan.
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 shrink-0 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.partnerFlowEnabled}
                      onChange={(e) => setConfig({ ...config, partnerFlowEnabled: e.target.checked })}
                      className="w-4 h-4 accent-emerald-600"
                    />
                    <span>{config.partnerFlowEnabled ? 'ON' : 'OFF'}</span>
                  </label>
                </div>

                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-slate-700">Shop Setup / Demo Video Link</span>
                  <div className="flex items-center gap-2">
                    <input
                      type="url"
                      value={config.partnerVideoUrl}
                      onChange={(e) => setConfig({ ...config, partnerVideoUrl: e.target.value })}
                      placeholder="https://youtu.be/ouVW9A6F_J8"
                      className="flex-1 h-10 px-3 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-emerald-600"
                    />
                    {sanitizeHttpUrl(config.partnerVideoUrl) && (
                      <a
                        href={sanitizeHttpUrl(config.partnerVideoUrl)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-10 px-3 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-400">Must start with https:// or http://. Sent to every new partner and used in the Video auto-reply rule.</p>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-slate-700">Commission Line ({'{{COMMISSION_INFO}}'})</span>
                  <input
                    type="text"
                    value={config.partnerCommissionInfo}
                    onChange={(e) => setConfig({ ...config, partnerCommissionInfo: e.target.value })}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-emerald-600"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-slate-700">Step 1 — Ask Area &amp; Name (No UPI required yet)</span>
                  <textarea
                    rows={6}
                    value={config.partnerAskDetailsText}
                    onChange={(e) => setConfig({ ...config, partnerAskDetailsText: e.target.value })}
                    className="w-full p-3 rounded-lg border border-slate-200 text-xs leading-relaxed focus:outline-none focus:border-emerald-600"
                  />
                </label>

                <label className="block space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-700">Instant Welcome — Partner Code, Personal Link &amp; Video</span>
                  </div>
                  <textarea
                    rows={10}
                    value={config.partnerSuccessTemplate}
                    onChange={(e) => setConfig({ ...config, partnerSuccessTemplate: e.target.value })}
                    className="w-full p-3 rounded-lg border border-slate-200 text-xs leading-relaxed focus:outline-none focus:border-emerald-600"
                  />
                  <p className="text-[11px] text-slate-500">
                    Placeholders: <code className="bg-slate-100 px-1 rounded">{'{{CODE}}'}</code>{' '}
                    <code className="bg-slate-100 px-1 rounded">{'{{REF_LINK}}'}</code>{' '}
                    <code className="bg-slate-100 px-1 rounded">{'{{VIDEO_URL}}'}</code>{' '}
                    <code className="bg-slate-100 px-1 rounded">{'{{COMMISSION_INFO}}'}</code>{' '}
                    <code className="bg-slate-100 px-1 rounded">{'{{NAME}}'}</code>{' '}
                    <code className="bg-slate-100 px-1 rounded">{'{{AREA}}'}</code>
                  </p>
                </label>

                <div className="border-t border-slate-100 pt-5 space-y-4">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h4 className="text-xs font-bold text-slate-900">23-Hour Auto Follow-Up (No Referral Yet)</h4>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        If a partner still has 0 referred shops 23 hours after getting their code, this reminder goes out automatically inside Meta&apos;s free 24-hour window with your latest campaign image.
                      </p>
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 shrink-0 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={config.partnerFollowup23hEnabled !== false}
                        onChange={(e) => setConfig({ ...config, partnerFollowup23hEnabled: e.target.checked })}
                        className="w-4 h-4 accent-emerald-600"
                      />
                      <span>{config.partnerFollowup23hEnabled !== false ? 'ON' : 'OFF'}</span>
                    </label>
                  </div>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-semibold text-slate-700">23h Reminder Message</span>
                    <textarea
                      rows={6}
                      value={config.partnerFollowup23hText || ''}
                      onChange={(e) => setConfig({ ...config, partnerFollowup23hText: e.target.value })}
                      placeholder="You are losing ₹400! Share your link {{REF_LINK}} with a nearby print shop..."
                      className="w-full p-3 rounded-lg border border-slate-200 text-xs leading-relaxed focus:outline-none focus:border-emerald-600"
                    />
                    <p className="text-[11px] text-slate-500">
                      Placeholders: <code className="bg-slate-100 px-1 rounded">{'{{CODE}}'}</code>{' '}
                      <code className="bg-slate-100 px-1 rounded">{'{{REF_LINK}}'}</code>{' '}
                      <code className="bg-slate-100 px-1 rounded">{'{{NAME}}'}</code>
                    </p>
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-semibold text-slate-700">Campaign Image Ref (auto-filled when you start a campaign)</span>
                    <input
                      type="text"
                      value={config.partnerFollowup23hImageUrl || ''}
                      onChange={(e) => setConfig({ ...config, partnerFollowup23hImageUrl: e.target.value })}
                      placeholder="meta:MEDIA_ID or https://..."
                      className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs font-mono focus:outline-none focus:border-emerald-600"
                    />
                    <p className="text-[11px] text-slate-400">
                      Automatically captures the image from your started WhatsApp campaign. Leave blank to auto-pick the newest campaign image.
                    </p>
                  </label>
                </div>

                <div className="pt-2">
                  <button
                    type="button"
                    disabled={savingConfig}
                    onClick={handleSaveConfig}
                    className="h-10 px-5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    {savingConfig ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                    <span>Save Automation Settings</span>
                  </button>
                </div>
              </div>

              {/* Live Preview */}
              <div className="lg:col-span-2 bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-4 h-fit">
                <p className="text-xs font-bold text-slate-700 uppercase tracking-wide">Live WhatsApp Preview (Instant Reply)</p>
                <div className="bg-[#e7ffdb] border border-emerald-200 rounded-2xl rounded-tr-sm p-4 shadow-xs text-xs text-slate-900 whitespace-pre-wrap leading-relaxed break-words">
                  {renderPreviewTemplate(config, {
                    name: 'Partner',
                    area: '',
                    upi: '',
                    code: 'KL482',
                  })}
                </div>
                <div className="text-[11px] text-slate-500 space-y-1">
                  <p>• Every code is guaranteed unique and strictly <strong>5 characters: 2 uppercase letters + 3 digits</strong> (e.g. <span className="font-mono">KL482</span>).</p>
                  <p>• Sharing <span className="font-mono break-all">{buildPartnerReferralLink('KL482')}</span> opens Shop Setup directly with the code auto-filled even after Google Sign-In.</p>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================= VIEW 3: ALL-ENQUIRY AUTO-REPLIES ================= */}
      {innerView === 'enquiry_rules' && (
        <div className="space-y-4">
          {loadingConfig || !config ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading enquiry rules…</span>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Automatic Enquiry Replies</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Matches incoming English &amp; Malayalam messages by keyword (checked after STOP opt-outs and the PARTNER UP flow). 10-minute cooldown per rule prevents spam.
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.enquiryRepliesEnabled}
                      onChange={(e) => setConfig({ ...config, enquiryRepliesEnabled: e.target.checked })}
                      className="w-4 h-4 accent-emerald-600"
                    />
                    <span>{config.enquiryRepliesEnabled ? 'Rules ON' : 'Rules OFF'}</span>
                  </label>
                  <button
                    type="button"
                    onClick={addRule}
                    className="h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Rule</span>
                  </button>
                  <button
                    type="button"
                    disabled={savingConfig}
                    onClick={handleSaveConfig}
                    className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    {savingConfig ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                    <span>Save All Rules</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {config.enquiryRules.map((rule, idx) => (
                  <div key={rule.id} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <input
                        type="text"
                        value={rule.label}
                        onChange={(e) => updateRule(idx, { label: e.target.value })}
                        className="flex-1 h-8 px-2.5 rounded-md border border-slate-200 text-xs font-semibold text-slate-900 focus:outline-none focus:border-emerald-600"
                        placeholder="Rule name"
                      />
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={rule.enabled}
                          onChange={(e) => updateRule(idx, { enabled: e.target.checked })}
                          className="w-3.5 h-3.5 accent-emerald-600"
                        />
                        <span>On</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => removeRule(idx)}
                        className="p-1.5 rounded-md text-rose-500 hover:bg-rose-50 cursor-pointer"
                        title="Delete rule"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <label className="block space-y-1">
                      <span className="text-[11px] font-medium text-slate-500">Trigger Keywords (comma-separated, English or Malayalam)</span>
                      <input
                        type="text"
                        value={rule.keywords.join(', ')}
                        onChange={(e) =>
                          updateRule(idx, {
                            keywords: e.target.value.split(',').map((k) => k.trim()),
                          })
                        }
                        className="w-full h-9 px-2.5 rounded-md border border-slate-200 text-xs focus:outline-none focus:border-emerald-600"
                        placeholder="price, plan, 499, വില"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[11px] font-medium text-slate-500">Auto-Reply Message</span>
                      <textarea
                        rows={4}
                        value={rule.reply}
                        onChange={(e) => updateRule(idx, { reply: e.target.value })}
                        className="w-full p-2.5 rounded-md border border-slate-200 text-xs leading-relaxed focus:outline-none focus:border-emerald-600"
                      />
                    </label>
                  </div>
                ))}
              </div>

              {/* Fallback Menu Message */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h4 className="text-xs font-bold text-slate-900">Fallback Enquiry Menu (once per 6h)</h4>
                    <p className="text-[11px] text-slate-500">Sent when a message doesn&apos;t match any keyword above (and Greeting/Away didn&apos;t just fire).</p>
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.fallbackEnquiryEnabled}
                      onChange={(e) => setConfig({ ...config, fallbackEnquiryEnabled: e.target.checked })}
                      className="w-4 h-4 accent-emerald-600"
                    />
                    <span>{config.fallbackEnquiryEnabled ? 'ON' : 'OFF'}</span>
                  </label>
                </div>
                <textarea
                  rows={5}
                  value={config.fallbackEnquiryText}
                  onChange={(e) => setConfig({ ...config, fallbackEnquiryText: e.target.value })}
                  className="w-full p-3 rounded-lg border border-slate-200 text-xs leading-relaxed focus:outline-none focus:border-emerald-600"
                />
                <button
                  type="button"
                  disabled={savingConfig}
                  onClick={handleSaveConfig}
                  className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {savingConfig ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>Save Automation Settings</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================= ADD / EDIT PARTNER MODAL ================= */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSavePartner}
            className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {editingPartner ? 'Edit Partner' : 'Add Partner & Generate Code'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Leave code blank to auto-generate a unique 2-letter + 3-digit code.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1 sm:col-span-2">
                <span className="text-xs font-semibold text-slate-700">WhatsApp Number *</span>
                <input
                  type="text"
                  disabled={Boolean(editingPartner)}
                  value={formPhone}
                  onChange={(e) => setFormPhone(e.target.value)}
                  placeholder="9847012345"
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs font-mono disabled:bg-slate-50 disabled:text-slate-500 focus:outline-none focus:border-emerald-600"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-semibold text-slate-700">Full Name *</span>
                <input
                  type="text"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Rahul Nair"
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-emerald-600"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-semibold text-slate-700">Area / City *</span>
                <input
                  type="text"
                  value={formArea}
                  onChange={(e) => setFormArea(e.target.value)}
                  placeholder="Kochi"
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-emerald-600"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-semibold text-slate-700">UPI ID</span>
                <input
                  type="text"
                  value={formUpi}
                  onChange={(e) => setFormUpi(e.target.value)}
                  placeholder="rahul@okicici"
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs font-mono focus:outline-none focus:border-emerald-600"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-semibold text-slate-700">Partner Code (Optional)</span>
                <input
                  type="text"
                  maxLength={5}
                  value={formCode}
                  onChange={(e) => setFormCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5))}
                  placeholder="Auto (e.g. KL482)"
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs font-mono uppercase tracking-wider focus:outline-none focus:border-emerald-600"
                />
              </label>
              <label className="space-y-1 sm:col-span-2">
                <span className="text-xs font-semibold text-slate-700">Notes</span>
                <input
                  type="text"
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Printer technician region or note"
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-emerald-600"
                />
              </label>
            </div>

            {!editingPartner && (
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={formSendWa}
                  onChange={(e) => setFormSendWa(e.target.checked)}
                  className="w-4 h-4 accent-emerald-600"
                />
                <span>Send Partner Code + setup video on WhatsApp right away</span>
              </label>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="h-9 px-4 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingPartner}
                className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {submittingPartner && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{editingPartner ? 'Save Changes' : 'Create Partner'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ================= DUPLICATE NUMBER PAYOUT CHECK MODAL ================= */}
      {duplicatePayoutModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white rounded-2xl shadow-xl border border-rose-200 overflow-hidden">
            <div className="px-5 py-4 bg-rose-50 border-b border-rose-200 flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-sm font-bold text-rose-900">Duplicate Phone Number Detected</h3>
                  <p className="text-xs text-rose-800/80 mt-0.5">
                    Review before approving the ₹400 payout to <strong>{duplicatePayoutModal.partner.name || duplicatePayoutModal.partner.phone}</strong>.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDuplicatePayoutModal(null)}
                className="p-1 text-rose-600 hover:bg-rose-100 rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Shop Requesting Payout</p>
                <p className="font-bold text-slate-900 mt-1">{duplicatePayoutModal.shop.name || 'Unnamed Shop'}</p>
                <p className="text-slate-600 mt-0.5">
                  Phone: <span className="font-mono font-semibold">{duplicatePayoutModal.shop.whatsappPhone || duplicatePayoutModal.shop.phone || '—'}</span>
                  {duplicatePayoutModal.shop.referralCode ? ` · Code: ${duplicatePayoutModal.shop.referralCode}` : ''}
                </p>
                {duplicatePayoutModal.shop.email && (
                  <p className="text-slate-500 mt-0.5">{duplicatePayoutModal.shop.email}</p>
                )}
              </div>

              <div className="space-y-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-rose-700">
                  Matching Registered Shop{duplicatePayoutModal.matches.length > 1 ? 's' : ''} ({duplicatePayoutModal.matches.length})
                </p>
                <div className="max-h-48 overflow-y-auto space-y-2">
                  {duplicatePayoutModal.matches.map(({ shop: m, matchedPhone }) => {
                    const mPid = String(m.plan || m.subscription?.plan || 'free').toLowerCase() as SubscriptionPlanId;
                    const mPlan = PARTNER_PLANS[mPid]?.name || mPid.toUpperCase();
                    return (
                      <div key={m.id} className="p-3 rounded-xl bg-rose-50/60 border border-rose-200">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-900">{m.name || 'Unnamed Shop'}</span>
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-700">
                            {mPlan}
                          </span>
                        </div>
                        <p className="text-slate-700 mt-0.5">
                          Matched #: <span className="font-mono font-bold text-rose-800">{matchedPhone}</span>
                          {' · '}
                          Code: <span className="font-mono font-semibold">{m.referralCode || 'None'}</span>
                        </p>
                        <p className="text-[10px] text-slate-500 mt-0.5">
                          {[m.city, m.district].filter(Boolean).join(', ') || 'Location not set'}
                          {m.email ? ` • ${m.email}` : ''}
                          {m.createdAt
                            ? ` • Joined ${new Date(m.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`
                            : ''}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setDuplicatePayoutModal(null)}
                  className="h-9 px-4 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold cursor-pointer"
                >
                  Hold Payout
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = duplicatePayoutModal;
                    setDuplicatePayoutModal(null);
                    void handleSendReferralAlert(target.partner, target.shop, 'approved');
                  }}
                  className="h-9 px-4 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Approve &amp; Send Anyway</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
