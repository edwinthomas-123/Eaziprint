import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { User } from 'firebase/auth';
import toast from 'react-hot-toast';
import {
  Archive,
  ArrowLeft,
  Ban,
  Check,
  CheckCheck,
  Clock,
  Download,
  FileText,
  Image as ImageIcon,
  Info,
  Loader2,
  Lock,
  MessageSquare,
  Paperclip,
  Phone,
  Pin,
  Plus,
  RefreshCw,
  Reply,
  Search,
  Send,
  Settings,
  Smile,
  Store,
  Tag,
  Trash2,
  User as UserIcon,
  X,
  Zap,
  AlertCircle,
  ExternalLink,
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
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db } from '../firebase';
import {
  WaTemplateRecord,
  downloadCsv,
  normalizeWaPhoneClient,
  resolveTemplateBodyPreview,
} from '../utils/whatsappUtils';

interface WaConversation {
  phone: string;
  contactName?: string;
  shopName?: string;
  city?: string;
  status: 'open' | 'pending' | 'resolved' | 'snoozed';
  pinned?: boolean;
  archived?: boolean;
  unreadCount?: number;
  lastMessageText?: string;
  lastMessageType?: string;
  lastMessageDirection?: 'in' | 'out' | 'note';
  lastMessageStatus?: string;
  lastMessageAt: number;
  lastInboundAt?: number;
  labels?: string[];
  notes?: string;
  updatedAt: number;
}

interface WaMessage {
  id: string;
  phone: string;
  wamid?: string;
  direction: 'in' | 'out' | 'note';
  type: string;
  body?: string;
  mediaId?: string;
  mediaMimeType?: string;
  mediaFilename?: string;
  mediaUrl?: string;
  templateName?: string;
  templateLanguage?: string;
  replyToWamid?: string;
  replyToPreview?: string;
  status?: 'pending' | 'sent' | 'delivered' | 'read' | 'failed';
  errorCode?: string;
  errorMessage?: string;
  sentBy?: string;
  timestamp: number;
}

interface WaQuickReply {
  id: string;
  shortcut: string;
  title?: string;
  body: string;
  language?: string;
  updatedAt: number;
}

interface WaLabel {
  id: string;
  name: string;
  color: string;
  createdAt: number;
}

interface WaStatusInfo {
  configured: boolean;
  connected: boolean;
  verifiedName?: string;
  displayPhoneNumber?: string;
  qualityRating?: string;
  messagingLimitTier?: string;
  error?: string;
}

interface BusinessProfileData {
  about: string;
  address: string;
  description: string;
  email: string;
  websites: string[];
  vertical: string;
  profilePictureUrl?: string;
}

interface AutomationData {
  greetingEnabled: boolean;
  greetingText: string;
  awayEnabled: boolean;
  awayText: string;
  hoursStart: string;
  hoursEnd: string;
  partnerFlowEnabled?: boolean;
  partnerVideoUrl?: string;
  partnerCommissionInfo?: string;
  partnerAskDetailsText?: string;
  partnerSuccessTemplate?: string;
  enquiryRepliesEnabled?: boolean;
  enquiryRules?: Array<{ id: string; label: string; keywords: string[]; reply: string; enabled: boolean }>;
  fallbackEnquiryEnabled?: boolean;
  fallbackEnquiryText?: string;
}

type DesktopSection = 'chats' | 'quick_replies' | 'labels' | 'settings';
type MobilePane = 'list' | 'thread' | 'info';
type FilterMode = 'all' | 'unread' | 'open' | 'resolved' | 'archived';

const LABEL_COLORS = [
  '#059669',
  '#2563eb',
  '#7c3aed',
  '#d97706',
  '#dc2626',
  '#0891b2',
  '#4f46e5',
  '#475569',
];

const QUICK_EMOJIS = [
  '👍', '🙏', '✅', '😊', '🎉', '📄', '🖨️', '📍', '⏱️', '💬', '🔥', '💯',
  '📞', '🤝', '✨', '👌', '❤️', '🙌', '📎', '⚡', '💰', '🏪', '📦', '🚚',
];

const DAY_MS = 24 * 60 * 60 * 1000;

function formatShortTime(ts?: number): string {
  if (!ts) return '';
  const d = new Date(ts);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) {
    return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
  }
  const diffDays = Math.floor((now.getTime() - d.getTime()) / DAY_MS);
  if (diffDays === 1) return 'Yesterday';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
}

function formatDateDivider(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) return 'Today';
  const y = new Date(now.getTime() - DAY_MS);
  const isYesterday =
    d.getFullYear() === y.getFullYear() &&
    d.getMonth() === y.getMonth() &&
    d.getDate() === y.getDate();
  if (isYesterday) return 'Yesterday';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
}

function formatDisplayPhone(phone: string): string {
  const digits = String(phone || '').replace(/\D+/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
  }
  return `+${digits}`;
}

function getInitials(name?: string, phone?: string): string {
  const clean = String(name || '').trim();
  if (clean) {
    const parts = clean.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return clean.slice(0, 2).toUpperCase();
  }
  return String(phone || 'WA').slice(-2);
}

function get24hWindowRemaining(lastInboundAt?: number): { open: boolean; label: string } {
  if (!lastInboundAt) {
    return { open: false, label: 'No reply yet · Template required' };
  }
  const expiresAt = lastInboundAt + DAY_MS;
  const rem = expiresAt - Date.now();
  if (rem <= 0) {
    return { open: false, label: '24h window expired · Template required' };
  }
  const hrs = Math.floor(rem / (60 * 60 * 1000));
  const mins = Math.floor((rem % (60 * 60 * 1000)) / (60 * 1000));
  return { open: true, label: `${hrs}h ${mins}m reply window` };
}

function DeliveryTicks({ status, className = '' }: { status?: string; className?: string }) {
  if (status === 'read') {
    return <CheckCheck className={`w-3.5 h-3.5 text-sky-500 shrink-0 ${className}`} />;
  }
  if (status === 'delivered') {
    return <CheckCheck className={`w-3.5 h-3.5 text-slate-400 shrink-0 ${className}`} />;
  }
  if (status === 'failed') {
    return <AlertCircle className={`w-3.5 h-3.5 text-rose-500 shrink-0 ${className}`} />;
  }
  if (status === 'pending') {
    return <Clock className={`w-3 h-3 text-slate-400 shrink-0 ${className}`} />;
  }
  return <Check className={`w-3.5 h-3.5 text-slate-400 shrink-0 ${className}`} />;
}

interface MediaViewProps {
  mediaId: string;
  mediaType: string;
  mimeType?: string;
  filename?: string;
  getAdminHeaders: () => Promise<Record<string, string>>;
  onOpenLightbox: (url: string, title: string) => void;
}

function WaMediaView({
  mediaId,
  mediaType,
  mimeType,
  filename,
  getAdminHeaders,
  onOpenLightbox,
}: MediaViewProps) {
  const [blobUrl, setBlobUrl] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    let objectUrl = '';
    setLoading(true);
    setError('');
    (async () => {
      try {
        const headers = await getAdminHeaders();
        const resp = await fetch(`/api/admin/whatsapp/media/${encodeURIComponent(mediaId)}`, {
          headers: headers.Authorization ? { Authorization: headers.Authorization } : {},
        });
        if (!resp.ok) {
          throw new Error('Could not load media');
        }
        const blob = await resp.blob();
        objectUrl = URL.createObjectURL(blob);
        if (active) setBlobUrl(objectUrl);
      } catch {
        if (active) setError('Media unavailable');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [mediaId, getAdminHeaders]);

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-xs text-slate-500 py-2 px-1">
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
        <span>Loading attachment…</span>
      </div>
    );
  }
  if (error || !blobUrl) {
    return (
      <div className="flex items-center gap-2 text-xs text-rose-600 bg-rose-50/70 rounded-lg px-2.5 py-1.5">
        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
        <span>{error || 'Attachment unavailable'}</span>
      </div>
    );
  }

  if (mediaType === 'image' || mediaType === 'sticker' || mimeType?.startsWith('image/')) {
    return (
      <button
        type="button"
        onClick={() => onOpenLightbox(blobUrl, filename || 'Image')}
        className="block rounded-lg overflow-hidden cursor-pointer max-w-[260px] sm:max-w-[300px] border border-black/5"
      >
        <img
          src={blobUrl}
          alt={filename || 'WhatsApp image'}
          className="w-full h-auto max-h-72 object-cover block"
        />
      </button>
    );
  }

  if (mediaType === 'audio' || mediaType === 'voice' || mimeType?.startsWith('audio/')) {
    return <audio controls src={blobUrl} className="w-[230px] sm:w-[270px] h-9" />;
  }

  if (mediaType === 'video' || mimeType?.startsWith('video/')) {
    return (
      <video
        controls
        src={blobUrl}
        className="rounded-lg max-w-[280px] sm:max-w-[320px] max-h-72 bg-black"
      />
    );
  }

  return (
    <a
      href={blobUrl}
      download={filename || 'document'}
      className="flex items-center gap-2.5 px-3 py-2 rounded-lg bg-black/5 hover:bg-black/10 transition max-w-[280px]"
    >
      <FileText className="w-5 h-5 text-emerald-700 shrink-0" />
      <span className="text-xs font-medium text-slate-900 truncate flex-1">
        {filename || 'Document'}
      </span>
      <Download className="w-4 h-4 text-slate-600 shrink-0" />
    </a>
  );
}

export function AdminWhatsAppInbox({ user }: { user: User | null }) {
  const [section, setSection] = useState<DesktopSection>('chats');
  const [mobilePane, setMobilePane] = useState<MobilePane>('list');
  const [showDesktopInfo, setShowDesktopInfo] = useState(true);

  const [status, setStatus] = useState<WaStatusInfo | null>(null);
  const [conversations, setConversations] = useState<WaConversation[]>([]);
  const [loadingConvs, setLoadingConvs] = useState(true);
  const [activePhone, setActivePhone] = useState<string>('');
  const [messages, setMessages] = useState<WaMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);

  const [quickReplies, setQuickReplies] = useState<WaQuickReply[]>([]);
  const [labels, setLabels] = useState<WaLabel[]>([]);
  const [templates, setTemplates] = useState<WaTemplateRecord[]>([]);
  const [optOutPhones, setOptOutPhones] = useState<Set<string>>(new Set());

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [selectedLabelFilter, setSelectedLabelFilter] = useState<string>('all');

  // Composer state
  const [composerMode, setComposerMode] = useState<'reply' | 'note'>('reply');
  const [draftText, setDraftText] = useState('');
  const [sending, setSending] = useState(false);
  const [replyingTo, setReplyingTo] = useState<WaMessage | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showQuickPopover, setShowQuickPopover] = useState(false);

  // Modals
  const [showNewChat, setShowNewChat] = useState(false);
  const [newChatPhone, setNewChatPhone] = useState('');
  const [newChatName, setNewChatName] = useState('');
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [selectedTemplateKey, setSelectedTemplateKey] = useState('');
  const [templateParams, setTemplateParams] = useState<string[]>([]);
  const [lightbox, setLightbox] = useState<{ url: string; title: string } | null>(null);

  // Contact Info editor
  const [editContactName, setEditContactName] = useState('');
  const [editShopName, setEditShopName] = useState('');
  const [editCity, setEditCity] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [savingContact, setSavingContact] = useState(false);

  // Quick Replies editor
  const [qrShortcut, setQrShortcut] = useState('');
  const [qrTitle, setQrTitle] = useState('');
  const [qrBody, setQrBody] = useState('');
  const [qrSaving, setQrSaving] = useState(false);

  // Labels editor
  const [labelName, setLabelName] = useState('');
  const [labelColor, setLabelColor] = useState(LABEL_COLORS[0]);

  // Business Profile & Auto-Reply settings
  const [bizProfile, setBizProfile] = useState<BusinessProfileData>({
    about: '',
    address: '',
    description: '',
    email: '',
    websites: [''],
    vertical: 'OTHER',
  });
  const [loadingBizProfile, setLoadingBizProfile] = useState(false);
  const [savingBizProfile, setSavingBizProfile] = useState(false);
  const [automation, setAutomation] = useState<AutomationData>({
    greetingEnabled: false,
    greetingText: '',
    awayEnabled: false,
    awayText: '',
    hoursStart: '09:00',
    hoursEnd: '20:00',
  });
  const [savingAutomation, setSavingAutomation] = useState(false);
  const [diagnostics, setDiagnostics] = useState<{
    env?: Record<string, boolean>;
    status?: WaStatusInfo;
    subscribedApps?: { ok: boolean; subscribed?: boolean; apps?: Array<{ id: string; name: string }>; error?: string };
    recentWebhookEvents?: Array<{ at: number; method: string; status: number; reason: string; detail?: string }>;
  } | null>(null);
  const [loadingDiagnostics, setLoadingDiagnostics] = useState(false);
  const [subscribingApp, setSubscribingApp] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const userRef = useRef(user);
  userRef.current = user;

  const getAdminHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const token = userRef.current?.getIdToken ? await userRef.current.getIdToken() : '';
    return {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  }, []);

  const loadStatus = useCallback(async () => {
    try {
      const headers = await getAdminHeaders();
      const resp = await fetch('/api/admin/whatsapp/status', { headers });
      const data = await resp.json().catch(() => null);
      if (data?.success) setStatus(data);
    } catch {}
  }, [getAdminHeaders]);

  const loadAuxData = useCallback(async () => {
    try {
      const [tplSnap, optSnap] = await Promise.all([
        getDocs(query(collection(db, 'wa_templates_cache'), limit(80))),
        getDocs(query(collection(db, 'wa_opt_outs'), limit(500))),
      ]);
      setTemplates(tplSnap.docs.map((d) => d.data() as WaTemplateRecord));
      setOptOutPhones(new Set(optSnap.docs.map((d) => d.id)));
    } catch {}
  }, []);

  const loadBusinessAndAutomation = useCallback(async () => {
    setLoadingBizProfile(true);
    try {
      const headers = await getAdminHeaders();
      const [bpResp, autoResp] = await Promise.all([
        fetch('/api/admin/whatsapp/business-profile', { headers }),
        fetch('/api/admin/whatsapp/automation', { headers }),
      ]);
      const bpJson = await bpResp.json().catch(() => null);
      if (bpJson?.success && bpJson.profile) {
        setBizProfile({
          about: bpJson.profile.about || '',
          address: bpJson.profile.address || '',
          description: bpJson.profile.description || '',
          email: bpJson.profile.email || '',
          websites: bpJson.profile.websites?.length ? bpJson.profile.websites : [''],
          vertical: bpJson.profile.vertical || 'OTHER',
          profilePictureUrl: bpJson.profile.profilePictureUrl || '',
        });
      }
      const autoJson = await autoResp.json().catch(() => null);
      if (autoJson?.success && autoJson.config) {
        setAutomation({
          ...autoJson.config,
          greetingEnabled: Boolean(autoJson.config.greetingEnabled),
          greetingText: autoJson.config.greetingText || '',
          awayEnabled: Boolean(autoJson.config.awayEnabled),
          awayText: autoJson.config.awayText || '',
          hoursStart: autoJson.config.hoursStart || '09:00',
          hoursEnd: autoJson.config.hoursEnd || '20:00',
        });
      }
    } finally {
      setLoadingBizProfile(false);
    }
  }, [getAdminHeaders]);

  const loadDiagnostics = useCallback(async () => {
    setLoadingDiagnostics(true);
    try {
      const headers = await getAdminHeaders();
      const resp = await fetch('/api/admin/whatsapp/diagnostics', { headers });
      const json = await resp.json().catch(() => null);
      if (json?.success) {
        setDiagnostics(json);
        if (json.status) setStatus(json.status);
      }
    } catch {}
    finally {
      setLoadingDiagnostics(false);
    }
  }, [getAdminHeaders]);

  const handleSubscribeApp = async () => {
    setSubscribingApp(true);
    try {
      const headers = await getAdminHeaders();
      const resp = await fetch('/api/admin/whatsapp/subscribe-app', {
        method: 'POST',
        headers,
      });
      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data?.success) {
        toast.error(data?.error || 'Could not subscribe app to WABA');
        return;
      }
      toast.success('App subscribed to WhatsApp Business Account');
      await loadDiagnostics();
    } catch (err: any) {
      toast.error(err?.message || 'Subscribe failed');
    } finally {
      setSubscribingApp(false);
    }
  };

  const didInitialLoadRef = useRef(false);
  useEffect(() => {
    if (didInitialLoadRef.current) return;
    didInitialLoadRef.current = true;
    loadStatus();
    loadAuxData();
  }, [loadStatus, loadAuxData]);

  const loadedSettingsRef = useRef(false);
  useEffect(() => {
    if (section === 'settings' && !loadedSettingsRef.current) {
      loadedSettingsRef.current = true;
      loadBusinessAndAutomation();
      loadDiagnostics();
    }
  }, [section, loadBusinessAndAutomation, loadDiagnostics]);

  // Real-time conversations subscription
  useEffect(() => {
    const q = query(
      collection(db, 'wa_conversations'),
      orderBy('lastMessageAt', 'desc'),
      limit(100)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({
          phone: d.id,
          ...(d.data() as any),
        })) as WaConversation[];
        setConversations(list);
        setLoadingConvs(false);
      },
      (err) => {
        console.warn('[WA Inbox] conversations subscription:', err?.message);
        setLoadingConvs(false);
      }
    );
    return () => unsub();
  }, []);

  // Real-time quick replies & labels
  useEffect(() => {
    const unsubQr = onSnapshot(
      query(collection(db, 'wa_quick_replies'), orderBy('updatedAt', 'desc'), limit(100)),
      (snap) => setQuickReplies(snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) } as WaQuickReply))),
      () => {}
    );
    const unsubLabels = onSnapshot(
      query(collection(db, 'wa_labels'), orderBy('createdAt', 'desc'), limit(50)),
      (snap) => setLabels(snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) } as WaLabel))),
      () => {}
    );
    return () => {
      unsubQr();
      unsubLabels();
    };
  }, []);

  // Active conversation messages subscription
  useEffect(() => {
    if (!activePhone) {
      setMessages([]);
      return;
    }
    setLoadingMessages(true);
    const q = query(
      collection(db, 'wa_conversations', activePhone, 'messages'),
      orderBy('timestamp', 'asc'),
      limit(150)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) } as WaMessage));
        setMessages(list);
        setLoadingMessages(false);
      },
      (err) => {
        console.warn('[WA Inbox] messages subscription:', err?.message);
        setLoadingMessages(false);
      }
    );
    return () => unsub();
  }, [activePhone]);

  // Auto scroll to newest message
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, activePhone]);

  const activeConv = useMemo(
    () => conversations.find((c) => c.phone === activePhone) || null,
    [conversations, activePhone]
  );

  // Sync contact info form when switching chats
  useEffect(() => {
    if (activeConv) {
      setEditContactName(activeConv.contactName || '');
      setEditShopName(activeConv.shopName || '');
      setEditCity(activeConv.city || '');
      setEditNotes(activeConv.notes || '');
    }
  }, [activeConv?.phone, activeConv?.contactName, activeConv?.shopName, activeConv?.city, activeConv?.notes]);

  // Mark incoming chat read when opened
  useEffect(() => {
    if (!activeConv || !activeConv.unreadCount || activeConv.unreadCount <= 0) return;
    const latestInbound = [...messages].reverse().find((m) => m.direction === 'in' && m.wamid);
    (async () => {
      try {
        const headers = await getAdminHeaders();
        await fetch('/api/admin/whatsapp/mark-read', {
          method: 'POST',
          headers,
          body: JSON.stringify({ phone: activeConv.phone, wamid: latestInbound?.wamid || '' }),
        });
      } catch {}
    })();
  }, [activeConv?.phone, activeConv?.unreadCount, messages.length, getAdminHeaders]);

  const labelMap = useMemo(() => {
    const map = new Map<string, WaLabel>();
    for (const l of labels) map.set(l.id, l);
    return map;
  }, [labels]);

  const totalUnread = useMemo(
    () => conversations.reduce((acc, c) => acc + (c.archived ? 0 : Number(c.unreadCount || 0)), 0),
    [conversations]
  );

  const filteredConversations = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return conversations
      .filter((c) => {
        if (filterMode === 'archived') return Boolean(c.archived);
        if (c.archived) return false;
        if (filterMode === 'unread') return Number(c.unreadCount || 0) > 0;
        if (filterMode === 'open') return c.status === 'open' || c.status === 'pending';
        if (filterMode === 'resolved') return c.status === 'resolved';
        return true;
      })
      .filter((c) => {
        if (selectedLabelFilter === 'all') return true;
        return Array.isArray(c.labels) && c.labels.includes(selectedLabelFilter);
      })
      .filter((c) => {
        if (!q) return true;
        return (
          c.phone.includes(q) ||
          (c.contactName || '').toLowerCase().includes(q) ||
          (c.shopName || '').toLowerCase().includes(q) ||
          (c.city || '').toLowerCase().includes(q) ||
          (c.lastMessageText || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
        return Number(b.lastMessageAt || 0) - Number(a.lastMessageAt || 0);
      });
  }, [conversations, searchTerm, filterMode, selectedLabelFilter]);

  const windowStatus = useMemo(
    () => get24hWindowRemaining(activeConv?.lastInboundAt),
    [activeConv?.lastInboundAt]
  );

  const messageByWamid = useMemo(() => {
    const map = new Map<string, WaMessage>();
    for (const m of messages) {
      if (m.wamid) map.set(m.wamid, m);
    }
    return map;
  }, [messages]);

  const approvedTemplates = useMemo(
    () => templates.filter((t) => String(t.status || '').toUpperCase() === 'APPROVED'),
    [templates]
  );

  const selectedTemplate = useMemo(
    () => approvedTemplates.find((t) => t.key === selectedTemplateKey) || null,
    [approvedTemplates, selectedTemplateKey]
  );

  useEffect(() => {
    if (selectedTemplate) {
      setTemplateParams(new Array(selectedTemplate.variableCount || 0).fill(''));
    } else {
      setTemplateParams([]);
    }
  }, [selectedTemplate?.key, selectedTemplate?.variableCount]);

  const selectConversation = (phone: string) => {
    setActivePhone(phone);
    setReplyingTo(null);
    setSelectedFile(null);
    setShowEmojiPicker(false);
    setShowQuickPopover(false);
    setSection('chats');
    setMobilePane('thread');
  };

  const handleStartNewChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const norm = normalizeWaPhoneClient(newChatPhone);
    if (!norm) {
      toast.error('Enter a valid 10-digit Indian or international mobile number.');
      return;
    }
    const existing = conversations.find((c) => c.phone === norm);
    if (!existing) {
      const now = Date.now();
      await setDoc(doc(db, 'wa_conversations', norm), {
        phone: norm,
        ...(newChatName.trim() ? { contactName: newChatName.trim().slice(0, 160) } : {}),
        status: 'open',
        archived: false,
        pinned: false,
        unreadCount: 0,
        lastMessageText: '',
        lastMessageType: 'text',
        lastMessageAt: now,
        updatedAt: now,
      });
    }
    setShowNewChat(false);
    setNewChatPhone('');
    setNewChatName('');
    selectConversation(norm);
  };

  const handleSendMessage = async () => {
    if (!activePhone || sending) return;
    const text = draftText.trim();
    if (!text && !selectedFile) return;

    // Internal Private Note (never sent to customer)
    if (composerMode === 'note') {
      if (!text) return;
      setSending(true);
      try {
        const now = Date.now();
        const noteId = `note_${now}_${Math.random().toString(36).slice(2, 7)}`;
        await setDoc(doc(db, 'wa_conversations', activePhone, 'messages', noteId), {
          id: noteId,
          phone: activePhone,
          direction: 'note',
          type: 'note',
          body: text.slice(0, 4096),
          sentBy: user?.email || 'Admin',
          timestamp: now,
        });
        await updateDoc(doc(db, 'wa_conversations', activePhone), {
          lastMessageAt: activeConv?.lastMessageAt || now,
          updatedAt: now,
        });
        setDraftText('');
        toast.success('Private note added');
      } catch (err: any) {
        toast.error(err?.message || 'Failed to save note');
      } finally {
        setSending(false);
      }
      return;
    }

    setSending(true);
    try {
      const headers = await getAdminHeaders();
      if (selectedFile) {
        const form = new FormData();
        form.append('file', selectedFile);
        form.append('to', activePhone);
        if (text) form.append('caption', text);
        if (replyingTo?.wamid) form.append('replyToWamid', replyingTo.wamid);

        const resp = await fetch('/api/admin/whatsapp/send-media', {
          method: 'POST',
          headers: headers.Authorization ? { Authorization: headers.Authorization } : {},
          body: form,
        });
        const data = await resp.json().catch(() => null);
        if (!resp.ok || !data?.success) {
          toast.error(data?.error || 'Failed to send attachment');
          return;
        }
        setSelectedFile(null);
        setDraftText('');
        setReplyingTo(null);
        toast.success('Attachment sent');
      } else {
        const resp = await fetch('/api/admin/whatsapp/send-text', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            to: activePhone,
            body: text,
            replyToWamid: replyingTo?.wamid || undefined,
            replyToPreview: replyingTo ? (replyingTo.body || replyingTo.mediaFilename || replyingTo.type).slice(0, 200) : undefined,
            contactName: activeConv?.contactName,
          }),
        });
        const data = await resp.json().catch(() => null);
        if (!resp.ok || !data?.success) {
          toast.error(data?.error || 'Failed to send message');
          return;
        }
        setDraftText('');
        setReplyingTo(null);
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to send');
    } finally {
      setSending(false);
      setTimeout(() => textareaRef.current?.focus(), 40);
    }
  };

  const handleSendTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePhone || !selectedTemplate) return;
    setSending(true);
    try {
      const headers = await getAdminHeaders();
      const previewText = resolveTemplateBodyPreview(selectedTemplate.bodyText, templateParams);
      const resp = await fetch('/api/admin/whatsapp/send-template-inbox', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          to: activePhone,
          templateName: selectedTemplate.name,
          templateLanguage: selectedTemplate.language,
          bodyParams: templateParams,
          previewText,
          headerFormat: selectedTemplate.headerFormat,
          contactName: activeConv?.contactName,
        }),
      });
      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data?.success) {
        toast.error(data?.error || 'Failed to send template');
        return;
      }
      toast.success('Template sent');
      setShowTemplateModal(false);
      setSelectedTemplateKey('');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to send template');
    } finally {
      setSending(false);
    }
  };

  const handleSaveContactInfo = async () => {
    if (!activePhone) return;
    setSavingContact(true);
    try {
      await updateDoc(doc(db, 'wa_conversations', activePhone), {
        contactName: editContactName.trim().slice(0, 160),
        shopName: editShopName.trim().slice(0, 160),
        city: editCity.trim().slice(0, 120),
        notes: editNotes.trim().slice(0, 2000),
        updatedAt: Date.now(),
      });
      toast.success('Contact details saved');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save contact');
    } finally {
      setSavingContact(false);
    }
  };

  const updateConvFlag = async (patch: Partial<WaConversation>, message?: string) => {
    if (!activePhone) return;
    try {
      await updateDoc(doc(db, 'wa_conversations', activePhone), {
        ...patch,
        updatedAt: Date.now(),
      });
      if (message) toast.success(message);
    } catch (err: any) {
      toast.error(err?.message || 'Could not update chat');
    }
  };

  const toggleLabelOnActiveChat = async (labelId: string) => {
    if (!activeConv) return;
    const current = Array.isArray(activeConv.labels) ? activeConv.labels : [];
    const next = current.includes(labelId)
      ? current.filter((id) => id !== labelId)
      : [...current, labelId].slice(0, 15);
    await updateConvFlag({ labels: next });
  };

  const toggleOptOutForActiveChat = async () => {
    if (!activePhone) return;
    const isOptedOut = optOutPhones.has(activePhone);
    try {
      if (isOptedOut) {
        await deleteDoc(doc(db, 'wa_opt_outs', activePhone));
        const next = new Set(optOutPhones);
        next.delete(activePhone);
        setOptOutPhones(next);
        toast.success('Number removed from STOP list');
      } else {
        await setDoc(doc(db, 'wa_opt_outs', activePhone), {
          phone: activePhone,
          reason: 'manual',
          sourceText: 'Added from WhatsApp Inbox',
          optedOutAt: Date.now(),
        });
        const next = new Set(optOutPhones);
        next.add(activePhone);
        setOptOutPhones(next);
        toast.success('Number added to STOP list');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update opt-out status');
    }
  };

  const handleExportChatCsv = () => {
    if (!activePhone || messages.length === 0) {
      toast.error('No messages to export');
      return;
    }
    const headers = ['Time', 'Direction', 'Type', 'Message', 'Status', 'SentBy'];
    const rows = messages.map((m) => [
      new Date(m.timestamp).toISOString(),
      m.direction,
      m.type,
      m.body || m.mediaFilename || '',
      m.status || '',
      m.sentBy || '',
    ]);
    downloadCsv(`whatsapp-chat-${activePhone}.csv`, headers, rows);
    toast.success('Chat exported');
  };

  const handleSaveQuickReply = async (e: React.FormEvent) => {
    e.preventDefault();
    const shortcut = qrShortcut.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    if (!shortcut || !qrBody.trim()) {
      toast.error('Enter a shortcut (e.g. price) and message text.');
      return;
    }
    setQrSaving(true);
    try {
      const id = `qr_${shortcut}`.slice(0, 75);
      await setDoc(doc(db, 'wa_quick_replies', id), {
        id,
        shortcut,
        title: qrTitle.trim().slice(0, 120) || shortcut,
        body: qrBody.trim().slice(0, 2000),
        updatedAt: Date.now(),
      });
      setQrShortcut('');
      setQrTitle('');
      setQrBody('');
      toast.success(`Quick reply /${shortcut} saved`);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save quick reply');
    } finally {
      setQrSaving(false);
    }
  };

  const handleCreateLabel = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = labelName.trim().slice(0, 60);
    if (!name) return;
    try {
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'label';
      const id = `lbl_${slug}_${Date.now().toString(36).slice(-4)}`.slice(0, 75);
      await setDoc(doc(db, 'wa_labels', id), {
        id,
        name,
        color: labelColor,
        createdAt: Date.now(),
      });
      setLabelName('');
      toast.success(`Label "${name}" created`);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to create label');
    }
  };

  const handleSaveBusinessProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBizProfile(true);
    try {
      const headers = await getAdminHeaders();
      const resp = await fetch('/api/admin/whatsapp/business-profile', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          about: bizProfile.about,
          address: bizProfile.address,
          description: bizProfile.description,
          email: bizProfile.email,
          vertical: bizProfile.vertical,
          websites: bizProfile.websites.filter((w) => w.trim()),
        }),
      });
      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data?.success) {
        toast.error(data?.error || 'Could not update Meta business profile');
        return;
      }
      toast.success('Business profile synced with Meta');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update profile');
    } finally {
      setSavingBizProfile(false);
    }
  };

  const handleSaveAutomation = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAutomation(true);
    try {
      const headers = await getAdminHeaders();
      const resp = await fetch('/api/admin/whatsapp/automation', {
        method: 'POST',
        headers,
        body: JSON.stringify(automation),
      });
      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data?.success) {
        toast.error(data?.error || 'Failed to save auto-replies');
        return;
      }
      toast.success('Auto-reply settings saved');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save auto-replies');
    } finally {
      setSavingAutomation(false);
    }
  };

  const handleDraftChange = (val: string) => {
    setDraftText(val);
    if (composerMode === 'reply' && val.startsWith('/')) {
      setShowQuickPopover(true);
    } else if (!val.startsWith('/')) {
      setShowQuickPopover(false);
    }
  };

  const matchingQuickReplies = useMemo(() => {
    if (!draftText.startsWith('/')) return quickReplies;
    const term = draftText.slice(1).toLowerCase().trim();
    if (!term) return quickReplies;
    return quickReplies.filter(
      (q) =>
        q.shortcut.toLowerCase().includes(term) ||
        (q.title || '').toLowerCase().includes(term) ||
        q.body.toLowerCase().includes(term)
    );
  }, [quickReplies, draftText]);

  const applyQuickReply = (qr: WaQuickReply) => {
    setDraftText(qr.body);
    setShowQuickPopover(false);
    textareaRef.current?.focus();
  };

  const navItems: Array<{ id: DesktopSection; icon: React.ComponentType<{ className?: string }>; label: string }> = [
    { id: 'chats', icon: MessageSquare, label: 'Chats' },
    { id: 'quick_replies', icon: Zap, label: 'Quick Replies' },
    { id: 'labels', icon: Tag, label: 'Labels' },
    { id: 'settings', icon: Settings, label: 'Business Profile' },
  ];

  // Shared Contact Info Panel content (used on Desktop right rail & Mobile info screen)
  const renderContactInfoContent = () => {
    if (!activeConv) {
      return (
        <div className="p-6 text-center text-xs text-slate-500">
          Select a conversation to view contact details.
        </div>
      );
    }
    const isOptedOut = optOutPhones.has(activeConv.phone);
    return (
      <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
        <div className="p-5 flex flex-col items-center text-center gap-2">
          <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-800 font-bold text-xl flex items-center justify-center">
            {getInitials(activeConv.contactName || activeConv.shopName, activeConv.phone)}
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              {activeConv.contactName || activeConv.shopName || formatDisplayPhone(activeConv.phone)}
            </h3>
            <p className="text-xs text-slate-500 tabular-nums mt-0.5">
              {formatDisplayPhone(activeConv.phone)}
            </p>
          </div>
          <div className="flex items-center gap-2 pt-2">
            <a
              href={`tel:+${activeConv.phone}`}
              className="h-9 px-3 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5"
            >
              <Phone className="w-3.5 h-3.5" />
              <span>Call</span>
            </a>
            <button
              type="button"
              onClick={handleExportChatCsv}
              className="h-9 px-3 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export</span>
            </button>
          </div>
        </div>

        <div className="p-4 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-500 font-medium">Conversation status</span>
            <select
              value={activeConv.status || 'open'}
              onChange={(e) => updateConvFlag({ status: e.target.value as WaConversation['status'] }, 'Status updated')}
              className="text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1"
            >
              <option value="open">Open</option>
              <option value="pending">Pending</option>
              <option value="resolved">Resolved</option>
              <option value="snoozed">Snoozed</option>
            </select>
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-500 font-medium">24h Meta window</span>
            <span className={windowStatus.open ? 'text-emerald-700 font-semibold tabular-nums' : 'text-amber-700 font-semibold'}>
              {windowStatus.open ? 'Open' : 'Template only'}
            </span>
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-500 font-medium">Marketing opt-out</span>
            <button
              type="button"
              onClick={toggleOptOutForActiveChat}
              className={`text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                isOptedOut ? 'text-rose-600 hover:text-rose-700' : 'text-emerald-700 hover:text-emerald-800'
              }`}
            >
              <Ban className="w-3.5 h-3.5" />
              <span>{isOptedOut ? 'Unsubscribed (Restore)' : 'Subscribed (Block)'}</span>
            </button>
          </div>
        </div>

        {/* Labels */}
        <div className="p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-700">Labels</span>
            <button
              type="button"
              onClick={() => {
                setSection('labels');
                setMobilePane('list');
              }}
              className="text-[11px] font-semibold text-emerald-700 hover:underline cursor-pointer"
            >
              Manage
            </button>
          </div>
          {labels.length === 0 ? (
            <p className="text-xs text-slate-400">No labels created yet.</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {labels.map((lbl) => {
                const active = (activeConv.labels || []).includes(lbl.id);
                return (
                  <button
                    key={lbl.id}
                    type="button"
                    onClick={() => toggleLabelOnActiveChat(lbl.id)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 border transition cursor-pointer ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: lbl.color }}
                    />
                    <span>{lbl.name}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Editable Contact CRM Fields */}
        <div className="p-4 space-y-3">
          <h4 className="text-xs font-bold text-slate-700">Contact Details &amp; Notes</h4>
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-slate-500">Contact Name</span>
            <input
              type="text"
              value={editContactName}
              onChange={(e) => setEditContactName(e.target.value)}
              placeholder="Owner name"
              className="w-full h-9 px-2.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-emerald-600"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-slate-500">Shop Name</span>
            <input
              type="text"
              value={editShopName}
              onChange={(e) => setEditShopName(e.target.value)}
              placeholder="e.g. City Prints Kochi"
              className="w-full h-9 px-2.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-emerald-600"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-slate-500">City / District</span>
            <input
              type="text"
              value={editCity}
              onChange={(e) => setEditCity(e.target.value)}
              placeholder="e.g. Ernakulam"
              className="w-full h-9 px-2.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-emerald-600"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-slate-500">Internal Notes</span>
            <textarea
              rows={3}
              value={editNotes}
              onChange={(e) => setEditNotes(e.target.value)}
              placeholder="Plan interest, follow-up date, printer model…"
              className="w-full p-2.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-emerald-600 resize-none"
            />
          </label>
          <button
            type="button"
            onClick={handleSaveContactInfo}
            disabled={savingContact}
            className="w-full h-9 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition cursor-pointer disabled:opacity-60 inline-flex items-center justify-center gap-1.5"
          >
            {savingContact && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Save Details</span>
          </button>
        </div>

        {/* Actions */}
        <div className="p-4 space-y-2">
          <button
            type="button"
            onClick={() => updateConvFlag({ pinned: !activeConv.pinned }, activeConv.pinned ? 'Chat unpinned' : 'Chat pinned')}
            className="w-full h-9 px-3 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-2 cursor-pointer"
          >
            <Pin className="w-3.5 h-3.5" />
            <span>{activeConv.pinned ? 'Unpin conversation' : 'Pin conversation'}</span>
          </button>
          <button
            type="button"
            onClick={() => updateConvFlag({ archived: !activeConv.archived }, activeConv.archived ? 'Chat restored' : 'Chat archived')}
            className="w-full h-9 px-3 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-2 cursor-pointer"
          >
            <Archive className="w-3.5 h-3.5" />
            <span>{activeConv.archived ? 'Unarchive chat' : 'Archive chat'}</span>
          </button>
        </div>
      </div>
    );
  };

  // Secondary management panels (Quick Replies, Labels, Business Profile & Automation)
  const renderManagementPanel = () => {
    if (section === 'quick_replies') {
      return (
        <div className="flex-1 overflow-y-auto bg-[#f8f9fb] p-4 sm:p-8">
          <div className="max-w-3xl mx-auto space-y-6">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Quick Replies</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Type <span className="font-semibold text-slate-800">/shortcut</span> in any chat composer to insert saved Malayalam or English replies.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSection('chats')}
                className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Back to Chats
              </button>
            </div>

            <form onSubmit={handleSaveQuickReply} className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-xs font-semibold text-slate-700">Shortcut (no spaces)</span>
                  <input
                    type="text"
                    value={qrShortcut}
                    onChange={(e) => setQrShortcut(e.target.value)}
                    placeholder="e.g. price, setup, demo"
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-600"
                    required
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-semibold text-slate-700">Title (optional)</span>
                  <input
                    type="text"
                    value={qrTitle}
                    onChange={(e) => setQrTitle(e.target.value)}
                    placeholder="e.g. Partner Pricing Info"
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-600"
                  />
                </label>
              </div>
              <label className="space-y-1 block">
                <span className="text-xs font-semibold text-slate-700">Message Text (English / Malayalam)</span>
                <textarea
                  rows={3}
                  value={qrBody}
                  onChange={(e) => setQrBody(e.target.value)}
                  placeholder="Write your reusable reply…"
                  className="w-full p-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-600 resize-none"
                  required
                />
              </label>
              <button
                type="submit"
                disabled={qrSaving}
                className="h-10 px-5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {qrSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                <span>Save Quick Reply</span>
              </button>
            </form>

            <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
              {quickReplies.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  No quick replies yet. Add one above to reply faster on mobile and desktop.
                </div>
              ) : (
                quickReplies.map((qr) => (
                  <div key={qr.id} className="p-4 flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-emerald-700">/{qr.shortcut}</span>
                        {qr.title && qr.title !== qr.shortcut && (
                          <span className="text-xs text-slate-500">{qr.title}</span>
                        )}
                      </div>
                      <p className="text-xs text-slate-700 whitespace-pre-wrap break-words">{qr.body}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteDoc(doc(db, 'wa_quick_replies', qr.id)).then(() => toast.success('Deleted'))}
                      className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                      title="Delete quick reply"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      );
    }

    if (section === 'labels') {
      return (
        <div className="flex-1 overflow-y-auto bg-[#f8f9fb] p-4 sm:p-8">
          <div className="max-w-2xl mx-auto space-y-6">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Labels</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Organize print shop leads and active partners with color-coded labels.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSection('chats')}
                className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Back to Chats
              </button>
            </div>

            <form onSubmit={handleCreateLabel} className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  value={labelName}
                  onChange={(e) => setLabelName(e.target.value)}
                  placeholder="Label name (e.g. Hot Lead, Paid Shop, Support)"
                  className="flex-1 h-10 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-600"
                  required
                />
                <button
                  type="submit"
                  className="h-10 px-5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Label</span>
                </button>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs text-slate-500 mr-1">Color:</span>
                {LABEL_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setLabelColor(hex)}
                    className={`w-7 h-7 rounded-full cursor-pointer transition ${
                      labelColor === hex ? 'ring-2 ring-offset-2 ring-slate-900' : 'opacity-80 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: hex }}
                    aria-label={`Color ${hex}`}
                  />
                ))}
              </div>
            </form>

            <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
              {labels.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  No labels yet. Create labels like Hot Lead, Demo Booked, or Active Partner.
                </div>
              ) : (
                labels.map((lbl) => (
                  <div key={lbl.id} className="px-4 py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <span className="w-3 h-3 rounded-full" style={{ backgroundColor: lbl.color }} />
                      <span className="text-sm font-medium text-slate-900">{lbl.name}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteDoc(doc(db, 'wa_labels', lbl.id)).then(() => toast.success('Label deleted'))}
                      className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="flex-1 overflow-y-auto bg-[#f8f9fb] p-4 sm:p-8">
        <div className="max-w-3xl mx-auto space-y-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Business Profile &amp; Auto-Replies</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Update your public WhatsApp Business profile on Meta and configure Greeting / Away messages.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSection('chats')}
              className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Back to Chats
            </button>
          </div>

          {/* Incoming Messages & Webhook Diagnostics */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Incoming Messages Diagnostics</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Callback URL: <span className="font-mono text-slate-800">{typeof window !== 'undefined' ? window.location.origin : 'https://www.eaziprints.com'}/api/webhooks/whatsapp</span>
                </p>
              </div>
              <button
                type="button"
                onClick={loadDiagnostics}
                disabled={loadingDiagnostics}
                className="h-8 px-3 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingDiagnostics ? 'animate-spin' : ''}`} />
                <span>Run Check</span>
              </button>
            </div>

            {diagnostics?.env && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {Object.entries(diagnostics.env).map(([k, ok]) => (
                  <div
                    key={k}
                    className={`px-3 py-2 rounded-lg border flex items-center justify-between gap-2 ${
                      ok ? 'bg-emerald-50/60 border-emerald-200 text-emerald-900' : 'bg-rose-50 border-rose-200 text-rose-800'
                    }`}
                  >
                    <span className="font-mono text-[11px] truncate">{k}</span>
                    <span className="font-bold shrink-0">{ok ? 'SET' : 'MISSING'}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="border-t border-slate-100 pt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="space-y-0.5">
                <span className="font-semibold text-slate-800">Meta WABA App Subscription</span>
                <p className="text-slate-500">
                  {diagnostics?.subscribedApps?.ok
                    ? diagnostics.subscribedApps.subscribed
                      ? `Subscribed (${diagnostics.subscribedApps.apps?.map((a) => a.name).join(', ') || 'Active'})`
                      : 'Not subscribed yet — Meta will NOT forward incoming messages until subscribed.'
                    : diagnostics?.subscribedApps?.error || 'Click Run Check to verify.'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleSubscribeApp}
                disabled={subscribingApp || !diagnostics?.env?.WHATSAPP_ACCESS_TOKEN}
                className="h-9 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50"
              >
                {subscribingApp && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Subscribe App</span>
              </button>
            </div>

            <div className="border-t border-slate-100 pt-3 space-y-1.5 text-xs text-slate-600">
              <p className="font-semibold text-slate-800">Checklist in Meta Developer Dashboard:</p>
              <p>1. Set Callback URL to <span className="font-mono text-slate-900">https://www.eaziprints.com/api/webhooks/whatsapp</span> and Verify Token matching <span className="font-mono text-slate-900">WHATSAPP_WEBHOOK_VERIFY_TOKEN</span>.</p>
              <p>2. Under Webhook Fields, toggle <span className="font-semibold text-slate-900">messages</span> to <span className="font-semibold text-emerald-700">Subscribed</span>.</p>
              <p>3. <span className="font-semibold text-amber-800">Publish your Meta App</span> (Live mode) — unpublished apps do NOT deliver real WhatsApp messages.</p>
              <p>4. Confirm <span className="font-mono text-slate-900">WHATSAPP_APP_SECRET</span> matches Meta App Settings &rarr; Basic &rarr; App Secret.</p>
            </div>

            {diagnostics?.recentWebhookEvents && diagnostics.recentWebhookEvents.length > 0 && (
              <div className="border-t border-slate-100 pt-3 space-y-1.5">
                <p className="text-xs font-semibold text-slate-800">Recent Webhook Hits (this server instance)</p>
                <div className="max-h-40 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg text-[11px] font-mono">
                  {diagnostics.recentWebhookEvents.map((ev, i) => (
                    <div key={i} className="px-3 py-1.5 flex items-center justify-between gap-2">
                      <span className={ev.status >= 400 ? 'text-rose-700 font-semibold' : 'text-emerald-700 font-semibold'}>
                        {ev.method} {ev.status} · {ev.reason}
                      </span>
                      <span className="text-slate-400 shrink-0 tabular-nums">
                        {new Date(ev.at).toLocaleTimeString('en-IN')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <form onSubmit={handleSaveAutomation} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">Greeting &amp; Away Messages</h3>
            <div className="space-y-2">
              <label className="flex items-center justify-between gap-3 text-xs font-semibold text-slate-800 cursor-pointer">
                <span>Send Greeting Message automatically (once per 12h)</span>
                <input
                  type="checkbox"
                  checked={automation.greetingEnabled}
                  onChange={(e) => setAutomation((p) => ({ ...p, greetingEnabled: e.target.checked }))}
                  className="w-4 h-4 accent-emerald-600"
                />
              </label>
              <textarea
                rows={3}
                value={automation.greetingText}
                onChange={(e) => setAutomation((p) => ({ ...p, greetingText: e.target.value }))}
                placeholder="നമസ്കാരം! EaziPrints ലേക്ക് സ്വാഗതം…"
                className="w-full p-3 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-emerald-600 resize-none"
              />
            </div>

            <div className="space-y-2 border-t border-slate-100 pt-4">
              <label className="flex items-center justify-between gap-3 text-xs font-semibold text-slate-800 cursor-pointer">
                <span>Send Away Message outside business hours (IST)</span>
                <input
                  type="checkbox"
                  checked={automation.awayEnabled}
                  onChange={(e) => setAutomation((p) => ({ ...p, awayEnabled: e.target.checked }))}
                  className="w-4 h-4 accent-emerald-600"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-500">Open (IST)</span>
                  <input
                    type="time"
                    value={automation.hoursStart}
                    onChange={(e) => setAutomation((p) => ({ ...p, hoursStart: e.target.value }))}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 text-xs tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-500">Close (IST)</span>
                  <input
                    type="time"
                    value={automation.hoursEnd}
                    onChange={(e) => setAutomation((p) => ({ ...p, hoursEnd: e.target.value }))}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 text-xs tabular-nums"
                  />
                </label>
              </div>
              <textarea
                rows={2}
                value={automation.awayText}
                onChange={(e) => setAutomation((p) => ({ ...p, awayText: e.target.value }))}
                placeholder="We are currently closed. Our team will reply tomorrow morning."
                className="w-full p-3 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-emerald-600 resize-none"
              />
            </div>

            <p className="text-[11px] text-slate-500">
              Keyword enquiry auto-replies, the <strong>PARTNER UP</strong> onboarding bot, setup video link, and the partner directory are managed in{' '}
              <Link to="/master-admin" className="font-semibold text-emerald-700 hover:underline">
                Master Admin → WhatsApp → Partners &amp; Auto-Reply
              </Link>
              .
            </p>
            <button
              type="submit"
              disabled={savingAutomation}
              className="h-10 px-5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {savingAutomation && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Save Auto-Replies</span>
            </button>
          </form>

          <form onSubmit={handleSaveBusinessProfile} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Meta WhatsApp Business Profile</h3>
              {loadingBizProfile && <Loader2 className="w-4 h-4 animate-spin text-slate-400" />}
            </div>
            {!status?.configured && (
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
                Add your 5 Meta <code className="font-semibold">WHATSAPP_*</code> environment variables in Vercel / Secrets to sync your live Business Profile.
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="text-xs font-medium text-slate-600">About (status line)</span>
                <input
                  type="text"
                  maxLength={139}
                  value={bizProfile.about}
                  onChange={(e) => setBizProfile((p) => ({ ...p, about: e.target.value }))}
                  placeholder="Smart QR Printing for Kerala"
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-medium text-slate-600">Business Email</span>
                <input
                  type="email"
                  value={bizProfile.email}
                  onChange={(e) => setBizProfile((p) => ({ ...p, email: e.target.value }))}
                  placeholder="info@eaziprints.com"
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs"
                />
              </label>
              <label className="space-y-1 sm:col-span-2">
                <span className="text-xs font-medium text-slate-600">Description</span>
                <textarea
                  rows={2}
                  maxLength={512}
                  value={bizProfile.description}
                  onChange={(e) => setBizProfile((p) => ({ ...p, description: e.target.value }))}
                  className="w-full p-3 rounded-lg border border-slate-200 text-xs resize-none"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-medium text-slate-600">Address</span>
                <input
                  type="text"
                  maxLength={256}
                  value={bizProfile.address}
                  onChange={(e) => setBizProfile((p) => ({ ...p, address: e.target.value }))}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-medium text-slate-600">Website URL</span>
                <input
                  type="url"
                  value={bizProfile.websites[0] || ''}
                  onChange={(e) => setBizProfile((p) => ({ ...p, websites: [e.target.value] }))}
                  placeholder="https://www.eaziprints.com"
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs"
                />
              </label>
            </div>
            <button
              type="submit"
              disabled={savingBizProfile || !status?.configured}
              className="h-10 px-5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {savingBizProfile && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Sync Profile to Meta</span>
            </button>
          </form>

          <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3">
            <div className="text-xs text-slate-600">
              <span className="font-semibold text-slate-900">Need bulk Excel broadcasts?</span> Open the Campaigns tab in Master Admin.
            </div>
            <Link
              to="/admin"
              className="h-9 px-3.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 shrink-0"
            >
              <span>Master Admin</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="h-[100dvh] w-full overflow-hidden flex bg-[#f0f2f5] text-slate-900 font-sans">
      {/* 1. DESKTOP SLIM ICON RAIL */}
      <aside className="hidden lg:flex w-14 bg-[#111b21] text-slate-300 flex-col items-center justify-between py-3 shrink-0 select-none">
        <div className="flex flex-col items-center gap-2">
          <div
            className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-bold text-xs mb-2"
            title="EaziPrints WhatsApp Business"
          >
            WA
          </div>
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                title={item.label}
                aria-label={item.label}
                className={`relative w-10 h-10 rounded-xl flex items-center justify-center transition cursor-pointer ${
                  active ? 'bg-white/15 text-white' : 'text-slate-400 hover:text-white hover:bg-white/10'
                }`}
              >
                <Icon className="w-5 h-5" />
                {item.id === 'chats' && totalUnread > 0 && (
                  <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-emerald-500 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {totalUnread > 99 ? '99+' : totalUnread}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col items-center gap-2">
          <Link
            to="/admin"
            title="Back to Master Admin"
            aria-label="Back to Master Admin"
            className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 transition"
          >
            <ArrowLeft className="w-5 h-5" />
          </Link>
        </div>
      </aside>

      {/* 2. MANAGEMENT VIEW (Desktop & Mobile) OR CHAT WORKSPACE */}
      {section !== 'chats' ? (
        <div className="flex-1 flex flex-col min-w-0 min-h-0">
          {/* Mobile top header for management views */}
          <header className="lg:hidden h-14 bg-white border-b border-slate-200 px-3 flex items-center justify-between gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSection('chats')}
              className="w-11 h-11 rounded-full flex items-center justify-center text-slate-700 hover:bg-slate-100 cursor-pointer"
              aria-label="Back to chats"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <span className="text-sm font-bold text-slate-900 flex-1">
              {navItems.find((n) => n.id === section)?.label}
            </span>
          </header>
          {renderManagementPanel()}
          {/* Mobile bottom nav */}
          <nav className="lg:hidden bg-white border-t border-slate-200 flex items-center justify-around shrink-0 pb-[env(safe-area-inset-bottom)]">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSection(item.id);
                    setMobilePane('list');
                  }}
                  className={`flex-1 h-14 flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer ${
                    active ? 'text-emerald-700' : 'text-slate-500'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span className="truncate">{item.id === 'quick_replies' ? 'Replies' : item.id === 'settings' ? 'Profile' : item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      ) : (
        <div className="flex-1 flex min-w-0 min-h-0">
          {/* CONVERSATION LIST PANE */}
          <section
            className={`${
              mobilePane === 'list' ? 'flex' : 'hidden'
            } lg:flex w-full lg:w-[330px] xl:w-[360px] bg-white border-r border-slate-200 flex-col min-h-0 shrink-0`}
          >
            {/* List Header */}
            <header className="h-14 px-3 sm:px-4 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0 bg-white">
              <div className="flex items-center gap-2 min-w-0">
                <Link
                  to="/admin"
                  className="lg:hidden w-9 h-9 rounded-full flex items-center justify-center text-slate-600 hover:bg-slate-100 shrink-0"
                  aria-label="Back to Admin"
                >
                  <ArrowLeft className="w-5 h-5" />
                </Link>
                <div className="min-w-0">
                  <h1 className="text-[15px] font-bold text-slate-900 leading-tight truncate">
                    WhatsApp Business
                  </h1>
                  <p className="text-[11px] text-slate-500 truncate">
                    {status?.connected
                      ? status.verifiedName || status.displayPhoneNumber || 'Connected'
                      : status?.configured
                      ? 'API error · Check setup'
                      : 'Meta API not connected'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    loadStatus();
                    loadAuxData();
                  }}
                  title="Refresh"
                  aria-label="Refresh status"
                  className="w-9 h-9 rounded-full flex items-center justify-center text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowNewChat(true)}
                  title="New chat"
                  aria-label="New chat"
                  className="h-9 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>New</span>
                </button>
              </div>
            </header>

            {/* Search & Filter Row */}
            <div className="p-2.5 border-b border-slate-100 space-y-2 shrink-0 bg-white">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search name, shop, phone or message"
                  className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#f0f2f5] text-xs text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-emerald-600"
                />
              </div>
              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                {(
                  [
                    ['all', 'All'],
                    ['unread', 'Unread'],
                    ['open', 'Open'],
                    ['resolved', 'Resolved'],
                    ['archived', 'Archived'],
                  ] as Array<[FilterMode, string]>
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setFilterMode(mode)}
                    className={`px-2.5 h-7 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition ${
                      filterMode === mode
                        ? 'bg-emerald-50 text-emerald-800 font-semibold'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {labels.length > 0 && (
                <select
                  value={selectedLabelFilter}
                  onChange={(e) => setSelectedLabelFilter(e.target.value)}
                  className="w-full h-8 px-2 rounded-lg border border-slate-200 text-xs text-slate-700 bg-white"
                >
                  <option value="all">All labels</option>
                  {labels.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Chat List Scrollable Area */}
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {loadingConvs ? (
                <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Loading conversations…</span>
                </div>
              ) : filteredConversations.length === 0 ? (
                <div className="px-6 py-12 text-center space-y-2">
                  <MessageSquare className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="text-sm font-semibold text-slate-700">No conversations yet</p>
                  <p className="text-xs text-slate-500">
                    Incoming WhatsApp replies appear here automatically, or click <span className="font-semibold">New</span> to message a number.
                  </p>
                </div>
              ) : (
                filteredConversations.map((c) => {
                  const selected = c.phone === activePhone;
                  const unread = Number(c.unreadCount || 0);
                  const displayName = c.contactName || c.shopName || formatDisplayPhone(c.phone);
                  const chatLabels = (c.labels || []).map((id) => labelMap.get(id)).filter(Boolean) as WaLabel[];
                  return (
                    <button
                      key={c.phone}
                      type="button"
                      onClick={() => selectConversation(c.phone)}
                      className={`w-full px-3 py-3 flex items-start gap-3 text-left transition cursor-pointer ${
                        selected ? 'bg-[#f0f2f5]' : 'bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="w-11 h-11 rounded-full bg-emerald-100 text-emerald-800 font-bold text-sm flex items-center justify-center shrink-0">
                        {getInitials(c.contactName || c.shopName, c.phone)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[14px] font-semibold text-slate-900 truncate flex items-center gap-1">
                            {c.pinned && <Pin className="w-3 h-3 text-slate-400 shrink-0" />}
                            <span className="truncate">{displayName}</span>
                          </span>
                          <span
                            className={`text-[11px] tabular-nums shrink-0 ${
                              unread > 0 ? 'text-emerald-700 font-semibold' : 'text-slate-400'
                            }`}
                          >
                            {formatShortTime(c.lastMessageAt)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-0.5">
                          <div className="flex items-center gap-1 min-w-0 text-xs text-slate-500">
                            {c.lastMessageDirection === 'out' && (
                              <DeliveryTicks status={c.lastMessageStatus} />
                            )}
                            <span className="truncate">
                              {c.lastMessageText || (c.lastMessageType === 'template' ? 'Template message' : 'Start a conversation')}
                            </span>
                          </div>
                          {unread > 0 && (
                            <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-emerald-600 text-white text-[11px] font-bold flex items-center justify-center tabular-nums shrink-0">
                              {unread > 99 ? '99+' : unread}
                            </span>
                          )}
                        </div>
                        {chatLabels.length > 0 && (
                          <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                            {chatLabels.slice(0, 3).map((l) => (
                              <span
                                key={l.id}
                                className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-600"
                              >
                                <span
                                  className="w-1.5 h-1.5 rounded-full"
                                  style={{ backgroundColor: l.color }}
                                />
                                {l.name}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Mobile Bottom Navigation (shown only on List view) */}
            <nav className="lg:hidden bg-white border-t border-slate-200 flex items-center justify-around shrink-0 pb-[env(safe-area-inset-bottom)]">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSection(item.id)}
                    className={`flex-1 h-14 flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer ${
                      active ? 'text-emerald-700' : 'text-slate-500'
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                    <span>{item.id === 'quick_replies' ? 'Replies' : item.id === 'settings' ? 'Profile' : item.label}</span>
                  </button>
                );
              })}
            </nav>
          </section>

          {/* CENTER MESSAGE THREAD PANE */}
          <main
            className={`${
              mobilePane === 'thread' ? 'flex' : 'hidden'
            } lg:flex flex-1 min-w-0 min-h-0 flex-col bg-[#efeae2]`}
          >
            {!activeConv ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-8 bg-[#f0f2f5]">
                <div className="w-16 h-16 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mb-4">
                  <MessageSquare className="w-8 h-8" />
                </div>
                <h2 className="text-lg font-bold text-slate-900">EaziPrints WhatsApp Business</h2>
                <p className="text-sm text-slate-500 max-w-sm mt-1">
                  Select a chat to reply with text, photos, PDFs, voice notes, Malayalam templates, quick replies, or private team notes.
                </p>
                {!status?.configured && (
                  <p className="mt-4 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2 max-w-md">
                    Meta API keys are not set yet. Add the 5 <span className="font-semibold">WHATSAPP_*</span> environment variables and redeploy to send &amp; receive live messages.
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => setSection('settings')}
                  className="mt-4 h-9 px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5" />
                  <span>Check Incoming Webhook Diagnostics</span>
                </button>
              </div>
            ) : (
              <>
                {/* Thread Header */}
                <header className="h-14 bg-white border-b border-slate-200 px-2.5 sm:px-4 flex items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => setMobilePane('list')}
                      className="lg:hidden w-10 h-10 rounded-full flex items-center justify-center text-slate-700 hover:bg-slate-100 shrink-0 cursor-pointer"
                      aria-label="Back to chat list"
                    >
                      <ArrowLeft className="w-5 h-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (window.innerWidth < 1024) setMobilePane('info');
                        else setShowDesktopInfo((v) => !v);
                      }}
                      className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer flex-1"
                    >
                      <div className="w-9 h-9 rounded-full bg-emerald-100 text-emerald-800 font-bold text-xs flex items-center justify-center shrink-0">
                        {getInitials(activeConv.contactName || activeConv.shopName, activeConv.phone)}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-900 truncate">
                          {activeConv.contactName || activeConv.shopName || formatDisplayPhone(activeConv.phone)}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate tabular-nums">
                          {formatDisplayPhone(activeConv.phone)} ·{' '}
                          <span className={windowStatus.open ? 'text-emerald-700' : 'text-amber-700'}>
                            {windowStatus.label}
                          </span>
                        </div>
                      </div>
                    </button>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        updateConvFlag(
                          { status: activeConv.status === 'resolved' ? 'open' : 'resolved' },
                          activeConv.status === 'resolved' ? 'Chat reopened' : 'Chat marked resolved'
                        )
                      }
                      className="h-8 px-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 hidden sm:inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{activeConv.status === 'resolved' ? 'Reopen' : 'Resolve'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowTemplateModal(true)}
                      title="Send approved template"
                      className="w-9 h-9 rounded-full flex items-center justify-center text-slate-600 hover:bg-slate-100 cursor-pointer"
                    >
                      <FileText className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (window.innerWidth < 1024) setMobilePane('info');
                        else setShowDesktopInfo((v) => !v);
                      }}
                      title="Contact info"
                      aria-label="Contact info"
                      className="w-9 h-9 rounded-full flex items-center justify-center text-slate-600 hover:bg-slate-100 cursor-pointer"
                    >
                      <Info className="w-4 h-4" />
                    </button>
                  </div>
                </header>

                {/* Message Timeline */}
                <div className="flex-1 overflow-y-auto px-3 sm:px-6 py-4 space-y-2">
                  {loadingMessages ? (
                    <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-600">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Loading messages…</span>
                    </div>
                  ) : messages.length === 0 ? (
                    <div className="max-w-sm mx-auto mt-10 bg-white/90 rounded-xl p-4 text-center text-xs text-slate-600 border border-slate-200/70">
                      No messages yet with {formatDisplayPhone(activeConv.phone)}. Send a pre-approved template to start the conversation.
                    </div>
                  ) : (
                    messages.map((m, idx) => {
                      const prev = messages[idx - 1];
                      const showDate =
                        !prev || formatDateDivider(prev.timestamp) !== formatDateDivider(m.timestamp);
                      const isNote = m.direction === 'note';
                      const isOut = m.direction === 'out';
                      const quotedMsg = m.replyToWamid ? messageByWamid.get(m.replyToWamid) : undefined;
                      const quotedText = m.replyToPreview || quotedMsg?.body || quotedMsg?.mediaFilename || '';

                      return (
                        <React.Fragment key={m.id}>
                          {showDate && (
                            <div className="flex justify-center my-3">
                              <span className="px-3 py-1 rounded-lg bg-white/90 text-[11px] font-medium text-slate-600 border border-black/5">
                                {formatDateDivider(m.timestamp)}
                              </span>
                            </div>
                          )}

                          <div
                            className={`flex group ${
                              isNote ? 'justify-center' : isOut ? 'justify-end' : 'justify-start'
                            }`}
                          >
                            <div
                              className={`relative max-w-[85%] sm:max-w-[70%] rounded-xl px-3 py-2 text-[13.5px] leading-relaxed border border-black/5 ${
                                isNote
                                  ? 'bg-amber-50 text-amber-950 border-amber-200 w-full max-w-md'
                                  : isOut
                                  ? 'bg-[#d9fdd3] text-slate-900'
                                  : 'bg-white text-slate-900'
                              }`}
                            >
                              {isNote && (
                                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-800 mb-1">
                                  <Lock className="w-3 h-3" />
                                  <span>Private Note · Internal only</span>
                                </div>
                              )}

                              {!isNote && m.type === 'template' && m.templateName && (
                                <div className="text-[11px] font-semibold text-emerald-800 mb-1">
                                  Template: {m.templateName} ({m.templateLanguage || 'en'})
                                </div>
                              )}

                              {quotedText && (
                                <div className="mb-1.5 px-2.5 py-1.5 rounded-lg bg-black/5 text-xs text-slate-700 truncate">
                                  {quotedText}
                                </div>
                              )}

                              {m.mediaId && (
                                <div className={m.body ? 'mb-1.5' : ''}>
                                  <WaMediaView
                                    mediaId={m.mediaId}
                                    mediaType={m.type}
                                    mimeType={m.mediaMimeType}
                                    filename={m.mediaFilename}
                                    getAdminHeaders={getAdminHeaders}
                                    onOpenLightbox={(url, title) => setLightbox({ url, title })}
                                  />
                                </div>
                              )}

                              {m.body && (
                                <p className="whitespace-pre-wrap break-words">{m.body}</p>
                              )}

                              <div className="flex items-center justify-end gap-1.5 mt-1 text-[10.5px] text-slate-500 tabular-nums">
                                {!isNote && isOut && m.sentBy === 'Auto-Reply' && (
                                  <span className="text-emerald-800 font-medium">Auto</span>
                                )}
                                <span>
                                  {new Date(m.timestamp).toLocaleTimeString('en-IN', {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                    hour12: true,
                                  })}
                                </span>
                                {isOut && <DeliveryTicks status={m.status} />}
                              </div>

                              {!isNote && m.wamid && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReplyingTo(m);
                                    setComposerMode('reply');
                                    textareaRef.current?.focus();
                                  }}
                                  title="Reply"
                                  className={`opacity-0 group-hover:opacity-100 focus:opacity-100 absolute top-1 ${
                                    isOut ? '-left-8' : '-right-8'
                                  } w-7 h-7 rounded-full bg-white border border-slate-200 flex items-center justify-center text-slate-500 hover:text-slate-900 cursor-pointer transition`}
                                >
                                  <Reply className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        </React.Fragment>
                      );
                    })
                  )}
                  <div ref={messagesEndRef} />
                </div>

                {/* Sticky Composer */}
                <footer className="bg-[#f0f2f5] border-t border-slate-200 px-2.5 sm:px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] shrink-0 space-y-2 relative">
                  {/* Reply vs Private Note Switch */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex items-center bg-slate-200/80 p-0.5 rounded-lg">
                      <button
                        type="button"
                        onClick={() => setComposerMode('reply')}
                        className={`px-3 h-7 rounded-md text-xs font-semibold cursor-pointer transition ${
                          composerMode === 'reply' ? 'bg-white text-slate-900' : 'text-slate-600'
                        }`}
                      >
                        Reply
                      </button>
                      <button
                        type="button"
                        onClick={() => setComposerMode('note')}
                        className={`px-3 h-7 rounded-md text-xs font-semibold cursor-pointer transition inline-flex items-center gap-1 ${
                          composerMode === 'note' ? 'bg-amber-200 text-amber-950' : 'text-slate-600'
                        }`}
                      >
                        <Lock className="w-3 h-3" />
                        <span>Private Note</span>
                      </button>
                    </div>

                    {composerMode === 'reply' && !windowStatus.open && (
                      <button
                        type="button"
                        onClick={() => setShowTemplateModal(true)}
                        className="text-xs font-semibold text-amber-800 hover:underline cursor-pointer truncate"
                      >
                        24h closed · Use Template
                      </button>
                    )}
                  </div>

                  {/* Quick Replies Popover */}
                  {showQuickPopover && composerMode === 'reply' && (
                    <div className="bg-white border border-slate-200 rounded-xl shadow-lg max-h-52 overflow-y-auto divide-y divide-slate-100">
                      {matchingQuickReplies.length === 0 ? (
                        <div className="p-3 text-xs text-slate-500">
                          No matching quick replies. Create one in the Replies tab.
                        </div>
                      ) : (
                        matchingQuickReplies.map((qr) => (
                          <button
                            key={qr.id}
                            type="button"
                            onClick={() => applyQuickReply(qr)}
                            className="w-full px-3 py-2.5 text-left hover:bg-slate-50 cursor-pointer"
                          >
                            <div className="text-xs font-bold text-emerald-700">/{qr.shortcut}</div>
                            <div className="text-xs text-slate-600 truncate">{qr.body}</div>
                          </button>
                        ))
                      )}
                    </div>
                  )}

                  {/* Emoji Picker Popover */}
                  {showEmojiPicker && (
                    <div className="bg-white border border-slate-200 rounded-xl shadow-lg p-2.5 grid grid-cols-8 sm:grid-cols-12 gap-1 max-w-md">
                      {QUICK_EMOJIS.map((em) => (
                        <button
                          key={em}
                          type="button"
                          onClick={() => {
                            setDraftText((p) => p + em);
                            setShowEmojiPicker(false);
                            textareaRef.current?.focus();
                          }}
                          className="h-9 rounded-lg hover:bg-slate-100 text-lg cursor-pointer"
                        >
                          {em}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Quoted Reply Bar */}
                  {replyingTo && composerMode === 'reply' && (
                    <div className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-xs">
                      <div className="min-w-0">
                        <span className="font-semibold text-emerald-700">Replying to: </span>
                        <span className="text-slate-600 truncate">
                          {replyingTo.body || replyingTo.mediaFilename || replyingTo.type}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setReplyingTo(null)}
                        className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {/* Selected File Bar */}
                  {selectedFile && (
                    <div className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        {selectedFile.type.startsWith('image/') ? (
                          <ImageIcon className="w-4 h-4 text-emerald-700 shrink-0" />
                        ) : (
                          <FileText className="w-4 h-4 text-emerald-700 shrink-0" />
                        )}
                        <span className="truncate font-medium text-slate-800">{selectedFile.name}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedFile(null)}
                        className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {/* Input Row */}
                  <div className="flex items-end gap-1.5 sm:gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      className="hidden"
                      accept="image/jpeg,image/png,image/webp,application/pdf,.doc,.docx,.xls,.xlsx,.txt,audio/*,video/mp4"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          if (f.size > 16 * 1024 * 1024) {
                            toast.error('Maximum attachment size is 16 MB.');
                          } else {
                            setSelectedFile(f);
                            setComposerMode('reply');
                          }
                        }
                        e.target.value = '';
                      }}
                    />

                    {composerMode === 'reply' && (
                      <>
                        <button
                          type="button"
                          onClick={() => setShowEmojiPicker((v) => !v)}
                          title="Emoji"
                          aria-label="Emoji"
                          className="w-10 h-10 rounded-full flex items-center justify-center text-slate-600 hover:bg-slate-200/70 shrink-0 cursor-pointer"
                        >
                          <Smile className="w-5 h-5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          title="Attach photo, PDF or audio"
                          aria-label="Attach file"
                          className="w-10 h-10 rounded-full flex items-center justify-center text-slate-600 hover:bg-slate-200/70 shrink-0 cursor-pointer"
                        >
                          <Paperclip className="w-5 h-5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowQuickPopover((v) => !v)}
                          title="Quick replies (/)"
                          aria-label="Quick replies"
                          className="hidden sm:flex w-10 h-10 rounded-full items-center justify-center text-slate-600 hover:bg-slate-200/70 shrink-0 cursor-pointer"
                        >
                          <Zap className="w-5 h-5" />
                        </button>
                      </>
                    )}

                    <textarea
                      ref={textareaRef}
                      rows={1}
                      value={draftText}
                      onChange={(e) => handleDraftChange(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          handleSendMessage();
                        }
                      }}
                      placeholder={
                        composerMode === 'note'
                          ? 'Write an internal note (customer will not see this)…'
                          : 'Type a message or / for quick replies'
                      }
                      className={`flex-1 min-h-[42px] max-h-32 px-3.5 py-2.5 rounded-xl text-sm focus:outline-none resize-none border ${
                        composerMode === 'note'
                          ? 'bg-amber-50 border-amber-300 placeholder:text-amber-700/70'
                          : 'bg-white border-slate-200 focus:border-emerald-600'
                      }`}
                    />

                    <button
                      type="button"
                      onClick={handleSendMessage}
                      disabled={sending || (!draftText.trim() && !selectedFile)}
                      aria-label="Send message"
                      className={`w-11 h-11 rounded-full flex items-center justify-center text-white shrink-0 transition cursor-pointer disabled:opacity-45 ${
                        composerMode === 'note'
                          ? 'bg-amber-600 hover:bg-amber-700'
                          : 'bg-emerald-600 hover:bg-emerald-700'
                      }`}
                    >
                      {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                    </button>
                  </div>
                </footer>
              </>
            )}
          </main>

          {/* 3. RIGHT CONTACT INFO PANE (Desktop collapsible / Mobile dedicated pane) */}
          {activeConv && (showDesktopInfo || mobilePane === 'info') && (
            <aside
              className={`${
                mobilePane === 'info' ? 'flex w-full' : 'hidden'
              } ${showDesktopInfo ? 'lg:flex lg:w-[300px]' : 'lg:hidden'} bg-white border-l border-slate-200 flex-col min-h-0 shrink-0`}
            >
              <header className="h-14 px-3 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setMobilePane('thread')}
                    className="lg:hidden w-9 h-9 rounded-full flex items-center justify-center text-slate-600 hover:bg-slate-100 cursor-pointer"
                    aria-label="Back to chat"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>
                  <UserIcon className="w-4 h-4 text-slate-500 hidden lg:block" />
                  <h2 className="text-sm font-bold text-slate-900">Contact Info</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setShowDesktopInfo(false)}
                  className="hidden lg:flex w-8 h-8 rounded-full items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                  aria-label="Close contact info"
                >
                  <X className="w-4 h-4" />
                </button>
              </header>
              {renderContactInfoContent()}
            </aside>
          )}
        </div>
      )}

      {/* NEW CHAT MODAL */}
      {showNewChat && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleStartNewChat}
            className="bg-white rounded-2xl w-full max-w-sm p-5 space-y-4 border border-slate-200 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Start New Chat</h3>
              <button
                type="button"
                onClick={() => setShowNewChat(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700">WhatsApp Number</span>
              <input
                type="tel"
                value={newChatPhone}
                onChange={(e) => setNewChatPhone(e.target.value)}
                placeholder="9847012345 or 919847012345"
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-600"
                required
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700">Name / Shop (optional)</span>
              <input
                type="text"
                value={newChatName}
                onChange={(e) => setNewChatName(e.target.value)}
                placeholder="e.g. Arun - Star Prints"
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-600"
              />
            </label>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewChat(false)}
                className="h-9 px-4 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
              >
                Open Chat
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TEMPLATE PICKER MODAL */}
      {showTemplateModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSendTemplate}
            className="bg-white rounded-2xl w-full max-w-md max-h-[90dvh] overflow-y-auto p-5 space-y-4 border border-slate-200 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Send Approved Template</h3>
              <button
                type="button"
                onClick={() => setShowTemplateModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {approvedTemplates.length === 0 ? (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-2">
                <p>No approved templates cached yet. Sync your Meta templates inside Master Admin &rarr; WhatsApp Campaigns.</p>
                <Link to="/admin" className="text-emerald-700 font-semibold inline-flex items-center gap-1 hover:underline">
                  <span>Open Campaigns</span>
                  <ExternalLink className="w-3 h-3" />
                </Link>
              </div>
            ) : (
              <>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-700">Choose Template</span>
                  <select
                    value={selectedTemplateKey}
                    onChange={(e) => setSelectedTemplateKey(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm bg-white"
                    required
                  >
                    <option value="">Select a template…</option>
                    {approvedTemplates.map((t) => (
                      <option key={t.key} value={t.key}>
                        {t.name} ({t.language})
                      </option>
                    ))}
                  </select>
                </label>

                {selectedTemplate && (
                  <>
                    {templateParams.map((val, idx) => (
                      <label key={idx} className="block space-y-1">
                        <span className="text-xs font-semibold text-slate-700">
                          Variable {`{{${idx + 1}}}`}
                        </span>
                        <input
                          type="text"
                          value={val}
                          onChange={(e) => {
                            const next = [...templateParams];
                            next[idx] = e.target.value;
                            setTemplateParams(next);
                          }}
                          className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs"
                          required
                        />
                      </label>
                    ))}

                    <div className="p-3 rounded-xl bg-[#d9fdd3] border border-emerald-200 text-xs text-slate-900 whitespace-pre-wrap">
                      {resolveTemplateBodyPreview(selectedTemplate.bodyText, templateParams)}
                    </div>
                  </>
                )}

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowTemplateModal(false)}
                    className="h-9 px-4 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!selectedTemplate || sending}
                    className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {sending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Send Template</span>
                  </button>
                </div>
              </>
            )}
          </form>
        </div>
      )}

      {/* IMAGE LIGHTBOX */}
      {lightbox && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex flex-col items-center justify-center p-4"
          onClick={() => setLightbox(null)}
        >
          <div className="w-full max-w-4xl flex items-center justify-between text-white mb-3" onClick={(e) => e.stopPropagation()}>
            <span className="text-sm font-medium truncate">{lightbox.title}</span>
            <div className="flex items-center gap-2">
              <a
                href={lightbox.url}
                download={lightbox.title}
                className="h-9 px-3 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Download className="w-4 h-4" />
                <span>Download</span>
              </a>
              <button
                type="button"
                onClick={() => setLightbox(null)}
                className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
          <img
            src={lightbox.url}
            alt={lightbox.title}
            className="max-h-[82dvh] max-w-full rounded-lg object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}
export default AdminWhatsAppInbox;
