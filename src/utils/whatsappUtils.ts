export interface WaLeadRecord {
  phone: string;
  name: string;
  shopName: string;
  city: string;
  language: string;
  optedIn: boolean;
  sourceFile: string;
  createdAt: number;
  updatedAt: number;
}

export interface WaOptOutRecord {
  phone: string;
  reason: 'reply_stop' | 'quick_reply_button' | 'admin_manual' | 'meta_blocked';
  sourceText?: string;
  campaignId?: string;
  optedOutAt: number;
}

export interface WaTemplateRecord {
  key: string;
  name: string;
  language: string;
  category: string;
  status: string;
  qualityScore?: string;
  bodyText?: string;
  footerText?: string;
  headerFormat?: string;
  variableCount?: number;
  buttons?: Array<{ type: string; text: string }>;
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

export interface WaCampaignRecord {
  id: string;
  name: string;
  templateName: string;
  templateLanguage: string;
  templateCategory?: string;
  headerMediaUrl?: string;
  variableMapping?: string[];
  fallbackValues?: string[];
  status: 'draft' | 'queued' | 'running' | 'paused' | 'completed' | 'cancelled' | 'halted_error';
  sendIntervalMs?: number;
  dailyCap?: number;
  estimatedCostInr?: number;
  counts?: WaCampaignCounts;
  optInConfirmed: boolean;
  lastError?: string;
  createdBy?: string;
  createdAt: number;
  updatedAt: number;
}

export interface WaRecipientRecord {
  phone: string;
  name?: string;
  shopName?: string;
  city?: string;
  resolvedParams?: string[];
  status: 'queued' | 'processing' | 'sent' | 'delivered' | 'read' | 'failed' | 'skipped';
  wamid?: string;
  errorCode?: string;
  errorMessage?: string;
  attempts?: number;
  updatedAt: number;
}

export interface WaEnquiryRule {
  id: string;
  label: string;
  keywords: string[];
  reply: string;
  enabled: boolean;
}

export interface WaAutomationConfig {
  greetingEnabled: boolean;
  greetingText: string;
  awayEnabled: boolean;
  awayText: string;
  hoursStart: string;
  hoursEnd: string;
  partnerFlowEnabled: boolean;
  partnerVideoUrl: string;
  partnerCommissionInfo: string;
  partnerAskDetailsText: string;
  partnerSuccessTemplate: string;
  partnerFollowup23hEnabled?: boolean;
  partnerFollowup23hText?: string;
  partnerFollowup23hImageUrl?: string;
  enquiryRepliesEnabled: boolean;
  enquiryRules: WaEnquiryRule[];
  fallbackEnquiryEnabled: boolean;
  fallbackEnquiryText: string;
  expiryReminderEnabled?: boolean;
  expiryReminderText?: string;
  expiryReminderTemplateName?: string;
  expiryReminderTemplateLang?: string;
  updatedAt?: number;
}

export type WaPartnerStep =
  | 'awaiting_details'
  | 'awaiting_area'
  | 'awaiting_name'
  | 'awaiting_upi'
  | 'completed';

export interface WaPartnerRecord {
  phone: string;
  name?: string;
  area?: string;
  upiId?: string;
  partnerCode?: string;
  step: WaPartnerStep;
  status: 'active' | 'paused';
  source?: 'whatsapp_button' | 'whatsapp_reply' | 'admin_manual';
  notes?: string;
  createdAt: number;
  updatedAt: number;
  completedAt?: number;
  followup23hSentAt?: number;
  followup23hError?: string;
}

export function buildPartnerReferralLink(code: string): string {
  const clean = String(code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (!clean) return '';
  return `https://www.eaziprints.com/shop-setup?ref=${encodeURIComponent(clean)}`;
}

export const INDIA_MARKETING_RATE_INR = 0.8631;
export const INDIA_GST_RATE = 0.18;

export function normalizeWaPhoneClient(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  let str = String(raw).trim();
  if (!str) return null;
  // Handle Excel numeric scientific notation like "9.19847E+11"
  if (/^\d+(\.\d+)?e\+\d+$/i.test(str)) {
    const num = Number(str);
    if (Number.isFinite(num)) str = Math.round(num).toString();
  }
  const digits = str.replace(/\D+/g, '');
  if (!digits) return null;
  if (digits.length === 10 && /^[6-9]/.test(digits)) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0') && /^[6-9]/.test(digits.slice(1))) {
    return `91${digits.slice(1)}`;
  }
  if (digits.length === 12 && digits.startsWith('91') && /^[6-9]/.test(digits.slice(2))) {
    return digits;
  }
  if (digits.length >= 8 && digits.length <= 15) return digits;
  return null;
}

export function parseOptInFlag(raw: unknown): boolean {
  if (typeof raw === 'boolean') return raw;
  const val = String(raw ?? '').trim().toLowerCase();
  if (!val) return true; // Default opted-in when cell is blank; admin confirms consent before send
  if (['no', 'false', '0', 'n', 'unsubscribed', 'opt out', 'opt-out', 'optout', 'stop', 'paused', 'blocked', 'dnd'].includes(val)) {
    return false;
  }
  return true;
}

export function resolveTemplateBodyPreview(
  bodyText: string,
  params: string[]
): string {
  return String(bodyText || '').replace(/\{\{\s*(\d+)\s*\}\}/g, (_, idxStr) => {
    const idx = Number(idxStr) - 1;
    const val = params[idx];
    return val && val.trim() ? val.trim() : `{{${idxStr}}}`;
  });
}

export function templateHasOptOutHint(template: WaTemplateRecord | null): boolean {
  if (!template) return false;
  const combined = `${template.bodyText || ''} ${template.footerText || ''} ${(template.buttons || [])
    .map((b) => b.text)
    .join(' ')}`.toLowerCase();
  return (
    combined.includes('stop') ||
    combined.includes('unsubscribe') ||
    combined.includes('opt out') ||
    combined.includes('opt-out') ||
    combined.includes('നിർത്തുക') ||
    combined.includes('വേണ്ട') ||
    combined.includes('സ്റ്റോപ്പ്')
  );
}

export function estimateCampaignCostInr(recipientCount: number, category?: string): number {
  const cat = String(category || 'MARKETING').toUpperCase();
  const baseRate = cat === 'MARKETING' ? INDIA_MARKETING_RATE_INR : 0.115;
  return Number((recipientCount * baseRate * (1 + INDIA_GST_RATE)).toFixed(2));
}

export function formatWaLanguage(code: string): string {
  const c = String(code || '').toLowerCase();
  if (c === 'ml' || c.startsWith('ml_')) return 'Malayalam (ml)';
  if (c === 'en' || c === 'en_us' || c === 'en_gb') return `English (${code})`;
  if (c === 'hi' || c.startsWith('hi_')) return `Hindi (${code})`;
  if (c === 'ta' || c.startsWith('ta_')) return `Tamil (${code})`;
  return code || 'en';
}

export function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const esc = (v: string | number) => {
    const s = String(v ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const csv = '\uFEFF' + [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export const PARTNER_CODE_REGEX = /^[A-Z]{2}[0-9]{3}$/;
export const UPI_ID_REGEX = /^[a-zA-Z0-9._\-]{2,128}@[a-zA-Z0-9.\-]{2,64}$/;

export function isValidPartnerCode(code: string): boolean {
  return PARTNER_CODE_REGEX.test(String(code || '').trim().toUpperCase());
}

export function formatPartnerCode(code: string): string {
  return String(code || '').trim().toUpperCase().slice(0, 5);
}

export function isValidUpiId(upi: string): boolean {
  return UPI_ID_REGEX.test(String(upi || '').trim());
}

export function sanitizeHttpUrl(raw: string): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^https?:\/\/\S+$/i.test(s)) return s.slice(0, 500);
  return '';
}

