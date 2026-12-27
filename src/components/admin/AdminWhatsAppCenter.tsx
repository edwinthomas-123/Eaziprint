import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import * as XLSX from 'xlsx';
import toast from 'react-hot-toast';
import {
  AlertCircle,
  Ban,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileSpreadsheet,
  Loader2,
  MessageCircle,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  startAfter,
  updateDoc,
  writeBatch,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { db } from '../../firebase';
import {
  WaCampaignRecord,
  WaLeadRecord,
  WaOptOutRecord,
  WaRecipientRecord,
  WaTemplateRecord,
  downloadCsv,
  estimateCampaignCostInr,
  formatWaLanguage,
  normalizeWaPhoneClient,
  parseOptInFlag,
  resolveTemplateBodyPreview,
  templateHasOptOutHint,
} from '../../utils/whatsappUtils';
import { AdminWaPartnersTab } from './AdminWaPartnersTab';
import { AdminWaOffersTab } from './AdminWaOffersTab';
import type { SpamFlagRecordClient } from './AdminSpamAlertsPanel';

type WaSubTab = 'campaigns' | 'partners' | 'offers' | 'leads' | 'templates' | 'optouts' | 'setup';

interface SampleTemplate {
  label: string;
  name: string;
  language: string;
  category: string;
  body: string;
  footer: string;
  buttons: string[];
}

interface WaStatusResponse {
  configured: boolean;
  connected: boolean;
  wabaConfigured: boolean;
  webhookConfigured: boolean;
  missingVars: string[];
  graphVersion: string;
  phoneNumberIdMasked?: string;
  verifiedName?: string;
  displayPhoneNumber?: string;
  qualityRating?: string;
  messagingLimitTier?: string;
  error?: string;
  sampleTemplates?: SampleTemplate[];
}

interface Props {
  userEmail: string;
  getAdminHeaders: () => Promise<Record<string, string>>;
  spamFlags?: SpamFlagRecordClient[];
}

const DEFAULT_FALLBACK_SAMPLES: SampleTemplate[] = [
  {
    label: 'Malayalam (ml) — Partner Onboarding Offer',
    name: 'eaziprints_partner_offer_ml',
    language: 'ml',
    category: 'MARKETING',
    body: 'നമസ്കാരം {{1}}, {{2}} ലെ പ്രിന്റിംഗ് ജോലികൾ ഇനി എളുപ്പമാക്കാം! EaziPrints ഉപയോഗിച്ച് കസ്റ്റമേഴ്സ് QR സ്കാൻ ചെയ്ത് ഫയൽ അപ്‌ലോഡ് ചെയ്യും, പേയ്‌മെന്റും ഓട്ടോ-പ്രിന്റിംഗും തനിയെ നടക്കും. കൂടുതൽ അറിയാൻ മറുപടി നൽകുക.',
    footer: 'മെസ്സേജുകൾ വേണ്ടെങ്കിൽ STOP എന്ന് മറുപടി നൽകുക',
    buttons: ['കൂടുതൽ അറിയാം', 'Stop Promotions'],
  },
  {
    label: 'English (en) — Partner Onboarding Offer',
    name: 'eaziprints_partner_offer_en',
    language: 'en',
    category: 'MARKETING',
    body: 'Hi {{1}}, simplify counter printing at {{2}} with EaziPrints. Customers scan your QR, upload files, pay directly, and jobs auto-print with zero WhatsApp clutter.',
    footer: 'Reply STOP to unsubscribe',
    buttons: ['See Demo', 'Stop Promotions'],
  },
];

const LEAD_FIELD_OPTIONS = [
  { value: 'name', label: 'Owner Name' },
  { value: 'shopName', label: 'Shop Name' },
  { value: 'city', label: 'City / District' },
  { value: 'phone', label: 'Phone Number' },
  { value: 'static', label: 'Custom Static Text' },
];

export function AdminWhatsAppCenter({ userEmail, getAdminHeaders, spamFlags }: Props) {
  const [subTab, setSubTab] = useState<WaSubTab>('campaigns');
  const [status, setStatus] = useState<WaStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);

  const [leads, setLeads] = useState<WaLeadRecord[]>([]);
  const [optOuts, setOptOuts] = useState<WaOptOutRecord[]>([]);
  const [templates, setTemplates] = useState<WaTemplateRecord[]>([]);
  const [campaigns, setCampaigns] = useState<WaCampaignRecord[]>([]);
  const [loadingData, setLoadingData] = useState(true);

  // Leads import state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importFileName, setImportFileName] = useState('');
  const [rawRows, setRawRows] = useState<Array<Record<string, unknown>>>([]);
  const [excelHeaders, setExcelHeaders] = useState<string[]>([]);
  const [colMap, setColMap] = useState({
    phone: '',
    name: '',
    shopName: '',
    city: '',
    language: '',
    optedIn: '',
  });
  const [importing, setImporting] = useState(false);
  const [leadSearch, setLeadSearch] = useState('');
  const [leadFilter, setLeadFilter] = useState<'all' | 'opted_in' | 'suppressed'>('all');
  const [showEraseConfirm, setShowEraseConfirm] = useState(false);
  const [erasingLeads, setErasingLeads] = useState(false);
  const [eraseProgress, setEraseProgress] = useState(0);

  // Opt-out manual add
  const [manualOptOutPhone, setManualOptOutPhone] = useState('');
  const [manualOptOutNote, setManualOptOutNote] = useState('');
  const [addingOptOut, setAddingOptOut] = useState(false);

  // Template sync
  const [syncingTemplates, setSyncingTemplates] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Campaign composer
  const [showComposer, setShowComposer] = useState(false);
  const [campaignName, setCampaignName] = useState('');
  const [audienceMode, setAudienceMode] = useState<
    'all_opted' | 'all_including_paused' | 'excel_file' | 'ml' | 'en' | 'city'
  >('all_including_paused');
  const [audienceSourceFile, setAudienceSourceFile] = useState('');
  const [audienceCity, setAudienceCity] = useState('');
  const [selectedTemplateKey, setSelectedTemplateKey] = useState('');
  const [variableMapping, setVariableMapping] = useState<string[]>(['name', 'shopName']);
  const [fallbackValues, setFallbackValues] = useState<string[]>(['Friend', 'your print shop']);
  const [headerMediaUrl, setHeaderMediaUrl] = useState('');
  const [uploadingHeaderMedia, setUploadingHeaderMedia] = useState(false);
  const [uploadedHeaderLabel, setUploadedHeaderLabel] = useState('');
  const headerMediaInputRef = useRef<HTMLInputElement | null>(null);
  const [sendIntervalSec, setSendIntervalSec] = useState(1.5);
  const [dailyCap, setDailyCap] = useState(250);
  const [optInConfirmed, setOptInConfirmed] = useState(false);
  const [testPhone, setTestPhone] = useState('');
  const [sendingTest, setSendingTest] = useState(false);
  const [launchingCampaign, setLaunchingCampaign] = useState(false);

  // Selected campaign recipients drawer/table
  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(null);
  const [recipients, setRecipients] = useState<WaRecipientRecord[]>([]);
  const [loadingRecipients, setLoadingRecipients] = useState(false);
  const [recipientFilter, setRecipientFilter] = useState<
    'all' | 'sent' | 'delivered' | 'read' | 'failed' | 'skipped' | 'queued'
  >('all');
  const [actingCampaignId, setActingCampaignId] = useState<string | null>(null);
  const clientRunnerStopRef = useRef<Record<string, 'pause' | 'cancel' | undefined>>({});

  const loadStatus = useCallback(async () => {
    setLoadingStatus(true);
    try {
      const headers = await getAdminHeaders();
      const resp = await fetch('/api/admin/whatsapp/status', { headers });
      const data = await resp.json();
      if (resp.ok) {
        setStatus(data);
      } else {
        setStatus({
          configured: false,
          connected: false,
          wabaConfigured: false,
          webhookConfigured: false,
          missingVars: [],
          graphVersion: 'v21.0',
          error: data?.error || 'Could not load WhatsApp status',
        });
      }
    } catch (err: any) {
      setStatus({
        configured: false,
        connected: false,
        wabaConfigured: false,
        webhookConfigured: false,
        missingVars: [],
        graphVersion: 'v21.0',
        error: err?.message || 'Network error',
      });
    } finally {
      setLoadingStatus(false);
    }
  }, [getAdminHeaders]);

  const MAX_EXCEL_ROWS = 10000;
  const MAX_FETCHED_LEADS = 2000;

  const loadFirestoreData = useCallback(async () => {
    setLoadingData(true);
    try {
      const fetchAllLeads = async (): Promise<WaLeadRecord[]> => {
        const all: WaLeadRecord[] = [];
        let lastDoc: QueryDocumentSnapshot | null = null;
        while (all.length < MAX_FETCHED_LEADS) {
          const pageQuery = lastDoc
            ? query(collection(db, 'wa_leads'), orderBy('updatedAt', 'desc'), startAfter(lastDoc), limit(500))
            : query(collection(db, 'wa_leads'), orderBy('updatedAt', 'desc'), limit(500));
          const snap = await getDocs(pageQuery);
          for (const d of snap.docs) {
            all.push({ ...(d.data() as WaLeadRecord), phone: d.id });
          }
          if (snap.docs.length < 500) break;
          lastDoc = snap.docs[snap.docs.length - 1];
        }
        return all;
      };

      const fetchAllOptOuts = async (): Promise<WaOptOutRecord[]> => {
        const all: WaOptOutRecord[] = [];
        let lastDoc: QueryDocumentSnapshot | null = null;
        while (all.length < 1000) {
          const pageQuery = lastDoc
            ? query(collection(db, 'wa_opt_outs'), orderBy('optedOutAt', 'desc'), startAfter(lastDoc), limit(500))
            : query(collection(db, 'wa_opt_outs'), orderBy('optedOutAt', 'desc'), limit(500));
          const snap = await getDocs(pageQuery);
          for (const d of snap.docs) {
            all.push({ ...(d.data() as WaOptOutRecord), phone: d.id });
          }
          if (snap.docs.length < 500) break;
          lastDoc = snap.docs[snap.docs.length - 1];
        }
        return all;
      };

      const [allLeads, allOptOuts, tplSnap, campSnap] = await Promise.all([
        fetchAllLeads(),
        fetchAllOptOuts(),
        getDocs(query(collection(db, 'wa_templates_cache'), limit(100))),
        getDocs(query(collection(db, 'wa_campaigns'), orderBy('createdAt', 'desc'), limit(50))),
      ]);
      setLeads(allLeads);
      setOptOuts(allOptOuts);
      setTemplates(tplSnap.docs.map((d) => ({ ...(d.data() as WaTemplateRecord), key: d.id })));
      setCampaigns(campSnap.docs.map((d) => ({ ...(d.data() as WaCampaignRecord), id: d.id })));
    } catch (err: any) {
      console.error('Failed to load WhatsApp Firestore collections:', err);
      toast.error(err?.message || 'Could not load WhatsApp data');
    } finally {
      setLoadingData(false);
    }
  }, []);

  const didInitialLoadRef = useRef(false);
  useEffect(() => {
    if (didInitialLoadRef.current) return;
    didInitialLoadRef.current = true;
    loadStatus();
    loadFirestoreData();
  }, [loadStatus, loadFirestoreData]);

  const optOutPhoneSet = useMemo(() => new Set(optOuts.map((o) => o.phone)), [optOuts]);

  const approvedTemplates = useMemo(
    () => templates.filter((t) => String(t.status || '').toUpperCase() === 'APPROVED'),
    [templates]
  );

  const selectedTemplate = useMemo(
    () => approvedTemplates.find((t) => t.key === selectedTemplateKey) || null,
    [approvedTemplates, selectedTemplateKey]
  );

  useEffect(() => {
    if (!selectedTemplate) return;
    const count = Math.max(0, Number(selectedTemplate.variableCount || 0));
    setVariableMapping((prev) => {
      const defaults = ['name', 'shopName', 'city', 'phone'];
      return Array.from({ length: count }, (_, idx) => prev[idx] || defaults[idx] || 'static');
    });
    setFallbackValues((prev) => {
      const defaults = ['Friend', 'your print shop', 'Kerala', ''];
      return Array.from({ length: count }, (_, idx) => prev[idx] ?? defaults[idx] ?? '');
    });
  }, [selectedTemplate]);

  const availableCities = useMemo(() => {
    const s = new Set<string>();
    leads.forEach((l) => {
      if (l.city && l.city.trim()) s.add(l.city.trim());
    });
    return Array.from(s).sort();
  }, [leads]);

  const availableSourceFiles = useMemo(() => {
    const s = new Set<string>();
    leads.forEach((l) => {
      if (l.sourceFile && l.sourceFile.trim()) s.add(l.sourceFile.trim());
    });
    return Array.from(s);
  }, [leads]);

  const audienceLeads = useMemo(() => {
    return leads.filter((l) => {
      if (optOutPhoneSet.has(l.phone)) return false;
      if (audienceMode === 'excel_file') {
        if (!audienceSourceFile) return false;
        return String(l.sourceFile || '').trim() === audienceSourceFile.trim();
      }
      if (audienceMode === 'all_including_paused') {
        return true;
      }
      if (!l.optedIn) return false;
      if (audienceMode === 'ml') return String(l.language || '').toLowerCase().startsWith('ml');
      if (audienceMode === 'en') {
        const lang = String(l.language || 'en').toLowerCase();
        return !lang || lang.startsWith('en');
      }
      if (audienceMode === 'city' && audienceCity) {
        return (l.city || '').trim().toLowerCase() === audienceCity.trim().toLowerCase();
      }
      return true;
    });
  }, [leads, optOutPhoneSet, audienceMode, audienceCity, audienceSourceFile]);

  const filteredLeads = useMemo(() => {
    const q = leadSearch.trim().toLowerCase();
    return leads.filter((l) => {
      const suppressed = optOutPhoneSet.has(l.phone);
      if (leadFilter === 'opted_in' && (!l.optedIn || suppressed)) return false;
      if (leadFilter === 'suppressed' && !suppressed && l.optedIn) return false;
      if (!q) return true;
      return (
        l.phone.includes(q) ||
        (l.name || '').toLowerCase().includes(q) ||
        (l.shopName || '').toLowerCase().includes(q) ||
        (l.city || '').toLowerCase().includes(q)
      );
    });
  }, [leads, optOutPhoneSet, leadSearch, leadFilter]);

  const parsePreview = useMemo(() => {
    if (!rawRows.length || !colMap.phone) {
      return { valid: [] as WaLeadRecord[], invalidCount: 0, duplicateCount: 0, suppressedCount: 0 };
    }
    const seen = new Set<string>();
    const valid: WaLeadRecord[] = [];
    let invalidCount = 0;
    let duplicateCount = 0;
    let suppressedCount = 0;
    const now = Date.now();

    for (const row of rawRows) {
      const normPhone = normalizeWaPhoneClient(row[colMap.phone]);
      if (!normPhone) {
        invalidCount++;
        continue;
      }
      if (seen.has(normPhone)) {
        duplicateCount++;
        continue;
      }
      seen.add(normPhone);
      if (optOutPhoneSet.has(normPhone)) suppressedCount++;
      valid.push({
        phone: normPhone,
        name: String(colMap.name ? row[colMap.name] ?? '' : '').trim().slice(0, 160),
        shopName: String(colMap.shopName ? row[colMap.shopName] ?? '' : '').trim().slice(0, 160),
        city: String(colMap.city ? row[colMap.city] ?? '' : '').trim().slice(0, 120),
        language:
          String(colMap.language ? row[colMap.language] ?? '' : '')
            .trim()
            .toLowerCase()
            .slice(0, 16) || 'ml',
        optedIn: colMap.optedIn ? parseOptInFlag(row[colMap.optedIn]) : true,
        sourceFile: importFileName.slice(0, 160),
        createdAt: now,
        updatedAt: now,
      });
    }
    return { valid, invalidCount, duplicateCount, suppressedCount };
  }, [rawRows, colMap, importFileName, optOutPhoneSet]);

  const handleSpreadsheetFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const firstSheet = workbook.SheetNames[0];
      if (!firstSheet) {
        toast.error('No sheet found inside that file.');
        return;
      }
      const sheet = workbook.Sheets[firstSheet];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
        defval: '',
        raw: false,
      });
      if (!rows.length) {
        toast.error('The uploaded sheet has no data rows.');
        return;
      }
      const headers = Object.keys(rows[0]);
      setImportFileName(file.name);
      if (rows.length > MAX_EXCEL_ROWS) {
        toast(`Loaded first ${MAX_EXCEL_ROWS.toLocaleString('en-IN')} rows (out of ${rows.length.toLocaleString('en-IN')}). Split larger sheets to import the rest.`, {
          icon: 'ℹ️',
        });
      }
      setRawRows(rows.slice(0, MAX_EXCEL_ROWS));
      setExcelHeaders(headers);

      // Safer smart header matching (avoids matching "opt" in "option", "ml" in "email", "tel" in "hotel")
      const pickRegex = (patterns: RegExp[]) =>
        headers.find((h) => patterns.some((re) => re.test(h.trim().toLowerCase()))) || '';
      setColMap({
        phone: pickRegex([/\bphone\b/, /\bmobile\b/, /\bwhatsapp\b/, /\bnumber\b/, /\bcontact\b/, /\btel\b/, /\bmob\b/, /\bph\b/]),
        name: pickRegex([/\bowner\b/, /\bfull\s*name\b/, /^name$/, /\bperson\b/, /\bcontact\s*name\b/]),
        shopName: pickRegex([/\bshop\b/, /\bbusiness\b/, /\bstore\b/, /\bpress\b/, /\bcompany\b/, /\btitle\b/]),
        city: pickRegex([/\bcity\b/, /\bdistrict\b/, /\btown\b/, /\bplace\b/, /\blocation\b/, /\bstate\b/]),
        language: pickRegex([/\blang\b/, /\blanguage\b/]),
        optedIn: pickRegex([/\bopt[\s_-]?in\b/, /\bconsent\b/, /\bagreed?\b/, /\bpermission\b/]),
      });
      toast.success(`Loaded ${Math.min(rows.length, MAX_EXCEL_ROWS).toLocaleString('en-IN')} rows from ${file.name}`);
    } catch (err: any) {
      toast.error(err?.message || 'Could not read spreadsheet file.');
    }
  };

  const handleSaveImportedLeads = async (openCampaignAfter = false) => {
    if (!parsePreview.valid.length) {
      toast.error('Map the Phone column so at least one valid number is found.');
      return;
    }
    setImporting(true);
    const savedFileName = importFileName.slice(0, 160);
    const savedCount = parsePreview.valid.length;
    try {
      // Ensure every valid lead saved via "Save & Start Campaign" is marked optedIn: true (STOP list still enforced)
      const leadsToSave = openCampaignAfter
        ? parsePreview.valid.map((l) => ({ ...l, optedIn: true }))
        : parsePreview.valid;
      const BATCH_LIMIT = 400;
      for (let i = 0; i < leadsToSave.length; i += BATCH_LIMIT) {
        const batch = writeBatch(db);
        for (const lead of leadsToSave.slice(i, i + BATCH_LIMIT)) {
          batch.set(doc(db, 'wa_leads', lead.phone), lead, { merge: true });
        }
        await batch.commit();
      }
      toast.success(`Saved ${savedCount.toLocaleString('en-IN')} leads to Firestore.`);
      setRawRows([]);
      setExcelHeaders([]);
      setImportFileName('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      await loadFirestoreData();

      if (savedFileName) {
        setAudienceSourceFile(savedFileName);
      }
      if (openCampaignAfter) {
        const baseName = savedFileName.replace(/\.(xlsx|xls|csv)$/i, '').slice(0, 120) || 'Excel Campaign';
        setCampaignName(baseName);
        setAudienceMode(savedFileName ? 'excel_file' : 'all_including_paused');
        setSubTab('campaigns');
        setShowComposer(true);
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save imported leads.');
    } finally {
      setImporting(false);
    }
  };

  const handleEraseAllLeads = async () => {
    setErasingLeads(true);
    setEraseProgress(0);
    let deletedTotal = 0;
    try {
      while (true) {
        const snap = await getDocs(query(collection(db, 'wa_leads'), limit(400)));
        if (snap.empty) break;
        const batch = writeBatch(db);
        for (const d of snap.docs) {
          batch.delete(d.ref);
        }
        await batch.commit();
        deletedTotal += snap.docs.length;
        setEraseProgress(deletedTotal);
        if (snap.docs.length < 400) break;
      }
      setLeads([]);
      setAudienceSourceFile('');
      setShowEraseConfirm(false);
      toast.success(
        deletedTotal > 0
          ? `Erased all ${deletedTotal.toLocaleString('en-IN')} leads.`
          : 'Lead list was already empty.'
      );
    } catch (err: any) {
      toast.error(err?.message || 'Failed to erase all leads.');
    } finally {
      setErasingLeads(false);
      setEraseProgress(0);
    }
  };

  const handleToggleLeadOptIn = async (lead: WaLeadRecord) => {
    try {
      await updateDoc(doc(db, 'wa_leads', lead.phone), {
        optedIn: !lead.optedIn,
        updatedAt: Date.now(),
      });
      setLeads((prev) =>
        prev.map((l) => (l.phone === lead.phone ? { ...l, optedIn: !lead.optedIn } : l))
      );
      toast.success(!lead.optedIn ? 'Lead marked opted-in.' : 'Lead paused from campaigns.');
    } catch (err: any) {
      toast.error(err?.message || 'Could not update lead.');
    }
  };

  const handleDeleteLead = async (phone: string) => {
    try {
      await deleteDoc(doc(db, 'wa_leads', phone));
      setLeads((prev) => prev.filter((l) => l.phone !== phone));
      toast.success('Lead removed.');
    } catch (err: any) {
      toast.error(err?.message || 'Could not remove lead.');
    }
  };

  const handleSyncTemplates = async () => {
    setSyncingTemplates(true);
    try {
      const headers = await getAdminHeaders();
      const resp = await fetch('/api/admin/whatsapp/templates/sync', {
        method: 'POST',
        headers,
      });
      const data = await resp.json();
      if (!resp.ok || !data.success) {
        toast.error(data?.error || 'Could not sync templates from Meta.');
        return;
      }
      setTemplates(data.templates || []);
      toast.success(`Synced ${data.count || 0} template(s) from Meta.`);
    } catch (err: any) {
      toast.error(err?.message || 'Template sync failed.');
    } finally {
      setSyncingTemplates(false);
    }
  };

  const resolveParamsForLead = (lead: Partial<WaLeadRecord>) => {
    const count = Math.max(0, Number(selectedTemplate?.variableCount || 0));
    return Array.from({ length: count }, (_, idx) => {
      const field = variableMapping[idx] || 'static';
      const fallback = (fallbackValues[idx] || '').trim();
      if (field === 'static') return fallback || '-';
      const raw = String((lead as any)[field] || '').trim();
      return raw || fallback || '-';
    });
  };

  const previewSampleLead: Partial<WaLeadRecord> = audienceLeads[0] || {
    name: 'Rahul',
    shopName: 'Kochi Print Point',
    city: 'Ernakulam',
    phone: '919847012345',
  };

  const livePreviewParams = resolveParamsForLead(previewSampleLead);
  const livePreviewBody = selectedTemplate
    ? resolveTemplateBodyPreview(selectedTemplate.bodyText || '', livePreviewParams)
    : '';

  const handleSendTest = async () => {
    if (!selectedTemplate) {
      toast.error('Select an approved template first.');
      return;
    }
    const cleanPhone = normalizeWaPhoneClient(testPhone);
    if (!cleanPhone) {
      toast.error('Enter your WhatsApp number (e.g. 9847012345).');
      return;
    }
    setSendingTest(true);
    try {
      const headers = await getAdminHeaders();
      const resp = await fetch('/api/admin/whatsapp/send-test', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: cleanPhone,
          templateName: selectedTemplate.name,
          templateLanguage: selectedTemplate.language,
          bodyParams: livePreviewParams,
          headerMediaUrl: headerMediaUrl.trim(),
          headerFormat: selectedTemplate.headerFormat || 'NONE',
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.success) {
        toast.error(data?.error || 'Test message failed.');
        return;
      }
      toast.success(`Test sent to +${data.to}`);
    } catch (err: any) {
      toast.error(err?.message || 'Test send error.');
    } finally {
      setSendingTest(false);
    }
  };

  const isValidHeaderMediaRef = (val: string) =>
    /^https:\/\//i.test(val) || /^meta:[a-zA-Z0-9_-]+$/.test(val);

  const handleUploadHeaderMedia = async (file: File | undefined, opts?: { fallbackUrl?: string }) => {
    if (!file) return;
    const isImage = file.type.startsWith('image/');
    const isVideo = file.type.startsWith('video/');
    if (isImage && file.size > 5 * 1024 * 1024) {
      toast.error('Image must be 5 MB or smaller for WhatsApp.');
      return;
    }
    if (isVideo && file.size > 16 * 1024 * 1024) {
      toast.error('Video must be 16 MB or smaller (MP4) for WhatsApp.');
      return;
    }
    setUploadingHeaderMedia(true);
    try {
      const headers = await getAdminHeaders();
      const uploadHeaders: Record<string, string> = {};
      for (const [k, v] of Object.entries(headers)) {
        if (k.toLowerCase() !== 'content-type') uploadHeaders[k] = v;
      }
      const fd = new FormData();
      fd.append('file', file);
      const resp = await fetch('/api/admin/whatsapp/upload-template-media', {
        method: 'POST',
        headers: uploadHeaders,
        body: fd,
      });
      const data = await resp.json();
      if (!resp.ok || !data?.success || !data?.headerRef) {
        if (opts?.fallbackUrl) {
          setHeaderMediaUrl(opts.fallbackUrl);
          setUploadedHeaderLabel('');
          toast.success('Banner URL filled in (will go live once deployed to eaziprints.com).');
          return;
        }
        toast.error(data?.error || 'Could not upload media to Meta.');
        return;
      }
      setHeaderMediaUrl(data.headerRef);
      setUploadedHeaderLabel(data.filename || file.name);
      toast.success(`Uploaded to Meta: ${data.filename || file.name}`);
    } catch (err: any) {
      if (opts?.fallbackUrl) {
        setHeaderMediaUrl(opts.fallbackUrl);
        setUploadedHeaderLabel('');
        toast.success('Banner URL filled in (will go live once deployed to eaziprints.com).');
        return;
      }
      toast.error(err?.message || 'Media upload failed.');
    } finally {
      setUploadingHeaderMedia(false);
      if (headerMediaInputRef.current) headerMediaInputRef.current.value = '';
    }
  };

  const handleUseWorkflowBanner = async () => {
    setUploadingHeaderMedia(true);
    try {
      const res = await fetch('/wa-smart-print-workflow.png');
      if (!res.ok) throw new Error('Banner file not found.');
      const blob = await res.blob();
      const file = new File([blob], 'wa-smart-print-workflow.png', {
        type: blob.type || 'image/png',
      });
      await handleUploadHeaderMedia(file, {
        fallbackUrl: 'https://www.eaziprints.com/wa-smart-print-workflow.png',
      });
    } catch {
      setHeaderMediaUrl('https://www.eaziprints.com/wa-smart-print-workflow.png');
      setUploadedHeaderLabel('');
      toast.success('Banner URL filled in: https://www.eaziprints.com/wa-smart-print-workflow.png');
      setUploadingHeaderMedia(false);
    }
  };

  const handleLaunchCampaign = async () => {
    if (!selectedTemplate) {
      toast.error('Select an approved Meta template.');
      return;
    }
    if (!campaignName.trim()) {
      toast.error('Give your campaign a short name.');
      return;
    }
    if (!audienceLeads.length) {
      toast.error('No eligible opted-in leads match this audience.');
      return;
    }
    if (!optInConfirmed) {
      toast.error('Confirm that these leads have opted in to WhatsApp updates.');
      return;
    }
    if (
      selectedTemplate.headerFormat &&
      ['IMAGE', 'DOCUMENT', 'VIDEO'].includes(selectedTemplate.headerFormat.toUpperCase()) &&
      !isValidHeaderMediaRef(headerMediaUrl.trim())
    ) {
      toast.error(
        `Upload a file or enter an HTTPS ${selectedTemplate.headerFormat.toLowerCase()} URL.`
      );
      return;
    }

    setLaunchingCampaign(true);
    try {
      const campaignId = `wac_${Date.now()}`;
      const now = Date.now();
      const estimatedCost = estimateCampaignCostInr(audienceLeads.length, selectedTemplate.category);
      const campaignDoc: WaCampaignRecord = {
        id: campaignId,
        name: campaignName.trim().slice(0, 160),
        templateName: selectedTemplate.name,
        templateLanguage: selectedTemplate.language,
        templateCategory: selectedTemplate.category || 'MARKETING',
        ...(headerMediaUrl.trim() ? { headerMediaUrl: headerMediaUrl.trim().slice(0, 1000) } : {}),
        variableMapping,
        fallbackValues,
        status: 'queued',
        sendIntervalMs: Math.max(800, Math.min(30000, Math.round(sendIntervalSec * 1000))),
        dailyCap: Math.max(1, Math.min(100000, Math.round(dailyCap))),
        estimatedCostInr: estimatedCost,
        counts: {
          total: audienceLeads.length,
          queued: audienceLeads.length,
          processing: 0,
          sent: 0,
          delivered: 0,
          read: 0,
          failed: 0,
          skipped: 0,
        },
        optInConfirmed: true,
        lastError: '',
        createdBy: userEmail || 'admin',
        createdAt: now,
        updatedAt: now,
      };

      await setDoc(doc(db, 'wa_campaigns', campaignId), campaignDoc);

      const BATCH_LIMIT = 400;
      for (let i = 0; i < audienceLeads.length; i += BATCH_LIMIT) {
        const batch = writeBatch(db);
        for (const lead of audienceLeads.slice(i, i + BATCH_LIMIT)) {
          const rec: WaRecipientRecord = {
            phone: lead.phone,
            name: lead.name || '',
            shopName: lead.shopName || '',
            city: lead.city || '',
            resolvedParams: resolveParamsForLead(lead),
            status: 'queued',
            attempts: 0,
            updatedAt: now,
          };
          batch.set(doc(db, 'wa_campaigns', campaignId, 'recipients', lead.phone), rec);
        }
        await batch.commit();
      }

      const headers = await getAdminHeaders();
      const resp = await fetch(`/api/admin/whatsapp/campaigns/${campaignId}/start`, {
        method: 'POST',
        headers,
      });
      const startRes = await resp.json();
      const errText = String(startRes?.error || '');
      const isRestListDenied =
        /403|permission_denied|firestore list error|runquery error/i.test(errText);

      if ((!resp.ok || !startRes.success) && isRestListDenied) {
        setShowComposer(false);
        setCampaignName('');
        setOptInConfirmed(false);
        await loadFirestoreData();
        setSelectedCampaignId(campaignId);
        await runClientPacedCampaign(campaignId, campaignDoc);
        return;
      }

      if (!resp.ok || !startRes.success) {
        toast.error(startRes?.error || 'Campaign saved, but failed to start worker.');
      } else if (startRes.started === false && startRes.reason === 'nothing_queued') {
        toast.success('Campaign saved (no queued recipients left to send).');
      } else {
        toast.success(
          `Campaign launched for ${startRes.queuedCount ?? audienceLeads.length} leads. Sent messages also appear in WhatsApp Inbox.`
        );
      }

      setShowComposer(false);
      setCampaignName('');
      setOptInConfirmed(false);
      await loadFirestoreData();
      setSelectedCampaignId(campaignId);
      await loadRecipients(campaignId);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to launch campaign.');
    } finally {
      setLaunchingCampaign(false);
    }
  };

  const fetchRecipientsDirect = useCallback(async (campaignId: string): Promise<WaRecipientRecord[]> => {
    const all: WaRecipientRecord[] = [];
    let lastDoc: QueryDocumentSnapshot | null = null;
    while (all.length < MAX_FETCHED_LEADS) {
      const q = lastDoc
        ? query(collection(db, 'wa_campaigns', campaignId, 'recipients'), startAfter(lastDoc), limit(500))
        : query(collection(db, 'wa_campaigns', campaignId, 'recipients'), limit(500));
      const snap = await getDocs(q);
      for (const d of snap.docs) {
        all.push({ ...(d.data() as WaRecipientRecord), phone: d.id });
      }
      if (snap.docs.length < 500) break;
      lastDoc = snap.docs[snap.docs.length - 1];
    }
    return all;
  }, []);

  const computeLocalCounts = (rows: WaRecipientRecord[]) => {
    const counts = {
      total: rows.length,
      queued: 0,
      processing: 0,
      sent: 0,
      delivered: 0,
      read: 0,
      failed: 0,
      skipped: 0,
    };
    for (const r of rows) {
      const st = String(r.status || 'queued') as keyof typeof counts;
      if (st in counts && st !== 'total') counts[st]++;
    }
    return counts;
  };

  const loadRecipients = useCallback(
    async (campaignId: string) => {
      setLoadingRecipients(true);
      try {
        const all = await fetchRecipientsDirect(campaignId);
        setRecipients(all);
      } catch (err: any) {
        toast.error(err?.message || 'Could not load campaign recipients.');
      } finally {
        setLoadingRecipients(false);
      }
    },
    [fetchRecipientsDirect]
  );

  const sanitizeWaMsgIdClient = (rawId: string, fallbackNow: number) => {
    const cleaned = String(rawId || '').replace(/[^a-zA-Z0-9_-]/g, '');
    if (cleaned.length >= 6 && cleaned.length <= 120) return cleaned;
    return `camp_${fallbackNow}_${Math.random().toString(36).slice(2, 7)}`;
  };

  const mirrorCampaignSentToInbox = async (args: {
    campaignName: string;
    templateName: string;
    templateLanguage: string;
    rec: WaRecipientRecord;
    wamid: string;
    previewBody: string;
    status?: 'sent' | 'delivered' | 'read' | 'failed';
    timestamp?: number;
  }): Promise<boolean> => {
    const phone = normalizeWaPhoneClient(args.rec.phone);
    if (!phone) return false;
    const ts = Number(args.timestamp || Date.now());
    const msgId = sanitizeWaMsgIdClient(args.wamid, ts);
    const bodyStr = String(args.previewBody || `Template: ${args.templateName}`).slice(0, 4096);
    const msgStatus = args.status || 'sent';
    try {
      await setDoc(
        doc(db, 'wa_conversations', phone),
        {
          phone,
          ...(args.rec.name ? { contactName: String(args.rec.name).slice(0, 160) } : {}),
          ...(args.rec.shopName ? { shopName: String(args.rec.shopName).slice(0, 160) } : {}),
          ...(args.rec.city ? { city: String(args.rec.city).slice(0, 120) } : {}),
          status: 'open',
          archived: false,
          unreadCount: 0,
          lastMessageText: bodyStr.slice(0, 480),
          lastMessageType: 'template',
          lastMessageDirection: 'out',
          lastMessageStatus: msgStatus,
          lastMessageAt: ts,
          updatedAt: Date.now(),
        },
        { merge: true }
      );
      await setDoc(
        doc(db, 'wa_conversations', phone, 'messages', msgId),
        {
          id: msgId,
          phone,
          ...(args.wamid ? { wamid: String(args.wamid).slice(0, 200) } : {}),
          direction: 'out',
          type: 'template',
          body: bodyStr,
          templateName: String(args.templateName || '').slice(0, 160),
          templateLanguage: String(args.templateLanguage || 'en').slice(0, 20),
          status: msgStatus,
          sentBy: `Campaign: ${String(args.campaignName || 'Campaign').slice(0, 140)}`.slice(0, 200),
          timestamp: ts,
        },
        { merge: true }
      );
      return true;
    } catch (err) {
      console.warn('[WA] Client inbox mirror failed:', phone, err);
      return false;
    }
  };

  const backfillMissingInboxForCampaign = async (
    campaignId: string,
    prefetchedCamp?: WaCampaignRecord | null,
    prefetchedRecs?: WaRecipientRecord[]
  ): Promise<number> => {
    let camp = prefetchedCamp || campaigns.find((c) => c.id === campaignId) || null;
    if (!camp) {
      const snap = await getDoc(doc(db, 'wa_campaigns', campaignId));
      if (snap.exists()) camp = { ...(snap.data() as WaCampaignRecord), id: snap.id };
    }
    if (!camp) return 0;
    const allRecs = prefetchedRecs || (await fetchRecipientsDirect(campaignId));
    const tpl = templates.find(
      (t) => t.name === camp!.templateName && t.language === camp!.templateLanguage
    );
    let restored = 0;
    for (const rec of allRecs) {
      if (rec.status !== 'sent' && rec.status !== 'delivered' && rec.status !== 'read') continue;
      const phone = normalizeWaPhoneClient(rec.phone);
      if (!phone) continue;
      const convSnap = await getDoc(doc(db, 'wa_conversations', phone)).catch(() => null);
      const msgId = rec.wamid ? sanitizeWaMsgIdClient(rec.wamid, rec.updatedAt || Date.now()) : '';
      const msgSnap = msgId
        ? await getDoc(doc(db, 'wa_conversations', phone, 'messages', msgId)).catch(() => null)
        : null;
      if (convSnap?.exists() && (!msgId || msgSnap?.exists())) continue;

      const paramsList = Array.isArray(rec.resolvedParams) ? rec.resolvedParams : [];
      const preview = tpl?.bodyText
        ? resolveTemplateBodyPreview(tpl.bodyText, paramsList)
        : `Template: ${camp.templateName}`;
      const ok = await mirrorCampaignSentToInbox({
        campaignName: camp.name,
        templateName: camp.templateName,
        templateLanguage: camp.templateLanguage,
        rec,
        wamid: rec.wamid || '',
        previewBody: preview,
        status: rec.status,
        timestamp: Number(rec.updatedAt || camp.createdAt || Date.now()),
      });
      if (ok) restored++;
    }
    return restored;
  };

  const reconcileClientSide = async (campaignId: string) => {
    const campSnap = await getDoc(doc(db, 'wa_campaigns', campaignId));
    const campData = campSnap.exists() ? ({ ...(campSnap.data() as WaCampaignRecord), id: campSnap.id }) : null;
    const allRecs = await fetchRecipientsDirect(campaignId);
    const receiptsSnap = await getDocs(
      query(collection(db, 'wa_message_receipts'), orderBy('updatedAt', 'desc'), limit(200))
    );
    const receiptByWamid = new Map<string, any>();
    receiptsSnap.forEach((d) => {
      const rData = d.data() as any;
      if (rData?.wamid && !receiptByWamid.has(String(rData.wamid))) {
        receiptByWamid.set(String(rData.wamid), rData);
      }
    });
    const rank: Record<string, number> = {
      queued: 0,
      processing: 1,
      sent: 2,
      delivered: 3,
      read: 4,
      failed: 5,
      skipped: 6,
    };
    let updated = 0;
    for (const rec of allRecs) {
      if (!rec.wamid) continue;
      const rcpt = receiptByWamid.get(String(rec.wamid));
      if (!rcpt?.status) continue;
      const nextStatus = String(rcpt.status);
      if (nextStatus === rec.status) continue;
      const canAdvance =
        nextStatus === 'failed' || (rank[nextStatus] ?? 0) > (rank[rec.status] ?? 0);
      if (!canAdvance) continue;
      rec.status = nextStatus as WaRecipientRecord['status'];
      updated++;
      await updateDoc(doc(db, 'wa_campaigns', campaignId, 'recipients', rec.phone), {
        status: nextStatus,
        errorCode: String(rcpt.errorCode || ''),
        errorMessage: String(rcpt.errorMessage || ''),
        updatedAt: Date.now(),
      });
      const msgId = sanitizeWaMsgIdClient(rec.wamid, rec.updatedAt || Date.now());
      await updateDoc(doc(db, 'wa_conversations', rec.phone, 'messages', msgId), {
        status: nextStatus,
        ...(rcpt.errorCode ? { errorCode: String(rcpt.errorCode).slice(0, 40) } : {}),
        ...(rcpt.errorMessage ? { errorMessage: String(rcpt.errorMessage).slice(0, 400) } : {}),
      }).catch(() => {});
      await updateDoc(doc(db, 'wa_conversations', rec.phone), {
        lastMessageStatus: nextStatus,
        updatedAt: Date.now(),
      }).catch(() => {});
    }
    const restoredToInbox = await backfillMissingInboxForCampaign(campaignId, campData, allRecs);
    const counts = computeLocalCounts(allRecs);
    const restoredQueued =
      counts.queued > 0 &&
      (campData?.status === 'completed' || campData?.status === 'halted_error');
    await updateDoc(doc(db, 'wa_campaigns', campaignId), {
      counts,
      ...(restoredQueued ? { status: 'queued', lastError: '' } : {}),
      updatedAt: Date.now(),
    });
    const sentTotal = counts.sent + counts.delivered + counts.read;
    const restoredNote = restoredQueued ? ' Queued leads restored — click Resume.' : '';
    const inboxNote = restoredToInbox > 0 ? ` Restored ${restoredToInbox} missing chat(s) to Inbox.` : '';
    const failNote = counts.failed > 0 ? ' Open Logs to see Meta failure reasons.' : '';
    toast.success(
      `Synced: ${counts.total} total · ${sentTotal} sent · ${counts.delivered + counts.read} delivered · ${counts.failed} failed · ${counts.queued} queued.${inboxNote}${restoredNote}${failNote}`
    );
    await loadFirestoreData();
    if (selectedCampaignId === campaignId) setRecipients(allRecs);
    return updated;
  };

  const runClientPacedCampaign = async (campaignId: string, prefetchedCampaign?: WaCampaignRecord) => {
    delete clientRunnerStopRef.current[campaignId];
    let camp = prefetchedCampaign || campaigns.find((c) => c.id === campaignId) || null;
    if (!camp) {
      const snap = await getDoc(doc(db, 'wa_campaigns', campaignId));
      if (snap.exists()) camp = { ...(snap.data() as WaCampaignRecord), id: snap.id };
    }
    if (!camp) {
      toast.error('Campaign not found.');
      return;
    }
    const allRecs = await fetchRecipientsDirect(campaignId);
    if (!allRecs.length) {
      toast.error('No recipient records found in this campaign.');
      return;
    }
    const counts = computeLocalCounts(allRecs);
    if (counts.queued === 0) {
      await updateDoc(doc(db, 'wa_campaigns', campaignId), {
        status: 'completed',
        counts,
        lastError: '',
        updatedAt: Date.now(),
      });
      toast.success('All recipients in this campaign are already processed.');
      await loadFirestoreData();
      setRecipients(allRecs);
      return;
    }

    const tpl = templates.find(
      (t) => t.name === camp!.templateName && t.language === camp!.templateLanguage
    );
    const intervalMs = Math.max(800, Math.min(30000, Number(camp.sendIntervalMs) || 1500));
    const dailyCapNum = Math.max(1, Math.min(100000, Number(camp.dailyCap) || 250));
    let sentThisRun = counts.sent + counts.delivered + counts.read;
    const totalToSend = counts.queued;
    let processedNow = 0;

    await updateDoc(doc(db, 'wa_campaigns', campaignId), {
      status: 'running',
      lastError: '',
      counts,
      updatedAt: Date.now(),
    });
    setCampaigns((prev) =>
      prev.map((c) => (c.id === campaignId ? { ...c, status: 'running', lastError: '', counts } : c))
    );
    setRecipients([...allRecs]);

    const toastId = toast.loading(`Sending campaign… 0 / ${totalToSend}`);
    try {
      for (let i = 0; i < allRecs.length; i++) {
        const stopSignal = clientRunnerStopRef.current[campaignId];
        if (stopSignal === 'cancel' || stopSignal === 'pause') {
          const nextSt = stopSignal === 'cancel' ? 'cancelled' : 'paused';
          await updateDoc(doc(db, 'wa_campaigns', campaignId), {
            status: nextSt,
            counts,
            updatedAt: Date.now(),
          });
          toast.success(`Campaign ${nextSt}.`, { id: toastId });
          await loadFirestoreData();
          setRecipients([...allRecs]);
          return;
        }

        const rec = allRecs[i];
        if (rec.status !== 'queued') continue;

        if (sentThisRun >= dailyCapNum) {
          await updateDoc(doc(db, 'wa_campaigns', campaignId), {
            status: 'paused',
            lastError: `Paused automatically: reached daily safety cap (${dailyCapNum}).`,
            counts,
            updatedAt: Date.now(),
          });
          toast.success(`Paused at daily cap (${dailyCapNum}).`, { id: toastId });
          await loadFirestoreData();
          setRecipients([...allRecs]);
          return;
        }

        const headers = await getAdminHeaders();
        const sendResp = await fetch(`/api/admin/whatsapp/campaigns/${campaignId}/send-recipient`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            campaignName: camp.name,
            phone: rec.phone,
            name: rec.name || '',
            shopName: rec.shopName || '',
            city: rec.city || '',
            templateName: camp.templateName,
            templateLanguage: camp.templateLanguage,
            headerFormat: tpl?.headerFormat || 'NONE',
            headerMediaUrl: camp.headerMediaUrl || '',
            bodyText: tpl?.bodyText || '',
            bodyParams: Array.isArray(rec.resolvedParams) ? rec.resolvedParams : [],
          }),
        });
        const sendData = await sendResp.json().catch(() => ({}));
        const now = Date.now();
        counts.queued = Math.max(0, counts.queued - 1);
        processedNow++;

        if (sendResp.ok && sendData.success && sendData.status === 'sent') {
          counts.sent++;
          sentThisRun++;
          rec.status = 'sent';
          rec.wamid = sendData.wamid || '';
          rec.errorCode = '';
          rec.errorMessage = '';
          rec.attempts = Number(rec.attempts || 0) + 1;
          await updateDoc(doc(db, 'wa_campaigns', campaignId, 'recipients', rec.phone), {
            status: 'sent',
            wamid: rec.wamid,
            errorCode: '',
            errorMessage: '',
            attempts: rec.attempts,
            updatedAt: now,
          });
          // Guarantee every sent message appears in WhatsApp Inbox even if server REST mirror failed
          if (sendData.inboxSaved !== true) {
            const fallbackPreview =
              sendData.previewBody ||
              (tpl?.bodyText
                ? resolveTemplateBodyPreview(
                    tpl.bodyText,
                    Array.isArray(rec.resolvedParams) ? rec.resolvedParams : []
                  )
                : `Template: ${camp.templateName}`);
            await mirrorCampaignSentToInbox({
              campaignName: camp.name,
              templateName: camp.templateName,
              templateLanguage: camp.templateLanguage,
              rec,
              wamid: rec.wamid,
              previewBody: fallbackPreview,
              status: 'sent',
              timestamp: now,
            });
          }
        } else if (sendResp.ok && sendData.success && sendData.status === 'skipped') {
          counts.skipped++;
          rec.status = 'skipped';
          rec.errorCode = sendData.errorCode || 'SKIPPED';
          rec.errorMessage = sendData.errorMessage || 'Skipped';
          await updateDoc(doc(db, 'wa_campaigns', campaignId, 'recipients', rec.phone), {
            status: 'skipped',
            errorCode: rec.errorCode,
            errorMessage: rec.errorMessage,
            updatedAt: now,
          });
        } else {
          counts.failed++;
          rec.status = 'failed';
          rec.errorCode = sendData.errorCode || String(sendResp.status || '');
          rec.errorMessage = sendData.errorMessage || sendData.error || 'Failed to send via Meta API';
          rec.attempts = Number(rec.attempts || 0) + 1;
          await updateDoc(doc(db, 'wa_campaigns', campaignId, 'recipients', rec.phone), {
            status: 'failed',
            errorCode: rec.errorCode,
            errorMessage: rec.errorMessage,
            attempts: rec.attempts,
            updatedAt: now,
          });
          if (sendData.fatal) {
            const fatalMsg = `Campaign stopped safely (${rec.errorCode}): ${rec.errorMessage}`.slice(0, 480);
            await updateDoc(doc(db, 'wa_campaigns', campaignId), {
              status: 'halted_error',
              lastError: fatalMsg,
              counts,
              updatedAt: now,
            });
            toast.error(fatalMsg, { id: toastId });
            await loadFirestoreData();
            setRecipients([...allRecs]);
            return;
          }
        }

        await updateDoc(doc(db, 'wa_campaigns', campaignId), { counts, updatedAt: now });
        setCampaigns((prev) =>
          prev.map((c) => (c.id === campaignId ? { ...c, counts: { ...counts } } : c))
        );
        if (selectedCampaignId === campaignId) setRecipients([...allRecs]);
        toast.loading(`Sending campaign… ${processedNow} / ${totalToSend} (${counts.sent} sent, ${counts.failed} failed)`, {
          id: toastId,
        });

        if (counts.queued > 0 && !clientRunnerStopRef.current[campaignId]) {
          await new Promise((r) => setTimeout(r, intervalMs));
        }
      }

      await updateDoc(doc(db, 'wa_campaigns', campaignId), {
        status: 'completed',
        counts,
        lastError: '',
        updatedAt: Date.now(),
      });
      toast.success(
        `Done! ${counts.sent} sent · ${counts.failed} failed · ${counts.skipped} skipped. Sent messages appear in WhatsApp Inbox.`,
        { id: toastId }
      );
      await loadFirestoreData();
      setRecipients([...allRecs]);
    } catch (err: any) {
      const msg = String(err?.message || 'Campaign sending error').slice(0, 480);
      await updateDoc(doc(db, 'wa_campaigns', campaignId), {
        status: 'halted_error',
        lastError: msg,
        counts,
        updatedAt: Date.now(),
      }).catch(() => {});
      toast.error(msg, { id: toastId });
      await loadFirestoreData();
    } finally {
      delete clientRunnerStopRef.current[campaignId];
    }
  };

  const handleCampaignAction = async (
    campaignId: string,
    action: 'start' | 'pause' | 'cancel' | 'reconcile'
  ) => {
    setActingCampaignId(campaignId);
    try {
      if (action === 'pause' || action === 'cancel') {
        clientRunnerStopRef.current[campaignId] = action;
      }

      const headers = await getAdminHeaders();
      const resp = await fetch(`/api/admin/whatsapp/campaigns/${campaignId}/${action}`, {
        method: 'POST',
        headers,
      });
      const data = await resp.json().catch(() => ({}));
      const errText = String(data?.error || '');
      const isRestListDenied =
        /403|permission_denied|firestore list error|runquery error/i.test(errText);

      if ((!resp.ok || !data.success) && isRestListDenied && action === 'reconcile') {
        await reconcileClientSide(campaignId);
        return;
      }

      if ((!resp.ok || !data.success) && isRestListDenied && action === 'start') {
        await runClientPacedCampaign(campaignId);
        return;
      }

      if (!resp.ok || !data.success) {
        toast.error(data?.error || `Failed to ${action} campaign.`);
        return;
      }

      if (action === 'reconcile') {
        const restoredToInbox = await backfillMissingInboxForCampaign(campaignId).catch(() => 0);
        const cc = data.counts;
        const inboxNote = restoredToInbox > 0 ? ` Restored ${restoredToInbox} missing chat(s) to Inbox.` : '';
        if (cc) {
          const sentTotal = (cc.sent || 0) + (cc.delivered || 0) + (cc.read || 0);
          const restoredNote = data.restoredQueued ? ' Queued leads restored — click Resume.' : '';
          const failNote = (cc.failed || 0) > 0 ? ' Open Logs to see Meta failure reasons.' : '';
          toast.success(
            `Synced: ${cc.total || 0} total · ${sentTotal} sent · ${cc.delivered + cc.read || 0} delivered · ${cc.failed || 0} failed · ${cc.queued || 0} queued.${inboxNote}${restoredNote}${failNote}`
          );
        } else {
          toast.success(`Synced delivery receipts (${data.updated || 0} updated).${inboxNote}`);
        }
      } else if (action === 'start') {
        if (data.started === false && data.reason === 'nothing_queued') {
          toast.success('All recipients in this campaign are already processed.');
        } else {
          toast.success(`Campaign started (${data.queuedCount ?? 'queued'} recipients).`);
        }
      } else if (action === 'pause') {
        toast.success('Campaign paused.');
      } else {
        toast.success('Campaign cancelled.');
      }
      await loadFirestoreData();
      if (selectedCampaignId === campaignId) await loadRecipients(campaignId);
    } catch (err: any) {
      toast.error(err?.message || 'Action failed.');
    } finally {
      setActingCampaignId(null);
    }
  };

  const handleAddManualOptOut = async () => {
    const cleanPhone = normalizeWaPhoneClient(manualOptOutPhone);
    if (!cleanPhone) {
      toast.error('Enter a valid phone number.');
      return;
    }
    setAddingOptOut(true);
    try {
      const rec: WaOptOutRecord = {
        phone: cleanPhone,
        reason: 'admin_manual',
        sourceText: manualOptOutNote.trim().slice(0, 220) || 'Added manually by admin',
        optedOutAt: Date.now(),
      };
      await setDoc(doc(db, 'wa_opt_outs', cleanPhone), rec);
      setManualOptOutPhone('');
      setManualOptOutNote('');
      toast.success(`Added +${cleanPhone} to opt-out list.`);
      await loadFirestoreData();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to add opt-out.');
    } finally {
      setAddingOptOut(false);
    }
  };

  const handleRemoveOptOut = async (phone: string) => {
    try {
      await deleteDoc(doc(db, 'wa_opt_outs', phone));
      setOptOuts((prev) => prev.filter((o) => o.phone !== phone));
      toast.success('Removed from suppression list.');
    } catch (err: any) {
      toast.error(err?.message || 'Could not remove opt-out.');
    }
  };

  const copyText = (text: string, key: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedKey(key);
      toast.success('Copied');
      setTimeout(() => setCopiedKey(null), 1500);
    });
  };

  const selectedCampaign = useMemo(
    () => campaigns.find((c) => c.id === selectedCampaignId) || null,
    [campaigns, selectedCampaignId]
  );

  const filteredRecipients = useMemo(() => {
    if (recipientFilter === 'all') return recipients;
    return recipients.filter((r) => r.status === recipientFilter);
  }, [recipients, recipientFilter]);

  const activeLeadsCount = useMemo(
    () => leads.filter((l) => l.optedIn && !optOutPhoneSet.has(l.phone)).length,
    [leads, optOutPhoneSet]
  );

  const sampleTemplates = status?.sampleTemplates?.length
    ? status.sampleTemplates
    : DEFAULT_FALLBACK_SAMPLES;
  const webhookUrl = `${typeof window !== 'undefined' ? window.location.origin : ''}/api/webhooks/whatsapp`;

  return (
    <div className="space-y-6">
      {/* Workspace Header & Connection Summary */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-slate-900 tracking-tight">
              WhatsApp Campaigns
            </h2>
            <p className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums">
              <span>
                {loadingStatus
                  ? 'Checking Meta API…'
                  : status?.connected
                  ? `Connected · ${status.verifiedName || status.displayPhoneNumber || status.phoneNumberIdMasked}`
                  : status?.configured
                  ? `Meta error: ${status.error || 'Check credentials'}`
                  : 'Not connected yet'}
              </span>
              {status?.qualityRating && (
                <>
                  <span aria-hidden="true">·</span>
                  <span
                    className={
                      status.qualityRating === 'GREEN'
                        ? 'text-emerald-700 font-semibold'
                        : status.qualityRating === 'YELLOW'
                        ? 'text-amber-700 font-semibold'
                        : 'text-rose-700 font-semibold'
                    }
                  >
                    Quality: {status.qualityRating}
                  </span>
                </>
              )}
              {status?.messagingLimitTier && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Tier: {status.messagingLimitTier.replace('TIER_', '')}/24h</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>Malayalam (ml) &amp; English supported</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Link
              to="/admin/whatsapp"
              className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap"
            >
              <MessageCircle className="w-3.5 h-3.5 text-emerald-400" />
              <span>Open WhatsApp</span>
            </Link>
            <button
              type="button"
              onClick={() => {
                loadStatus();
                loadFirestoreData();
              }}
              className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSubTab('campaigns');
                setShowComposer(true);
              }}
              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Campaign</span>
            </button>
          </div>
        </div>

        {/* Summary Metric Row (hairline separated, no nested cards) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 border-t border-slate-100 pt-4 tabular-nums">
          <div>
            <p className="text-xs text-slate-500">Eligible Leads</p>
            <p className="text-xl font-bold text-slate-900 mt-0.5">{activeLeadsCount}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Approved Templates</p>
            <p className="text-xl font-bold text-slate-900 mt-0.5">{approvedTemplates.length}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Opt-Outs Blocked</p>
            <p className="text-xl font-bold text-rose-700 mt-0.5">{optOuts.length}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Campaigns Run</p>
            <p className="text-xl font-bold text-slate-900 mt-0.5">{campaigns.length}</p>
          </div>
        </div>

        {/* Sub-tab Segmented Bar */}
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto w-fit max-w-full">
          {[
            { id: 'campaigns', label: 'Campaigns' },
            { id: 'partners', label: 'Partners & Auto-Reply' },
            { id: 'offers', label: 'Reminders & Offers' },
            { id: 'leads', label: `Leads (${leads.length})` },
            { id: 'templates', label: `Templates (${templates.length})` },
            { id: 'optouts', label: `Opt-Outs (${optOuts.length})` },
            { id: 'setup', label: 'Setup Guide' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id as WaSubTab)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition whitespace-nowrap cursor-pointer ${
                subTab === t.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Warning banner when Meta secrets are missing */}
      {!loadingStatus && status && !status.configured && subTab !== 'setup' && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-amber-900">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Meta WhatsApp Cloud API credentials are not configured yet.</p>
              <p className="text-amber-800 mt-0.5">
                You can import Excel leads right now, then open the Setup Guide to add your Meta tokens.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSubTab('setup')}
            className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shrink-0 cursor-pointer whitespace-nowrap"
          >
            Open Setup Guide
          </button>
        </div>
      )}

      {/* ==================== TAB 1: CAMPAIGNS ==================== */}
      {subTab === 'partners' && (
        <AdminWaPartnersTab getAdminHeaders={getAdminHeaders} spamFlags={spamFlags} />
      )}

      {subTab === 'offers' && (
        <AdminWaOffersTab getAdminHeaders={getAdminHeaders} />
      )}

      {subTab === 'campaigns' && (
        <div className="space-y-6">
          {showComposer && (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-6">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900">Create WhatsApp Campaign</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Only Meta-approved templates (English or Malayalam) can initiate promotional messages.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowComposer(false)}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  Close
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Campaign Name
                      </label>
                      <input
                        type="text"
                        value={campaignName}
                        onChange={(e) => setCampaignName(e.target.value)}
                        placeholder="Kerala Print Shops — Dec Offer"
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:border-slate-400 outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Audience
                      </label>
                      <select
                        value={audienceMode}
                        onChange={(e) => setAudienceMode(e.target.value as any)}
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:border-slate-400 outline-none bg-white"
                      >
                        <option value="all_including_paused">All Leads (incl. Paused — skips STOP)</option>
                        <option value="excel_file">From Uploaded Excel File</option>
                        <option value="all_opted">All Opted-In Leads Only</option>
                        <option value="ml">Malayalam Leads (ml)</option>
                        <option value="en">English Leads (en)</option>
                        <option value="city">Filter by City / District</option>
                      </select>
                    </div>
                  </div>

                  {audienceMode === 'excel_file' && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Uploaded Excel / CSV File
                      </label>
                      {availableSourceFiles.length === 0 ? (
                        <p className="text-xs text-slate-500">
                          No uploaded Excel files found yet. Upload one in the Leads tab first.
                        </p>
                      ) : (
                        <select
                          value={audienceSourceFile}
                          onChange={(e) => setAudienceSourceFile(e.target.value)}
                          className="w-full sm:w-80 px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white outline-none"
                        >
                          <option value="">Select uploaded file…</option>
                          {availableSourceFiles.map((f) => (
                            <option key={f} value={f}>
                              {f}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  )}

                  {audienceMode === 'city' && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        City / District
                      </label>
                      <select
                        value={audienceCity}
                        onChange={(e) => setAudienceCity(e.target.value)}
                        className="w-full sm:w-64 px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white outline-none"
                      >
                        <option value="">Select city…</option>
                        {availableCities.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-semibold text-slate-700">
                        Approved Meta Template
                      </label>
                      <button
                        type="button"
                        onClick={handleSyncTemplates}
                        disabled={syncingTemplates}
                        className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RefreshCw className={`w-3 h-3 ${syncingTemplates ? 'animate-spin' : ''}`} />
                        <span>Sync Templates</span>
                      </button>
                    </div>
                    {approvedTemplates.length === 0 ? (
                      <p className="text-xs text-slate-500 border border-slate-200 rounded-lg p-3">
                        No approved templates synced yet. Open the Setup Guide to create a Malayalam or English template in Meta Business Manager, then click Sync Templates.
                      </p>
                    ) : (
                      <select
                        value={selectedTemplateKey}
                        onChange={(e) => setSelectedTemplateKey(e.target.value)}
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white outline-none"
                      >
                        <option value="">Choose an approved template…</option>
                        {approvedTemplates.map((tpl) => (
                          <option key={tpl.key} value={tpl.key}>
                            {tpl.name} — {formatWaLanguage(tpl.language)} · {tpl.category}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  {selectedTemplate &&
                    ['IMAGE', 'DOCUMENT', 'VIDEO'].includes(
                      String(selectedTemplate.headerFormat || '').toUpperCase()
                    ) && (() => {
                      const fmt = String(selectedTemplate.headerFormat || '').toUpperCase();
                      const acceptAttr =
                        fmt === 'IMAGE'
                          ? 'image/jpeg,image/png'
                          : fmt === 'VIDEO'
                          ? 'video/mp4,video/3gpp'
                          : 'application/pdf';
                      const uploadLabel =
                        fmt === 'IMAGE'
                          ? 'Upload Image'
                          : fmt === 'VIDEO'
                          ? 'Upload Video'
                          : 'Upload PDF';
                      const placeholder =
                        fmt === 'IMAGE'
                          ? 'https://www.eaziprints.com/wa-smart-print-workflow.png'
                          : fmt === 'VIDEO'
                          ? 'https://example.com/demo-video.mp4'
                          : 'https://example.com/brochure.pdf';
                      const isMetaRef = headerMediaUrl.trim().startsWith('meta:');

                      return (
                        <div className="space-y-2">
                          <label className="block text-xs font-semibold text-slate-700">
                            Header {fmt} (Upload File or HTTPS URL)
                          </label>

                          <div className="flex flex-col sm:flex-row gap-2">
                            <input
                              type="text"
                              value={headerMediaUrl}
                              onChange={(e) => {
                                setHeaderMediaUrl(e.target.value);
                                if (!e.target.value.trim().startsWith('meta:')) {
                                  setUploadedHeaderLabel('');
                                }
                              }}
                              placeholder={placeholder}
                              className="flex-1 min-w-0 px-3 py-2 text-xs rounded-lg border border-slate-200 outline-none"
                            />
                            <input
                              ref={headerMediaInputRef}
                              type="file"
                              accept={acceptAttr}
                              className="hidden"
                              onChange={(e) => handleUploadHeaderMedia(e.target.files?.[0])}
                            />
                            <button
                              type="button"
                              onClick={() => headerMediaInputRef.current?.click()}
                              disabled={uploadingHeaderMedia}
                              className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                            >
                              {uploadingHeaderMedia ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Upload className="w-3.5 h-3.5" />
                              )}
                              <span>{uploadingHeaderMedia ? 'Uploading…' : uploadLabel}</span>
                            </button>
                          </div>

                          {isMetaRef && (
                            <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                              <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">
                                  Uploaded to Meta: {uploadedHeaderLabel || 'Media ready'}
                                </span>
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setHeaderMediaUrl('');
                                  setUploadedHeaderLabel('');
                                }}
                                className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-900 underline shrink-0 cursor-pointer"
                              >
                                Clear
                              </button>
                            </div>
                          )}

                          {fmt === 'IMAGE' && (
                            <div className="flex items-center gap-3 p-2 rounded-lg border border-slate-200 bg-slate-50">
                              <img
                                src="/wa-smart-print-workflow.png"
                                alt="EaziPrints Smart Print Workflow"
                                className="w-12 h-12 rounded-md object-cover border border-slate-200 bg-white shrink-0"
                              />
                              <div className="flex-1 min-w-0">
                                <p className="text-xs font-semibold text-slate-800 truncate">
                                  EaziPrints Smart Print Workflow
                                </p>
                                <p className="text-[11px] text-slate-500">
                                  Saved banner (PNG, under 5 MB)
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={handleUseWorkflowBanner}
                                disabled={uploadingHeaderMedia}
                                className="px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap cursor-pointer disabled:opacity-50"
                              >
                                Use Workflow Banner
                              </button>
                            </div>
                          )}

                          {fmt === 'VIDEO' && (
                            <p className="text-[11px] text-slate-500">
                              MP4 video up to 16 MB (H.264 + AAC). Meta template Header must be set to VIDEO.
                            </p>
                          )}
                        </div>
                      );
                    })()}

                  {selectedTemplate && Number(selectedTemplate.variableCount || 0) > 0 && (
                    <div className="space-y-2.5 pt-1">
                      <p className="text-xs font-semibold text-slate-700">
                        Template Variable Mapping
                      </p>
                      {Array.from({ length: Number(selectedTemplate.variableCount || 0) }).map(
                        (_, idx) => (
                          <div key={idx} className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-center">
                            <span className="text-xs font-mono text-slate-600">
                              {`{{${idx + 1}}}`}
                            </span>
                            <select
                              value={variableMapping[idx] || 'static'}
                              onChange={(e) =>
                                setVariableMapping((prev) => {
                                  const next = [...prev];
                                  next[idx] = e.target.value;
                                  return next;
                                })
                              }
                              className="px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white outline-none"
                            >
                              {LEAD_FIELD_OPTIONS.map((o) => (
                                <option key={o.value} value={o.value}>
                                  {o.label}
                                </option>
                              ))}
                            </select>
                            <input
                              type="text"
                              value={fallbackValues[idx] || ''}
                              onChange={(e) =>
                                setFallbackValues((prev) => {
                                  const next = [...prev];
                                  next[idx] = e.target.value;
                                  return next;
                                })
                              }
                              placeholder={
                                variableMapping[idx] === 'static'
                                  ? 'Enter text…'
                                  : 'Fallback if blank'
                              }
                              className="px-3 py-2 text-xs rounded-lg border border-slate-200 outline-none"
                            />
                          </div>
                        )
                      )}
                    </div>
                  )}

                  {selectedTemplate && !templateHasOptOutHint(selectedTemplate) && (
                    <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                      Tip: This template does not mention STOP / നിർത്തുക in its body or footer. Adding an opt-out line helps protect your WhatsApp Quality Rating.
                    </p>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Delay Between Messages (seconds)
                      </label>
                      <input
                        type="number"
                        min={0.8}
                        max={30}
                        step={0.5}
                        value={sendIntervalSec}
                        onChange={(e) => setSendIntervalSec(Number(e.target.value) || 1.5)}
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 tabular-nums outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Daily Safety Cap (recipients)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={100000}
                        value={dailyCap}
                        onChange={(e) => setDailyCap(Number(e.target.value) || 250)}
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 tabular-nums outline-none"
                      />
                    </div>
                  </div>

                  {/* Test send */}
                  <div className="flex flex-col sm:flex-row sm:items-end gap-2 border-t border-slate-100 pt-4">
                    <div className="flex-1">
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Send Test to Your Phone First
                      </label>
                      <input
                        type="tel"
                        value={testPhone}
                        onChange={(e) => setTestPhone(e.target.value)}
                        placeholder="9847012345"
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 font-mono tabular-nums outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleSendTest}
                      disabled={sendingTest || !selectedTemplate}
                      className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      {sendingTest ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Send className="w-3.5 h-3.5" />
                      )}
                      <span>Send Test</span>
                    </button>
                  </div>

                  <label className="flex items-start gap-2.5 pt-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={optInConfirmed}
                      onChange={(e) => setOptInConfirmed(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300"
                    />
                    <span className="text-xs text-slate-700 leading-relaxed">
                      I confirm every recipient in this audience has opted in to receive WhatsApp updates from EaziPrints, and understand that opted-out numbers ({optOuts.length}) are automatically skipped.
                    </span>
                  </label>
                </div>

                {/* Right Live Preview & Cost Estimate */}
                <div className="space-y-4 border-t lg:border-t-0 lg:border-l border-slate-100 pt-4 lg:pt-0 lg:pl-6">
                  <div>
                    <p className="text-xs font-semibold text-slate-700 mb-2">Live Preview</p>
                    <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2">
                      {selectedTemplate ? (
                        <>
                          <p className="text-xs text-slate-500">
                            {formatWaLanguage(selectedTemplate.language)} · {selectedTemplate.category}
                          </p>
                          <p className="text-sm text-slate-900 whitespace-pre-wrap leading-relaxed">
                            {livePreviewBody}
                          </p>
                          {selectedTemplate.footerText && (
                            <p className="text-xs text-slate-500 pt-1 border-t border-slate-200/70">
                              {selectedTemplate.footerText}
                            </p>
                          )}
                          {selectedTemplate.buttons && selectedTemplate.buttons.length > 0 && (
                            <div className="pt-2 space-y-1">
                              {selectedTemplate.buttons.map((b, i) => (
                                <div
                                  key={i}
                                  className="text-center text-xs font-semibold text-emerald-700 py-1.5 border border-slate-200 bg-white rounded-md"
                                >
                                  {b.text}
                                </div>
                              ))}
                            </div>
                          )}
                        </>
                      ) : (
                        <p className="text-xs text-slate-500">
                          Pick an approved template to preview English or Malayalam text here.
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1.5 text-xs tabular-nums border-t border-slate-100 pt-3">
                    <div className="flex justify-between text-slate-600">
                      <span>Eligible recipients</span>
                      <span className="font-semibold text-slate-900">{audienceLeads.length}</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>Est. Meta cost (incl. 18% GST)</span>
                      <span className="font-semibold text-slate-900">
                        ₹
                        {estimateCampaignCostInr(
                          audienceLeads.length,
                          selectedTemplate?.category
                        ).toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>Est. send duration</span>
                      <span className="font-semibold text-slate-900">
                        ~{Math.max(1, Math.ceil((audienceLeads.length * sendIntervalSec) / 60))} min
                      </span>
                    </div>
                  </div>

                  {(!selectedTemplate || !audienceLeads.length || !optInConfirmed || !campaignName.trim()) && (
                    <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                      Before launching:{' '}
                      {[
                        !campaignName.trim() ? 'enter a campaign name' : '',
                        !selectedTemplate ? 'select an approved Meta template' : '',
                        !audienceLeads.length ? 'upload/select an audience with valid leads' : '',
                        !optInConfirmed ? 'tick the opt-in confirmation checkbox' : '',
                      ]
                        .filter(Boolean)
                        .join(', ')}.
                    </p>
                  )}

                  <button
                    type="button"
                    onClick={handleLaunchCampaign}
                    disabled={
                      launchingCampaign ||
                      !selectedTemplate ||
                      !audienceLeads.length ||
                      !optInConfirmed
                    }
                    className="w-full px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50"
                  >
                    {launchingCampaign ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Play className="w-3.5 h-3.5" />
                    )}
                    <span>Launch Campaign ({audienceLeads.length.toLocaleString('en-IN')})</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Campaigns Table */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Campaign History</h3>
              <span className="text-xs text-slate-500 tabular-nums">{campaigns.length} total</span>
            </div>

            {loadingData ? (
              <div className="p-8 space-y-3">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-10 bg-slate-100 rounded-md animate-pulse" />
                ))}
              </div>
            ) : campaigns.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <p className="text-sm font-semibold text-slate-800">No WhatsApp campaigns yet</p>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Import your Excel lead list, sync an approved Malayalam or English template from Meta, and launch a paced campaign.
                </p>
                <button
                  type="button"
                  onClick={() => setSubTab('leads')}
                  className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                >
                  Import First Excel File
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <tr>
                      <th className="px-4 py-3">Campaign</th>
                      <th className="px-4 py-3">Template</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Sent</th>
                      <th className="px-4 py-3 text-right">Delivered</th>
                      <th className="px-4 py-3 text-right">Read</th>
                      <th className="px-4 py-3 text-right">Failed</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    {campaigns.map((camp) => {
                      const c = camp.counts || {
                        total: 0,
                        queued: 0,
                        processing: 0,
                        sent: 0,
                        delivered: 0,
                        read: 0,
                        failed: 0,
                        skipped: 0,
                      };
                      const busy = actingCampaignId === camp.id;
                      const isOpen = selectedCampaignId === camp.id;
                      return (
                        <tr key={camp.id} className={isOpen ? 'bg-slate-50/80' : 'hover:bg-slate-50'}>
                          <td className="px-4 py-3">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedCampaignId(isOpen ? null : camp.id);
                                if (!isOpen) loadRecipients(camp.id);
                              }}
                              className="font-semibold text-slate-900 hover:text-emerald-700 text-left cursor-pointer"
                            >
                              {camp.name}
                            </button>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {new Date(camp.createdAt).toLocaleDateString('en-IN')} · {c.total} leads
                              {c.queued > 0 ? ` · ${c.queued} queued` : ''}
                              {c.skipped > 0 ? ` · ${c.skipped} skipped` : ''}
                            </div>
                            {camp.status === 'completed' && c.total === 0 && (
                              <p className="text-[11px] text-amber-700 mt-0.5">
                                0 recipients loaded — click Sync to check Firestore.
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 text-slate-700">
                            <div className="font-mono text-[11px]">{camp.templateName}</div>
                            <div className="text-[11px] text-slate-500">
                              {formatWaLanguage(camp.templateLanguage)}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`font-semibold ${
                                camp.status === 'completed'
                                  ? 'text-emerald-700'
                                  : camp.status === 'running'
                                  ? 'text-slate-900'
                                  : camp.status === 'paused'
                                  ? 'text-amber-700'
                                  : camp.status === 'halted_error' || camp.status === 'cancelled'
                                  ? 'text-rose-700'
                                  : 'text-slate-600'
                              }`}
                            >
                              {camp.status.replace('_', ' ')}
                            </span>
                            {camp.lastError && (
                              <p className="text-[11px] text-rose-600 max-w-[200px] truncate" title={camp.lastError}>
                                {camp.lastError}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">{c.sent + c.delivered + c.read}</td>
                          <td className="px-4 py-3 text-right text-emerald-700 font-semibold">
                            {c.delivered + c.read}
                          </td>
                          <td className="px-4 py-3 text-right">{c.read}</td>
                          <td className="px-4 py-3 text-right text-rose-700">{c.failed}</td>
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-end gap-1.5">
                              {camp.status === 'running' ? (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleCampaignAction(camp.id, 'pause')}
                                  className="px-2.5 py-1 rounded border border-amber-300 text-amber-800 hover:bg-amber-50 font-semibold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Pause className="w-3 h-3" />
                                  <span>Pause</span>
                                </button>
                              ) : camp.status === 'paused' ||
                                camp.status === 'queued' ||
                                camp.status === 'halted_error' ? (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleCampaignAction(camp.id, 'start')}
                                  className="px-2.5 py-1 rounded border border-emerald-300 text-emerald-800 hover:bg-emerald-50 font-semibold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Play className="w-3 h-3" />
                                  <span>Resume</span>
                                </button>
                              ) : null}
                              {(camp.status === 'running' || camp.status === 'paused') && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleCampaignAction(camp.id, 'cancel')}
                                  className="px-2 py-1 rounded border border-rose-200 text-rose-700 hover:bg-rose-50 inline-flex items-center cursor-pointer"
                                  title="Cancel remaining queued messages"
                                >
                                  <Square className="w-3 h-3" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedCampaignId(isOpen ? null : camp.id);
                                  if (!isOpen) loadRecipients(camp.id);
                                }}
                                className={`px-2.5 py-1 rounded border font-semibold inline-flex items-center gap-1 cursor-pointer ${
                                  isOpen
                                    ? 'border-slate-900 bg-slate-900 text-white'
                                    : 'border-slate-200 text-slate-700 hover:bg-slate-100'
                                }`}
                                title="View recipient delivery status, message IDs, and errors"
                              >
                                <span>{isOpen ? 'Hide Logs' : 'Logs'}</span>
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleCampaignAction(camp.id, 'reconcile')}
                                className="px-2.5 py-1 rounded border border-slate-200 text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1 cursor-pointer"
                                title="Sync webhook delivery & read receipts"
                              >
                                <RefreshCw className={`w-3 h-3 ${busy ? 'animate-spin' : ''}`} />
                                <span>Sync</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Recipient Log */}
          {selectedCampaign && (
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Delivery Log — {selectedCampaign.name}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    Showing {filteredRecipients.length} of {recipients.length} recipient(s)
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                    {(['all', 'queued', 'sent', 'delivered', 'read', 'failed', 'skipped'] as const).map(
                      (st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setRecipientFilter(st)}
                          className={`px-2.5 py-1 text-[11px] font-semibold rounded-md capitalize cursor-pointer ${
                            recipientFilter === st
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {st}
                        </button>
                      )
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      downloadCsv(
                        `whatsapp-${selectedCampaign.id}.csv`,
                        ['Phone', 'Name', 'Shop Name', 'City', 'Status', 'Error Code', 'Error Message'],
                        filteredRecipients.map((r) => [
                          r.phone,
                          r.name || '',
                          r.shopName || '',
                          r.city || '',
                          r.status,
                          r.errorCode || '',
                          r.errorMessage || '',
                        ])
                      )
                    }
                    className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export CSV</span>
                  </button>
                </div>
              </div>

              {loadingRecipients ? (
                <div className="p-6 space-y-2">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="h-9 bg-slate-100 rounded animate-pulse" />
                  ))}
                </div>
              ) : (
                <div className="overflow-x-auto max-h-[420px]">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold sticky top-0">
                      <tr>
                        <th className="px-4 py-2.5">Phone</th>
                        <th className="px-4 py-2.5">Name / Shop</th>
                        <th className="px-4 py-2.5">City</th>
                        <th className="px-4 py-2.5">Status</th>
                        <th className="px-4 py-2.5">Note / Error</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 tabular-nums">
                      {filteredRecipients.map((r) => (
                        <tr key={r.phone} className="hover:bg-slate-50">
                          <td className="px-4 py-2.5 font-mono text-slate-900">+{r.phone}</td>
                          <td className="px-4 py-2.5">
                            <span className="font-medium text-slate-900">{r.name || '—'}</span>
                            {r.shopName && (
                              <span className="text-slate-500"> · {r.shopName}</span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">{r.city || '—'}</td>
                          <td className="px-4 py-2.5 font-semibold capitalize">
                            <span
                              className={
                                r.status === 'delivered' || r.status === 'read'
                                  ? 'text-emerald-700'
                                  : r.status === 'failed'
                                  ? 'text-rose-700'
                                  : r.status === 'skipped'
                                  ? 'text-amber-700'
                                  : 'text-slate-700'
                              }
                            >
                              {r.status}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-slate-500 max-w-xs truncate">
                            {r.errorMessage
                              ? `${r.errorCode ? `[${r.errorCode}] ` : ''}${r.errorMessage}`
                              : r.wamid
                              ? `ID: ${r.wamid.slice(-10)}`
                              : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 2: LEADS (EXCEL IMPORT) ==================== */}
      {subTab === 'leads' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Import Leads from Excel or CSV</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Up to <strong>10,000 leads per Excel/CSV file</strong>. 10-digit Indian numbers normalize to <span className="font-mono">91XXXXXXXXXX</span>, duplicates merge, and STOP opt-outs are auto-suppressed.
                </p>
              </div>
              <label className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer shrink-0 whitespace-nowrap">
                <Upload className="w-3.5 h-3.5" />
                <span>Choose .xlsx / .csv</span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  onChange={(e) => handleSpreadsheetFile(e.target.files?.[0])}
                />
              </label>
            </div>

            {excelHeaders.length > 0 && (
              <div className="border-t border-slate-100 pt-5 space-y-4">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-900 inline-flex items-center gap-1.5">
                    <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                    {importFileName} · {rawRows.length} rows detected
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setRawRows([]);
                      setExcelHeaders([]);
                      setImportFileName('');
                    }}
                    className="text-slate-500 hover:text-slate-900 font-semibold cursor-pointer"
                  >
                    Clear
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                  {(
                    [
                      ['phone', 'Phone (Required)'],
                      ['name', 'Owner Name'],
                      ['shopName', 'Shop Name'],
                      ['city', 'City / District'],
                      ['language', 'Language (ml/en)'],
                      ['optedIn', 'Opt-In Column'],
                    ] as const
                  ).map(([key, label]) => (
                    <div key={key}>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        {label}
                      </label>
                      <select
                        value={colMap[key]}
                        onChange={(e) => setColMap((prev) => ({ ...prev, [key]: e.target.value }))}
                        className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 bg-white outline-none"
                      >
                        <option value="">{key === 'phone' ? 'Select…' : 'Skip'}</option>
                        {excelHeaders.map((h) => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100">
                  <p className="text-xs text-slate-600 tabular-nums">
                    <strong className="text-slate-900">{parsePreview.valid.length.toLocaleString('en-IN')} valid</strong>
                    {' · '}
                    <span>{parsePreview.duplicateCount} duplicates</span>
                    {' · '}
                    <span>{parsePreview.invalidCount} invalid</span>
                    {' · '}
                    <span className="text-rose-700 font-semibold">
                      {parsePreview.suppressedCount} already opted-out
                    </span>
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleSaveImportedLeads(false)}
                      disabled={importing || parsePreview.valid.length === 0}
                      className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      {importing ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      )}
                      <span>Save {parsePreview.valid.length.toLocaleString('en-IN')} Leads</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSaveImportedLeads(true)}
                      disabled={importing || parsePreview.valid.length === 0}
                      className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      {importing ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Play className="w-3.5 h-3.5" />
                      )}
                      <span>Save &amp; Start Campaign ({parsePreview.valid.length.toLocaleString('en-IN')})</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2 flex-1 max-w-sm">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={leadSearch}
                    onChange={(e) => setLeadSearch(e.target.value)}
                    placeholder="Search phone, owner, shop, city…"
                    className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {(
                    [
                      ['all', 'All'],
                      ['opted_in', 'Eligible'],
                      ['suppressed', 'Suppressed'],
                    ] as const
                  ).map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setLeadFilter(val)}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded-md cursor-pointer ${
                        leadFilter === val
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                {leads.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        downloadCsv(
                          'eaziprints-wa-leads.csv',
                          ['Phone', 'Name', 'Shop Name', 'City', 'Language', 'Opted In', 'Suppressed'],
                          filteredLeads.map((l) => [
                            l.phone,
                            l.name,
                            l.shopName,
                            l.city,
                            l.language,
                            l.optedIn ? 'Yes' : 'No',
                            optOutPhoneSet.has(l.phone) ? 'Yes' : 'No',
                          ])
                        )
                      }
                      className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>CSV</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowEraseConfirm(true)}
                      disabled={erasingLeads}
                      className="px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-xs font-semibold text-rose-700 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Erase All Leads ({leads.length.toLocaleString('en-IN')})</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {filteredLeads.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                No leads found. Upload an Excel or CSV file above to get started.
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[480px]">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold sticky top-0">
                    <tr>
                      <th className="px-4 py-2.5">Phone</th>
                      <th className="px-4 py-2.5">Owner</th>
                      <th className="px-4 py-2.5">Shop Name</th>
                      <th className="px-4 py-2.5">City</th>
                      <th className="px-4 py-2.5">Lang</th>
                      <th className="px-4 py-2.5">Consent</th>
                      <th className="px-4 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    {filteredLeads.map((lead) => {
                      const suppressed = optOutPhoneSet.has(lead.phone);
                      return (
                        <tr key={lead.phone} className="hover:bg-slate-50">
                          <td className="px-4 py-2.5 font-mono text-slate-900">+{lead.phone}</td>
                          <td className="px-4 py-2.5 text-slate-900">{lead.name || '—'}</td>
                          <td className="px-4 py-2.5 text-slate-700">{lead.shopName || '—'}</td>
                          <td className="px-4 py-2.5 text-slate-600">{lead.city || '—'}</td>
                          <td className="px-4 py-2.5 text-slate-600">{lead.language || 'ml'}</td>
                          <td className="px-4 py-2.5">
                            {suppressed ? (
                              <span className="font-semibold text-rose-700">STOP Opt-Out</span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleToggleLeadOptIn(lead)}
                                className={`font-semibold cursor-pointer ${
                                  lead.optedIn ? 'text-emerald-700' : 'text-amber-700'
                                }`}
                              >
                                {lead.optedIn ? 'Opted In' : 'Paused'}
                              </button>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => handleDeleteLead(lead.phone)}
                              className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                              title="Delete lead"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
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
      )}

      {/* ==================== TAB 3: TEMPLATES ==================== */}
      {subTab === 'templates' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Meta Message Templates</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Sync templates you created in Meta Business Manager (supports Malayalam <span className="font-mono">ml</span> and English <span className="font-mono">en</span>).
              </p>
            </div>
            <button
              type="button"
              onClick={handleSyncTemplates}
              disabled={syncingTemplates}
              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingTemplates ? 'animate-spin' : ''}`} />
              <span>{syncingTemplates ? 'Syncing…' : 'Sync from Meta'}</span>
            </button>
          </div>

          {templates.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
              {templates.map((tpl) => (
                <div key={tpl.key} className="p-5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <h4 className="text-sm font-bold text-slate-900 font-mono">{tpl.name}</h4>
                      <p className="text-xs text-slate-500">
                        {formatWaLanguage(tpl.language)} · {tpl.category}
                        {tpl.qualityScore ? ` · Quality: ${tpl.qualityScore}` : ''}
                      </p>
                    </div>
                    <span
                      className={`text-xs font-semibold ${
                        tpl.status === 'APPROVED'
                          ? 'text-emerald-700'
                          : tpl.status === 'PENDING'
                          ? 'text-amber-700'
                          : 'text-rose-700'
                      }`}
                    >
                      {tpl.status}
                    </span>
                  </div>
                  <p className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                    {tpl.bodyText}
                  </p>
                  {tpl.footerText && <p className="text-xs text-slate-500">{tpl.footerText}</p>}
                </div>
              ))}
            </div>
          )}

          {/* Copy-ready Malayalam & English sample templates */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Ready-to-Submit Templates (Malayalam &amp; English)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Copy one of these into Meta Business Manager → WhatsApp Manager → Message Templates, wait for approval (usually a few minutes to 24h), then click Sync from Meta above.
              </p>
            </div>
            <div className="divide-y divide-slate-100">
              {sampleTemplates.map((sample) => (
                <div key={sample.name} className="py-4 first:pt-0 last:pb-0 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold text-slate-900">
                      {sample.label} · <span className="font-mono text-slate-600">{sample.name}</span>
                    </p>
                    <button
                      type="button"
                      onClick={() => copyText(sample.body, sample.name)}
                      className="px-2.5 py-1 rounded border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedKey === sample.name ? (
                        <Check className="w-3 h-3 text-emerald-600" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      <span>Copy Body</span>
                    </button>
                  </div>
                  <p className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                    {sample.body}
                  </p>
                  <p className="text-xs text-slate-500">
                    Footer: {sample.footer} · Quick Reply Buttons: {sample.buttons.join(' / ')}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 4: OPT-OUTS ==================== */}
      {subTab === 'optouts' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Add Number to Suppression List</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Anyone replying <span className="font-semibold">STOP / UNSUBSCRIBE / നിർത്തുക / വേണ്ട</span> is added automatically via Meta webhook. You can also block numbers manually here.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="tel"
                value={manualOptOutPhone}
                onChange={(e) => setManualOptOutPhone(e.target.value)}
                placeholder="9847012345"
                className="px-3 py-2 text-xs rounded-lg border border-slate-200 font-mono tabular-nums outline-none sm:w-48"
              />
              <input
                type="text"
                value={manualOptOutNote}
                onChange={(e) => setManualOptOutNote(e.target.value)}
                placeholder="Reason / note (optional)"
                className="px-3 py-2 text-xs rounded-lg border border-slate-200 outline-none flex-1"
              />
              <button
                type="button"
                onClick={handleAddManualOptOut}
                disabled={addingOptOut}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <Ban className="w-3.5 h-3.5" />
                <span>Block Number</span>
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Suppressed Numbers ({optOuts.length})</h3>
              {optOuts.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    downloadCsv(
                      'eaziprints-wa-optouts.csv',
                      ['Phone', 'Reason', 'Message Text', 'Date'],
                      optOuts.map((o) => [
                        o.phone,
                        o.reason,
                        o.sourceText || '',
                        new Date(o.optedOutAt).toISOString(),
                      ])
                    )
                  }
                  className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export CSV</span>
                </button>
              )}
            </div>

            {optOuts.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                No opted-out numbers recorded yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <tr>
                      <th className="px-4 py-2.5">Phone</th>
                      <th className="px-4 py-2.5">Reason</th>
                      <th className="px-4 py-2.5">Reply Text</th>
                      <th className="px-4 py-2.5">Date</th>
                      <th className="px-4 py-2.5 text-right">Remove</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    {optOuts.map((o) => (
                      <tr key={o.phone} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5 font-mono text-slate-900">+{o.phone}</td>
                        <td className="px-4 py-2.5 text-rose-700 font-semibold">{o.reason}</td>
                        <td className="px-4 py-2.5 text-slate-600">{o.sourceText || '—'}</td>
                        <td className="px-4 py-2.5 text-slate-500">
                          {new Date(o.optedOutAt).toLocaleDateString('en-IN')}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => handleRemoveOptOut(o.phone)}
                            className="p-1.5 text-slate-400 hover:text-slate-900 cursor-pointer"
                            title="Remove from suppression list"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 5: SETUP GUIDE ==================== */}
      {subTab === 'setup' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-6">
          <div className="flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Connect Official Meta WhatsApp Cloud API
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                All credentials stay strictly server-side in your Secrets / environment variables — never saved inside client code or Firestore.
              </p>
            </div>
          </div>

          <div className="space-y-2 border-t border-slate-100 pt-4">
            <p className="text-xs font-bold text-slate-900">1. Required Server Secrets</p>
            <div className="divide-y divide-slate-100 text-xs">
              {[
                ['WHATSAPP_ACCESS_TOKEN', 'Permanent System User token with whatsapp_business_messaging & whatsapp_business_management'],
                ['WHATSAPP_PHONE_NUMBER_ID', 'Numeric Phone Number ID from Meta API Setup'],
                ['WHATSAPP_BUSINESS_ACCOUNT_ID', 'WABA ID used to sync approved English & Malayalam templates'],
                ['WHATSAPP_WEBHOOK_VERIFY_TOKEN', 'Any random secret string you paste into Meta Webhooks'],
                ['WHATSAPP_APP_SECRET', 'Meta App Secret used to verify X-Hub-Signature-256 webhook signatures'],
              ].map(([name, desc]) => {
                const missing = status?.missingVars?.includes(name);
                return (
                  <div key={name} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <div>
                      <span className="font-mono font-semibold text-slate-900">{name}</span>
                      <p className="text-slate-500 text-[11px]">{desc}</p>
                    </div>
                    <span
                      className={`font-semibold shrink-0 ${
                        missing ? 'text-amber-700' : 'text-emerald-700'
                      }`}
                    >
                      {missing ? 'Missing' : 'Configured'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-2 border-t border-slate-100 pt-4">
            <p className="text-xs font-bold text-slate-900">2. Meta Webhook Callback URL</p>
            <p className="text-xs text-slate-500">
              In Meta App Dashboard → WhatsApp → Configuration → Webhook, paste this URL, enter your <span className="font-mono">WHATSAPP_WEBHOOK_VERIFY_TOKEN</span>, and subscribe to the <span className="font-mono">messages</span> field.
            </p>
            <div className="flex items-center gap-2">
              <code className="flex-1 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-800 truncate">
                {webhookUrl}
              </code>
              <button
                type="button"
                onClick={() => copyText(webhookUrl, 'webhook')}
                className="px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                {copiedKey === 'webhook' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>Copy</span>
              </button>
            </div>
          </div>

          <div className="space-y-2 border-t border-slate-100 pt-4 text-xs text-slate-700">
            <p className="font-bold text-slate-900">3. Malayalam Support &amp; Safety Reminders</p>
            <ul className="list-disc pl-5 space-y-1 text-slate-600 leading-relaxed">
              <li>Create your promotional template in Meta Business Manager with language set to <strong>Malayalam</strong> (<span className="font-mono">ml</span>). You can send both Malayalam templates and Malayalam lead names in <span className="font-mono">{`{{1}}`}</span> / <span className="font-mono">{`{{2}}`}</span>.</li>
              <li>Incoming replies with <strong>STOP</strong>, <strong>UNSUBSCRIBE</strong>, <strong>നിർത്തുക</strong>, <strong>നിർത്താം</strong>, <strong>വേണ്ട</strong>, or <strong>സ്റ്റോപ്പ്</strong> are auto-blocked immediately.</li>
              <li>India Marketing template rate is approx. <strong>₹0.8631 + 18% GST</strong> per delivered message (new unverified portfolios start at <strong>250 unique recipients/24h</strong>).</li>
            </ul>
          </div>
        </div>
      )}

      {/* Confirm Erase All Leads Modal */}
      {showEraseConfirm && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-slate-900">Erase all saved leads?</h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  This permanently deletes all <strong>{leads.length.toLocaleString('en-IN')}</strong> leads from your WhatsApp lead list so you can upload a fresh Excel file. Your STOP opt-out list and past campaign history will stay safe.
                </p>
              </div>
            </div>

            {erasingLeads && (
              <p className="text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 flex items-center gap-2 tabular-nums">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-rose-600" />
                <span>Erasing leads… {eraseProgress.toLocaleString('en-IN')} deleted</span>
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={erasingLeads}
                onClick={() => setShowEraseConfirm(false)}
                className="px-4 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={erasingLeads}
                onClick={handleEraseAllLeads}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {erasingLeads ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
                <span>{erasingLeads ? 'Erasing…' : 'Yes, Erase All Leads'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
