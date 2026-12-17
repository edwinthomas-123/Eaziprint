import nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { AGENT_VERSION } from './windowsAgentTemplate.js';

export type MailboxKey = 'sales' | 'info' | 'edwin';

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

export interface MailboxIdentity {
  key: MailboxKey;
  address: string;
  displayName: string;
  role: string;
  signature: string;
  password?: string;
}

export interface MailConfig {
  provider: 'stalwart' | 'gmail' | 'auto';
  domain: string;
  // Stalwart Mail Server (https://github.com/stalwartlabs/stalwart)
  stalwartHost: string;
  stalwartPort: number;
  stalwartSecure: boolean;
  stalwartJmapUrl: string;
  stalwartAdminUser: string;
  stalwartAdminPass: string;
  stalwartMasterUser: string;
  stalwartMasterPass: string;
  stalwartTransportMode: 'smtp' | 'jmap' | 'auto';
  // Individual mailbox configs (sales@, info@, edwin@)
  mailboxes: Record<MailboxKey, MailboxIdentity>;
  // Auto-send triggers
  triggers: Record<MailTriggerKey, boolean>;
  // Gmail fallback (legacy / optional backup)
  user: string;
  clientId: string;
  clientSecret: string;
  projectId: string;
  refreshToken?: string;
  appPassword?: string;
}

export interface MailLogEntry {
  id: string;
  timestamp: number;
  from: string;
  mailboxKey: MailboxKey;
  to: string;
  subject: string;
  type: MailEventType;
  transport: 'stalwart_smtp' | 'stalwart_jmap' | 'gmail' | 'simulated';
  status: 'SENT' | 'SIMULATED' | 'FAILED';
  messageId?: string;
  error?: string;
}

const DATA_DIR = process.env.VERCEL ? os.tmpdir() : process.cwd();
const CREDENTIALS_FILE = path.resolve(DATA_DIR, 'mail-credentials.json');
const LOGS_FILE = path.resolve(DATA_DIR, 'mail-logs.json');

const DEFAULT_MAILBOXES: Record<MailboxKey, MailboxIdentity> = {
  sales: {
    key: 'sales',
    address: 'sales@eaziprints.com',
    displayName: 'EaziPrints Sales',
    role: 'Plans, Upgrades, App Updates & Partner Store',
    signature: 'EaziPrints Partner Growth & Sales Team · sales@eaziprints.com',
    password: process.env.STALWART_SALES_PASS || '',
  },
  info: {
    key: 'info',
    address: 'info@eaziprints.com',
    displayName: 'EaziPrints Support',
    role: 'Shop Verification, Onboarding & Order Notices',
    signature: 'EaziPrints Partner & Customer Care · info@eaziprints.com',
    password: process.env.STALWART_INFO_PASS || '',
  },
  edwin: {
    key: 'edwin',
    address: 'edwin@eaziprints.com',
    displayName: 'Edwin · EaziPrints',
    role: 'Weekly Payouts, Executive Desk & Admin Alerts',
    signature: 'Edwin Moothedan · Founder, EaziPrints · edwin@eaziprints.com',
    password: process.env.STALWART_EDWIN_PASS || '',
  },
};

const DEFAULT_TRIGGERS: Record<MailTriggerKey, boolean> = {
  planPurchased: true,
  planRenewed: true,
  shopVerified: true,
  settlementPaid: true,
  storeOrders: true,
  printOrders: true,
  adminAlerts: true,
};

const DEFAULT_CONFIG: MailConfig = {
  provider: 'auto',
  domain: 'eaziprints.com',
  stalwartHost: (process.env.STALWART_SMTP_HOST || '').trim(),
  stalwartPort: Number(process.env.STALWART_SMTP_PORT || 465) || 465,
  stalwartSecure: Number(process.env.STALWART_SMTP_PORT || 465) !== 587,
  stalwartJmapUrl: (process.env.STALWART_JMAP_URL || '').trim().replace(/\/+$/, ''),
  stalwartAdminUser: (process.env.STALWART_ADMIN_USER || 'admin').trim(),
  stalwartAdminPass: process.env.STALWART_ADMIN_PASS || '',
  stalwartMasterUser: (process.env.STALWART_SMTP_USER || '').trim(),
  stalwartMasterPass: process.env.STALWART_SMTP_PASS || '',
  stalwartTransportMode: 'auto',
  mailboxes: DEFAULT_MAILBOXES,
  triggers: DEFAULT_TRIGGERS,
  user: process.env.GOOGLE_MAIL_USER || 'eazi.prints1@gmail.com',
  clientId: process.env.GOOGLE_MAIL_CLIENT_ID || '',
  clientSecret: process.env.GOOGLE_MAIL_CLIENT_SECRET || '',
  projectId: process.env.GOOGLE_MAIL_PROJECT_ID || '',
  refreshToken: process.env.GOOGLE_MAIL_REFRESH_TOKEN || '',
  appPassword: process.env.GOOGLE_MAIL_APP_PASSWORD || '',
};

let currentConfig: MailConfig = loadConfig();
let gmailTransporter: Transporter | null = null;
const stalwartTransporterPool = new Map<string, Transporter>();
let recentLogs: MailLogEntry[] = loadLogs();

function loadConfig(): MailConfig {
  try {
    if (fs.existsSync(CREDENTIALS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(CREDENTIALS_FILE, 'utf-8'));
      const mergedMailboxes: Record<MailboxKey, MailboxIdentity> = {
        sales: { ...DEFAULT_MAILBOXES.sales, ...(parsed?.mailboxes?.sales || {}) },
        info: { ...DEFAULT_MAILBOXES.info, ...(parsed?.mailboxes?.info || {}) },
        edwin: { ...DEFAULT_MAILBOXES.edwin, ...(parsed?.mailboxes?.edwin || {}) },
      };
      return {
        ...DEFAULT_CONFIG,
        ...parsed,
        mailboxes: mergedMailboxes,
        triggers: { ...DEFAULT_TRIGGERS, ...(parsed?.triggers || {}) },
      };
    }
  } catch (err) {
    console.warn('[MailService] Failed to read credentials file, using defaults:', err);
  }
  return {
    ...DEFAULT_CONFIG,
    mailboxes: {
      sales: { ...DEFAULT_MAILBOXES.sales },
      info: { ...DEFAULT_MAILBOXES.info },
      edwin: { ...DEFAULT_MAILBOXES.edwin },
    },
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
  const nextMailboxes: Record<MailboxKey, MailboxIdentity> = {
    sales: { ...currentConfig.mailboxes.sales, ...(updated.mailboxes?.sales || {}) },
    info: { ...currentConfig.mailboxes.info, ...(updated.mailboxes?.info || {}) },
    edwin: { ...currentConfig.mailboxes.edwin, ...(updated.mailboxes?.edwin || {}) },
  };
  currentConfig = {
    ...currentConfig,
    ...updated,
    mailboxes: nextMailboxes,
    triggers: { ...currentConfig.triggers, ...(updated.triggers || {}) },
  };
  try {
    fs.writeFileSync(CREDENTIALS_FILE, JSON.stringify(currentConfig, null, 2), { encoding: 'utf-8', mode: 0o600 });
  } catch (err) {
    console.error('[MailService] Failed to write mail credentials file:', err);
  }
  initTransporter();
}

function isStalwartSmtpConfiguredFor(key: MailboxKey): boolean {
  if (!currentConfig.stalwartHost) return false;
  const mb = currentConfig.mailboxes[key];
  return Boolean((mb?.password && mb.password.trim()) || (currentConfig.stalwartMasterUser && currentConfig.stalwartMasterPass));
}

function isStalwartJmapConfiguredFor(key: MailboxKey): boolean {
  if (!currentConfig.stalwartJmapUrl) return false;
  const mb = currentConfig.mailboxes[key];
  return Boolean((mb?.password && mb.password.trim()) || (currentConfig.stalwartMasterUser && currentConfig.stalwartMasterPass));
}

function isGmailConfigured(): boolean {
  return Boolean(
    (currentConfig.refreshToken && currentConfig.refreshToken.trim()) ||
    (currentConfig.appPassword && currentConfig.appPassword.trim())
  );
}

function getStalwartAuthFor(key: MailboxKey): { user: string; pass: string } | null {
  const mb = currentConfig.mailboxes[key] || currentConfig.mailboxes.sales;
  if (mb?.password && mb.password.trim()) {
    return { user: mb.address, pass: mb.password.trim() };
  }
  if (currentConfig.stalwartMasterUser && currentConfig.stalwartMasterPass) {
    return {
      user: currentConfig.stalwartMasterUser.trim(),
      pass: currentConfig.stalwartMasterPass.trim(),
    };
  }
  return null;
}

function getOrCreateStalwartTransporter(key: MailboxKey): Transporter | null {
  if (!currentConfig.stalwartHost) return null;
  const auth = getStalwartAuthFor(key);
  if (!auth) return null;

  const port = Number(currentConfig.stalwartPort || 465);
  const secure = currentConfig.stalwartSecure ?? (port === 465);
  const cacheKey = `${currentConfig.stalwartHost}:${port}:${secure}:${auth.user}:${auth.pass.length}`;
  const existing = stalwartTransporterPool.get(cacheKey);
  if (existing) return existing;

  const t = nodemailer.createTransport({
    host: currentConfig.stalwartHost.trim(),
    port,
    secure,
    auth: {
      user: auth.user,
      pass: auth.pass,
    },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });
  stalwartTransporterPool.set(cacheKey, t);
  return t;
}

export function initTransporter(): Transporter | null {
  stalwartTransporterPool.clear();
  try {
    if (currentConfig.refreshToken && currentConfig.refreshToken.trim()) {
      gmailTransporter = nodemailer.createTransport({
        service: 'gmail',
        auth: {
          type: 'OAuth2',
          user: currentConfig.user,
          clientId: currentConfig.clientId,
          clientSecret: currentConfig.clientSecret,
          refreshToken: currentConfig.refreshToken.trim(),
        },
      });
    } else if (currentConfig.appPassword && currentConfig.appPassword.trim()) {
      gmailTransporter = nodemailer.createTransport({
        service: 'gmail',
        auth: {
          user: currentConfig.user,
          pass: currentConfig.appPassword.trim(),
        },
      });
    } else {
      gmailTransporter = null;
    }

    if (currentConfig.stalwartHost) {
      getOrCreateStalwartTransporter('sales');
      getOrCreateStalwartTransporter('info');
      getOrCreateStalwartTransporter('edwin');
      console.log(`[MailService] Stalwart Mail Server configured (${currentConfig.stalwartHost}:${currentConfig.stalwartPort})`);
    } else if (gmailTransporter) {
      console.log(`[MailService] Gmail fallback active for ${currentConfig.user}`);
    } else {
      console.log('[MailService] Diagnostic queue mode active. Configure Stalwart Mail Server inside Admin Panel.');
    }

    return getOrCreateStalwartTransporter('sales') || gmailTransporter;
  } catch (err: any) {
    console.error('[MailService] Transporter init warning:', err?.message || err);
    gmailTransporter = null;
    return null;
  }
}

initTransporter();

/**
 * Resolve JMAP base URL cleanly (supports both https://mail.eaziprints.com and https://mail.eaziprints.com/jmap)
 */
function resolveJmapBase(): { sessionUrl: string; jmapUrl: string; apiBase: string } | null {
  const raw = (currentConfig.stalwartJmapUrl || '').trim().replace(/\/+$/, '');
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const h = parsed.hostname.toLowerCase();
    if (
      h === '169.254.169.254' ||
      h === 'metadata.google.internal' ||
      h.startsWith('169.254.') ||
      h === '0.0.0.0'
    ) {
      return null;
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, '').replace(/\/jmap$/, '');
    const apiBase = `${parsed.origin}${cleanPath}`;
    return {
      apiBase,
      sessionUrl: `${apiBase}/.well-known/jmap`,
      jmapUrl: `${apiBase}/jmap`,
    };
  } catch {
    return null;
  }
}

/**
 * Send email directly over HTTPS via Stalwart JMAP API (Email/set + EmailSubmission/set)
 * Works seamlessly even on cloud hosts that restrict outbound port 25/465/587.
 */
async function sendViaStalwartJmap(params: {
  mailboxKey: MailboxKey;
  fromAddress: string;
  fromName: string;
  to: string;
  bcc?: string;
  replyTo?: string;
  subject: string;
  html: string;
  text: string;
}): Promise<{ ok: boolean; messageId?: string; error?: string }> {
  const endpoints = resolveJmapBase();
  const auth = getStalwartAuthFor(params.mailboxKey);
  if (!endpoints || !auth) {
    return { ok: false, error: 'Stalwart JMAP URL or credentials not configured' };
  }

  const basicAuth = 'Basic ' + Buffer.from(`${auth.user}:${auth.pass}`).toString('base64');

  try {
    const sessRes = await fetch(endpoints.sessionUrl, {
      headers: { Authorization: basicAuth },
      signal: AbortSignal.timeout(8000),
    });
    if (!sessRes.ok) {
      return { ok: false, error: `Stalwart JMAP session failed (HTTP ${sessRes.status})` };
    }
    const session: any = await sessRes.json();
    const apiUrl = session.apiUrl || endpoints.jmapUrl;
    const accountId =
      session.primaryAccounts?.['urn:ietf:params:jmap:mail'] ||
      Object.keys(session.accounts || {})[0];
    if (!accountId) {
      return { ok: false, error: 'Stalwart JMAP returned no primary account' };
    }

    // Fetch mailboxes + identities
    const prepRes = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        Authorization: basicAuth,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        using: ['urn:ietf:params:jmap:core', 'urn:ietf:params:jmap:mail', 'urn:ietf:params:jmap:submission'],
        methodCalls: [
          ['Mailbox/get', { accountId, ids: null }, 'mb0'],
          ['Identity/get', { accountId, ids: null }, 'id0'],
        ],
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!prepRes.ok) {
      return { ok: false, error: `Stalwart JMAP prep failed (HTTP ${prepRes.status})` };
    }
    const prepJson: any = await prepRes.json();
    const mailboxes: any[] = prepJson.methodResponses?.[0]?.[1]?.list || [];
    const identities: any[] = prepJson.methodResponses?.[1]?.[1]?.list || [];

    const draftsBox = mailboxes.find((m) => m.role === 'drafts') || mailboxes[0];
    const sentBox = mailboxes.find((m) => m.role === 'sent') || draftsBox;
    const identity =
      identities.find((id) => String(id.email || '').toLowerCase() === params.fromAddress.toLowerCase()) ||
      identities[0];

    if (!draftsBox?.id || !identity?.id) {
      return { ok: false, error: 'Stalwart mailbox or identity missing on server' };
    }

    const toList = params.to
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((email) => ({ email }));
    const bccList = (params.bcc || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((email) => ({ email }));

    const draftObj: any = {
      mailboxIds: { [draftsBox.id]: true },
      from: [{ name: params.fromName, email: params.fromAddress }],
      to: toList,
      ...(bccList.length > 0 ? { bcc: bccList } : {}),
      ...(params.replyTo ? { replyTo: [{ email: params.replyTo }] } : {}),
      subject: params.subject,
      keywords: { $seen: true },
      bodyStructure: {
        type: 'multipart/alternative',
        subParts: [
          { partId: 'txt', type: 'text/plain' },
          { partId: 'htm', type: 'text/html' },
        ],
      },
      bodyValues: {
        txt: { value: params.text },
        htm: { value: params.html },
      },
    };

    const sendRes = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        Authorization: basicAuth,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        using: ['urn:ietf:params:jmap:core', 'urn:ietf:params:jmap:mail', 'urn:ietf:params:jmap:submission'],
        methodCalls: [
          ['Email/set', { accountId, create: { draft1: draftObj } }, 'e0'],
          [
            'EmailSubmission/set',
            {
              accountId,
              create: {
                sub1: {
                  identityId: identity.id,
                  emailId: '#draft1',
                },
              },
              onSuccessUpdateEmail: {
                '#sub1': {
                  [`mailboxIds/${draftsBox.id}`]: null,
                  [`mailboxIds/${sentBox.id}`]: true,
                },
              },
            },
            's0',
          ],
        ],
      }),
      signal: AbortSignal.timeout(15000),
    });

    if (!sendRes.ok) {
      return { ok: false, error: `Stalwart JMAP send failed (HTTP ${sendRes.status})` };
    }
    const sendJson: any = await sendRes.json();
    const emailErr = sendJson.methodResponses?.[0]?.[1]?.notCreated?.draft1;
    const subErr = sendJson.methodResponses?.[1]?.[1]?.notCreated?.sub1;
    if (emailErr || subErr) {
      return { ok: false, error: (emailErr || subErr)?.description || 'Stalwart rejected email submission' };
    }

    const messageId =
      sendJson.methodResponses?.[0]?.[1]?.created?.draft1?.id ||
      `jmap_${Date.now()}`;
    return { ok: true, messageId };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Stalwart JMAP request failed' };
  }
}

/**
 * Core branded email sender supporting Stalwart SMTP, Stalwart JMAP, Gmail fallback, and diagnostic queue.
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
  transport?: MailLogEntry['transport'];
  error?: string;
}> {
  const mailboxKey: MailboxKey = options.mailbox || 'info';
  const identity = currentConfig.mailboxes[mailboxKey] || currentConfig.mailboxes.info;
  const logId = `mail_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const textBody = options.text || options.html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  const fromAddress = identity.address;
  const fromFormatted = `"${identity.displayName}" <${fromAddress}>`;
  const replyToAddress = options.replyTo || fromAddress;

  const preferStalwart = currentConfig.provider !== 'gmail';
  const wantJmapFirst = currentConfig.stalwartTransportMode === 'jmap';

  // 1. Stalwart JMAP if preferred
  if (preferStalwart && wantJmapFirst && isStalwartJmapConfiguredFor(mailboxKey)) {
    const jmapRes = await sendViaStalwartJmap({
      mailboxKey,
      fromAddress,
      fromName: identity.displayName,
      to: options.to,
      bcc: options.bcc,
      replyTo: replyToAddress,
      subject: options.subject,
      html: options.html,
      text: textBody,
    });
    if (jmapRes.ok) {
      appendMailLog({
        id: logId,
        timestamp: Date.now(),
        from: fromAddress,
        mailboxKey,
        to: options.to,
        subject: options.subject,
        type: options.type,
        transport: 'stalwart_jmap',
        status: 'SENT',
        messageId: jmapRes.messageId,
      });
      return { success: true, messageId: jmapRes.messageId, transport: 'stalwart_jmap' };
    }
  }

  // 2. Stalwart SMTP (465/587)
  if (preferStalwart && isStalwartSmtpConfiguredFor(mailboxKey)) {
    const smtpTransporter = getOrCreateStalwartTransporter(mailboxKey);
    if (smtpTransporter) {
      try {
        const info = await smtpTransporter.sendMail({
          from: fromFormatted,
          to: options.to,
          bcc: options.bcc,
          replyTo: replyToAddress,
          subject: options.subject,
          html: options.html,
          text: textBody,
        });
        appendMailLog({
          id: logId,
          timestamp: Date.now(),
          from: fromAddress,
          mailboxKey,
          to: options.to,
          subject: options.subject,
          type: options.type,
          transport: 'stalwart_smtp',
          status: 'SENT',
          messageId: info.messageId,
        });
        console.log(`[Stalwart SMTP] Sent from ${fromAddress} -> ${options.to} (${options.subject})`);
        return { success: true, messageId: info.messageId, transport: 'stalwart_smtp' };
      } catch (smtpErr: any) {
        console.warn(`[Stalwart SMTP] Delivery error for ${fromAddress}:`, smtpErr?.message || smtpErr);
        // Auto fallback to JMAP HTTPS if configured
        if (isStalwartJmapConfiguredFor(mailboxKey)) {
          const jmapRes = await sendViaStalwartJmap({
            mailboxKey,
            fromAddress,
            fromName: identity.displayName,
            to: options.to,
            bcc: options.bcc,
            replyTo: replyToAddress,
            subject: options.subject,
            html: options.html,
            text: textBody,
          });
          if (jmapRes.ok) {
            appendMailLog({
              id: logId,
              timestamp: Date.now(),
              from: fromAddress,
              mailboxKey,
              to: options.to,
              subject: options.subject,
              type: options.type,
              transport: 'stalwart_jmap',
              status: 'SENT',
              messageId: jmapRes.messageId,
            });
            return { success: true, messageId: jmapRes.messageId, transport: 'stalwart_jmap' };
          }
        }
        appendMailLog({
          id: logId,
          timestamp: Date.now(),
          from: fromAddress,
          mailboxKey,
          to: options.to,
          subject: options.subject,
          type: options.type,
          transport: 'stalwart_smtp',
          status: 'FAILED',
          error: smtpErr?.message || 'SMTP delivery failed',
        });
        return { success: false, transport: 'stalwart_smtp', error: smtpErr?.message || 'SMTP delivery failed' };
      }
    }
  }

  // 3. Stalwart JMAP fallback when SMTP host is empty
  if (preferStalwart && isStalwartJmapConfiguredFor(mailboxKey)) {
    const jmapRes = await sendViaStalwartJmap({
      mailboxKey,
      fromAddress,
      fromName: identity.displayName,
      to: options.to,
      bcc: options.bcc,
      replyTo: replyToAddress,
      subject: options.subject,
      html: options.html,
      text: textBody,
    });
    appendMailLog({
      id: logId,
      timestamp: Date.now(),
      from: fromAddress,
      mailboxKey,
      to: options.to,
      subject: options.subject,
      type: options.type,
      transport: 'stalwart_jmap',
      status: jmapRes.ok ? 'SENT' : 'FAILED',
      messageId: jmapRes.messageId,
      error: jmapRes.error,
    });
    return {
      success: jmapRes.ok,
      messageId: jmapRes.messageId,
      transport: 'stalwart_jmap',
      error: jmapRes.error,
    };
  }

  // 4. Gmail fallback if configured
  if (gmailTransporter) {
    try {
      const info = await gmailTransporter.sendMail({
        from: `"${identity.displayName}" <${currentConfig.user}>`,
        replyTo: fromAddress,
        to: options.to,
        bcc: options.bcc,
        subject: options.subject,
        html: options.html,
        text: textBody,
      });
      appendMailLog({
        id: logId,
        timestamp: Date.now(),
        from: `${fromAddress} (via ${currentConfig.user})`,
        mailboxKey,
        to: options.to,
        subject: options.subject,
        type: options.type,
        transport: 'gmail',
        status: 'SENT',
        messageId: info.messageId,
      });
      return { success: true, messageId: info.messageId, transport: 'gmail' };
    } catch (sendErr: any) {
      appendMailLog({
        id: logId,
        timestamp: Date.now(),
        from: currentConfig.user,
        mailboxKey,
        to: options.to,
        subject: options.subject,
        type: options.type,
        transport: 'gmail',
        status: 'FAILED',
        error: sendErr?.message || 'Gmail delivery failed',
      });
      return { success: false, transport: 'gmail', error: sendErr?.message };
    }
  }

  // 5. Diagnostic / Queued simulation mode when no live transport is configured yet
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
  console.log(`[MailService QUEUED] ${fromAddress} -> ${options.to} | "${options.subject}"`);
  return { success: true, simulated: true, transport: 'simulated' };
}

function getExecutiveAlertRecipient(): string {
  return currentConfig.mailboxes.edwin.address || 'edwin@eaziprints.com';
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
              <div>${escapeHtml(params.footerNote || 'Official communication sent via EaziPrints Stalwart Mail Infrastructure.')}</div>
              <div style="margin-top:8px;color:#64748b;">
                &copy; ${year} EaziPrints &bull;
                <a href="https://eaziprints.com" style="color:#93c5fd;text-decoration:none;">eaziprints.com</a> &bull;
                <a href="mailto:${escapeHtml(params.fromIdentity.address)}" style="color:#93c5fd;text-decoration:none;">${escapeHtml(params.fromIdentity.address)}</a>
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
  const salesIdentity = currentConfig.mailboxes.sales;

  const planTitles: Record<string, string> = {
    free: 'Free Starter',
    starter: 'Starter Partner (₹99/mo)',
    business: 'Business Unlimited (₹599/mo)',
    business_annual: 'Business Yearly Unlimited (₹5,999/yr)',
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
      <tr>
        <td style="padding:6px 12px;color:#64748b;">Shop Name</td>
        <td style="padding:6px 12px;text-align:right;font-weight:700;color:#0f172a;">${escapeHtml(shopName)}</td>
      </tr>
      <tr>
        <td style="padding:6px 12px;color:#64748b;">Active Plan</td>
        <td style="padding:6px 12px;text-align:right;font-weight:700;color:#3730a3;">${escapeHtml(planName)}</td>
      </tr>
      <tr>
        <td style="padding:6px 12px;color:#64748b;">Amount</td>
        <td style="padding:6px 12px;text-align:right;font-weight:700;color:#0f172a;">₹${Number(amount || 0).toLocaleString('en-IN')}</td>
      </tr>
      <tr>
        <td style="padding:6px 12px;color:#64748b;">Billing Mode</td>
        <td style="padding:6px 12px;text-align:right;font-weight:600;color:#059669;">${isAutopay ? 'UPI Autopay Active' : adminGranted ? 'Admin Provisioned' : 'One-Time / Manual'}</td>
      </tr>
      <tr>
        <td style="padding:6px 12px;color:#64748b;">Valid Until</td>
        <td style="padding:6px 12px;text-align:right;font-weight:600;color:#0f172a;">${escapeHtml(validUntilStr)}</td>
      </tr>
      ${transactionId ? `
      <tr>
        <td style="padding:6px 12px;color:#64748b;">Reference ID</td>
        <td style="padding:6px 12px;text-align:right;font-family:monospace;font-size:12px;color:#475569;">${escapeHtml(transactionId)}</td>
      </tr>` : ''}
    </table>
    <div style="margin-bottom:20px;">
      <div style="font-weight:700;color:#0f172a;margin-bottom:8px;">What is active on your shop account:</div>
      <ul style="margin:0;padding-left:18px;color:#334155;">
        <li style="margin-bottom:4px;">Instant A4 Plain Paper (Color &amp; B&amp;W) cloud order routing &amp; Counter QR printing</li>
        <li style="margin-bottom:4px;">Direct background Auto-Print bridge for Windows, macOS &amp; Linux</li>
        <li style="margin-bottom:4px;">Automated Sunday UPI payouts &amp; live GST-ready order dashboard</li>
      </ul>
    </div>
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
    fromIdentity: salesIdentity,
  });

  const subject = `${heading} · ${shopName}`;
  if (partnerEmail && partnerEmail.includes('@')) {
    await sendEmail({
      mailbox: 'sales',
      to: partnerEmail,
      bcc: isTriggerEnabled('adminAlerts') ? executiveEmail : undefined,
      subject,
      html,
      type: 'PARTNER_SUBSCRIPTION',
    });
  } else if (isTriggerEnabled('adminAlerts')) {
    await sendEmail({
      mailbox: 'sales',
      to: executiveEmail,
      subject: `[Partner Plan Alert] ${shopName} activated ${planName}`,
      html,
      type: 'ADMIN_ALERT',
    });
  }
  return true;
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
  const infoIdentity = currentConfig.mailboxes.info;
  const executiveEmail = getExecutiveAlertRecipient();
  const recipient = String(shop?.email || shop?.ownerEmail || '').trim() || executiveEmail;
  const shopName = shop?.name || 'Print Shop';
  const shopUrl = `https://eaziprints.com/shop/${encodeURIComponent(shop?.id || '')}`;

  const bodyHtml = approved
    ? `
      <p style="margin:0 0 14px 0;">Congratulations <strong>${escapeHtml(shopName)}</strong>,</p>
      <p style="margin:0 0 16px 0;">
        Your print shop has been verified by the EaziPrints team and is now <strong>live</strong> on the network. Customers can scan your counter QR code or discover your shop online, and partner subscription plans are now unlocked in your dashboard.
      </p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f0fdf4;border:1px solid #bbf7d0;border-radius:10px;padding:14px;margin-bottom:20px;font-size:13px;">
        <tr>
          <td style="padding:4px 10px;color:#166534;font-weight:700;">Verification Status</td>
          <td style="padding:4px 10px;text-align:right;color:#15803d;font-weight:800;">Verified &amp; Live</td>
        </tr>
        <tr>
          <td style="padding:4px 10px;color:#166534;">Public Shop Link</td>
          <td style="padding:4px 10px;text-align:right;"><a href="${shopUrl}" style="color:#15803d;font-weight:600;">${escapeHtml(shopUrl)}</a></td>
        </tr>
      </table>
      <p style="margin:0 0 18px 0;">
        Next step: open your Partner Dashboard to download the one-click Printer Connector (<strong>v${escapeHtml(AGENT_VERSION)}</strong>) so paid orders print automatically on your A4 Color &amp; B&amp;W printers.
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
        Please update your shop details in the dashboard or reply directly to <a href="mailto:info@eaziprints.com" style="color:#4338ca;font-weight:600;">info@eaziprints.com</a> so we can re-verify your listing quickly.
      </p>
    `;

  const html = wrapBrandEmailShell({
    eyebrow: 'EaziPrints Partner Verification',
    title: approved ? `Shop Verified: ${shopName}` : `Action Needed: ${shopName} Verification`,
    accentHex: approved ? '#065f46' : '#9f1239',
    bodyHtml,
    fromIdentity: infoIdentity,
  });

  const res = await sendEmail({
    mailbox: 'info',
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
 * 3. Automated Weekly Sunday UPI Settlement Payout Receipt (edwin@eaziprints.com)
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
  const edwinIdentity = currentConfig.mailboxes.edwin;
  const recipient = String(shop?.email || shop?.ownerEmail || '').trim() || edwinIdentity.address;
  const shopName = shop?.name || 'Partner Print Shop';

  const bodyHtml = `
    <p style="margin:0 0 14px 0;">Hello <strong>${escapeHtml(shopName)}</strong>,</p>
    <p style="margin:0 0 18px 0;">
      Your weekly EaziPrints payout batch <strong>${escapeHtml(record.id)}</strong> has been settled to your registered UPI ID.
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:16px;margin-bottom:20px;font-size:13px;">
      <tr>
        <td style="padding:6px 12px;color:#64748b;">Orders Settled</td>
        <td style="padding:6px 12px;text-align:right;font-weight:700;color:#0f172a;">${record.orderCount} order(s)</td>
      </tr>
      <tr>
        <td style="padding:6px 12px;color:#64748b;">Customer Collected</td>
        <td style="padding:6px 12px;text-align:right;color:#334155;">₹${Number(record.customerCollected || 0).toFixed(2)}</td>
      </tr>
      <tr>
        <td style="padding:6px 12px;color:#64748b;">Platform Adjustment / Fee</td>
        <td style="padding:6px 12px;text-align:right;color:#334155;">₹${Number(record.platformFee || 0).toFixed(2)}</td>
      </tr>
      <tr>
        <td style="padding:10px 12px;border-top:1px solid #cbd5e1;font-weight:800;color:#0f172a;">Net Payout Transferred</td>
        <td style="padding:10px 12px;border-top:1px solid #cbd5e1;text-align:right;font-weight:800;font-size:16px;color:#059669;">₹${Number(record.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
      </tr>
      <tr>
        <td style="padding:6px 12px;color:#64748b;">Destination UPI</td>
        <td style="padding:6px 12px;text-align:right;font-family:monospace;color:#0f172a;">${escapeHtml(record.upiId)}</td>
      </tr>
      ${record.reference ? `
      <tr>
        <td style="padding:6px 12px;color:#64748b;">UTR / Bank Reference</td>
        <td style="padding:6px 12px;text-align:right;font-family:monospace;color:#0f172a;">${escapeHtml(record.reference)}</td>
      </tr>` : ''}
    </table>
    <p style="margin:0;color:#475569;font-size:13px;">
      If you have any questions about this settlement, simply reply to this email.
    </p>
  `;

  const html = wrapBrandEmailShell({
    eyebrow: 'EaziPrints Weekly Payout',
    title: `₹${Number(record.amount || 0).toFixed(2)} Settled · ${shopName}`,
    accentHex: '#0f172a',
    bodyHtml,
    fromIdentity: edwinIdentity,
  });

  const res = await sendEmail({
    mailbox: 'edwin',
    to: recipient,
    bcc: recipient !== edwinIdentity.address && isTriggerEnabled('adminAlerts') ? edwinIdentity.address : undefined,
    subject: `Payout Settled: ₹${Number(record.amount || 0).toFixed(2)} (${record.id}) · ${shopName}`,
    html,
    type: 'SETTLEMENT_PAYOUT',
  });
  return { success: res.success, simulated: res.simulated, error: res.error };
}

/**
 * 4. Automated Print Order Paid Notification (info@eaziprints.com)
 */
export async function sendPrintOrderPaidEmail(params: {
  order: any;
  shop: any;
}): Promise<boolean> {
  if (!isTriggerEnabled('printOrders')) return false;
  const { order, shop } = params;
  const infoIdentity = currentConfig.mailboxes.info;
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
    eyebrow: 'EaziPrints Order Confirmation',
    title: `Print Order Confirmed #${token}`,
    accentHex: '#312e81',
    bodyHtml,
    fromIdentity: infoIdentity,
  });

  await sendEmail({
    mailbox: 'info',
    to: recipient,
    subject: `Print Token #${token} Confirmed · ${shopName}`,
    html,
    type: 'PRINT_ORDER',
  });
  return true;
}

/**
 * 5. Automated Store Order Confirmation Email (sales@ for partner wholesale, info@ for public store)
 */
export async function sendStoreOrderConfirmationEmail(order: any): Promise<boolean> {
  if (!isTriggerEnabled('storeOrders')) return false;
  const customerEmail = String(order.customerEmail || order.deliveryAddress?.email || '').trim();
  const executiveEmail = getExecutiveAlertRecipient();
  const isPartnerOrder = order.orderType === 'PARTNER_STORE';
  const mailboxKey: MailboxKey = isPartnerOrder ? 'sales' : 'info';

  const html = generateStoreOrderEmailHtml(order);
  const subject = `Order Confirmed #${order.orderNumber} · EaziPrints`;

  try {
    if (customerEmail && customerEmail.includes('@')) {
      await sendEmail({
        mailbox: mailboxKey,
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
    console.error('[MailService] Error sending store order email:', err.message);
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
    .map(
      (h) =>
        `<li style="margin-bottom:8px;color:#1e293b;">${escapeHtml(h)}</li>`
    )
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
 * 7. Direct Branded Email Composer (sales@ / info@ / edwin@)
 */
export async function sendDirectBrandedEmail(params: {
  mailbox: MailboxKey;
  to: string;
  subject: string;
  message: string;
  headline?: string;
}): Promise<{ success: boolean; simulated?: boolean; transport?: string; error?: string }> {
  const identity = currentConfig.mailboxes[params.mailbox] || currentConfig.mailboxes.info;
  const bodyHtml = `<div style="white-space:pre-line;color:#1e293b;">${escapeHtml(params.message)}</div>`;
  const html = wrapBrandEmailShell({
    eyebrow: identity.displayName,
    title: params.headline?.trim() || params.subject,
    accentHex: params.mailbox === 'edwin' ? '#0f172a' : params.mailbox === 'sales' ? '#312e81' : '#065f46',
    bodyHtml,
    fromIdentity: identity,
  });

  return sendEmail({
    mailbox: params.mailbox,
    to: params.to,
    subject: params.subject,
    html,
    type: 'DIRECT_MAIL',
  });
}

/**
 * Generate responsive HTML email for Store Orders (kept clean & backward-compatible)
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
  const mailboxKey: MailboxKey = order.orderType === 'PARTNER_STORE' ? 'sales' : 'info';
  const identity = currentConfig.mailboxes[mailboxKey];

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
 * Diagnostic test email sender for any mailbox (sales@, info@, edwin@)
 */
export async function sendTestEmail(
  toEmail: string,
  mailbox: MailboxKey = 'sales'
): Promise<{ success: boolean; simulated?: boolean; transport?: string; error?: string }> {
  const identity = currentConfig.mailboxes[mailbox] || currentConfig.mailboxes.sales;
  const html = wrapBrandEmailShell({
    eyebrow: 'EaziPrints Mail Diagnostics',
    title: `Diagnostic Test from ${identity.address}`,
    accentHex: '#1e1b4b',
    bodyHtml: `
      <p style="margin:0 0 14px 0;">This diagnostic message confirms delivery from <strong>${escapeHtml(identity.address)}</strong>.</p>
      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:14px 16px;font-size:13px;">
        <div><strong>Timestamp:</strong> ${new Date().toISOString()}</div>
        <div style="margin-top:4px;"><strong>Mailbox Identity:</strong> ${escapeHtml(identity.displayName)} &lt;${escapeHtml(identity.address)}&gt;</div>
        <div style="margin-top:4px;"><strong>Stalwart SMTP Host:</strong> ${escapeHtml(currentConfig.stalwartHost || 'Not configured (using fallback/queue)')}</div>
      </div>
    `,
    fromIdentity: identity,
  });

  return sendEmail({
    mailbox,
    to: toEmail,
    subject: `EaziPrints Mail Test · ${identity.address}`,
    html,
    type: 'TEST',
  });
}

/**
 * Verify live Stalwart SMTP + JMAP reachability
 */
export async function testStalwartConnection(): Promise<{
  smtpOk: boolean;
  smtpMessage: string;
  jmapOk: boolean;
  jmapMessage: string;
}> {
  let smtpOk = false;
  let smtpMessage = 'Stalwart SMTP host not configured';
  if (currentConfig.stalwartHost) {
    const t = getOrCreateStalwartTransporter('sales') || getOrCreateStalwartTransporter('info') || getOrCreateStalwartTransporter('edwin');
    if (!t) {
      smtpMessage = 'Set a Stalwart submission password or master relay password first';
    } else {
      try {
        await t.verify();
        smtpOk = true;
        smtpMessage = `SMTP TLS handshake verified at ${currentConfig.stalwartHost}:${currentConfig.stalwartPort}`;
      } catch (err: any) {
        smtpMessage = err?.message || 'SMTP connection failed';
      }
    }
  }

  let jmapOk = false;
  let jmapMessage = 'Stalwart JMAP URL not configured';
  const endpoints = resolveJmapBase();
  if (endpoints) {
    const auth = getStalwartAuthFor('sales') || getStalwartAuthFor('info') || getStalwartAuthFor('edwin');
    if (!auth) {
      jmapMessage = 'Set a mailbox or master password to verify JMAP';
    } else {
      try {
        const res = await fetch(endpoints.sessionUrl, {
          headers: { Authorization: 'Basic ' + Buffer.from(`${auth.user}:${auth.pass}`).toString('base64') },
          signal: AbortSignal.timeout(7000),
        });
        if (res.ok) {
          jmapOk = true;
          jmapMessage = `JMAP authenticated at ${endpoints.sessionUrl}`;
        } else {
          jmapMessage = `JMAP returned HTTP ${res.status}`;
        }
      } catch (err: any) {
        jmapMessage = err?.message || 'JMAP connection failed';
      }
    }
  }

  return { smtpOk, smtpMessage, jmapOk, jmapMessage };
}

/**
 * Provision sales@, info@, edwin@ accounts & eaziprints.com domain on Stalwart Management API (/api/principal)
 */
export async function provisionStalwartMailboxes(): Promise<{
  success: boolean;
  details: Array<{ address: string; status: string }>;
  error?: string;
}> {
  const endpoints = resolveJmapBase();
  if (!endpoints) {
    return {
      success: false,
      details: [],
      error: 'Enter your Stalwart Server URL (e.g. https://mail.eaziprints.com) first.',
    };
  }
  if (!currentConfig.stalwartAdminUser || !currentConfig.stalwartAdminPass) {
    return {
      success: false,
      details: [],
      error: 'Enter Stalwart Admin username & password first.',
    };
  }

  const adminAuth =
    'Basic ' +
    Buffer.from(`${currentConfig.stalwartAdminUser}:${currentConfig.stalwartAdminPass}`).toString('base64');

  const details: Array<{ address: string; status: string }> = [];

  try {
    // 1. Ensure domain eaziprints.com exists
    await fetch(`${endpoints.apiBase}/api/principal`, {
      method: 'POST',
      headers: {
        Authorization: adminAuth,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        type: 'domain',
        name: currentConfig.domain || 'eaziprints.com',
        description: 'EaziPrints Official Domain',
      }),
      signal: AbortSignal.timeout(8000),
    }).catch(() => {});

    // 2. Ensure each mailbox (sales@, info@, edwin@) exists
    for (const key of ['sales', 'info', 'edwin'] as MailboxKey[]) {
      const mb = currentConfig.mailboxes[key];
      const pass = (mb.password || currentConfig.stalwartMasterPass || '').trim();
      if (!pass) {
        details.push({ address: mb.address, status: 'Skipped (no password set)' });
        continue;
      }

      const checkRes = await fetch(`${endpoints.apiBase}/api/principal/${encodeURIComponent(mb.address)}`, {
        headers: { Authorization: adminAuth },
        signal: AbortSignal.timeout(8000),
      });

      if (checkRes.ok) {
        details.push({ address: mb.address, status: 'Verified active on Stalwart' });
        continue;
      }

      const createRes = await fetch(`${endpoints.apiBase}/api/principal`, {
        method: 'POST',
        headers: {
          Authorization: adminAuth,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          type: 'individual',
          name: mb.address,
          description: mb.displayName,
          secrets: [pass],
          emails: [mb.address],
          roles: ['user'],
        }),
        signal: AbortSignal.timeout(8000),
      });

      if (createRes.ok) {
        details.push({ address: mb.address, status: 'Created on Stalwart' });
      } else {
        const txt = await createRes.text().catch(() => '');
        details.push({
          address: mb.address,
          status: `Error HTTP ${createRes.status}${txt ? `: ${txt.slice(0, 80)}` : ''}`,
        });
      }
    }

    return { success: true, details };
  } catch (err: any) {
    return { success: false, details, error: err?.message || 'Stalwart Principal API failed' };
  }
}

/**
 * Fetch real inbound messages from Stalwart JMAP for sales@, info@, or edwin@
 */
export async function fetchStalwartInbox(
  mailboxKey: MailboxKey,
  limitCount = 20
): Promise<{
  connected: boolean;
  address: string;
  messages: Array<{
    id: string;
    from: string;
    subject: string;
    preview: string;
    receivedAt: string;
    unread: boolean;
  }>;
  note?: string;
}> {
  const identity = currentConfig.mailboxes[mailboxKey] || currentConfig.mailboxes.sales;
  const endpoints = resolveJmapBase();
  const auth = getStalwartAuthFor(mailboxKey);

  if (!endpoints || !auth) {
    return {
      connected: false,
      address: identity.address,
      messages: [],
      note: 'Connect your Stalwart JMAP URL and mailbox password in Stalwart Setup to inspect real inbound emails.',
    };
  }

  const basicAuth = 'Basic ' + Buffer.from(`${auth.user}:${auth.pass}`).toString('base64');

  try {
    const sessRes = await fetch(endpoints.sessionUrl, {
      headers: { Authorization: basicAuth },
      signal: AbortSignal.timeout(8000),
    });
    if (!sessRes.ok) {
      return {
        connected: false,
        address: identity.address,
        messages: [],
        note: `Stalwart JMAP auth failed (HTTP ${sessRes.status})`,
      };
    }
    const session: any = await sessRes.json();
    const apiUrl = session.apiUrl || endpoints.jmapUrl;
    const accountId =
      session.primaryAccounts?.['urn:ietf:params:jmap:mail'] ||
      Object.keys(session.accounts || {})[0];
    if (!accountId) {
      return { connected: false, address: identity.address, messages: [], note: 'No JMAP mail account found' };
    }

    const mbRes = await fetch(apiUrl, {
      method: 'POST',
      headers: { Authorization: basicAuth, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        using: ['urn:ietf:params:jmap:core', 'urn:ietf:params:jmap:mail'],
        methodCalls: [['Mailbox/get', { accountId, ids: null }, 'mb0']],
      }),
      signal: AbortSignal.timeout(8000),
    });
    const mbJson: any = await mbRes.json();
    const mboxes: any[] = mbJson.methodResponses?.[0]?.[1]?.list || [];
    const inbox = mboxes.find((m) => m.role === 'inbox') || mboxes[0];
    if (!inbox?.id) {
      return { connected: true, address: identity.address, messages: [] };
    }

    const msgRes = await fetch(apiUrl, {
      method: 'POST',
      headers: { Authorization: basicAuth, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        using: ['urn:ietf:params:jmap:core', 'urn:ietf:params:jmap:mail'],
        methodCalls: [
          [
            'Email/query',
            {
              accountId,
              filter: { inMailbox: inbox.id },
              sort: [{ property: 'receivedAt', isAscending: false }],
              limit: limitCount,
            },
            'q0',
          ],
          [
            'Email/get',
            {
              accountId,
              '#ids': { resultOf: 'q0', name: 'Email/query', path: '/ids' },
              properties: ['id', 'from', 'subject', 'preview', 'receivedAt', 'keywords'],
            },
            'g0',
          ],
        ],
      }),
      signal: AbortSignal.timeout(10000),
    });

    const msgJson: any = await msgRes.json();
    const list: any[] = msgJson.methodResponses?.[1]?.[1]?.list || [];

    return {
      connected: true,
      address: identity.address,
      messages: list.map((m) => ({
        id: String(m.id),
        from: m.from?.[0]?.name
          ? `${m.from[0].name} <${m.from[0].email}>`
          : m.from?.[0]?.email || 'Unknown sender',
        subject: m.subject || '(No subject)',
        preview: m.preview || '',
        receivedAt: m.receivedAt || '',
        unread: !m.keywords?.$seen,
      })),
    };
  } catch (err: any) {
    return {
      connected: false,
      address: identity.address,
      messages: [],
      note: err?.message || 'Could not reach Stalwart JMAP endpoint',
    };
  }
}

/**
 * Sanitized diagnostic status returned strictly to authenticated Super Admins (ZERO raw secrets returned!)
 */
export function getMailStatus() {
  const anyStalwartSmtp =
    isStalwartSmtpConfiguredFor('sales') ||
    isStalwartSmtpConfiguredFor('info') ||
    isStalwartSmtpConfiguredFor('edwin');
  const anyStalwartJmap =
    isStalwartJmapConfiguredFor('sales') ||
    isStalwartJmapConfiguredFor('info') ||
    isStalwartJmapConfiguredFor('edwin');

  const activeEngine = anyStalwartSmtp
    ? 'stalwart_smtp'
    : anyStalwartJmap
      ? 'stalwart_jmap'
      : gmailTransporter
        ? 'gmail'
        : 'diagnostic_queue';

  return {
    activeEngine,
    provider: currentConfig.provider,
    domain: currentConfig.domain,
    stalwartHost: currentConfig.stalwartHost,
    stalwartPort: currentConfig.stalwartPort,
    stalwartSecure: currentConfig.stalwartSecure,
    stalwartJmapUrl: currentConfig.stalwartJmapUrl,
    stalwartAdminUser: currentConfig.stalwartAdminUser,
    hasStalwartAdminPass: Boolean(currentConfig.stalwartAdminPass),
    stalwartMasterUser: currentConfig.stalwartMasterUser,
    hasStalwartMasterPass: Boolean(currentConfig.stalwartMasterPass),
    stalwartTransportMode: currentConfig.stalwartTransportMode,
    mailboxes: (['sales', 'info', 'edwin'] as MailboxKey[]).map((key) => {
      const mb = currentConfig.mailboxes[key];
      return {
        key: mb.key,
        address: mb.address,
        displayName: mb.displayName,
        role: mb.role,
        signature: mb.signature,
        hasPassword: Boolean(mb.password && mb.password.trim()),
        smtpReady: isStalwartSmtpConfiguredFor(key),
        jmapReady: isStalwartJmapConfiguredFor(key),
      };
    }),
    triggers: currentConfig.triggers,
    // Legacy Gmail diagnostic fields
    user: currentConfig.user,
    clientId: currentConfig.clientId,
    projectId: currentConfig.projectId,
    hasRefreshToken: Boolean(currentConfig.refreshToken && currentConfig.refreshToken.trim()),
    hasAppPassword: Boolean(currentConfig.appPassword && currentConfig.appPassword.trim()),
    isTransporterActive: anyStalwartSmtp || anyStalwartJmap || gmailTransporter !== null,
    recentLogs: recentLogs.slice(0, 60),
  };
}

/**
 * Non-destructive update of Stalwart / Mailbox / Trigger / Gmail credentials
 */
export function updateMailCredentials(updates: any) {
  const next: Partial<MailConfig> = {};

  if (updates.provider === 'stalwart' || updates.provider === 'gmail' || updates.provider === 'auto') {
    next.provider = updates.provider;
  }
  if (typeof updates.domain === 'string' && updates.domain.trim()) {
    next.domain = updates.domain.trim().toLowerCase();
  }
  if (typeof updates.stalwartHost === 'string') {
    next.stalwartHost = updates.stalwartHost.trim();
  }
  if (updates.stalwartPort !== undefined && !isNaN(Number(updates.stalwartPort))) {
    const p = Number(updates.stalwartPort);
    next.stalwartPort = p;
    next.stalwartSecure = updates.stalwartSecure !== undefined ? Boolean(updates.stalwartSecure) : p === 465;
  }
  if (typeof updates.stalwartSecure === 'boolean') {
    next.stalwartSecure = updates.stalwartSecure;
  }
  if (typeof updates.stalwartJmapUrl === 'string') {
    next.stalwartJmapUrl = updates.stalwartJmapUrl.trim().replace(/\/+$/, '');
  }
  if (typeof updates.stalwartAdminUser === 'string') {
    next.stalwartAdminUser = updates.stalwartAdminUser.trim();
  }
  if (typeof updates.stalwartAdminPass === 'string' && updates.stalwartAdminPass.trim()) {
    next.stalwartAdminPass = updates.stalwartAdminPass.trim();
  }
  if (typeof updates.stalwartMasterUser === 'string') {
    next.stalwartMasterUser = updates.stalwartMasterUser.trim();
  }
  if (typeof updates.stalwartMasterPass === 'string' && updates.stalwartMasterPass.trim()) {
    next.stalwartMasterPass = updates.stalwartMasterPass.trim();
  }
  if (
    updates.stalwartTransportMode === 'smtp' ||
    updates.stalwartTransportMode === 'jmap' ||
    updates.stalwartTransportMode === 'auto'
  ) {
    next.stalwartTransportMode = updates.stalwartTransportMode;
  }

  if (updates.mailboxes && typeof updates.mailboxes === 'object') {
    const mbUpdates: any = {};
    for (const key of ['sales', 'info', 'edwin'] as MailboxKey[]) {
      const src = updates.mailboxes[key];
      if (!src || typeof src !== 'object') continue;
      mbUpdates[key] = {
        ...currentConfig.mailboxes[key],
        ...(typeof src.address === 'string' && src.address.includes('@') ? { address: src.address.trim().toLowerCase() } : {}),
        ...(typeof src.displayName === 'string' && src.displayName.trim() ? { displayName: src.displayName.trim() } : {}),
        ...(typeof src.signature === 'string' ? { signature: src.signature.trim() } : {}),
        ...(typeof src.password === 'string' && src.password.trim() ? { password: src.password.trim() } : {}),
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

  if (typeof updates.user === 'string' && updates.user.trim()) next.user = updates.user.trim();
  if (typeof updates.refreshToken === 'string' && updates.refreshToken.trim()) next.refreshToken = updates.refreshToken.trim();
  if (typeof updates.appPassword === 'string' && updates.appPassword.trim()) next.appPassword = updates.appPassword.trim();

  saveConfig(next);
  return getMailStatus();
}

export async function exchangeOAuthCode(code: string, redirectUri: string) {
  try {
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: currentConfig.clientId,
        client_secret: currentConfig.clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });
    const data = await res.json();
    if (!res.ok || data.error) {
      throw new Error(data.error_description || data.error || 'Failed to exchange authorization code');
    }
    if (data.refresh_token) {
      saveConfig({ refreshToken: data.refresh_token });
      return { success: true, message: 'Google OAuth refresh token acquired and saved successfully!' };
    }
    return { success: true, message: 'Tokens acquired (existing refresh token preserved)' };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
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
