import nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { AGENT_VERSION } from './windowsAgentTemplate.js';

export type MailboxKey = 'info' | 'noreply' | 'sales' | 'edwinthomas';

export type MailTriggerKey =
  | 'planPurchased'
  | 'planRenewed'
  | 'shopVerified'
  | 'settlementPaid'
  | 'storeOrders'
  | 'printOrders'
  | 'adminAlerts';

export type MailEventType =
  | 'STORE_ORDER'
  | 'PARTNER_SUBSCRIPTION'
  | 'SHOP_VERIFICATION'
  | 'SETTLEMENT_PAYOUT'
  | 'PRINT_ORDER'
  | 'SALES_UPDATE'
  | 'DIRECT_MAIL'
  | 'ADMIN_ALERT'
  | 'TEST';

export type OutboundTransport = 'resend' | 'brevo' | 'mailjet' | 'smtp' | 'simulated';

export interface MailboxIdentity {
  key: MailboxKey;
  address: string;
  displayName: string;
  role: string;
  signature: string;
  replyTo?: string;
}

export interface MailConfig {
  domain: string;
  // OpenInbox instance (https://github.com/sums001/OpenInbox) on Cloudflare Workers + D1
  openInboxUrl: string;
  openInboxApiKey: string;
  // Preferred outbound sending order (with automatic failover across all configured providers)
  preferredProvider: 'auto' | 'resend' | 'brevo' | 'mailjet' | 'smtp';
  // Free-tier HTTPS transactional APIs (recommended for Cloud Run / Vercel where SMTP ports are blocked)
  resendApiKey: string;
  brevoApiKey: string;
  mailjetApiKey: string;
  mailjetSecretKey: string;
  // Optional generic SMTP fallback
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  smtpPass: string;
  // 4 pre-configured eaziprints.com mailboxes
  mailboxes: Record<MailboxKey, MailboxIdentity>;
  // Auto-send triggers
  triggers: Record<MailTriggerKey, boolean>;
}

export interface MailLogEntry {
  id: string;
  timestamp: number;
  from: string;
  mailboxKey: MailboxKey;
  to: string;
  subject: string;
  type: MailEventType;
  transport: OutboundTransport;
  status: 'SENT' | 'SIMULATED' | 'FAILED';
  messageId?: string;
  error?: string;
}

export const MAILBOX_KEYS: MailboxKey[] = ['info', 'noreply', 'sales', 'edwinthomas'];

const DATA_DIR = process.env.VERCEL ? os.tmpdir() : process.cwd();
const CREDENTIALS_FILE = path.resolve(DATA_DIR, 'openinbox-mail-config.json');
const LOGS_FILE = path.resolve(DATA_DIR, 'mail-logs.json');

const DEFAULT_MAILBOXES: Record<MailboxKey, MailboxIdentity> = {
  info: {
    key: 'info',
    address: 'info@eaziprints.com',
    displayName: 'EaziPrints Support',
    role: 'Shop Verification, Onboarding & Customer Support',
    signature: 'EaziPrints Partner & Customer Care · info@eaziprints.com',
  },
  noreply: {
    key: 'noreply',
    address: 'noreply@eaziprints.com',
    displayName: 'EaziPrints Notifications',
    role: 'Automated Print Order Receipts & System Alerts',
    signature: 'Automated message from EaziPrints (replies go to info@eaziprints.com)',
    replyTo: 'info@eaziprints.com',
  },
  sales: {
    key: 'sales',
    address: 'sales@eaziprints.com',
    displayName: 'EaziPrints Sales',
    role: 'Plans, Upgrades, App Updates & Partner Store',
    signature: 'EaziPrints Partner Growth & Sales Team · sales@eaziprints.com',
  },
  edwinthomas: {
    key: 'edwinthomas',
    address: 'edwinthomas@eaziprints.com',
    displayName: 'Edwin Thomas · EaziPrints',
    role: 'Weekly Payouts, Executive Desk & Admin Alerts',
    signature: 'Edwin Thomas · Founder, EaziPrints · edwinthomas@eaziprints.com',
  },
};

const OWNER_ALERT_EMAIL = 'edwinmoothedan2006@gmail.com';

const DEFAULT_TRIGGERS: Record<MailTriggerKey, boolean> = {
  planPurchased: true,
  planRenewed: true,
  shopVerified: true,
  settlementPaid: true,
  storeOrders: true,
  printOrders: false,
  adminAlerts: true,
};

const DEFAULT_CONFIG: MailConfig = {
  domain: 'eaziprints.com',
  openInboxUrl: (process.env.OPENINBOX_URL || 'https://mail.eaziprints.com').trim().replace(/\/+$/, ''),
  openInboxApiKey: (process.env.OPENINBOX_API_KEY || '').trim(),
  preferredProvider: 'auto',
  resendApiKey: (process.env.RESEND_API_KEY || '').trim(),
  brevoApiKey: (process.env.BREVO_API_KEY || '').trim(),
  mailjetApiKey: (process.env.MAILJET_API_KEY || '').trim(),
  mailjetSecretKey: (process.env.MAILJET_SECRET_KEY || '').trim(),
  smtpHost: (process.env.SMTP_HOST || '').trim(),
  smtpPort: Number(process.env.SMTP_PORT || 465) || 465,
  smtpSecure: String(process.env.SMTP_SECURE || 'true').toLowerCase() !== 'false',
  smtpUser: (process.env.SMTP_USER || '').trim(),
  smtpPass: (process.env.SMTP_PASS || '').trim(),
  mailboxes: DEFAULT_MAILBOXES,
  triggers: DEFAULT_TRIGGERS,
};

export function normalizeMailboxKey(raw?: string | null): MailboxKey {
  const key = String(raw || '').trim().toLowerCase();
  if (key === 'info') return 'info';
  if (key === 'noreply' || key === 'no-reply' || key === 'no_reply') return 'noreply';
  if (key === 'sales') return 'sales';
  if (key === 'edwinthomas' || key === 'edwin') return 'edwinthomas';
  return 'info';
}

function cloneDefaultMailboxes(): Record<MailboxKey, MailboxIdentity> {
  return {
    info: { ...DEFAULT_MAILBOXES.info },
    noreply: { ...DEFAULT_MAILBOXES.noreply },
    sales: { ...DEFAULT_MAILBOXES.sales },
    edwinthomas: { ...DEFAULT_MAILBOXES.edwinthomas },
  };
}

function loadConfig(): MailConfig {
  try {
    if (fs.existsSync(CREDENTIALS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(CREDENTIALS_FILE, 'utf-8'));
      const mergedMailboxes = cloneDefaultMailboxes();
      for (const key of MAILBOX_KEYS) {
        if (parsed?.mailboxes?.[key]) {
          mergedMailboxes[key] = { ...mergedMailboxes[key], ...parsed.mailboxes[key] };
        }
      }
      return {
        ...DEFAULT_CONFIG,
        ...parsed,
        mailboxes: mergedMailboxes,
        triggers: { ...DEFAULT_TRIGGERS, ...(parsed?.triggers || {}) },
      };
    }
  } catch (err) {
    console.warn('[OpenInbox Mail] Failed to read config file, using defaults:', err);
  }
  return {
    ...DEFAULT_CONFIG,
    mailboxes: cloneDefaultMailboxes(),
    triggers: { ...DEFAULT_TRIGGERS },
  };
}

function loadLogs(): MailLogEntry[] {
  try {
    if (fs.existsSync(LOGS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(LOGS_FILE, 'utf-8'));
      if (Array.isArray(parsed)) return parsed.slice(0, 150);
    }
  } catch {}
  return [];
}

let currentConfig: MailConfig = loadConfig();
let smtpTransporter: Transporter | null = null;
let recentLogs: MailLogEntry[] = loadLogs();

function persistLogs() {
  try {
    fs.writeFileSync(LOGS_FILE, JSON.stringify(recentLogs.slice(0, 150), null, 2), 'utf-8');
  } catch {}
}

function appendMailLog(entry: MailLogEntry) {
  recentLogs.unshift(entry);
  if (recentLogs.length > 150) recentLogs = recentLogs.slice(0, 150);
  persistLogs();
}

function saveConfig(updated: Partial<MailConfig>) {
  const nextMailboxes = cloneDefaultMailboxes();
  for (const key of MAILBOX_KEYS) {
    nextMailboxes[key] = {
      ...currentConfig.mailboxes[key],
      ...(updated.mailboxes?.[key] || {}),
    };
  }
  currentConfig = {
    ...currentConfig,
    ...updated,
    mailboxes: nextMailboxes,
    triggers: { ...currentConfig.triggers, ...(updated.triggers || {}) },
  };
  try {
    fs.writeFileSync(CREDENTIALS_FILE, JSON.stringify(currentConfig, null, 2), { encoding: 'utf-8', mode: 0o600 });
  } catch (err) {
    console.error('[OpenInbox Mail] Failed to write config file:', err);
  }
  initTransporter();
}

function isSafeExternalHttpUrl(rawUrl: string): string | null {
  const trimmed = (rawUrl || '').trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const h = parsed.hostname.toLowerCase();
    if (
      h === 'localhost' ||
      h === '127.0.0.1' ||
      h === '0.0.0.0' ||
      h === '::1' ||
      h.startsWith('169.254.') ||
      h.startsWith('10.') ||
      h.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(h) ||
      h === 'metadata.google.internal'
    ) {
      return null;
    }
    return `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`;
  } catch {
    return null;
  }
}

function isResendReady(): boolean {
  return Boolean(currentConfig.resendApiKey && currentConfig.resendApiKey.trim());
}

function isBrevoReady(): boolean {
  return Boolean(currentConfig.brevoApiKey && currentConfig.brevoApiKey.trim());
}

function isMailjetReady(): boolean {
  return Boolean(
    currentConfig.mailjetApiKey &&
      currentConfig.mailjetApiKey.trim() &&
      currentConfig.mailjetSecretKey &&
      currentConfig.mailjetSecretKey.trim()
  );
}

function isSmtpReady(): boolean {
  return Boolean(
    currentConfig.smtpHost &&
      currentConfig.smtpHost.trim() &&
      currentConfig.smtpUser &&
      currentConfig.smtpUser.trim() &&
      currentConfig.smtpPass &&
      currentConfig.smtpPass.trim()
  );
}

export function initTransporter(): Transporter | null {
  try {
    if (isSmtpReady()) {
      const port = Number(currentConfig.smtpPort || 465);
      smtpTransporter = nodemailer.createTransport({
        host: currentConfig.smtpHost.trim(),
        port,
        secure: currentConfig.smtpSecure ?? port === 465,
        auth: {
          user: currentConfig.smtpUser.trim(),
          pass: currentConfig.smtpPass.trim(),
        },
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 15000,
      });
    } else {
      smtpTransporter = null;
    }

    const readyList = [
      isResendReady() ? 'Resend' : null,
      isBrevoReady() ? 'Brevo' : null,
      isMailjetReady() ? 'Mailjet' : null,
      isSmtpReady() ? 'SMTP' : null,
    ].filter(Boolean);

    if (readyList.length > 0) {
      console.log(`[OpenInbox Mail] Active outbound providers (auto-failover): ${readyList.join(' -> ')}`);
    } else {
      console.log('[OpenInbox Mail] Ready in queue mode. Add a Resend/Brevo/Mailjet API key or SMTP inside Admin -> Mail & Updates -> OpenInbox Setup.');
    }

    return smtpTransporter;
  } catch (err: any) {
    console.error('[OpenInbox Mail] SMTP init warning:', err?.message || err);
    smtpTransporter = null;
    return null;
  }
}

initTransporter();

// ==========================================
// OUTBOUND PROVIDERS (OpenInbox-compatible failover)
// ==========================================
function splitEmailList(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.includes('@'));
}

async function sendViaResend(params: {
  fromAddress: string;
  fromName: string;
  to: string;
  bcc?: string;
  replyTo?: string;
  subject: string;
  html: string;
  text: string;
}): Promise<{ ok: boolean; messageId?: string; error?: string }> {
  if (!isResendReady()) return { ok: false, error: 'Resend API key not configured' };
  const toList = splitEmailList(params.to);
  const bccList = splitEmailList(params.bcc);
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${currentConfig.resendApiKey.trim()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: `${params.fromName} <${params.fromAddress}>`,
        to: toList,
        ...(bccList.length > 0 ? { bcc: bccList } : {}),
        ...(params.replyTo ? { reply_to: params.replyTo } : {}),
        subject: params.subject,
        html: params.html,
        text: params.text,
      }),
      signal: AbortSignal.timeout(12000),
    });
    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, error: data?.message || data?.error || `Resend HTTP ${res.status}` };
    }
    return { ok: true, messageId: data?.id || `resend_${Date.now()}` };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Resend request failed' };
  }
}

async function sendViaBrevo(params: {
  fromAddress: string;
  fromName: string;
  to: string;
  bcc?: string;
  replyTo?: string;
  subject: string;
  html: string;
  text: string;
}): Promise<{ ok: boolean; messageId?: string; error?: string }> {
  if (!isBrevoReady()) return { ok: false, error: 'Brevo API key not configured' };
  const toList = splitEmailList(params.to).map((email) => ({ email }));
  const bccList = splitEmailList(params.bcc).map((email) => ({ email }));
  try {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': currentConfig.brevoApiKey.trim(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        sender: { name: params.fromName, email: params.fromAddress },
        to: toList,
        ...(bccList.length > 0 ? { bcc: bccList } : {}),
        ...(params.replyTo ? { replyTo: { email: params.replyTo } } : {}),
        subject: params.subject,
        htmlContent: params.html,
        textContent: params.text,
      }),
      signal: AbortSignal.timeout(12000),
    });
    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, error: data?.message || `Brevo HTTP ${res.status}` };
    }
    return { ok: true, messageId: data?.messageId || `brevo_${Date.now()}` };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Brevo request failed' };
  }
}

async function sendViaMailjet(params: {
  fromAddress: string;
  fromName: string;
  to: string;
  bcc?: string;
  replyTo?: string;
  subject: string;
  html: string;
  text: string;
}): Promise<{ ok: boolean; messageId?: string; error?: string }> {
  if (!isMailjetReady()) return { ok: false, error: 'Mailjet API credentials not configured' };
  const auth = Buffer.from(
    `${currentConfig.mailjetApiKey.trim()}:${currentConfig.mailjetSecretKey.trim()}`
  ).toString('base64');
  const toList = splitEmailList(params.to).map((Email) => ({ Email }));
  const bccList = splitEmailList(params.bcc).map((Email) => ({ Email }));
  try {
    const res = await fetch('https://api.mailjet.com/v3.1/send', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        Messages: [
          {
            From: { Email: params.fromAddress, Name: params.fromName },
            To: toList,
            ...(bccList.length > 0 ? { Bcc: bccList } : {}),
            ...(params.replyTo ? { ReplyTo: { Email: params.replyTo } } : {}),
            Subject: params.subject,
            HTMLPart: params.html,
            TextPart: params.text,
          },
        ],
      }),
      signal: AbortSignal.timeout(12000),
    });
    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, error: data?.ErrorMessage || `Mailjet HTTP ${res.status}` };
    }
    const msgId = data?.Messages?.[0]?.To?.[0]?.MessageID;
    return { ok: true, messageId: msgId ? String(msgId) : `mailjet_${Date.now()}` };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Mailjet request failed' };
  }
}

async function sendViaSmtp(params: {
  fromAddress: string;
  fromName: string;
  to: string;
  bcc?: string;
  replyTo?: string;
  subject: string;
  html: string;
  text: string;
}): Promise<{ ok: boolean; messageId?: string; error?: string }> {
  if (!smtpTransporter) return { ok: false, error: 'SMTP server not configured' };
  try {
    const info = await smtpTransporter.sendMail({
      from: `"${params.fromName}" <${params.fromAddress}>`,
      to: params.to,
      bcc: params.bcc,
      replyTo: params.replyTo,
      subject: params.subject,
      html: params.html,
      text: params.text,
    });
    return { ok: true, messageId: info.messageId };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'SMTP delivery failed' };
  }
}

function getProviderOrder(): Array<'resend' | 'brevo' | 'mailjet' | 'smtp'> {
  const configured: Array<'resend' | 'brevo' | 'mailjet' | 'smtp'> = [];
  if (isResendReady()) configured.push('resend');
  if (isBrevoReady()) configured.push('brevo');
  if (isMailjetReady()) configured.push('mailjet');
  if (isSmtpReady()) configured.push('smtp');

  const pref = currentConfig.preferredProvider;
  if (pref !== 'auto' && configured.includes(pref)) {
    return [pref, ...configured.filter((p) => p !== pref)];
  }
  return configured;
}

/**
 * Core branded email sender with automatic multi-provider failover
 * matching OpenInbox's sending architecture (Resend -> Brevo -> Mailjet -> SMTP).
 */
export async function sendEmail(options: {
  to: string;
  bcc?: string;
  replyTo?: string;
  mailbox?: MailboxKey;
  subject: string;
  html: string;
  text?: string;
  type: MailEventType;
}): Promise<{
  success: boolean;
  simulated?: boolean;
  messageId?: string;
  transport?: OutboundTransport;
  error?: string;
}> {
  const mailboxKey = normalizeMailboxKey(options.mailbox);
  const identity = currentConfig.mailboxes[mailboxKey] || currentConfig.mailboxes.info;
  const logId = `mail_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const textBody = options.text || options.html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  const fromAddress = identity.address;
  const replyToAddress = options.replyTo || identity.replyTo || fromAddress;

  const providers = getProviderOrder();
  let lastTransport: OutboundTransport = 'simulated';
  const errors: string[] = [];

  for (const provider of providers) {
    lastTransport = provider;
    const payload = {
      fromAddress,
      fromName: identity.displayName,
      to: options.to,
      bcc: options.bcc,
      replyTo: replyToAddress,
      subject: options.subject,
      html: options.html,
      text: textBody,
    };

    const res =
      provider === 'resend'
        ? await sendViaResend(payload)
        : provider === 'brevo'
          ? await sendViaBrevo(payload)
          : provider === 'mailjet'
            ? await sendViaMailjet(payload)
            : await sendViaSmtp(payload);

    if (res.ok) {
      appendMailLog({
        id: logId,
        timestamp: Date.now(),
        from: fromAddress,
        mailboxKey,
        to: options.to,
        subject: options.subject,
        type: options.type,
        transport: provider,
        status: 'SENT',
        messageId: res.messageId,
      });
      console.log(`[OpenInbox Mail:${provider}] Sent ${fromAddress} -> ${options.to} (${options.subject})`);
      return { success: true, messageId: res.messageId, transport: provider };
    }
    errors.push(`${provider}: ${res.error}`);
    console.warn(`[OpenInbox Mail:${provider}] Failover triggered:`, res.error);
  }

  if (providers.length > 0) {
    const combinedError = errors.join(' | ');
    appendMailLog({
      id: logId,
      timestamp: Date.now(),
      from: fromAddress,
      mailboxKey,
      to: options.to,
      subject: options.subject,
      type: options.type,
      transport: lastTransport,
      status: 'FAILED',
      error: combinedError,
    });
    return { success: false, transport: lastTransport, error: combinedError };
  }

  // Diagnostic queue mode when no sending provider API key is linked yet
  appendMailLog({
    id: logId,
    timestamp: Date.now(),
    from: fromAddress,
    mailboxKey,
    to: options.to,
    subject: options.subject,
    type: options.type,
    transport: 'simulated',
    status: 'SIMULATED',
  });
  console.log(`[OpenInbox Mail QUEUED] ${fromAddress} -> ${options.to} | "${options.subject}"`);
  return { success: true, simulated: true, transport: 'simulated' };
}

function getExecutiveAlertRecipient(): string {
  return currentConfig.mailboxes.edwinthomas.address || 'edwinthomas@eaziprints.com';
}

function isTriggerEnabled(key: MailTriggerKey): boolean {
  return currentConfig.triggers?.[key] !== false;
}

/**
 * Shared responsive EaziPrints executive email shell
 */
function wrapBrandEmailShell(params: {
  eyebrow: string;
  title: string;
  accentHex?: string;
  bodyHtml: string;
  fromIdentity: MailboxIdentity;
  footerNote?: string;
}): string {
  const accent = params.accentHex || '#1e1b4b';
  const year = new Date().getFullYear();
  const displayReply = params.fromIdentity.replyTo || params.fromIdentity.address;
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(params.title)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f4f5f7;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="620" cellspacing="0" cellpadding="0" style="max-width:620px;width:100%;background-color:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e2e8f0;">
          <tr>
            <td style="background-color:${accent};padding:28px 32px;color:#ffffff;">
              <div style="font-size:11px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:#cbd5e1;margin-bottom:6px;">
                ${escapeHtml(params.eyebrow)}
              </div>
              <div style="font-size:22px;font-weight:800;letter-spacing:-0.3px;line-height:1.25;color:#ffffff;">
                ${escapeHtml(params.title)}
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 32px;font-size:14px;line-height:1.65;color:#334155;">
              ${params.bodyHtml}
              <div style="margin-top:26px;padding-top:18px;border-top:1px solid #e2e8f0;font-size:13px;color:#475569;">
                <strong style="color:#0f172a;">${escapeHtml(params.fromIdentity.displayName)}</strong><br>
                <span style="color:#64748b;">${escapeHtml(params.fromIdentity.signature)}</span>
              </div>
            </td>
          </tr>
          <tr>
            <td style="background-color:#0f172a;padding:20px 32px;color:#94a3b8;font-size:11px;line-height:1.6;">
              <div style="color:#e2e8f0;font-weight:700;margin-bottom:4px;">EaziPrints Cloud Printing Platform</div>
              <div>${escapeHtml(params.footerNote || 'Official communication powered by EaziPrints & OpenInbox on eaziprints.com.')}</div>
              <div style="margin-top:8px;color:#64748b;">
                &copy; ${year} EaziPrints &bull;
                <a href="https://eaziprints.com" style="color:#93c5fd;text-decoration:none;">eaziprints.com</a> &bull;
                <a href="mailto:${escapeHtml(displayReply)}" style="color:#93c5fd;text-decoration:none;">${escapeHtml(displayReply)}</a>
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/**
 * 1. Automated Partner Plan Purchase / Upgrade / Renewal Email (sales@eaziprints.com)
 */
export async function sendPartnerSubscriptionConfirmationEmail(params: {
  shop: any;
  planId: string;
  amount: number;
  isAutopay: boolean;
  isRenewal?: boolean;
  adminGranted?: boolean;
  transactionId?: string;
  periodEnd?: number;
}): Promise<boolean> {
  const triggerKey: MailTriggerKey = params.isRenewal ? 'planRenewed' : 'planPurchased';
  if (!isTriggerEnabled(triggerKey)) return false;

  const { shop, planId, amount, isAutopay, transactionId, isRenewal, adminGranted, periodEnd } = params;
  const partnerEmail = String(shop?.email || shop?.ownerEmail || '').trim();
  const executiveEmail = getExecutiveAlertRecipient();
  const noReplyIdentity = currentConfig.mailboxes.noreply;

  const planTitles: Record<string, string> = {
    free: 'Free Starter',
    starter: 'Starter Partner (₹99/mo)',
    business: 'Business Unlimited (₹499/mo)',
    business_annual: 'Business Yearly Unlimited (₹4,999/yr)',
    business_plus: 'Business Plus VIP (₹1,499+/mo)',
  };
  const planName = planTitles[planId] || planId.toUpperCase();
  const shopName = shop?.name || 'Partner Print Shop';
  const ownerName = shop?.ownerName || shop?.upiName || 'Partner';
  const validUntilStr = periodEnd
    ? new Date(periodEnd).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
    : '30 Days (Auto-Tracking)';

  const heading = isRenewal
    ? `Subscription Renewed: ${planName}`
    : adminGranted
      ? `Plan Updated by EaziPrints: ${planName}`
      : `Welcome to ${planName}`;

  const bodyHtml = `
    <p style="margin:0 0 14px 0;">Hello <strong>${escapeHtml(ownerName)}</strong>,</p>
    <p style="margin:0 0 18px 0;">
      ${isRenewal
        ? `Your recurring subscription for <strong>${escapeHtml(shopName)}</strong> has been renewed smoothly.`
        : `Thank you for partnering with EaziPrints! Your <strong>${escapeHtml(planName)}</strong> subscription for <strong>${escapeHtml(shopName)}</strong> is now active.`
      }
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:16px;margin-bottom:20px;font-size:13px;">
      <tr><td style="padding:6px 12px;color:#64748b;">Shop Name</td><td style="padding:6px 12px;text-align:right;font-weight:700;color:#0f172a;">${escapeHtml(shopName)}</td></tr>
      <tr><td style="padding:6px 12px;color:#64748b;">Active Plan</td><td style="padding:6px 12px;text-align:right;font-weight:700;color:#3730a3;">${escapeHtml(planName)}</td></tr>
      <tr><td style="padding:6px 12px;color:#64748b;">Amount</td><td style="padding:6px 12px;text-align:right;font-weight:700;color:#0f172a;">₹${Number(amount || 0).toLocaleString('en-IN')}</td></tr>
      <tr><td style="padding:6px 12px;color:#64748b;">Billing Mode</td><td style="padding:6px 12px;text-align:right;font-weight:600;color:#059669;">${isAutopay ? 'UPI Autopay Active' : adminGranted ? 'Admin Provisioned' : 'One-Time / Manual'}</td></tr>
      <tr><td style="padding:6px 12px;color:#64748b;">Valid Until</td><td style="padding:6px 12px;text-align:right;font-weight:600;color:#0f172a;">${escapeHtml(validUntilStr)}</td></tr>
      ${transactionId ? `<tr><td style="padding:6px 12px;color:#64748b;">Reference ID</td><td style="padding:6px 12px;text-align:right;font-family:monospace;font-size:12px;color:#475569;">${escapeHtml(transactionId)}</td></tr>` : ''}
    </table>
    <div style="margin:22px 0;">
      <a href="https://eaziprints.com/dashboard" style="display:inline-block;background-color:#4338ca;color:#ffffff;text-decoration:none;font-weight:700;font-size:13px;padding:11px 22px;border-radius:8px;">
        Open Partner Dashboard
      </a>
    </div>
  `;

  const html = wrapBrandEmailShell({
    eyebrow: 'EaziPrints Partner Billing',
    title: heading,
    accentHex: '#1e1b4b',
    bodyHtml,
    fromIdentity: noReplyIdentity,
    footerNote: 'Automated no-reply notice. For billing help, reply directly or write to info@eaziprints.com.',
  });

  const subject = `${heading} · ${shopName}`;
  if (partnerEmail && partnerEmail.includes('@')) {
    await sendEmail({
      mailbox: 'noreply',
      replyTo: 'info@eaziprints.com',
      to: partnerEmail,
      bcc: isTriggerEnabled('adminAlerts') ? executiveEmail : undefined,
      subject,
      html,
      type: 'PARTNER_SUBSCRIPTION',
    });
  } else if (isTriggerEnabled('adminAlerts')) {
    await sendEmail({
      mailbox: 'noreply',
      replyTo: 'info@eaziprints.com',
      to: executiveEmail,
      subject: `[Partner Plan Alert] ${shopName} activated ${planName}`,
      html,
      type: 'ADMIN_ALERT',
    });
  }
  return true;
}

/**
 * 1B. Automated New Shop Registered Welcome Email + Owner Alert to edwinmoothedan2006@gmail.com
 */
export async function sendShopRegisteredEmail(params: {
  shop: any;
  fallbackEmail?: string;
}): Promise<{ success: boolean; simulated?: boolean; error?: string }> {
  const { shop, fallbackEmail } = params;
  const noReplyIdentity = currentConfig.mailboxes.noreply;
  const executiveEmail = getExecutiveAlertRecipient();
  const recipient = String(shop?.email || shop?.ownerEmail || fallbackEmail || '').trim();
  const shopName = shop?.name || 'Your Print Shop';
  const ownerName = shop?.ownerName || shop?.upiName || 'Partner';
  const phone = shop?.phone || 'Not provided';
  const location = [shop?.city, shop?.district].filter(Boolean).join(', ') || 'Kerala';
  const statusLabel = shop?.status === 'approved' ? 'Verified & Live' : 'Pending Quick Verification';

  let res: { success: boolean; simulated?: boolean; error?: string } = {
    success: true,
    simulated: false,
  };

  if (recipient && recipient.includes('@')) {
    const bodyHtml = `
      <p style="margin:0 0 14px 0;">Hello <strong>${escapeHtml(ownerName)}</strong>,</p>
      <p style="margin:0 0 16px 0;">
        Welcome to EaziPrints! Your print shop <strong>${escapeHtml(shopName)}</strong> has been registered successfully. You can open your Partner Dashboard right away while we complete quick verification.
      </p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:14px;margin-bottom:20px;font-size:13px;">
        <tr><td style="padding:5px 10px;color:#64748b;">Shop Name</td><td style="padding:5px 10px;text-align:right;font-weight:700;color:#0f172a;">${escapeHtml(shopName)}</td></tr>
        <tr><td style="padding:5px 10px;color:#64748b;">Location</td><td style="padding:5px 10px;text-align:right;color:#334155;">${escapeHtml(location)}</td></tr>
        <tr><td style="padding:5px 10px;color:#64748b;">Status</td><td style="padding:5px 10px;text-align:right;font-weight:700;color:#d97706;">${escapeHtml(statusLabel)}</td></tr>
      </table>
      <div style="margin:20px 0;">
        <a href="https://eaziprints.com/dashboard" style="display:inline-block;background-color:#4338ca;color:#ffffff;text-decoration:none;font-weight:700;font-size:13px;padding:11px 22px;border-radius:8px;">
          Open Partner Dashboard
        </a>
      </div>
    `;

    const html = wrapBrandEmailShell({
      eyebrow: 'Welcome to EaziPrints',
      title: `Shop Registered: ${shopName}`,
      accentHex: '#1e1b4b',
      bodyHtml,
      fromIdentity: noReplyIdentity,
      footerNote: 'Automated no-reply notice. Questions? Reply directly or email info@eaziprints.com.',
    });

    res = await sendEmail({
      mailbox: 'noreply',
      replyTo: 'info@eaziprints.com',
      to: recipient,
      bcc: recipient.toLowerCase() !== executiveEmail.toLowerCase() && isTriggerEnabled('adminAlerts')
        ? executiveEmail
        : undefined,
      subject: `Welcome to EaziPrints — ${shopName} is registered!`,
      html,
      type: 'SHOP_VERIFICATION',
    });
  }

  // Send direct alert to owner Gmail for every new shop registration
  const alertBodyHtml = `
    <p style="margin:0 0 14px 0;">A new print shop just registered on EaziPrints and is ready for review.</p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:14px;margin-bottom:20px;font-size:13px;">
      <tr><td style="padding:5px 10px;color:#64748b;">Shop Name</td><td style="padding:5px 10px;text-align:right;font-weight:700;color:#0f172a;">${escapeHtml(shopName)}</td></tr>
      <tr><td style="padding:5px 10px;color:#64748b;">Owner</td><td style="padding:5px 10px;text-align:right;color:#334155;">${escapeHtml(ownerName)}</td></tr>
      <tr><td style="padding:5px 10px;color:#64748b;">Email</td><td style="padding:5px 10px;text-align:right;color:#334155;">${escapeHtml(recipient || 'Not provided')}</td></tr>
      <tr><td style="padding:5px 10px;color:#64748b;">Phone</td><td style="padding:5px 10px;text-align:right;color:#334155;">${escapeHtml(String(phone))}</td></tr>
      <tr><td style="padding:5px 10px;color:#64748b;">Location</td><td style="padding:5px 10px;text-align:right;color:#334155;">${escapeHtml(location)}</td></tr>
      <tr><td style="padding:5px 10px;color:#64748b;">Status</td><td style="padding:5px 10px;text-align:right;font-weight:700;color:#d97706;">${escapeHtml(statusLabel)}</td></tr>
    </table>
    <div style="margin:20px 0;">
      <a href="https://eaziprints.com/admin" style="display:inline-block;background-color:#0f172a;color:#ffffff;text-decoration:none;font-weight:700;font-size:13px;padding:11px 22px;border-radius:8px;">
        Review in Master Admin
      </a>
    </div>
  `;

  const alertHtml = wrapBrandEmailShell({
    eyebrow: 'EaziPrints Admin Alert',
    title: `New Shop Registered: ${shopName}`,
    accentHex: '#0f172a',
    bodyHtml: alertBodyHtml,
    fromIdentity: noReplyIdentity,
    footerNote: 'Automated owner alert sent to edwinmoothedan2006@gmail.com.',
  });

  const alertRes = await sendEmail({
    mailbox: 'noreply',
    replyTo: 'info@eaziprints.com',
    to: OWNER_ALERT_EMAIL,
    subject: `[New Shop Alert] ${shopName} (${location}) registered`,
    html: alertHtml,
    type: 'ADMIN_ALERT',
  });

  return {
    success: res.success || alertRes.success,
    simulated: res.simulated && alertRes.simulated,
    error: alertRes.error || res.error,
  };
}

/**
 * 1C. Automated New Early Settlement Request Alert to edwinmoothedan2006@gmail.com
 */
export async function sendSettlementRequestAlertEmail(params: {
  request: any;
}): Promise<{ success: boolean; simulated?: boolean; error?: string }> {
  const { request } = params;
  const noReplyIdentity = currentConfig.mailboxes.noreply;
  const shopName = request?.shopName || 'Partner Print Shop';
  const reqId = request?.id || 'STLREQ';
  const netAmount = Number(request?.netPayoutAmount || 0);
  const grossAmount = Number(request?.grossAmount || 0);
  const expressFee = Number(request?.expressFee || 0);
  const orderCount = Number(request?.orderCount || 0);
  const upiId = request?.upiId || 'Not provided';
  const upiName = request?.upiName || 'Not provided';

  const bodyHtml = `
    <p style="margin:0 0 14px 0;">A partner shop has submitted an early settlement request (24h payout SLA).</p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:16px;margin-bottom:20px;font-size:13px;">
      <tr><td style="padding:5px 10px;color:#64748b;">Request ID</td><td style="padding:5px 10px;text-align:right;font-family:monospace;color:#0f172a;">${escapeHtml(String(reqId))}</td></tr>
      <tr><td style="padding:5px 10px;color:#64748b;">Shop Name</td><td style="padding:5px 10px;text-align:right;font-weight:700;color:#0f172a;">${escapeHtml(shopName)}</td></tr>
      <tr><td style="padding:5px 10px;color:#64748b;">Orders Count</td><td style="padding:5px 10px;text-align:right;color:#334155;">${orderCount} order(s)</td></tr>
      <tr><td style="padding:5px 10px;color:#64748b;">Gross Amount</td><td style="padding:5px 10px;text-align:right;color:#334155;">₹${grossAmount.toFixed(2)}</td></tr>
      <tr><td style="padding:5px 10px;color:#64748b;">Express Fee</td><td style="padding:5px 10px;text-align:right;color:#334155;">-₹${expressFee.toFixed(2)}</td></tr>
      <tr><td style="padding:10px 10px;border-top:1px solid #cbd5e1;font-weight:800;color:#0f172a;">Net Payout Due</td><td style="padding:10px 10px;border-top:1px solid #cbd5e1;text-align:right;font-weight:800;font-size:16px;color:#059669;">₹${netAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td></tr>
      <tr><td style="padding:5px 10px;color:#64748b;">UPI ID</td><td style="padding:5px 10px;text-align:right;font-family:monospace;color:#0f172a;">${escapeHtml(String(upiId))}</td></tr>
      <tr><td style="padding:5px 10px;color:#64748b;">UPI Name</td><td style="padding:5px 10px;text-align:right;color:#334155;">${escapeHtml(String(upiName))}</td></tr>
    </table>
    <div style="margin:20px 0;">
      <a href="https://eaziprints.com/admin" style="display:inline-block;background-color:#d97706;color:#ffffff;text-decoration:none;font-weight:700;font-size:13px;padding:11px 22px;border-radius:8px;">
        Open Settlements in Admin
      </a>
    </div>
  `;

  const html = wrapBrandEmailShell({
    eyebrow: 'EaziPrints Settlement Alert',
    title: `New Settlement Request: ₹${netAmount.toFixed(2)}`,
    accentHex: '#92400e',
    bodyHtml,
    fromIdentity: noReplyIdentity,
    footerNote: 'Automated owner alert sent to edwinmoothedan2006@gmail.com.',
  });

  const res = await sendEmail({
    mailbox: 'noreply',
    replyTo: 'edwinthomas@eaziprints.com',
    to: OWNER_ALERT_EMAIL,
    subject: `[Settlement Request] ₹${netAmount.toFixed(2)} · ${shopName}`,
    html,
    type: 'ADMIN_ALERT',
  });
  return { success: res.success, simulated: res.simulated, error: res.error };
}

/**
 * 2. Automated Shop Verification Approved / Rejected Email (info@eaziprints.com)
 */
export async function sendShopVerificationEmail(params: {
  shop: any;
  approved: boolean;
  reason?: string;
}): Promise<{ success: boolean; simulated?: boolean; error?: string }> {
  if (!isTriggerEnabled('shopVerified')) {
    return { success: true, simulated: true };
  }
  const { shop, approved, reason } = params;
  const noReplyIdentity = currentConfig.mailboxes.noreply;
  const executiveEmail = getExecutiveAlertRecipient();
  const recipient = String(shop?.email || shop?.ownerEmail || '').trim() || executiveEmail;
  const shopName = shop?.name || 'Print Shop';
  const shopUrl = `https://eaziprints.com/shop/${encodeURIComponent(shop?.id || '')}`;

  const bodyHtml = approved
    ? `
      <p style="margin:0 0 14px 0;">Congratulations <strong>${escapeHtml(shopName)}</strong>,</p>
      <p style="margin:0 0 16px 0;">
        Your print shop has been verified by the EaziPrints team and is now <strong>live</strong> on the network. Customers can scan your counter QR code or discover your shop online.
      </p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f0fdf4;border:1px solid #bbf7d0;border-radius:10px;padding:14px;margin-bottom:20px;font-size:13px;">
        <tr><td style="padding:4px 10px;color:#166534;font-weight:700;">Verification Status</td><td style="padding:4px 10px;text-align:right;color:#15803d;font-weight:800;">Verified &amp; Live</td></tr>
        <tr><td style="padding:4px 10px;color:#166534;">Public Shop Link</td><td style="padding:4px 10px;text-align:right;"><a href="${shopUrl}" style="color:#15803d;font-weight:600;">${escapeHtml(shopUrl)}</a></td></tr>
      </table>
      <p style="margin:0 0 18px 0;">
        Next step: open your Partner Dashboard to download the one-click Printer Connector (<strong>v${escapeHtml(AGENT_VERSION)}</strong>) so paid orders print automatically.
      </p>
      <a href="https://eaziprints.com/dashboard" style="display:inline-block;background-color:#059669;color:#ffffff;text-decoration:none;font-weight:700;font-size:13px;padding:11px 22px;border-radius:8px;">
        Go to Shop Dashboard
      </a>
    `
    : `
      <p style="margin:0 0 14px 0;">Hello <strong>${escapeHtml(shopName)}</strong>,</p>
      <p style="margin:0 0 16px 0;">
        We reviewed your partner application and need an update before your shop can go live on EaziPrints.
      </p>
      <div style="background-color:#fff1f2;border:1px solid #fecdd3;border-radius:10px;padding:14px 16px;margin-bottom:18px;color:#9f1239;font-size:13px;">
        <strong>Review Note:</strong> ${escapeHtml(reason || 'Incomplete store details, Google Maps link, or UPI configuration.')}
      </div>
      <p style="margin:0 0 18px 0;">
        Reply directly to <a href="mailto:info@eaziprints.com" style="color:#4338ca;font-weight:600;">info@eaziprints.com</a> once updated so we can re-verify your listing.
      </p>
    `;

  const html = wrapBrandEmailShell({
    eyebrow: 'EaziPrints Partner Verification',
    title: approved ? `Shop Verified: ${shopName}` : `Action Needed: ${shopName} Verification`,
    accentHex: approved ? '#065f46' : '#9f1239',
    bodyHtml,
    fromIdentity: noReplyIdentity,
    footerNote: 'Automated no-reply notice. Replies go directly to info@eaziprints.com.',
  });

  const res = await sendEmail({
    mailbox: 'noreply',
    replyTo: 'info@eaziprints.com',
    to: recipient,
    bcc: recipient !== executiveEmail && isTriggerEnabled('adminAlerts') ? executiveEmail : undefined,
    subject: approved
      ? `Your shop "${shopName}" is now verified on EaziPrints`
      : `Verification update needed for "${shopName}"`,
    html,
    type: 'SHOP_VERIFICATION',
  });
  return { success: res.success, simulated: res.simulated, error: res.error };
}

/**
 * 3. Automated Weekly Sunday UPI Settlement Payout Receipt (edwinthomas@eaziprints.com)
 */
export async function sendSettlementPayoutEmail(params: {
  shop: any;
  record: {
    id: string;
    amount: number;
    customerCollected: number;
    platformFee: number;
    orderCount: number;
    upiId: string;
    settledAt: number;
    reference?: string;
  };
}): Promise<{ success: boolean; simulated?: boolean; error?: string }> {
  if (!isTriggerEnabled('settlementPaid')) {
    return { success: true, simulated: true };
  }
  const { shop, record } = params;
  const noReplyIdentity = currentConfig.mailboxes.noreply;
  const executiveEmail = getExecutiveAlertRecipient();
  const recipient = String(shop?.email || shop?.ownerEmail || '').trim() || executiveEmail;
  const shopName = shop?.name || 'Partner Print Shop';

  const bodyHtml = `
    <p style="margin:0 0 14px 0;">Hello <strong>${escapeHtml(shopName)}</strong>,</p>
    <p style="margin:0 0 18px 0;">
      Your weekly EaziPrints payout batch <strong>${escapeHtml(record.id)}</strong> has been settled to your registered UPI ID.
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:16px;margin-bottom:20px;font-size:13px;">
      <tr><td style="padding:6px 12px;color:#64748b;">Orders Settled</td><td style="padding:6px 12px;text-align:right;font-weight:700;color:#0f172a;">${record.orderCount} order(s)</td></tr>
      <tr><td style="padding:6px 12px;color:#64748b;">Customer Collected</td><td style="padding:6px 12px;text-align:right;color:#334155;">₹${Number(record.customerCollected || 0).toFixed(2)}</td></tr>
      <tr><td style="padding:6px 12px;color:#64748b;">Platform Adjustment / Fee</td><td style="padding:6px 12px;text-align:right;color:#334155;">₹${Number(record.platformFee || 0).toFixed(2)}</td></tr>
      <tr><td style="padding:10px 12px;border-top:1px solid #cbd5e1;font-weight:800;color:#0f172a;">Net Payout Transferred</td><td style="padding:10px 12px;border-top:1px solid #cbd5e1;text-align:right;font-weight:800;font-size:16px;color:#059669;">₹${Number(record.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td></tr>
      <tr><td style="padding:6px 12px;color:#64748b;">Destination UPI</td><td style="padding:6px 12px;text-align:right;font-family:monospace;color:#0f172a;">${escapeHtml(record.upiId)}</td></tr>
      ${record.reference ? `<tr><td style="padding:6px 12px;color:#64748b;">UTR / Bank Reference</td><td style="padding:6px 12px;text-align:right;font-family:monospace;color:#0f172a;">${escapeHtml(record.reference)}</td></tr>` : ''}
    </table>
    <p style="margin:0;color:#475569;font-size:13px;">
      Questions about this payout? Reply directly to reach <a href="mailto:edwinthomas@eaziprints.com" style="color:#4338ca;font-weight:600;">edwinthomas@eaziprints.com</a>.
    </p>
  `;

  const html = wrapBrandEmailShell({
    eyebrow: 'EaziPrints Weekly Payout',
    title: `₹${Number(record.amount || 0).toFixed(2)} Settled · ${shopName}`,
    accentHex: '#0f172a',
    bodyHtml,
    fromIdentity: noReplyIdentity,
    footerNote: 'Automated no-reply receipt. Replies go to edwinthomas@eaziprints.com.',
  });

  const res = await sendEmail({
    mailbox: 'noreply',
    replyTo: 'edwinthomas@eaziprints.com',
    to: recipient,
    bcc: recipient !== executiveEmail && isTriggerEnabled('adminAlerts') ? executiveEmail : undefined,
    subject: `Payout Settled: ₹${Number(record.amount || 0).toFixed(2)} (${record.id}) · ${shopName}`,
    html,
    type: 'SETTLEMENT_PAYOUT',
  });
  return { success: res.success, simulated: res.simulated, error: res.error };
}

/**
 * 4. Automated Print Order Paid Notification (noreply@eaziprints.com, replyTo info@eaziprints.com)
 */
export async function sendPrintOrderPaidEmail(params: {
  order: any;
  shop: any;
}): Promise<boolean> {
  if (!isTriggerEnabled('printOrders')) return false;
  const { order, shop } = params;
  const noReplyIdentity = currentConfig.mailboxes.noreply;
  const recipient = String(order?.customerEmail || shop?.email || '').trim();
  if (!recipient || !recipient.includes('@')) return false;

  const shopName = shop?.name || 'EaziPrints Partner';
  const token = order?.token || order?.id || 'PRINT';
  const amount = Number(order?.amountPaid || order?.price || 0);
  const trackUrl = `https://eaziprints.com/track/${encodeURIComponent(order?.id || token)}`;

  const bodyHtml = `
    <p style="margin:0 0 14px 0;">Hello,</p>
    <p style="margin:0 0 16px 0;">
      Payment of <strong>₹${amount.toLocaleString('en-IN')}</strong> for print token <strong>#${escapeHtml(String(token))}</strong> at <strong>${escapeHtml(shopName)}</strong> is confirmed.
    </p>
    <div style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:14px 16px;margin-bottom:20px;font-size:13px;">
      <div><strong>Order Token:</strong> #${escapeHtml(String(token))}</div>
      <div style="margin-top:4px;"><strong>Print Shop:</strong> ${escapeHtml(shopName)}</div>
      <div style="margin-top:4px;"><strong>Status:</strong> Payment Complete &amp; Sent to Print Queue</div>
    </div>
    <a href="${trackUrl}" style="display:inline-block;background-color:#4338ca;color:#ffffff;text-decoration:none;font-weight:700;font-size:13px;padding:10px 20px;border-radius:8px;">
      Track Print Status
    </a>
  `;

  const html = wrapBrandEmailShell({
    eyebrow: 'EaziPrints Automated Receipt',
    title: `Print Order Confirmed #${token}`,
    accentHex: '#312e81',
    bodyHtml,
    fromIdentity: noReplyIdentity,
    footerNote: 'Automated no-reply notice. For help, reply directly or write to info@eaziprints.com.',
  });

  await sendEmail({
    mailbox: 'noreply',
    replyTo: 'info@eaziprints.com',
    to: recipient,
    subject: `Print Token #${token} Confirmed · ${shopName}`,
    html,
    type: 'PRINT_ORDER',
  });
  return true;
}

/**
 * 5. Automated Store Order Confirmation Email (sales@ for partner wholesale, noreply@ for public store)
 */
export async function sendStoreOrderConfirmationEmail(order: any): Promise<boolean> {
  if (!isTriggerEnabled('storeOrders')) return false;
  const customerEmail = String(order.customerEmail || order.deliveryAddress?.email || '').trim();
  const executiveEmail = getExecutiveAlertRecipient();
  const isPartnerOrder = order.orderType === 'PARTNER_STORE';
  const mailboxKey: MailboxKey = 'noreply';

  const html = generateStoreOrderEmailHtml(order);
  const subject = `Order Confirmed #${order.orderNumber} · EaziPrints`;

  try {
    if (customerEmail && customerEmail.includes('@')) {
      await sendEmail({
        mailbox: mailboxKey,
        replyTo: isPartnerOrder ? 'sales@eaziprints.com' : 'info@eaziprints.com',
        to: customerEmail,
        bcc: isTriggerEnabled('adminAlerts') ? executiveEmail : undefined,
        subject,
        html,
        type: 'STORE_ORDER',
      });
    } else if (isTriggerEnabled('adminAlerts')) {
      await sendEmail({
        mailbox: mailboxKey,
        to: executiveEmail,
        subject: `[Store Order] #${order.orderNumber} Placed (₹${order.totalAmount})`,
        html,
        type: 'ADMIN_ALERT',
      });
    }
    return true;
  } catch (err: any) {
    console.error('[OpenInbox Mail] Error sending store order email:', err.message);
    return false;
  }
}

/**
 * 6. Sales App Updates & Product Release Broadcaster (sales@eaziprints.com)
 */
export function generateSalesUpdateEmailHtml(params: {
  versionTag?: string;
  headline: string;
  intro: string;
  highlights: string[];
  ctaLabel?: string;
  ctaUrl?: string;
  recipientName?: string;
}): string {
  const salesIdentity = currentConfig.mailboxes.sales;
  const itemsHtml = params.highlights
    .map((h) => h.trim())
    .filter(Boolean)
    .map((h) => `<li style="margin-bottom:8px;color:#1e293b;">${escapeHtml(h)}</li>`)
    .join('');

  const safeCtaUrl =
    params.ctaUrl && /^https?:\/\//i.test(params.ctaUrl.trim())
      ? params.ctaUrl.trim()
      : 'https://eaziprints.com/dashboard';

  const bodyHtml = `
    <p style="margin:0 0 14px 0;">Hello ${escapeHtml(params.recipientName || 'EaziPrints Partner')},</p>
    <p style="margin:0 0 18px 0;white-space:pre-line;">${escapeHtml(params.intro)}</p>
    ${
      itemsHtml
        ? `<div style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:16px 20px;margin-bottom:22px;">
            <div style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.6px;color:#4338ca;margin-bottom:10px;">
              What&rsquo;s New in EaziPrints
            </div>
            <ul style="margin:0;padding-left:18px;">${itemsHtml}</ul>
          </div>`
        : ''
    }
    <div style="margin:22px 0 8px 0;">
      <a href="${escapeHtml(safeCtaUrl)}" style="display:inline-block;background-color:#4338ca;color:#ffffff;text-decoration:none;font-weight:700;font-size:13px;padding:12px 24px;border-radius:8px;">
        ${escapeHtml(params.ctaLabel || 'Open EaziPrints Dashboard')}
      </a>
    </div>
  `;

  return wrapBrandEmailShell({
    eyebrow: params.versionTag ? `EaziPrints Product Update · ${params.versionTag}` : 'EaziPrints Product Update',
    title: params.headline,
    accentHex: '#1e1b4b',
    bodyHtml,
    fromIdentity: salesIdentity,
    footerNote: 'Product update sent from sales@eaziprints.com to EaziPrints partners.',
  });
}

export async function sendSalesUpdateBroadcast(params: {
  recipients: Array<{ email: string; name?: string }>;
  subject: string;
  versionTag?: string;
  headline: string;
  intro: string;
  highlights: string[];
  ctaLabel?: string;
  ctaUrl?: string;
}): Promise<{
  total: number;
  sent: number;
  simulated: number;
  failed: number;
  results: Array<{ email: string; status: 'SENT' | 'SIMULATED' | 'FAILED'; error?: string }>;
}> {
  const uniqueMap = new Map<string, { email: string; name?: string }>();
  for (const r of params.recipients) {
    const clean = String(r.email || '').trim().toLowerCase();
    if (clean && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean) && !uniqueMap.has(clean)) {
      uniqueMap.set(clean, { email: clean, name: r.name });
    }
  }

  const list = Array.from(uniqueMap.values()).slice(0, 250);
  let sent = 0;
  let simulated = 0;
  let failed = 0;
  const results: Array<{ email: string; status: 'SENT' | 'SIMULATED' | 'FAILED'; error?: string }> = [];

  for (const recipient of list) {
    const html = generateSalesUpdateEmailHtml({
      versionTag: params.versionTag,
      headline: params.headline,
      intro: params.intro,
      highlights: params.highlights,
      ctaLabel: params.ctaLabel,
      ctaUrl: params.ctaUrl,
      recipientName: recipient.name,
    });
    const res = await sendEmail({
      mailbox: 'sales',
      to: recipient.email,
      subject: params.subject,
      html,
      type: 'SALES_UPDATE',
    });
    if (res.success && res.simulated) {
      simulated++;
      results.push({ email: recipient.email, status: 'SIMULATED' });
    } else if (res.success) {
      sent++;
      results.push({ email: recipient.email, status: 'SENT' });
    } else {
      failed++;
      results.push({ email: recipient.email, status: 'FAILED', error: res.error });
    }
  }

  return { total: list.length, sent, simulated, failed, results };
}

/**
 * 7. Direct Branded Email Composer (info@ / noreply@ / sales@ / edwinthomas@)
 */
export async function sendDirectBrandedEmail(params: {
  mailbox: MailboxKey;
  to: string;
  subject: string;
  message: string;
  headline?: string;
}): Promise<{ success: boolean; simulated?: boolean; transport?: string; error?: string }> {
  const mbKey = normalizeMailboxKey(params.mailbox);
  const identity = currentConfig.mailboxes[mbKey] || currentConfig.mailboxes.info;
  const bodyHtml = `<div style="white-space:pre-line;color:#1e293b;">${escapeHtml(params.message)}</div>`;
  const html = wrapBrandEmailShell({
    eyebrow: identity.displayName,
    title: params.headline?.trim() || params.subject,
    accentHex:
      mbKey === 'edwinthomas'
        ? '#0f172a'
        : mbKey === 'sales'
          ? '#312e81'
          : mbKey === 'noreply'
            ? '#334155'
            : '#065f46',
    bodyHtml,
    fromIdentity: identity,
  });

  return sendEmail({
    mailbox: mbKey,
    to: params.to,
    subject: params.subject,
    html,
    type: 'DIRECT_MAIL',
  });
}

/**
 * Generate responsive HTML email for Store Orders
 */
export function generateStoreOrderEmailHtml(order: any): string {
  const customerName = order.customerName || order.deliveryAddress?.contactName || 'Valued Customer';
  const orderNumber = order.orderNumber || order.id || 'EZP-ORD';
  const orderDate = new Date(order.createdAt || Date.now()).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const items = Array.isArray(order.items) ? order.items : [];
  const addr = order.deliveryAddress || {};
  const identity = currentConfig.mailboxes.noreply;

  const itemsHtml = items
    .map((item: any) => {
      const optionsHtml =
        item.selectedOptions && Object.keys(item.selectedOptions).length > 0
          ? `<div style="font-size:11px;color:#64748b;margin-top:2px;">Options: ${Object.entries(item.selectedOptions)
              .map(([k, v]) => `${escapeHtml(k)}: ${escapeHtml(String(v))}`)
              .join(' · ')}</div>`
          : '';
      return `
      <tr>
        <td style="padding:12px 10px;border-bottom:1px solid #e2e8f0;vertical-align:top;">
          <div style="font-weight:700;color:#0f172a;font-size:13px;">${escapeHtml(item.productTitle || item.title || 'Print Product')}</div>
          ${optionsHtml}
        </td>
        <td style="padding:12px 10px;border-bottom:1px solid #e2e8f0;text-align:center;color:#334155;font-weight:600;font-size:13px;">${item.quantity || 1}</td>
        <td style="padding:12px 10px;border-bottom:1px solid #e2e8f0;text-align:right;color:#0f172a;font-weight:700;font-size:13px;">₹${((item.unitPrice || 0) * (item.quantity || 1)).toLocaleString('en-IN')}</td>
      </tr>`;
    })
    .join('');

  const bodyHtml = `
    <p style="margin:0 0 14px 0;">Hello <strong>${escapeHtml(customerName)}</strong>,</p>
    <p style="margin:0 0 18px 0;">
      Thank you for ordering with EaziPrints. Your order <strong>#${escapeHtml(String(orderNumber))}</strong> (${escapeHtml(orderDate)}) has been received.
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;margin-bottom:18px;">
      <thead>
        <tr style="background-color:#f8fafc;text-align:left;">
          <th style="padding:10px;font-size:11px;text-transform:uppercase;color:#64748b;border-bottom:2px solid #e2e8f0;">Item</th>
          <th style="padding:10px;font-size:11px;text-transform:uppercase;color:#64748b;text-align:center;border-bottom:2px solid #e2e8f0;">Qty</th>
          <th style="padding:10px;font-size:11px;text-transform:uppercase;color:#64748b;text-align:right;border-bottom:2px solid #e2e8f0;">Amount</th>
        </tr>
      </thead>
      <tbody>${itemsHtml}</tbody>
    </table>
    <div style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:14px 16px;margin-bottom:18px;font-size:13px;">
      <div><strong>Total Amount:</strong> ₹${Number(order.totalAmount || 0).toLocaleString('en-IN')} (${escapeHtml(order.paymentMethod || 'Online')})</div>
      ${addr.address ? `<div style="margin-top:6px;color:#475569;"><strong>Delivery:</strong> ${escapeHtml(addr.address)}, ${escapeHtml(addr.district || '')} ${escapeHtml(addr.pinCode || '')}</div>` : ''}
    </div>
  `;

  return wrapBrandEmailShell({
    eyebrow: 'EaziPrints Store Order',
    title: `Order Confirmed #${orderNumber}`,
    accentHex: '#312e81',
    bodyHtml,
    fromIdentity: identity,
  });
}

/**
 * Test email sender for any of the 4 mailboxes (info@, noreply@, sales@, edwinthomas@)
 */
export async function sendTestEmail(
  toEmail: string,
  mailbox: MailboxKey = 'info'
): Promise<{ success: boolean; simulated?: boolean; transport?: string; error?: string }> {
  const mbKey = normalizeMailboxKey(mailbox);
  const identity = currentConfig.mailboxes[mbKey];
  const bodyHtml = `
    <p style="margin:0 0 14px 0;">This is a live test message from <strong>${escapeHtml(identity.address)}</strong> via your EaziPrints OpenInbox mail configuration.</p>
    <div style="background-color:#f0fdf4;border:1px solid #bbf7d0;border-radius:10px;padding:14px;color:#166534;font-size:13px;">
      <strong>Mailbox:</strong> ${escapeHtml(identity.address)}<br>
      <strong>Active Providers:</strong> ${escapeHtml(getProviderOrder().join(' → ') || 'Queue Mode (Add API key)')}<br>
      <strong>Timestamp:</strong> ${new Date().toLocaleString('en-IN')}
    </div>
  `;
  const html = wrapBrandEmailShell({
    eyebrow: 'OpenInbox Delivery Test',
    title: `Test Successful: ${identity.address}`,
    accentHex: '#059669',
    bodyHtml,
    fromIdentity: identity,
  });
  return sendEmail({
    mailbox: mbKey,
    to: toEmail,
    subject: `[Test] ${identity.address} is ready on EaziPrints`,
    html,
    type: 'TEST',
  });
}

/**
 * Test OpenInbox URL reachability + configured SMTP/provider status
 */
export async function testOpenInboxConnection(): Promise<{
  openInbox: { reachable: boolean; url: string; status?: number; error?: string };
  providers: { resend: boolean; brevo: boolean; mailjet: boolean; smtp: boolean; smtpVerified?: boolean; smtpError?: string };
}> {
  const safeUrl = isSafeExternalHttpUrl(currentConfig.openInboxUrl);
  let openInboxResult: { reachable: boolean; url: string; status?: number; error?: string } = {
    reachable: false,
    url: currentConfig.openInboxUrl,
  };

  if (safeUrl) {
    try {
      const headers: Record<string, string> = {};
      if (currentConfig.openInboxApiKey) {
        headers.Authorization = `Bearer ${currentConfig.openInboxApiKey}`;
      }
      const res = await fetch(safeUrl, {
        method: 'GET',
        headers,
        signal: AbortSignal.timeout(6000),
      });
      openInboxResult = {
        reachable: res.status < 500,
        url: safeUrl,
        status: res.status,
      };
    } catch (err: any) {
      openInboxResult = {
        reachable: false,
        url: safeUrl,
        error: err?.message || 'Could not reach OpenInbox URL yet (deploy it on Cloudflare first).',
      };
    }
  } else {
    openInboxResult.error = 'Please enter a valid public https:// OpenInbox URL.';
  }

  let smtpVerified = false;
  let smtpError: string | undefined;
  if (smtpTransporter) {
    try {
      await smtpTransporter.verify();
      smtpVerified = true;
    } catch (err: any) {
      smtpError = err?.message || 'SMTP verify failed';
    }
  }

  return {
    openInbox: openInboxResult,
    providers: {
      resend: isResendReady(),
      brevo: isBrevoReady(),
      mailjet: isMailjetReady(),
      smtp: isSmtpReady(),
      ...(smtpTransporter ? { smtpVerified, smtpError } : {}),
    },
  };
}

/**
 * Sanitized diagnostic status returned strictly to authenticated Super Admins (zero raw secrets).
 */
export function getMailStatus() {
  const providerOrder = getProviderOrder();
  const activeEngine: OutboundTransport = providerOrder[0] || 'simulated';
  const activeTransportLabel =
    activeEngine === 'resend'
      ? 'Resend API Live'
      : activeEngine === 'brevo'
        ? 'Brevo API Live'
        : activeEngine === 'mailjet'
          ? 'Mailjet API Live'
          : activeEngine === 'smtp'
            ? 'SMTP Live'
            : 'Queue Mode (Add Provider Key)';

  return {
    platform: 'openinbox',
    openInboxRepo: 'https://github.com/sums001/OpenInbox',
    openInboxUrl: currentConfig.openInboxUrl,
    hasOpenInboxApiKey: Boolean(currentConfig.openInboxApiKey),
    domain: currentConfig.domain,
    preferredProvider: currentConfig.preferredProvider,
    activeEngine,
    activeTransport: activeEngine,
    activeTransportLabel,
    configuredProviders: providerOrder,
    isTransporterActive: providerOrder.length > 0,
    hasResendApiKey: isResendReady(),
    hasBrevoApiKey: isBrevoReady(),
    hasMailjetKeys: isMailjetReady(),
    smtpHost: currentConfig.smtpHost,
    smtpPort: currentConfig.smtpPort,
    smtpSecure: currentConfig.smtpSecure,
    smtpUser: currentConfig.smtpUser,
    hasSmtpPass: Boolean(currentConfig.smtpPass),
    mailboxes: MAILBOX_KEYS.map((key) => {
      const mb = currentConfig.mailboxes[key];
      return {
        key: mb.key,
        address: mb.address,
        displayName: mb.displayName,
        role: mb.role,
        signature: mb.signature,
        replyTo: mb.replyTo || '',
        ready: providerOrder.length > 0,
      };
    }),
    triggers: currentConfig.triggers,
    recentLogs: recentLogs.slice(0, 60),
  };
}

/**
 * Non-destructive update of OpenInbox URL, outbound provider keys, mailbox metadata, and auto triggers.
 */
export function updateMailCredentials(updates: any) {
  const next: Partial<MailConfig> = {};

  if (typeof updates.domain === 'string' && updates.domain.trim()) {
    next.domain = updates.domain.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  }
  if (typeof updates.openInboxUrl === 'string') {
    next.openInboxUrl = updates.openInboxUrl.trim().replace(/\/+$/, '');
  }
  if (typeof updates.openInboxApiKey === 'string' && updates.openInboxApiKey.trim()) {
    next.openInboxApiKey = updates.openInboxApiKey.trim();
  }
  if (['auto', 'resend', 'brevo', 'mailjet', 'smtp'].includes(updates.preferredProvider)) {
    next.preferredProvider = updates.preferredProvider;
  }
  if (typeof updates.resendApiKey === 'string' && updates.resendApiKey.trim()) {
    next.resendApiKey = updates.resendApiKey.trim();
  }
  if (typeof updates.brevoApiKey === 'string' && updates.brevoApiKey.trim()) {
    next.brevoApiKey = updates.brevoApiKey.trim();
  }
  if (typeof updates.mailjetApiKey === 'string' && updates.mailjetApiKey.trim()) {
    next.mailjetApiKey = updates.mailjetApiKey.trim();
  }
  if (typeof updates.mailjetSecretKey === 'string' && updates.mailjetSecretKey.trim()) {
    next.mailjetSecretKey = updates.mailjetSecretKey.trim();
  }
  if (typeof updates.smtpHost === 'string') {
    next.smtpHost = updates.smtpHost.trim();
  }
  if (updates.smtpPort !== undefined && !isNaN(Number(updates.smtpPort))) {
    const p = Number(updates.smtpPort);
    next.smtpPort = p;
    next.smtpSecure = updates.smtpSecure !== undefined ? Boolean(updates.smtpSecure) : p === 465;
  }
  if (typeof updates.smtpSecure === 'boolean') {
    next.smtpSecure = updates.smtpSecure;
  }
  if (typeof updates.smtpUser === 'string') {
    next.smtpUser = updates.smtpUser.trim();
  }
  if (typeof updates.smtpPass === 'string' && updates.smtpPass.trim()) {
    next.smtpPass = updates.smtpPass.trim();
  }

  if (updates.mailboxes && typeof updates.mailboxes === 'object') {
    const mbUpdates: any = {};
    for (const key of MAILBOX_KEYS) {
      const src = updates.mailboxes[key];
      if (!src || typeof src !== 'object') continue;
      mbUpdates[key] = {
        ...currentConfig.mailboxes[key],
        ...(typeof src.address === 'string' && src.address.includes('@')
          ? { address: src.address.trim().toLowerCase() }
          : {}),
        ...(typeof src.displayName === 'string' && src.displayName.trim()
          ? { displayName: src.displayName.trim() }
          : {}),
        ...(typeof src.signature === 'string' ? { signature: src.signature.trim() } : {}),
        ...(typeof src.replyTo === 'string' ? { replyTo: src.replyTo.trim() } : {}),
      };
    }
    if (Object.keys(mbUpdates).length > 0) {
      next.mailboxes = mbUpdates;
    }
  }

  if (updates.triggers && typeof updates.triggers === 'object') {
    const trig: any = {};
    for (const k of Object.keys(DEFAULT_TRIGGERS) as MailTriggerKey[]) {
      if (typeof updates.triggers[k] === 'boolean') {
        trig[k] = updates.triggers[k];
      }
    }
    next.triggers = trig;
  }

  saveConfig(next);
  return getMailStatus();
}

function escapeHtml(str: string): string {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
