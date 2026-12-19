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
  encodeValue: (val: any) => any;
  decodeDoc: (doc: any) => any;
  generateProof: (payload: string) => string;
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
  rawBody: string,
  signatureHeader: string,
  appSecret: string
): boolean {
  if (!rawBody || !signatureHeader || !appSecret) return false;
  const prefix = 'sha256=';
  if (!signatureHeader.startsWith(prefix)) return false;
  const received = signatureHeader.slice(prefix.length).trim();
  if (!/^[a-f0-9]{64}$/i.test(received)) return false;
  const expected = crypto.createHmac('sha256', appSecret).update(rawBody, 'utf8').digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(received, 'hex'));
  } catch {
    return false;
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
  if (params.headerMediaUrl && /^https:\/\//i.test(params.headerMediaUrl.trim())) {
    const cleanUrl = params.headerMediaUrl.trim();
    if (headerFmt === 'IMAGE') {
      components.push({
        type: 'header',
        parameters: [{ type: 'image', image: { link: cleanUrl } }],
      });
    } else if (headerFmt === 'DOCUMENT') {
      components.push({
        type: 'header',
        parameters: [{ type: 'document', document: { link: cleanUrl } }],
      });
    } else if (headerFmt === 'VIDEO') {
      components.push({
        type: 'header',
        parameters: [{ type: 'video', video: { link: cleanUrl } }],
      });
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

async function listFirestoreCollection(
  fs: WaFirestoreHelpers,
  collectionPath: string,
  authToken?: string,
  pageSize: number = 300
): Promise<Array<{ id: string; data: any }>> {
  const results: Array<{ id: string; data: any }> = [];
  let pageToken = '';
  for (let i = 0; i < 20; i++) {
    const tokenParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
    const url = `https://firestore.googleapis.com/v1/projects/${fs.projectId}/databases/${fs.databaseId}/documents/${collectionPath}?pageSize=${pageSize}${tokenParam}&key=${fs.apiKey}`;
    const headers: Record<string, string> = {};
    if (authToken) headers['Authorization'] = `Bearer ${authToken}`;
    const resp = await fetch(url, { headers });
    if (!resp.ok) break;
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
}) {
  const { fs, campaignId, authToken } = params;
  const existing = activeCampaignState.get(campaignId);
  if (existing?.running) return { started: false, reason: 'already_running' };

  const state = { paused: false, cancelled: false, running: true };
  activeCampaignState.set(campaignId, state);

  // Fire and forget loop so the HTTP response returns immediately
  (async () => {
    try {
      const campaign = await fs.getDoc('wa_campaigns', campaignId, authToken);
      if (!campaign) return;

      const templateName = String(campaign.templateName || '');
      const templateLanguage = String(campaign.templateLanguage || 'en');
      const headerMediaUrl = String(campaign.headerMediaUrl || '');
      const sendIntervalMs = Math.max(800, Math.min(30000, Number(campaign.sendIntervalMs) || 1500));
      const dailyCap = Math.max(1, Math.min(100000, Number(campaign.dailyCap) || 250));

      const templateKey = sanitizeTemplateKey(templateName, templateLanguage);
      const cachedTpl = await fs.getDoc('wa_templates_cache', templateKey, authToken);
      const headerFormat = String(cachedTpl?.headerFormat || 'NONE');

      // Load fresh global opt-out suppression list before sending
      const optOuts = await listFirestoreCollection(fs, 'wa_opt_outs', authToken);
      for (const o of optOuts) {
        const p = normalizeWaPhone(o.id);
        if (p) serverOptOutCache.add(p);
      }

      const recipientPath = `wa_campaigns/${campaignId}/recipients`;
      const allRecipients = await listFirestoreCollection(fs, recipientPath, authToken, 500);
      const counts = computeCountsFromRecipients(allRecipients);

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
              updatedAt: Date.now(),
            },
            authToken
          );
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
              updatedAt: Date.now(),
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
                updatedAt: Date.now(),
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

  return { started: true };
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
}): Promise<{ updated: number; counts: WaCampaignCounts }> {
  const { fs, campaignId, authToken } = params;
  const recipientPath = `wa_campaigns/${campaignId}/recipients`;
  const [recipients, receipts] = await Promise.all([
    listFirestoreCollection(fs, recipientPath, authToken, 500),
    listFirestoreCollection(fs, 'wa_message_receipts', authToken, 500),
  ]);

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
  }

  const counts = computeCountsFromRecipients(recipients);
  await fs.updateDoc('wa_campaigns', campaignId, { counts, updatedAt: Date.now() }, authToken);
  return { updated, counts };
}

export async function handleMetaWebhookEvents(params: {
  fs: WaFirestoreHelpers;
  payload: any;
}): Promise<{ optOutsAdded: number; receiptsSaved: number }> {
  const { fs, payload } = params;
  let optOutsAdded = 0;
  let receiptsSaved = 0;

  const entries = Array.isArray(payload?.entry) ? payload.entry : [];
  for (const entry of entries) {
    const changes = Array.isArray(entry?.changes) ? entry.changes : [];
    for (const change of changes) {
      const val = change?.value || {};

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

      // 2. Incoming Replies & Opt-Out (English + Malayalam + Quick Reply button)
      const messages = Array.isArray(val?.messages) ? val.messages : [];
      for (const msg of messages) {
        const fromPhone = normalizeWaPhone(msg?.from);
        if (!fromPhone) continue;
        let textBody = '';
        let reason: 'reply_stop' | 'quick_reply_button' = 'reply_stop';
        if (msg?.type === 'text') {
          textBody = String(msg?.text?.body || '');
        } else if (msg?.type === 'button') {
          textBody = String(msg?.button?.text || msg?.button?.payload || '');
          reason = 'quick_reply_button';
        } else if (msg?.type === 'interactive' && msg?.interactive?.type === 'button_reply') {
          textBody = String(msg?.interactive?.button_reply?.title || msg?.interactive?.button_reply?.id || '');
          reason = 'quick_reply_button';
        }

        if (textBody && isOptOutMessage(textBody)) {
          recordServerOptOutInMemory(fromPhone);
          const now = Date.now();
          const proof = fs.generateProof(`wa_optout:${fromPhone}:${now}`);
          await fs.updateDoc('wa_opt_outs', fromPhone, {
            phone: fromPhone,
            reason,
            sourceText: textBody.slice(0, 220),
            serverProof: proof,
            optedOutAt: now,
          });
          optOutsAdded++;
        }
      }
    }
  }

  return { optOutsAdded, receiptsSaved };
}
