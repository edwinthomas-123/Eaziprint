import crypto from 'crypto';

export interface WaTemplateSummary {
  key: string;
  name: string;
  language: string;
  category: string;
  status: string;
  qualityScore: string;
  bodyText: string;
  footerText: string;
  headerFormat: string;
  variableCount: number;
  buttons: Array<{ type: string; text: string }>;
  syncedAt: number;
}

export interface WaCampaignCounts {
  total: number;
  queued: number;
  processing: number;
  sent: number;
  delivered: number;
  read: number;
  failed: number;
  skipped: number;
}

export interface WaFirestoreHelpers {
  projectId: string;
  databaseId: string;
  apiKey: string;
  getDoc: (collection: string, docId: string, authToken?: string) => Promise<any | null>;
  updateDoc: (collection: string, docId: string, fields: Record<string, any>, authToken?: string) => Promise<any | null>;
  deleteDoc?: (collection: string, docId: string, authToken?: string) => Promise<boolean>;
  encodeValue: (val: any) => any;
  decodeDoc: (doc: any) => any;
  generateProof: (payload: string) => string;
  encryptSecret?: (plaintext: string) => string;
  decryptSecret?: (ciphertext: string) => string | null;
}

const FATAL_META_ERROR_CODES = new Set([
  '190', // Expired/invalid access token
  '10', // Permission denied
  '200', // API permission error
  '368', // Temporarily blocked for policies
  '131031', // Account locked / disabled
  '132015', // Template paused
  '132016', // Template disabled
  '131042', // Business eligibility / payment issue
]);

const RETRYABLE_META_ERROR_CODES = new Set([
  '4', // Application request limit reached
  '80007', // Rate limit issues
  '130429', // Throughput limit hit
  '131056', // Pair rate limit hit
  '131000', // Something went wrong (transient)
  '131016', // Service unavailable
]);

const OPT_OUT_ENGLISH_KEYWORDS = [
  'stop',
  'unsubscribe',
  'opt out',
  'optout',
  'opt-out',
  'stop promotions',
  'stop promo',
  'remove me',
  'cancel',
  'quit',
  'end',
];

const OPT_OUT_MALAYALAM_KEYWORDS = [
  'നിർത്തുക',
  'നിർത്താം',
  'നിർത്തു',
  'വേണ്ട',
  'ഒഴിവാക്കുക',
  'മെസ്സേജ് വേണ്ട',
  'സ്റ്റോപ്പ്',
];

export const INDIA_MARKETING_RATE_INR = 0.8631;
export const INDIA_GST_RATE = 0.18;

export function getSampleTemplates() {
  return [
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
}

export function getWhatsAppEnvConfig() {
  const accessToken = (process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
  const phoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
  const businessAccountId = (process.env.WHATSAPP_BUSINESS_ACCOUNT_ID || '').trim();
  const verifyToken = (process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || '').trim();
  const appSecret = (process.env.WHATSAPP_APP_SECRET || '').trim();
  const graphVersionRaw = (process.env.WHATSAPP_GRAPH_VERSION || 'v21.0').trim();
  const graphVersion = /^v\d+\.\d+$/.test(graphVersionRaw) ? graphVersionRaw : 'v21.0';

  const missingVars: string[] = [];
  if (!accessToken) missingVars.push('WHATSAPP_ACCESS_TOKEN');
  if (!phoneNumberId) missingVars.push('WHATSAPP_PHONE_NUMBER_ID');
  if (!businessAccountId) missingVars.push('WHATSAPP_BUSINESS_ACCOUNT_ID');
  if (!verifyToken) missingVars.push('WHATSAPP_WEBHOOK_VERIFY_TOKEN');
  if (!appSecret) missingVars.push('WHATSAPP_APP_SECRET');

  return {
    accessToken,
    phoneNumberId,
    businessAccountId,
    verifyToken,
    appSecret,
    graphVersion,
    missingVars,
    configured: Boolean(accessToken && phoneNumberId),
  };
}

export function normalizeWaPhone(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const digits = String(raw).replace(/\D+/g, '');
  if (!digits) return null;
  if (digits.length === 10 && /^[6-9]/.test(digits)) {
    return `91${digits}`;
  }
  if (digits.length === 11 && digits.startsWith('0') && /^[6-9]/.test(digits.slice(1))) {
    return `91${digits.slice(1)}`;
  }
  if (digits.length >= 8 && digits.length <= 15) {
    return digits;
  }
  return null;
}

export function isOptOutMessage(text: string): boolean {
  const cleaned = String(text || '').trim().toLowerCase().replace(/[.!,?]+$/g, '');
  if (!cleaned) return false;
  if (OPT_OUT_ENGLISH_KEYWORDS.some((kw) => cleaned === kw || cleaned.startsWith(`${kw} `))) {
    return true;
  }
  const rawTrimmed = String(text || '').trim().replace(/[.!,?]+$/g, '');
  if (OPT_OUT_MALAYALAM_KEYWORDS.some((kw) => rawTrimmed === kw || rawTrimmed.includes(kw))) {
    return true;
  }
  return false;
}

export function verifyMetaWebhookSignature(
  rawBody: string | Buffer,
  signatureHeader: string,
  appSecret: string
): boolean {
  if (!rawBody || !signatureHeader || !appSecret) return false;
  const prefix = 'sha256=';
  if (!signatureHeader.startsWith(prefix)) return false;
  const received = signatureHeader.slice(prefix.length).trim();
  if (!/^[a-f0-9]{64}$/i.test(received)) return false;
  const hmac = crypto.createHmac('sha256', appSecret);
  if (Buffer.isBuffer(rawBody)) {
    hmac.update(rawBody);
  } else {
    hmac.update(rawBody, 'utf8');
  }
  const expected = hmac.digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(received, 'hex'));
  } catch {
    return false;
  }
}

export interface WaWebhookDiagnosticEvent {
  at: number;
  method: 'GET' | 'POST';
  status: number;
  reason: string;
  detail?: string;
}

const recentWebhookEvents: WaWebhookDiagnosticEvent[] = [];

export function recordWebhookDiagnostic(event: Omit<WaWebhookDiagnosticEvent, 'at'>) {
  recentWebhookEvents.unshift({ at: Date.now(), ...event });
  if (recentWebhookEvents.length > 20) {
    recentWebhookEvents.length = 20;
  }
}

export function getRecentWebhookDiagnostics(): WaWebhookDiagnosticEvent[] {
  return recentWebhookEvents.slice(0, 20);
}

export async function getWabaSubscribedApps(): Promise<{
  ok: boolean;
  subscribed?: boolean;
  apps?: Array<{ id: string; name: string }>;
  error?: string;
}> {
  const cfg = getWhatsAppEnvConfig();
  if (!cfg.accessToken || !cfg.businessAccountId) {
    return { ok: false, error: 'Missing WHATSAPP_ACCESS_TOKEN or WHATSAPP_BUSINESS_ACCOUNT_ID.' };
  }
  try {
    const url = `https://graph.facebook.com/${cfg.graphVersion}/${encodeURIComponent(cfg.businessAccountId)}/subscribed_apps`;
    const resp = await fetch(url, { headers: { Authorization: `Bearer ${cfg.accessToken}` } });
    const data: any = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return { ok: false, error: data?.error?.message || `HTTP ${resp.status}` };
    }
    const rawList = Array.isArray(data?.data) ? data.data : [];
    const apps = rawList.map((a: any) => ({
      id: String(a?.whatsapp_business_api_data?.id || a?.id || ''),
      name: String(a?.whatsapp_business_api_data?.name || a?.name || 'App'),
    }));
    return { ok: true, subscribed: apps.length > 0, apps };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Failed to check subscribed apps' };
  }
}

export async function subscribeAppToWaba(): Promise<{ ok: boolean; error?: string }> {
  const cfg = getWhatsAppEnvConfig();
  if (!cfg.accessToken || !cfg.businessAccountId) {
    return { ok: false, error: 'Missing WHATSAPP_ACCESS_TOKEN or WHATSAPP_BUSINESS_ACCOUNT_ID.' };
  }
  try {
    const url = `https://graph.facebook.com/${cfg.graphVersion}/${encodeURIComponent(cfg.businessAccountId)}/subscribed_apps`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.accessToken}` },
    });
    const data: any = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.success) {
      return { ok: false, error: data?.error?.message || `Failed to subscribe app (HTTP ${resp.status})` };
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Failed to subscribe app' };
  }
}

export function extractTemplateVariableCount(bodyText: string): number {
  const matches = String(bodyText || '').match(/\{\{\s*(\d+)\s*\}\}/g);
  if (!matches) return 0;
  let maxIndex = 0;
  for (const m of matches) {
    const n = Number(m.replace(/\D+/g, ''));
    if (Number.isFinite(n) && n > maxIndex) maxIndex = n;
  }
  return maxIndex;
}

function sanitizeTemplateKey(name: string, language: string): string {
  return `${name}__${language}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 150);
}

function sanitizeReceiptId(wamid: string): string {
  return `wmr_${crypto.createHash('sha256').update(String(wamid)).digest('hex').slice(0, 32)}`;
}

function sanitizeTemplateParam(value: unknown): string {
  const s = String(value ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return s.slice(0, 1024) || '-';
}

export async function getWhatsAppStatus() {
  const cfg = getWhatsAppEnvConfig();
  const maskedPhoneId = cfg.phoneNumberId
    ? `${cfg.phoneNumberId.slice(0, 3)}••••${cfg.phoneNumberId.slice(-3)}`
    : '';
  const base = {
    configured: cfg.configured,
    wabaConfigured: Boolean(cfg.businessAccountId),
    webhookConfigured: Boolean(cfg.verifyToken && cfg.appSecret),
    missingVars: cfg.missingVars,
    graphVersion: cfg.graphVersion,
    phoneNumberIdMasked: maskedPhoneId,
    sampleTemplates: getSampleTemplates(),
    rates: {
      marketingInr: INDIA_MARKETING_RATE_INR,
      gstRate: INDIA_GST_RATE,
      effectivePerMessageInr: Number((INDIA_MARKETING_RATE_INR * (1 + INDIA_GST_RATE)).toFixed(4)),
    },
  };

  if (!cfg.configured) {
    return {
      ...base,
      connected: false,
      verifiedName: '',
      displayPhoneNumber: '',
      qualityRating: '',
      messagingLimitTier: '',
    };
  }

  try {
    const url = `https://graph.facebook.com/${cfg.graphVersion}/${encodeURIComponent(cfg.phoneNumberId)}?fields=display_phone_number,verified_name,quality_rating,messaging_limit_tier`;
    const resp = await fetch(url, {
      headers: { Authorization: `Bearer ${cfg.accessToken}` },
    });
    const data: any = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return {
        ...base,
        connected: false,
        error: data?.error?.message || `Meta API HTTP ${resp.status}`,
      };
    }
    return {
      ...base,
      connected: true,
      verifiedName: String(data?.verified_name || ''),
      displayPhoneNumber: String(data?.display_phone_number || ''),
      qualityRating: String(data?.quality_rating || ''),
      messagingLimitTier: String(data?.messaging_limit_tier || ''),
    };
  } catch (err: any) {
    return {
      ...base,
      connected: false,
      error: err?.message || 'Unable to reach Meta Graph API',
    };
  }
}

export async function syncTemplatesFromMeta(): Promise<{
  success: boolean;
  templates?: WaTemplateSummary[];
  error?: string;
}> {
  const cfg = getWhatsAppEnvConfig();
  if (!cfg.accessToken || !cfg.businessAccountId) {
    return {
      success: false,
      error: 'Missing WHATSAPP_ACCESS_TOKEN or WHATSAPP_BUSINESS_ACCOUNT_ID on the server.',
    };
  }

  try {
    const url = `https://graph.facebook.com/${cfg.graphVersion}/${encodeURIComponent(cfg.businessAccountId)}/message_templates?fields=name,language,category,status,quality_score,components&limit=100`;
    const resp = await fetch(url, {
      headers: { Authorization: `Bearer ${cfg.accessToken}` },
    });
    const data: any = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return {
        success: false,
        error: data?.error?.message || `Meta template sync failed (HTTP ${resp.status})`,
      };
    }

    const rawList = Array.isArray(data?.data) ? data.data : [];
    const now = Date.now();
    const templates: WaTemplateSummary[] = rawList.map((tpl: any) => {
      const comps = Array.isArray(tpl?.components) ? tpl.components : [];
      const headerComp = comps.find((c: any) => String(c?.type || '').toUpperCase() === 'HEADER');
      const bodyComp = comps.find((c: any) => String(c?.type || '').toUpperCase() === 'BODY');
      const footerComp = comps.find((c: any) => String(c?.type || '').toUpperCase() === 'FOOTER');
      const buttonsComp = comps.find((c: any) => String(c?.type || '').toUpperCase() === 'BUTTONS');
      const bodyText = String(bodyComp?.text || '').slice(0, 2000);
      const rawButtons = Array.isArray(buttonsComp?.buttons) ? buttonsComp.buttons : [];
      const name = String(tpl?.name || '').slice(0, 160);
      const language = String(tpl?.language || 'en').slice(0, 20);
      return {
        key: sanitizeTemplateKey(name, language),
        name,
        language,
        category: String(tpl?.category || 'MARKETING').slice(0, 40),
        status: String(tpl?.status || 'UNKNOWN').slice(0, 40),
        qualityScore: String(tpl?.quality_score?.score || '').slice(0, 40),
        bodyText,
        footerText: String(footerComp?.text || '').slice(0, 200),
        headerFormat: String(headerComp?.format || 'NONE').slice(0, 40),
        variableCount: extractTemplateVariableCount(bodyText),
        buttons: rawButtons.slice(0, 10).map((b: any) => ({
          type: String(b?.type || 'QUICK_REPLY').slice(0, 30),
          text: String(b?.text || '').slice(0, 60),
        })),
        syncedAt: now,
      };
    });

    return { success: true, templates };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Network error while syncing templates from Meta.',
    };
  }
}

export async function sendWhatsAppTemplateMessage(params: {
  to: string;
  templateName: string;
  templateLanguage: string;
  bodyParams?: string[];
  headerMediaUrl?: string;
  headerFormat?: string;
}): Promise<{
  ok: boolean;
  wamid?: string;
  errorCode?: string;
  errorMessage?: string;
  fatal?: boolean;
  retryable?: boolean;
}> {
  const cfg = getWhatsAppEnvConfig();
  if (!cfg.configured) {
    return {
      ok: false,
      errorCode: 'NOT_CONFIGURED',
      errorMessage: 'WhatsApp Cloud API credentials are not configured on the server.',
      fatal: true,
    };
  }

  const normalizedTo = normalizeWaPhone(params.to);
  if (!normalizedTo) {
    return {
      ok: false,
      errorCode: 'INVALID_PHONE',
      errorMessage: 'Invalid recipient phone number.',
      fatal: false,
    };
  }

  const components: any[] = [];
  const headerFmt = String(params.headerFormat || 'NONE').toUpperCase();
  const rawHeaderMedia = String(params.headerMediaUrl || '').trim();
  if (rawHeaderMedia) {
    const isMetaId = rawHeaderMedia.startsWith('meta:');
    const mediaRef = isMetaId
      ? { id: rawHeaderMedia.slice(5).trim() }
      : /^https:\/\//i.test(rawHeaderMedia)
      ? { link: rawHeaderMedia }
      : null;

    if (mediaRef && (!isMetaId || mediaRef.id)) {
      if (headerFmt === 'IMAGE') {
        components.push({
          type: 'header',
          parameters: [{ type: 'image', image: mediaRef }],
        });
      } else if (headerFmt === 'DOCUMENT') {
        components.push({
          type: 'header',
          parameters: [{ type: 'document', document: mediaRef }],
        });
      } else if (headerFmt === 'VIDEO') {
        components.push({
          type: 'header',
          parameters: [{ type: 'video', video: mediaRef }],
        });
      }
    }
  }

  const bodyParams = Array.isArray(params.bodyParams) ? params.bodyParams : [];
  if (bodyParams.length > 0) {
    components.push({
      type: 'body',
      parameters: bodyParams.map((p) => ({
        type: 'text',
        text: sanitizeTemplateParam(p),
      })),
    });
  }

  const payload: any = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: normalizedTo,
    type: 'template',
    template: {
      name: params.templateName,
      language: { code: params.templateLanguage || 'en' },
      ...(components.length > 0 ? { components } : {}),
    },
  };

  try {
    const url = `https://graph.facebook.com/${cfg.graphVersion}/${encodeURIComponent(cfg.phoneNumberId)}/messages`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    const data: any = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const code = String(data?.error?.code || resp.status);
      const message = String(
        data?.error?.error_data?.details || data?.error?.message || `Meta API HTTP ${resp.status}`
      ).slice(0, 380);
      return {
        ok: false,
        errorCode: code,
        errorMessage: message,
        fatal: FATAL_META_ERROR_CODES.has(code) || resp.status === 401 || resp.status === 403,
        retryable: RETRYABLE_META_ERROR_CODES.has(code) || resp.status === 429 || resp.status >= 500,
      };
    }

    const wamid = String(data?.messages?.[0]?.id || '');
    return { ok: true, wamid };
  } catch (err: any) {
    return {
      ok: false,
      errorCode: 'NETWORK_ERROR',
      errorMessage: String(err?.message || 'Network error calling Meta API').slice(0, 380),
      retryable: true,
    };
  }
}

async function runQueryFirestoreCollection(
  fs: WaFirestoreHelpers,
  collectionPath: string,
  authToken?: string,
  limitCount: number = 1000
): Promise<Array<{ id: string; data: any }>> {
  const parts = collectionPath.split('/').filter(Boolean);
  if (parts.length === 0) return [];
  const collectionId = parts[parts.length - 1];
  const parentParts = parts.slice(0, -1).map((s) => encodeURIComponent(s));
  const parentSuffix = parentParts.length > 0 ? `/${parentParts.join('/')}` : '';
  const url = `https://firestore.googleapis.com/v1/projects/${fs.projectId}/databases/${fs.databaseId}/documents${parentSuffix}:runQuery?key=${fs.apiKey}`;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (authToken) headers['Authorization'] = `Bearer ${authToken}`;

  const resp = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId }],
        limit: Math.max(1, Math.min(10000, limitCount)),
      },
    }),
  });
  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    const authNote = authToken ? '' : ' [no Bearer token sent]';
    throw new Error(
      `Firestore runQuery error on ${collectionPath} (HTTP ${resp.status})${authNote}: ${errText.slice(0, 220)}`
    );
  }
  const rows: any = await resp.json().catch(() => []);
  const results: Array<{ id: string; data: any }> = [];
  if (Array.isArray(rows)) {
    for (const row of rows) {
      const docObj = row?.document;
      if (!docObj?.name) continue;
      const id = String(docObj.name).split('/').pop() || '';
      const decoded = fs.decodeDoc(docObj);
      if (id && decoded) results.push({ id, data: decoded });
    }
  }
  return results;
}

async function listFirestoreCollection(
  fs: WaFirestoreHelpers,
  collectionPath: string,
  authToken?: string,
  pageSize: number = 300,
  throwOnError: boolean = false
): Promise<Array<{ id: string; data: any }>> {
  const safePageSize = Math.max(1, Math.min(300, pageSize));
  const results: Array<{ id: string; data: any }> = [];
  let pageToken = '';
  const safeCollectionPath = collectionPath
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  for (let i = 0; i < 40; i++) {
    const tokenParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
    const url = `https://firestore.googleapis.com/v1/projects/${fs.projectId}/databases/${fs.databaseId}/documents/${safeCollectionPath}?pageSize=${safePageSize}${tokenParam}&key=${fs.apiKey}`;
    const headers: Record<string, string> = {};
    if (authToken) headers['Authorization'] = `Bearer ${authToken}`;
    const resp = await fetch(url, { headers });
    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      // On first page HTTP 400/403, try structured runQuery fallback before failing
      if (i === 0 && (resp.status === 400 || resp.status === 403)) {
        try {
          return await runQueryFirestoreCollection(fs, collectionPath, authToken, 10000);
        } catch (rqErr: any) {
          console.error('[WA FIRESTORE] runQuery fallback error:', rqErr?.message || rqErr);
        }
      }
      const authNote = authToken ? '' : ' [no Bearer token sent]';
      const msg = `Firestore list error on ${collectionPath} (HTTP ${resp.status})${authNote}: ${errText.slice(0, 220)}`;
      console.error(`[WA FIRESTORE] ${msg}`);
      if (throwOnError) {
        throw new Error(msg);
      }
      break;
    }
    const json: any = await resp.json().catch(() => ({}));
    const docs = Array.isArray(json?.documents) ? json.documents : [];
    for (const d of docs) {
      const id = String(d?.name || '').split('/').pop() || '';
      const decoded = fs.decodeDoc(d);
      if (id && decoded) results.push({ id, data: decoded });
    }
    if (!json?.nextPageToken) break;
    pageToken = String(json.nextPageToken);
  }
  return results;
}

function resolveWaTemplatePreviewText(bodyText: string, bodyParams: string[]): string {
  if (!bodyText) return '';
  return bodyText.replace(/\{\{(\d+)\}\}/g, (_match, numStr) => {
    const idx = Number(numStr) - 1;
    return idx >= 0 && idx < bodyParams.length ? String(bodyParams[idx] ?? '') : '';
  });
}

const serverOptOutCache = new Set<string>();
const activeCampaignState = new Map<string, { paused: boolean; cancelled: boolean; running: boolean }>();

export function recordServerOptOutInMemory(phone: string) {
  const norm = normalizeWaPhone(phone);
  if (norm) serverOptOutCache.add(norm);
}

export function controlCampaignWorker(campaignId: string, action: 'pause' | 'cancel') {
  const st = activeCampaignState.get(campaignId);
  if (!st) return false;
  if (action === 'pause') st.paused = true;
  if (action === 'cancel') st.cancelled = true;
  return true;
}

export function isCampaignWorkerRunning(campaignId: string): boolean {
  return Boolean(activeCampaignState.get(campaignId)?.running);
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function computeCountsFromRecipients(rows: Array<{ data: any }>): WaCampaignCounts {
  const counts: WaCampaignCounts = {
    total: rows.length,
    queued: 0,
    processing: 0,
    sent: 0,
    delivered: 0,
    read: 0,
    failed: 0,
    skipped: 0,
  };
  for (const row of rows) {
    const st = String(row.data?.status || 'queued') as keyof WaCampaignCounts;
    if (st in counts && st !== 'total') counts[st]++;
  }
  return counts;
}

export async function runCampaignWorker(params: {
  fs: WaFirestoreHelpers;
  campaignId: string;
  authToken?: string;
}): Promise<{ started: boolean; reason?: string; error?: string; totalRecipients?: number; queuedCount?: number }> {
  const { fs, campaignId, authToken } = params;
  const existing = activeCampaignState.get(campaignId);
  if (existing?.running) return { started: false, reason: 'already_running' };

  const recipientPath = `wa_campaigns/${campaignId}/recipients`;

  // Pre-flight load BEFORE returning HTTP response so errors surface immediately instead of silent 0-lead completion
  let campaign: any;
  let cachedTpl: any;
  let allRecipients: Array<{ id: string; data: any }>;
  try {
    campaign = await fs.getDoc('wa_campaigns', campaignId, authToken);
    if (!campaign) {
      return { started: false, reason: 'not_found', error: 'Campaign document not found in Firestore.' };
    }
    const templateKey = sanitizeTemplateKey(
      String(campaign.templateName || ''),
      String(campaign.templateLanguage || 'en')
    );
    cachedTpl = await fs.getDoc('wa_templates_cache', templateKey, authToken);
    allRecipients = await listFirestoreCollection(fs, recipientPath, authToken, 300, true);
  } catch (err: any) {
    const errMsg = String(err?.message || 'Failed to read campaign recipients from Firestore.').slice(0, 480);
    console.error('[WA WORKER] Pre-flight error:', errMsg);
    await fs
      .updateDoc(
        'wa_campaigns',
        campaignId,
        { status: 'halted_error', lastError: errMsg, updatedAt: Date.now() },
        authToken
      )
      .catch(() => {});
    return { started: false, reason: 'load_error', error: errMsg };
  }

  if (allRecipients.length === 0) {
    const prevTotal = Number(campaign?.counts?.total || 0);
    const errMsg =
      prevTotal > 0
        ? `Could not load ${prevTotal} recipient record(s) from Firestore. Verify auth permissions and retry.`
        : 'No recipients were saved in this campaign.';
    await fs
      .updateDoc(
        'wa_campaigns',
        campaignId,
        { status: 'halted_error', lastError: errMsg, updatedAt: Date.now() },
        authToken
      )
      .catch(() => {});
    return { started: false, reason: 'no_recipients', error: errMsg, totalRecipients: 0 };
  }

  const initialCounts = computeCountsFromRecipients(allRecipients);
  if (initialCounts.queued === 0) {
    await fs
      .updateDoc(
        'wa_campaigns',
        campaignId,
        { status: 'completed', counts: initialCounts, lastError: '', updatedAt: Date.now() },
        authToken
      )
      .catch(() => {});
    return {
      started: false,
      reason: 'nothing_queued',
      totalRecipients: initialCounts.total,
      queuedCount: 0,
    };
  }

  const state = { paused: false, cancelled: false, running: true };
  activeCampaignState.set(campaignId, state);

  // Fire and forget loop so the HTTP response returns immediately after pre-flight succeeds
  (async () => {
    try {
      const campaignName = String(campaign.name || 'Campaign').slice(0, 140);
      const templateName = String(campaign.templateName || '');
      const templateLanguage = String(campaign.templateLanguage || 'en');
      const headerMediaUrl = String(campaign.headerMediaUrl || '');
      const sendIntervalMs = Math.max(800, Math.min(30000, Number(campaign.sendIntervalMs) || 1500));
      const dailyCap = Math.max(1, Math.min(100000, Number(campaign.dailyCap) || 250));
      const headerFormat = String(cachedTpl?.headerFormat || 'NONE');
      const tplBodyText = String(cachedTpl?.bodyText || '');

      // Load fresh global opt-out suppression list before sending (non-fatal if empty)
      try {
        const optOuts = await listFirestoreCollection(fs, 'wa_opt_outs', authToken, 300, false);
        for (const o of optOuts) {
          const p = normalizeWaPhone(o.id);
          if (p) serverOptOutCache.add(p);
        }
      } catch {
        // Keep existing cache
      }

      const counts = initialCounts;
      let sentThisRun = counts.sent + counts.delivered + counts.read;
      await fs.updateDoc(
        'wa_campaigns',
        campaignId,
        { status: 'running', lastError: '', counts, updatedAt: Date.now() },
        authToken
      );

      for (const rec of allRecipients) {
        if (state.cancelled) {
          await fs.updateDoc(
            'wa_campaigns',
            campaignId,
            { status: 'cancelled', counts, updatedAt: Date.now() },
            authToken
          );
          return;
        }
        if (state.paused) {
          await fs.updateDoc(
            'wa_campaigns',
            campaignId,
            { status: 'paused', counts, updatedAt: Date.now() },
            authToken
          );
          return;
        }

        const rData = rec.data || {};
        if (rData.status !== 'queued') continue;

        const phone = normalizeWaPhone(rData.phone || rec.id);
        if (!phone || serverOptOutCache.has(phone)) {
          counts.queued = Math.max(0, counts.queued - 1);
          counts.skipped++;
          await fs.updateDoc(
            recipientPath,
            rec.id,
            {
              status: 'skipped',
              errorCode: !phone ? 'INVALID_PHONE' : 'OPTED_OUT',
              errorMessage: !phone ? 'Invalid phone number' : 'Suppressed via STOP / opt-out list',
              updatedAt: Date.now(),
            },
            authToken
          );
          await fs.updateDoc('wa_campaigns', campaignId, { counts, updatedAt: Date.now() }, authToken);
          continue;
        }

        if (sentThisRun >= dailyCap) {
          await fs.updateDoc(
            'wa_campaigns',
            campaignId,
            {
              status: 'paused',
              lastError: `Paused automatically: reached daily safety cap (${dailyCap}). Resume tomorrow or raise cap after tier upgrade.`,
              counts,
              updatedAt: Date.now(),
            },
            authToken
          );
          return;
        }

        const bodyParams = Array.isArray(rData.resolvedParams)
          ? rData.resolvedParams.map((p: any) => String(p ?? ''))
          : [];

        let attempt = Number(rData.attempts || 0);
        let sendResult: Awaited<ReturnType<typeof sendWhatsAppTemplateMessage>> = {
          ok: false,
          errorMessage: 'Not attempted',
        };

        for (let tryIdx = 0; tryIdx < 2; tryIdx++) {
          attempt++;
          sendResult = await sendWhatsAppTemplateMessage({
            to: phone,
            templateName,
            templateLanguage,
            bodyParams,
            headerMediaUrl,
            headerFormat,
          });
          if (sendResult.ok || !sendResult.retryable || tryIdx === 1) break;
          await sleep(2500 * (tryIdx + 1));
        }

        counts.queued = Math.max(0, counts.queued - 1);
        const now = Date.now();
        if (sendResult.ok) {
          counts.sent++;
          sentThisRun++;
          await fs.updateDoc(
            recipientPath,
            rec.id,
            {
              status: 'sent',
              wamid: sendResult.wamid || '',
              errorCode: '',
              errorMessage: '',
              attempts: attempt,
              updatedAt: now,
            },
            authToken
          );

          // Mirror sent campaign template into WhatsApp Inbox (with 1 retry so threads are never silently dropped)
          try {
            const msgId = sanitizeWaMessageId(
              sendResult.wamid || `camp_${now}_${Math.random().toString(36).slice(2, 7)}`
            );
            const resolvedPreview = resolveWaTemplatePreviewText(tplBodyText, bodyParams);
            const bodyStr = (resolvedPreview || `Template: ${templateName}`).slice(0, 4096);
            const convFields = {
              phone,
              ...(rData.name ? { contactName: String(rData.name).slice(0, 160) } : {}),
              ...(rData.shopName ? { shopName: String(rData.shopName).slice(0, 160) } : {}),
              ...(rData.city ? { city: String(rData.city).slice(0, 120) } : {}),
              status: 'open',
              archived: false,
              unreadCount: 0,
              lastMessageText: bodyStr.slice(0, 480),
              lastMessageType: 'template',
              lastMessageDirection: 'out',
              lastMessageStatus: 'sent',
              lastMessageAt: now,
              updatedAt: now,
            };
            const msgFields = {
              id: msgId,
              phone,
              ...(sendResult.wamid ? { wamid: sendResult.wamid.slice(0, 200) } : {}),
              direction: 'out',
              type: 'template',
              body: bodyStr,
              templateName: templateName.slice(0, 160),
              templateLanguage: templateLanguage.slice(0, 20),
              status: 'sent',
              sentBy: `Campaign: ${campaignName}`.slice(0, 200),
              timestamp: now,
            };
            for (let mTry = 0; mTry < 2; mTry++) {
              const convOk = await upsertConversationWithIncrement({
                fs,
                phone,
                authToken,
                fields: convFields,
              });
              if (convOk) {
                const msgSaved = await fs.updateDoc(
                  `wa_conversations/${phone}/messages`,
                  msgId,
                  msgFields,
                  authToken
                );
                if (msgSaved !== false) break;
              }
              if (mTry === 0) await sleep(350);
            }
          } catch (inboxErr: any) {
            console.warn('[WA WORKER] Inbox mirror warning:', inboxErr?.message || inboxErr);
          }
        } else {
          counts.failed++;
          await fs.updateDoc(
            recipientPath,
            rec.id,
            {
              status: 'failed',
              errorCode: sendResult.errorCode || '',
              errorMessage: sendResult.errorMessage || 'Failed to send via Meta API',
              attempts: attempt,
              updatedAt: now,
            },
            authToken
          );
          if (sendResult.fatal) {
            await fs.updateDoc(
              'wa_campaigns',
              campaignId,
              {
                status: 'halted_error',
                lastError: `Campaign stopped safely (${sendResult.errorCode}): ${sendResult.errorMessage}`,
                counts,
                updatedAt: now,
              },
              authToken
            );
            return;
          }
        }

        await fs.updateDoc('wa_campaigns', campaignId, { counts, updatedAt: Date.now() }, authToken);

        // Check mid-wait pause/cancel quickly
        const steps = Math.max(1, Math.ceil(sendIntervalMs / 250));
        const chunkMs = sendIntervalMs / steps;
        for (let s = 0; s < steps; s++) {
          if (state.paused || state.cancelled) break;
          await sleep(chunkMs);
        }
      }

      const finalStatus = state.cancelled ? 'cancelled' : state.paused ? 'paused' : 'completed';
      await fs.updateDoc(
        'wa_campaigns',
        campaignId,
        { status: finalStatus, counts, updatedAt: Date.now() },
        authToken
      );
    } catch (err: any) {
      console.error('[WA WORKER] Campaign error:', err?.message || err);
      await fs
        .updateDoc(
          'wa_campaigns',
          campaignId,
          {
            status: 'halted_error',
            lastError: String(err?.message || 'Unexpected worker failure').slice(0, 480),
            updatedAt: Date.now(),
          },
          authToken
        )
        .catch(() => {});
    } finally {
      activeCampaignState.delete(campaignId);
    }
  })();

  return {
    started: true,
    totalRecipients: initialCounts.total,
    queuedCount: initialCounts.queued,
  };
}

const STATUS_RANK: Record<string, number> = {
  queued: 0,
  processing: 1,
  sent: 2,
  delivered: 3,
  read: 4,
  failed: 5,
  skipped: 6,
};

export async function reconcileCampaignReceipts(params: {
  fs: WaFirestoreHelpers;
  campaignId: string;
  authToken?: string;
}): Promise<{ updated: number; counts: WaCampaignCounts; totalRecipients: number; restoredQueued: boolean }> {
  const { fs, campaignId, authToken } = params;
  const recipientPath = `wa_campaigns/${campaignId}/recipients`;
  const [campaign, recipients, receipts] = await Promise.all([
    fs.getDoc('wa_campaigns', campaignId, authToken),
    listFirestoreCollection(fs, recipientPath, authToken, 300, true),
    listFirestoreCollection(fs, 'wa_message_receipts', authToken, 300, false),
  ]);

  if (recipients.length === 0 && Number(campaign?.counts?.total || 0) > 0) {
    throw new Error('Could not read recipients from Firestore. Existing campaign counts were preserved.');
  }

  const receiptByWamid = new Map<string, any>();
  for (const r of receipts) {
    const w = String(r.data?.wamid || '');
    if (w) receiptByWamid.set(w, r.data);
  }

  let updated = 0;
  for (const rec of recipients) {
    const wamid = String(rec.data?.wamid || '');
    if (!wamid) continue;
    const rcpt = receiptByWamid.get(wamid);
    if (!rcpt) continue;
    const currentStatus = String(rec.data?.status || 'queued');
    const nextStatus = String(rcpt.status || '');
    if (!nextStatus || currentStatus === nextStatus) continue;
    // Allow failed override or strictly forward status progression
    const canAdvance =
      nextStatus === 'failed' || (STATUS_RANK[nextStatus] ?? 0) > (STATUS_RANK[currentStatus] ?? 0);
    if (!canAdvance) continue;

    rec.data.status = nextStatus;
    updated++;
    await fs.updateDoc(
      recipientPath,
      rec.id,
      {
        status: nextStatus,
        errorCode: String(rcpt.errorCode || ''),
        errorMessage: String(rcpt.errorMessage || ''),
        updatedAt: Date.now(),
      },
      authToken
    );

    const recPhone = normalizeWaPhone(rec.data?.phone || rec.id);
    if (recPhone) {
      const msgId = sanitizeWaMessageId(wamid);
      await fs
        .updateDoc(
          `wa_conversations/${recPhone}/messages`,
          msgId,
          {
            status: nextStatus,
            ...(rcpt.errorCode ? { errorCode: String(rcpt.errorCode).slice(0, 40) } : {}),
            ...(rcpt.errorMessage ? { errorMessage: String(rcpt.errorMessage).slice(0, 400) } : {}),
          },
          authToken
        )
        .catch(() => {});
      await fs
        .updateDoc(
          'wa_conversations',
          recPhone,
          { lastMessageStatus: nextStatus, updatedAt: Date.now() },
          authToken
        )
        .catch(() => {});
    }
  }

  const counts = computeCountsFromRecipients(recipients);
  const workerRunning = isCampaignWorkerRunning(campaignId);
  const restoredQueued =
    !workerRunning &&
    counts.queued > 0 &&
    (campaign?.status === 'completed' || campaign?.status === 'halted_error');

  await fs.updateDoc(
    'wa_campaigns',
    campaignId,
    {
      counts,
      ...(restoredQueued ? { status: 'queued', lastError: '' } : {}),
      updatedAt: Date.now(),
    },
    authToken
  );

  return { updated, counts, totalRecipients: recipients.length, restoredQueued };
}

export async function sendSingleCampaignRecipient(params: {
  fs: WaFirestoreHelpers;
  campaignId: string;
  campaignName?: string;
  phone: string;
  name?: string;
  shopName?: string;
  city?: string;
  templateName: string;
  templateLanguage: string;
  headerFormat?: string;
  headerMediaUrl?: string;
  bodyText?: string;
  bodyParams?: string[];
  authToken?: string;
}): Promise<{
  status: 'sent' | 'failed' | 'skipped';
  wamid?: string;
  errorCode?: string;
  errorMessage?: string;
  fatal?: boolean;
  previewBody?: string;
  inboxSaved?: boolean;
  inboxError?: string;
}> {
  const { fs, campaignId, authToken } = params;
  const phone = normalizeWaPhone(params.phone);
  if (!phone) {
    return { status: 'skipped', errorCode: 'INVALID_PHONE', errorMessage: 'Invalid phone number' };
  }

  // Enforce global STOP opt-out suppression via memory cache + single-doc lookup
  if (serverOptOutCache.has(phone)) {
    return {
      status: 'skipped',
      errorCode: 'OPTED_OUT',
      errorMessage: 'Suppressed via STOP / opt-out list',
    };
  }
  try {
    const optOutDoc = await fs.getDoc('wa_opt_outs', phone, authToken);
    if (optOutDoc) {
      serverOptOutCache.add(phone);
      return {
        status: 'skipped',
        errorCode: 'OPTED_OUT',
        errorMessage: 'Suppressed via STOP / opt-out list',
      };
    }
  } catch {
    // Non-fatal if doc doesn't exist
  }

  const templateName = String(params.templateName || '').trim();
  const templateLanguage = String(params.templateLanguage || 'en').trim();
  const bodyParams = Array.isArray(params.bodyParams)
    ? params.bodyParams.map((p) => String(p ?? ''))
    : [];

  let headerFormat = String(params.headerFormat || 'NONE').toUpperCase();
  let tplBodyText = String(params.bodyText || '');
  if (!tplBodyText || headerFormat === 'NONE') {
    const templateKey = sanitizeTemplateKey(templateName, templateLanguage);
    const cachedTpl = await fs.getDoc('wa_templates_cache', templateKey, authToken).catch(() => null);
    if (cachedTpl) {
      if (!tplBodyText) tplBodyText = String(cachedTpl.bodyText || '');
      if (headerFormat === 'NONE' && cachedTpl.headerFormat) {
        headerFormat = String(cachedTpl.headerFormat).toUpperCase();
      }
    }
  }

  let sendResult: Awaited<ReturnType<typeof sendWhatsAppTemplateMessage>> = {
    ok: false,
    errorMessage: 'Not attempted',
  };
  for (let tryIdx = 0; tryIdx < 2; tryIdx++) {
    sendResult = await sendWhatsAppTemplateMessage({
      to: phone,
      templateName,
      templateLanguage,
      bodyParams,
      headerMediaUrl: String(params.headerMediaUrl || '').trim(),
      headerFormat,
    });
    if (sendResult.ok || !sendResult.retryable || tryIdx === 1) break;
    await sleep(1500);
  }

  const now = Date.now();
  if (!sendResult.ok) {
    return {
      status: 'failed',
      errorCode: sendResult.errorCode || '',
      errorMessage: sendResult.errorMessage || 'Failed to send via Meta API',
      fatal: Boolean(sendResult.fatal),
    };
  }

  const resolvedPreview = resolveWaTemplatePreviewText(tplBodyText, bodyParams);
  const bodyStr = (resolvedPreview || `Template: ${templateName}`).slice(0, 4096);

  // Mirror sent campaign template into WhatsApp Inbox (with 1 retry) and report inboxSaved explicitly
  let inboxSaved = false;
  let inboxError = '';
  try {
    const msgId = sanitizeWaMessageId(
      sendResult.wamid || `camp_${now}_${Math.random().toString(36).slice(2, 7)}`
    );
    const convFields = {
      phone,
      ...(params.name ? { contactName: String(params.name).slice(0, 160) } : {}),
      ...(params.shopName ? { shopName: String(params.shopName).slice(0, 160) } : {}),
      ...(params.city ? { city: String(params.city).slice(0, 120) } : {}),
      status: 'open',
      archived: false,
      unreadCount: 0,
      lastMessageText: bodyStr.slice(0, 480),
      lastMessageType: 'template',
      lastMessageDirection: 'out',
      lastMessageStatus: 'sent',
      lastMessageAt: now,
      updatedAt: now,
    };
    const msgFields = {
      id: msgId,
      phone,
      ...(sendResult.wamid ? { wamid: sendResult.wamid.slice(0, 200) } : {}),
      direction: 'out',
      type: 'template',
      body: bodyStr,
      templateName: templateName.slice(0, 160),
      templateLanguage: templateLanguage.slice(0, 20),
      status: 'sent',
      sentBy: `Campaign: ${String(params.campaignName || campaignId).slice(0, 140)}`.slice(0, 200),
      timestamp: now,
    };
    for (let mTry = 0; mTry < 2; mTry++) {
      const convOk = await upsertConversationWithIncrement({
        fs,
        phone,
        authToken,
        fields: convFields,
      });
      if (convOk) {
        const msgOk = await fs.updateDoc(
          `wa_conversations/${phone}/messages`,
          msgId,
          msgFields,
          authToken
        );
        if (msgOk !== false) {
          inboxSaved = true;
          break;
        }
        inboxError = 'Could not save message entry to WhatsApp Inbox.';
      } else {
        inboxError = 'Could not save conversation entry to WhatsApp Inbox.';
      }
      if (mTry === 0) await sleep(350);
    }
  } catch (inboxErr: any) {
    inboxError = String(inboxErr?.message || inboxErr).slice(0, 240);
    console.warn('[WA SEND ONE] Inbox mirror warning:', inboxError);
  }

  return {
    status: 'sent',
    wamid: sendResult.wamid || '',
    previewBody: bodyStr,
    inboxSaved,
    ...(inboxError ? { inboxError } : {}),
  };
}

export interface WaEnquiryRule {
  id: string;
  label: string;
  keywords: string[];
  reply: string;
  enabled: boolean;
}

export type WaPartnerStep =
  | 'awaiting_details'
  | 'awaiting_area'
  | 'awaiting_name'
  | 'awaiting_upi'
  | 'completed';

export interface WaPartnerRecord {
  phone: string;
  name: string;
  area: string;
  upiId: string;
  partnerCode: string;
  step: WaPartnerStep;
  status: 'active' | 'paused';
  source: 'whatsapp_button' | 'whatsapp_reply' | 'admin_manual';
  notes?: string;
  createdAt: number;
  updatedAt: number;
  completedAt?: number;
  followup23hSentAt?: number;
  followup23hError?: string;
}

export interface WaAutoReplyConfig {
  greetingEnabled: boolean;
  greetingText: string;
  awayEnabled: boolean;
  awayText: string;
  hoursStart: string; // HH:mm in IST
  hoursEnd: string;   // HH:mm in IST
  partnerFlowEnabled: boolean;
  partnerVideoUrl: string;
  partnerCommissionInfo: string;
  partnerAskDetailsText: string;
  partnerSuccessTemplate: string;
  partnerFollowup23hEnabled: boolean;
  partnerFollowup23hText: string;
  partnerFollowup23hImageUrl: string;
  enquiryRepliesEnabled: boolean;
  enquiryRules: WaEnquiryRule[];
  fallbackEnquiryEnabled: boolean;
  fallbackEnquiryText: string;
  expiryReminderEnabled: boolean;
  expiryReminderText: string;
  expiryReminderTemplateName: string;
  expiryReminderTemplateLang: string;
  updatedAt: number;
}

export const PARTNER_CODE_REGEX = /^[A-Z]{2}[0-9]{3}$/;
export const UPI_ID_REGEX = /^[a-zA-Z0-9._\-]{2,128}@[a-zA-Z0-9.\-]{2,64}$/;

export function isValidPartnerCode(raw: unknown): boolean {
  return PARTNER_CODE_REGEX.test(String(raw ?? '').trim().toUpperCase());
}

export function isValidUpiId(raw: unknown): boolean {
  return UPI_ID_REGEX.test(String(raw ?? '').trim());
}

const COMMON_EMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'yahoo.in',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'icloud.com',
  'me.com',
  'protonmail.com',
  'proton.me',
  'rediffmail.com',
  'zoho.com',
  'eaziprints.com',
]);

function isLikelyPayoutUpiId(raw: unknown): boolean {
  const s = String(raw ?? '').trim().toLowerCase();
  if (!isValidUpiId(s)) return false;
  const atIdx = s.indexOf('@');
  if (atIdx < 0) return false;
  const handle = s.slice(atIdx + 1);
  if (COMMON_EMAIL_DOMAINS.has(handle)) return false;
  // Standard UPI handles (okicici, ybl, paytm, axl, ibl, sbi, etc.) usually have no dot TLD like .com/.in
  if (/\.(com|in|net|org|co\.in|io|app|ai)$/i.test(handle)) return false;
  return true;
}

function extractPayoutUpiFromReply(rawText: string): string {
  const text = String(rawText ?? '').trim();
  if (!text) return '';
  const labeled = text.match(/^(?:upi(?:\s*id)?|gpay|phonepe|paytm)\s*[:\-–]?\s*([a-zA-Z0-9._\-]{2,128}@[a-zA-Z0-9.\-]{2,64})\s*$/i);
  if (labeled && isLikelyPayoutUpiId(labeled[1])) {
    return labeled[1].trim().slice(0, 160);
  }
  const singleToken = text.replace(/\s+/g, '');
  if (isLikelyPayoutUpiId(singleToken)) {
    return singleToken.slice(0, 160);
  }
  // Short message containing a single UPI handle (e.g. "my upi is rahul@okicici")
  if (text.length <= 80) {
    const match = text.match(/[a-zA-Z0-9._\-]{2,128}@[a-zA-Z0-9.\-]{2,64}/);
    if (match && isLikelyPayoutUpiId(match[0])) {
      return match[0].trim().slice(0, 160);
    }
  }
  return '';
}

function sanitizeHttpUrl(raw: unknown, fallback = ''): string {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  if (/^https?:\/\/\S+$/i.test(s)) return s.slice(0, 500);
  return fallback;
}

export const DEFAULT_ENQUIRY_RULES: WaEnquiryRule[] = [
  {
    id: 'pricing',
    label: 'Pricing & Plans',
    keywords: ['price', 'pricing', 'plan', 'plans', 'cost', 'rate', 'fee', 'charge', 'subscription', '499', '4999', 'autopay', 'വില', 'ചാർജ്', 'പ്ലാൻ'],
    reply:
      '*EaziPrints Plans*\n\n• *Free Starter*: QR upload portal + 100+ document & ID card tools\n• *Monthly Pro*: ₹499/month (Auto-Pay enabled)\n• *Yearly Pro*: ₹4,999/year (save 2 months, Auto-Pay enabled)\n\nGet started at https://eaziprints.com\nReply *VIDEO* for the setup guide or *PARTNER* to earn commissions referring print shops.',
    enabled: true,
  },
  {
    id: 'demo_video',
    label: 'Demo & Setup Video',
    keywords: ['demo', 'video', 'setup', 'install', 'how to', 'tutorial', 'guide', 'വീഡിയോ', 'സെറ്റപ്പ്'],
    reply:
      '*Shop Setup & Demo Guide*\n\nWatch how shops register, connect their QR & auto-printer, and accept customer orders in 2 minutes:\n{{VIDEO_URL}}\n\nRegister here: https://eaziprints.com\nReply *PRICE* for plans or *SUPPORT* if you need help setting up.',
    enabled: true,
  },
  {
    id: 'auto_print',
    label: 'Auto-Print & Printers',
    keywords: ['bridge', 'auto print', 'autoprint', 'printer', 'windows', 'connect', 'software', 'download', 'പ്രിന്റർ', 'ഡൗൺലോഡ്'],
    reply:
      '*EaziPrints Auto-Print Bridge*\n\nWorks on Windows with USB or network laser/inkjet printers:\n1. Sign up & open Shop Dashboard -> Settings\n2. Download the EaziPrints Print Bridge app\n3. Pair using your Shop Code — paid orders print automatically!\n\nGuide: https://eaziprints.com\nReply *VIDEO* for setup help.',
    enabled: true,
  },
  {
    id: 'tools_features',
    label: 'Tools & Features',
    keywords: ['tool', 'tools', 'passport', 'id card', 'aadhaar', 'pdf', 'scan', 'scanner', 'crop', 'feature', 'features'],
    reply:
      '*100+ Free Print Shop Tools*\n\n• Instant ID Card & Aadhaar auto-edge scanner\n• Passport Photo Studio (4x6 / A4 sheets)\n• PDF merge, split, compress, unlock & watermark\n• QR self-service print orders with UPI payments\n\nTry free: https://eaziprints.com/tools',
    enabled: true,
  },
  {
    id: 'payout_commission',
    label: 'Settlement & Commission',
    keywords: ['settlement', 'payout', 'commission', 'withdraw', 'bank', 'earnings', 'money', 'payment', 'upi', 'gpay', 'കമ്മീഷൻ'],
    reply:
      '*Payouts & Partner Commissions*\n\n• *Shop Orders*: Paid print order revenue can be settled directly to your bank/UPI from Shop Dashboard.\n• *Partner Referrals*: Once a referred shop subscribes & pays, your commission is credited directly to your UPI / GPay within 24 hours.\n\nReply *PARTNER* to get your unique Partner Code!',
    enabled: true,
  },
  {
    id: 'support_help',
    label: 'Support & Contact',
    keywords: ['help', 'support', 'call', 'contact', 'issue', 'problem', 'error', 'bug', 'agent', 'human', 'talk', 'സഹായം'],
    reply:
      '*EaziPrints Support*\n\nWe received your request! Please share your *Shop Name* or *screenshot* of the issue right here and our team will assist you shortly.\n\nEmail: info@eaziprints.com\nPortal: https://eaziprints.com',
    enabled: true,
  },
];

export const PARTNER_REFERRAL_BASE_URL = 'https://www.eaziprints.com/shop-setup?ref=';

export function buildPartnerReferralLink(code: string): string {
  const clean = String(code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (!clean) return 'https://www.eaziprints.com/shop-setup';
  return `${PARTNER_REFERRAL_BASE_URL}${encodeURIComponent(clean)}`;
}

export const DEFAULT_PARTNER_ASK_DETAILS_TEXT =
  '*Become an EaziPrints Partner!* 🤝\n\nReply *PARTNER* anytime to receive your instant Partner Code & personal referral link.\n\n_(We send ₹400 directly to your UPI ID after a referred shop upgrades to a ₹499+ paid plan. We ask for your Name, Place & UPI ID only after your first shop pays!)_';

export const DEFAULT_PARTNER_SUCCESS_TEMPLATE =
  '🎉 *Welcome to EaziPrints Partners!*\n\nYour unique *Partner Code* is:\n*{{CODE}}*\n\n🔗 *Your Personal Referral Link (Share with print shops):*\n{{REF_LINK}}\n_(When a shop opens your link, they go straight to Shop Setup with your code filled in automatically — all credit goes to you!)_\n\n📺 *Shop Setup Video:*\n{{VIDEO_URL}}\n\n💰 *How Payout Works:*\nWe send *₹400 directly to your UPI ID* after a referred shop changes to a *₹499+ paid plan*. Once your first shop pays, we will ask for your *Name, Place & UPI ID* right here!\n\nSave this message and reply *SUPPORT* anytime if you need help.';

export const DEFAULT_PARTNER_FOLLOWUP_23H_TEXT =
  '⏰ *You are losing ₹400!*\n\nYour Partner Code *{{CODE}}* hasn\'t referred any print shop yet.\n\nShare your personal link with any Print Shop, Xerox, or DTP center right now:\n{{REF_LINK}}\n\nWhen they register using your link, your code fills in automatically — and we send *₹400 directly to your UPI ID* after they change to a *₹499+ paid plan*! 💰';

export const DEFAULT_SETUP_VIDEO_URL = 'https://youtu.be/ouVW9A6F_J8';

const DEFAULT_AUTO_REPLY_CONFIG: WaAutoReplyConfig = {
  greetingEnabled: false,
  greetingText:
    'നമസ്കാരം! EaziPrints ലേക്ക് സ്വാഗതം. എങ്ങനെ സഹായിക്കാം?\nHi! Welcome to EaziPrints. Reply PRICE, VIDEO, PARTNER, or SUPPORT for instant help.',
  awayEnabled: false,
  awayText:
    'We are currently outside business hours (9 AM – 8 PM IST). Leave your message and our team will reply shortly.',
  hoursStart: '09:00',
  hoursEnd: '20:00',
  partnerFlowEnabled: true,
  partnerVideoUrl: DEFAULT_SETUP_VIDEO_URL,
  partnerCommissionInfo:
    'We send ₹400 directly to your UPI ID after a referred shop changes to a ₹499+ paid plan.',
  partnerAskDetailsText: DEFAULT_PARTNER_ASK_DETAILS_TEXT,
  partnerSuccessTemplate: DEFAULT_PARTNER_SUCCESS_TEMPLATE,
  partnerFollowup23hEnabled: true,
  partnerFollowup23hText: DEFAULT_PARTNER_FOLLOWUP_23H_TEXT,
  partnerFollowup23hImageUrl: '',
  enquiryRepliesEnabled: true,
  enquiryRules: DEFAULT_ENQUIRY_RULES.map((r) => ({ ...r, keywords: [...r.keywords] })),
  fallbackEnquiryEnabled: true,
  fallbackEnquiryText:
    'Thanks for messaging *EaziPrints*! 🙏\nOur team has received your enquiry.\n\nFor instant info, reply:\n• *PRICE* — Plans (₹499/mo)\n• *VIDEO* — Shop setup demo\n• *TOOLS* — 100+ free print tools\n• *PARTNER* — Get your Partner Code\n• *SUPPORT* — Talk to our team',
  expiryReminderEnabled: true,
  expiryReminderText:
    'Hi {{SHOP_NAME}}, your EaziPrints plan ends tomorrow! ⚠️\n\nRecharge today for uninterrupted auto-prints & instant UPI orders:\nhttps://eaziprints.com/pricing',
  expiryReminderTemplateName: '',
  expiryReminderTemplateLang: 'en',
  updatedAt: 0,
};

let autoReplyConfigCache: WaAutoReplyConfig = {
  ...DEFAULT_AUTO_REPLY_CONFIG,
  enquiryRules: DEFAULT_AUTO_REPLY_CONFIG.enquiryRules.map((r) => ({ ...r, keywords: [...r.keywords] })),
};
const lastAutoReplySentAt = new Map<string, number>();
const lastRuleReplySentAt = new Map<string, number>();
const lastFallbackReplySentAt = new Map<string, number>();

// Shop WhatsApp Number Verification registry (code -> shop metadata)
export interface PendingShopVerification {
  shopCode: string;
  shopId: string;
  shopName: string;
  ownerUid: string;
  status: 'pending' | 'verified';
  verifiedPhone?: string;
  verifiedAt?: number;
  updatedAt: number;
}

const pendingShopVerifications = new Map<string, PendingShopVerification>();

export function registerPendingShopVerification(entry: Omit<PendingShopVerification, 'updatedAt'>): PendingShopVerification {
  const code = String(entry.shopCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
  const full: PendingShopVerification = {
    ...entry,
    shopCode: code,
    updatedAt: Date.now(),
  };
  pendingShopVerifications.set(code, full);
  return full;
}

export function getPendingShopVerification(shopCode: string): PendingShopVerification | undefined {
  const code = String(shopCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
  return pendingShopVerifications.get(code);
}

export function extractShopVerifyCodeFromMessage(text: string): string | null {
  const clean = String(text || '').replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim();
  if (!clean) return null;
  const patterns = [
    /verify\s+(?:my\s+)?(?:whatsapp\s+)?(?:number|no\.?|phone|shop|account)\s*[:\-]?\s*([A-Z0-9]{4,12})\b/i,
    /hi\s+eazi\s*prints?\s+verify\s+(?:my\s+)?(?:number\s*)?[:\-]?\s*([A-Z0-9]{4,12})\b/i,
    /^verify\s+[:\-]?\s*([A-Z0-9]{4,12})[.!?]*$/i,
    /^(EP[A-Z0-9]{4,10})[.!?]*$/i,
  ];
  for (const re of patterns) {
    const m = clean.match(re);
    if (m && m[1]) {
      return m[1].toUpperCase();
    }
  }
  return null;
}

export async function lookupShopVerificationByCode(
  fs: WaFirestoreHelpers,
  shopCode: string
): Promise<PendingShopVerification | null> {
  const code = String(shopCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
  if (!code) return null;
  const cached = pendingShopVerifications.get(code);
  if (cached && cached.shopId) return cached;

  // Fallback across server restarts / multiple instances: query shops by shopCode (limit 1)
  try {
    if (!fs.projectId || !fs.apiKey) return null;
    const url = `https://firestore.googleapis.com/v1/projects/${fs.projectId}/databases/${fs.databaseId}/documents:runQuery?key=${fs.apiKey}`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'shops' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'shopCode' },
              op: 'EQUAL',
              value: { stringValue: code },
            },
          },
          limit: 1,
        },
      }),
    });
    if (!resp.ok) return null;
    const rows = await resp.json().catch(() => []);
    const firstDoc = Array.isArray(rows) ? rows.find((r: any) => r?.document?.fields) : null;
    if (!firstDoc?.document) return null;
    const decoded = fs.decodeDoc(firstDoc.document) || {};
    const docName = String(firstDoc.document.name || '');
    const shopId = String(decoded.id || docName.split('/').pop() || '').trim();
    if (!shopId) return null;
    const hydrated: PendingShopVerification = {
      shopCode: code,
      shopId,
      shopName: String(decoded.name || 'EaziPrints Shop').slice(0, 160),
      ownerUid: String(decoded.ownerId || shopId).slice(0, 128),
      status: decoded.whatsappVerified ? 'verified' : 'pending',
      verifiedPhone: decoded.whatsappPhone ? String(decoded.whatsappPhone) : undefined,
      verifiedAt: typeof decoded.whatsappVerifiedAt === 'number' ? decoded.whatsappVerifiedAt : undefined,
      updatedAt: Date.now(),
    };
    pendingShopVerifications.set(code, hydrated);
    return hydrated;
  } catch (err: any) {
    console.warn('[WA VERIFY] Shop lookup fallback error:', err?.message || err);
    return null;
  }
}

export async function linkVerifiedWhatsAppToShop(params: {
  fs: WaFirestoreHelpers;
  shopCode: string;
  shopId: string;
  shopName: string;
  ownerUid: string;
  verifiedPhone: string;
}): Promise<{ ok: boolean; error?: string }> {
  const { fs, shopCode, shopId, shopName, ownerUid, verifiedPhone } = params;
  const now = Date.now();
  const cleanCode = String(shopCode || '').trim().toUpperCase();
  const cleanPhone = normalizeWaPhone(verifiedPhone);
  if (!cleanPhone || !shopId || !/^[A-Z0-9]{4,12}$/.test(cleanCode)) {
    return { ok: false, error: 'Invalid verification parameters' };
  }

  const verifyProof = fs.generateProof(`wa_shop_verify:${shopId}:${cleanPhone}:${cleanCode}:${now}`);
  const verRecordProof = fs.generateProof(`wa_ver_rec:${cleanCode}:${shopId}:${cleanPhone}:${now}`);

  const shopUpdated = await fs.updateDoc('shops', shopId, {
    phone: cleanPhone,
    whatsappPhone: cleanPhone,
    whatsappVerified: true,
    whatsappVerifiedAt: now,
    whatsappVerifyProof: verifyProof,
    shopCode: cleanCode,
    updatedAt: now,
  });

  // Always save the server-proven verification record so status checks can recover even if the shop PATCH hiccups
  const verRecordSaved = await fs.updateDoc('wa_shop_verifications', cleanCode, {
    shopCode: cleanCode,
    shopId,
    shopName: String(shopName || '').slice(0, 160),
    ownerUid: String(ownerUid || shopId).slice(0, 128),
    status: 'verified',
    verifiedPhone: cleanPhone,
    verifiedAt: now,
    serverProof: verRecordProof,
    updatedAt: now,
  });

  if (!shopUpdated) {
    console.error(`[WA VERIFY] Failed to patch shops/${shopId} for code ${cleanCode} (verRecordSaved=${Boolean(verRecordSaved)})`);
    if (verRecordSaved) {
      pendingShopVerifications.set(cleanCode, {
        shopCode: cleanCode,
        shopId,
        shopName: String(shopName || '').slice(0, 160),
        ownerUid: String(ownerUid || shopId).slice(0, 128),
        status: 'verified',
        verifiedPhone: cleanPhone,
        verifiedAt: now,
        updatedAt: now,
      });
      return { ok: true };
    }
    return { ok: false, error: `shop_update_failed:${shopId}` };
  }

  pendingShopVerifications.set(cleanCode, {
    shopCode: cleanCode,
    shopId,
    shopName,
    ownerUid,
    status: 'verified',
    verifiedPhone: cleanPhone,
    verifiedAt: now,
    updatedAt: now,
  });

  return { ok: true };
}

// In-memory Partner onboarding sessions & unique code registry
// (Mirrored to Firestore `wa_partners/{phone}` via serverProof so Admin sees every partner immediately.)
const partnerSessions = new Map<string, WaPartnerRecord>();
const knownPartnerCodes = new Set<string>();

export function registerKnownPartnerCodes(codes: string[]): number {
  for (const raw of codes) {
    const clean = String(raw || '').trim().toUpperCase();
    if (PARTNER_CODE_REGEX.test(clean)) {
      knownPartnerCodes.add(clean);
    }
  }
  return knownPartnerCodes.size;
}

export function syncPartnerRecordInMemory(record: Partial<WaPartnerRecord> & { phone: string }): void {
  const phone = normalizeWaPhone(record.phone);
  if (!phone) return;
  const existing = partnerSessions.get(phone);
  const code = String(record.partnerCode ?? existing?.partnerCode ?? '').trim().toUpperCase();
  if (PARTNER_CODE_REGEX.test(code)) {
    knownPartnerCodes.add(code);
  }
  const now = Date.now();
  partnerSessions.set(phone, {
    phone,
    name: String(record.name ?? existing?.name ?? '').slice(0, 120),
    area: String(record.area ?? existing?.area ?? '').slice(0, 140),
    upiId: String(record.upiId ?? existing?.upiId ?? '').slice(0, 160),
    partnerCode: PARTNER_CODE_REGEX.test(code) ? code : '',
    step: record.step ?? existing?.step ?? (PARTNER_CODE_REGEX.test(code) ? 'completed' : 'awaiting_details'),
    status: record.status ?? existing?.status ?? 'active',
    source: record.source ?? existing?.source ?? 'whatsapp_reply',
    notes: String(record.notes ?? existing?.notes ?? '').slice(0, 500),
    createdAt: record.createdAt ?? existing?.createdAt ?? now,
    updatedAt: record.updatedAt ?? now,
    ...(record.completedAt ?? existing?.completedAt
      ? { completedAt: record.completedAt ?? existing?.completedAt }
      : {}),
    ...(record.followup23hSentAt ?? existing?.followup23hSentAt
      ? { followup23hSentAt: record.followup23hSentAt ?? existing?.followup23hSentAt }
      : {}),
    ...(record.followup23hError ?? existing?.followup23hError
      ? { followup23hError: String(record.followup23hError ?? existing?.followup23hError).slice(0, 240) }
      : {}),
  });
}

export function getAllPartnersInMemory(): WaPartnerRecord[] {
  return Array.from(partnerSessions.values());
}

export function removePartnerRecordFromMemory(phone: string): void {
  const normalized = normalizeWaPhone(phone);
  if (!normalized) return;
  partnerSessions.delete(normalized);
}

export function findPartnerByCode(code: string): WaPartnerRecord | null {
  const clean = String(code || '').trim().toUpperCase();
  if (!clean) return null;
  for (const partner of partnerSessions.values()) {
    if (String(partner.partnerCode || '').trim().toUpperCase() === clean && partner.status !== 'paused') {
      return partner;
    }
  }
  return null;
}

export function getPartnerLookupId(fs: WaFirestoreHelpers, phone: string): string {
  const normalized = normalizeWaPhone(phone);
  if (!normalized) return '';
  return fs.generateProof(`wa_partner_lookup:${normalized}`);
}

export function maskUpiForLookup(upiId: string): string {
  const raw = String(upiId || '').trim();
  if (!raw) return '';
  const atIdx = raw.indexOf('@');
  if (atIdx <= 0) return '***';
  const local = raw.slice(0, atIdx);
  const domain = raw.slice(atIdx);
  if (local.length <= 2) return `${local[0] || '*'}***${domain}`;
  return `${local.slice(0, 2)}***${domain}`;
}

export async function upsertPartnerLookupDoc(
  fs: WaFirestoreHelpers,
  record: {
    phone: string;
    partnerCode: string;
    name?: string;
    area?: string;
    upiId?: string;
    upiMasked?: string;
    status?: 'active' | 'paused';
    updatedAt?: number;
  },
  authToken?: string
): Promise<boolean> {
  const normalized = normalizeWaPhone(record.phone);
  const code = String(record.partnerCode || '').trim().toUpperCase();
  if (!normalized || !isValidPartnerCode(code)) return false;
  const lookupId = getPartnerLookupId(fs, normalized);
  if (!lookupId) return false;
  const updatedAt = Number(record.updatedAt) || Date.now();
  const status = record.status === 'paused' ? 'paused' : 'active';
  const upiMasked = (
    record.upiMasked !== undefined
      ? String(record.upiMasked || '')
      : maskUpiForLookup(String(record.upiId || ''))
  ).slice(0, 160);
  const serverProof = fs.generateProof(`wa_partner_lookup_rec:${lookupId}:${code}:${status}:${updatedAt}`);
  const ok = await fs.updateDoc(
    'wa_partner_lookup',
    lookupId,
    {
      lookupId,
      partnerCode: code,
      name: String(record.name || '').trim().slice(0, 120),
      area: String(record.area || '').trim().slice(0, 140),
      upiMasked,
      status,
      serverProof,
      updatedAt,
    },
    authToken
  );

  // Also write a code-keyed HMAC lookup doc with AES-GCM encrypted phone so cold-start servers
  // can notify referring partners immediately on signup & paid plan conversion without exposing PII.
  if (fs.encryptSecret) {
    try {
      const codeLookupId = getPartnerCodeLookupId(fs, code);
      const encryptedPhone = fs.encryptSecret(normalized).slice(0, 400);
      if (codeLookupId && encryptedPhone) {
        const codeProof = fs.generateProof(`wa_partner_code_rec:${codeLookupId}:${code}:${status}:${updatedAt}`);
        await fs.updateDoc(
          'wa_partner_lookup',
          codeLookupId,
          {
            lookupId: codeLookupId,
            partnerCode: code,
            name: String(record.name || '').trim().slice(0, 120),
            area: String(record.area || '').trim().slice(0, 140),
            upiMasked,
            encryptedPhone,
            status,
            serverProof: codeProof,
            updatedAt,
          },
          authToken
        );
      }
    } catch {
      // Non-fatal fallback
    }
  }

  return Boolean(ok);
}

export function getPartnerCodeLookupId(fs: WaFirestoreHelpers, code: string): string {
  const normalized = String(code || '').trim().toUpperCase();
  if (!isValidPartnerCode(normalized)) return '';
  return fs.generateProof(`wa_partner_code:${normalized}`);
}

export async function fetchPartnerByCodeFromLookup(
  fs: WaFirestoreHelpers,
  code: string
): Promise<{
  phone: string;
  name: string;
  area: string;
  partnerCode: string;
  status: 'active' | 'paused';
} | null> {
  if (!fs.decryptSecret) return null;
  const cleanCode = String(code || '').trim().toUpperCase();
  if (!isValidPartnerCode(cleanCode)) return null;
  const codeLookupId = getPartnerCodeLookupId(fs, cleanCode);
  if (!codeLookupId) return null;
  try {
    const docData = await fs.getDoc('wa_partner_lookup', codeLookupId);
    if (!docData || docData.status === 'paused') return null;
    if (typeof docData.encryptedPhone !== 'string' || !docData.encryptedPhone) return null;
    const decrypted = fs.decryptSecret(docData.encryptedPhone);
    const phone = normalizeWaPhone(decrypted);
    if (!phone) return null;
    return {
      phone,
      name: String(docData.name || '').trim().slice(0, 120),
      area: String(docData.area || '').trim().slice(0, 140),
      partnerCode: cleanCode,
      status: docData.status === 'paused' ? 'paused' : 'active',
    };
  } catch {
    return null;
  }
}

export async function fetchPartnerLookupByPhone(
  fs: WaFirestoreHelpers,
  phone: string
): Promise<{
  lookupId: string;
  partnerCode: string;
  name: string;
  area: string;
  upiMasked: string;
  status: 'active' | 'paused';
  updatedAt: number;
} | null> {
  const lookupId = getPartnerLookupId(fs, phone);
  if (!lookupId) return null;
  try {
    const docData = await fs.getDoc('wa_partner_lookup', lookupId);
    if (!docData) return null;
    const code = String(docData.partnerCode || '').trim().toUpperCase();
    if (!isValidPartnerCode(code)) return null;
    return {
      lookupId,
      partnerCode: code,
      name: String(docData.name || '').trim().slice(0, 120),
      area: String(docData.area || '').trim().slice(0, 140),
      upiMasked: String(docData.upiMasked || '').trim().slice(0, 160),
      status: docData.status === 'paused' ? 'paused' : 'active',
      updatedAt: Number(docData.updatedAt) || 0,
    };
  } catch {
    return null;
  }
}

export async function deletePartnerLookupDoc(
  fs: WaFirestoreHelpers,
  phone: string,
  authToken?: string
): Promise<boolean> {
  if (!fs.deleteDoc) return false;
  const lookupId = getPartnerLookupId(fs, phone);
  if (!lookupId) return false;
  try {
    return await fs.deleteDoc('wa_partner_lookup', lookupId, authToken);
  } catch {
    return false;
  }
}

export function buildReferralSignupMessage(shopName: string, code: string): string {
  const cleanName = String(shopName || 'a new print shop').trim().slice(0, 120);
  const cleanCode = String(code || '').trim().toUpperCase();
  return [
    `🎉 *Congratulations!*`,
    `A new shop *${cleanName}* just registered under your referral code *${cleanCode}*.`,
    `Your *₹400 commission* is waiting! 💰`,
    `Whenever *${cleanName}* converts from the Free plan (7-day trial) to the *₹499+ paid plan*, your commission will be approved right away.`,
  ].join('\n\n');
}

export function buildReferralFreeReminderMessage(shopName: string, code: string): string {
  const cleanName = String(shopName || 'your referred shop').trim().slice(0, 120);
  const cleanCode = String(code || '').trim().toUpperCase();
  return [
    `⏰ *Reminder — Don't lose your ₹400!*`,
    `Your referral *${cleanName}* (Code: *${cleanCode}*) is not yet on a *₹499+ paid plan*.`,
    `Please follow up and help them upgrade to a *₹499+ paid plan* so your ₹400 commission isn't missed!`,
  ].join('\n\n');
}

export function buildReferralApprovedMessage(
  shopName: string,
  code: string,
  planLabel: string = '₹499 Paid Plan',
  existingUpiOrPartner?: string | { name?: string; area?: string; upiId?: string }
): string {
  const cleanName = String(shopName || 'your referred shop').trim().slice(0, 120);
  const cleanCode = String(code || '').trim().toUpperCase();
  const partnerName =
    typeof existingUpiOrPartner === 'object' && existingUpiOrPartner
      ? String(existingUpiOrPartner.name || '').trim()
      : '';
  const partnerArea =
    typeof existingUpiOrPartner === 'object' && existingUpiOrPartner
      ? String(existingUpiOrPartner.area || '').trim()
      : '';
  const cleanUpi =
    typeof existingUpiOrPartner === 'string'
      ? existingUpiOrPartner.trim()
      : String(existingUpiOrPartner?.upiId || '').trim();

  const missing: string[] = [];
  if (!cleanUpi) missing.push('*UPI ID* (e.g. rahul@okicici)');
  if (typeof existingUpiOrPartner === 'object' && existingUpiOrPartner) {
    if (!partnerName) missing.push('*Name*');
    if (!partnerArea) missing.push('*Place / City*');
  }

  const payoutNote =
    'We send money directly to your *UPI ID* after a referred shop changes to a *paid plan (₹499 or above)*.';

  const actionLine =
    missing.length === 0
      ? `Your *₹400 commission* will be credited directly to your UPI (*${cleanUpi}*) within *24 hours*. (Reply with a new UPI ID if you'd like us to use a different one.)`
      : missing.length === 3
      ? `Please reply here with your *Name, Place, and UPI ID* so we can send your *₹400 commission* directly within *24 hours*:\n_Rahul Nair, Kochi, rahul@okicici_`
      : `Please reply here with your ${missing.join(' & ')} so we can send your *₹400 commission* directly within *24 hours*.`;

  return [
    `🎉 *Congratulations! Your ₹400 is Approved!*`,
    `Your referred shop *${cleanName}* (Code: *${cleanCode}*) upgraded to the *${planLabel}*.`,
    `${payoutNote}\n\n${actionLine}\n\nThank you for partnering with EaziPrints!`,
  ].join('\n\n');
}

export function buildReferralSpamLockedMessage(
  shopName: string,
  code: string
): string {
  const cleanName = String(shopName || 'your referred shop').trim().slice(0, 120);
  const cleanCode = String(code || '').trim().toUpperCase();
  return [
    `⚠️ *Referral Amount Locked*`,
    `Regarding your referred shop *${cleanName}*${cleanCode ? ` (Code: *${cleanCode}*)` : ''}:`,
    `Spam account creation has been detected for this shop, so the *referral amount is locked* for this shop.`,
    `If you believe this is a mistake, please contact EaziPrints support.`,
  ].join('\n\n');
}

/**
 * Generates a unique 5-character Partner/Referral Code:
 * strictly 2 uppercase alphabets (A-Z) + 3 digits (0-9), e.g. KL482, EZ109.
 */
export function generateUniquePartnerCode(extraExisting?: Set<string>): string {
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  for (let attempt = 0; attempt < 200; attempt++) {
    const a = letters[crypto.randomInt(0, 26)];
    const b = letters[crypto.randomInt(0, 26)];
    const num = String(crypto.randomInt(0, 1000)).padStart(3, '0');
    const code = `${a}${b}${num}`;
    if (!knownPartnerCodes.has(code) && !(extraExisting && extraExisting.has(code))) {
      knownPartnerCodes.add(code);
      return code;
    }
  }
  // Fallback linear scan guarantees termination across 676,000 possible codes
  for (let l1 = 0; l1 < 26; l1++) {
    for (let l2 = 0; l2 < 26; l2++) {
      for (let d = 0; d < 1000; d++) {
        const code = `${letters[l1]}${letters[l2]}${String(d).padStart(3, '0')}`;
        if (!knownPartnerCodes.has(code) && !(extraExisting && extraExisting.has(code))) {
          knownPartnerCodes.add(code);
          return code;
        }
      }
    }
  }
  throw new Error('Exhausted all unique 5-character partner codes');
}

function resolveEffectiveVideoUrl(cfg: WaAutoReplyConfig): string {
  const raw = sanitizeHttpUrl(cfg.partnerVideoUrl);
  if (!raw || raw.replace(/\/+$/, '').toLowerCase() === 'https://eaziprints.com') {
    return DEFAULT_SETUP_VIDEO_URL;
  }
  return raw;
}

export function buildPartnerWelcomeMessage(
  cfg: WaAutoReplyConfig,
  partner: { name?: string; area?: string; upiId?: string; partnerCode: string }
): string {
  const videoUrl = resolveEffectiveVideoUrl(cfg);
  const cleanCode = (partner.partnerCode || '').trim().toUpperCase();
  const refLink = buildPartnerReferralLink(cleanCode);
  const commissionInfo =
    (cfg.partnerCommissionInfo || '').trim() ||
    'We send ₹400 directly to your UPI ID after a referred shop changes to a ₹499+ paid plan.';
  const template = (cfg.partnerSuccessTemplate || '').trim() || DEFAULT_PARTNER_SUCCESS_TEMPLATE;
  const cleanUpi = (partner.upiId || '').trim();
  let rendered = template
    .replace(/\{\{\s*NAME\s*\}\}/gi, (partner.name || 'Partner').trim())
    .replace(/\{\{\s*AREA\s*\}\}/gi, (partner.area || '-').trim())
    .replace(/\s*\|\s*UPI:\s*\{\{\s*UPI\s*\}\}/gi, cleanUpi ? ` | UPI: ${cleanUpi}` : '')
    .replace(/\{\{\s*UPI\s*\}\}/gi, cleanUpi || 'Shared after approval')
    .replace(/\{\{\s*CODE\s*\}\}/gi, cleanCode)
    .replace(/\{\{\s*REF_LINK\s*\}\}/gi, refLink)
    .replace(/\{\{\s*VIDEO_URL\s*\}\}/gi, videoUrl)
    .replace(/\{\{\s*COMMISSION_INFO\s*\}\}/gi, commissionInfo);
  if (!template.includes('{{REF_LINK}}') && !rendered.includes(refLink)) {
    rendered += `\n\n🔗 *Your Personal Referral Link:*\n${refLink}`;
  }
  return rendered.slice(0, 4096);
}

export function buildPartnerExistingMessage(
  cfg: WaAutoReplyConfig,
  partner: { name?: string; area?: string; upiId?: string; partnerCode: string }
): string {
  const videoUrl = resolveEffectiveVideoUrl(cfg);
  const name = (partner.name || '').trim();
  const area = (partner.area || '').trim();
  const upi = (partner.upiId || '').trim();
  const code = (partner.partnerCode || '').trim().toUpperCase();
  const refLink = buildPartnerReferralLink(code);
  const metaParts: string[] = [];
  if (area) metaParts.push(`Place: ${area}`);
  if (upi) metaParts.push(`UPI: ${upi}`);
  const metaLine = metaParts.length ? `\n_(${metaParts.join(' | ')})_` : '';
  return [
    `👋 *You're already registered${name ? `, ${name}` : ''}!*`,
    `Your unique *Partner Code* is:\n*${code}*${metaLine}`,
    `🔗 *Your Personal Referral Link (Share with shops):*\n${refLink}\n_(Your referral code fills in automatically — all credit goes to you!)_`,
    `📺 *Shop Setup Video:*\n${videoUrl}`,
    `💰 We send *₹400 directly to your UPI ID* after a referred shop changes to a *₹499+ paid plan*.${upi ? '' : ' Once your first shop pays, we will ask for your Name, Place & UPI ID here!'}`,
  ]
    .join('\n\n')
    .slice(0, 4096);
}

export function buildPartner23hFollowupMessage(
  cfg: WaAutoReplyConfig,
  partner: { name?: string; partnerCode: string }
): string {
  const cleanCode = (partner.partnerCode || '').trim().toUpperCase();
  const refLink = buildPartnerReferralLink(cleanCode);
  const videoUrl = resolveEffectiveVideoUrl(cfg);
  const template = (cfg.partnerFollowup23hText || '').trim() || DEFAULT_PARTNER_FOLLOWUP_23H_TEXT;
  let rendered = template
    .replace(/\{\{\s*NAME\s*\}\}/gi, (partner.name || 'Partner').trim())
    .replace(/\{\{\s*CODE\s*\}\}/gi, cleanCode)
    .replace(/\{\{\s*REF_LINK\s*\}\}/gi, refLink)
    .replace(/\{\{\s*VIDEO_URL\s*\}\}/gi, videoUrl);
  if (!rendered.includes(refLink)) {
    rendered += `\n\n${refLink}`;
  }
  return rendered.slice(0, 1024);
}

function isPartnerTriggerMessage(text: string): boolean {
  const t = String(text || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!t) return false;
  if (
    t === 'partner' ||
    t === 'partner up' ||
    t === 'partnerup' ||
    t === 'become partner' ||
    t === 'become a partner' ||
    t === 'partner code' ||
    t === 'get partner code' ||
    t === 'referral code' ||
    t === 'join partner' ||
    t === 'പാർട്ണർ'
  ) {
    return true;
  }
  return /\bpartner\s*up\b/i.test(t) || /\bget\s+partner\s+code\b/i.test(t) || /\bpartner\s+code\b/i.test(t);
}

function isCancelFlowMessage(text: string): boolean {
  const t = String(text || '').trim().toLowerCase();
  return t === 'cancel' || t === 'reset' || t === 'exit' || t === 'skip';
}

function parsePartnerDetailsFromMessage(
  rawText: string,
  current: { area: string; name: string; upiId: string; step: WaPartnerStep }
): { area: string; name: string; upiId: string; hadInvalidUpi: boolean } {
  const text = String(rawText || '').trim();
  let area = current.area || '';
  let name = current.name || '';
  let upiId = current.upiId || '';
  let hadInvalidUpi = false;

  if (!text) return { area, name, upiId, hadInvalidUpi };

  // 1. Check for labeled fields (e.g. "Area: Kochi\nName: Rahul\nUPI: rahul@okicici")
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let matchedLabeled = false;
  for (const line of lines) {
    const mArea = line.match(/^(?:\d+[.)]\s*)?(?:area|city|place|location|district|town)\s*[:\-–]\s*(.+)$/i);
    if (mArea) {
      area = mArea[1].trim().slice(0, 140);
      matchedLabeled = true;
      continue;
    }
    const mName = line.match(/^(?:\d+[.)]\s*)?(?:name|full\s*name)\s*[:\-–]\s*(.+)$/i);
    if (mName) {
      name = mName[1].trim().slice(0, 120);
      matchedLabeled = true;
      continue;
    }
    const mUpi = line.match(/^(?:\d+[.)]\s*)?(?:upi|upi\s*id|gpay|phonepe|paytm)\s*[:\-–]\s*(.+)$/i);
    if (mUpi) {
      const candidate = mUpi[1].trim().replace(/\s+/g, '');
      if (isValidUpiId(candidate)) {
        upiId = candidate.slice(0, 160);
      } else {
        hadInvalidUpi = true;
      }
      matchedLabeled = true;
      continue;
    }
  }

  // Always extract an explicit UPI ID anywhere in the message if we still don't have one
  if (!upiId) {
    const upiTokenMatch = text.match(/[a-zA-Z0-9._\-]{2,128}@[a-zA-Z0-9.\-]{2,64}/);
    if (upiTokenMatch) {
      upiId = upiTokenMatch[0].trim().slice(0, 160);
    }
  }

  if (matchedLabeled) {
    return { area, name, upiId, hadInvalidUpi };
  }

  // 2. Comma / pipe / semicolon / newline separated multi-value reply (e.g. "Kochi, Rahul, rahul@okicici")
  const rawParts =
    lines.length >= 2
      ? lines
      : text.split(/[,|;]+/).map((p) => p.trim()).filter(Boolean);

  if (rawParts.length >= 2) {
    const nonUpiParts = rawParts
      .map((p) => p.replace(/^\d+[.)]\s*/, '').trim())
      .filter((p) => p && !isValidUpiId(p) && !p.includes('@'));

    if (!area && nonUpiParts[0]) {
      area = nonUpiParts[0].slice(0, 140);
    }
    if (!name && nonUpiParts[1]) {
      name = nonUpiParts[1].slice(0, 120);
    } else if (!name && area && nonUpiParts[0] && current.area) {
      name = nonUpiParts[0].slice(0, 120);
    }
    // Check if one part looked like an invalid UPI attempt
    if (!upiId && rawParts.some((p) => p.includes('@'))) {
      hadInvalidUpi = true;
    }
    return { area, name, upiId, hadInvalidUpi };
  }

  // 3. Single value reply based on whichever field is currently missing (Area & Name only during signup)
  const single = text.replace(/^\d+[.)]\s*/, '').trim();
  if (current.step === 'awaiting_upi') {
    if (isLikelyPayoutUpiId(single)) {
      upiId = single.slice(0, 160);
    } else if (!name) {
      name = single.slice(0, 120);
    }
    return { area, name, upiId, hadInvalidUpi };
  }

  if (current.step === 'awaiting_name' || (area && !name)) {
    if (!isValidUpiId(single)) {
      name = single.slice(0, 120);
    }
    return { area, name, upiId, hadInvalidUpi };
  }

  if (!area && !isValidUpiId(single)) {
    area = single.slice(0, 140);
  }
  return { area, name, upiId, hadInvalidUpi };
}

function sanitizeEnquiryRules(raw: unknown): WaEnquiryRule[] {
  if (!Array.isArray(raw)) return autoReplyConfigCache.enquiryRules;
  const out: WaEnquiryRule[] = [];
  for (let i = 0; i < Math.min(raw.length, 25); i++) {
    const r: any = raw[i];
    if (!r || typeof r !== 'object') continue;
    const id = String(r.id || `rule_${i + 1}`)
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 48) || `rule_${i + 1}`;
    const label = String(r.label || id).trim().slice(0, 80);
    const reply = String(r.reply || '').trim().slice(0, 1500);
    const rawKeywords = Array.isArray(r.keywords)
      ? r.keywords
      : typeof r.keywords === 'string'
      ? r.keywords.split(',')
      : [];
    const keywords = rawKeywords
      .map((k: unknown) => String(k ?? '').trim().toLowerCase().slice(0, 60))
      .filter(Boolean)
      .slice(0, 30);
    if (!reply || keywords.length === 0) continue;
    out.push({
      id,
      label: label || 'Auto Reply',
      keywords,
      reply,
      enabled: typeof r.enabled === 'boolean' ? r.enabled : true,
    });
  }
  return out;
}

export function getAutoReplyConfig(): WaAutoReplyConfig {
  return {
    ...autoReplyConfigCache,
    enquiryRules: autoReplyConfigCache.enquiryRules.map((r) => ({ ...r, keywords: [...r.keywords] })),
  };
}

export function setAutoReplyConfig(partial: Partial<WaAutoReplyConfig>): WaAutoReplyConfig {
  const cleanTime = (val: unknown, fallback: string) => {
    const s = String(val ?? '').trim();
    return /^\d{2}:\d{2}$/.test(s) ? s : fallback;
  };
  autoReplyConfigCache = {
    greetingEnabled:
      typeof partial.greetingEnabled === 'boolean'
        ? partial.greetingEnabled
        : autoReplyConfigCache.greetingEnabled,
    greetingText:
      typeof partial.greetingText === 'string'
        ? partial.greetingText.slice(0, 1500)
        : autoReplyConfigCache.greetingText,
    awayEnabled:
      typeof partial.awayEnabled === 'boolean'
        ? partial.awayEnabled
        : autoReplyConfigCache.awayEnabled,
    awayText:
      typeof partial.awayText === 'string'
        ? partial.awayText.slice(0, 1500)
        : autoReplyConfigCache.awayText,
    hoursStart: cleanTime(partial.hoursStart, autoReplyConfigCache.hoursStart),
    hoursEnd: cleanTime(partial.hoursEnd, autoReplyConfigCache.hoursEnd),
    partnerFlowEnabled:
      typeof partial.partnerFlowEnabled === 'boolean'
        ? partial.partnerFlowEnabled
        : autoReplyConfigCache.partnerFlowEnabled,
    partnerVideoUrl: (() => {
      const candidate =
        typeof partial.partnerVideoUrl === 'string'
          ? sanitizeHttpUrl(partial.partnerVideoUrl, autoReplyConfigCache.partnerVideoUrl)
          : autoReplyConfigCache.partnerVideoUrl;
      if (!candidate || candidate.replace(/\/+$/, '').toLowerCase() === 'https://eaziprints.com') {
        return DEFAULT_SETUP_VIDEO_URL;
      }
      return candidate;
    })(),
    partnerCommissionInfo:
      typeof partial.partnerCommissionInfo === 'string'
        ? partial.partnerCommissionInfo.trim().slice(0, 500)
        : autoReplyConfigCache.partnerCommissionInfo,
    partnerAskDetailsText: (() => {
      const raw =
        typeof partial.partnerAskDetailsText === 'string'
          ? partial.partnerAskDetailsText.slice(0, 1500)
          : autoReplyConfigCache.partnerAskDetailsText;
      // Auto-migrate legacy saved default prompt that asked for UPI upfront
      if (
        raw.includes('3. *UPI ID* for commission payouts') ||
        raw.includes('Kochi, Rahul Nair, rahul@okicici')
      ) {
        return DEFAULT_PARTNER_ASK_DETAILS_TEXT;
      }
      return raw;
    })(),
    partnerSuccessTemplate: (() => {
      const raw =
        typeof partial.partnerSuccessTemplate === 'string'
          ? partial.partnerSuccessTemplate.slice(0, 2000)
          : autoReplyConfigCache.partnerSuccessTemplate;
      // Auto-migrate legacy saved templates that lacked personal referral link or showed UPI upfront
      if (
        raw.includes('_(Area: {{AREA}} | UPI: {{UPI}})_') ||
        raw.includes('Visit https://eaziprints.com -> *Register Shop*')
      ) {
        return DEFAULT_PARTNER_SUCCESS_TEMPLATE;
      }
      return raw;
    })(),
    partnerFollowup23hEnabled:
      typeof partial.partnerFollowup23hEnabled === 'boolean'
        ? partial.partnerFollowup23hEnabled
        : autoReplyConfigCache.partnerFollowup23hEnabled,
    partnerFollowup23hText:
      typeof partial.partnerFollowup23hText === 'string'
        ? partial.partnerFollowup23hText.slice(0, 1024)
        : autoReplyConfigCache.partnerFollowup23hText,
    partnerFollowup23hImageUrl: (() => {
      const raw =
        typeof partial.partnerFollowup23hImageUrl === 'string'
          ? partial.partnerFollowup23hImageUrl.trim().slice(0, 1000)
          : autoReplyConfigCache.partnerFollowup23hImageUrl;
      if (!raw) return '';
      if (/^meta:[a-zA-Z0-9_-]{3,200}$/.test(raw)) return raw;
      if (/^https?:\/\/\S+$/i.test(raw)) return raw;
      return autoReplyConfigCache.partnerFollowup23hImageUrl;
    })(),
    enquiryRepliesEnabled:
      typeof partial.enquiryRepliesEnabled === 'boolean'
        ? partial.enquiryRepliesEnabled
        : autoReplyConfigCache.enquiryRepliesEnabled,
    enquiryRules:
      partial.enquiryRules !== undefined
        ? sanitizeEnquiryRules(partial.enquiryRules)
        : autoReplyConfigCache.enquiryRules,
    fallbackEnquiryEnabled:
      typeof partial.fallbackEnquiryEnabled === 'boolean'
        ? partial.fallbackEnquiryEnabled
        : autoReplyConfigCache.fallbackEnquiryEnabled,
    fallbackEnquiryText:
      typeof partial.fallbackEnquiryText === 'string'
        ? partial.fallbackEnquiryText.slice(0, 1500)
        : autoReplyConfigCache.fallbackEnquiryText,
    expiryReminderEnabled:
      typeof partial.expiryReminderEnabled === 'boolean'
        ? partial.expiryReminderEnabled
        : autoReplyConfigCache.expiryReminderEnabled,
    expiryReminderText:
      typeof partial.expiryReminderText === 'string'
        ? partial.expiryReminderText.slice(0, 1500)
        : autoReplyConfigCache.expiryReminderText,
    expiryReminderTemplateName:
      typeof partial.expiryReminderTemplateName === 'string'
        ? partial.expiryReminderTemplateName.trim().slice(0, 160)
        : autoReplyConfigCache.expiryReminderTemplateName,
    expiryReminderTemplateLang:
      typeof partial.expiryReminderTemplateLang === 'string'
        ? partial.expiryReminderTemplateLang.trim().slice(0, 20) || 'en'
        : autoReplyConfigCache.expiryReminderTemplateLang,
    updatedAt: Date.now(),
  };
  return getAutoReplyConfig();
}

function isWithinBusinessHoursIst(hoursStart: string, hoursEnd: string, nowMs: number = Date.now()): boolean {
  const ist = new Date(nowMs + 5.5 * 60 * 60 * 1000);
  const currentMins = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  const [sh, sm] = hoursStart.split(':').map((n) => Number(n) || 0);
  const [eh, em] = hoursEnd.split(':').map((n) => Number(n) || 0);
  const startMins = sh * 60 + sm;
  const endMins = eh * 60 + em;
  if (startMins <= endMins) {
    return currentMins >= startMins && currentMins <= endMins;
  }
  return currentMins >= startMins || currentMins <= endMins;
}

export function sanitizeWaMessageId(rawId: string): string {
  const cleaned = String(rawId || '').replace(/[^a-zA-Z0-9_-]/g, '');
  if (cleaned.length >= 6 && cleaned.length <= 120) {
    return cleaned;
  }
  return `wam_${crypto.createHash('sha256').update(String(rawId || Date.now())).digest('hex').slice(0, 32)}`;
}

const ALLOWED_MEDIA_MIME_PREFIXES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/plain',
  'audio/mpeg',
  'audio/ogg',
  'audio/mp4',
  'audio/aac',
  'audio/amr',
  'audio/webm',
  'video/mp4',
  'video/3gpp',
];

export function isAllowedWaMediaMime(mime: string): boolean {
  const base = String(mime || '').split(';')[0].trim().toLowerCase();
  return ALLOWED_MEDIA_MIME_PREFIXES.includes(base);
}

export async function sendWhatsAppTextMessage(params: {
  to: string;
  body: string;
  replyToWamid?: string;
  previewUrl?: boolean;
}): Promise<{
  ok: boolean;
  wamid?: string;
  errorCode?: string;
  errorMessage?: string;
}> {
  const cfg = getWhatsAppEnvConfig();
  if (!cfg.configured) {
    return {
      ok: false,
      errorCode: 'NOT_CONFIGURED',
      errorMessage: 'WhatsApp Cloud API credentials are not configured on the server.',
    };
  }
  const normalizedTo = normalizeWaPhone(params.to);
  if (!normalizedTo) {
    return { ok: false, errorCode: 'INVALID_PHONE', errorMessage: 'Invalid recipient phone number.' };
  }
  const body = String(params.body || '').trim().slice(0, 4096);
  if (!body) {
    return { ok: false, errorCode: 'EMPTY_BODY', errorMessage: 'Message text cannot be empty.' };
  }

  const payload: any = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: normalizedTo,
    type: 'text',
    text: {
      preview_url: Boolean(params.previewUrl),
      body,
    },
  };
  if (params.replyToWamid && params.replyToWamid.trim()) {
    payload.context = { message_id: params.replyToWamid.trim() };
  }

  try {
    const url = `https://graph.facebook.com/${cfg.graphVersion}/${encodeURIComponent(cfg.phoneNumberId)}/messages`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    const data: any = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const code = String(data?.error?.code || resp.status);
      const message = String(
        data?.error?.error_data?.details || data?.error?.message || `Meta API HTTP ${resp.status}`
      ).slice(0, 380);
      return { ok: false, errorCode: code, errorMessage: message };
    }
    return { ok: true, wamid: String(data?.messages?.[0]?.id || '') };
  } catch (err: any) {
    return {
      ok: false,
      errorCode: 'NETWORK_ERROR',
      errorMessage: String(err?.message || 'Network error sending message').slice(0, 380),
    };
  }
}

export async function uploadMediaToMeta(params: {
  buffer: Buffer;
  mimeType: string;
  filename: string;
}): Promise<{ ok: boolean; mediaId?: string; error?: string }> {
  const cfg = getWhatsAppEnvConfig();
  if (!cfg.configured) {
    return { ok: false, error: 'WhatsApp Cloud API credentials are not configured on the server.' };
  }
  const cleanMime = String(params.mimeType || '').split(';')[0].trim().toLowerCase();
  if (!isAllowedWaMediaMime(cleanMime)) {
    return { ok: false, error: `Unsupported file type: ${cleanMime || 'unknown'}` };
  }

  try {
    const formData = new FormData();
    formData.append('messaging_product', 'whatsapp');
    formData.append('type', cleanMime);
    const blob = new Blob([new Uint8Array(params.buffer)], { type: cleanMime });
    const safeName = String(params.filename || 'attachment').replace(/[^\w.\-() ]+/g, '_').slice(0, 120);
    formData.append('file', blob, safeName);

    const url = `https://graph.facebook.com/${cfg.graphVersion}/${encodeURIComponent(cfg.phoneNumberId)}/media`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.accessToken}` },
      body: formData,
    });
    const data: any = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.id) {
      return {
        ok: false,
        error: String(data?.error?.message || `Media upload failed (HTTP ${resp.status})`).slice(0, 300),
      };
    }
    return { ok: true, mediaId: String(data.id) };
  } catch (err: any) {
    return { ok: false, error: String(err?.message || 'Media upload network error').slice(0, 300) };
  }
}

export async function sendWhatsAppMediaMessage(params: {
  to: string;
  mediaType: 'image' | 'document' | 'audio' | 'video';
  mediaId: string;
  caption?: string;
  filename?: string;
  replyToWamid?: string;
}): Promise<{
  ok: boolean;
  wamid?: string;
  errorCode?: string;
  errorMessage?: string;
}> {
  const cfg = getWhatsAppEnvConfig();
  if (!cfg.configured) {
    return {
      ok: false,
      errorCode: 'NOT_CONFIGURED',
      errorMessage: 'WhatsApp Cloud API credentials are not configured on the server.',
    };
  }
  const normalizedTo = normalizeWaPhone(params.to);
  if (!normalizedTo) {
    return { ok: false, errorCode: 'INVALID_PHONE', errorMessage: 'Invalid recipient phone number.' };
  }
  const mediaPayload: Record<string, any> = { id: String(params.mediaId || '').trim() };
  if (params.caption && params.mediaType !== 'audio') {
    mediaPayload.caption = String(params.caption).trim().slice(0, 1024);
  }
  if (params.filename && params.mediaType === 'document') {
    mediaPayload.filename = String(params.filename).trim().slice(0, 160);
  }

  const payload: any = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: normalizedTo,
    type: params.mediaType,
    [params.mediaType]: mediaPayload,
  };
  if (params.replyToWamid && params.replyToWamid.trim()) {
    payload.context = { message_id: params.replyToWamid.trim() };
  }

  try {
    const url = `https://graph.facebook.com/${cfg.graphVersion}/${encodeURIComponent(cfg.phoneNumberId)}/messages`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    const data: any = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const code = String(data?.error?.code || resp.status);
      const message = String(
        data?.error?.error_data?.details || data?.error?.message || `Meta API HTTP ${resp.status}`
      ).slice(0, 380);
      return { ok: false, errorCode: code, errorMessage: message };
    }
    return { ok: true, wamid: String(data?.messages?.[0]?.id || '') };
  } catch (err: any) {
    return {
      ok: false,
      errorCode: 'NETWORK_ERROR',
      errorMessage: String(err?.message || 'Network error sending media').slice(0, 380),
    };
  }
}

export async function sendWhatsAppImageByRef(params: {
  to: string;
  mediaRef: string;
  caption?: string;
}): Promise<{
  ok: boolean;
  wamid?: string;
  errorCode?: string;
  errorMessage?: string;
}> {
  const ref = String(params.mediaRef || '').trim();
  const caption = String(params.caption || '').trim().slice(0, 1024);
  if (ref.startsWith('meta:')) {
    const mediaId = ref.slice(5).trim();
    if (mediaId) {
      return sendWhatsAppMediaMessage({
        to: params.to,
        mediaType: 'image',
        mediaId,
        caption,
      });
    }
  }
  if (/^https?:\/\/\S+$/i.test(ref)) {
    const cfg = getWhatsAppEnvConfig();
    if (!cfg.configured) {
      return { ok: false, errorCode: 'NOT_CONFIGURED', errorMessage: 'WhatsApp Cloud API not configured.' };
    }
    const normalizedTo = normalizeWaPhone(params.to);
    if (!normalizedTo) {
      return { ok: false, errorCode: 'INVALID_PHONE', errorMessage: 'Invalid recipient phone number.' };
    }
    try {
      const url = `https://graph.facebook.com/${cfg.graphVersion}/${encodeURIComponent(cfg.phoneNumberId)}/messages`;
      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: normalizedTo,
          type: 'image',
          image: {
            link: ref,
            ...(caption ? { caption } : {}),
          },
        }),
      });
      const data: any = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        return {
          ok: false,
          errorCode: String(data?.error?.code || resp.status),
          errorMessage: String(
            data?.error?.error_data?.details || data?.error?.message || `Meta API HTTP ${resp.status}`
          ).slice(0, 380),
        };
      }
      return { ok: true, wamid: String(data?.messages?.[0]?.id || '') };
    } catch (err: any) {
      return { ok: false, errorCode: 'NETWORK_ERROR', errorMessage: err?.message || 'Failed to send image URL' };
    }
  }
  return sendWhatsAppTextMessage({ to: params.to, body: caption });
}

export async function downloadMediaFromMeta(mediaId: string): Promise<{
  ok: boolean;
  buffer?: Buffer;
  mimeType?: string;
  error?: string;
  status?: number;
}> {
  const cfg = getWhatsAppEnvConfig();
  if (!cfg.configured) {
    return { ok: false, status: 503, error: 'WhatsApp API not configured.' };
  }
  const cleanId = String(mediaId || '').replace(/[^a-zA-Z0-9_-]/g, '');
  if (!cleanId) {
    return { ok: false, status: 400, error: 'Invalid media ID.' };
  }

  try {
    const metaResp = await fetch(
      `https://graph.facebook.com/${cfg.graphVersion}/${encodeURIComponent(cleanId)}`,
      { headers: { Authorization: `Bearer ${cfg.accessToken}` } }
    );
    const metaData: any = await metaResp.json().catch(() => ({}));
    if (!metaResp.ok || !metaData?.url) {
      return {
        ok: false,
        status: metaResp.status || 404,
        error: metaData?.error?.message || 'Media metadata not found.',
      };
    }

    const downloadUrl = String(metaData.url);
    if (!/^https:\/\/[a-z0-9.-]*facebook\.com\//i.test(downloadUrl) && !/^https:\/\/[a-z0-9.-]*fbcdn\.net\//i.test(downloadUrl) && !/^https:\/\/[a-z0-9.-]*whatsapp\.net\//i.test(downloadUrl)) {
      return { ok: false, status: 400, error: 'Blocked unexpected media download host.' };
    }

    const fileResp = await fetch(downloadUrl, {
      headers: { Authorization: `Bearer ${cfg.accessToken}` },
    });
    if (!fileResp.ok) {
      return { ok: false, status: fileResp.status, error: 'Failed to download media bytes.' };
    }
    const rawMime = String(metaData.mime_type || fileResp.headers.get('content-type') || 'application/octet-stream')
      .split(';')[0]
      .trim()
      .toLowerCase();
    const arrayBuf = await fileResp.arrayBuffer();
    if (arrayBuf.byteLength > 20 * 1024 * 1024) {
      return { ok: false, status: 413, error: 'Media file exceeds size limit.' };
    }
    return {
      ok: true,
      buffer: Buffer.from(arrayBuf),
      mimeType: rawMime,
    };
  } catch (err: any) {
    return { ok: false, status: 500, error: String(err?.message || 'Media download error') };
  }
}

export async function markWhatsAppMessageRead(wamid: string): Promise<{ ok: boolean; error?: string }> {
  const cfg = getWhatsAppEnvConfig();
  if (!cfg.configured) return { ok: false, error: 'WhatsApp API not configured.' };
  const cleanId = String(wamid || '').trim();
  if (!cleanId) return { ok: false, error: 'Missing message ID.' };

  try {
    const url = `https://graph.facebook.com/${cfg.graphVersion}/${encodeURIComponent(cfg.phoneNumberId)}/messages`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        status: 'read',
        message_id: cleanId,
      }),
    });
    if (!resp.ok) {
      const data: any = await resp.json().catch(() => ({}));
      return { ok: false, error: data?.error?.message || `HTTP ${resp.status}` };
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: String(err?.message || 'Failed to mark read') };
  }
}

export async function getWhatsAppBusinessProfile(): Promise<{
  ok: boolean;
  profile?: {
    about: string;
    address: string;
    description: string;
    email: string;
    profilePictureUrl: string;
    websites: string[];
    vertical: string;
  };
  error?: string;
}> {
  const cfg = getWhatsAppEnvConfig();
  if (!cfg.configured) {
    return { ok: false, error: 'WhatsApp Cloud API credentials are not configured on the server.' };
  }
  try {
    const url = `https://graph.facebook.com/${cfg.graphVersion}/${encodeURIComponent(cfg.phoneNumberId)}/whatsapp_business_profile?fields=about,address,description,email,profile_picture_url,websites,vertical`;
    const resp = await fetch(url, { headers: { Authorization: `Bearer ${cfg.accessToken}` } });
    const data: any = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return { ok: false, error: data?.error?.message || `HTTP ${resp.status}` };
    }
    const row = Array.isArray(data?.data) ? data.data[0] || {} : {};
    return {
      ok: true,
      profile: {
        about: String(row.about || ''),
        address: String(row.address || ''),
        description: String(row.description || ''),
        email: String(row.email || ''),
        profilePictureUrl: String(row.profile_picture_url || ''),
        websites: Array.isArray(row.websites) ? row.websites.map((w: any) => String(w || '')) : [],
        vertical: String(row.vertical || 'OTHER'),
      },
    };
  } catch (err: any) {
    return { ok: false, error: String(err?.message || 'Failed to load business profile') };
  }
}

export async function updateWhatsAppBusinessProfile(input: {
  about?: string;
  address?: string;
  description?: string;
  email?: string;
  websites?: string[];
  vertical?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const cfg = getWhatsAppEnvConfig();
  if (!cfg.configured) {
    return { ok: false, error: 'WhatsApp Cloud API credentials are not configured on the server.' };
  }
  const websites = Array.isArray(input.websites)
    ? input.websites.map((w) => String(w || '').trim()).filter((w) => /^https?:\/\//i.test(w)).slice(0, 2)
    : undefined;

  const body: Record<string, any> = {
    messaging_product: 'whatsapp',
    ...(typeof input.about === 'string' ? { about: input.about.trim().slice(0, 139) } : {}),
    ...(typeof input.address === 'string' ? { address: input.address.trim().slice(0, 256) } : {}),
    ...(typeof input.description === 'string' ? { description: input.description.trim().slice(0, 512) } : {}),
    ...(typeof input.email === 'string' ? { email: input.email.trim().slice(0, 128) } : {}),
    ...(websites ? { websites } : {}),
    ...(typeof input.vertical === 'string' && input.vertical.trim() ? { vertical: input.vertical.trim() } : {}),
  };

  try {
    const url = `https://graph.facebook.com/${cfg.graphVersion}/${encodeURIComponent(cfg.phoneNumberId)}/whatsapp_business_profile`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    const data: any = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.success) {
      return { ok: false, error: data?.error?.message || `Failed to update profile (HTTP ${resp.status})` };
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: String(err?.message || 'Failed to update business profile') };
  }
}

export async function upsertConversationWithIncrement(params: {
  fs: WaFirestoreHelpers;
  phone: string;
  fields: Record<string, any>;
  incrementUnread?: boolean;
  authToken?: string;
}): Promise<boolean> {
  const { fs, phone, fields, incrementUnread, authToken } = params;
  const docName = `projects/${fs.projectId}/databases/${fs.databaseId}/documents/wa_conversations/${phone}`;
  const encodedFields: Record<string, any> = {};
  const fieldPaths: string[] = [];
  for (const [k, v] of Object.entries(fields)) {
    if (v !== undefined) {
      encodedFields[k] = fs.encodeValue(v);
      fieldPaths.push(k);
    }
  }
  const writeOp: Record<string, any> = {
    update: {
      name: docName,
      fields: encodedFields,
    },
    updateMask: { fieldPaths },
  };
  if (incrementUnread) {
    writeOp.updateTransforms = [
      { fieldPath: 'unreadCount', increment: { integerValue: '1' } },
    ];
  }

  try {
    const url = `https://firestore.googleapis.com/v1/projects/${fs.projectId}/databases/${fs.databaseId}/documents:commit?key=${fs.apiKey}`;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) headers['Authorization'] = `Bearer ${authToken}`;
    const resp = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ writes: [writeOp] }),
    });
    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      console.error(`[WA CONV COMMIT ERROR] ${phone} (${resp.status}):`, errText.slice(0, 350));
      recordWebhookDiagnostic({
        method: 'POST',
        status: resp.status,
        reason: 'firestore_conv_write_failed',
        detail: errText.slice(0, 220),
      });
      return false;
    }
    return true;
  } catch (err: any) {
    console.error(`[WA CONV COMMIT EXCEPTION] ${phone}:`, err?.message || err);
    recordWebhookDiagnostic({
      method: 'POST',
      status: 500,
      reason: 'firestore_conv_exception',
      detail: String(err?.message || err).slice(0, 220),
    });
    return false;
  }
}

export async function handleMetaWebhookEvents(params: {
  fs: WaFirestoreHelpers;
  payload: any;
}): Promise<{ optOutsAdded: number; receiptsSaved: number; messagesSaved: number; autoRepliesSent: number; errors: string[] }> {
  const { fs, payload } = params;
  let optOutsAdded = 0;
  let receiptsSaved = 0;
  let messagesSaved = 0;
  let autoRepliesSent = 0;
  const errors: string[] = [];

  const entries = Array.isArray(payload?.entry) ? payload.entry : [];
  for (const entry of entries) {
    const changes = Array.isArray(entry?.changes) ? entry.changes : [];
    for (const change of changes) {
      const val = change?.value || {};

      // Map profile names from contacts array
      const contactNames = new Map<string, string>();
      const contacts = Array.isArray(val?.contacts) ? val.contacts : [];
      for (const c of contacts) {
        const waId = normalizeWaPhone(c?.wa_id);
        const profileName = String(c?.profile?.name || '').trim();
        if (waId && profileName) {
          contactNames.set(waId, profileName.slice(0, 160));
        }
      }

      // 1. Delivery / Read / Failed Status Receipts
      const statuses = Array.isArray(val?.statuses) ? val.statuses : [];
      for (const st of statuses) {
        const wamid = String(st?.id || '').trim();
        const rawStatus = String(st?.status || '').toLowerCase();
        if (!wamid || !['sent', 'delivered', 'read', 'failed'].includes(rawStatus)) continue;
        const firstErr = Array.isArray(st?.errors) ? st.errors[0] : null;
        const receiptId = sanitizeReceiptId(wamid);
        const now = Date.now();
        const proof = fs.generateProof(`wa_receipt:${wamid}:${rawStatus}:${now}`);
        await fs.updateDoc('wa_message_receipts', receiptId, {
          wamid: wamid.slice(0, 200),
          phone: String(normalizeWaPhone(st?.recipient_id) || '').slice(0, 20),
          status: rawStatus,
          errorCode: firstErr ? String(firstErr.code || '').slice(0, 40) : '',
          errorMessage: firstErr
            ? String(firstErr?.error_data?.details || firstErr?.title || firstErr?.message || '').slice(0, 380)
            : '',
          serverProof: proof,
          updatedAt: now,
        });
        receiptsSaved++;
      }

      // 2. Incoming Replies, Media Messages & Opt-Out (English + Malayalam + Quick Reply button)
      const messages = Array.isArray(val?.messages) ? val.messages : [];
      for (const msg of messages) {
        const fromPhone = normalizeWaPhone(msg?.from);
        if (!fromPhone) continue;

        const wamid = String(msg?.id || '').trim();
        const msgId = sanitizeWaMessageId(wamid || `in_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
        const msgType = String(msg?.type || 'unknown').toLowerCase().slice(0, 40);
        const msgTimestampSec = Number(msg?.timestamp);
        const msgTimestamp = Number.isFinite(msgTimestampSec) && msgTimestampSec > 0
          ? Math.floor(msgTimestampSec * 1000)
          : Date.now();
        const now = Date.now();

        let textBody = '';
        let previewText = '';
        let mediaId = '';
        let mediaMimeType = '';
        let mediaFilename = '';
        let reason: 'reply_stop' | 'quick_reply_button' = 'reply_stop';

        if (msgType === 'text') {
          textBody = String(msg?.text?.body || '').slice(0, 4096);
          previewText = textBody;
        } else if (msgType === 'image') {
          mediaId = String(msg?.image?.id || '').slice(0, 200);
          mediaMimeType = String(msg?.image?.mime_type || 'image/jpeg').slice(0, 120);
          textBody = String(msg?.image?.caption || '').slice(0, 4096);
          previewText = textBody || 'Photo';
        } else if (msgType === 'document') {
          mediaId = String(msg?.document?.id || '').slice(0, 200);
          mediaMimeType = String(msg?.document?.mime_type || 'application/pdf').slice(0, 120);
          mediaFilename = String(msg?.document?.filename || 'Document').slice(0, 200);
          textBody = String(msg?.document?.caption || '').slice(0, 4096);
          previewText = textBody || mediaFilename || 'Document';
        } else if (msgType === 'audio' || msgType === 'voice') {
          mediaId = String(msg?.audio?.id || '').slice(0, 200);
          mediaMimeType = String(msg?.audio?.mime_type || 'audio/ogg').slice(0, 120);
          previewText = 'Voice message';
        } else if (msgType === 'video') {
          mediaId = String(msg?.video?.id || '').slice(0, 200);
          mediaMimeType = String(msg?.video?.mime_type || 'video/mp4').slice(0, 120);
          textBody = String(msg?.video?.caption || '').slice(0, 4096);
          previewText = textBody || 'Video';
        } else if (msgType === 'sticker') {
          mediaId = String(msg?.sticker?.id || '').slice(0, 200);
          mediaMimeType = String(msg?.sticker?.mime_type || 'image/webp').slice(0, 120);
          previewText = 'Sticker';
        } else if (msgType === 'location') {
          const loc = msg?.location || {};
          const locName = [loc.name, loc.address].filter(Boolean).join(', ');
          textBody = locName
            ? `Location: ${locName} (${loc.latitude}, ${loc.longitude})`
            : `Location: ${loc.latitude}, ${loc.longitude}`;
          previewText = locName || 'Shared location';
        } else if (msgType === 'button') {
          textBody = String(msg?.button?.text || msg?.button?.payload || '').slice(0, 4096);
          previewText = textBody || 'Button reply';
          reason = 'quick_reply_button';
        } else if (msgType === 'interactive') {
          if (msg?.interactive?.type === 'button_reply') {
            textBody = String(msg?.interactive?.button_reply?.title || msg?.interactive?.button_reply?.id || '').slice(0, 4096);
            reason = 'quick_reply_button';
          } else if (msg?.interactive?.type === 'list_reply') {
            textBody = String(msg?.interactive?.list_reply?.title || msg?.interactive?.list_reply?.id || '').slice(0, 4096);
          }
          previewText = textBody || 'Interactive reply';
        } else if (msgType === 'reaction') {
          textBody = String(msg?.reaction?.emoji || '👍').slice(0, 20);
          previewText = `Reacted ${textBody}`;
        } else {
          previewText = `Unsupported message (${msgType})`;
        }

        const replyToWamid = String(msg?.context?.id || '').slice(0, 200);
        const profileName = contactNames.get(fromPhone);
        const convProof = fs.generateProof(`wa_conv:${fromPhone}:${now}`);

        // Write parent conversation FIRST so the Firestore Master Gate exists() check succeeds
        const convOk = await upsertConversationWithIncrement({
          fs,
          phone: fromPhone,
          incrementUnread: true,
          fields: {
            phone: fromPhone,
            ...(profileName ? { contactName: profileName } : {}),
            status: 'open',
            archived: false,
            lastMessageText: previewText.slice(0, 480),
            lastMessageType: msgType,
            lastMessageDirection: 'in',
            lastMessageStatus: 'delivered',
            lastMessageAt: msgTimestamp,
            lastInboundAt: msgTimestamp,
            serverProof: convProof,
            updatedAt: now,
          },
        });

        if (convOk) {
          const msgProof = fs.generateProof(`wa_msg:${fromPhone}:${msgId}:${now}`);
          const savedMsg = await fs.updateDoc(`wa_conversations/${fromPhone}/messages`, msgId, {
            id: msgId,
            phone: fromPhone,
            ...(wamid ? { wamid: wamid.slice(0, 200) } : {}),
            direction: 'in',
            type: msgType,
            body: textBody,
            ...(mediaId ? { mediaId } : {}),
            ...(mediaMimeType ? { mediaMimeType } : {}),
            ...(mediaFilename ? { mediaFilename } : {}),
            ...(replyToWamid ? { replyToWamid } : {}),
            status: 'delivered',
            serverProof: msgProof,
            timestamp: msgTimestamp,
          });
          if (savedMsg) {
            messagesSaved++;
          } else {
            errors.push(`msg_write_failed:${fromPhone}`);
          }
        } else {
          errors.push(`conv_write_failed:${fromPhone}`);
        }

        const isOptOut = Boolean(textBody && isOptOutMessage(textBody));
        if (isOptOut) {
          recordServerOptOutInMemory(fromPhone);
          const proof = fs.generateProof(`wa_optout:${fromPhone}:${now}`);
          await fs.updateDoc('wa_opt_outs', fromPhone, {
            phone: fromPhone,
            reason,
            sourceText: textBody.slice(0, 220),
            serverProof: proof,
            optedOutAt: now,
          });
          optOutsAdded++;
          continue;
        }

        const sendAndMirrorAutoReply = async (replyText: string, sentBy: string): Promise<boolean> => {
          const trimmed = String(replyText || '').trim().slice(0, 4096);
          if (!trimmed) return false;
          const autoRes = await sendWhatsAppTextMessage({ to: fromPhone, body: trimmed, previewUrl: true });
          if (!autoRes.ok) return false;
          autoRepliesSent++;
          const sentAt = Date.now();
          const autoMsgId = sanitizeWaMessageId(autoRes.wamid || `auto_${sentAt}`);
          const autoProof = fs.generateProof(`wa_msg:${fromPhone}:${autoMsgId}:${sentAt}`);
          await fs.updateDoc(`wa_conversations/${fromPhone}/messages`, autoMsgId, {
            id: autoMsgId,
            phone: fromPhone,
            ...(autoRes.wamid ? { wamid: autoRes.wamid.slice(0, 200) } : {}),
            direction: 'out',
            type: 'text',
            body: trimmed,
            status: 'sent',
            sentBy,
            serverProof: autoProof,
            timestamp: sentAt,
          });
          const convOutProof = fs.generateProof(`wa_conv:${fromPhone}:${sentAt}`);
          await upsertConversationWithIncrement({
            fs,
            phone: fromPhone,
            fields: {
              phone: fromPhone,
              status: 'open',
              lastMessageText: trimmed.slice(0, 480),
              lastMessageType: 'text',
              lastMessageDirection: 'out',
              lastMessageStatus: 'sent',
              lastMessageAt: sentAt,
              serverProof: convOutProof,
              updatedAt: sentAt,
            },
          });
          return true;
        };

        const persistPartnerDoc = async (rec: WaPartnerRecord): Promise<void> => {
          const partnerProof = fs.generateProof(`wa_partner:${rec.phone}:${rec.step}:${rec.partnerCode}:${rec.updatedAt}`);
          const ok = await fs.updateDoc('wa_partners', rec.phone, {
            phone: rec.phone,
            name: rec.name.slice(0, 120),
            area: rec.area.slice(0, 140),
            upiId: rec.upiId.slice(0, 160),
            partnerCode: rec.partnerCode ? rec.partnerCode.toUpperCase().slice(0, 5) : '',
            step: rec.step,
            status: rec.status,
            source: rec.source,
            ...(rec.notes ? { notes: rec.notes.slice(0, 500) } : {}),
            serverProof: partnerProof,
            createdAt: rec.createdAt,
            updatedAt: rec.updatedAt,
            ...(rec.completedAt ? { completedAt: rec.completedAt } : {}),
            ...(rec.followup23hSentAt ? { followup23hSentAt: rec.followup23hSentAt } : {}),
            ...(rec.followup23hError ? { followup23hError: rec.followup23hError.slice(0, 240) } : {}),
          });
          if (!ok) {
            errors.push(`partner_write_failed:${rec.phone}`);
          }
          if (rec.step === 'completed' && isValidPartnerCode(rec.partnerCode)) {
            await upsertPartnerLookupDoc(fs, rec);
          }
        };

        const ar = autoReplyConfigCache;
        const cleanIncomingText = String(textBody || '').trim();
        const lowerIncoming = cleanIncomingText.toLowerCase();

        // 2b. Shop WhatsApp Number Verification ("Hi EaziPrint Verify my number EP4K92")
        const verifyCode = cleanIncomingText ? extractShopVerifyCodeFromMessage(cleanIncomingText) : null;
        if (verifyCode) {
          const pending =
            getPendingShopVerification(verifyCode) ||
            (await lookupShopVerificationByCode(fs, verifyCode));
          if (pending && pending.shopId) {
            const linkRes = await linkVerifiedWhatsAppToShop({
              fs,
              shopCode: verifyCode,
              shopId: pending.shopId,
              shopName: pending.shopName,
              ownerUid: pending.ownerUid,
              verifiedPhone: fromPhone,
            });
            if (linkRes.ok) {
              const confirmMsg =
                `✅ *WhatsApp Verified!*\n\nYour number (+${fromPhone}) is now linked to *${pending.shopName || 'your EaziPrints shop'}* (Code: *${verifyCode}*).\n\nYou can return to EaziPrints now to complete your plan purchase or settlement request. You'll also receive plan reminders & exclusive partner updates here.`;
              await sendAndMirrorAutoReply(confirmMsg, 'Verification Bot');
              const convNoteProof = fs.generateProof(`wa_conv:${fromPhone}:${Date.now()}`);
              await upsertConversationWithIncrement({
                fs,
                phone: fromPhone,
                fields: {
                  phone: fromPhone,
                  shopName: String(pending.shopName || '').slice(0, 160),
                  notes: `Verified Shop: ${pending.shopName} (${verifyCode}) | Shop ID: ${pending.shopId}`.slice(0, 2000),
                  status: 'resolved',
                  lastMessageAt: Date.now(),
                  serverProof: convNoteProof,
                  updatedAt: Date.now(),
                },
              });
              continue;
            } else {
              errors.push(linkRes.error || `verify_link_failed:${verifyCode}`);
              await sendAndMirrorAutoReply(
                `We received your verification code *${verifyCode}*, but couldn't finish linking it just now. Please tap *Check Status* or *Verify on WhatsApp* again in a moment.`,
                'Verification Bot'
              );
              continue;
            }
          } else {
            await sendAndMirrorAutoReply(
              `We couldn't find an active verification request for code *${verifyCode}*. Please open *EaziPrints → Plan / Settlements → Verify WhatsApp* and tap the verification button again.`,
              'Verification Bot'
            );
            continue;
          }
        }

        // 3. PARTNER-UP 2-Step Onboarding Flow (Button tap "PARTNER UP" or reply "PARTNER")
        if (ar.partnerFlowEnabled && cleanIncomingText) {
          const existingSession = partnerSessions.get(fromPhone);
          const isActiveOnboarding =
            Boolean(existingSession) && existingSession!.step !== 'completed';
          const isPartnerTrigger = isPartnerTriggerMessage(cleanIncomingText);

          if (isActiveOnboarding && isCancelFlowMessage(cleanIncomingText)) {
            const cancelled: WaPartnerRecord = {
              ...existingSession!,
              status: 'paused',
              updatedAt: Date.now(),
              notes: 'User cancelled onboarding via WhatsApp',
            };
            partnerSessions.delete(fromPhone);
            await persistPartnerDoc(cancelled);
            await sendAndMirrorAutoReply(
              'Partner registration cancelled. Reply *PARTNER* anytime when you are ready to get your unique Partner Code!',
              'Partner Bot'
            );
            continue;
          }

          if (isPartnerTrigger) {
            if (existingSession && existingSession.step === 'completed' && isValidPartnerCode(existingSession.partnerCode)) {
              if (existingSession.status === 'paused') {
                await sendAndMirrorAutoReply(
                  `Your partner account (*${existingSession.partnerCode}*) is currently paused. Reply *SUPPORT* if you'd like us to reactivate it.`,
                  'Partner Bot'
                );
                continue;
              }
              const existingMsg = buildPartnerExistingMessage(ar, existingSession);
              await sendAndMirrorAutoReply(existingMsg, 'Partner Bot');
              continue;
            }

            // Always check persistent HMAC-keyed Firestore lookup so restarts never issue a second partner code
            const persistedLookup = await fetchPartnerLookupByPhone(fs, fromPhone);
            if (persistedLookup && isValidPartnerCode(persistedLookup.partnerCode)) {
              knownPartnerCodes.add(persistedLookup.partnerCode);
              const hydrated: WaPartnerRecord = {
                phone: fromPhone,
                name: persistedLookup.name || existingSession?.name || '',
                area: persistedLookup.area || existingSession?.area || '',
                upiId: existingSession?.upiId || persistedLookup.upiMasked || '',
                partnerCode: persistedLookup.partnerCode,
                step: 'completed',
                status: persistedLookup.status,
                source: existingSession?.source || 'whatsapp_reply',
                createdAt: existingSession?.createdAt || persistedLookup.updatedAt || now,
                updatedAt: persistedLookup.updatedAt || now,
                completedAt: persistedLookup.updatedAt || now,
              };
              partnerSessions.set(fromPhone, hydrated);
              if (persistedLookup.status === 'paused') {
                await sendAndMirrorAutoReply(
                  `Your partner account (*${persistedLookup.partnerCode}*) is currently paused. Reply *SUPPORT* if you'd like us to reactivate it.`,
                  'Partner Bot'
                );
                continue;
              }
              const existingMsg = buildPartnerExistingMessage(ar, {
                name: hydrated.name,
                area: hydrated.area,
                upiId: persistedLookup.upiMasked || hydrated.upiId,
                partnerCode: hydrated.partnerCode,
              });
              await sendAndMirrorAutoReply(existingMsg, 'Partner Bot');
              continue;
            }

            // INSTANT Partner Code + Personal Referral Link generation (zero friction — no upfront form!)
            const source: 'whatsapp_button' | 'whatsapp_reply' =
              reason === 'quick_reply_button' ? 'whatsapp_button' : 'whatsapp_reply';
            const newCode = generateUniquePartnerCode();
            const instantPartner: WaPartnerRecord = {
              phone: fromPhone,
              name: existingSession?.name || '',
              area: existingSession?.area || '',
              upiId: existingSession?.upiId || '',
              partnerCode: newCode,
              step: 'completed',
              status: 'active',
              source,
              createdAt: existingSession?.createdAt || now,
              updatedAt: now,
              completedAt: now,
            };
            partnerSessions.set(fromPhone, instantPartner);
            await persistPartnerDoc(instantPartner);
            const welcomeMsg = buildPartnerWelcomeMessage(ar, instantPartner);
            await sendAndMirrorAutoReply(welcomeMsg, 'Partner Bot');
            const refLink = buildPartnerReferralLink(newCode);
            const noteProof = fs.generateProof(`wa_conv:${fromPhone}:${Date.now()}`);
            await upsertConversationWithIncrement({
              fs,
              phone: fromPhone,
              fields: {
                phone: fromPhone,
                ...(instantPartner.name ? { contactName: instantPartner.name.slice(0, 160) } : {}),
                ...(instantPartner.area ? { city: instantPartner.area.slice(0, 120) } : {}),
                notes: `Partner Code: ${newCode} | Link: ${refLink}${instantPartner.upiId ? ` | UPI: ${instantPartner.upiId}` : ''}`.slice(0, 2000),
                status: 'open',
                lastMessageAt: Date.now(),
                serverProof: noteProof,
                updatedAt: Date.now(),
              },
            });
            continue;
          }

          if (isActiveOnboarding && existingSession) {
            const parsed = parsePartnerDetailsFromMessage(cleanIncomingText, existingSession);
            const updatedRec: WaPartnerRecord = {
              ...existingSession,
              area: parsed.area,
              name: parsed.name,
              upiId: parsed.upiId,
              updatedAt: Date.now(),
            };

            if (updatedRec.area && updatedRec.name) {
              // Final safeguard before issuing a new code: verify no code already exists in Firestore lookup
              const existingLookup = await fetchPartnerLookupByPhone(fs, fromPhone);
              if (existingLookup && isValidPartnerCode(existingLookup.partnerCode)) {
                knownPartnerCodes.add(existingLookup.partnerCode);
                const reusedRec: WaPartnerRecord = {
                  ...updatedRec,
                  name: existingLookup.name || updatedRec.name,
                  area: existingLookup.area || updatedRec.area,
                  partnerCode: existingLookup.partnerCode,
                  step: 'completed',
                  status: existingLookup.status,
                  completedAt: existingLookup.updatedAt || Date.now(),
                };
                partnerSessions.set(fromPhone, reusedRec);
                const existingMsg = buildPartnerExistingMessage(ar, {
                  name: reusedRec.name,
                  area: reusedRec.area,
                  upiId: existingLookup.upiMasked || reusedRec.upiId,
                  partnerCode: existingLookup.partnerCode,
                });
                await sendAndMirrorAutoReply(existingMsg, 'Partner Bot');
                continue;
              }
              const newCode = generateUniquePartnerCode();
              const completedRec: WaPartnerRecord = {
                ...updatedRec,
                partnerCode: newCode,
                step: 'completed',
                status: 'active',
                completedAt: Date.now(),
              };
              partnerSessions.set(fromPhone, completedRec);
              await persistPartnerDoc(completedRec);
              const welcomeMsg = buildPartnerWelcomeMessage(ar, completedRec);
              await sendAndMirrorAutoReply(welcomeMsg, 'Partner Bot');
              // Save quick reference note on the conversation
              const noteProof = fs.generateProof(`wa_conv:${fromPhone}:${Date.now()}`);
              await upsertConversationWithIncrement({
                fs,
                phone: fromPhone,
                fields: {
                  phone: fromPhone,
                  contactName: completedRec.name.slice(0, 160),
                  city: completedRec.area.slice(0, 120),
                  notes: `Partner Code: ${newCode}${completedRec.upiId ? ` | UPI: ${completedRec.upiId}` : ''} | Area: ${completedRec.area}`.slice(0, 2000),
                  status: 'open',
                  lastMessageAt: Date.now(),
                  serverProof: noteProof,
                  updatedAt: Date.now(),
                },
              });
              continue;
            }

            // Still missing Area or Name — never ask for UPI ID during initial registration
            const missing: string[] = [];
            if (!updatedRec.area) missing.push('*Area / City* (e.g. Kochi)');
            if (!updatedRec.name) missing.push('*Full Name* (e.g. Rahul Nair)');

            updatedRec.step = !updatedRec.area ? 'awaiting_area' : 'awaiting_name';

            partnerSessions.set(fromPhone, updatedRec);
            await persistPartnerDoc(updatedRec);

            const gotParts: string[] = [];
            if (updatedRec.area) gotParts.push(`Area: ${updatedRec.area}`);
            if (updatedRec.name) gotParts.push(`Name: ${updatedRec.name}`);
            const promptMsg =
              (gotParts.length ? `Got it ✅ (${gotParts.join(' | ')})\n\n` : '') +
              `Please reply with your ${missing.join(', ')} so I can send your unique *Partner Code* right away.`;
            await sendAndMirrorAutoReply(promptMsg, 'Partner Bot');
            continue;
          }

          // 3b. Capture Name, Place & UPI ID when a completed partner replies (e.g. after ₹400 commission approval)
          const capturedUpi = extractPayoutUpiFromReply(cleanIncomingText);
          if (capturedUpi) {
            let completedPartner: WaPartnerRecord | null =
              existingSession && existingSession.step === 'completed' && isValidPartnerCode(existingSession.partnerCode)
                ? existingSession
                : null;
            if (!completedPartner) {
              const persistedLookup = await fetchPartnerLookupByPhone(fs, fromPhone);
              if (persistedLookup && isValidPartnerCode(persistedLookup.partnerCode)) {
                knownPartnerCodes.add(persistedLookup.partnerCode);
                completedPartner = {
                  phone: fromPhone,
                  name: persistedLookup.name || '',
                  area: persistedLookup.area || '',
                  upiId: persistedLookup.upiMasked || '',
                  partnerCode: persistedLookup.partnerCode,
                  step: 'completed',
                  status: persistedLookup.status,
                  source: 'whatsapp_reply',
                  createdAt: persistedLookup.updatedAt || now,
                  updatedAt: now,
                  completedAt: persistedLookup.updatedAt || now,
                };
              }
            }
            if (completedPartner) {
              // Parse optional Name and Place sent alongside the UPI ID (e.g. "Rahul Nair, Kochi, rahul@okicici")
              const parsedPayout = parsePartnerDetailsFromMessage(cleanIncomingText, {
                area: '',
                name: '',
                upiId: capturedUpi,
                step: 'awaiting_details',
              });
              // Support both "Name, Place, UPI" and "Place, Name, UPI" — prefer labeled values if provided
              const nextName = (parsedPayout.name || completedPartner.name || '').trim().slice(0, 120);
              const nextArea = (parsedPayout.area || completedPartner.area || '').trim().slice(0, 140);
              const withUpi: WaPartnerRecord = {
                ...completedPartner,
                name: nextName,
                area: nextArea,
                upiId: capturedUpi,
                updatedAt: Date.now(),
              };
              partnerSessions.set(fromPhone, withUpi);
              await persistPartnerDoc(withUpi);
              const noteProof = fs.generateProof(`wa_conv:${fromPhone}:${Date.now()}`);
              await upsertConversationWithIncrement({
                fs,
                phone: fromPhone,
                fields: {
                  phone: fromPhone,
                  ...(withUpi.name ? { contactName: withUpi.name.slice(0, 160) } : {}),
                  ...(withUpi.area ? { city: withUpi.area.slice(0, 120) } : {}),
                  notes: `Partner Code: ${withUpi.partnerCode} | UPI: ${capturedUpi}${withUpi.name ? ` | Name: ${withUpi.name}` : ''}${withUpi.area ? ` | Place: ${withUpi.area}` : ''}`.slice(0, 2000),
                  status: 'open',
                  lastMessageAt: Date.now(),
                  serverProof: noteProof,
                  updatedAt: Date.now(),
                },
              });
              const savedLines = [`UPI: *${capturedUpi}*`];
              if (withUpi.name) savedLines.push(`Name: *${withUpi.name}*`);
              if (withUpi.area) savedLines.push(`Place: *${withUpi.area}*`);
              await sendAndMirrorAutoReply(
                `✅ *Payout Details Saved!*\n\n${savedLines.join('\n')}\nPartner Code: *${withUpi.partnerCode}*\n\nWe send money directly to your UPI ID after a referred shop changes to a *₹499+ paid plan*. Thank you for partnering with EaziPrints!`,
                'Partner Bot'
              );
              continue;
            }
          }
        }

        // 4. All-Enquiry Keyword Auto-Replies (10 min cooldown per phone+rule)
        if (ar.enquiryRepliesEnabled && cleanIncomingText) {
          const matchedRule = ar.enquiryRules.find((rule) => {
            if (!rule.enabled || !rule.keywords?.length || !rule.reply?.trim()) return false;
            return rule.keywords.some((kw) => {
              const cleanKw = String(kw || '').trim().toLowerCase();
              if (!cleanKw) return false;
              return lowerIncoming.includes(cleanKw);
            });
          });
          if (matchedRule) {
            const ruleKey = `${fromPhone}:${matchedRule.id}`;
            const lastRuleAt = lastRuleReplySentAt.get(ruleKey) || 0;
            if (now - lastRuleAt > 10 * 60 * 1000) {
              const videoUrl = resolveEffectiveVideoUrl(ar);
              const rendered = matchedRule.reply
                .replace(/\{\{\s*VIDEO_URL\s*\}\}/gi, videoUrl)
                .trim();
              const ok = await sendAndMirrorAutoReply(rendered, `Auto-Reply (${matchedRule.label})`);
              if (ok) {
                lastRuleReplySentAt.set(ruleKey, now);
                if (matchedRule.id === 'support_help') {
                  const pProof = fs.generateProof(`wa_conv:${fromPhone}:${Date.now()}`);
                  await upsertConversationWithIncrement({
                    fs,
                    phone: fromPhone,
                    fields: {
                      phone: fromPhone,
                      status: 'pending',
                      lastMessageAt: Date.now(),
                      serverProof: pProof,
                      updatedAt: Date.now(),
                    },
                  });
                }
                continue;
              }
            } else {
              continue;
            }
          }
        }

        // 5. Greeting / Away / Fallback Enquiry auto-reply
        const lastSent = lastAutoReplySentAt.get(fromPhone) || 0;
        if ((ar.greetingEnabled || ar.awayEnabled) && now - lastSent > 12 * 60 * 60 * 1000) {
          const inHours = isWithinBusinessHoursIst(ar.hoursStart, ar.hoursEnd, now);
          const replyText = !inHours && ar.awayEnabled && ar.awayText.trim()
            ? ar.awayText.trim()
            : ar.greetingEnabled && ar.greetingText.trim()
            ? ar.greetingText.trim()
            : '';

          if (replyText) {
            const ok = await sendAndMirrorAutoReply(replyText, 'Auto-Reply');
            if (ok) {
              lastAutoReplySentAt.set(fromPhone, now);
              continue;
            }
          }
        }

        if (ar.fallbackEnquiryEnabled && ar.fallbackEnquiryText.trim() && cleanIncomingText) {
          const lastFb = lastFallbackReplySentAt.get(fromPhone) || 0;
          if (now - lastFb > 6 * 60 * 60 * 1000) {
            const ok = await sendAndMirrorAutoReply(ar.fallbackEnquiryText.trim(), 'Auto-Reply (Menu)');
            if (ok) {
              lastFallbackReplySentAt.set(fromPhone, now);
            }
          }
        }
      }
    }
  }

  return { optOutsAdded, receiptsSaved, messagesSaved, autoRepliesSent, errors };
}

