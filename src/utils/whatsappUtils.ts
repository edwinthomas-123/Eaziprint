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
