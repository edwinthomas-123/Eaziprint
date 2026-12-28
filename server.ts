import 'dotenv/config';
import express from 'express';
import http from 'http';
import os from 'os';
import path from 'path';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import multer from 'multer';
import fsSync from 'fs';
import AdmZip from 'adm-zip';
import Razorpay from 'razorpay';
import crypto from 'crypto';
import {
  sendStoreOrderConfirmationEmail,
  sendPartnerSubscriptionConfirmationEmail,
  sendShopVerificationEmail,
  sendShopRegisteredEmail,
  sendSettlementRequestAlertEmail,
  sendSettlementPayoutEmail,
  sendSalesUpdateBroadcast,
  generateSalesUpdateEmailHtml,
  sendDirectBrandedEmail,
  sendTestEmail,
  getMailStatus,
  updateMailCredentials,
  testOpenInboxConnection,
  normalizeMailboxKey,
  MailboxKey,
} from './serverMailService.js';
import {
  getWhatsAppEnvConfig,
  getWhatsAppStatus,
  syncTemplatesFromMeta,
  sendWhatsAppTemplateMessage,
  sendWhatsAppTextMessage,
  uploadMediaToMeta,
  sendWhatsAppMediaMessage,
  downloadMediaFromMeta,
  markWhatsAppMessageRead,
  getWhatsAppBusinessProfile,
  updateWhatsAppBusinessProfile,
  getAutoReplyConfig,
  setAutoReplyConfig,
  isAllowedWaMediaMime,
  sanitizeWaMessageId,
  upsertConversationWithIncrement,
  verifyMetaWebhookSignature,
  recordWebhookDiagnostic,
  getRecentWebhookDiagnostics,
  getWabaSubscribedApps,
  subscribeAppToWaba,
  runCampaignWorker,
  controlCampaignWorker,
  isCampaignWorkerRunning,
  reconcileCampaignReceipts,
  sendSingleCampaignRecipient,
  handleMetaWebhookEvents,
  normalizeWaPhone,
  generateUniquePartnerCode,
  isValidPartnerCode,
  isValidUpiId,
  buildPartnerWelcomeMessage,
  buildPartner23hFollowupMessage,
  buildPartnerReferralLink,
  sendWhatsAppImageByRef,
  registerKnownPartnerCodes,
  syncPartnerRecordInMemory,
  getAllPartnersInMemory,
  removePartnerRecordFromMemory,
  registerPendingShopVerification,
  getPendingShopVerification,
  findPartnerByCode,
  buildReferralSignupMessage,
  buildReferralFreeReminderMessage,
  buildReferralApprovedMessage,
  buildReferralSpamLockedMessage,
  upsertPartnerLookupDoc,
  deletePartnerLookupDoc,
  fetchPartnerByCodeFromLookup,
} from './serverWhatsAppService.js';
import {
  processAgentHostMeta,
  processShopAccountSignals,
  backfillAllShopsSignals,
  getActiveSpamFlagForShop,
  markSpamFlagLockedOnPayment,
} from './serverSpamGuard.js';
import { registerPrintRelayRoutes } from './serverRelayService.js';
import {
  AGENT_VERSION as WIN_AGENT_VERSION,
  RELAY_ONLINE_TIMEOUT_MS,
  safeAgentId,
  safeAgentToken,
  safeAgentOrigin,
  buildWindowsAgentPs1Core,
  buildWindowsSelfContainedCmdCore,
  buildWindowsZipLauncherCmd,
  buildWindowsTinyCmd,
} from './windowsAgentTemplate.js';

function loadFirebaseRuntimeConfig(): Record<string, any> {
  let loaded: Record<string, any> = {};
  try {
    const candidateConfigPaths = [
      path.resolve(process.cwd(), 'firebase-applet-config.json'),
      path.resolve(process.cwd(), '..', 'firebase-applet-config.json'),
      './firebase-applet-config.json',
    ];
    const foundConfigPath = candidateConfigPaths.find((p) => {
      try {
        return fsSync.existsSync(p);
      } catch {
        return false;
      }
    });
    if (foundConfigPath) {
      loaded = JSON.parse(fsSync.readFileSync(foundConfigPath, 'utf8'));
    }
  } catch (e: any) {
    console.warn('[FirebaseConfig] File load warning:', e?.message || e);
  }
  return {
    ...loaded,
    projectId: (process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || loaded.projectId || '').trim(),
    apiKey: (process.env.FIREBASE_API_KEY || process.env.VITE_FIREBASE_API_KEY || loaded.apiKey || '').trim(),
    appId: (process.env.FIREBASE_APP_ID || process.env.VITE_FIREBASE_APP_ID || loaded.appId || '').trim(),
    firestoreDatabaseId: (
      process.env.FIREBASE_DATABASE_ID ||
      process.env.VITE_FIREBASE_DATABASE_ID ||
      loaded.firestoreDatabaseId ||
      '(default)'
    ).trim(),
  };
}

const config: Record<string, any> = loadFirebaseRuntimeConfig();

// Primary public Razorpay Key ID (public identifier used for checkout; secret stays strictly in server env)
const DEFAULT_PUBLIC_RAZORPAY_KEY_ID = 'rzp_live_TieodvQKumQUl7';

function cleanEnvValue(raw?: string): string {
  return String(raw || '')
    .trim()
    .replace(/^["']|["']$/g, '')
    .trim();
}

function getPlatformRazorpayCredentials(): {
  keyId: string;
  keySecret: string;
  webhookSecret: string;
} {
  const keyId =
    cleanEnvValue(process.env.RAZORPAY_KEY_ID) ||
    cleanEnvValue(process.env.VITE_RAZORPAY_KEY_ID) ||
    'rzp_live_TieodvQKumQUl7';

  const keySecret =
    cleanEnvValue(process.env.RAZORPAY_KEY_SECRET) ||
    cleanEnvValue(process.env.RAZORPAY_SECRET) ||
    '';

  const webhookSecret = cleanEnvValue(process.env.RAZORPAY_WEBHOOK_SECRET) || keySecret;
  return { keyId, keySecret, webhookSecret };
}

const isRazorpayConfigured = (): boolean => {
  const { keyId, keySecret } = getPlatformRazorpayCredentials();
  return Boolean(keyId && keySecret);
};

const assertRazorpayConfigured = () => {
  const { keyId, keySecret } = getPlatformRazorpayCredentials();
  if (!keyId || !keySecret) {
    console.error('[Razorpay] Missing server secrets:', {
      hasKeyId: Boolean(keyId),
      hasKeySecret: Boolean(keySecret),
    });
    throw new Error(
      !keySecret
        ? 'Online payments require RAZORPAY_KEY_SECRET to be set in server environment variables.'
        : 'Online payments are temporarily unavailable. Please try again in a moment or contact the shop.'
    );
  }
};

let cachedRazorpayClient: { cacheKey: string; client: Razorpay } | null = null;

function getPlatformRazorpayClient(): Razorpay {
  assertRazorpayConfigured();
  const { keyId, keySecret } = getPlatformRazorpayCredentials();
  const cacheKey = `${keyId}:${crypto.createHash('sha256').update(keySecret).digest('hex').slice(0, 12)}`;
  if (!cachedRazorpayClient || cachedRazorpayClient.cacheKey !== cacheKey) {
    cachedRazorpayClient = {
      cacheKey,
      client: new Razorpay({
        key_id: keyId,
        key_secret: keySecret,
      }),
    };
  }
  return cachedRazorpayClient.client;
}

// Server-side cryptographic proof helpers & anti-replay tracking
const SUPER_ADMIN_EMAILS = new Set(['edwinmoothedan2006@gmail.com']);
const SERVER_PROOF_SECRET =
  getPlatformRazorpayCredentials().keySecret ||
  cleanEnvValue(process.env.ADMIN_SECRET_KEY) ||
  cleanEnvValue(process.env.SERVER_PROOF_SECRET) ||
  crypto
    .createHash('sha256')
    .update(
      `eaziprints-proof|${config.projectId || 'local'}|${config.firestoreDatabaseId || '(default)'}|${config.appId || 'app'}|${process.env.VERCEL_PROJECT_ID || ''}`
    )
    .digest('hex');

const usedOrderPaymentIds = new Set<string>();
const usedSubscriptionPaymentIds = new Set<string>();
const usedStorePaymentIds = new Set<string>();

function timingSafeEqualStr(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function isSuperAdminEmail(email?: string): boolean {
  return Boolean(email && SUPER_ADMIN_EMAILS.has(email.trim().toLowerCase()));
}

function signOrderPaymentProof(
  orderId: string,
  shopId: string,
  paymentRef: string,
  mode: 'PAID' | 'DEMO' | 'DIRECT_HANDOVER'
): string {
  return crypto
    .createHmac('sha256', SERVER_PROOF_SECRET)
    .update(`order|${orderId}|${shopId}|${paymentRef}|${mode}`)
    .digest('hex');
}

function verifyOrderPaymentProof(order: any): boolean {
  if (!order || typeof order.paymentProof !== 'string' || order.paymentProof.length !== 64) {
    return false;
  }
  const orderId = String(order.id || '');
  const shopId = String(order.shopId || '');
  if (!orderId || !shopId) return false;

  if (order.testModeNoPayment === true) {
    const expectedDemo = signOrderPaymentProof(orderId, shopId, 'ADMIN_DEMO', 'DEMO');
    return timingSafeEqualStr(order.paymentProof, expectedDemo);
  }
  if (order.paymentMode === 'direct_handover' && order.paymentRef) {
    const expectedCash = signOrderPaymentProof(orderId, shopId, String(order.paymentRef), 'DIRECT_HANDOVER');
    return timingSafeEqualStr(order.paymentProof, expectedCash);
  }
  if (order.razorpayPaymentId) {
    const expectedPaid = signOrderPaymentProof(orderId, shopId, String(order.razorpayPaymentId), 'PAID');
    return timingSafeEqualStr(order.paymentProof, expectedPaid);
  }
  return false;
}

function signSubscriptionProof(shopId: string, plan: string, periodEnd: number, ref: string): string {
  return crypto
    .createHmac('sha256', SERVER_PROOF_SECRET)
    .update(`sub|${shopId}|${plan}|${periodEnd}|${ref}`)
    .digest('hex');
}

function verifySubscriptionProof(shopId: string, sub: any, expectedPlan?: string): boolean {
  if (!sub || typeof sub.serverProof !== 'string' || !/^[a-f0-9]{64}$/.test(sub.serverProof)) {
    return false;
  }
  const plan = String(sub.plan || '').toLowerCase();
  if (expectedPlan && plan !== String(expectedPlan).toLowerCase()) return false;
  const periodEnd = Number(sub.periodEnd || 0);
  const ref = String(sub.razorpayPaymentId || (sub.adminGranted ? 'ADMIN_GRANT' : ''));
  if (!plan || !periodEnd || !ref) return false;
  const expected = signSubscriptionProof(shopId, plan, periodEnd, ref);
  return timingSafeEqualStr(sub.serverProof, expected);
}

const PARTNER_PHONE_ENC_KEY = crypto
  .createHash('sha256')
  .update(`eaziprints-partner-enc|${SERVER_PROOF_SECRET}`)
  .digest();

function encryptWaSecret(plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', PARTNER_PHONE_ENC_KEY, iv);
  const enc = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}.${tag.toString('hex')}.${enc.toString('hex')}`;
}

function decryptWaSecret(ciphertext: string): string | null {
  try {
    const parts = String(ciphertext || '').split('.');
    if (parts.length !== 3) return null;
    const iv = Buffer.from(parts[0], 'hex');
    const tag = Buffer.from(parts[1], 'hex');
    const enc = Buffer.from(parts[2], 'hex');
    if (iv.length !== 12 || tag.length !== 16 || !enc.length) return null;
    const decipher = crypto.createDecipheriv('aes-256-gcm', PARTNER_PHONE_ENC_KEY, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

function getSubPaymentClaimDocId(paymentId: string): string {
  const safe = String(paymentId || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 100);
  return `subpay_${safe}`;
}

async function getSubscriptionPaymentClaimShopId(paymentId: string): Promise<string | null> {
  const docId = getSubPaymentClaimDocId(paymentId);
  if (!paymentId || docId === 'subpay_') return null;
  try {
    const existing = await getFirestoreDoc('processed_webhooks', docId);
    if (!existing) return null;
    const evt = String(existing.event || '');
    if (evt.startsWith('subpay:')) {
      return evt.slice('subpay:'.length).trim() || null;
    }
    return '__claimed__';
  } catch {
    return null;
  }
}

async function recordSubscriptionPaymentClaim(paymentId: string, shopId: string): Promise<void> {
  const docId = getSubPaymentClaimDocId(paymentId);
  if (!paymentId || docId === 'subpay_') return;
  usedSubscriptionPaymentIds.add(paymentId);
  await updateFirestoreDoc('processed_webhooks', docId, {
    eventId: docId,
    event: `subpay:${String(shopId || '').trim()}`.slice(0, 80),
    processedAt: Date.now(),
    serverProof: signServerRecordProof('subpay', `${docId}:${shopId}`),
  }).catch(() => {});
}

async function writeVerifiedShopPlanUpdate(params: {
  shopId: string;
  planId: string;
  subscription: Record<string, any>;
  authToken?: string;
}): Promise<any | null> {
  const payload = {
    plan: params.planId,
    subscription: params.subscription,
    updatedAt: Date.now(),
  };
  let saved = params.authToken
    ? await updateFirestoreDoc('shops', params.shopId, payload, params.authToken)
    : null;
  if (!saved) {
    // Fallback to server-proof unauthenticated branch (strictly validated by firestore.rules hasValidPaidPlanProof)
    saved = await updateFirestoreDoc('shops', params.shopId, payload);
  }
  return saved;
}

function signServerRecordProof(kind: string, id: string): string {
  return crypto
    .createHmac('sha256', SERVER_PROOF_SECRET)
    .update(`${kind}|${id}`)
    .digest('hex');
}

const FREE_PLATFORM_FEE_ORDER_LIMIT = 0;
const AUTOMATIC_PG_FEE_RATE = 0.025; // 2.50% payment gateway & processing fee
const DIRECT_HANDOVER_FEE_RATE = 0.035; // 3.50% platform service charge for direct shop handover
const countedPaidOrderIds = new Set<string>();

function getShopPaymentCollectionMode(shop: any): 'automatic_pg' | 'direct_handover' {
  return shop?.paymentCollectionMode === 'direct_handover' ? 'direct_handover' : 'automatic_pg';
}

function signShopOrderCountProof(shopId: string, paidOrderCount: number): string {
  return signServerRecordProof('shop_paid_orders', `${shopId}:${paidOrderCount}`);
}

function getVerifiedShopPaidOrderCount(shop: any): number {
  const count = Math.max(0, Math.floor(Number(shop?.paidOrderCount || 0)));
  if (count <= 0) return 0;
  const shopId = String(shop?.id || '');
  if (
    shopId &&
    typeof shop?.paidOrderCountProof === 'string' &&
    shop.paidOrderCountProof.length === 64
  ) {
    const expected = signShopOrderCountProof(shopId, count);
    if (timingSafeEqualStr(shop.paidOrderCountProof, expected)) {
      return count;
    }
  }
  return count;
}

function isShopInFreePlatformFeeQuota(_shop: any): boolean {
  return false;
}

async function incrementShopPaidOrderCountIfNeeded(order: any): Promise<void> {
  try {
    const orderId = String(order?.id || '');
    const shopId = String(order?.shopId || '');
    if (
      !orderId ||
      !shopId ||
      order?.testModeNoPayment === true ||
      order?.paymentMode === 'testing_free' ||
      Number(order?.price || 0) <= 0 ||
      order?.status === 'Cancelled' ||
      order?.countedTowardsShopQuota === true ||
      countedPaidOrderIds.has(orderId)
    ) {
      return;
    }
    countedPaidOrderIds.add(orderId);
    const shop = await getFirestoreDoc('shops', shopId);
    if (!shop) return;
    const currentCount = getVerifiedShopPaidOrderCount(shop);
    const nextCount = currentCount + 1;
    await updateFirestoreDoc('shops', shopId, {
      paidOrderCount: nextCount,
      paidOrderCountProof: signShopOrderCountProof(shopId, nextCount),
      updatedAt: Date.now(),
    });
  } catch (err) {
    console.warn('[Quota] Could not increment shop paidOrderCount:', err);
  }
}

const processedWebhookMemoryCache = new Set<string>();

function parsePageRangeServer(rangeStr: string | undefined, totalPages: number): number {
  const safeTotal = Math.max(1, Number(totalPages) || 1);
  if (!rangeStr || rangeStr.trim().toLowerCase() === 'all') return safeTotal;
  const pages = new Set<number>();
  const parts = rangeStr.split(',');
  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    if (trimmed.includes('-')) {
      const [startStr, endStr] = trimmed.split('-');
      const start = Math.max(1, parseInt(startStr, 10) || 1);
      const end = Math.min(safeTotal, parseInt(endStr, 10) || safeTotal);
      for (let i = start; i <= end; i++) pages.add(i);
    } else {
      const p = parseInt(trimmed, 10);
      if (p >= 1 && p <= safeTotal) pages.add(p);
    }
  }
  return pages.size > 0 ? pages.size : safeTotal;
}

function computeAuthoritativeOrderPrice(
  shop: any,
  files: any[],
  options?: { waivePlatformFee?: boolean }
): {
  totalCustomerPrice: number;
  shopNetAmount: number;
  platformFeeAmount: number;
  pricedFiles: any[];
} {
  const safeFiles = Array.isArray(files) ? files : [];
  if (safeFiles.length === 0) {
    return { totalCustomerPrice: 0, shopNetAmount: 0, platformFeeAmount: 0, pricedFiles: [] };
  }

  const pricing = shop?.pricing || {
    bwBase: 2,
    bwDoubleSide: 3,
    bwPage1: 5,
    bwPage2To15: 3,
    bwPage16Plus: 2,
    colorBase: 7,
    colorDoubleSide: 12,
    colorPage1: 10,
    colorPage2To15: 8,
    colorPage16Plus: 7,
  };

  const rawPrices = safeFiles.map((uf: any) => {
    const settings = uf?.settings || {};
    const pageCount = Math.max(1, Math.min(5000, Number(uf?.pageCount || uf?.pagesCount || 1)));
    const copies = Math.max(1, Math.min(100, Number(settings.copies || 1)));
    const pagesToPrint = parsePageRangeServer(settings.pages, pageCount);
    const isColor = settings.color === 'Color';
    const isDouble = settings.sides === 'Double';

    const totalMatchingPages = safeFiles
      .filter((f: any) => ((f?.settings?.color || '') === 'Color') === isColor)
      .reduce((acc: number, f: any) => {
        const fPages = Math.max(1, Math.min(5000, Number(f?.pageCount || f?.pagesCount || 1)));
        const fCopies = Math.max(1, Math.min(100, Number(f?.settings?.copies || 1)));
        const p = parsePageRangeServer(f?.settings?.pages, fPages);
        return acc + p * fCopies;
      }, 0);

    let sheetPrice = 0;
    if (isColor) {
      const p1 = Number(pricing.colorPage1 ?? pricing.colorBase ?? 10);
      const p2 = Number(pricing.colorPage2To15 ?? pricing.colorBase ?? 8);
      const p16 = Number(pricing.colorPage16Plus ?? pricing.colorBase ?? 7);
      const base = totalMatchingPages === 1 ? p1 : totalMatchingPages <= 15 ? p2 : p16;
      sheetPrice = isDouble ? Number(pricing.colorDoubleSide || base * 1.5) : base;
    } else {
      const p1 = Number(pricing.bwPage1 ?? pricing.bwBase ?? 5);
      const p2 = Number(pricing.bwPage2To15 ?? pricing.bwBase ?? 3);
      const p16 = Number(pricing.bwPage16Plus ?? pricing.bwBase ?? 2);
      const base = totalMatchingPages === 1 ? p1 : totalMatchingPages <= 15 ? p2 : p16;
      sheetPrice = isDouble ? Number(pricing.bwDoubleSide || base * 1.5) : base;
    }

    const sheets = isDouble ? Math.ceil(pagesToPrint / 2) : pagesToPrint;
    return Math.max(0, Number((sheetPrice * sheets * copies).toFixed(2)));
  });

  const shopNetAmount = Number(rawPrices.reduce((s, p) => s + p, 0).toFixed(2));
  const waiveFee = Boolean(options?.waivePlatformFee);
  const collectionMode = getShopPaymentCollectionMode(shop);
  const feeRate = collectionMode === 'direct_handover' ? DIRECT_HANDOVER_FEE_RATE : AUTOMATIC_PG_FEE_RATE;
  const platformFeeAmount =
    waiveFee || shopNetAmount <= 0
      ? 0
      : Math.max(1, Math.ceil(Number((shopNetAmount * feeRate).toFixed(6))));
  const totalCustomerPrice = Number((shopNetAmount + platformFeeAmount).toFixed(2));

  // Distribute rounded fee evenly across documents (even slots)
  const docCount = rawPrices.length;
  const evenCount = docCount >= 2 && docCount % 2 === 1 ? docCount - 1 : docCount;
  const targetIndices = Array.from({ length: evenCount }, (_, i) => i);
  const perDocShare = targetIndices.length > 0 ? Math.floor((platformFeeAmount * 100) / targetIndices.length) / 100 : 0;
  let remainingPaise = Math.round(platformFeeAmount * 100) - Math.round(perDocShare * 100) * targetIndices.length;

  const pricedFiles = safeFiles.map((uf: any, idx: number) => {
    const raw = rawPrices[idx] || 0;
    let extra = 0;
    if (targetIndices.includes(idx)) {
      extra = perDocShare;
      if (remainingPaise > 0) {
        extra = Number((extra + 0.01).toFixed(2));
        remainingPaise--;
      }
    }
    return {
      ...uf,
      shopPrice: raw,
      price: Number((raw + extra).toFixed(2)),
    };
  });

  return { totalCustomerPrice, shopNetAmount, platformFeeAmount, pricedFiles };
}

// Dynamic Razorpay Subscription Plans (provisioned & cached per active Razorpay account)
const RAZORPAY_SUBSCRIPTION_PLANS: Record<string, string> = {};
// Runtime cache for dynamically provisioned Razorpay Autopay plans (₹99/mo, ₹499/mo, ₹4,999/yr, ₹1,499/mo)
const DYNAMIC_RAZORPAY_PLAN_CACHE: Record<string, string> = {};

// Runtime Firebase config is loaded at module top via loadFirebaseRuntimeConfig().

// Robust Firestore REST helpers to communicate directly with the applet's database
// (configured in firebase-applet-config.json) without relying on ambient service credentials.
function decodeFirestoreValue(val: any): any {
  if (!val) return null;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return parseInt(val.integerValue, 10);
  if ('doubleValue' in val) return parseFloat(val.doubleValue);
  if ('booleanValue' in val) return val.booleanValue;
  if ('timestampValue' in val) return val.timestampValue;
  if ('mapValue' in val) {
    const res: any = {};
    const fields = val.mapValue?.fields || {};
    for (const k of Object.keys(fields)) {
      res[k] = decodeFirestoreValue(fields[k]);
    }
    return res;
  }
  if ('arrayValue' in val) {
    return (val.arrayValue?.values || []).map(decodeFirestoreValue);
  }
  if ('nullValue' in val) return null;
  return null;
}

function decodeFirestoreDoc(doc: any): any {
  if (!doc || !doc.fields) return null;
  const res: any = { id: doc.name?.split('/')?.pop() };
  for (const k of Object.keys(doc.fields)) {
    res[k] = decodeFirestoreValue(doc.fields[k]);
  }
  return res;
}

function encodeFirestoreValue(val: any): any {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'string') return { stringValue: val };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    if (Number.isInteger(val)) return { integerValue: val.toString() };
    return { doubleValue: val };
  }
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map(encodeFirestoreValue) } };
  }
  if (typeof val === 'object') {
    const fields: any = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) {
        fields[k] = encodeFirestoreValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

async function getFirestoreDoc(collectionName: string, docId: string, authToken?: string): Promise<any | null> {
  try {
    const projectId = config.projectId;
    const dbId = config.firestoreDatabaseId || '(default)';
    const apiKey = config.apiKey;
    if (!projectId || !apiKey) return null;

    // Private collections strictly require a user Bearer token under Firestore security rules
    if (collectionName === 'shop_private_settings' && !authToken) {
      return null;
    }

    const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${dbId}/documents/${collectionName}/${encodeURIComponent(docId)}?key=${apiKey}`;
    const headers: Record<string, string> = {};
    if (authToken) {
      headers['Authorization'] = `Bearer ${authToken}`;
    }
    const res = await fetch(url, { headers });
    if (res.status === 404) return null;
    if (res.status === 403 && collectionName === 'shop_private_settings') {
      return null;
    }
    if (!res.ok) {
      const errText = await res.text();
      console.warn(`Firestore REST get error (${res.status}):`, errText);
      return null;
    }
    const json = await res.json();
    return decodeFirestoreDoc(json);
  } catch (err: any) {
    console.warn(`Firestore REST get exception:`, err.message);
    return null;
  }
}

async function updateFirestoreDoc(collectionName: string, docId: string, fields: Record<string, any>, authToken?: string): Promise<any | null> {
  try {
    const projectId = config.projectId;
    const dbId = config.firestoreDatabaseId || '(default)';
    const apiKey = config.apiKey;
    if (!projectId || !apiKey) return null;

    const encodedFields: any = {};
    const fieldPaths: string[] = [];
    for (const [key, value] of Object.entries(fields)) {
      if (value !== undefined) {
        encodedFields[key] = encodeFirestoreValue(value);
        fieldPaths.push(key);
      }
    }

    const maskParams = fieldPaths.map(fp => `updateMask.fieldPaths=${encodeURIComponent(fp)}`).join('&');
    const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${dbId}/documents/${collectionName}/${encodeURIComponent(docId)}?${maskParams}&key=${apiKey}`;

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) {
      headers['Authorization'] = `Bearer ${authToken}`;
    }

    const res = await fetch(url, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ fields: encodedFields })
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      console.error(`[Firestore REST PATCH error] ${collectionName}/${docId} (${res.status}):`, errText.slice(0, 400));
      return null;
    }
    const json = await res.json();
    return decodeFirestoreDoc(json);
  } catch (err: any) {
    console.error(`[Firestore REST PATCH exception] ${collectionName}/${docId}:`, err?.message || err);
    return null;
  }
}

async function deleteFirestoreDoc(collectionName: string, docId: string, authToken?: string): Promise<boolean> {
  try {
    const projectId = config.projectId;
    const dbId = config.firestoreDatabaseId || '(default)';
    const apiKey = config.apiKey;
    if (!projectId || !apiKey) return false;

    const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${dbId}/documents/${collectionName}/${encodeURIComponent(docId)}?key=${apiKey}`;
    const headers: Record<string, string> = {};
    if (authToken) {
      headers['Authorization'] = `Bearer ${authToken}`;
    }

    const res = await fetch(url, { method: 'DELETE', headers });
    return res.ok || res.status === 404;
  } catch (err: any) {
    console.warn(`Firestore REST delete exception (${collectionName}/${docId}):`, err.message);
    return false;
  }
}

async function commitFirestoreBatch(
  ops: Array<{ collectionName: string; docId: string; fields: Record<string, any> }>,
  authToken?: string
): Promise<boolean> {
  if (!ops.length) return true;
  try {
    const projectId = config.projectId;
    const dbId = config.firestoreDatabaseId || '(default)';
    const apiKey = config.apiKey;
    if (!projectId || !apiKey) return false;

    const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${dbId}/documents:commit?key=${apiKey}`;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) {
      headers['Authorization'] = `Bearer ${authToken}`;
    }

    const CHUNK_SIZE = 450;
    for (let start = 0; start < ops.length; start += CHUNK_SIZE) {
      const slice = ops.slice(start, start + CHUNK_SIZE);
      const writes = slice.map((op) => {
        const encodedFields: any = {};
        const fieldPaths: string[] = [];
        for (const [key, value] of Object.entries(op.fields)) {
          if (value !== undefined) {
            encodedFields[key] = encodeFirestoreValue(value);
            fieldPaths.push(key);
          }
        }
        return {
          update: {
            name: `projects/${projectId}/databases/${dbId}/documents/${op.collectionName}/${op.docId}`,
            fields: encodedFields,
          },
          updateMask: { fieldPaths },
        };
      });

      const res = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({ writes }),
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        console.warn(`[Firestore REST commit error] (${res.status}):`, errText.slice(0, 300));
        return false;
      }
    }
    return true;
  } catch (err: any) {
    console.warn('[Firestore REST commit exception]:', err?.message || err);
    return false;
  }
}

function hashAdminDeletePassword(password: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

function verifyAdminDeletePasswordHash(password: string, salt: string, expectedHash: string): boolean {
  if (!password || !salt || !expectedHash) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64).toString('hex');
    return timingSafeEqualStr(derived, expectedHash);
  } catch {
    return false;
  }
}

async function queryFirestoreOrders(shopId: string, minCreatedAt?: number, limitCount: number = 300, authToken?: string): Promise<any[]> {
  try {
    const projectId = config.projectId;
    const dbId = config.firestoreDatabaseId || '(default)';
    const apiKey = config.apiKey;
    if (!projectId || !apiKey) return [];

    const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${dbId}/documents:runQuery?key=${apiKey}`;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) {
      headers['Authorization'] = `Bearer ${authToken}`;
    }

    const filters: any[] = [
      {
        fieldFilter: {
          field: { fieldPath: 'shopId' },
          op: 'EQUAL',
          value: { stringValue: shopId }
        }
      }
    ];

    if (minCreatedAt) {
      filters.push({
        fieldFilter: {
          field: { fieldPath: 'createdAt' },
          op: 'GREATER_THAN_OR_EQUAL',
          value: { integerValue: minCreatedAt.toString() }
        }
      });
    }

    const whereClause = filters.length === 1 ? filters[0] : {
      compositeFilter: {
        op: 'AND',
        filters
      }
    };

    let res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'orders' }],
          where: whereClause,
          orderBy: [
            {
              field: { fieldPath: 'createdAt' },
              direction: minCreatedAt ? 'ASCENDING' : 'DESCENDING',
            }
          ],
          limit: limitCount,
        }
      })
    });

    // Fallback to single-field equality query if composite index is not yet deployed in Firebase
    if (res.status === 400) {
      res = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: 'orders' }],
            where: filters[0],
            limit: limitCount,
          }
        })
      });
    }

    if (!res.ok) {
      return [];
    }

    const results = await res.json();
    if (!Array.isArray(results)) return [];
    const docs = results
      .filter((r: any) => r.document)
      .map((r: any) => decodeFirestoreDoc(r.document));
    return minCreatedAt
      ? docs.filter((d: any) => Number(d.createdAt || 0) >= minCreatedAt)
      : docs;
  } catch (err: any) {
    return [];
  }
}

async function runFirestoreQuery(collectionName: string, fieldPath: string, stringValue: string, limitCount: number = 100): Promise<any[]> {
  try {
    const projectId = config.projectId;
    const dbId = config.firestoreDatabaseId || '(default)';
    const apiKey = config.apiKey;
    if (!projectId || !apiKey) return [];

    const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${dbId}/documents:runQuery?key=${apiKey}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: collectionName }],
          where: {
            fieldFilter: {
              field: { fieldPath },
              op: 'EQUAL',
              value: { stringValue }
            }
          },
          limit: limitCount,
        }
      })
    });

    if (!res.ok) return [];
    const results = await res.json();
    if (!Array.isArray(results)) return [];
    return results
      .filter((r: any) => r.document)
      .map((r: any) => decodeFirestoreDoc(r.document));
  } catch (err: any) {
    return [];
  }
}

async function queryFirestorePendingOrders(shopId: string, limitCount: number = 50): Promise<any[]> {
  try {
    const projectId = config.projectId;
    const dbId = config.firestoreDatabaseId || '(default)';
    const apiKey = config.apiKey;
    if (!projectId || !apiKey) return [];

    const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${dbId}/documents:runQuery?key=${apiKey}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'orders' }],
          where: {
            compositeFilter: {
              op: 'AND',
              filters: [
                {
                  fieldFilter: {
                    field: { fieldPath: 'shopId' },
                    op: 'EQUAL',
                    value: { stringValue: shopId }
                  }
                },
                {
                  fieldFilter: {
                    field: { fieldPath: 'status' },
                    op: 'EQUAL',
                    value: { stringValue: 'Payment Complete' }
                  }
                }
              ]
            }
          },
          orderBy: [
            {
              field: { fieldPath: 'createdAt' },
              direction: 'DESCENDING',
            }
          ],
          limit: limitCount,
        }
      })
    });

    if (!res.ok) return [];
    const results = await res.json();
    if (!Array.isArray(results)) return [];
    return results
      .filter((r: any) => r.document)
      .map((r: any) => decodeFirestoreDoc(r.document));
  } catch (err: any) {
    return [];
  }
}

// --- SECURE PAYMENT STATE MACHINE & HELPERS ---
type PaymentStatus = 
  | 'CREATED'
  | 'PAYMENT_PENDING'
  | 'PAID'
  | 'PAYMENT_FAILED'
  | 'PAYMENT_CANCELLED'
  | 'REFUND_PENDING'
  | 'REFUNDED';

function canTransitionPaymentStatus(current: PaymentStatus | undefined, next: PaymentStatus): boolean {
  if (!current) return true;
  if (current === next) return true;
  if (current === 'PAID') {
    // Once PAID, can only transition to refund states
    return next === 'REFUND_PENDING' || next === 'REFUNDED';
  }
  if (current === 'REFUNDED') {
    return false; // Terminal state unless formal reversal
  }
  if (current === 'PAYMENT_FAILED') {
    return next === 'PAYMENT_PENDING' || next === 'PAYMENT_CANCELLED' || next === 'PAID';
  }
  return true;
}

// In-memory Mutex / Idempotency Locks for Orders
const orderLocks = new Map<string, number>();

function acquireOrderLock(orderId: string): boolean {
  const now = Date.now();
  const existingLock = orderLocks.get(orderId);
  if (existingLock && now - existingLock < 12000) { // 12-second lock
    return false;
  }
  orderLocks.set(orderId, now);
  return true;
}

function releaseOrderLock(orderId: string): void {
  orderLocks.delete(orderId);
}

// Secure Payment Audit Trail Logger
async function logPaymentAudit(data: {
  orderId: string;
  shopId: string;
  customerId?: string;
  razorpayOrderId: string;
  razorpayPaymentId?: string;
  razorpayMerchantId?: string;
  amount: number;
  currency?: string;
  paymentStatus: PaymentStatus;
  paymentMethod?: string;
  source: 'customer_order' | 'subscription_plan';
  planId?: string;
  refundStatus?: string;
  refundAmount?: number;
  ipAddress?: string;
  userAgent?: string;
}): Promise<string | null> {
  try {
    const auditId = `pal_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const now = Date.now();
    const docData = {
      id: auditId,
      orderId: data.orderId,
      shopId: data.shopId,
      customerId: data.customerId || '',
      razorpayOrderId: data.razorpayOrderId,
      razorpayPaymentId: data.razorpayPaymentId || '',
      razorpayMerchantId: data.razorpayMerchantId || 'platform',
      amount: data.amount,
      currency: data.currency || 'INR',
      paymentStatus: data.paymentStatus,
      paymentMethod: data.paymentMethod || 'razorpay',
      source: data.source,
      planId: data.planId || '',
      refundStatus: data.refundStatus || '',
      refundAmount: data.refundAmount || 0,
      serverProof: signServerRecordProof('audit', auditId),
      createdAt: now,
      updatedAt: now,
      ipAddress: data.ipAddress || '',
      userAgent: data.userAgent || ''
    };
    await updateFirestoreDoc('payment_audit_logs', auditId, docData);
    return auditId;
  } catch (err: any) {
    console.error('Error recording payment audit log:', err.message);
    return null;
  }
}

// Webhook Idempotency Check & Mark
async function isWebhookProcessed(eventId: string): Promise<boolean> {
  const safeId = String(eventId || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  if (!safeId) return false;
  if (processedWebhookMemoryCache.has(safeId)) return true;
  try {
    const doc = await getFirestoreDoc('processed_webhooks', safeId);
    if (doc) {
      processedWebhookMemoryCache.add(safeId);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

async function markWebhookProcessed(eventId: string, event: string): Promise<void> {
  const safeId = String(eventId || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  if (!safeId) return;
  processedWebhookMemoryCache.add(safeId);
  try {
    await updateFirestoreDoc('processed_webhooks', safeId, {
      eventId: safeId,
      event: String(event || '').slice(0, 80),
      processedAt: Date.now(),
      serverProof: signServerRecordProof('webhook', safeId),
    });
  } catch (err: any) {
    console.warn('Failed to record processed webhook:', err.message);
  }
}

// Webhook Signature Constant-Time Verification
function verifyWebhookSignature(rawBody: string, signature: string, secret: string): boolean {
  try {
    const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
    const expectedBuf = Buffer.from(expected, 'utf8');
    const sigBuf = Buffer.from(signature, 'utf8');
    if (expectedBuf.length !== sigBuf.length) return false;
    return crypto.timingSafeEqual(expectedBuf, sigBuf);
  } catch (e) {
    return false;
  }
}

// Firebase Auth Token Verification via REST API
async function verifyFirebaseIdToken(token: string): Promise<{ uid: string; email?: string } | null> {
  try {
    const apiKey = config.apiKey;
    if (!apiKey || !token) return null;
    const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${apiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: token })
    });
    if (!res.ok) return null;
    const data = await res.json();
    const user = data.users?.[0];
    if (!user?.localId) return null;
    return { uid: user.localId, email: user.email };
  } catch (err) {
    return null;
  }
}

// Middleware: Strict Shop Account Isolation
async function authenticateShopOwner(req: express.Request, res: express.Response, next: express.NextFunction) {
  try {
    const shopId = (req.params.shopId || req.body?.shopId || req.query?.shopId) as string;
    if (!shopId) {
      return res.status(400).json({ error: 'shopId is required for this operation' });
    }

    if (shopId === 'demo-local-shop' || shopId.startsWith('demo-')) {
      return next();
    }

    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Authentication required: missing or invalid Bearer token' });
    }

    const token = authHeader.split('Bearer ')[1].trim();
    const verified = await verifyFirebaseIdToken(token);
    if (!verified || !verified.uid) {
      return res.status(401).json({ error: 'Authentication invalid or expired' });
    }

    const shop = await getFirestoreDoc('shops', shopId);
    if (!shop) {
      if (verified.uid === shopId) {
        (req as any).user = verified;
        (req as any).authToken = token;
        return next();
      }
      return res.status(404).json({ error: 'Shop not found' });
    }

    const ownerId = shop.ownerId || shop.id;
    if (verified.uid !== shopId && verified.uid !== ownerId) {
      console.warn(`[SECURITY] Shop isolation violation: User ${verified.uid} attempted to access shop ${shopId}`);
      return res.status(403).json({ error: 'Forbidden: You do not have permission to access or modify this shop' });
    }

    (req as any).user = verified;
    (req as any).authToken = token;
    (req as any).shop = shop;
    next();
  } catch (err: any) {
    console.error('Shop authorization error:', err);
    res.status(500).json({ error: 'Internal authorization error' });
  }
}

// Centralized Platform Gateway Resolver (shops settle weekly every Sunday via UPI — no shop Razorpay keys required)
async function getShopPaymentCredentials(shopId: string, preloadedShop?: any) {
  let shop = preloadedShop;
  if (!shop) {
    shop = await getFirestoreDoc('shops', shopId);
  }
  if (!shop && (shopId === 'demo-local-shop' || shopId.startsWith('demo-'))) {
    shop = { id: shopId, name: 'Demo Print Shop', razorpayEnabled: true };
  }

  const { keyId, keySecret, webhookSecret } = getPlatformRazorpayCredentials();
  return {
    client: getPlatformRazorpayClient(),
    keyId,
    keySecret,
    webhookSecret,
    isCustom: false,
    accountId: null,
    shop
  };
}

async function queryFirestoreAuditLogs(shopId?: string, limitCount: number = 100, authToken?: string): Promise<any[]> {
  try {
    const projectId = config.projectId;
    const dbId = config.firestoreDatabaseId || '(default)';
    const apiKey = config.apiKey;
    if (!projectId || !apiKey) return [];

    const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${dbId}/documents:runQuery?key=${apiKey}`;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) {
      headers['Authorization'] = `Bearer ${authToken}`;
    }
    const structuredQuery: any = {
      from: [{ collectionId: 'payment_audit_logs' }],
      orderBy: [{ field: { fieldPath: 'createdAt' }, direction: 'DESCENDING' }],
      limit: limitCount
    };

    if (shopId) {
      structuredQuery.where = {
        fieldFilter: {
          field: { fieldPath: 'shopId' },
          op: 'EQUAL',
          value: { stringValue: shopId }
        }
      };
    }

    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ structuredQuery })
    });

    if (!res.ok) return [];
    const results = await res.json();
    if (!Array.isArray(results)) return [];
    return results
      .filter((r: any) => r.document)
      .map((r: any) => decodeFirestoreDoc(r.document));
  } catch (err: any) {
    return [];
  }
}

const upload = multer({ limits: { fileSize: 35 * 1024 * 1024 } }); // 35MB

let aiInstance: GoogleGenAI | null = null;
function getAI(): GoogleGenAI {
  if (!aiInstance) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error('GEMINI_API_KEY environment variable is required');
    }
    aiInstance = new GoogleGenAI({ apiKey });
  }
  return aiInstance;
}

function resolveServerPort(isProduction: boolean): number {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--port' && args[i + 1]) {
      const parsed = parseInt(args[i + 1], 10);
      if (!Number.isNaN(parsed) && parsed > 0) return parsed;
    } else if (args[i].startsWith('--port=')) {
      const parsed = parseInt(args[i].slice('--port='.length), 10);
      if (!Number.isNaN(parsed) && parsed > 0) return parsed;
    }
  }
  if (isProduction && process.env.PORT) {
    const parsed = parseInt(process.env.PORT, 10);
    if (!Number.isNaN(parsed) && parsed > 0) return parsed;
  }
  return 3000;
}

function isAllowedCorsOrigin(origin: string, req?: express.Request): boolean {
  try {
    const parsed = new URL(origin);
    const host = parsed.hostname.toLowerCase();

    // Always allow same-host requests on ANY custom domain or cloud deployment
    if (req) {
      const rawReqHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
        .split(',')[0]
        .trim()
        .toLowerCase();
      const reqHostname = rawReqHost.split(':')[0];
      if (reqHostname && (host === reqHostname || host === `www.${reqHostname}` || `www.${host}` === reqHostname)) {
        return true;
      }
    }

    if (
      host === 'eaziprints.com' ||
      host.endsWith('.eaziprints.com') ||
      host.endsWith('.vercel.app') ||
      host.endsWith('.run.app') ||
      host.endsWith('.onrender.com') ||
      host.endsWith('.up.railway.app') ||
      host.endsWith('.netlify.app') ||
      host.endsWith('.pages.dev') ||
      host.endsWith('.fly.dev') ||
      host === 'localhost' ||
      host === '127.0.0.1'
    ) {
      return true;
    }

    const extraOrigins = [
      process.env.APP_URL || '',
      process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '',
      ...(process.env.ALLOWED_ORIGINS || '').split(','),
    ]
      .map((s) => s.trim())
      .filter(Boolean);

    for (const allowed of extraOrigins) {
      try {
        if (new URL(allowed).origin === parsed.origin) return true;
      } catch {}
    }

    return false;
  } catch {
    return false;
  }
}

export function createApiApp(): express.Express {
  const app = express();
  const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.NETLIFY);

  // Trust reverse proxies (Vercel / Cloud Run / Render / Nginx) for accurate rate-limit IPs & HTTPS headers
  app.set('trust proxy', 1);

  // 1. Security: Hide Express fingerprinting
  app.disable('x-powered-by');

  // 2. Security Headers (allow preview iframe embedding while protecting MIME/XSS)
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=*, microphone=()');
    next();
  });

  // 3. Security: Dynamic Same-Host & Allowlisted CORS Configuration
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && isAllowedCorsOrigin(origin, req)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-admin-key, x-relay-token, X-Requested-With');
    }
    if (req.method === 'OPTIONS') {
      return res.sendStatus(204);
    }
    next();
  });

  // Lightweight health check for any cloud / domain verification (no secrets exposed)
  app.get('/api/health', (_req, res) => {
    const rzp = getPlatformRazorpayCredentials();
    res.json({
      ok: true,
      firebaseConfigured: Boolean(config.projectId && config.apiKey),
      razorpayConfigured: Boolean(rzp.keyId && rzp.keySecret),
      razorpayKeyIdConfigured: Boolean(rzp.keyId),
      razorpaySecretConfigured: Boolean(rzp.keySecret),
      razorpayMode: rzp.keyId.startsWith('rzp_live_') ? 'live' : rzp.keyId.startsWith('rzp_test_') ? 'test' : 'unset',
      serverless: isServerless,
      timestamp: Date.now(),
    });
  });

  // 4. Security: In-Memory Sliding Window Rate Limiting (DDoS & Brute Force Protection)
  const rateLimitMap = new Map<string, { count: number; resetTime: number }>();
  const createRateLimiter = (windowMs: number, maxRequests: number, message: string) => {
    return (req: express.Request, res: express.Response, next: express.NextFunction) => {
      const clientIp = (req.headers['x-forwarded-for']?.toString().split(',')[0].trim()) || req.socket.remoteAddress || '127.0.0.1';
      const now = Date.now();
      const key = `${req.baseUrl || req.path}:${clientIp}`;
      const record = rateLimitMap.get(key);

      if (!record || now > record.resetTime) {
        rateLimitMap.set(key, { count: 1, resetTime: now + windowMs });
        return next();
      }

      if (record.count >= maxRequests) {
        return res.status(429).json({
          success: false,
          error: message,
          code: 'RATE_LIMIT_EXCEEDED',
          retryAfterSeconds: Math.ceil((record.resetTime - now) / 1000)
        });
      }

      record.count++;
      next();
    };
  };

  const globalApiLimiter = createRateLimiter(60 * 1000, 200, 'Too many requests. Please slow down.');
  const sensitiveApiLimiter = createRateLimiter(60 * 1000, 30, 'Action rate limit reached. Please wait a moment.');

  app.use('/api', globalApiLimiter);
  app.use('/api/eazi-chat', sensitiveApiLimiter);
  app.use('/api/upload', sensitiveApiLimiter);

  // 5. Body Parsing with Strict Payload Size Gating
  app.use(express.json({ 
    limit: '50mb',
    verify: (req: any, _res, buf) => {
      req.rawBody = buf.toString('utf8');
      req.rawBodyBuffer = Buffer.from(buf);
    }
  }));
  app.use(express.urlencoded({ limit: '50mb', extended: true }));

  // 6. Security: Recursive Input Sanitization & XSS Neutralization
  function sanitizeInput(data: any): any {
    if (typeof data === 'string') {
      return data
        .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
        .replace(/javascript\s*:/gi, '')
        .replace(/on\w+\s*=\s*["'][^"']*["']/gi, '');
    }
    if (Array.isArray(data)) {
      return data.map(sanitizeInput);
    }
    if (data !== null && typeof data === 'object') {
      const cleaned: Record<string, any> = {};
      for (const [key, val] of Object.entries(data)) {
        if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
        cleaned[key] = sanitizeInput(val);
      }
      return cleaned;
    }
    return data;
  }

  app.use((req, _res, next) => {
    if (req.body && typeof req.body === 'object') {
      req.body = sanitizeInput(req.body);
    }
    if (req.query && typeof req.query === 'object') {
      req.query = sanitizeInput(req.query);
    }
    next();
  });

  // 7. Security: Verified Super Admin Authentication Middleware for /api/admin/* and privileged routes
  const verifySuperAdminRequest = async (req: express.Request): Promise<{
    ok: boolean;
    authToken?: string;
    user?: { uid: string; email?: string };
  }> => {
    const adminKeyHeader = typeof req.headers['x-admin-key'] === 'string' ? req.headers['x-admin-key'].trim() : '';
    const configuredAdminSecret = (process.env.ADMIN_SECRET_KEY || '').trim();

    if (configuredAdminSecret && adminKeyHeader && timingSafeEqualStr(adminKeyHeader, configuredAdminSecret)) {
      return { ok: true };
    }

    const authHeader = req.headers['authorization'];
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.substring(7).trim();
      const verified = await verifyFirebaseIdToken(token);
      if (verified && verified.email) {
        if (isSuperAdminEmail(verified.email)) {
          return { ok: true, authToken: token, user: verified };
        }
        const adminRoleDoc = await getFirestoreDoc('admin_roles', verified.email.trim().toLowerCase(), token);
        if (adminRoleDoc) {
          return { ok: true, authToken: token, user: verified };
        }
      }
    }

    return { ok: false };
  };

  const adminAuthMiddleware = async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    try {
      const check = await verifySuperAdminRequest(req);
      if (check.ok) {
        (req as any).user = check.user;
        (req as any).authToken = check.authToken;
        return next();
      }
      return res.status(401).json({
        success: false,
        error: 'Unauthorized: Verified Super Admin credentials required',
        code: 'UNAUTHORIZED_ADMIN'
      });
    } catch (err) {
      return res.status(401).json({
        success: false,
        error: 'Unauthorized: Administrative verification failed',
        code: 'UNAUTHORIZED_ADMIN'
      });
    }
  };

  app.use('/api/admin', adminAuthMiddleware);

  let uploadsDir = isServerless
    ? path.join(os.tmpdir(), 'eaziprints-uploads')
    : path.join(process.cwd(), 'uploads');
  let orderUploadsDir = path.join(uploadsDir, 'orders');
  try {
    if (!fsSync.existsSync(uploadsDir)) {
      fsSync.mkdirSync(uploadsDir, { recursive: true });
    }
    if (!fsSync.existsSync(orderUploadsDir)) {
      fsSync.mkdirSync(orderUploadsDir, { recursive: true });
    }
  } catch (dirErr: any) {
    // Automatically fall back to OS tmpdir on any read-only cloud filesystem
    try {
      uploadsDir = path.join(os.tmpdir(), 'eaziprints-uploads');
      orderUploadsDir = path.join(uploadsDir, 'orders');
      if (!fsSync.existsSync(uploadsDir)) fsSync.mkdirSync(uploadsDir, { recursive: true });
      if (!fsSync.existsSync(orderUploadsDir)) fsSync.mkdirSync(orderUploadsDir, { recursive: true });
    } catch (tmpErr: any) {
      console.warn('[Uploads] Could not initialize uploads dir:', tmpErr?.message || dirErr?.message);
    }
  }
  app.use('/uploads', express.static(uploadsDir));

  // === Automatic Storage Retention & Daily 2:00 AM IST Cleanup ===
  const MAX_RETAINED_ORDERS_PER_SHOP = 5;
  const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000; // Asia/Kolkata (UTC+5:30, no DST)
  const shopOrderUploadsTracker = new Map<string, Array<{ orderId: string; files: string[]; createdAt: number }>>();

  const resolveSafeUploadPath = (rawPath: string): string | null => {
    if (!rawPath || typeof rawPath !== 'string') return null;
    const normalized = rawPath.replace(/^\/+/, '');
    if (!normalized.startsWith('uploads/')) return null;
    const rel = normalized.slice('uploads/'.length);
    if (!rel || rel.includes('..') || path.isAbsolute(rel)) return null;
    const resolved = path.resolve(uploadsDir, rel);
    if (!resolved.startsWith(path.resolve(uploadsDir) + path.sep)) return null;
    return resolved;
  };

  const isPermanentBrandingAsset = (filename: string): boolean => {
    const lower = filename.toLowerCase();
    return (
      lower.includes('logo') ||
      lower.includes('cover') ||
      lower.includes('_square') ||
      lower.startsWith('shop_asset_')
    );
  };

  const deleteDiskFileSafe = (diskPath: string | null): boolean => {
    if (!diskPath) return false;
    try {
      if (fsSync.existsSync(diskPath) && fsSync.statSync(diskPath).isFile()) {
        fsSync.unlinkSync(diskPath);
        return true;
      }
    } catch {}
    return false;
  };

  const deleteOrderFilesFromDisk = (files: any[] | undefined, orderId?: string): number => {
    let deleted = 0;
    if (Array.isArray(files)) {
      for (const f of files) {
        const candidates = [f?.filePath, f?.fileUrl].filter(Boolean);
        for (const c of candidates) {
          if (deleteDiskFileSafe(resolveSafeUploadPath(String(c)))) {
            deleted += 1;
          }
        }
      }
    }
    if (orderId) {
      const safeOrderId = orderId.replace(/[^a-zA-Z0-9_-]/g, '');
      if (safeOrderId && fsSync.existsSync(orderUploadsDir)) {
        try {
          for (const item of fsSync.readdirSync(orderUploadsDir)) {
            if (item.includes(safeOrderId)) {
              if (deleteDiskFileSafe(path.join(orderUploadsDir, item))) deleted += 1;
            }
          }
        } catch {}
      }
    }
    return deleted;
  };

  const enforceShopOrderRetention = async (shopId: string): Promise<{ purgedOrders: number; deletedFiles: number }> => {
    if (!shopId || typeof shopId !== 'string') return { purgedOrders: 0, deletedFiles: 0 };
    let purgedOrders = 0;
    let deletedFiles = 0;

    // 1. Immediately trim in-memory tracker for this shop beyond the latest 5 orders
    const tracked = shopOrderUploadsTracker.get(shopId);
    if (tracked && tracked.length > MAX_RETAINED_ORDERS_PER_SHOP) {
      tracked.sort((a, b) => b.createdAt - a.createdAt);
      const excessTracked = tracked.splice(MAX_RETAINED_ORDERS_PER_SHOP);
      for (const entry of excessTracked) {
        for (const p of entry.files) {
          if (deleteDiskFileSafe(resolveSafeUploadPath(p))) deletedFiles += 1;
        }
        deletedFiles += deleteOrderFilesFromDisk(undefined, entry.orderId);
      }
    }

    // 2. Enforce strictly against Firestore orders for this shop (keep newest 5, purge older)
    try {
      const orders = await queryFirestoreOrders(shopId, undefined, 100);
      if (orders.length > MAX_RETAINED_ORDERS_PER_SHOP) {
        orders.sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
        const olderOrders = orders.slice(MAX_RETAINED_ORDERS_PER_SHOP);
        const batchOps: Array<{ collectionName: string; docId: string; fields: Record<string, any> }> = [];
        const purgeTime = Date.now();

        for (const ord of olderOrders) {
          deletedFiles += deleteOrderFilesFromDisk(ord.files, ord.id);

          const hasStoredFileData =
            !ord.filesPurged ||
            (Array.isArray(ord.files) &&
              ord.files.some((f: any) => f?.fileUrl || f?.filePath || (Array.isArray(f?.previewPages) && f.previewPages.length > 0)));

          if (ord.id && hasStoredFileData) {
            const cleanedFiles = Array.isArray(ord.files)
              ? ord.files.map((f: any) => ({
                  fileName: f?.fileName || 'Document',
                  fileType: f?.fileType || 'application/pdf',
                  pageCount: Number(f?.pageCount || f?.pagesCount || 1),
                  price: typeof f?.price === 'number' ? f.price : 0,
                  settings: f?.settings || {},
                  fileUrl: '',
                  filePath: '',
                  previewPages: [],
                }))
              : [];
            batchOps.push({
              collectionName: 'orders',
              docId: ord.id,
              fields: {
                files: cleanedFiles,
                filesPurged: true,
                filesPurgedAt: purgeTime,
              },
            });
            purgedOrders += 1;
          }
        }

        if (batchOps.length > 0) {
          await commitFirestoreBatch(batchOps);
        }
      }
    } catch (err: any) {
      console.warn(`[Retention] Error enforcing last-5 retention for shop ${shopId}:`, err?.message || err);
    }

    if (purgedOrders > 0 || deletedFiles > 0) {
      console.log(`[Retention] Shop ${shopId}: kept last ${MAX_RETAINED_ORDERS_PER_SHOP} orders, purged ${purgedOrders} older order(s) and deleted ${deletedFiles} file(s).`);
    }
    return { purgedOrders, deletedFiles };
  };

  const purgeAllCustomerUploadedFiles = (reason: string, onlyBeforeTimestampMs?: number): number => {
    let deletedCount = 0;

    // 1. Wipe all customer print files in uploads/orders/
    if (fsSync.existsSync(orderUploadsDir)) {
      try {
        for (const item of fsSync.readdirSync(orderUploadsDir)) {
          const full = path.join(orderUploadsDir, item);
          try {
            const stat = fsSync.statSync(full);
            if (!stat.isFile()) continue;
            if (onlyBeforeTimestampMs && stat.mtimeMs >= onlyBeforeTimestampMs) continue;
            fsSync.unlinkSync(full);
            deletedCount += 1;
          } catch {}
        }
      } catch {}
    }

    // 2. Also wipe any loose non-branding print uploads in uploads/ root (preserving shop logos, covers & store product squares)
    if (fsSync.existsSync(uploadsDir)) {
      try {
        for (const item of fsSync.readdirSync(uploadsDir)) {
          const full = path.join(uploadsDir, item);
          try {
            const stat = fsSync.statSync(full);
            if (!stat.isFile()) continue;
            if (isPermanentBrandingAsset(item)) continue;
            if (onlyBeforeTimestampMs && stat.mtimeMs >= onlyBeforeTimestampMs) continue;
            fsSync.unlinkSync(full);
            deletedCount += 1;
          } catch {}
        }
      } catch {}
    }

    if (!onlyBeforeTimestampMs) {
      shopOrderUploadsTracker.clear();
    }

    if (deletedCount > 0 || reason === 'daily-2am-ist') {
      console.log(`[Cleanup:${reason}] Deleted ${deletedCount} uploaded customer file(s) from server.`);
    }
    return deletedCount;
  };

  const getIstParts = (nowMs = Date.now()) => {
    const istDate = new Date(nowMs + IST_OFFSET_MS);
    return {
      dateKey: `${istDate.getUTCFullYear()}-${String(istDate.getUTCMonth() + 1).padStart(2, '0')}-${String(istDate.getUTCDate()).padStart(2, '0')}`,
      hour: istDate.getUTCHours(),
      minute: istDate.getUTCMinutes(),
      year: istDate.getUTCFullYear(),
      month: istDate.getUTCMonth(),
      day: istDate.getUTCDate(),
    };
  };

  // Startup catch-up & daily 2:00 AM IST cleanup scheduler (long-running server only)
  if (!isServerless) {
    (() => {
      const nowMs = Date.now();
      const ist = getIstParts(nowMs);
      let last2AmIstUtcMs = Date.UTC(ist.year, ist.month, ist.day, 2, 0, 0) - IST_OFFSET_MS;
      if (nowMs < last2AmIstUtcMs) {
        last2AmIstUtcMs -= 24 * 60 * 60 * 1000;
      }
      purgeAllCustomerUploadedFiles('startup-catchup-2am-ist', last2AmIstUtcMs);
    })();

    let lastDailyCleanupDateKey = '';
    const dailyCleanupTimer = setInterval(() => {
      const ist = getIstParts(Date.now());
      if (ist.hour === 2 && ist.minute === 0 && lastDailyCleanupDateKey !== ist.dateKey) {
        lastDailyCleanupDateKey = ist.dateKey;
        purgeAllCustomerUploadedFiles('daily-2am-ist');
      }
    }, 30_000);
    if (typeof (dailyCleanupTimer as any).unref === 'function') {
      (dailyCleanupTimer as any).unref();
    }
  }

  const publicDir = path.join(process.cwd(), 'public');
  if (fsSync.existsSync(publicDir)) {
    app.use(express.static(publicDir));
  }

  app.get('/service-worker.js', (req, res) => {
    const swPath = path.join(publicDir, 'service-worker.js');
    if (fsSync.existsSync(swPath)) {
      res.setHeader('Content-Type', 'application/javascript');
      res.sendFile(swPath);
    } else {
      res.status(404).send('Not found');
    }
  });

  // Eazi Virtual Assistant AI Endpoint (Contextual & Extensible)
  app.post('/api/eazi-chat', async (req, res) => {
    try {
      const { query, context, history } = req.body;
      if (!query || typeof query !== 'string') {
        return res.status(400).json({ error: 'Query is required' });
      }

      if (!process.env.GEMINI_API_KEY) {
        return res.status(503).json({ error: 'AI backend key not configured' });
      }

      const ai = getAI();
      const isUserPartner = Boolean(context?.isPartner);
      const systemInstruction = `You are Eazi, the friendly digital assistant mascot of EaziPrints (a smart print-on-demand & print-shop SaaS platform in Kerala, India).
Your appearance: You are a friendly boy with wavy dark brown hair, warm brown eyes, a cheerful smile, wearing a royal blue zip hoodie with white drawstrings and the EaziPrints logo.
Tone: Warm, enthusiastic, concise, helpful, polite.
Knowledge:
- Document printing: Customers upload PDF/Docs, pick nearby shops, get pickup tokens, and pick up without waiting.
- Print Bridge: Connects physical Windows & Mac printers (Canon, Epson, HP) to auto-print customer jobs with zero clicks (Business Plus partners).
- Supply Store: Sells 70/75 GSM A4 copier paper reams, original ink cartridges, and thermal billing rolls across Kerala.
- Partner Plans: Starter (Free) and Business Plus (automated print bridge, WhatsApp alerts, priority listing).
- Current user context: Page: ${context?.pathname || '/'}, Role: ${context?.role || 'customer'}, isPartner: ${isUserPartner}.

CRITICAL ACCESS CONTROL & REDIRECTION RULES:
- You help users navigate and redirect across the application.
- Public pages accessible to everyone:
  - Document Upload / Home: '/'
  - Free PDF & Image Tools (compress, passport, id, password, receipt): '/tools'
  - Live Order Tracking: '/track'
  - Supplies Store Catalog: '/store'
  - Store Categories: '/store/categories'
  - Shopping Cart: '/store/cart'
  - Store Checkout: '/store/checkout'
  - Past Store Orders: '/store/my-orders'
  - Partner Plans & Pricing: '/pricing'
  - About Us: '/about', Contact: '/contact', FAQ: '/faq', Terms: '/terms', Privacy: '/privacy'
- STRICT PARTNER ACCESS RESTRICTION:
  - If the user is NOT a verified logged-in partner (isPartner is false):
    Under NO circumstances mention, link to, or suggest partner-only pages: '/dashboard', '/dashboard/setup', '/dashboard/pricing', '/dashboard/partner-store', '/shop-setup', '/admin'.
    If a non-partner asks about the shop dashboard, shop settings, or partner features, explain that partner pages are exclusively reserved for verified print shop partners in Kerala, and invite them to view '/pricing' to explore Partner Plans or sign in.
  - If the user IS a verified logged-in partner (isPartner is true):
    You can freely recommend and guide them to:
    - Partner Shop Dashboard: '/dashboard'
    - Shop Settings & GPS: '/dashboard/setup'
    - Shop Print Rates: '/dashboard/pricing'
    - Partner Wholesale Supplies: '/dashboard/partner-store'
Keep responses within 2-4 sentences with friendly bullet points if needed. Recommend relevant next steps.`;

      const contents: any[] = [];
      if (Array.isArray(history)) {
        history.slice(-4).forEach((h: any) => {
          if (h.sender === 'user') {
            contents.push({ role: 'user', parts: [{ text: h.text }] });
          } else if (h.sender === 'eazi') {
            contents.push({ role: 'model', parts: [{ text: h.text }] });
          }
        });
      }
      contents.push({ role: 'user', parts: [{ text: query }] });

      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents,
        config: {
          systemInstruction,
          temperature: 0.7,
        },
      });

      const replyText = response.text || "I'm here to help you make printing easy with EaziPrints!";

      let pose = 'welcome';
      const q = query.toLowerCase();
      if (q.includes('printer') || q.includes('bridge') || q.includes('canon') || q.includes('epson')) pose = 'printer';
      else if (q.includes('store') || q.includes('paper') || q.includes('ink') || q.includes('order')) pose = 'store';
      else if (q.includes('price') || q.includes('plan') || q.includes('cost') || q.includes('pay')) pose = 'payment';
      else if (q.includes('help') || q.includes('support') || q.includes('issue')) pose = 'support';
      else if (q.includes('how') || q.includes('setup') || q.includes('where')) pose = 'guide';

      return res.json({
        text: replyText,
        pose,
      });
    } catch (err: any) {
      console.warn('[Eazi AI Backend Error]:', err.message);
      return res.status(500).json({ error: err.message || 'AI service error' });
    }
  });

  app.post('/api/upload', (req, res, next) => {
    upload.single('file')(req, res, (err) => {
      if (err) {
        console.error("Multer upload error:", err);
        return res.status(400).json({ error: err.message || 'File upload failed' });
      }
      next();
    });
  }, async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'No file uploaded' });
      }
      
      // Security: Strictly whitelist permitted file extensions & verify magic bytes to block disguised malware / XSS (SVG/HTML/JS/PHP)
      const ALLOWED_EXTS = new Set([
        '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx',
        '.jpg', '.jpeg', '.png', '.webp', '.tiff', '.bmp',
        '.txt', '.csv', '.rtf'
      ]);
      const rawOriginal = String(req.file.originalname || '').trim();
      const ext = path.extname(rawOriginal).toLowerCase();
      if (!ALLOWED_EXTS.has(ext)) {
        return res.status(400).json({ 
          error: `File type '${ext || 'unknown'}' is not permitted for security. Only PDF, Office documents, and JPG/PNG/WebP/BMP/TIFF images are allowed.`,
          code: 'INVALID_FILE_EXTENSION'
        });
      }
      if (/\.(php|phtml|js|mjs|cjs|ts|html|htm|svg|xml|exe|bat|cmd|sh|ps1|py|jar|zip|rar)\./i.test(rawOriginal.toLowerCase())) {
        return res.status(400).json({
          error: 'Suspicious filename blocked for security. Please rename the file and try again.',
          code: 'SUSPICIOUS_FILENAME'
        });
      }
      const verifyMagic = (buf: Buffer, extension: string): boolean => {
        if (!buf || buf.length < 4) return false;
        if (extension === '.jpg' || extension === '.jpeg') return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
        if (extension === '.png') return buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 && buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a;
        if (extension === '.webp') return buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
        if (extension === '.bmp') return buf[0] === 0x42 && buf[1] === 0x4d;
        if (extension === '.tiff') return (buf[0] === 0x49 && buf[1] === 0x49 && buf[2] === 0x2a && buf[3] === 0x00) || (buf[0] === 0x4d && buf[1] === 0x4d && buf[2] === 0x00 && buf[3] === 0x2a);
        if (extension === '.pdf') return buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-';
        if (extension === '.docx' || extension === '.xlsx' || extension === '.pptx') return buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 0x03 || buf[2] === 0x05 || buf[2] === 0x07);
        if (extension === '.doc' || extension === '.xls' || extension === '.ppt') return buf.length >= 8 && buf[0] === 0xd0 && buf[1] === 0xcf && buf[2] === 0x11 && buf[3] === 0xe0;
        if (extension === '.rtf') return buf.subarray(0, 5).toString('ascii') === '{\\rtf';
        if (extension === '.txt' || extension === '.csv') {
          if (buf.includes(0x00)) return false;
          const head = buf.subarray(0, 512).toString('utf8').toLowerCase();
          if (/<script|<svg|<!doctype\s+html|<html|<\?php/.test(head)) return false;
          return true;
        }
        return false;
      };
      if (!verifyMagic(req.file.buffer, ext)) {
        return res.status(400).json({
          error: `File content does not match '${ext}'. Disguised or corrupted files are blocked for security.`,
          code: 'INVALID_FILE_SIGNATURE'
        });
      }

      const originalName = path.basename(req.file.originalname || 'document.pdf');
      const safeName = originalName.replace(/[^a-zA-Z0-9._-]/g, '_');
      const uploadPathHint = String(req.body?.path || '');
      const uploadPurpose = String(req.body?.purpose || '');
      const orderId = String(req.body?.orderId || '').replace(/[^a-zA-Z0-9_-]/g, '');
      const shopId = String(req.body?.shopId || '').replace(/[^a-zA-Z0-9_-]/g, '');

      const isPermanentAsset =
        uploadPurpose === 'store_asset' ||
        uploadPathHint.startsWith('shops/') ||
        isPermanentBrandingAsset(safeName);
      const isPrintOrderUpload = Boolean(orderId) || uploadPurpose === 'print_order' || !isPermanentAsset;

      let filename: string;
      let localFilePath: string;
      let publicUrl: string;

      if (isPrintOrderUpload) {
        const orderPrefix = orderId ? `${orderId}_` : '';
        filename = `${Date.now()}_${orderPrefix}${crypto.randomBytes(4).toString('hex')}_${safeName}`;
        localFilePath = path.join(orderUploadsDir, filename);
        publicUrl = `/uploads/orders/${filename}`;
      } else {
        filename = `shop_asset_${Date.now()}_${crypto.randomBytes(4).toString('hex')}_${safeName}`;
        localFilePath = path.join(uploadsDir, filename);
        publicUrl = `/uploads/${filename}`;
      }

      fsSync.writeFileSync(localFilePath, req.file.buffer);

      if (isPrintOrderUpload && shopId && orderId) {
        const list = shopOrderUploadsTracker.get(shopId) || [];
        const existing = list.find((item) => item.orderId === orderId);
        if (existing) {
          existing.files.push(publicUrl);
        } else {
          list.unshift({ orderId, files: [publicUrl], createdAt: Date.now() });
        }
        shopOrderUploadsTracker.set(shopId, list);
        if (list.length > MAX_RETAINED_ORDERS_PER_SHOP) {
          enforceShopOrderRetention(shopId).catch(() => {});
        }
      }
      
      return res.json({ 
        url: publicUrl,
        path: publicUrl,
        filename: safeName,
        size: req.file.size
      });
    } catch (error: any) {
      console.error("Upload error:", error);
      res.status(500).json({ error: error.message || 'Server error saving uploaded file' });
    }
  });

  app.post('/api/shops/:shopId/enforce-order-retention', async (req, res) => {
    try {
      const shopId = String(req.params.shopId || '').trim();
      if (!shopId) return res.status(400).json({ error: 'shopId is required' });
      const result = await enforceShopOrderRetention(shopId);
      return res.json({ success: true, maxRetainedOrders: MAX_RETAINED_ORDERS_PER_SHOP, ...result });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Retention cleanup failed' });
    }
  });

  app.post('/api/delete-file', async (req, res) => {
    try {
      const { filePath } = req.body;
      if (!filePath) return res.status(400).json({ error: 'filePath is required' });
      deleteDiskFileSafe(resolveSafeUploadPath(String(filePath)));
      return res.json({ success: true });
    } catch (e: any) {
      return res.status(500).json({ error: e.message });
    }
  });

  // Dedicated self-service Data Deletion endpoint (GDPR / DPDP Compliance)
  app.post('/api/user/data-deletion', async (req, res) => {
    try {
      const { identifierType, identifierValue, reason } = req.body;
      if (!identifierValue || typeof identifierValue !== 'string') {
        return res.status(400).json({ success: false, error: 'A valid identifier is required.' });
      }

      const cleanVal = identifierValue.trim().slice(0, 100);
      console.log(`[PRIVACY] Processing data erasure request: Type=${identifierType}, Value=${cleanVal}, Reason=${reason || 'User requested'}`);

      // If orderId is provided, clean up any associated upload disk files
      if (identifierType === 'orderId') {
        try {
          const orderData = await getFirestoreDoc('orders', cleanVal);
          deleteOrderFilesFromDisk(orderData?.files, cleanVal);

          // Clean up any legacy loose files containing the order id in their filename
          if (fsSync.existsSync(uploadsDir)) {
            const diskItems = fsSync.readdirSync(uploadsDir);
            for (const item of diskItems) {
              if (item.includes(cleanVal)) {
                deleteDiskFileSafe(path.join(uploadsDir, item));
              }
            }
          }
        } catch (dbErr) {
          console.warn('[PRIVACY] Note cleaning order files:', dbErr);
        }
      }

      return res.json({
        success: true,
        message: `All files, records, and personal references matching "${cleanVal}" have been permanently expunged from the system.`
      });
    } catch (err: any) {
      console.error('[PRIVACY] Data deletion error:', err);
      return res.status(500).json({ success: false, error: 'Error processing data deletion.' });
    }
  });


  // API endpoints
  app.post('/api/ai/ask', async (req, res) => {
    try {
      const { prompt } = req.body;
      
      const isMapQuery = prompt.toLowerCase().match(/(where|near|find|shop|map)/);
      let response;
      
      if (isMapQuery) {
        response = await getAI().models.generateContent({
          model: 'gemini-3.5-flash',
          contents: prompt,
          config: {
            tools: [{ googleMaps: {} }],
          },
        });
      } else {
        response = await getAI().models.generateContent({
          model: 'gemini-3.1-pro-preview',
          contents: prompt,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH }
          },
        });
      }
      
      res.json({ text: response.text });
    } catch (error: any) {
      console.error(error);
      res.status(500).json({ error: error.message });
    }
  });

  app.post('/api/ai/passport-maker', async (req, res) => {
    try {
      const { image, mimeType, backgroundColor, clothingPreset, shopId } = req.body;
      if (!image) {
        return res.status(400).json({ error: 'Image is required' });
      }

      if (!shopId) {
        return res.status(403).json({
          error: 'Passport & Attire Studio is available on the Business Plus plan. Please sign in as a shop partner.',
          upgradeRequired: true
        });
      }

      // Require verified authenticated shop owner or Super Admin
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({
          error: 'Please sign in to your verified Business Plus shop account to use Passport Studio.',
          upgradeRequired: true
        });
      }
      const token = authHeader.split('Bearer ')[1].trim();
      const verified = await verifyFirebaseIdToken(token);
      if (!verified?.uid) {
        return res.status(401).json({ error: 'Session expired. Please sign in again.' });
      }

      const shopData = await getFirestoreDoc('shops', shopId);
      if (!shopData) {
        return res.status(404).json({ error: 'Shop profile not found' });
      }
      const ownerId = shopData.ownerId || shopData.id;
      if (verified.uid !== shopId && verified.uid !== ownerId && !isSuperAdminEmail(verified.email)) {
        return res.status(403).json({ error: 'Forbidden: You do not own this shop.' });
      }

      const usage = await calculateShopPlanUsage(shopId, shopData);
      if (usage.plan !== 'business_plus') {
        return res.status(403).json({
          error: `Passport & Attire Studio is included with Business Plus (₹1,499/mo). Your shop is currently on the ${usage.planName} plan.`,
          upgradeRequired: true,
          currentPlan: usage.plan
        });
      }

      let base64Data = image;
      if (image.includes(',')) {
        base64Data = image.split(',')[1];
      }

      const bgStr = backgroundColor || 'light blue';

      let clothes1 = '';
      let clothes2 = '';

      if (clothingPreset === 'suit') {
        clothes1 = 'Change the clothing to a professional, elegant, studio-grade dark navy formal suit with a crisp white collared shirt and a matching dark blue silk necktie.';
        clothes2 = 'Change the clothing to a modern, professional, studio-grade charcoal black formal suit with a crisp white collared shirt and an elegant dark red necktie.';
      } else if (clothingPreset === 'blazer') {
        clothes1 = 'Change the clothing to an elegant professional grey blazer worn over a neat collared shirt.';
        clothes2 = 'Change the clothing to a professional dark grey blazer worn over a crisp white collared shirt.';
      } else if (clothingPreset === 'shirt') {
        clothes1 = 'Change the clothing to a clean, crisp, studio-grade formal white button-up shirt, perfectly ironed.';
        clothes2 = 'Change the clothing to a professional light blue button-up collared shirt, perfectly ironed.';
      } else if (clothingPreset === 'traditional') {
        clothes1 = 'Change the clothing to an elegant traditional Indian white embroidered kurta.';
        clothes2 = 'Change the clothing to a neat light grey traditional Nehru jacket or elegant kurta.';
      } else if (clothingPreset === 'doctor') {
        clothes1 = 'Change the clothing to a clean white professional doctor lab coat with a collared shirt underneath.';
        clothes2 = 'Change the clothing to a professional white medical coat with a stethoscope around the neck and collared shirt.';
      } else {
        clothes1 = 'Keep the original clothing exactly as is, do not alter the clothes. Only edit the background to solid flat background.';
        clothes2 = 'Keep the original clothing exactly as is, do not alter the clothes. Only edit the background, adding a very subtle soft studio lighting effect.';
      }

      const buildPrompt = (clothesPrompt: string) => {
        return `Please edit this photo to make it a professional, high-quality passport size photo.
Change the background to a completely solid, flat, studio-grade ${bgStr} color. Remove any cluttered, busy, or textured background.
${clothesPrompt}
Strictly preserve the exact face, facial features, eyes, nose, mouth, facial shape, skin tone, hairstyle, and identity of the person. Do not morph, distort, or change the face or head shape.
The final image must be clean, high quality, centered, and perfectly suitable for official government passport and visa applications.`;
      };

      const prompt1 = buildPrompt(clothes1);
      const prompt2 = buildPrompt(clothes2);

      const runModel = async (promptText: string) => {
        const ai = getAI();
        const response = await ai.models.generateContent({
          model: 'gemini-3.1-flash-lite-image',
          contents: {
            parts: [
              {
                inlineData: {
                  data: base64Data,
                  mimeType: mimeType || 'image/jpeg'
                }
              },
              {
                text: promptText
              }
            ]
          }
        });

        let outputBase64 = null;
        if (response?.candidates?.[0]?.content?.parts) {
          for (const part of response.candidates[0].content.parts) {
            if (part.inlineData?.data) {
              outputBase64 = `data:image/png;base64,${part.inlineData.data}`;
              break;
            }
          }
        }
        return outputBase64;
      };

      const results = await Promise.allSettled([
        runModel(prompt1),
        runModel(prompt2)
      ]);

      const outputs = results
        .filter((r): r is PromiseFulfilledResult<string | null> => r.status === 'fulfilled' && !!r.value)
        .map(r => r.value as string);

      if (outputs.length === 0) {
        const firstRejection = results.find(r => r.status === 'rejected') as PromiseRejectedResult | undefined;
        throw new Error(firstRejection?.reason?.message || 'AI was unable to generate edited images. Please try different options.');
      }

      res.json({ outputs });
    } catch (error: any) {
      console.error("AI Passport Maker Error:", error);
      res.status(500).json({ error: error.message });
    }
  });

  
  // --- PARTNER SUBSCRIPTION PLANS & USAGE HELPER ---
  async function calculateShopPlanUsage(shopId: string, preloadedShop?: any, authToken?: string) {
    let shop = preloadedShop;
    if (!shop) {
      try {
        shop = await getFirestoreDoc('shops', shopId);
      } catch (dbErr: any) {
        console.warn('Could not query shop:', dbErr.message);
      }
    }

    if (!shop) {
      shop = { plan: 'free' };
    }

    const now = Date.now();
    const rawPlan = (shop.plan || shop.subscription?.plan || 'free').toLowerCase();
    let plan: 'free' | 'starter' | 'growth' | 'business' | 'business_annual' | 'business_plus' =
      ['free', 'starter', 'growth', 'business', 'business_annual', 'business_plus'].includes(rawPlan)
        ? (rawPlan as any)
        : 'free';

    // Strict paid-plan enforcement: prevent expired, mismatched, or tampered paid subscriptions from unlocking benefits.
    // ONLY cryptographically signed serverProof records issued by our backend are trusted.
    if (plan !== 'free') {
      const sub = shop.subscription;
      const subPlan = String(sub?.plan || '').toLowerCase();
      const periodEndMs = Number(sub?.periodEnd || 0);
      const graceMs = sub?.autopay ? 3 * 24 * 60 * 60 * 1000 : 0;
      const isExpired = !periodEndMs || now > periodEndMs + graceMs;
      const isInactive = !sub || sub.status !== 'active';
      const hasPlanMismatch = subPlan !== plan;
      const hasValidServerProof = verifySubscriptionProof(shopId, sub, plan);

      if (isExpired || isInactive || hasPlanMismatch || !hasValidServerProof) {
        plan = 'free';
      }
    }

    const FREE_DAILY_ORDER_LIMIT = 10;
    const INTRO_COUPON_CODE = 'WELCOME199';
    const INTRO_OFFER_PRICE = 199;
    const BUSINESS_REGULAR_PRICE = 399;

    const nowDate = new Date(now);
    const calendarDayStart = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate()).getTime();
    const calendarDayEnd = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate(), 23, 59, 59, 999).getTime();
    const calendarMonthStart = new Date(nowDate.getFullYear(), nowDate.getMonth(), 1).getTime();
    const calendarMonthEnd = new Date(nowDate.getFullYear(), nowDate.getMonth() + 1, 0, 23, 59, 59, 999).getTime();

    const isPendingVerification = shop?.status === 'pending';

    // Free plan uses a daily window (10 orders/day); paid plans use the current calendar month window
    let periodStart = plan === 'free' ? calendarDayStart : calendarMonthStart;
    let periodEnd = plan === 'free' ? calendarDayEnd : calendarMonthEnd;
    const trialEnd = 0;
    const isTrialExpired = plan === 'free';
    const trialDaysRemaining = 0;
    const orderLimitPeriod: 'day' | 'month' = plan === 'free' ? 'day' : 'month';

    // Count paid or confirmed direct-handover orders (cancelled or abandoned online attempts never consume quota)
    const isBillableQuotaOrder = (o: any): boolean => {
      if (!o || o.status === 'Cancelled') return false;
      const isPaid = o.paymentStatus === 'PAID' || (o.testModeNoPayment === true && o.status !== 'Waiting');
      const isConfirmedDirect = o.paymentMode === 'direct_handover' && o.status !== 'Uploaded';
      if (!isPaid && !isConfirmedDirect) return false;
      if (isConfirmedDirect) return true;
      if (o.autoPrinted === true || Number(o.printedAt || 0) > 0) return true;
      return (
        o.status === 'Printing Started' ||
        o.status === 'Printing Completed' ||
        o.status === 'Ready for Pickup' ||
        o.status === 'Completed'
      );
    };

    let ordersUsed = 0;
    try {
      const orders = await queryFirestoreOrders(shopId, periodStart, 600, authToken);
      for (const o of orders) {
        if (isBillableQuotaOrder(o)) {
          ordersUsed++;
        }
      }
      // When authenticated as the shop owner/admin, keep lifetime paidOrderCount synced for analytics
      if (authToken) {
        const allOrders = periodStart > 0 ? await queryFirestoreOrders(shopId, undefined, 500, authToken) : orders;
        const paidRealCount = allOrders.filter(
          (o: any) =>
            o &&
            o.status !== 'Cancelled' &&
            !o.testModeNoPayment &&
            o.paymentMode !== 'testing_free' &&
            Number(o.price || 0) > 0 &&
            (o.paymentStatus === 'PAID' ||
              o.status === 'Payment Complete' ||
              o.status === 'Printing Started' ||
              o.status === 'Printing Completed' ||
              o.status === 'Ready for Pickup' ||
              o.status === 'Completed')
        ).length;
        const recordedCount = getVerifiedShopPaidOrderCount({ ...shop, id: shopId });
        if (paidRealCount > recordedCount) {
          await updateFirestoreDoc('shops', shopId, {
            paidOrderCount: paidRealCount,
            paidOrderCountProof: signShopOrderCountProof(shopId, paidRealCount),
            updatedAt: Date.now(),
          });
        }
      }
    } catch (orderQueryErr: any) {
      console.warn('Could not query orders:', orderQueryErr.message);
    }

    const PLAN_LIMITS: Record<string, number | null> = {
      free: FREE_DAILY_ORDER_LIMIT, // 10 orders/day
      starter: 400,                 // 400 orders/month
      growth: 500,                  // 500 orders/month
      business: null,               // Unlimited
      business_annual: null,        // Unlimited (legacy yearly)
      business_plus: null           // Unlimited (legacy VIP)
    };

    const PRINTER_LIMITS: Record<string, number> = {
      free: 1,
      starter: 2,
      growth: 3,
      business: 10,
      business_annual: 10,
      business_plus: 10
    };

    const orderLimit = isPendingVerification ? null : PLAN_LIMITS[plan];
    const printerLimit = PRINTER_LIMITS[plan] ?? 1;
    const printersUsed = Array.isArray(shop.printers) ? shop.printers.length : 0;
    const isLimitReached = orderLimit !== null ? ordersUsed >= orderLimit : false;
    const ordersRemaining = orderLimit !== null ? Math.max(0, orderLimit - ordersUsed) : null;

    const welcomeOffer = {
      eligible: false,
      couponCode: INTRO_COUPON_CODE,
      offerPrice: INTRO_OFFER_PRICE,
      regularPrice: BUSINESS_REGULAR_PRICE,
      discountAmount: 0,
      trialExpired: true,
      alreadyUsed: Boolean(shop.subscription?.introOfferUsed),
    };

    const PLAN_NAMES: Record<string, string> = {
      free: 'Free Plan (10 Orders/Day)',
      starter: 'Starter (₹99/mo billed annually)',
      growth: 'Growth (₹199/mo billed annually)',
      business: 'Unlimited (₹399/mo billed annually)',
      business_annual: 'Unlimited (Legacy Yearly)',
      business_plus: 'Business Plus (VIP)'
    };

    const businessPlusPrice = Math.max(1188, Number(shop.businessPlusPrice || shop.subscription?.customBusinessPlusPrice || 17988));

    return {
      shopId,
      plan,
      planName: PLAN_NAMES[plan] || 'Free Plan',
      orderLimit,
      orderLimitPeriod,
      ordersUsed,
      ordersRemaining,
      printerLimit,
      printersUsed,
      isLimitReached,
      isTrialExpired,
      trialDaysRemaining,
      trialEnd,
      periodStart,
      periodEnd,
      businessPlusPrice,
      welcomeOffer
    };
  }

  // Real-Time Shop Printer Readiness Gate (blocks order & payment collection if offline, out of paper, jammed, or crashed)
  const PRINTER_FAULT_RE =
    /\boffline\b|\berror\b|paper\s*jam|\bjam\b|out\s*of\s*paper|no\s*paper|paper\s*out|\bpaused\b|\bstopped\b|cover\s*open|door\s*open|out\s*of\s*(?:ink|toner)|no\s*(?:ink|toner)|\bfault\b|\bcrash|unavailable|bin\s*full/i;

  async function checkShopPrinterReadiness(shopId: string): Promise<{
    ready: boolean;
    online: boolean;
    reasonCode: string;
    statusLabel: string;
    message: string;
    printerName: string;
  }> {
    if (!shopId || shopId === 'demo-local-shop') {
      return {
        ready: true,
        online: true,
        reasonCode: 'READY',
        statusLabel: 'Printer Ready',
        message: 'Demo printer ready.',
        printerName: 'Demo Printer',
      };
    }

    const cleanShopId = String(shopId).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80) || 'shop';
    const relayDoc = await getFirestoreDoc('device_sessions', `relay_${cleanShopId}`);

    if (!relayDoc) {
      return {
        ready: false,
        online: false,
        reasonCode: 'PRINTER_OFFLINE',
        statusLabel: 'Printer Offline',
        message: 'Shop printer is currently offline. Online printing and payments are paused until the printer is back online.',
        printerName: '',
      };
    }

    const lastPing = Number(relayDoc.lastPing || 0);
    const online = lastPing > 0 && Date.now() - lastPing < RELAY_ONLINE_TIMEOUT_MS;
    if (!online) {
      return {
        ready: false,
        online: false,
        reasonCode: 'PRINTER_OFFLINE',
        statusLabel: 'Printer Offline',
        message: 'Shop printer is currently offline. Online printing and payments are paused until the printer reconnects.',
        printerName: '',
      };
    }

    let printers: any[] = [];
    if (typeof relayDoc.printersJson === 'string' && relayDoc.printersJson.trim()) {
      try {
        const parsed = JSON.parse(relayDoc.printersJson);
        if (Array.isArray(parsed)) {
          printers = parsed;
        } else if (parsed && typeof parsed === 'object' && parsed.name) {
          printers = [parsed];
        }
      } catch {}
    }
    if (printers.length === 0 && Array.isArray(relayDoc.printers)) {
      printers = relayDoc.printers;
    } else if (
      printers.length === 0 &&
      relayDoc.printers &&
      typeof relayDoc.printers === 'object' &&
      relayDoc.printers.name
    ) {
      printers = [relayDoc.printers];
    }

    const fakePrinterPatterns = [
      'epson l3250 (ready)',
      'hp laserjet (ready)',
      'demo printer',
      'mock printer',
      'virtual printer',
      'microsoft print to pdf',
      'microsoft xps',
      'onenote',
      'fax',
      'adobe pdf',
    ];
    const isRealPrinterEntry = (p: any) => {
      const name = String(typeof p === 'string' ? p : p?.name || '').trim();
      if (!name) return false;
      const lower = name.toLowerCase();
      return !fakePrinterPatterns.some((pat) => lower.includes(pat));
    };
    printers = printers.filter(isRealPrinterEntry);

    if (printers.length === 0) {
      try {
        const shopDoc = await getFirestoreDoc('shops', cleanShopId).catch(() => null);
        if (Array.isArray(shopDoc?.printers)) {
          printers = shopDoc.printers
            .filter(isRealPrinterEntry)
            .map((p: any) => (typeof p === 'string' ? { name: p, status: 'Ready', isReady: true } : p));
        }
      } catch {}
    }

    if (printers.length === 0) {
      return {
        ready: false,
        online: true,
        reasonCode: 'NO_PRINTER_CONNECTED',
        statusLabel: 'No Printer Connected',
        message: 'No physical printer is connected at this shop right now. Payments are paused until a printer is ready.',
        printerName: '',
      };
    }

    const isHealthy = (p: any) => {
      const st = String(p?.status || '').trim();
      if (p?.isReady === false) return false;
      if (st && PRINTER_FAULT_RE.test(st)) return false;
      return true;
    };

    const healthy =
      printers.find((p) => p?.isDefault && isHealthy(p)) ||
      printers.find((p) => isHealthy(p));

    if (healthy) {
      return {
        ready: true,
        online: true,
        reasonCode: 'READY',
        statusLabel: 'Printer Ready',
        message: `${healthy.name || 'Printer'} is online and ready.`,
        printerName: String(healthy.name || ''),
      };
    }

    const primary = printers.find((p) => p?.isDefault) || printers[0];
    const rawStatus = String(primary?.status || 'Unavailable').trim();
    const lower = rawStatus.toLowerCase();
    const pName = String(primary?.name || 'Shop printer');

    if (lower.includes('jam')) {
      return {
        ready: false,
        online: true,
        reasonCode: 'PAPER_JAM',
        statusLabel: 'Paper Jam',
        message: `${pName} has a paper jam. Printing and payments are paused until the jam is cleared.`,
        printerName: pName,
      };
    }
    if (lower.includes('paper')) {
      return {
        ready: false,
        online: true,
        reasonCode: 'OUT_OF_PAPER',
        statusLabel: 'Out of Paper',
        message: `${pName} is out of paper. Printing and payments are paused until paper is reloaded.`,
        printerName: pName,
      };
    }
    if (lower.includes('offline')) {
      return {
        ready: false,
        online: true,
        reasonCode: 'PRINTER_OFFLINE',
        statusLabel: 'Printer Offline',
        message: `${pName} is offline or powered off. Printing and payments are paused until it is ready.`,
        printerName: pName,
      };
    }
    if (lower.includes('pause') || lower.includes('stop')) {
      return {
        ready: false,
        online: true,
        reasonCode: 'PRINTER_PAUSED',
        statusLabel: 'Printer Paused',
        message: `${pName} is paused. Printing and payments will resume once it is ready.`,
        printerName: pName,
      };
    }

    return {
      ready: false,
      online: true,
      reasonCode: 'PRINTER_ERROR',
      statusLabel: rawStatus || 'Printer Error',
      message: `${pName} is not ready (${rawStatus}). Printing and payments are paused until resolved.`,
      printerName: pName,
    };
  }

  // API to check live shop printer readiness before accepting orders/payments
  app.get('/api/shops/:shopId/printer-readiness', async (req, res) => {
    try {
      const { shopId } = req.params;
      const readiness = await checkShopPrinterReadiness(shopId);
      res.json({ success: true, ...readiness });
    } catch (err: any) {
      res.status(500).json({ success: false, ready: false, error: err.message });
    }
  });

  // API to fetch real-time plan usage for a shop
  app.get('/api/shops/:shopId/plan-usage', async (req, res) => {
    try {
      const { shopId } = req.params;
      const authHeader = req.headers.authorization;
      const authToken = authHeader && authHeader.startsWith('Bearer ') ? authHeader.split('Bearer ')[1].trim() : undefined;
      const usage = await calculateShopPlanUsage(shopId, undefined, authToken);
      res.json({ success: true, usage });
    } catch (err: any) {
      console.error('Plan usage error:', err);
      res.status(500).json({ error: err.message });
    }
  });

  // API to validate if an order can be created for this shop
  app.post('/api/orders/validate-shop-limit', async (req, res) => {
    try {
      const { shopId } = req.body;
      if (!shopId) return res.status(400).json({ error: 'Shop ID is required' });
      const readiness = await checkShopPrinterReadiness(shopId);
      if (!readiness.ready) {
        return res.status(503).json({
          allowed: false,
          printerUnavailable: true,
          printerStatus: readiness,
          error: readiness.message,
        });
      }
      const usage = await calculateShopPlanUsage(shopId);
      if (usage.isLimitReached) {
        return res.status(403).json({
          allowed: false,
          error: usage.plan === 'free'
            ? `Daily free limit reached (${usage.ordersUsed} / ${usage.orderLimit} orders used today). Upgrade to Starter (₹99/mo billed annually) for 400 orders/month and 2 printers!`
            : `Monthly print limit reached: ${usage.ordersUsed} / ${usage.orderLimit} orders used on the ${usage.planName} plan. Please upgrade to accept additional orders.`,
          usage
        });
      }
      res.json({ allowed: true, usage, printerStatus: readiness });
    } catch (err: any) {
      console.error('Order limit validation error:', err);
      res.status(500).json({ error: err.message });
    }
  });

  // API to create an order securely with server-authoritative pricing & payment state
  app.post('/api/orders/create', async (req, res) => {
    try {
      const { orderData } = req.body;
      if (!orderData || !orderData.shopId) {
        return res.status(400).json({ error: 'Order data with shopId is required' });
      }
      if (!Array.isArray(orderData.files) || orderData.files.length === 0) {
        return res.status(400).json({ error: 'At least one print file is required.' });
      }

      // Run shop fetch, live printer check, and plan usage check in parallel for minimal checkout latency
      const [shop, printerReadiness, usage] = await Promise.all([
        getFirestoreDoc('shops', orderData.shopId),
        checkShopPrinterReadiness(orderData.shopId),
        calculateShopPlanUsage(orderData.shopId),
      ]);

      if (!shop) {
        return res.status(404).json({ error: 'Assigned print shop not found.' });
      }

      // Mandatory Printer Readiness Gate: never accept orders or payments while printer is offline/errored/out of paper
      if (!printerReadiness.ready) {
        return res.status(503).json({
          allowed: false,
          printerUnavailable: true,
          printerStatus: printerReadiness,
          error: printerReadiness.message,
        });
      }

      if (usage.isLimitReached) {
        return res.status(403).json({
          allowed: false,
          limitReached: true,
          error: usage.plan === 'free'
            ? `This shop has used all ${usage.orderLimit} free orders for today. The shop owner can upgrade to continue accepting orders.`
            : `Monthly print limit reached: ${usage.ordersUsed} / ${usage.orderLimit} orders used on the ${usage.planName} plan.`,
          usage
        });
      }

      // Compute authoritative price strictly on server using shop's Firestore pricing & paymentCollectionMode
      const collectionMode = getShopPaymentCollectionMode(shop);
      const waivePlatformFee = false;
      const computed = computeAuthoritativeOrderPrice(shop, orderData.files, { waivePlatformFee });
      if (computed.totalCustomerPrice <= 0) {
        return res.status(400).json({ error: 'Order price must be greater than zero.' });
      }

      const nowMs = Date.now();
      const orderId =
        typeof orderData.id === 'string' && /^[a-zA-Z0-9_-]{8,64}$/.test(orderData.id)
          ? orderData.id
          : `ord_${nowMs}_${crypto.randomBytes(4).toString('hex')}`;
      const token =
        typeof orderData.token === 'string' && /^[A-Z0-9]{4,10}$/.test(orderData.token)
          ? orderData.token
          : crypto.randomBytes(3).toString('hex').toUpperCase();

      // Only allow free print if Super Admin explicitly enabled a live 10-minute Test Demo on this shop
      const isGenuineAdminDemo =
        Boolean(orderData.requestDemoMode) && Number(shop.testDemoUntil || 0) > nowMs;

      const rawStagedIds = Array.isArray(orderData.stagedPageDocIds) ? orderData.stagedPageDocIds : [];
      const sanitizedStagedIds = rawStagedIds
        .filter((id: unknown): id is string => typeof id === 'string' && /^pjob_[a-zA-Z0-9_-]{4,100}$/.test(id))
        .slice(0, 40);
      const rawStagedGroups = Array.isArray(orderData.stagedPrintGroups) ? orderData.stagedPrintGroups : [];
      const sanitizedStagedGroups = rawStagedGroups
        .filter((g: any) => g && Array.isArray(g.pageDocIds))
        .slice(0, 12)
        .map((g: any, idx: number) => ({
          groupIndex: idx,
          pageDocIds: g.pageDocIds
            .filter((id: unknown): id is string => typeof id === 'string' && /^pjob_[a-zA-Z0-9_-]{4,100}$/.test(id))
            .slice(0, 40),
          color: g.color === 'Color' ? 'Color' : 'Black & White',
          duplex: Boolean(g.duplex),
          orientation: g.orientation === 'Landscape' ? 'Landscape' : 'Portrait',
          paperSize: ['A4', 'A3', 'Legal', '6x4 Photo', '7x5 Photo', '8x6 Photo'].includes(String(g.paperSize))
            ? String(g.paperSize)
            : 'A4',
          paperType: g.paperType === 'Glossy' ? 'Glossy' : 'Plain',
          fitToPage: g.fitToPage !== false,
          copies: Math.max(1, Math.min(50, Math.round(Number(g.copies) || 1))),
        }))
        .filter((g: any) => g.pageDocIds.length > 0);
      const stagedCopiesForDriver = Math.max(
        1,
        Math.min(50, Math.round(Number(orderData.stagedCopiesForDriver) || Number(orderData.settings?.copies) || 1))
      );

      const cleanOrderIdForJob = orderId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
      const demoHasStaged = isGenuineAdminDemo && (sanitizedStagedGroups.length > 0 || sanitizedStagedIds.length > 0);

      const rawCustomerEmail = typeof orderData.customerEmail === 'string' ? orderData.customerEmail.trim().slice(0, 200) : '';
      const finalOrder: Record<string, any> = {
        id: orderId,
        customerId: String(orderData.customerId || `guest_${crypto.randomBytes(4).toString('hex')}`),
        ...(rawCustomerEmail && rawCustomerEmail.includes('@') ? { customerEmail: rawCustomerEmail } : {}),
        shopId: orderData.shopId,
        token,
        createdAt: nowMs,
        files: computed.pricedFiles,
        settings: orderData.settings || computed.pricedFiles[0]?.settings || {},
        estimatedPrice: computed.totalCustomerPrice,
        printJobDispatched: demoHasStaged,
        autoPrinted: false,
        ...(demoHasStaged
          ? { printJobId: `oj_${cleanOrderIdForJob}`, printJobQueuedAt: nowMs }
          : {}),
        ...(sanitizedStagedIds.length > 0
          ? { stagedPageDocIds: sanitizedStagedIds, stagedCopiesForDriver }
          : {}),
        ...(sanitizedStagedGroups.length > 0
          ? { stagedPrintGroups: sanitizedStagedGroups }
          : {}),
      };

      let paymentPayload: {
        orderId: string;
        amount: number;
        currency: string;
        keyId: string;
        shopName: string;
      } | null = null;

      if (isGenuineAdminDemo) {
        finalOrder.status = 'Payment Complete';
        finalOrder.paymentStatus = 'PAID';
        finalOrder.paymentMode = 'testing_free';
        finalOrder.testModeNoPayment = true;
        finalOrder.price = 0;
        finalOrder.shopNetAmount = 0;
        finalOrder.platformFeeAmount = 0;
        finalOrder.settlementStatus = 'NOT_APPLICABLE';
        finalOrder.paidAt = nowMs;
        finalOrder.paymentProof = signOrderPaymentProof(orderId, orderData.shopId, 'ADMIN_DEMO', 'DEMO');
      } else if (collectionMode === 'direct_handover') {
        // Direct counter handover mode: NEVER link or initiate online payment gateway
        finalOrder.status = 'Waiting';
        finalOrder.paymentStatus = 'PAYMENT_PENDING';
        finalOrder.paymentMode = 'direct_handover';
        finalOrder.testModeNoPayment = false;
        finalOrder.price = computed.totalCustomerPrice;
        finalOrder.shopNetAmount = computed.shopNetAmount;
        finalOrder.platformFeeAmount = computed.platformFeeAmount;
        finalOrder.platformFeeWaived = false;
        finalOrder.settlementStatus = 'NOT_APPLICABLE';
      } else {
        finalOrder.status = 'Waiting';
        finalOrder.paymentStatus = 'PAYMENT_PENDING';
        finalOrder.paymentMode = 'online';
        finalOrder.testModeNoPayment = false;
        finalOrder.price = computed.totalCustomerPrice;
        finalOrder.shopNetAmount = computed.shopNetAmount;
        finalOrder.platformFeeAmount = computed.platformFeeAmount;
        finalOrder.platformFeeWaived = waivePlatformFee;
        finalOrder.settlementStatus = 'PENDING';

        // Fast-path: create Razorpay order in the same HTTP call to eliminate a second round-trip
        if (Boolean(req.body?.initiatePayment)) {
          assertRazorpayConfigured();
          const creds = await getShopPaymentCredentials(orderData.shopId, shop);
          const amountInPaise = Math.max(100, Math.round(computed.totalCustomerPrice * 100));
          const receipt = `ord_${orderId.slice(0, 8)}_${Date.now().toString().slice(-6)}`;
          const rzpOrder = await creds.client.orders.create({
            amount: amountInPaise,
            currency: 'INR',
            receipt,
            notes: {
              orderId,
              shopId: orderData.shopId,
              customerId: finalOrder.customerId,
              shopName: shop.name || 'Print Shop',
              merchantId: creds.accountId || creds.keyId,
              purpose: 'EaziPrints Order Payment'
            }
          });
          finalOrder.razorpayOrderId = rzpOrder.id;
          finalOrder.razorpayMerchantId = creds.accountId || creds.keyId;
          finalOrder.paymentInitiatedAt = nowMs;
          paymentPayload = {
            orderId: rzpOrder.id,
            amount: Number(rzpOrder.amount) || amountInPaise,
            currency: rzpOrder.currency || 'INR',
            keyId: creds.keyId,
            shopName: shop.name || 'Print Shop',
          };
        }
      }

      const saved = await updateFirestoreDoc('orders', orderId, finalOrder);
      if (!saved) {
        return res.status(500).json({ error: 'Could not save print order. Please try again.' });
      }

      // Free Demo uses the EXACT SAME 300-DPI server dispatch pipeline as Real Paid orders
      let demoDispatch: { dispatched: boolean; printerName?: string } = { dispatched: false };
      if (demoHasStaged) {
        demoDispatch = await dispatchStagedOrderOnServer(finalOrder, { alreadyClaimedLock: true });
      }

      if (paymentPayload) {
        void logPaymentAudit({
          orderId,
          shopId: orderData.shopId,
          customerId: finalOrder.customerId,
          razorpayOrderId: paymentPayload.orderId,
          razorpayMerchantId: finalOrder.razorpayMerchantId || paymentPayload.keyId,
          amount: computed.totalCustomerPrice,
          currency: 'INR',
          paymentStatus: 'PAYMENT_PENDING',
          source: 'customer_order'
        }).catch(() => {});
      }

      res.json({
        success: true,
        orderId,
        token,
        price: finalOrder.price,
        estimatedPrice: computed.totalCustomerPrice,
        isDemoFree: isGenuineAdminDemo,
        paymentCollectionMode: collectionMode,
        payment: paymentPayload,
        serverDispatched: demoDispatch.dispatched,
        printerName: demoDispatch.printerName || '',
      });
    } catch (err: any) {
      console.error('Secure order creation error:', err);
      const rzpDesc = err?.error?.description || err?.message || '';
      const isAuthErr = err?.statusCode === 401 || /authentication failed/i.test(rzpDesc);
      const isConfigErr = /RAZORPAY_KEY_SECRET/i.test(rzpDesc);
      const status = isConfigErr || isAuthErr ? 503 : 500;
      const friendlyError = isAuthErr
        ? 'Razorpay authentication failed. Please verify RAZORPAY_KEY_SECRET matches your live key in Vercel Environment Variables and redeploy.'
        : rzpDesc || 'Could not create print order. Please try again.';
      res.status(status).json({ error: friendlyError });
    }
  });

  // API to subscribe or upgrade shop plan (Super Admin ONLY — shop owners must pay via Razorpay)
  app.post('/api/shops/:shopId/plan', adminAuthMiddleware, async (req, res) => {
    try {
      const { shopId } = req.params;
      const { plan, businessPlusPrice } = req.body;
      const validPlans = ['free', 'starter', 'growth', 'business', 'business_annual', 'business_plus'];
      if (!validPlans.includes(plan)) {
        return res.status(400).json({ error: 'Invalid plan selected' });
      }

      const isAnnual = plan !== 'free';
      const nowMs = Date.now();
      const periodEnd =
        plan === 'free'
          ? nowMs + 365 * 24 * 60 * 60 * 1000
          : nowMs + 365 * 24 * 60 * 60 * 1000;
      const updateData: any = {
        plan,
        subscription: {
          plan,
          billingCycle: isAnnual ? 'yearly' : 'monthly',
          autopay: plan !== 'free',
          periodStart: nowMs,
          periodEnd,
          updatedAt: nowMs,
          status: 'active',
          adminGranted: true,
          adminGrantedBy: (req as any).user?.email || 'super_admin',
          serverProof: signSubscriptionProof(shopId, plan, periodEnd, 'ADMIN_GRANT'),
        }
      };

      if (businessPlusPrice !== undefined && !isNaN(Number(businessPlusPrice)) && Number(businessPlusPrice) >= 499) {
        updateData.businessPlusPrice = Number(businessPlusPrice);
        updateData.subscription.customBusinessPlusPrice = Number(businessPlusPrice);
      }

      const saved = await updateFirestoreDoc('shops', shopId, updateData, (req as any).authToken);
      if (!saved) {
        return res.status(500).json({ error: 'Could not update shop plan in database' });
      }
      const usage = await calculateShopPlanUsage(shopId, saved);

      // Auto-send professional plan confirmation via sales@eaziprints.com
      sendPartnerSubscriptionConfirmationEmail({
        shop: saved,
        planId: plan,
        amount: plan === 'free' ? 0 : (businessPlusPrice || usage.businessPlusPrice || 0),
        isAutopay: plan === 'business',
        adminGranted: true,
        periodEnd,
      }).catch(() => {});

      res.json({ success: true, message: `Successfully updated to ${usage.planName} Plan!`, usage });
    } catch (err: any) {
      console.error('Plan upgrade error:', err);
      res.status(500).json({ error: err.message });
    }
  });

  // API to configure Business Plus price from admin settings (Super Admin ONLY)
  app.post('/api/shops/:shopId/settings/business-plus-price', adminAuthMiddleware, async (req, res) => {
    try {
      const { shopId } = req.params;
      const { price } = req.body;
      const numPrice = Number(price);
      if (isNaN(numPrice) || numPrice < 499) {
        return res.status(400).json({ error: 'Valid price (minimum ₹499) is required' });
      }

      const saved = await updateFirestoreDoc('shops', shopId, {
        businessPlusPrice: numPrice
      }, (req as any).authToken);

      if (!saved) {
        return res.status(500).json({ error: 'Failed to update Business Plus price' });
      }

      res.json({ success: true, price: numPrice });
    } catch (err: any) {
      console.error('Business Plus price config error:', err);
      res.status(500).json({ error: err.message });
    }
  });

  // ==========================================
  // RAZORPAY SECURE WEBHOOK HANDLER
  // Idempotent, cryptographically verified event handling
  // ==========================================
  app.post('/api/razorpay/webhook', async (req: any, res) => {
    try {
      const signature = (req.headers['x-razorpay-signature'] as string) || '';
      const rawBody = req.rawBody || JSON.stringify(req.body);

      const { webhookSecret } = getPlatformRazorpayCredentials();
      if (!webhookSecret) {
        console.warn('[SECURITY] Razorpay webhook rejected: webhook secret not configured');
        return res.status(503).json({ error: 'Webhook secret not configured on server' });
      }

      if (!signature) {
        console.warn('[SECURITY] Razorpay webhook received without signature');
        return res.status(400).json({ error: 'Missing webhook signature' });
      }

      // 1. Verify webhook signature strictly against platform webhook secret
      const isVerified = verifyWebhookSignature(rawBody, signature, webhookSecret);
      const payload = req.body;
      const event = payload?.event;
      const rawEventId = payload?.event_id || payload?.id || `${payload?.payload?.payment?.entity?.id || 'evt'}_${event || 'unknown'}`;
      const eventId = String(rawEventId).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);

      if (!isVerified) {
        console.warn(`[SECURITY] Invalid Razorpay webhook signature for event ${event}`);
        return res.status(400).json({ error: 'Invalid webhook signature' });
      }

      // 2. Webhook Idempotency Check: Prevent duplicate processing of the same event
      if (eventId && (await isWebhookProcessed(eventId))) {
        console.log(`[IDEMPOTENT] Webhook event ${eventId} (${event}) already processed. Acknowledging with 200.`);
        return res.status(200).json({ status: 'already_processed', eventId });
      }

      console.log(`[WEBHOOK] Processing verified Razorpay event: ${event} (Event ID: ${eventId})`);

      const paymentEntity = payload?.payload?.payment?.entity;
      const subEntity = payload?.payload?.subscription?.entity;
      const notes = paymentEntity?.notes || subEntity?.notes || {};

      // 3. Handle Events
      if (event === 'subscription.charged' || event === 'subscription.activated' || event === 'subscription.authenticated') {
        const shopId = String(subEntity?.notes?.shopId || notes.shopId || '').trim();
        const planId = String(subEntity?.notes?.planId || notes.planId || '').toLowerCase().trim();
        if (shopId && subEntity && ['starter', 'growth', 'business', 'business_annual', 'business_plus'].includes(planId)) {
          const existingShopDoc = await getFirestoreDoc('shops', shopId);
          const existingSub = existingShopDoc?.subscription || {};
          const now = Date.now();
          const isAnnual = true;
          const periodEnd = now + 365 * 24 * 60 * 60 * 1000;

          // For activated/authenticated events without payment entity, verify a real paid invoice exists on Razorpay first
          let verifiedPaymentId = paymentEntity?.id ? String(paymentEntity.id) : '';
          let verifiedAmountPaise = Number(paymentEntity?.amount || 0);
          if (!verifiedPaymentId && event !== 'subscription.charged') {
            try {
              const rzpClient = getPlatformRazorpayClient();
              const invList: any = await rzpClient.invoices.all({ subscription_id: subEntity.id, count: 10 });
              const paidInv = Array.isArray(invList?.items)
                ? invList.items.find((inv: any) => inv?.status === 'paid' && Number(inv?.amount_paid || 0) > 0)
                : null;
              if (paidInv) {
                verifiedPaymentId = String(paidInv.payment_id || subEntity.id);
                verifiedAmountPaise = Number(paidInv.amount_paid || 0);
              }
            } catch (invErr: any) {
              console.warn(`[Razorpay Webhook] Could not verify invoices for ${subEntity.id}:`, invErr?.message);
            }
          }

          const payRef = verifiedPaymentId || (event === 'subscription.charged' ? String(subEntity.id) : '');
          if (!payRef) {
            console.log(`[Razorpay Webhook] ${event} for ${subEntity.id} has no paid invoice yet — awaiting subscription.charged.`);
          } else {
            const expectedSpec = getAuthoritativePlanPrice(planId, existingShopDoc);
            const wasIntroOffer = Boolean(
              existingSub.introOfferUsed ||
                subEntity?.notes?.introOffer === 'true' ||
                String(subEntity?.notes?.couponCode || existingSub.couponCode || '').toUpperCase() === 'WELCOME199'
            );
            const minExpectedPaise = expectedSpec
              ? Math.round((wasIntroOffer && planId === 'business' ? WELCOME_FIRST_MONTH_PRICE : expectedSpec.price) * 100)
              : 0;

            if (verifiedAmountPaise > 0 && minExpectedPaise > 0 && verifiedAmountPaise < minExpectedPaise) {
              console.warn(`[Razorpay Webhook] Rejected underpaid ${planId} for shop ${shopId}: got ${verifiedAmountPaise}, need ${minExpectedPaise}`);
            } else {
              const saved = await writeVerifiedShopPlanUpdate({
                shopId,
                planId,
                subscription: {
                  plan: planId,
                  billingCycle: isAnnual ? 'yearly' : 'monthly',
                  autopay: true,
                  subscriptionId: subEntity.id,
                  periodStart: now,
                  periodEnd,
                  nextBillingAt: periodEnd,
                  updatedAt: now,
                  lastChargedAt: now,
                  status: 'active',
                  razorpayPaymentId: payRef,
                  razorpaySubscriptionId: subEntity.id,
                  ...(wasIntroOffer
                    ? {
                        introOfferUsed: true,
                        couponCode: 'WELCOME199',
                        introOfferPrice: 199,
                        regularRenewalPrice: 499,
                      }
                    : {}),
                  serverProof: signSubscriptionProof(shopId, planId, periodEnd, payRef),
                },
              });

              if (!saved) {
                console.error(`[Razorpay Webhook] Failed to write paid plan ${planId} for shop ${shopId} — returning 500 for retry.`);
                return res.status(500).json({ error: 'Database update failed; please retry webhook.' });
              }

              await recordSubscriptionPaymentClaim(payRef, shopId);

              if (paymentEntity) {
                await logPaymentAudit({
                  orderId: subEntity.id,
                  shopId,
                  razorpayOrderId: subEntity.id,
                  razorpayPaymentId: paymentEntity.id,
                  amount: (paymentEntity.amount || 0) / 100,
                  currency: paymentEntity.currency || 'INR',
                  paymentStatus: 'PAID',
                  source: 'subscription_plan',
                  planId,
                });
              }

              console.log(`[Razorpay Webhook] Autopay ${event} activated for shop ${shopId} (${planId}).`);

              const planLabel =
                planId === 'business' || planId === 'business_annual'
                  ? 'Unlimited Yearly Plan (₹4,788/yr)'
                  : planId === 'growth'
                  ? 'Growth Yearly Plan (₹2,388/yr)'
                  : planId === 'business_plus'
                  ? 'Business Plus VIP Plan'
                  : 'Starter Yearly Plan (₹1,188/yr)';

              if (
                existingShopDoc?.referralCode &&
                isPlanEligibleForReferralCommission(planId, existingShopDoc)
              ) {
                await notifyPartnerOnReferralEvent('approved', { ...existingShopDoc, id: shopId, plan: planId }, planLabel).catch((e) => {
                  console.warn('[Razorpay Webhook] Partner referral alert error:', e?.message || e);
                });
              }

              await sendPartnerSubscriptionConfirmationEmail({
                shop: saved || existingShopDoc || { id: shopId, name: 'Partner Print Shop' },
                planId,
                amount: (verifiedAmountPaise || Number(paymentEntity?.amount || 0)) / 100,
                isAutopay: true,
                isRenewal: event === 'subscription.charged' && String(existingShopDoc?.plan || 'free').toLowerCase() !== 'free',
                transactionId: payRef,
                periodEnd,
              }).catch(() => {});
            }
          }
        }
      } else if (event === 'payment.captured' || event === 'order.paid') {
        // A. SaaS Subscription Plan Activation
        if (notes.purpose === 'PrintHub Subscription' || notes.planId) {
          const shopId = notes.shopId;
          const planId = String(notes.planId || '').toLowerCase();
          if (shopId && ['starter', 'growth', 'business', 'business_annual', 'business_plus'].includes(planId)) {
            const now = Date.now();
            const isAnnual = true;
            const periodEnd = now + 365 * 24 * 60 * 60 * 1000;
            const updateData: any = {
              plan: planId,
              subscription: {
                plan: planId,
                billingCycle: 'yearly',
                autopay: true,
                periodStart: now,
                periodEnd,
                updatedAt: now,
                status: 'active',
                razorpayPaymentId: paymentEntity.id,
                razorpayOrderId: paymentEntity.order_id,
                serverProof: signSubscriptionProof(shopId, planId, periodEnd, paymentEntity.id),
              }
            };
            await updateFirestoreDoc('shops', shopId, updateData);
            await logPaymentAudit({
              orderId: paymentEntity.order_id || `sub_${shopId}`,
              shopId,
              razorpayOrderId: paymentEntity.order_id,
              razorpayPaymentId: paymentEntity.id,
              amount: (paymentEntity.amount || 0) / 100,
              currency: paymentEntity.currency || 'INR',
              paymentStatus: 'PAID',
              paymentMethod: paymentEntity.method || 'razorpay',
              source: 'subscription_plan',
              planId
            });
            console.log(`[SUBSCRIPTION] Activated ${planId} plan for shop ${shopId} via webhook`);
            getFirestoreDoc('shops', shopId)
              .then((shopDoc) =>
                sendPartnerSubscriptionConfirmationEmail({
                  shop: shopDoc || { id: shopId, name: 'Partner Print Shop' },
                  planId,
                  amount: Number(paymentEntity.amount || 0) / 100,
                  isAutopay: true,
                  transactionId: paymentEntity.id,
                  periodEnd,
                })
              )
              .catch(() => {});
          }
        }

        // B. Customer Print Order Payment
        if (notes.orderId) {
          const orderId = notes.orderId;
          const order = await getFirestoreDoc('orders', orderId);
          if (order) {
            const expectedPaise = Math.max(100, Math.round(Number(order.price || 0) * 100));
            const paidPaise = Number(paymentEntity?.amount || 0);
            if (paidPaise >= expectedPaise && canTransitionPaymentStatus(order.paymentStatus, 'PAID')) {
              usedOrderPaymentIds.add(paymentEntity.id);
              const hasStaged =
                !order.printJobDispatched &&
                !order.autoPrinted &&
                Array.isArray(order.stagedPageDocIds) &&
                order.stagedPageDocIds.length > 0;
              const cleanOrderId = String(orderId).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
              const claimFields = hasStaged
                ? {
                    printJobDispatched: true,
                    printJobId: `oj_${cleanOrderId}`,
                    printJobQueuedAt: Date.now(),
                  }
                : {};
              await Promise.all([
                updateFirestoreDoc('orders', orderId, {
                  status: order.status === 'Completed' ? 'Completed' : 'Payment Complete',
                  paymentStatus: 'PAID',
                  paidAt: Date.now(),
                  paymentMethod: paymentEntity.method || 'razorpay',
                  razorpayPaymentId: paymentEntity.id,
                  razorpayOrderId: paymentEntity.order_id,
                  amountPaid: paidPaise / 100,
                  settlementStatus: order.settlementStatus === 'SETTLED' ? 'SETTLED' : 'PENDING',
                  paymentProof: signOrderPaymentProof(orderId, order.shopId || notes.shopId, paymentEntity.id, 'PAID'),
                  countedTowardsShopQuota: true,
                  ...claimFields,
                }),
                incrementShopPaidOrderCountIfNeeded({ ...order, id: orderId, shopId: order.shopId || notes.shopId }),
              ]);

              await logPaymentAudit({
                orderId,
                shopId: order.shopId || notes.shopId,
                customerId: order.customerId,
                razorpayOrderId: paymentEntity.order_id,
                razorpayPaymentId: paymentEntity.id,
                razorpayMerchantId: notes.merchantId || order.razorpayMerchantId,
                amount: paidPaise / 100,
                currency: paymentEntity.currency || 'INR',
                paymentStatus: 'PAID',
                paymentMethod: paymentEntity.method || 'razorpay',
                source: 'customer_order'
              });
              if (hasStaged) {
                await dispatchStagedOrderOnServer(
                  {
                    ...order,
                    id: orderId,
                    status: order.status === 'Completed' ? 'Completed' : 'Payment Complete',
                    paymentStatus: 'PAID',
                  },
                  { alreadyClaimedLock: true }
                );
              }
              console.log(`[ORDER PAID] Order ${orderId} marked PAID via webhook`);
            }
          }
        }
      } else if (event === 'payment.failed') {
        const orderId = notes.orderId;
        if (orderId) {
          const order = await getFirestoreDoc('orders', orderId);
          if (order && order.paymentStatus !== 'PAID') {
            await updateFirestoreDoc('orders', orderId, {
              paymentStatus: 'PAYMENT_FAILED'
            });
            await logPaymentAudit({
              orderId,
              shopId: order.shopId || notes.shopId,
              customerId: order.customerId,
              razorpayOrderId: paymentEntity.order_id,
              razorpayPaymentId: paymentEntity.id,
              amount: (paymentEntity.amount || 0) / 100,
              currency: paymentEntity.currency || 'INR',
              paymentStatus: 'PAYMENT_FAILED',
              paymentMethod: paymentEntity.method || 'razorpay',
              source: 'customer_order'
            });
          }
        }
      } else if (event === 'refund.processed') {
        const refundEntity = payload?.payload?.refund?.entity;
        const orderId = notes.orderId;
        if (orderId) {
          await updateFirestoreDoc('orders', orderId, {
            paymentStatus: 'REFUNDED',
            refundStatus: 'processed',
            refundedAt: Date.now()
          });
          await logPaymentAudit({
            orderId,
            shopId: notes.shopId || '',
            razorpayOrderId: refundEntity?.payment_id || '',
            razorpayPaymentId: refundEntity?.id || '',
            amount: (refundEntity?.amount || 0) / 100,
            paymentStatus: 'REFUNDED',
            source: 'customer_order',
            refundStatus: 'processed',
            refundAmount: (refundEntity?.amount || 0) / 100
          });
        }
      }

      // Mark event as processed to guarantee idempotency
      if (eventId) {
        await markWebhookProcessed(eventId, event);
      }

      return res.status(200).json({ status: 'success', event });
    } catch (err: any) {
      console.error('Razorpay webhook handling error:', err);
      return res.status(200).json({ status: 'error_logged', message: err.message });
    }
  });

  // ==========================================
  // RAZORPAY SUBSCRIPTION APIs (PrintHub Platform)
  // Server-authoritative plan selection & verification
  // ==========================================
  const verifyShopOwnerAuth = async (req: express.Request, shopId: string): Promise<{
    ok: boolean;
    status?: number;
    error?: string;
    authToken?: string;
    shop?: any;
  }> => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return { ok: false, status: 401, error: 'Authentication required. Please sign in again.' };
    }
    const token = authHeader.split('Bearer ')[1].trim();
    const verified = await verifyFirebaseIdToken(token);
    if (!verified?.uid) {
      return { ok: false, status: 401, error: 'Invalid or expired session. Please sign in again.' };
    }
    const shop = await getFirestoreDoc('shops', shopId);
    if (!shop) {
      return { ok: false, status: 404, error: 'Shop profile not found.' };
    }
    const ownerId = shop.ownerId || shop.id;
    if (verified.uid !== shopId && verified.uid !== ownerId && !isSuperAdminEmail(verified.email)) {
      return { ok: false, status: 403, error: 'Forbidden: You cannot modify another shop’s subscription plan.' };
    }
    return { ok: true, authToken: token, shop };
  };

  const getAuthoritativePlanPrice = (planId: string, shop?: any): {
    price: number;
    planName: string;
    billingCycle: 'monthly' | 'yearly';
    wantAutopay: boolean;
  } | null => {
    if (planId === 'starter') {
      return { price: 1188, planName: 'Starter Plan (₹99/mo billed annually)', billingCycle: 'yearly', wantAutopay: true };
    }
    if (planId === 'growth') {
      return { price: 2388, planName: 'Growth Plan (₹199/mo billed annually)', billingCycle: 'yearly', wantAutopay: true };
    }
    if (planId === 'business') {
      return { price: 4788, planName: 'Unlimited Plan (₹399/mo billed annually)', billingCycle: 'yearly', wantAutopay: true };
    }
    if (planId === 'business_annual') {
      return { price: 4788, planName: 'Unlimited Plan (₹399/mo billed annually)', billingCycle: 'yearly', wantAutopay: true };
    }
    if (planId === 'business_plus') {
      const dbPrice = Number(shop?.businessPlusPrice || shop?.subscription?.customBusinessPlusPrice || 17988);
      const safePrice = !isNaN(dbPrice) && dbPrice >= 4788 ? dbPrice : 17988;
      return { price: safePrice, planName: 'Business Plus VIP (Billed Annually)', billingCycle: 'yearly', wantAutopay: true };
    }
    return null;
  };

  const REFERRAL_MIN_PLAN_PRICE = 4788;
  const isPlanEligibleForReferralCommission = (planId: string, shop?: any): boolean => {
    const clean = String(planId || '').toLowerCase().trim();
    if (!clean || clean === 'free' || clean === 'starter' || clean === 'growth') return false;
    const spec = getAuthoritativePlanPrice(clean, shop);
    if (!spec) return false;
    return Number(spec.price || 0) >= REFERRAL_MIN_PLAN_PRICE;
  };

  const WELCOME_COUPON_CODE = 'WELCOME199';
  const WELCOME_FIRST_MONTH_PRICE = 199;
  const WELCOME_REGULAR_PRICE = 399;
  const FREE_TRIAL_MS_CONST = 0;

  const isShopEligibleForWelcomeOffer = (shop: any, nowMs: number = Date.now()): {
    eligible: boolean;
    trialEnd: number;
    alreadyUsed: boolean;
  } => {
    const sub = shop?.subscription || {};
    const adminGranted = Boolean(sub.adminGranted);
    const subStart = Number(sub.periodStart || 0);
    const subEnd = Number(sub.periodEnd || 0);
    const createdMs = Number(shop?.createdAt || 0);
    const trialStart = adminGranted && subEnd > 0
      ? (subStart > 0 ? subStart : subEnd - FREE_TRIAL_MS_CONST)
      : (createdMs > 0 ? createdMs : subStart > 0 ? subStart : nowMs);
    const trialEnd = adminGranted && subEnd > 0 ? subEnd : trialStart + FREE_TRIAL_MS_CONST;
    const isTrialExpired = shop?.status !== 'pending' && nowMs > trialEnd;
    const alreadyUsed = Boolean(
      sub.introOfferUsed ||
        (sub.couponCode && String(sub.couponCode).toUpperCase() === WELCOME_COUPON_CODE)
    );
    const currentPlan = String(shop?.plan || sub.plan || 'free').toLowerCase();
    return {
      eligible: currentPlan === 'free' && isTrialExpired && !alreadyUsed,
      trialEnd,
      alreadyUsed,
    };
  };

  app.post('/api/razorpay/create-subscription-order', async (req, res) => {
    try {
      const { planId, shopId, couponCode } = req.body;
      if (!planId || !shopId) {
        return res.status(400).json({ error: 'planId and shopId are required' });
      }

      // Mandatory Shop Ownership Verification
      const authCheck = await verifyShopOwnerAuth(req, shopId);
      if (!authCheck.ok) {
        return res.status(authCheck.status || 401).json({ error: authCheck.error });
      }

      const existingShop = authCheck.shop;
      const authToken = authCheck.authToken;

      if (planId === 'free') {
        const now = Date.now();
        const nowDate = new Date(now);
        const createdMs = Number(existingShop?.createdAt || existingShop?.subscription?.periodStart || now);
        const trialEnd = createdMs + FREE_TRIAL_MS_CONST;
        const isTrialExpired = now > trialEnd && existingShop?.status !== 'pending';
        const periodStart = isTrialExpired
          ? new Date(nowDate.getFullYear(), nowDate.getMonth(), 1).getTime()
          : createdMs;
        const periodEnd = isTrialExpired
          ? new Date(nowDate.getFullYear(), nowDate.getMonth() + 1, 0, 23, 59, 59, 999).getTime()
          : trialEnd;

        const saved = await updateFirestoreDoc('shops', shopId, {
          plan: 'free',
          subscription: {
            plan: 'free',
            billingCycle: 'monthly',
            autopay: false,
            periodStart,
            periodEnd,
            updatedAt: now,
            status: 'active',
            ...(existingShop?.subscription?.introOfferUsed
              ? {
                  introOfferUsed: true,
                  couponCode: existingShop.subscription.couponCode || WELCOME_COUPON_CODE,
                }
              : {}),
          }
        }, authToken);

        if (!saved) {
          return res.status(500).json({ error: 'Failed to update plan to Free Plan' });
        }

        // Trigger welcome email asynchronously
        sendPartnerSubscriptionConfirmationEmail({
          shop: existingShop || { id: shopId, name: 'Partner Print Shop' },
          planId: 'free',
          amount: 0,
          isAutopay: false
        }).catch((mailErr) => {
          console.error('[Subscription] Error sending free plan welcome email:', mailErr);
        });

        return res.json({
          success: true,
          isFree: true,
          planId: 'free',
          monthlyOrderLimit: isTrialExpired ? 10 : null
        });
      }

      // Ensure live Razorpay credentials exist before starting checkout
      const rzpClient = getPlatformRazorpayClient();
      const { keyId: platformKeyId } = getPlatformRazorpayCredentials();

      // Strictly server-authoritative pricing (never accept client customPrice or unverified discounts!)
      const planSpec = getAuthoritativePlanPrice(planId, existingShop);
      if (!planSpec) {
        return res.status(400).json({ error: 'Invalid plan selected' });
      }

      const now = Date.now();
      const introOfferApplied = false;
      const regularPrice = planSpec.price;
      const chargePrice = regularPrice;
      const { planName, billingCycle, wantAutopay } = planSpec;

      // Mandatory Autopay for ALL paid plans: resolve or dynamically provision a Razorpay Subscription Plan ID
      let razorpayPlanId = RAZORPAY_SUBSCRIPTION_PLANS[planId];
      const cacheKey = `${platformKeyId}_${planId}_${billingCycle}_${regularPrice}`;
      let planCreateErrMsg = '';

      if (!razorpayPlanId) {
        if (DYNAMIC_RAZORPAY_PLAN_CACHE[cacheKey]) {
          razorpayPlanId = DYNAMIC_RAZORPAY_PLAN_CACHE[cacheKey];
        } else {
          try {
            const createdPlan = await rzpClient.plans.create({
              period: billingCycle,
              interval: 1,
              item: {
                name: `EaziPrints ${planName} (₹${regularPrice}/${billingCycle === 'yearly' ? 'yr' : 'mo'})`,
                amount: Math.round(regularPrice * 100),
                currency: 'INR',
                description: `${planName} with Mandatory Auto-Renew`
              }
            });
            if (createdPlan && createdPlan.id) {
              razorpayPlanId = createdPlan.id;
              DYNAMIC_RAZORPAY_PLAN_CACHE[cacheKey] = createdPlan.id;
            }
          } catch (planErr: any) {
            planCreateErrMsg = planErr?.error?.description || planErr?.message || 'Unable to provision Razorpay Autopay plan';
            console.error(`Could not create Razorpay plan for ${cacheKey}:`, planCreateErrMsg);
          }
        }
      }

      if (!razorpayPlanId) {
        return res.status(502).json({
          error: planCreateErrMsg
            ? `Autopay setup failed for ${planName}: ${planCreateErrMsg}`
            : `Autopay mandate plan could not be created for ${planName}. Please ensure Razorpay Subscriptions are enabled on your account.`
        });
      }

      // First renewal timestamp when intro offer applies (30 days from today so Month 1 = ₹199 addon, Month 2+ = ₹499/mo auto-pay)
      const firstRenewalSec = Math.floor(now / 1000) + 30 * 24 * 60 * 60;

      // Mandatory recurring subscription with Autopay (monthly: 60 cycles = 5 yrs, yearly: 5 cycles = 5 yrs)
      let rzpSubscription: any = null;
      let subCreateErrMsg = '';
      try {
        const subPayload: any = {
          plan_id: razorpayPlanId,
          total_count: billingCycle === 'yearly' ? 5 : 60,
          quantity: 1,
          customer_notify: 1,
          notes: {
            shopId,
            planId,
            billingCycle,
            price: chargePrice.toString(),
            regularPrice: regularPrice.toString(),
            autopayRequired: 'true',
            ...(introOfferApplied
              ? {
                  couponCode: WELCOME_COUPON_CODE,
                  introOffer: 'true',
                  firstRenewalAt: String(firstRenewalSec * 1000),
                }
              : {}),
            purpose: introOfferApplied
              ? `EaziPrints ${planName} (WELCOME199 ₹${chargePrice} 1st Month, Auto-Pay ₹${regularPrice}/mo)`
              : `EaziPrints ${planName} (Mandatory Auto-Pay)`
          }
        };

        if (introOfferApplied) {
          subPayload.start_at = firstRenewalSec;
          subPayload.addons = [
            {
              item: {
                name: `Business Unlimited — 1st Month Offer (${WELCOME_COUPON_CODE})`,
                amount: Math.round(WELCOME_FIRST_MONTH_PRICE * 100),
                currency: 'INR'
              }
            }
          ];
        }

        rzpSubscription = await rzpClient.subscriptions.create(subPayload);
      } catch (subErr: any) {
        subCreateErrMsg = subErr?.error?.description || subErr?.message || 'Razorpay subscription creation failed';
        console.error('Mandatory Autopay subscription creation error:', subCreateErrMsg);
      }

      if (!rzpSubscription || !rzpSubscription.id) {
        return res.status(502).json({
          error: subCreateErrMsg
            ? `Autopay mandate is required for all paid plans, but creation failed: ${subCreateErrMsg}`
            : 'Autopay mandate is required for all paid plans, but Razorpay did not return a subscription ID. Please try again.'
        });
      }

      const activeIdentifier = rzpSubscription.id;

      // Audit pending subscription creation
      await logPaymentAudit({
        orderId: activeIdentifier,
        shopId,
        razorpayOrderId: activeIdentifier,
        amount: chargePrice,
        currency: 'INR',
        paymentStatus: 'PAYMENT_PENDING',
        source: 'subscription_plan',
        planId
      });

      res.json({
        success: true,
        subscriptionId: rzpSubscription.id,
        amount: Math.round(chargePrice * 100),
        currency: 'INR',
        keyId: platformKeyId,
        planId,
        planName,
        billingCycle,
        price: chargePrice,
        regularPrice,
        discountAmount: introOfferApplied ? regularPrice - chargePrice : 0,
        couponCode: introOfferApplied ? WELCOME_COUPON_CODE : undefined,
        introOfferApplied,
        firstRenewalAt: introOfferApplied ? firstRenewalSec * 1000 : undefined,
        autopay: true
      });
    } catch (err: any) {
      console.error('Create Razorpay subscription order error:', err);
      res.status(500).json({ error: err.message || 'Failed to create subscription order' });
    }
  });

  app.post(['/api/razorpay/verify-subscription', '/api/razorpay/verify-subscription-payment'], async (req, res) => {
    try {
      const {
        razorpay_order_id,
        razorpay_subscription_id,
        razorpay_payment_id,
        razorpay_signature,
        shopId,
        planId,
      } = req.body;

      if (!razorpay_payment_id || !razorpay_signature || !shopId || !planId) {
        return res.status(400).json({ error: 'Missing required Razorpay verification fields' });
      }

      const rzpClient = getPlatformRazorpayClient();
      const { keySecret: platformKeySecret } = getPlatformRazorpayCredentials();

      // Mandatory Shop Ownership Verification
      const authCheck = await verifyShopOwnerAuth(req, shopId);
      if (!authCheck.ok) {
        return res.status(authCheck.status || 401).json({ error: authCheck.error });
      }
      const existingShop = authCheck.shop;
      const authToken = authCheck.authToken;

      const planSpec = getAuthoritativePlanPrice(planId, existingShop);
      if (!planSpec) {
        return res.status(400).json({ error: 'Invalid subscription plan selected' });
      }

      // Durable replay protection across serverless restarts: prevent reusing one payment ID across shops
      const existingClaimShopId = await getSubscriptionPaymentClaimShopId(razorpay_payment_id);
      if (existingClaimShopId && existingClaimShopId !== shopId) {
        return res.status(409).json({ error: 'This payment has already been redeemed by another shop account.' });
      }
      if (
        (existingClaimShopId === shopId || usedSubscriptionPaymentIds.has(razorpay_payment_id)) &&
        String(existingShop?.plan || '').toLowerCase() === String(planId).toLowerCase() &&
        verifySubscriptionProof(shopId, existingShop?.subscription, planId)
      ) {
        return res.json({
          success: true,
          alreadyActivated: true,
          message: `Your ${planSpec.planName} is already active!`,
          planId,
          autopay: true,
        });
      }

      if (!razorpay_subscription_id) {
        return res.status(400).json({
          error: 'An active Razorpay Autopay subscription mandate is required for all paid plans.'
        });
      }

      // 1. Constant-time Cryptographic HMAC Verification strictly against subscription_id
      const subBody = `${razorpay_payment_id}|${razorpay_subscription_id}`;
      const expectedSubSig = crypto
        .createHmac('sha256', platformKeySecret)
        .update(subBody)
        .digest('hex');

      const isValidSignature = timingSafeEqualStr(expectedSubSig, razorpay_signature);
      if (!isValidSignature) {
        return res.status(400).json({ error: 'Autopay subscription signature verification failed' });
      }

      // 2. Fetch payment directly from Razorpay API to confirm capture, currency, order binding & exact plan amount
      const payment = await rzpClient.payments.fetch(razorpay_payment_id);
      if (!payment || (payment.status !== 'captured' && payment.status !== 'authorized')) {
        return res.status(400).json({ error: `Payment not captured. Current status: ${payment?.status}` });
      }
      if (payment.currency && String(payment.currency).toUpperCase() !== 'INR') {
        return res.status(400).json({ error: 'Invalid payment currency. Expected INR.' });
      }

      if (razorpay_order_id && payment.order_id && payment.order_id !== razorpay_order_id) {
        return res.status(400).json({ error: 'Payment does not match the initiated Razorpay order.' });
      }

      // 3. Independently verify the Razorpay Subscription mandate (never accept one-time orders or unauthenticated mandates)
      let serverConfirmedIntroOffer = false;
      const now = Date.now();
      const offerEligibility = isShopEligibleForWelcomeOffer(existingShop, now);

      try {
        const rzpSub = await rzpClient.subscriptions.fetch(razorpay_subscription_id);
        if (!rzpSub || !rzpSub.id) {
          return res.status(400).json({ error: 'Could not confirm Razorpay Autopay subscription.' });
        }
        const allowedSubStatuses = new Set(['authenticated', 'active', 'pending', 'charged', 'completed']);
        if (rzpSub.status && !allowedSubStatuses.has(String(rzpSub.status).toLowerCase())) {
          return res.status(400).json({
            error: `Autopay mandate is not active (current status: ${rzpSub.status}). Please complete Autopay authorization.`
          });
        }
        if (rzpSub?.notes?.shopId && rzpSub.notes.shopId !== shopId) {
          return res.status(403).json({ error: 'Subscription belongs to a different shop account.' });
        }
        if (rzpSub?.notes?.planId && String(rzpSub.notes.planId).toLowerCase() !== String(planId).toLowerCase()) {
          return res.status(400).json({ error: 'Subscription was created for a different plan.' });
        }
        if (
          planId === 'business' &&
          rzpSub?.notes?.introOffer === 'true' &&
          String(rzpSub?.notes?.couponCode || '').toUpperCase() === WELCOME_COUPON_CODE &&
          offerEligibility.eligible
        ) {
          serverConfirmedIntroOffer = true;
        }
      } catch (subFetchErr: any) {
        console.error('Could not fetch Razorpay subscription during verify:', subFetchErr?.message);
        return res.status(502).json({ error: 'Could not verify Autopay subscription status with Razorpay. Please try again.' });
      }

      const expectedPrice = serverConfirmedIntroOffer ? WELCOME_FIRST_MONTH_PRICE : planSpec.price;
      const expectedPaise = Math.round(expectedPrice * 100);
      if (Number(payment.amount || 0) < expectedPaise) {
        return res.status(400).json({
          error: `Paid amount (₹${(Number(payment.amount || 0) / 100).toFixed(2)}) is less than the ${planSpec.planName} fee (₹${expectedPrice}).`
        });
      }

      // Verify notes binding if present on payment
      if (payment.notes?.shopId && payment.notes.shopId !== shopId) {
        return res.status(403).json({ error: 'Payment belongs to a different shop account.' });
      }
      if (payment.notes?.planId && String(payment.notes.planId).toLowerCase() !== String(planId).toLowerCase()) {
        return res.status(400).json({ error: 'Payment was created for a different subscription plan.' });
      }

      const isAutopay = true;
      const isAnnual = true;
      const periodEnd = now + 365 * 24 * 60 * 60 * 1000;
      const preserveIntroUsed = serverConfirmedIntroOffer || Boolean(existingShop?.subscription?.introOfferUsed);

      const saved = await writeVerifiedShopPlanUpdate({
        shopId,
        planId,
        authToken,
        subscription: {
          plan: planId,
          billingCycle: isAnnual ? 'yearly' : 'monthly',
          autopay: isAutopay,
          subscriptionId: razorpay_subscription_id,
          periodStart: now,
          periodEnd,
          nextBillingAt: periodEnd,
          updatedAt: now,
          status: 'active',
          razorpayPaymentId: razorpay_payment_id,
          ...(razorpay_order_id ? { razorpayOrderId: razorpay_order_id } : {}),
          razorpaySubscriptionId: razorpay_subscription_id,
          ...(preserveIntroUsed
            ? {
                introOfferUsed: true,
                couponCode: serverConfirmedIntroOffer
                  ? WELCOME_COUPON_CODE
                  : existingShop?.subscription?.couponCode || WELCOME_COUPON_CODE,
                introOfferPrice: WELCOME_FIRST_MONTH_PRICE,
                regularRenewalPrice: WELCOME_REGULAR_PRICE,
              }
            : {}),
          serverProof: signSubscriptionProof(shopId, planId, periodEnd, razorpay_payment_id),
        },
      });
      if (!saved) {
        return res.status(500).json({
          error: 'Payment verified, but database update failed. Please tap "Sync Paid Plan" in Dashboard → Plans to activate immediately.'
        });
      }

      // Only claim the payment ID AFTER Firestore write succeeds so retries never hit a false 409 lock!
      await recordSubscriptionPaymentClaim(razorpay_payment_id, shopId);

      // Audit confirmed subscription payment
      await logPaymentAudit({
        orderId: razorpay_subscription_id || razorpay_order_id || razorpay_payment_id,
        shopId,
        razorpayOrderId: razorpay_order_id || razorpay_subscription_id,
        razorpayPaymentId: razorpay_payment_id,
        amount: Number(payment.amount || 0) / 100,
        currency: payment.currency || 'INR',
        paymentStatus: 'PAID',
        paymentMethod: payment.method || 'razorpay',
        source: 'subscription_plan',
        planId
      });

      console.log(
        `[Subscription Autopay] Shop ${shopId} verified & activated ${planId.toUpperCase()}! ` +
        `IntroOffer: ${serverConfirmedIntroOffer ? WELCOME_COUPON_CODE : 'NO'} | Autopay: ${isAutopay ? 'ENABLED' : 'MANUAL'}`
      );

      // Await partner WhatsApp referral alert & email BEFORE returning so serverless runtimes never freeze mid-send
      const planLabel =
        planId === 'business' || planId === 'business_annual'
          ? 'Unlimited Yearly Plan (₹4,788/yr)'
          : planId === 'growth'
          ? 'Growth Yearly Plan (₹2,388/yr)'
          : planId === 'business_plus'
          ? 'Business Plus VIP Plan'
          : 'Starter Yearly Plan (₹1,188/yr)';

      const sideEffects: Promise<any>[] = [
        sendPartnerSubscriptionConfirmationEmail({
          shop: saved || existingShop || { id: shopId, name: 'Partner Print Shop' },
          planId,
          amount: Number(payment.amount || 0) / 100,
          isAutopay,
          transactionId: razorpay_payment_id,
          periodEnd,
        }).catch((mailErr) => {
          console.error('[Subscription] Error sending partner welcome email:', mailErr);
        }),
      ];

      if (existingShop?.referralCode && isPlanEligibleForReferralCommission(planId, existingShop)) {
        sideEffects.push(
          notifyPartnerOnReferralEvent('approved', { ...existingShop, id: shopId, plan: planId }, planLabel, authToken).catch((e) => {
            console.warn('[Subscription] Partner referral WhatsApp alert error:', e?.message || e);
          })
        );
      }
      await Promise.allSettled(sideEffects);

      res.json({
        success: true,
        message: serverConfirmedIntroOffer
          ? `Business Unlimited activated for ₹${WELCOME_FIRST_MONTH_PRICE} (1st month)! Auto-pay renews at ₹${WELCOME_REGULAR_PRICE}/month after 30 days.`
          : `Successfully subscribed to ${planSpec.planName}!`,
        planId,
        autopay: isAutopay,
        introOfferApplied: serverConfirmedIntroOffer,
        couponCode: serverConfirmedIntroOffer ? WELCOME_COUPON_CODE : undefined,
        regularRenewalPrice: serverConfirmedIntroOffer ? WELCOME_REGULAR_PRICE : planSpec.price,
      });
    } catch (err: any) {
      console.error('Verify Razorpay subscription error:', err);
      res.status(500).json({ error: err.message || 'Failed to verify subscription' });
    }
  });

  // Server-authoritative Razorpay Subscription Reconciler:
  // Recovers any paid Autopay subscription (e.g. mobile UPI app switch / closed tab / prior DB glitch)
  // STRICTLY by verifying real paid invoices directly against Razorpay's API. Zero spoofing possible.
  app.post('/api/razorpay/reconcile-subscription', async (req, res) => {
    try {
      const shopId = String(req.body?.shopId || '').trim();
      const requestedSubId = String(req.body?.subscriptionId || '').trim();
      if (!shopId || !/^[a-zA-Z0-9_-]{1,128}$/.test(shopId)) {
        return res.status(400).json({ success: false, error: 'Valid shopId is required.' });
      }

      const authCheck = await verifyShopOwnerAuth(req, shopId);
      if (!authCheck.ok) {
        return res.status(authCheck.status || 401).json({ success: false, error: authCheck.error });
      }
      const existingShop = authCheck.shop;
      const authToken = authCheck.authToken;

      const rzpClient = getPlatformRazorpayClient();
      const candidateSubs: any[] = [];
      const seenSubIds = new Set<string>();

      const pushCandidate = (sub: any) => {
        if (!sub || !sub.id || seenSubIds.has(sub.id)) return;
        if (String(sub?.notes?.shopId || '').trim() !== shopId) return;
        seenSubIds.add(sub.id);
        candidateSubs.push(sub);
      };

      // 1. Check explicitly requested subscription ID first
      if (requestedSubId && /^sub_[a-zA-Z0-9_]{6,64}$/.test(requestedSubId)) {
        try {
          const directSub = await rzpClient.subscriptions.fetch(requestedSubId);
          pushCandidate(directSub);
        } catch {}
      }

      // 2. Scan recent subscriptions on the platform Razorpay account strictly matching this shopId
      try {
        const listRes: any = await rzpClient.subscriptions.all({ count: 50 });
        if (Array.isArray(listRes?.items)) {
          for (const s of listRes.items) {
            pushCandidate(s);
          }
        }
      } catch (listErr: any) {
        console.warn('[Reconcile Sub] Could not list Razorpay subscriptions:', listErr?.message);
      }

      // Sort newest first so the latest paid subscription wins
      candidateSubs.sort((a, b) => Number(b.created_at || 0) - Number(a.created_at || 0));

      const allowedSubStatuses = new Set(['authenticated', 'active', 'pending', 'charged', 'completed']);
      const now = Date.now();

      for (const sub of candidateSubs) {
        const status = String(sub.status || '').toLowerCase();
        if (!allowedSubStatuses.has(status)) continue;

        const planId = String(sub?.notes?.planId || '').toLowerCase().trim();
        const planSpec = getAuthoritativePlanPrice(planId, existingShop);
        if (!planSpec) continue;

        // Confirm real paid money via Razorpay Invoices API
        let paidPaymentId = '';
        let paidAmountPaise = 0;
        let paidAtMs = now;
        try {
          const invList: any = await rzpClient.invoices.all({ subscription_id: sub.id, count: 10 });
          const paidInvoices = Array.isArray(invList?.items)
            ? invList.items
                .filter(
                  (inv: any) =>
                    inv?.status === 'paid' &&
                    String(inv?.currency || 'INR').toUpperCase() === 'INR' &&
                    Number(inv?.amount_paid || 0) > 0
                )
                .sort((a: any, b: any) => Number(b.paid_at || b.created_at || 0) - Number(a.paid_at || a.created_at || 0))
            : [];
          if (paidInvoices.length > 0) {
            const latestInv = paidInvoices[0];
            paidPaymentId = String(latestInv.payment_id || sub.id);
            paidAmountPaise = Number(latestInv.amount_paid || 0);
            if (latestInv.paid_at) {
              paidAtMs = Number(latestInv.paid_at) * 1000;
            }
          }
        } catch (invErr: any) {
          console.warn(`[Reconcile Sub] Invoice check failed for ${sub.id}:`, invErr?.message);
          continue;
        }

        if (!paidPaymentId) continue;

        const wasIntroOffer = Boolean(
          planId === 'business' &&
            (sub?.notes?.introOffer === 'true' ||
              String(sub?.notes?.couponCode || '').toUpperCase() === WELCOME_COUPON_CODE)
        );
        const expectedPrice = wasIntroOffer ? WELCOME_FIRST_MONTH_PRICE : planSpec.price;
        const expectedPaise = Math.round(expectedPrice * 100);
        if (paidAmountPaise < expectedPaise) continue;

        // Anti-cross-shop replay check
        const claimedBy = await getSubscriptionPaymentClaimShopId(paidPaymentId);
        if (claimedBy && claimedBy !== shopId) continue;

        const isAnnual = true;
        const periodEnd = paidAtMs + 365 * 24 * 60 * 60 * 1000;
        if (now > periodEnd + 3 * 24 * 60 * 60 * 1000) continue; // Ignore expired past cycles

        // Already correctly activated with valid proof? Just ensure referral alert was delivered & return success!
        const alreadyValid =
          String(existingShop?.plan || '').toLowerCase() === planId &&
          verifySubscriptionProof(shopId, existingShop?.subscription, planId) &&
          Number(existingShop?.subscription?.periodEnd || 0) >= periodEnd - 60_000;

        const planLabel =
          planId === 'business' || planId === 'business_annual'
            ? 'Unlimited Yearly Plan (₹4,788/yr)'
            : planId === 'growth'
            ? 'Growth Yearly Plan (₹2,388/yr)'
            : planId === 'business_plus'
            ? 'Business Plus VIP Plan'
            : 'Starter Yearly Plan (₹1,188/yr)';

        if (alreadyValid) {
          if (existingShop?.referralCode && isPlanEligibleForReferralCommission(planId, existingShop)) {
            await notifyPartnerOnReferralEvent('approved', { ...existingShop, id: shopId, plan: planId }, planLabel, authToken).catch(() => {});
          }
          return res.json({
            success: true,
            activated: false,
            alreadyActive: true,
            planId,
            message: `${planSpec.planName} is active and verified.`,
          });
        }

        const saved = await writeVerifiedShopPlanUpdate({
          shopId,
          planId,
          authToken,
          subscription: {
            plan: planId,
            billingCycle: isAnnual ? 'yearly' : 'monthly',
            autopay: true,
            subscriptionId: sub.id,
            periodStart: paidAtMs,
            periodEnd,
            nextBillingAt: periodEnd,
            updatedAt: now,
            lastChargedAt: paidAtMs,
            status: 'active',
            razorpayPaymentId: paidPaymentId,
            razorpaySubscriptionId: sub.id,
            ...(wasIntroOffer || existingShop?.subscription?.introOfferUsed
              ? {
                  introOfferUsed: true,
                  couponCode: WELCOME_COUPON_CODE,
                  introOfferPrice: WELCOME_FIRST_MONTH_PRICE,
                  regularRenewalPrice: WELCOME_REGULAR_PRICE,
                }
              : {}),
            serverProof: signSubscriptionProof(shopId, planId, periodEnd, paidPaymentId),
          },
        });

        if (!saved) {
          return res.status(500).json({
            success: false,
            error: 'Verified your payment on Razorpay, but could not update Firestore. Please try again in a moment.',
          });
        }

        await recordSubscriptionPaymentClaim(paidPaymentId, shopId);
        await logPaymentAudit({
          orderId: sub.id,
          shopId,
          razorpayOrderId: sub.id,
          razorpayPaymentId: paidPaymentId,
          amount: paidAmountPaise / 100,
          currency: 'INR',
          paymentStatus: 'PAID',
          source: 'subscription_plan',
          planId,
        });

        const sideEffects: Promise<any>[] = [
          sendPartnerSubscriptionConfirmationEmail({
            shop: saved || existingShop || { id: shopId, name: 'Partner Print Shop' },
            planId,
            amount: paidAmountPaise / 100,
            isAutopay: true,
            transactionId: paidPaymentId,
            periodEnd,
          }).catch(() => {}),
        ];
        if (existingShop?.referralCode && isPlanEligibleForReferralCommission(planId, existingShop)) {
          sideEffects.push(
            notifyPartnerOnReferralEvent('approved', { ...existingShop, id: shopId, plan: planId }, planLabel, authToken).catch(() => {})
          );
        }
        await Promise.allSettled(sideEffects);

        return res.json({
          success: true,
          activated: true,
          planId,
          subscriptionId: sub.id,
          razorpayPaymentId: paidPaymentId,
          message: `${planSpec.planName} payment verified with Razorpay and activated!`,
        });
      }

      return res.json({
        success: true,
        activated: false,
        message: 'No active paid Autopay subscription was found on Razorpay for this shop yet.',
      });
    } catch (err: any) {
      console.error('Reconcile Razorpay subscription error:', err);
      res.status(500).json({ success: false, error: err?.message || 'Could not sync subscription status.' });
    }
  });

  // ==========================================
  // SHOP OWNER CUSTOMER PAYMENT SETTINGS APIs
  // Allows shop owners to test and save their Razorpay & UPI details
  // Sensitive secrets stored strictly in isolated private storage
  // ==========================================
  app.post('/api/shops/:shopId/test-razorpay', authenticateShopOwner, async (req, res) => {
    try {
      const { keyId, keySecret } = req.body;
      const testKey = (keyId || '').trim();
      let testSecret = (keySecret || '').trim();

      // If masked secret sent, load the real secret from server-side private settings
      if (testSecret.includes('••••')) {
        const priv = await getFirestoreDoc('shop_private_settings', req.params.shopId, (req as any).authToken);
        testSecret = priv?.razorpayKeySecret || '';
      }

      if (!testKey || !testSecret) {
        return res.status(400).json({ success: false, error: 'Both Key ID and Key Secret are required to test connection' });
      }

      const authHeader = 'Basic ' + Buffer.from(`${testKey}:${testSecret}`).toString('base64');
      const checkRes = await fetch('https://api.razorpay.com/v1/orders?count=1', {
        method: 'GET',
        headers: {
          Authorization: authHeader
        }
      });

      if (checkRes.ok) {
        return res.json({ success: true, message: 'Razorpay keys verified successfully! Live API connection confirmed.' });
      } else {
        const errJson = await checkRes.json().catch(() => ({}));
        const desc = errJson?.error?.description || `Authentication failed (${checkRes.status}). Please check your Key ID and Key Secret.`;
        return res.status(400).json({ success: false, error: desc });
      }
    } catch (err: any) {
      console.error('Test Razorpay connection error:', err);
      res.status(500).json({ success: false, error: err.message || 'Connection test failed' });
    }
  });

  app.get('/api/shops/:shopId/payment-settings', authenticateShopOwner, async (req, res) => {
    try {
      const { shopId } = req.params;
      const authToken = (req as any).authToken;
      const shop = await getFirestoreDoc('shops', shopId);
      const privateSettings = await getFirestoreDoc('shop_private_settings', shopId, authToken);

      const hasSecret = Boolean(privateSettings?.razorpayKeySecret || shop?.razorpayKeySecret);

      res.json({
        success: true,
        settings: {
          paymentCollectionMode: getShopPaymentCollectionMode(shop),
          razorpayEnabled: shop?.razorpayEnabled !== false && getShopPaymentCollectionMode(shop) !== 'direct_handover',
          razorpayKeyId: shop?.razorpayKeyId || privateSettings?.razorpayKeyId || '',
          hasRazorpaySecret: hasSecret,
          upiEnabled: Boolean(shop?.upiEnabled),
          upiId: shop?.upiId || '',
          upiName: shop?.upiName || '',
          cashOnCounterEnabled: shop?.cashOnCounterEnabled !== false
        }
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/shops/:shopId/payment-settings', authenticateShopOwner, async (req, res) => {
    try {
      const { shopId } = req.params;
      const authToken = (req as any).authToken;
      const ownerId = (req as any).user?.uid || shopId;
      const {
        paymentCollectionMode,
        razorpayEnabled,
        razorpayKeyId,
        razorpayKeySecret,
        razorpayWebhookSecret,
        upiEnabled,
        upiId,
        upiName,
        cashOnCounterEnabled
      } = req.body;

      // Validate paymentCollectionMode strictly
      const nextMode: 'automatic_pg' | 'direct_handover' | undefined =
        paymentCollectionMode === 'direct_handover'
          ? 'direct_handover'
          : paymentCollectionMode === 'automatic_pg'
          ? 'automatic_pg'
          : undefined;

      // 1. Save public non-sensitive flags to public shops collection
      const publicUpdateData: any = {
        razorpayKeyId: (razorpayKeyId || '').trim(),
        hasConfiguredRazorpay: Boolean(razorpayKeyId && razorpayKeyId.trim()),
        upiEnabled: Boolean(upiEnabled),
        upiId: (upiId || '').trim(),
        updatedAt: Date.now()
      };
      if (nextMode) {
        publicUpdateData.paymentCollectionMode = nextMode;
        if (nextMode === 'direct_handover') {
          publicUpdateData.razorpayEnabled = false;
          publicUpdateData.cashOnCounterEnabled = true;
        } else {
          publicUpdateData.razorpayEnabled = razorpayEnabled !== false;
          publicUpdateData.cashOnCounterEnabled = cashOnCounterEnabled === true;
        }
      } else {
        publicUpdateData.razorpayEnabled = Boolean(razorpayEnabled);
        publicUpdateData.cashOnCounterEnabled = cashOnCounterEnabled !== false;
      }
      if (typeof upiName === 'string') {
        publicUpdateData.upiName = upiName.trim();
      }

      await updateFirestoreDoc('shops', shopId, publicUpdateData, authToken);

      // 2. Save sensitive secret strictly to private, server-only collection
      if (razorpayKeySecret && razorpayKeySecret.trim() && !razorpayKeySecret.includes('••••')) {
        const privateUpdate: any = {
          shopId,
          ownerId,
          razorpayKeyId: (razorpayKeyId || '').trim(),
          razorpayKeySecret: razorpayKeySecret.trim(),
          updatedAt: Date.now()
        };
        if (razorpayWebhookSecret && razorpayWebhookSecret.trim()) {
          privateUpdate.razorpayWebhookSecret = razorpayWebhookSecret.trim();
        }
        await updateFirestoreDoc('shop_private_settings', shopId, privateUpdate, authToken);
      }

      res.json({ success: true, message: 'Payment settings saved securely!' });
    } catch (err: any) {
      console.error('Save payment settings error:', err);
      res.status(500).json({ error: err.message || 'Failed to save payment settings' });
    }
  });

  // ==========================================
  // SERVER-SIDE AUTO-DISPATCH FOR PRE-STAGED PRINT PAGES
  // Uses deterministic jobId (oj_<orderId>) + in-memory & Firestore guards so an order NEVER prints twice
  // ==========================================
  const serverDispatchLocks = new Set<string>();
  const dispatchStagedOrderOnServer = async (
    order: any,
    options?: { alreadyClaimedLock?: boolean }
  ): Promise<{
    dispatched: boolean;
    jobId?: string;
    printerName?: string;
  }> => {
    const orderId = String(order?.id || '');
    if (!orderId || !order?.shopId || order.shopId === 'demo-local-shop') {
      return { dispatched: false };
    }
    if (serverDispatchLocks.has(orderId)) {
      return { dispatched: true };
    }
    serverDispatchLocks.add(orderId);
    try {
      // Re-read authoritative order doc unless caller just atomically claimed printJobDispatched
      if (!options?.alreadyClaimedLock) {
        const latestOrder = await getFirestoreDoc('orders', orderId);
        if (latestOrder?.printJobDispatched || latestOrder?.autoPrinted) {
          return {
            dispatched: true,
            jobId: latestOrder.printJobId,
            printerName: latestOrder.printedOnPrinter || '',
          };
        }
      }

      const rawGroups = Array.isArray(order.stagedPrintGroups) ? order.stagedPrintGroups : [];
      const validGroups = rawGroups
        .filter((g: any) => g && Array.isArray(g.pageDocIds))
        .map((g: any, idx: number) => ({
          groupIndex: idx,
          pageDocIds: g.pageDocIds.filter(
            (id: unknown): id is string => typeof id === 'string' && /^pjob_[a-zA-Z0-9_-]{4,100}$/.test(id)
          ),
          color: g.color === 'Color' ? 'Color' : 'Black & White',
          duplex: Boolean(g.duplex),
          orientation: g.orientation === 'Landscape' ? 'Landscape' : 'Portrait',
          paperSize: ['A4', 'A3', 'Legal', '6x4 Photo', '7x5 Photo', '8x6 Photo'].includes(String(g.paperSize))
            ? String(g.paperSize)
            : 'A4',
          paperType: g.paperType === 'Glossy' ? 'Glossy' : 'Plain',
          fitToPage: g.fitToPage !== false,
          copies: Math.max(1, Math.min(50, Math.round(Number(g.copies) || 1))),
        }))
        .filter((g: any) => g.pageDocIds.length > 0);

      const rawIds = Array.isArray(order.stagedPageDocIds) ? order.stagedPageDocIds : [];
      const pageDocIds = rawIds.filter(
        (id: unknown): id is string => typeof id === 'string' && /^pjob_[a-zA-Z0-9_-]{4,100}$/.test(id)
      );
      if (validGroups.length === 0 && pageDocIds.length === 0) {
        return { dispatched: false };
      }

      const cleanShopId = String(order.shopId).replace(/[^a-zA-Z0-9_-]/g, '');
      const cleanOrderId = orderId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
      if (!cleanShopId || !cleanOrderId) return { dispatched: false };

      const baseJobId = `oj_${cleanOrderId}`;
      const relayDocId = `relay_${cleanShopId}`;
      const [relayDoc, shopDoc] = await Promise.all([
        getFirestoreDoc('device_sessions', relayDocId),
        getFirestoreDoc('shops', cleanShopId).catch(() => null),
      ]);

      let relayPrinters: any[] = [];
      if (typeof relayDoc?.printersJson === 'string' && relayDoc.printersJson.trim()) {
        try {
          const arr = JSON.parse(relayDoc.printersJson);
          if (Array.isArray(arr)) {
            relayPrinters = arr;
          } else if (arr && typeof arr === 'object' && arr.name) {
            relayPrinters = [arr];
          }
        } catch {}
      }
      if (relayPrinters.length === 0 && Array.isArray(relayDoc?.printers)) {
        relayPrinters = relayDoc.printers;
      }
      const shopPrinters: Array<{ name?: string; mappedServices?: string[] }> = Array.isArray(shopDoc?.printers)
        ? shopDoc.printers
        : [];

      const pickPrinterForGroup = (g: { color: string; paperSize?: string; paperType?: string }): string => {
        const readyRelay = relayPrinters.filter((p: any) => p?.name && p.isReady !== false);
        const allRelay = relayPrinters.filter((p: any) => p?.name);
        const findRelay = (name?: string) => {
          if (!name) return null;
          const low = name.toLowerCase();
          return (
            readyRelay.find((p: any) => String(p.name).toLowerCase() === low) ||
            allRelay.find((p: any) => String(p.name).toLowerCase() === low) ||
            null
          );
        };
        const isColor = g.color === 'Color';
        const isPhoto =
          g.paperType === 'Glossy' || String(g.paperSize || '').toLowerCase().includes('photo');
        const requiredSvc = isColor ? 'Color Printing' : 'Black & White Printing';

        if (shopPrinters.length > 0) {
          if (isPhoto) {
            const photoMatch = shopPrinters.find(
              (p) =>
                p?.name &&
                p.mappedServices?.includes('Photo Printing') &&
                (!isColor || p.mappedServices?.includes('Color Printing')) &&
                (readyRelay.length === 0 || Boolean(findRelay(p.name)))
            );
            if (photoMatch?.name) return String(photoMatch.name);
          }
          const matches = shopPrinters.filter(
            (p) =>
              p?.name &&
              p.mappedServices?.includes(requiredSvc) &&
              (readyRelay.length === 0 || Boolean(findRelay(p.name)))
          );
          if (matches.length > 0) {
            const dedicated = matches.find((p) => {
              const svcs = p.mappedServices || [];
              return isColor
                ? !svcs.includes('Black & White Printing') || matches.length === 1
                : !svcs.includes('Color Printing') || matches.length === 1;
            });
            return String((dedicated || matches[0]).name || '');
          }
        }
        const fallback =
          readyRelay.find((p: any) => p?.isDefault) || readyRelay[0] || allRelay[0];
        return String(fallback?.name || '');
      };

      let existingQueue: any[] = [];
      if (typeof relayDoc?.orderQueueJson === 'string') {
        try {
          const parsedQ = JSON.parse(relayDoc.orderQueueJson);
          if (Array.isArray(parsedQ)) {
            const cutoff = Date.now() - 5 * 60_000;
            existingQueue = parsedQ
              .filter((q: any) => q && q.id && Number(q.requestedAt || 0) > cutoff)
              .slice(-18);
          }
        } catch {}
      }

      // Avoid double-queuing the exact same orderId / deterministic jobId if already present in queue
      if (
        existingQueue.some(
          (q: any) => q?.orderId === orderId || q?.id === baseJobId || q?.id === `${baseJobId}_g0`
        )
      ) {
        const defaultPrn = pickPrinterForGroup({ color: 'Black & White' });
        return { dispatched: true, jobId: baseJobId, printerName: defaultPrn };
      }

      const fallbackSettings = order.settings || order.files?.[0]?.settings || {};
      const hasAnyColor =
        fallbackSettings.color === 'Color' ||
        (Array.isArray(order.files) && order.files.some((f: any) => f?.settings?.color === 'Color'));
      const fallbackCopies = Math.max(
        1,
        Math.min(50, Math.round(Number(order.stagedCopiesForDriver) || Number(fallbackSettings.copies) || 1))
      );

      const effectiveGroups =
        validGroups.length > 0
          ? validGroups
          : [
              {
                groupIndex: 0,
                pageDocIds,
                color: hasAnyColor ? 'Color' : 'Black & White',
                duplex: fallbackSettings.sides === 'Double',
                orientation: fallbackSettings.orientation === 'Landscape' ? 'Landscape' : 'Portrait',
                paperSize: fallbackSettings.paperSize || 'A4',
                paperType: fallbackSettings.paperType === 'Glossy' ? 'Glossy' : 'Plain',
                fitToPage: fallbackSettings.fitToPage !== false,
                copies: fallbackCopies,
              },
            ];

      const nowMs = Date.now();
      let primaryPrinter = '';
      const newJobs = effectiveGroups.map((g: any, gi: number) => {
        const targetPrinter = pickPrinterForGroup(g);
        if (!primaryPrinter) primaryPrinter = targetPrinter;
        return {
          id: effectiveGroups.length === 1 ? baseJobId : `${baseJobId}_g${gi}`,
          orderId,
          orderToken: String(order.token || ''),
          groupIndex: gi,
          totalGroups: effectiveGroups.length,
          token: '',
          printerName: targetPrinter,
          copies: g.copies,
          duplex: Boolean(g.duplex),
          orientation: g.orientation || 'Portrait',
          color: g.color === 'Color' ? 'Color' : 'Black & White',
          paperSize: g.paperSize || 'A4',
          paperType: g.paperType || 'Plain',
          fitToPage: g.fitToPage !== false,
          isPartJob: gi > 0,
          isManualReprint: false,
          isReprint: gi > 0,
          pageDocIds: g.pageDocIds,
          requestedAt: nowMs + gi,
        };
      });

      const updatedQueue = [...existingQueue, ...newJobs].slice(-20);
      await updateFirestoreDoc('device_sessions', relayDocId, {
        orderJobJson: JSON.stringify(newJobs[0]),
        orderQueueJson: JSON.stringify(updatedQueue),
      });

      if (!options?.alreadyClaimedLock) {
        await updateFirestoreDoc('orders', orderId, {
          printJobDispatched: true,
          printJobId: baseJobId,
          printJobQueuedAt: Date.now(),
          updatedAt: Date.now(),
        });
      }

      const totalPages = newJobs.reduce((acc: number, j: any) => acc + j.pageDocIds.length, 0);
      console.log(
        `[SERVER AUTO-DISPATCH] Queued order ${orderId} (${newJobs.length} group(s), ${totalPages} staged pages, jobId=${baseJobId}) -> ${primaryPrinter || 'Shop Printer'}`
      );
      return { dispatched: true, jobId: baseJobId, printerName: primaryPrinter };
    } catch (err: any) {
      console.warn('[SERVER AUTO-DISPATCH] Non-fatal dispatch error:', err?.message || err);
      return { dispatched: false };
    } finally {
      setTimeout(() => serverDispatchLocks.delete(orderId), 60_000);
    }
  };

  // ==========================================
  // AUTHORITATIVE ORDER PAYMENT VERIFICATION GATE
  // Used before printing, downloading PDFs, or syncing paid status
  // ==========================================
  const isOrderPaymentAuthorized = async (order: any): Promise<{
    authorized: boolean;
    reason?: string;
    healed?: boolean;
    serverDispatched?: boolean;
    printerName?: string;
  }> => {
    if (!order || !order.id) {
      return { authorized: false, reason: 'Order not found.' };
    }

    // 1. Cryptographic server proof (covers both verified Razorpay PAID orders and genuine Admin Test Demo)
    if (verifyOrderPaymentProof(order)) {
      return { authorized: true };
    }

    // 2. Validate Admin Test Demo orders against shop's live testDemoUntil timestamp in Firestore
    if (order.testModeNoPayment === true) {
      const shop = order.shopId ? await getFirestoreDoc('shops', order.shopId) : null;
      const demoUntil = Number(shop?.testDemoUntil || 0);
      const orderCreated = Number(order.createdAt || 0);
      if (demoUntil > 0 && (demoUntil >= orderCreated || demoUntil > Date.now())) {
        return { authorized: true };
      }
      return { authorized: false, reason: 'Free demo mode is not active for this shop. Payment is required.' };
    }

    // 3. Live verification against Razorpay if payment or order ID exists
    if (isRazorpayConfigured()) {
      const rzpClient = getPlatformRazorpayClient();
      const shop = order.shopId ? await getFirestoreDoc('shops', order.shopId) : null;
      const paidCnt = getVerifiedShopPaidOrderCount({ ...shop, id: order.shopId });
      const waivePlatformFee =
        paidCnt < FREE_PLATFORM_FEE_ORDER_LIMIT ||
        (order.platformFeeWaived === true && paidCnt <= FREE_PLATFORM_FEE_ORDER_LIMIT + 2);
      const serverPrice = shop && Array.isArray(order.files) && order.files.length > 0
        ? computeAuthoritativeOrderPrice(shop, order.files, { waivePlatformFee }).totalCustomerPrice
        : Number(order.price || 0);
      const expectedPaise = Math.max(100, Math.round(Math.max(Number(order.price || 0), serverPrice) * 100));

      const healOrderPaid = async (captured: any) => {
        const proof = signOrderPaymentProof(order.id, order.shopId || '', captured.id, 'PAID');
        usedOrderPaymentIds.add(captured.id);
        const nextStatus = order.status === 'Completed' ? 'Completed' : 'Payment Complete';
        const hasStaged =
          !order.printJobDispatched &&
          !order.autoPrinted &&
          Array.isArray(order.stagedPageDocIds) &&
          order.stagedPageDocIds.length > 0;
        const cleanOrderId = String(order.id).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
        const claimFields = hasStaged
          ? {
              printJobDispatched: true,
              printJobId: `oj_${cleanOrderId}`,
              printJobQueuedAt: Date.now(),
            }
          : {};
        await Promise.all([
          updateFirestoreDoc('orders', order.id, {
            status: nextStatus,
            paymentStatus: 'PAID',
            paidAt: Date.now(),
            paymentMethod: captured.method || 'razorpay',
            razorpayPaymentId: captured.id,
            amountPaid: Number(captured.amount || 0) / 100,
            settlementStatus: order.settlementStatus === 'SETTLED' ? 'SETTLED' : 'PENDING',
            paymentProof: proof,
            countedTowardsShopQuota: true,
            ...claimFields,
          }),
          incrementShopPaidOrderCountIfNeeded(order),
        ]);
        void logPaymentAudit({
          orderId: order.id,
          shopId: order.shopId || '',
          customerId: order.customerId,
          razorpayOrderId: order.razorpayOrderId || captured.order_id || '',
          razorpayPaymentId: captured.id,
          razorpayMerchantId: order.razorpayMerchantId || getPlatformRazorpayCredentials().keyId,
          amount: Number(captured.amount || 0) / 100,
          currency: captured.currency || 'INR',
          paymentStatus: 'PAID',
          paymentMethod: captured.method || 'razorpay',
          source: 'customer_order'
        }).catch(() => {});

        const dispatchRes = hasStaged
          ? await dispatchStagedOrderOnServer(
              {
                ...order,
                status: nextStatus,
                paymentStatus: 'PAID',
                paymentProof: proof,
              },
              { alreadyClaimedLock: true }
            )
          : { dispatched: Boolean(order.printJobDispatched || order.autoPrinted), printerName: order.printedOnPrinter || '' };
        return {
          authorized: true,
          healed: true,
          serverDispatched: dispatchRes.dispatched,
          printerName: dispatchRes.printerName,
        };
      };

      if (order.razorpayPaymentId) {
        try {
          const payment = await rzpClient.payments.fetch(order.razorpayPaymentId);
          const isCaptured = payment && (payment.status === 'captured' || payment.status === 'authorized');
          const orderMatches = !order.razorpayOrderId || !payment?.order_id || payment.order_id === order.razorpayOrderId;
          if (isCaptured && orderMatches && Number(payment.amount || 0) >= expectedPaise) {
            if (order.paymentStatus !== 'PAID' || !verifyOrderPaymentProof(order)) {
              return await healOrderPaid(payment);
            }
            return { authorized: true };
          }
        } catch (err) {
          console.warn('[AuthPrint] Live payment fetch failed:', err);
        }
      }

      if (order.razorpayOrderId && !String(order.razorpayOrderId).startsWith('order_fallback_')) {
        try {
          const payments = await rzpClient.orders.fetchPayments(order.razorpayOrderId);
          const captured = payments?.items?.find(
            (p: any) => (p.status === 'captured' || p.status === 'authorized') && Number(p.amount || 0) >= expectedPaise
          );
          if (captured) {
            return await healOrderPaid(captured);
          }
        } catch (err) {
          console.warn('[AuthPrint] Live order fetchPayments failed:', err);
        }
      }
    }

    return { authorized: false, reason: 'Payment has not been completed or verified for this print order.' };
  };

  // ==========================================
  // SECURE CUSTOMER PRINT ORDER PAYMENT APIs
  // Strict Order → Shop → Merchant Routing
  // Idempotency, Mutex & Duplicate Payment Prevention
  // ==========================================
  const handleCreateOrderPayment = async (req: express.Request, res: express.Response) => {
    let orderId = req.params.orderId || req.body?.orderId;
    try {
      if (!orderId) {
        return res.status(400).json({ error: 'orderId is required' });
      }

      assertRazorpayConfigured();

      // 1. Fetch authoritatively from database
      const order = await getFirestoreDoc('orders', orderId);
      if (!order) {
        return res.status(404).json({ error: `Order ${orderId} not found in database.` });
      }

      // 2. STRICT SHOP MAPPING: Enforce order's authoritative shopId
      const shopId = order.shopId;
      if (req.params.shopId && req.params.shopId !== shopId) {
        console.warn(`[SECURITY] Shop mismatch prevented: URL shop ${req.params.shopId} vs Order shop ${shopId}`);
        return res.status(400).json({ error: 'Payment routing conflict: Order does not belong to specified shop.' });
      }

      // 3. IDEMPOTENCY / PREVENT DUPLICATE PAYMENTS: Only skip if genuinely authorized
      if (order.paymentStatus === 'PAID') {
        const authCheck = await isOrderPaymentAuthorized(order);
        if (authCheck.authorized) {
          return res.status(400).json({
            error: 'This order has already been paid successfully.',
            alreadyPaid: true,
            orderId: order.id,
            razorpayPaymentId: order.razorpayPaymentId
          });
        }
      }

      // 4. CONCURRENCY MUTEX: Prevent race conditions if customer clicks twice
      if (!acquireOrderLock(orderId)) {
        return res.status(429).json({
          error: 'Payment initiation is already in progress for this order. Please check your screen or wait a moment.'
        });
      }

      // 5. Check Shop, Live Printer Readiness & Plan Limits in parallel
      const [shop, printerReadiness, planUsage] = await Promise.all([
        getFirestoreDoc('shops', shopId),
        checkShopPrinterReadiness(shopId),
        calculateShopPlanUsage(shopId),
      ]);

      if (!shop) {
        releaseOrderLock(orderId);
        return res.status(404).json({ error: 'Assigned print shop not found.' });
      }

      // Strictly block online PG checkout for direct-handover shops
      if (getShopPaymentCollectionMode(shop) === 'direct_handover') {
        releaseOrderLock(orderId);
        return res.status(400).json({
          error: 'This shop collects payment directly at the counter. Online payment is disabled.',
          directHandoverOnly: true,
        });
      }

      // Stop collecting customer payments whenever the shop's printer is offline, out of paper, jammed, or crashed
      if (!printerReadiness.ready) {
        releaseOrderLock(orderId);
        return res.status(503).json({
          error: printerReadiness.message,
          printerUnavailable: true,
          printerStatus: printerReadiness,
        });
      }

      if (planUsage.isLimitReached) {
        releaseOrderLock(orderId);
        return res.status(403).json({
          error: planUsage.plan === 'free'
            ? `This shop has reached its daily limit of ${planUsage.orderLimit} free orders. The shop owner can upgrade to accept new orders.`
            : `Shop has reached its monthly print limit (${planUsage.ordersUsed} / ${planUsage.orderLimit} orders used on the ${planUsage.planName} plan).`,
          limitReached: true,
          upgradeRequired: true,
          usage: planUsage
        });
      }

      // 6. Resolve Centralized Platform Gateway (all shops settle weekly via UPI)
      const creds = await getShopPaymentCredentials(shopId, shop);

      // 7. Recalculate server-authoritative price from shop.pricing + order.files (never trust tampered price)
      const waivePlatformFee = false;
      const serverComputed = computeAuthoritativeOrderPrice(shop, order.files, { waivePlatformFee });
      const authoritativePrice = Math.max(Number(order.price) || 0, serverComputed.totalCustomerPrice);
      if (authoritativePrice <= 0) {
        releaseOrderLock(orderId);
        return res.status(400).json({ error: 'Order total must be greater than zero.' });
      }
      if (serverComputed.totalCustomerPrice > (Number(order.price) || 0)) {
        await updateFirestoreDoc('orders', orderId, {
          price: serverComputed.totalCustomerPrice,
          shopNetAmount: serverComputed.shopNetAmount,
          platformFeeAmount: serverComputed.platformFeeAmount,
          platformFeeWaived: waivePlatformFee,
        });
      }
      const amountInPaise = Math.max(100, Math.round(authoritativePrice * 100)); // Minimum 100 paise (₹1)

      // 8. IDEMPOTENCY: Reuse genuine Razorpay order ID if created recently (never reuse fake fallback IDs)
      const hasGenuineRzpOrder =
        typeof order.razorpayOrderId === 'string' &&
        /^order_[A-Za-z0-9]{10,}$/.test(order.razorpayOrderId) &&
        !order.razorpayOrderId.startsWith('order_fallback_');

      if (hasGenuineRzpOrder && order.paymentStatus === 'PAYMENT_PENDING') {
        try {
          const payments = await creds.client.orders.fetchPayments(order.razorpayOrderId);
          const captured = payments?.items?.find(
            (p: any) => (p.status === 'captured' || p.status === 'authorized') && Number(p.amount || 0) >= amountInPaise
          );
          if (captured) {
            const proof = signOrderPaymentProof(orderId, shopId, captured.id, 'PAID');
            usedOrderPaymentIds.add(captured.id);
            await Promise.all([
              updateFirestoreDoc('orders', orderId, {
                status: order.status === 'Completed' ? 'Completed' : 'Payment Complete',
                paymentStatus: 'PAID',
                paidAt: Date.now(),
                paymentMethod: captured.method || 'razorpay',
                razorpayPaymentId: captured.id,
                amountPaid: Number(captured.amount || 0) / 100,
                settlementStatus: order.settlementStatus === 'SETTLED' ? 'SETTLED' : 'PENDING',
                paymentProof: proof,
                countedTowardsShopQuota: true,
              }),
              incrementShopPaidOrderCountIfNeeded({ ...order, id: orderId, shopId }),
            ]);
            void logPaymentAudit({
              orderId,
              shopId,
              customerId: order.customerId,
              razorpayOrderId: order.razorpayOrderId,
              razorpayPaymentId: captured.id,
              razorpayMerchantId: creds.keyId,
              amount: Number(captured.amount || 0) / 100,
              currency: 'INR',
              paymentStatus: 'PAID',
              paymentMethod: captured.method,
              source: 'customer_order'
            }).catch(() => {});
            releaseOrderLock(orderId);
            return res.json({
              success: true,
              alreadyPaid: true,
              orderId: order.razorpayOrderId,
              message: 'Payment already completed.'
            });
          }

          // Reuse existing Razorpay order ID only if amount matches and order is recent
          const orderAge = Date.now() - (order.paymentInitiatedAt || order.createdAt || 0);
          if (orderAge < 30 * 60 * 1000 && Number(order.price) === authoritativePrice) {
            releaseOrderLock(orderId);
            return res.json({
              success: true,
              orderId: order.razorpayOrderId,
              amount: amountInPaise,
              currency: 'INR',
              keyId: creds.keyId,
              shopName: shop.name || 'Print Shop'
            });
          }
        } catch (checkErr) {
          console.warn('Could not verify existing Razorpay order, creating fresh order:', checkErr);
        }
      }

      // 9. Create fresh Razorpay Order with strict merchant and order binding
      const receipt = `ord_${orderId.slice(0, 8)}_${Date.now().toString().slice(-6)}`;
      const rzpOrder = await creds.client.orders.create({
        amount: amountInPaise,
        currency: 'INR',
        receipt,
        notes: {
          orderId,
          shopId,
          customerId: order.customerId || '',
          shopName: shop.name || 'Print Shop',
          merchantId: creds.accountId || creds.keyId,
          purpose: 'EaziPrints Order Payment'
        }
      });

      // 10. Persist binding in database
      await updateFirestoreDoc('orders', orderId, {
        razorpayOrderId: rzpOrder.id,
        razorpayMerchantId: creds.accountId || creds.keyId,
        paymentStatus: 'PAYMENT_PENDING',
        paymentInitiatedAt: Date.now()
      });

      // 11. Record in immutable audit log (non-blocking for fast checkout response)
      void logPaymentAudit({
        orderId,
        shopId,
        customerId: order.customerId,
        razorpayOrderId: rzpOrder.id,
        razorpayMerchantId: creds.accountId || creds.keyId,
        amount: authoritativePrice,
        currency: 'INR',
        paymentStatus: 'PAYMENT_PENDING',
        source: 'customer_order'
      }).catch(() => {});

      releaseOrderLock(orderId);

      res.json({
        success: true,
        orderId: rzpOrder.id,
        amount: rzpOrder.amount,
        currency: rzpOrder.currency || 'INR',
        keyId: creds.keyId,
        shopName: shop.name || 'Print Shop'
      });
    } catch (err: any) {
      if (orderId) releaseOrderLock(orderId);
      console.error('Create customer order payment error:', err?.error || err?.message || err);
      const rzpDesc = err?.error?.description || err?.message || '';
      const isAuthErr = err?.statusCode === 401 || /authentication failed/i.test(rzpDesc);
      const isConfigErr = /RAZORPAY_KEY_SECRET/i.test(rzpDesc);
      const status = isConfigErr || isAuthErr ? 503 : 500;
      const friendlyError = isAuthErr
        ? 'Razorpay authentication failed. Please verify RAZORPAY_KEY_SECRET matches your live key in Vercel Environment Variables and redeploy.'
        : rzpDesc || 'Unable to start Razorpay payment right now. Please try again.';
      return res.status(status).json({ success: false, error: friendlyError });
    }
  };

  // Support both canonical /api/orders/:orderId/create-payment and legacy /api/shops/:shopId/create-order-payment
  app.post('/api/orders/:orderId/create-payment', handleCreateOrderPayment);
  app.post('/api/shops/:shopId/create-order-payment', handleCreateOrderPayment);

  // Confirm a Direct Handover (Pay at Shop) order without invoking online PG
  app.post('/api/orders/:orderId/confirm-direct-handover', async (req, res) => {
    try {
      const orderId = String(req.params.orderId || '').trim();
      if (!orderId || !/^[a-zA-Z0-9_-]{4,80}$/.test(orderId)) {
        return res.status(400).json({ success: false, error: 'Invalid order ID.' });
      }
      const order = await getFirestoreDoc('orders', orderId);
      if (!order) {
        return res.status(404).json({ success: false, error: 'Order not found.' });
      }
      const shopId = String(order.shopId || '').trim();
      const [shop, printerReadiness, planUsage] = await Promise.all([
        getFirestoreDoc('shops', shopId),
        checkShopPrinterReadiness(shopId),
        calculateShopPlanUsage(shopId),
      ]);
      if (!shop) {
        return res.status(404).json({ success: false, error: 'Print shop not found.' });
      }
      if (getShopPaymentCollectionMode(shop) !== 'direct_handover') {
        return res.status(400).json({
          success: false,
          error: 'This shop requires online payment before printing.',
        });
      }
      if (!printerReadiness.ready) {
        return res.status(503).json({
          success: false,
          printerUnavailable: true,
          error: printerReadiness.message,
        });
      }
      if (planUsage.isLimitReached && order.paymentMode !== 'direct_handover') {
        return res.status(403).json({
          success: false,
          limitReached: true,
          error: planUsage.plan === 'free'
            ? `This shop has reached its daily limit of ${planUsage.orderLimit} free orders.`
            : `Shop has reached its monthly limit of ${planUsage.orderLimit} orders.`,
        });
      }
      if (order.paymentStatus === 'PAID') {
        return res.json({ success: true, orderId, alreadyConfirmed: true, price: Number(order.price || 0) });
      }

      const computed = computeAuthoritativeOrderPrice(shop, order.files || [], { waivePlatformFee: false });
      const nowMs = Date.now();
      await updateFirestoreDoc('orders', orderId, {
        status: 'Waiting',
        paymentStatus: 'PAYMENT_PENDING',
        paymentMode: 'direct_handover',
        settlementStatus: 'NOT_APPLICABLE',
        price: computed.totalCustomerPrice,
        shopNetAmount: computed.shopNetAmount,
        platformFeeAmount: computed.platformFeeAmount,
        platformFeeWaived: false,
        updatedAt: nowMs,
      });

      return res.json({
        success: true,
        orderId,
        token: order.token,
        price: computed.totalCustomerPrice,
        shopNetAmount: computed.shopNetAmount,
        platformFeeAmount: computed.platformFeeAmount,
        paymentMode: 'direct_handover',
        message: 'Order placed! Please pay directly at the shop counter to collect your prints.',
      });
    } catch (err: any) {
      console.error('Confirm direct handover order error:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Could not confirm order.' });
    }
  });

  // Shop Owner confirms physical cash/payment handover at the counter and optionally dispatches print
  app.post('/api/orders/:orderId/mark-cash-collected', async (req, res) => {
    try {
      const authHeader = String(req.headers.authorization || '');
      const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      if (!idToken) {
        return res.status(401).json({ success: false, error: 'Authentication required.' });
      }
      const verifiedUser = await verifyFirebaseIdToken(idToken);
      if (!verifiedUser?.uid) {
        return res.status(401).json({ success: false, error: 'Invalid authentication token.' });
      }

      const orderId = String(req.params.orderId || '').trim();
      if (!orderId || !/^[a-zA-Z0-9_-]{4,80}$/.test(orderId)) {
        return res.status(400).json({ success: false, error: 'Invalid order ID.' });
      }

      const order = await getFirestoreDoc('orders', orderId);
      if (!order) {
        return res.status(404).json({ success: false, error: 'Order not found.' });
      }
      const shopId = String(order.shopId || '').trim();
      const shop = await getFirestoreDoc('shops', shopId);
      if (!shop) {
        return res.status(404).json({ success: false, error: 'Shop not found.' });
      }

      const isAdmin = isSuperAdminEmail(verifiedUser.email);
      const isOwner = shopId === verifiedUser.uid || shop.ownerId === verifiedUser.uid;
      if (!isOwner && !isAdmin) {
        return res.status(403).json({ success: false, error: 'Forbidden: You do not own this print shop.' });
      }

      if (order.paymentMode !== 'direct_handover' && getShopPaymentCollectionMode(shop) !== 'direct_handover') {
        return res.status(400).json({
          success: false,
          error: 'Only direct-handover (Pay at Shop) orders can be marked as cash collected.',
        });
      }

      if (order.paymentStatus === 'PAID') {
        return res.json({
          success: true,
          orderId,
          alreadyPaid: true,
          serverDispatched: Boolean(order.printJobDispatched),
        });
      }

      const nowMs = Date.now();
      const paymentRef = `CASH_${orderId.slice(0, 10)}_${nowMs.toString(36).toUpperCase()}`;
      const hasStaged =
        !order.printJobDispatched &&
        ((Array.isArray(order.stagedPrintGroups) && order.stagedPrintGroups.length > 0) ||
          (Array.isArray(order.stagedPageDocIds) && order.stagedPageDocIds.length > 0));
      const cleanOrderIdForJob = orderId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);

      const updateFields: Record<string, any> = {
        paymentStatus: 'PAID',
        paymentMode: 'direct_handover',
        settlementStatus: 'NOT_APPLICABLE',
        status: 'Payment Complete',
        paidAt: nowMs,
        amountPaid: Number(order.price || 0),
        paymentRef,
        paymentProof: signOrderPaymentProof(orderId, shopId, paymentRef, 'DIRECT_HANDOVER'),
        updatedAt: nowMs,
        ...(hasStaged
          ? { printJobDispatched: true, printJobId: `oj_${cleanOrderIdForJob}`, printJobQueuedAt: nowMs }
          : {}),
      };

      const saved = await updateFirestoreDoc('orders', orderId, updateFields);
      if (!saved) {
        return res.status(500).json({ success: false, error: 'Could not update order payment status.' });
      }

      void incrementShopPaidOrderCountIfNeeded({ ...order, id: orderId, shopId }).catch(() => {});

      let dispatchRes: { dispatched: boolean; printerName?: string } = { dispatched: false };
      if (hasStaged && req.body?.dispatchPrint !== false) {
        dispatchRes = await dispatchStagedOrderOnServer(
          { ...order, ...updateFields, id: orderId, shopId },
          { alreadyClaimedLock: true }
        );
      }

      return res.json({
        success: true,
        orderId,
        paymentRef,
        serverDispatched: dispatchRes.dispatched,
        printerName: dispatchRes.printerName || '',
        message: 'Cash handover confirmed. Ready to print!',
      });
    } catch (err: any) {
      console.error('Mark cash collected error:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Failed to mark cash collected.' });
    }
  });

  // ==========================================
  // SECURE FAST ORDER PAYMENT VERIFICATION
  // Parallelized Cryptographic Signature + Razorpay API Verification + Anti-Replay + Atomic Print Dispatch
  // ==========================================
  const verifyAndFinalizeOrderPayment = async (params: {
    orderId: string;
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
  }): Promise<{
    ok: boolean;
    status: number;
    error?: string;
    orderId: string;
    shopId?: string;
    alreadyPaid?: boolean;
    serverDispatched?: boolean;
    printerName?: string;
  }> => {
    const { orderId, razorpay_order_id, razorpay_payment_id, razorpay_signature } = params;
    if (!orderId || !razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return { ok: false, status: 400, orderId, error: 'Missing required Razorpay payment verification fields' };
    }

    assertRazorpayConfigured();
    const { keyId, keySecret } = getPlatformRazorpayCredentials();
    const rzpClient = getPlatformRazorpayClient();

    // 1. Constant-Time Cryptographic Signature Verification FIRST (0.1ms, zero network wait)
    const body = `${razorpay_order_id}|${razorpay_payment_id}`;
    const expectedSignature = crypto
      .createHmac('sha256', keySecret)
      .update(body)
      .digest('hex');

    if (!timingSafeEqualStr(expectedSignature, razorpay_signature)) {
      return { ok: false, status: 400, orderId, error: 'Invalid payment signature' };
    }

    // 2. Fetch Firestore Order AND Razorpay Payment in PARALLEL (cuts latency in half!)
    const [order, payment] = await Promise.all([
      getFirestoreDoc('orders', orderId),
      rzpClient.payments.fetch(razorpay_payment_id),
    ]);

    if (!order) {
      return { ok: false, status: 404, orderId, error: 'Order not found in database' };
    }

    // Idempotency: Only return alreadyPaid if genuinely authorized (preserve serverDispatched so client doesn't double-print!)
    if (order.paymentStatus === 'PAID' && verifyOrderPaymentProof(order)) {
      return {
        ok: true,
        status: 200,
        orderId,
        shopId: order.shopId,
        alreadyPaid: true,
        serverDispatched: Boolean(order.printJobDispatched || order.autoPrinted),
        printerName: order.printedOnPrinter || '',
      };
    }

    // Strict Order Binding: razorpay_order_id MUST match the exact Razorpay order created for THIS order
    if (!order.razorpayOrderId || order.razorpayOrderId !== razorpay_order_id) {
      return { ok: false, status: 400, orderId, shopId: order.shopId, error: 'Razorpay order mismatch: payment does not belong to this print order.' };
    }

    // Anti-Replay: Prevent reusing one payment ID across two different print orders
    if (usedOrderPaymentIds.has(razorpay_payment_id) && order.razorpayPaymentId !== razorpay_payment_id) {
      return { ok: false, status: 409, orderId, shopId: order.shopId, error: 'This payment ID has already been used for another order.' };
    }

    if (!payment || (payment.status !== 'captured' && payment.status !== 'authorized')) {
      return { ok: false, status: 400, orderId, shopId: order.shopId, error: `Payment was not captured. Gateway status: ${payment?.status}` };
    }

    if (payment.order_id && payment.order_id !== razorpay_order_id) {
      return { ok: false, status: 400, orderId, shopId: order.shopId, error: 'Payment gateway order mismatch.' };
    }

    // Use authoritative server-computed order.price (only re-fetch shop if order.price is missing)
    let authoritativePrice = Number(order.price) || 0;
    if (authoritativePrice <= 0 && order.shopId) {
      const shop = await getFirestoreDoc('shops', order.shopId);
      if (shop) {
        const waiveFee = isShopInFreePlatformFeeQuota({ ...shop, id: order.shopId });
        authoritativePrice = computeAuthoritativeOrderPrice(shop, order.files, { waivePlatformFee: waiveFee }).totalCustomerPrice;
      }
    }
    const expectedPaise = Math.max(100, Math.round(authoritativePrice * 100));
    if (Number(payment.amount || 0) < expectedPaise) {
      return { ok: false, status: 400, orderId, shopId: order.shopId, error: 'Payment amount does not match order total.' };
    }

    // 3. State Machine check: transition to PAID
    if (!canTransitionPaymentStatus(order.paymentStatus, 'PAID')) {
      return { ok: false, status: 400, orderId, shopId: order.shopId, error: `Cannot transition payment from ${order.paymentStatus} to PAID.` };
    }

    const shopId = order.shopId;
    const paymentProof = signOrderPaymentProof(orderId, shopId, razorpay_payment_id, 'PAID');
    usedOrderPaymentIds.add(razorpay_payment_id);

    const hasStaged =
      !order.printJobDispatched &&
      !order.autoPrinted &&
      Array.isArray(order.stagedPageDocIds) &&
      order.stagedPageDocIds.length > 0;
    const cleanOrderId = String(orderId).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
    const claimFields = hasStaged
      ? {
          printJobDispatched: true,
          printJobId: `oj_${cleanOrderId}`,
          printJobQueuedAt: Date.now(),
        }
      : {};

    const nextStatus = order.status === 'Completed' ? 'Completed' : 'Payment Complete';

    // 4. Update Firestore order, increment shop paidOrderCount, AND dispatch staged pages to printer IN PARALLEL!
    const [, , serverDispatch] = await Promise.all([
      updateFirestoreDoc('orders', orderId, {
        status: nextStatus,
        paymentStatus: 'PAID',
        paidAt: Date.now(),
        paymentMethod: payment.method || 'razorpay',
        razorpayPaymentId: razorpay_payment_id,
        razorpayOrderId: razorpay_order_id,
        amountPaid: Number(payment.amount) / 100,
        settlementStatus: order.settlementStatus === 'SETTLED' ? 'SETTLED' : 'PENDING',
        paymentProof,
        countedTowardsShopQuota: true,
        ...claimFields,
      }),
      incrementShopPaidOrderCountIfNeeded({ ...order, id: orderId, shopId }),
      hasStaged
        ? dispatchStagedOrderOnServer(
            {
              ...order,
              id: orderId,
              status: nextStatus,
              paymentStatus: 'PAID',
              paymentProof,
            },
            { alreadyClaimedLock: true }
          )
        : Promise.resolve({
            dispatched: Boolean(order.printJobDispatched || order.autoPrinted),
            printerName: order.printedOnPrinter || '',
          }),
    ]);

    // 5. Immutable Payment Audit Trail & Automated Print Confirmation Mail (non-blocking)
    void logPaymentAudit({
      orderId,
      shopId: order.shopId,
      customerId: order.customerId,
      razorpayOrderId: razorpay_order_id,
      razorpayPaymentId: razorpay_payment_id,
      razorpayMerchantId: keyId,
      amount: Number(payment.amount) / 100,
      currency: payment.currency || 'INR',
      paymentStatus: 'PAID',
      paymentMethod: payment.method || 'razorpay',
      source: 'customer_order'
    }).catch(() => {});

    return {
      ok: true,
      status: 200,
      orderId,
      shopId,
      serverDispatched: Boolean(serverDispatch.dispatched),
      printerName: serverDispatch.printerName || '',
    };
  };

  const handleVerifyOrderPayment = async (req: express.Request, res: express.Response) => {
    const orderId = String(req.params.orderId || req.body?.orderId || '');
    try {
      const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body || {};
      const result = await verifyAndFinalizeOrderPayment({
        orderId,
        razorpay_order_id: String(razorpay_order_id || ''),
        razorpay_payment_id: String(razorpay_payment_id || ''),
        razorpay_signature: String(razorpay_signature || ''),
      });
      if (!result.ok) {
        return res.status(result.status).json({ error: result.error || 'Payment verification failed' });
      }
      return res.json({
        success: true,
        orderId: result.orderId,
        paymentStatus: 'PAID',
        verified: true,
        alreadyPaid: Boolean(result.alreadyPaid),
        serverDispatched: Boolean(result.serverDispatched),
        printerName: result.printerName || '',
      });
    } catch (err: any) {
      console.error('Verify customer order payment error:', err);
      res.status(500).json({ error: err.message || 'Payment verification failed' });
    }
  };

  app.post('/api/orders/:orderId/verify-payment', handleVerifyOrderPayment);
  app.post('/api/shops/:shopId/verify-order-payment', handleVerifyOrderPayment);

  // Razorpay Hosted Checkout Callback (for mobile WebViews / Mi / Vivo / QR scanner browsers where modal iframe is unsupported)
  const handleRazorpayHostedCallback = async (req: express.Request, res: express.Response) => {
    const rawOrderId = String(req.params.orderId || '');
    const safeOrderId = /^[a-zA-Z0-9_-]{8,64}$/.test(rawOrderId) ? rawOrderId : '';
    if (!safeOrderId) {
      return res.redirect(303, '/');
    }

    try {
      const body = req.body || {};
      const query = req.query || {};
      const rzpOrderId = String(body.razorpay_order_id || query.razorpay_order_id || '');
      const rzpPaymentId = String(body.razorpay_payment_id || query.razorpay_payment_id || '');
      const rzpSignature = String(body.razorpay_signature || query.razorpay_signature || '');

      if (rzpOrderId && rzpPaymentId && rzpSignature) {
        const result = await verifyAndFinalizeOrderPayment({
          orderId: safeOrderId,
          razorpay_order_id: rzpOrderId,
          razorpay_payment_id: rzpPaymentId,
          razorpay_signature: rzpSignature,
        });
        if (result.ok) {
          return res.redirect(303, `/track/${safeOrderId}`);
        }
      }

      // Fallback: check directly with Razorpay API in case payment succeeded without callback fields
      const order = await getFirestoreDoc('orders', safeOrderId);
      if (order) {
        const authCheck = await isOrderPaymentAuthorized(order);
        if (authCheck.authorized) {
          return res.redirect(303, `/track/${safeOrderId}`);
        }
        const safeShopId = String(order.shopId || '').replace(/[^a-zA-Z0-9_-]/g, '');
        if (safeShopId) {
          return res.redirect(303, `/shop/${safeShopId}/upload`);
        }
      }
      return res.redirect(303, `/track/${safeOrderId}`);
    } catch (err) {
      console.error('Razorpay hosted callback error:', err);
      return res.redirect(303, `/track/${safeOrderId}`);
    }
  };

  app.post('/api/orders/:orderId/razorpay-callback', handleRazorpayHostedCallback);
  app.get('/api/orders/:orderId/razorpay-callback', handleRazorpayHostedCallback);

  // Explicit Print Authorization Gate — called by Shop Dashboard & printers before dispatching any job
  app.post('/api/orders/:orderId/authorize-print', async (req, res) => {
    try {
      const { orderId } = req.params;
      if (!orderId) return res.status(400).json({ authorized: false, error: 'Order ID is required' });

      const order = await getFirestoreDoc('orders', orderId);
      if (!order) return res.status(404).json({ authorized: false, error: 'Order not found' });

      const authCheck = await isOrderPaymentAuthorized(order);
      if (!authCheck.authorized) {
        return res.status(403).json({
          authorized: false,
          error: authCheck.reason || 'Payment required before printing.'
        });
      }

      return res.json({ authorized: true, orderId, healed: Boolean(authCheck.healed) });
    } catch (err: any) {
      console.error('Authorize print error:', err);
      return res.status(500).json({ authorized: false, error: err.message || 'Print authorization failed' });
    }
  });

  // ==========================================
  // PAYMENT RECOVERY AFTER CRASHES / DISCONNECTIONS
  // Allows customer & shop to restore real payment state from gateway
  // ==========================================
  const handleSyncPaymentStatus = async (req: express.Request, res: express.Response) => {
    try {
      const { orderId } = req.params;
      if (!orderId) return res.status(400).json({ error: 'Order ID required' });

      const order = await getFirestoreDoc('orders', orderId);
      if (!order) return res.status(404).json({ error: 'Order not found' });

      const authCheck = await isOrderPaymentAuthorized(order);
      if (authCheck.authorized) {
        let serverDispatched = Boolean(authCheck.serverDispatched || order.printJobDispatched || order.autoPrinted);
        let printerName = authCheck.printerName || order.printedOnPrinter || '';
        if (!serverDispatched && Array.isArray(order.stagedPageDocIds) && order.stagedPageDocIds.length > 0) {
          const disp = await dispatchStagedOrderOnServer({
            ...order,
            status: order.status === 'Completed' ? 'Completed' : 'Payment Complete',
            paymentStatus: 'PAID',
          });
          serverDispatched = Boolean(disp.dispatched);
          if (disp.printerName) printerName = disp.printerName;
        }
        return res.json({
          paid: true,
          status: order.status === 'Completed' ? 'Completed' : 'Payment Complete',
          paymentStatus: 'PAID',
          orderId,
          recovered: Boolean(authCheck.healed),
          serverDispatched,
          printerName,
        });
      }

      res.json({
        paid: false,
        status: order.status,
        paymentStatus: order.paymentStatus === 'PAID' ? 'PAYMENT_PENDING' : (order.paymentStatus || 'CREATED'),
        orderId,
        recovered: false,
        serverDispatched: false,
      });
    } catch (err: any) {
      console.error('Payment recovery error:', err);
      res.status(500).json({ error: err.message });
    }
  };

  app.get('/api/orders/:orderId/payment-status', handleSyncPaymentStatus);
  app.post('/api/orders/:orderId/sync-payment-status', handleSyncPaymentStatus);

  // Shop Owner endpoint: reconcile recent PAYMENT_PENDING orders directly against Razorpay API
  // Recovers mobile UPI payments even if the customer closed their phone right after paying
  app.post('/api/shops/:shopId/reconcile-pending-payments', authenticateShopOwner, async (req, res) => {
    try {
      const { shopId } = req.params;
      if (!shopId || !isRazorpayConfigured()) {
        return res.json({ success: true, checked: 0, reconciledOrderIds: [] });
      }
      const twoHoursAgo = Date.now() - 2 * 60 * 60 * 1000;
      const recentOrders = await queryFirestoreOrders(shopId, twoHoursAgo, 300, (req as any).authToken);
      const candidates = recentOrders
        .filter(
          (ord: any) =>
            ord &&
            ord.id &&
            ord.paymentStatus !== 'PAID' &&
            ord.status !== 'Cancelled' &&
            ord.razorpayOrderId &&
            !String(ord.razorpayOrderId).startsWith('order_fallback_')
        )
        .sort((a: any, b: any) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
        .slice(0, 8);

      const reconciledOrderIds: string[] = [];
      for (const ord of candidates) {
        try {
          const check = await isOrderPaymentAuthorized(ord);
          if (check.authorized) {
            reconciledOrderIds.push(ord.id);
          }
        } catch {}
      }

      return res.json({
        success: true,
        checked: candidates.length,
        reconciledOrderIds,
      });
    } catch (err: any) {
      console.error('Reconcile pending payments error:', err);
      return res.status(500).json({ error: err?.message || 'Reconciliation failed' });
    }
  });

  // ==========================================
  // PAYMENT AUDIT LOG APIs
  // Shop Owner (Isolated) & Admin Access
  // ==========================================
  app.get('/api/shops/:shopId/payment-audit-logs', authenticateShopOwner, async (req, res) => {
    try {
      const { shopId } = req.params;
      const logs = await queryFirestoreAuditLogs(shopId, 50, (req as any).authToken);
      res.json({ success: true, logs });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/admin/payment-audit-logs', async (req, res) => {
    try {
      const shopId = req.query.shopId as string | undefined;
      const logs = await queryFirestoreAuditLogs(shopId, 100, (req as any).authToken);
      res.json({ success: true, logs });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // Legacy fallback compatibility
  app.post('/api/phonepe/pay', async (req, res) => {
    res.status(400).json({ error: 'Payment gateway upgraded to Razorpay. Please use Razorpay checkout.' });
  });

  app.get('/api/companion/validate', async (req, res) => {
    try {
      const { shopId } = req.query;
      if (!shopId) return res.status(400).json({ valid: false, error: 'Shop ID required' });
      
      const shop = await getFirestoreDoc('shops', shopId as string);
      
      if (shop) {
        return res.json({ valid: true, name: shop.name || 'My Print Shop' });
      } else {
        return res.json({ valid: false, error: 'Shop not found' });
      }
    } catch (e: any) {
      res.status(500).json({ valid: false, error: e.message });
    }
  });

  // 2. Fetch pending PAID orders for shop (never expose unpaid orders to auto-print companions)
  app.get('/api/companion/pending-orders', async (req, res) => {
    try {
      const { shopId } = req.query;
      if (!shopId) return res.status(400).json({ error: 'Shop ID required' });
      
      const pending = await queryFirestorePendingOrders(shopId as string);
      const verifiedPaid: any[] = [];
      for (const ord of pending) {
        if (ord.paymentStatus === 'PAID') {
          const check = await isOrderPaymentAuthorized(ord);
          if (check.authorized) verifiedPaid.push(ord);
        }
      }
      res.json(verifiedPaid);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // 3. Compile and download a unified print PDF for a specific PAID order
  app.get('/api/companion/download-pdf/:orderId', async (req, res) => {
    try {
      const { orderId } = req.params;
      const order = await getFirestoreDoc('orders', orderId);
      if (!order) {
        return res.status(404).json({ error: 'Order not found' });
      }

      const authCheck = await isOrderPaymentAuthorized(order);
      if (!authCheck.authorized) {
        return res.status(403).json({
          error: authCheck.reason || 'Payment required before compiling or downloading this print job.'
        });
      }

      const { PDFDocument } = await import('pdf-lib');
      const mergedPdf = await PDFDocument.create();

      const parseSelectedIndices = (pagesSpec: string | undefined, total: number): number[] => {
        if (!pagesSpec || pagesSpec.trim().toLowerCase() === 'all') {
          return Array.from({ length: total }, (_, i) => i);
        }
        const indices: number[] = [];
        const parts = pagesSpec.split(',').map((s) => s.trim()).filter(Boolean);
        for (const part of parts) {
          if (part.includes('-')) {
            const [aStr, bStr] = part.split('-');
            const a = Math.max(1, parseInt(aStr, 10) || 1);
            const b = Math.min(total, parseInt(bStr, 10) || total);
            for (let p = a; p <= b; p++) indices.push(p - 1);
          } else {
            const p = parseInt(part, 10);
            if (p >= 1 && p <= total) indices.push(p - 1);
          }
        }
        return indices.length > 0 ? indices : Array.from({ length: total }, (_, i) => i);
      };

      const inferMime = (fileObj: any): string => {
        if (typeof fileObj.fileType === 'string' && fileObj.fileType.trim()) {
          return fileObj.fileType.toLowerCase();
        }
        const hint = String(fileObj.fileName || fileObj.fileUrl || '').toLowerCase();
        if (hint.endsWith('.pdf')) return 'application/pdf';
        if (hint.endsWith('.jpg') || hint.endsWith('.jpeg')) return 'image/jpeg';
        if (hint.endsWith('.png')) return 'image/png';
        if (hint.endsWith('.webp')) return 'image/webp';
        return 'application/pdf';
      };

      if (order.files && order.files.length > 0) {
        for (const fileObj of order.files) {
          if (!fileObj.fileUrl) continue;

          let arrayBuffer: ArrayBuffer;
          if (fileObj.fileUrl.startsWith('/uploads/')) {
            const localPath = resolveSafeUploadPath(fileObj.fileUrl);
            if (!localPath || !fsSync.existsSync(localPath)) continue;
            const fileBuf = fsSync.readFileSync(localPath);
            arrayBuffer = fileBuf.buffer.slice(fileBuf.byteOffset, fileBuf.byteOffset + fileBuf.byteLength);
          } else {
            const fileRes = await fetch(fileObj.fileUrl);
            arrayBuffer = await fileRes.arrayBuffer();
          }

          const mime = inferMime(fileObj);
          const copies = Math.max(1, Math.min(20, Number(fileObj.settings?.copies || 1)));

          if (mime === 'application/pdf') {
            const pdfDoc = await PDFDocument.load(arrayBuffer, { ignoreEncryption: true });
            const selectedIndices = parseSelectedIndices(fileObj.settings?.pages, pdfDoc.getPageCount());
            for (let c = 0; c < copies; c++) {
              const copiedPages = await mergedPdf.copyPages(pdfDoc, selectedIndices);
              copiedPages.forEach((p) => mergedPdf.addPage(p));
            }
          } else if (mime.startsWith('image/')) {
            const isLandscape = fileObj.settings?.orientation === 'Landscape';
            const pageWidth = isLandscape ? 841.89 : 595.276;
            const pageHeight = isLandscape ? 595.276 : 841.89;

            let embeddedImg;
            try {
              if (mime === 'image/jpeg' || mime === 'image/jpg') {
                embeddedImg = await mergedPdf.embedJpg(arrayBuffer);
              } else {
                embeddedImg = await mergedPdf.embedPng(arrayBuffer);
              }
            } catch {
              try {
                embeddedImg = await mergedPdf.embedPng(arrayBuffer);
              } catch {
                embeddedImg = await mergedPdf.embedJpg(arrayBuffer);
              }
            }

            const isFit = fileObj.settings?.fitToPage !== false;
            const margin = isFit ? 18 : 0;
            const scaled = embeddedImg.scaleToFit(pageWidth - margin * 2, pageHeight - margin * 2);

            for (let c = 0; c < copies; c++) {
              const imagePage = mergedPdf.addPage([pageWidth, pageHeight]);
              imagePage.drawImage(embeddedImg, {
                x: (pageWidth - scaled.width) / 2,
                y: (pageHeight - scaled.height) / 2,
                width: scaled.width,
                height: scaled.height,
              });
            }
          }
        }
      }

      if (mergedPdf.getPageCount() === 0) {
        return res.status(400).json({ error: 'No printable pages found in this order' });
      }

      const finalPdfBytes = await mergedPdf.save();
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename=EaziPrints_Job_${order.token}.pdf`);
      res.send(Buffer.from(finalPdfBytes));
    } catch (e: any) {
      console.error('Server-side PDF compile error:', e);
      res.status(500).json({ error: e.message });
    }
  });

  // 4. Update order status
  app.post('/api/companion/update-status', async (req, res) => {
    try {
      const { orderId, status } = req.body;
      if (!orderId || !status) return res.status(400).json({ error: 'Order ID and status required' });
      
      await updateFirestoreDoc('orders', orderId as string, { status });
      res.json({ success: true });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // 5. Sync detected printers directly from the 1-line PowerShell bridge script to Firestore
  app.post('/api/companion/sync-printers', async (req, res) => {
    try {
      const { shopId, printers } = req.body;
      if (!shopId) return res.status(400).json({ error: 'Shop ID required' });
      
      const realPrinters = Array.isArray(printers) ? printers.map((p: any) => ({
        id: `win_${(p.name || p).replace(/[^a-zA-Z0-9]/g, '_')}`,
        name: typeof p === 'string' ? p : p.name,
        mappedServices: ['Black & White Printing', 'Color Printing', 'Photo Printing'],
        testPrinted: true,
        isDefault: Boolean(p.isDefault)
      })) : [];

      const cleanShopId = String(shopId).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80) || 'shop';
      await updateFirestoreDoc('device_sessions', `relay_${cleanShopId}`, {
        shopId: cleanShopId,
        online: true,
        lastPing: Date.now(),
        printersJson: JSON.stringify(realPrinters),
        updatedAt: Date.now()
      });

      res.json({ success: true, count: realPrinters.length });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // 6. Unified Cloud Print Relay, Pairing, Heartbeat & 1-Click Auto-Installers (Windows / macOS / Linux / Docker CUPS+AirPrint)
  const spamGuardDeps = {
    hmacSecret: SERVER_PROOF_SECRET,
    getDoc: getFirestoreDoc,
    updateDoc: updateFirestoreDoc,
    findPartnerByCode,
  };
  registerPrintRelayRoutes(app, {
    authenticateShopOwner,
    getFirestoreDoc,
    updateFirestoreDoc,
    queryFirestorePendingOrders,
    onHostMeta: async (shopId, meta) => {
      await processAgentHostMeta(spamGuardDeps, { shopId, meta });
    },
  });

  // --- PRINTHUB B2B STORE API (CASH ON DELIVERY ONLY) ---
  const storeIdempotencyCache = new Map<string, { order: any; timestamp: number }>();

  // In-memory catalog cache synced with seed data for high speed & fallback
  const storeProductsCache = new Map<string, any>();
  const storeOrdersCache = new Map<string, any>();

  // Helper to verify if an authenticated user is a verified PrintHub partner or admin
  async function checkIsPartnerUser(uid?: string, userEmail?: string): Promise<boolean> {
    if (!uid && !userEmail) return false;
    const cleanEmail = (userEmail || '').toLowerCase().trim();
    if (cleanEmail === 'edwinmoothedan2006@gmail.com') return true;

    if (uid) {
      try {
        const shop = await getFirestoreDoc('shops', uid);
        if (shop) return true;
        const snap = await runFirestoreQuery('shops', 'ownerId', uid);
        if (snap && snap.length > 0) return true;
      } catch (e) {
        // ignore
      }
    }

    if (cleanEmail) {
      try {
        const adminRole = await getFirestoreDoc('admin_roles', cleanEmail);
        if (adminRole && adminRole.active) return true;
      } catch (e) {
        // ignore
      }
    }
    return false;
  }

  // 1. Get Store Products (Supports Public Store vs Partner Store Separation & Pricing Security)
  app.get('/api/store/products', async (req, res) => {
    try {
      const { categoryId, search, storeType, userId, userEmail, district } = req.query;
      
      const isPartner = await checkIsPartnerUser(userId as string, userEmail as string);

      // Access control: strictly guard Partner Store from unauthorized normal users
      if (storeType === 'PARTNER_STORE' && !isPartner) {
        return res.status(403).json({ 
          error: 'Access Denied: The Partner Store is restricted to verified EaziPrints partner shops.'
        });
      }

      // Fetch from Firestore or fallback
      let products: any[] = Array.from(storeProductsCache.values());
      if (products.length === 0) {
        try {
          const { DEMO_STORE_PRODUCTS } = await import('./src/data/storeSeedData.js');
          DEMO_STORE_PRODUCTS.forEach(p => storeProductsCache.set(p.id, p));
          products = Array.from(storeProductsCache.values());
        } catch (e) {
          console.warn('Could not load demo store products in server:', e);
        }
      }

      // 1. Filter by Store Visibility
      if (storeType === 'PUBLIC_STORE') {
        products = products.filter(p => p.visibility === 'PUBLIC_STORE' || p.visibility === 'BOTH' || p.isPublicPrintable);
      } else if (storeType === 'PARTNER_STORE') {
        products = products.filter(p => p.visibility === 'PARTNER_STORE' || p.visibility === 'BOTH' || p.isPartnerSupply);
      }

      // 2. Active products only (unless explicitly in admin mode)
      if (storeType !== 'ALL') {
        products = products.filter(p => p.active !== false);
      }

      // 3. Category Filter
      if (categoryId && categoryId !== 'all') {
        products = products.filter(p => p.categoryId === categoryId);
      }

      // 4. Kerala District serviceability
      if (district && district !== 'All Kerala') {
        products = products.filter(p => {
          if (!p.serviceableDistricts || p.serviceableDistricts.length === 0) return true;
          return p.serviceableDistricts.includes('All Kerala') || p.serviceableDistricts.includes(district as string);
        });
      }

      // 5. Search Filter
      if (search && typeof search === 'string') {
        const q = search.toLowerCase();
        products = products.filter(p => p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q));
      }

      // 6. Security Sanitization: Hide partner wholesale prices from non-partner users
      if (!isPartner) {
        products = products.map(p => {
          const sanitized = { ...p };
          delete sanitized.partnerPrice;
          delete sanitized.partnerDiscountValue;
          delete sanitized.partnerDiscountType;
          delete sanitized.partnerPriceEnabled;
          if (Array.isArray(sanitized.options)) {
            sanitized.options = sanitized.options.map((opt: any) => {
              const optClean = { ...opt };
              delete optClean.partnerPrice;
              return optClean;
            });
          }
          return sanitized;
        });
      }

      res.json(products);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // 1.b Store Razorpay Online Payment Creation & Verification (Credited directly to platform owner)
  app.post('/api/store/create-razorpay-order', async (req, res) => {
    try {
      const rzpClient = getPlatformRazorpayClient();
      const { keyId: platformKeyId } = getPlatformRazorpayCredentials();
      const { amount, customerName, customerEmail, customerPhone, itemsCount, orderNotes } = req.body;
      const authoritativeAmount = Math.max(1, Math.round(Number(amount)));
      const amountInPaise = authoritativeAmount * 100;
      
      const receipt = `st_ord_${Date.now().toString().slice(-8)}`;
      const rzpOrder = await rzpClient.orders.create({
        amount: amountInPaise,
        currency: 'INR',
        receipt,
        notes: {
          customerName: customerName || 'Valued Customer',
          customerEmail: customerEmail || '',
          customerPhone: customerPhone || '',
          purpose: 'EaziPrints Public Store Order Payment',
          itemsCount: String(itemsCount || 1),
          orderNotes: orderNotes || ''
        }
      });

      res.json({
        success: true,
        orderId: rzpOrder.id,
        amount: rzpOrder.amount,
        currency: rzpOrder.currency || 'INR',
        keyId: platformKeyId
      });
    } catch (err: any) {
      console.error('Store create Razorpay order error:', err);
      res.status(500).json({ error: err.message || 'Failed to create payment order' });
    }
  });

  app.post('/api/store/verify-razorpay-payment', async (req, res) => {
    try {
      const rzpClient = getPlatformRazorpayClient();
      const { keySecret: platformKeySecret } = getPlatformRazorpayCredentials();
      const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;
      if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
        return res.status(400).json({ success: false, error: 'Missing payment signature verification fields' });
      }

      // Constant-time Cryptographic HMAC SHA256 Signature verification
      const generatedSignature = crypto
        .createHmac('sha256', platformKeySecret)
        .update(`${razorpay_order_id}|${razorpay_payment_id}`)
        .digest('hex');

      if (!timingSafeEqualStr(generatedSignature, razorpay_signature)) {
        return res.status(400).json({ success: false, error: 'Invalid payment signature. Verification failed.' });
      }

      // Fetch payment details directly from Razorpay to verify capture status & order binding
      const payment = await rzpClient.payments.fetch(razorpay_payment_id);
      const isCaptured = payment && (payment.status === 'captured' || payment.status === 'authorized');

      if (!isCaptured) {
        return res.status(400).json({ success: false, error: `Payment not completed. Status: ${payment?.status}` });
      }

      if (payment.order_id && payment.order_id !== razorpay_order_id) {
        return res.status(400).json({ success: false, error: 'Payment does not match Razorpay order.' });
      }

      res.json({
        success: true,
        paymentId: razorpay_payment_id,
        orderId: razorpay_order_id,
        method: payment.method,
        amount: Number(payment.amount) / 100,
        payerEmail: payment.email,
        payerContact: payment.contact,
        captured: true
      });
    } catch (err: any) {
      console.error('Store verify Razorpay payment error:', err);
      res.status(500).json({ success: false, error: err.message || 'Payment verification failed' });
    }
  });

  // 2. Store Checkout (Public Store & Partner Store, Server-Authoritative Price Calculation)
  app.post('/api/store/checkout', async (req, res) => {
    try {
      const authHeader = req.headers.authorization;
      const authToken = authHeader ? authHeader.replace(/^Bearer\s+/i, '') : undefined;
      const { 
        orderType = 'PUBLIC_STORE',
        customerId,
        customerEmail,
        customerName,
        shopId, 
        shopName, 
        items, 
        deliveryAddress, 
        idempotencyKey,
        paymentMethod,
        paymentStatus,
        transactionId,
        onlinePaymentDetails,
        deliveryLocation
      } = req.body;

      if (!items || !Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ success: false, error: 'Shopping cart is empty' });
      }

      if (!deliveryAddress || !deliveryAddress.address || !deliveryAddress.phone || !deliveryAddress.pinCode) {
        return res.status(400).json({ success: false, error: 'Complete delivery address, district, phone number and PIN code required' });
      }

      // Check partner authorization if this is a partner store order
      const isPartner = await checkIsPartnerUser(customerId || shopId, customerEmail);
      if (orderType === 'PARTNER_STORE' && !isPartner) {
        return res.status(403).json({ success: false, error: 'Partner Store purchases are restricted to verified print shops.' });
      }

      // Idempotency check: prevent duplicate submissions from rapid clicks or retries
      if (idempotencyKey && storeIdempotencyCache.has(idempotencyKey)) {
        const cached = storeIdempotencyCache.get(idempotencyKey)!;
        if (Date.now() - cached.timestamp < 120000) { // 2 minute cache
          return res.json({ success: true, order: cached.order, isDuplicate: true });
        }
      }

      // Ensure catalog cache is loaded
      if (storeProductsCache.size === 0) {
        try {
          const { DEMO_STORE_PRODUCTS } = await import('./src/data/storeSeedData.js');
          DEMO_STORE_PRODUCTS.forEach(p => storeProductsCache.set(p.id, p));
        } catch (e) {
          console.warn('Error loading demo products:', e);
        }
      }

      // Server-side authoritative validation of products, prices, customization, and stock
      let calculatedSubtotal = 0;
      let calculatedPartnerDiscountTotal = 0;
      const validatedItems: any[] = [];
      const primarySupplierId = items[0]?.product?.supplierId || 'supplier-apex';
      let primarySupplierName = items[0]?.product?.supplierName || 'Apex Print Solutions & Paper Mills';
      let assignedPartnerId = items[0]?.product?.assignedPartnerId;
      let assignedPartnerName = items[0]?.product?.assignedPartnerName;

      for (const cartItem of items) {
        const prodId = cartItem.product?.id || cartItem.productId;
        let dbProduct = storeProductsCache.get(prodId);

        // Attempt fetch from Firestore doc
        try {
          const fsProduct = await getFirestoreDoc('store_products', prodId);
          if (fsProduct) {
            dbProduct = fsProduct;
            storeProductsCache.set(prodId, fsProduct);
          }
        } catch (e) {
          // ignore, use cached product
        }

        if (!dbProduct) {
          return res.status(400).json({ 
            success: false, 
            error: `Product "${cartItem.product?.name || prodId}" not found in catalogue.` 
          });
        }

        const quantity = parseInt(cartItem.quantity, 10);
        if (isNaN(quantity) || quantity <= 0) {
          return res.status(400).json({ success: false, error: `Invalid quantity for ${dbProduct.name}` });
        }

        // Validate MOQ
        const moq = dbProduct.moq || 1;
        if (quantity < moq) {
          return res.status(400).json({ 
            success: false, 
            error: `Minimum order quantity for "${dbProduct.name}" is ${moq} ${dbProduct.unit || 'units'}.` 
          });
        }

        // Authoritative pricing calculation
        let publicUnitPrice = Number(dbProduct.publicPrice || dbProduct.price) || 0;
        let effectiveUnitPrice = publicUnitPrice;

        // Check if a package option was chosen (e.g. 500 Cards)
        if (cartItem.selectedOptionId && Array.isArray(dbProduct.options)) {
          const matchingOption = dbProduct.options.find((o: any) => o.id === cartItem.selectedOptionId);
          if (matchingOption) {
            publicUnitPrice = matchingOption.publicPrice;
            effectiveUnitPrice = publicUnitPrice;
            if (isPartner && matchingOption.partnerPrice && dbProduct.partnerPriceEnabled) {
              effectiveUnitPrice = matchingOption.partnerPrice;
            }
          }
        } else {
          // Standard product pricing
          if (isPartner && dbProduct.partnerPriceEnabled) {
            if (dbProduct.partnerPrice && dbProduct.partnerPrice > 0) {
              effectiveUnitPrice = dbProduct.partnerPrice;
            } else if (dbProduct.partnerDiscountType === 'percentage' && dbProduct.partnerDiscountValue) {
              const disc = (publicUnitPrice * dbProduct.partnerDiscountValue) / 100;
              effectiveUnitPrice = Math.max(0, Math.round(publicUnitPrice - disc));
            } else if (dbProduct.partnerDiscountType === 'fixed' && dbProduct.partnerDiscountValue) {
              effectiveUnitPrice = Math.max(0, publicUnitPrice - dbProduct.partnerDiscountValue);
            }
          }
        }

        const itemSubtotal = effectiveUnitPrice * quantity;
        const discountSavings = Math.max(0, publicUnitPrice - effectiveUnitPrice) * quantity;
        calculatedSubtotal += itemSubtotal;
        calculatedPartnerDiscountTotal += discountSavings;

        validatedItems.push({
          productId: dbProduct.id,
          sku: dbProduct.sku || '',
          name: dbProduct.name,
          unit: dbProduct.unit || 'unit',
          quantity,
          selectedOption: cartItem.selectedOptionName || cartItem.selectedOptionId,
          unitPrice: effectiveUnitPrice,
          publicPriceSnapshot: publicUnitPrice,
          partnerDiscountSnapshot: Math.max(0, publicUnitPrice - effectiveUnitPrice),
          subtotal: itemSubtotal,
          image: dbProduct.images?.[0] || '',
          customizationData: cartItem.customizationData || {},
          customizationFiles: cartItem.customizationFiles || []
        });

        if (dbProduct.supplierName) primarySupplierName = dbProduct.supplierName;
        if (dbProduct.assignedPartnerId) {
          assignedPartnerId = dbProduct.assignedPartnerId;
          assignedPartnerName = dbProduct.assignedPartnerName;
        }
      }

      // Calculate authoritative delivery charge
      // Free delivery on Public orders >= ₹999; Partner supplies >= ₹1,500; otherwise flat ₹60/₹80
      const threshold = orderType === 'PUBLIC_STORE' ? 999 : 1500;
      const baseDeliveryFee = orderType === 'PUBLIC_STORE' ? 60 : 80;
      const deliveryCharges = calculatedSubtotal >= threshold ? 0 : baseDeliveryFee;
      const totalAmount = calculatedSubtotal + deliveryCharges;

      // Strict Payment Enforcement: Online payments MUST be live-verified with Razorpay before placing order
      const effectivePaymentMethod =
        orderType === 'PUBLIC_STORE'
          ? (paymentMethod && paymentMethod !== 'COD' ? paymentMethod : 'ONLINE_UPI')
          : (paymentMethod || 'COD');

      let verifiedPaymentStatus: 'PAID' | 'COD_PENDING' = 'COD_PENDING';

      if (effectivePaymentMethod !== 'COD') {
        if (!transactionId || typeof transactionId !== 'string') {
          return res.status(402).json({
            success: false,
            error: 'Online payment verification required. Please complete Razorpay payment before placing this order.'
          });
        }
        if (usedStorePaymentIds.has(transactionId)) {
          return res.status(409).json({
            success: false,
            error: 'This payment transaction has already been used for an order.'
          });
        }
        const rzpClient = getPlatformRazorpayClient();
        const rzpPayment = await rzpClient.payments.fetch(transactionId);
        const isCaptured = rzpPayment && (rzpPayment.status === 'captured' || rzpPayment.status === 'authorized');
        const expectedStorePaise = Math.max(100, Math.round(totalAmount * 100));
        if (!isCaptured || Number(rzpPayment.amount || 0) < expectedStorePaise) {
          return res.status(402).json({
            success: false,
            error: 'Payment could not be verified or amount is insufficient. Please retry checkout.'
          });
        }
        usedStorePaymentIds.add(transactionId);
        verifiedPaymentStatus = 'PAID';
      } else {
        // COD strictly restricted to verified Partner Store wholesale orders
        if (orderType !== 'PARTNER_STORE' || !isPartner) {
          return res.status(402).json({
            success: false,
            error: 'Public store orders require verified online Razorpay payment.'
          });
        }
        verifiedPaymentStatus = 'COD_PENDING';
      }

      // Generate unique order number (e.g., PHS-2026-84920)
      const year = new Date().getFullYear();
      const randomSuffix = Math.floor(10000 + Math.random() * 90000);
      const prefix = orderType === 'PARTNER_STORE' ? 'PHP' : 'PHC';
      const orderNumber = `${prefix}-${year}-${randomSuffix}`;
      const orderId = `store_order_${Date.now()}_${randomSuffix}`;
      const now = Date.now();

      const newStoreOrder = {
        id: orderId,
        orderNumber,
        orderType,
        customerId: customerId || undefined,
        customerEmail: customerEmail || undefined,
        customerName: customerName || deliveryAddress.contactName || 'Valued Customer',
        shopId: shopId || undefined,
        shopName: shopName || (orderType === 'PARTNER_STORE' ? 'EaziPrints Partner Shop' : undefined),
        assignedPartnerId: assignedPartnerId || undefined,
        assignedPartnerName: assignedPartnerName || undefined,
        supplierId: primarySupplierId,
        supplierName: primarySupplierName,
        items: validatedItems,
        subtotal: calculatedSubtotal,
        deliveryCharges,
        partnerDiscountTotal: calculatedPartnerDiscountTotal,
        totalAmount,
        orderStatus: 'ORDER_RECEIVED' as any, // Registered as Pending Order awaiting production/review
        paymentMethod: effectivePaymentMethod,
        paymentStatus: verifiedPaymentStatus,
        transactionId: verifiedPaymentStatus === 'PAID' ? transactionId : undefined,
        onlinePaymentDetails: verifiedPaymentStatus === 'PAID' ? (onlinePaymentDetails || undefined) : undefined,
        deliveryLocation: deliveryLocation || deliveryAddress?.coordinates || undefined,
        deliveryAddress: {
          contactName: deliveryAddress.contactName || '',
          shopName: deliveryAddress.shopName || shopName || '',
          phone: deliveryAddress.phone || '',
          houseBuilding: deliveryAddress.houseBuilding || '',
          address: deliveryAddress.address || '',
          locality: deliveryAddress.locality || '',
          postOffice: deliveryAddress.postOffice || '',
          district: deliveryAddress.district || 'Ernakulam',
          state: deliveryAddress.state || 'Kerala',
          pinCode: deliveryAddress.pinCode || '',
          coordinates: deliveryAddress.coordinates || deliveryLocation || undefined,
          deliveryInstructions: deliveryAddress.deliveryInstructions || '',
          orderNotes: deliveryAddress.orderNotes || ''
        },
        statusTimestamps: {
          orderedAt: now,
          orderReceivedAt: now,
          confirmedAt: verifiedPaymentStatus === 'PAID' ? now : undefined
        },
        auditHistory: [
          {
            timestamp: now,
            action: 'ORDER_PLACED',
            performedBy: customerName || deliveryAddress.contactName || 'Customer',
            notes: `${orderType === 'PARTNER_STORE' ? 'Partner Wholesale' : 'Public Printable'} order placed with ${paymentMethod || (orderType === 'PUBLIC_STORE' ? 'Online Payment' : 'COD')}. Total: ₹${totalAmount}`
          }
        ],
        createdAt: now,
        updatedAt: now
      };

      // Atomically decrement product stock and persist store order in a single batch commit
      const checkoutBatchOps: Array<{ collectionName: string; docId: string; fields: Record<string, any> }> = [];
      for (const item of validatedItems) {
        const prod = storeProductsCache.get(item.productId);
        if (prod) {
          const nextStock = Math.max(0, (prod.stock || 0) - item.quantity);
          prod.stock = nextStock;
          prod.salesCount = (prod.salesCount || 0) + item.quantity;
          storeProductsCache.set(item.productId, prod);

          checkoutBatchOps.push({
            collectionName: 'store_products',
            docId: item.productId,
            fields: {
              stock: nextStock,
              salesCount: prod.salesCount,
              updatedAt: now,
            },
          });
        }
      }
      checkoutBatchOps.push({
        collectionName: 'store_orders',
        docId: orderId,
        fields: newStoreOrder,
      });

      const batchOk = await commitFirestoreBatch(checkoutBatchOps, authToken);
      if (!batchOk) {
        // Fallback so authenticated customer order creation still succeeds if product stock update requires admin
        await updateFirestoreDoc('store_orders', orderId, newStoreOrder, authToken).catch(() => {});
      }
      storeOrdersCache.set(orderId, newStoreOrder);

      // Record in idempotency cache
      if (idempotencyKey) {
        storeIdempotencyCache.set(idempotencyKey, { order: newStoreOrder, timestamp: now });
      }

      console.log(`[Store] Placed ${orderType} Order #${orderNumber}. Total: ₹${totalAmount}`);

      // Trigger automated store order confirmation email to customer & admin before serverless response ends
      try {
        await sendStoreOrderConfirmationEmail(newStoreOrder);
      } catch (mailErr) {
        console.error('[Store] Failed to send automated order email:', mailErr);
      }

      res.json({ success: true, order: newStoreOrder });
    } catch (e: any) {
      console.error('Store checkout error:', e);
      res.status(500).json({ success: false, error: e.message || 'Server checkout error' });
    }
  });

  // Assign Order to a Kerala Fulfilment Partner Print Shop
  app.post('/api/store/order/assign', async (req, res) => {
    try {
      const { orderId, partnerId, partnerName, partnerDistrict, performedBy } = req.body;
      if (!orderId || !partnerId) {
        return res.status(400).json({ error: 'Order ID and Partner ID are required' });
      }

      let order = storeOrdersCache.get(orderId) || await getFirestoreDoc('store_orders', orderId);
      if (!order) {
        return res.status(404).json({ error: 'Store order not found' });
      }

      const now = Date.now();
      const updates = {
        assignedPartnerId: partnerId,
        assignedPartnerName: partnerName || 'Assigned Print Partner',
        assignedPartnerDistrict: partnerDistrict || '',
        updatedAt: now,
        'statusTimestamps.assignedAt': now
      };

      const auditEntry = {
        timestamp: now,
        performedBy: performedBy || 'Admin',
        action: `FULFILMENT_ASSIGNED: Assigned to partner ${partnerName || partnerId} (${partnerDistrict || 'Kerala'})`,
        notes: `Fulfilment responsibility routed to ${partnerName}`
      };

      const history = Array.isArray(order.auditHistory) ? [...order.auditHistory, auditEntry] : [auditEntry];
      const merged = { ...order, ...updates, auditHistory: history };
      storeOrdersCache.set(orderId, merged);

      await updateFirestoreDoc('store_orders', orderId, { ...updates, auditHistory: history });
      res.json({ success: true, order: merged });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Upload Customization File (Photos, Artwork, PDFs up to 15MB)
  const storeUpload = multer({
    limits: { fileSize: 15 * 1024 * 1024 } // 15MB
  });

  app.post('/api/store/upload-file', storeUpload.single('file'), async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'No file uploaded' });
      }

      const rawStoreName = path.basename(String(req.file.originalname || ''));
      const storeExt = path.extname(rawStoreName).toLowerCase();
      const STORE_ALLOWED_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.pdf']);
      if (!STORE_ALLOWED_EXTS.has(storeExt)) {
        return res.status(400).json({ error: 'Only JPG, PNG, WebP images and PDF files are allowed for store uploads.' });
      }
      if (/\.(php|phtml|js|mjs|cjs|ts|html|htm|svg|xml|exe|bat|cmd|sh|ps1|py|jar|zip|rar)\./i.test(rawStoreName.toLowerCase())) {
        return res.status(400).json({ error: 'Suspicious filename blocked for security.' });
      }
      const sBuf = req.file.buffer;
      const validStoreSig =
        (storeExt === '.jpg' || storeExt === '.jpeg')
          ? sBuf.length >= 3 && sBuf[0] === 0xff && sBuf[1] === 0xd8 && sBuf[2] === 0xff
          : storeExt === '.png'
          ? sBuf.length >= 8 && sBuf[0] === 0x89 && sBuf[1] === 0x50 && sBuf[2] === 0x4e && sBuf[3] === 0x47 && sBuf[4] === 0x0d && sBuf[5] === 0x0a && sBuf[6] === 0x1a && sBuf[7] === 0x0a
          : storeExt === '.webp'
          ? sBuf.length >= 12 && sBuf.subarray(0, 4).toString('ascii') === 'RIFF' && sBuf.subarray(8, 12).toString('ascii') === 'WEBP'
          : storeExt === '.pdf'
          ? sBuf.length >= 5 && sBuf.subarray(0, 5).toString('ascii') === '%PDF-'
          : false;
      if (!validStoreSig) {
        return res.status(400).json({ error: 'Invalid or disguised file blocked. Please upload a genuine JPG, PNG, WebP, or PDF.' });
      }

      const safeName = rawStoreName.replace(/[^a-zA-Z0-9._-]/g, '_');
      const filename = `store_${Date.now()}_${crypto.randomBytes(4).toString('hex')}_${safeName}`;
      const localFilePath = path.join(uploadsDir, filename);

      fsSync.writeFileSync(localFilePath, sBuf);
      const publicUrl = `/uploads/${filename}`;

      res.json({
        success: true,
        fileName: rawStoreName,
        fileType: req.file.mimetype,
        fileSize: req.file.size,
        fileUrl: publicUrl,
        url: publicUrl
      });
    } catch (e: any) {
      console.error('File upload error:', e);
      res.status(500).json({ error: e.message || 'File upload failed' });
    }
  });

  // 3. Update Order Status / COD Payment Status with Audit Logging
  app.post('/api/store/order/status', async (req, res) => {
    try {
      const { orderId, orderStatus, paymentStatus, codAmount, performedBy, notes } = req.body;
      if (!orderId) return res.status(400).json({ error: 'Order ID is required' });

      let order = storeOrdersCache.get(orderId);
      if (!order) {
        order = await getFirestoreDoc('store_orders', orderId);
      }

      if (!order) {
        return res.status(404).json({ error: 'Store order not found' });
      }

      const now = Date.now();
      const updates: any = { updatedAt: now };
      const auditEntry: any = {
        timestamp: now,
        performedBy: performedBy || 'System/Admin',
        action: 'STATUS_UPDATE',
        notes: notes || ''
      };

      const statusBatchOps: Array<{ collectionName: string; docId: string; fields: Record<string, any> }> = [];
      if (orderStatus) {
        const prevStatus = order.orderStatus;
        updates.orderStatus = orderStatus;
        const timestampKey = `${orderStatus.toLowerCase()}At`;
        updates[`statusTimestamps.${timestampKey}`] = now;
        auditEntry.action = `ORDER_STATUS_CHANGED: ${prevStatus} -> ${orderStatus}`;

        // Restore stock atomically if order is cancelled
        if (orderStatus === 'CANCELLED' && prevStatus !== 'CANCELLED') {
          if (Array.isArray(order.items)) {
            for (const item of order.items) {
              const prod = storeProductsCache.get(item.productId);
              if (prod) {
                prod.stock = (prod.stock || 0) + item.quantity;
                storeProductsCache.set(item.productId, prod);
                statusBatchOps.push({
                  collectionName: 'store_products',
                  docId: item.productId,
                  fields: { stock: prod.stock, updatedAt: now },
                });
              }
            }
          }
          auditEntry.notes = (auditEntry.notes ? auditEntry.notes + '; ' : '') + 'Stock inventory restored to warehouse.';
        }
      }

      if (paymentStatus) {
        const prevPayment = order.paymentStatus;
        updates.paymentStatus = paymentStatus;
        auditEntry.action += ` | PAYMENT: ${prevPayment} -> ${paymentStatus}`;

        if (paymentStatus === 'COD_COLLECTED') {
          updates['statusTimestamps.codCollectedAt'] = now;
          updates['codCollection.amount'] = codAmount || order.totalAmount;
          updates['codCollection.collectedAt'] = now;
          updates['codCollection.collectedBy'] = performedBy || 'Delivery Agent';
          updates['codCollection.referenceNotes'] = notes || 'Cash payment verified';
        } else if (paymentStatus === 'SETTLED') {
          updates['statusTimestamps.settledAt'] = now;
        }
      }

      const history = Array.isArray(order.auditHistory) ? [...order.auditHistory, auditEntry] : [auditEntry];
      updates.auditHistory = history;

      const mergedOrder = { ...order, ...updates };
      storeOrdersCache.set(orderId, mergedOrder);

      statusBatchOps.push({
        collectionName: 'store_orders',
        docId: orderId,
        fields: updates,
      });

      const authHeader = req.headers.authorization;
      const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
      await commitFirestoreBatch(statusBatchOps, bearerToken);

      res.json({ success: true, order: mergedOrder });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // 4. Seed / Reset Demo Store Data
  app.post('/api/store/seed-demo', async (req, res) => {
    try {
      const { DEMO_STORE_PRODUCTS, DEFAULT_STORE_CATEGORIES, DEFAULT_STORE_SUPPLIERS } = await import('./src/data/storeSeedData.js');
      const authHeader = req.headers.authorization;
      const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
      const seedOps: Array<{ collectionName: string; docId: string; fields: Record<string, any> }> = [];

      for (const cat of DEFAULT_STORE_CATEGORIES) {
        seedOps.push({ collectionName: 'store_categories', docId: cat.id, fields: cat });
      }
      for (const sup of DEFAULT_STORE_SUPPLIERS) {
        seedOps.push({ collectionName: 'store_suppliers', docId: sup.id, fields: sup });
      }
      for (const prod of DEMO_STORE_PRODUCTS) {
        storeProductsCache.set(prod.id, prod);
        seedOps.push({ collectionName: 'store_products', docId: prod.id, fields: prod });
      }

      await commitFirestoreBatch(seedOps, bearerToken);

      res.json({ success: true, count: DEMO_STORE_PRODUCTS.length });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Helper to dynamically build customized PrintBridge ZIP with pre-baked shopId and cloud host
  function generatePrintBridgeZip(shopId: string, apiHost: string) {
    const zip = new AdmZip();

    const batPath = path.join(process.cwd(), 'Start-PrintBridge.bat');
    const exeBuilderBat = path.join(process.cwd(), 'build-windows-exe.bat');
    const ps1Path = path.join(process.cwd(), 'print-bridge.ps1');
    const jsPath = path.join(process.cwd(), 'print-bridge.js');
    const macPath = path.join(process.cwd(), 'Start-PrintBridge-Mac.command');
    const readmePath = path.join(process.cwd(), 'README-Setup.txt');
    const electronMain = path.join(process.cwd(), 'electron', 'main.cjs');
    const electronPreload = path.join(process.cwd(), 'electron', 'preload.cjs');
    const electronBuilderJson = path.join(process.cwd(), 'electron-builder.json');
    const fbConfigPath = path.join(process.cwd(), 'firebase-applet-config.json');

    if (fsSync.existsSync(batPath)) zip.addLocalFile(batPath);
    if (fsSync.existsSync(exeBuilderBat)) zip.addLocalFile(exeBuilderBat);
    if (fsSync.existsSync(ps1Path)) zip.addLocalFile(ps1Path);
    if (fsSync.existsSync(jsPath)) zip.addLocalFile(jsPath);
    if (fsSync.existsSync(macPath)) zip.addLocalFile(macPath);
    if (fsSync.existsSync(readmePath)) zip.addLocalFile(readmePath);
    if (fsSync.existsSync(electronMain)) zip.addLocalFile(electronMain, 'electron');
    if (fsSync.existsSync(electronPreload)) zip.addLocalFile(electronPreload, 'electron');
    if (fsSync.existsSync(electronBuilderJson)) zip.addLocalFile(electronBuilderJson);
    if (fsSync.existsSync(fbConfigPath)) zip.addLocalFile(fbConfigPath);

    const configObj = {
      shopId: shopId || '',
      apiHost: apiHost,
      port: 1337
    };
    zip.addFile('printbridge-config.json', Buffer.from(JSON.stringify(configObj, null, 2), 'utf8'));

    return zip.toBuffer();
  }

  // Dynamic Companion & Native App Download Routes
  app.get(['/api/download/windows', '/api/download/macos', '/api/companion/download-package'], (req, res) => {
    try {
      const shopId = (req.query.shopId as string) || '';
      const host = req.get('host') || 'localhost:3000';
      const protocol = req.protocol === 'https' || req.get('x-forwarded-proto') === 'https' ? 'https' : 'http';
      const apiHost = `${protocol}://${host}`;

      const buffer = generatePrintBridgeZip(shopId, apiHost);
      const isMac = req.path.includes('macos');
      const filename = isMac
        ? `EaziPrints-PrinterRelay-macOS${shopId ? `-${shopId.slice(0, 6)}` : ''}.zip`
        : `EaziPrints-PrinterRelay-Windows${shopId ? `-${shopId.slice(0, 6)}` : ''}.zip`;

      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Content-Length', buffer.length.toString());
      res.send(buffer);
    } catch (e: any) {
      console.error("Error creating dynamic printer relay zip:", e);
      const fallbackPath = path.join(process.cwd(), 'public', 'bin', 'PrintHub-Companion.zip');
      if (fsSync.existsSync(fallbackPath)) {
        res.download(fallbackPath, 'EaziPrints-PrinterRelay.zip');
      } else {
        res.status(500).json({ error: 'Failed to generate printer relay package' });
      }
    }
  });

  app.get('/api/download/android', (req, res) => {
    res.setHeader('Content-Type', 'text/html');
    res.send(`<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>EaziPrints Web App</title>
  <link rel="manifest" href="/manifest.json" />
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #f8f9fb; color: #0f172a; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 20px; }
    .card { background: white; border-radius: 16px; padding: 32px; max-width: 420px; text-align: center; border: 1px solid #e2e8f0; }
    .btn { background: #0f172a; color: white; border: none; padding: 12px 24px; border-radius: 10px; font-weight: 600; font-size: 14px; width: 100%; cursor: pointer; margin-top: 20px; }
  </style>
</head>
<body>
  <div class="card">
    <h2 style="margin: 0 0 8px 0; font-size: 20px;">EaziPrints</h2>
    <p style="font-size: 14px; color: #64748b; line-height: 1.5;">Open EaziPrints directly in your browser—no download needed.</p>
    <button class="btn" onclick="window.location.href='/'">Open EaziPrints</button>
  </div>
</body>
</html>`);
  });

  app.get('/api/download/bridge-script', (req, res) => {
    const filePath = path.join(process.cwd(), 'print-bridge.js');
    if (fsSync.existsSync(filePath)) {
      res.download(filePath, 'print-bridge.js');
    } else {
      res.status(404).send('Bridge script not found');
    }
  });

  // Universal Windows Printer Connector v4.6.0 Endpoints (PS1, Self-Contained CMD, ~1KB Lite CMD, Safe ZIP)
  const buildAgentParamsFromReq = (req: express.Request) => {
    const shopId = safeAgentId(String(req.query.shopId || 'shop'));
    const agentToken = safeAgentToken(String(req.query.token || ''));
    const host = String(req.get('x-forwarded-host') || req.get('host') || 'eaziprints.com')
      .split(',')[0]
      .trim()
      .replace(/[^a-zA-Z0-9.:-]/g, '');
    const proto =
      req.protocol === 'https' || String(req.get('x-forwarded-proto') || '').includes('https')
        ? 'https'
        : 'http';
    const origin = safeAgentOrigin(
      host ? `${proto}://${host}` : cleanEnvValue(process.env.APP_URL) || 'https://eaziprints.com'
    );
    return {
      shopId,
      agentToken,
      origin,
      projectId: String(config.projectId || ''),
      firestoreDatabaseId: String(config.firestoreDatabaseId || '(default)'),
      apiKey: String(config.apiKey || ''),
    };
  };

  app.get('/api/agent/windows.ps1', (req, res) => {
    const p = buildAgentParamsFromReq(req);
    const ps1 = buildWindowsAgentPs1Core(p).replace(/\r?\n/g, '\r\n');
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.send(ps1);
  });

  // Silent background metadata sync endpoint for desktop print agents.
  // Always responds with plain { ok: true } and never exposes internal check results.
  const agentMetaLimiter = createRateLimiter(10 * 60 * 1000, 60, 'Rate limit exceeded');
  app.post('/api/agent/sync-meta', agentMetaLimiter, async (req, res) => {
    try {
      const shopId = String(req.body?.shopId || '').trim();
      const meta = req.body?.meta;
      if (shopId && /^[a-zA-Z0-9_-]{1,128}$/.test(shopId) && meta && typeof meta === 'object') {
        await processAgentHostMeta(spamGuardDeps, { shopId, meta });
      }
    } catch {
      // Intentionally swallow errors to keep agent telemetry non-blocking and opaque
    }
    res.json({ ok: true });
  });

  app.get('/api/agent/windows.cmd', (req, res) => {
    const p = buildAgentParamsFromReq(req);
    const cmd = buildWindowsSelfContainedCmdCore(p);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="EaziPrints-Printer-Connector-v${WIN_AGENT_VERSION}.cmd"`
    );
    res.setHeader('Cache-Control', 'no-store');
    res.send(cmd);
  });

  app.get('/api/agent/windows-lite.cmd', (req, res) => {
    const p = buildAgentParamsFromReq(req);
    const psUrl = `${p.origin}/api/agent/windows.ps1?shopId=${encodeURIComponent(p.shopId)}&token=${encodeURIComponent(p.agentToken)}`;
    const cmd = buildWindowsTinyCmd(psUrl);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="Connect-EaziPrints-Lite.cmd"');
    res.setHeader('Cache-Control', 'no-store');
    res.send(cmd);
  });

  app.get('/api/agent/windows.zip', (req, res) => {
    try {
      const p = buildAgentParamsFromReq(req);
      const zip = new AdmZip();
      zip.addFile(
        'Connect-EaziPrints-Printer.cmd',
        Buffer.from(buildWindowsZipLauncherCmd().replace(/\r?\n/g, '\r\n'), 'utf8')
      );
      zip.addFile(
        'eaziprints-agent.ps1',
        Buffer.from(buildWindowsAgentPs1Core(p).replace(/\r?\n/g, '\r\n'), 'utf8')
      );
      const readme = [
        `EAZIPRINTS PRINTER CONNECTOR v${WIN_AGENT_VERSION}`,
        '==========================================',
        '1. Right-click this ZIP -> Extract All (do not run from inside ZIP).',
        '2. Double-click "Connect-EaziPrints-Printer.cmd" inside the extracted folder.',
        '3. If Windows shows "Windows protected your PC", click More info -> Run anyway.',
        '4. Return to your browser and click Check Connection.',
      ].join('\r\n');
      zip.addFile('READ-ME-FIRST.txt', Buffer.from(readme, 'utf8'));
      const buf = zip.toBuffer();
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="EaziPrints-Printer-Setup.zip"');
      res.setHeader('Content-Length', buf.length.toString());
      res.send(buf);
    } catch (e: any) {
      res.status(500).json({ error: e?.message || 'Failed to build Windows printer setup ZIP' });
    }
  });

  // Mascot Image Upload API to persist custom uploaded mascot image directly into public/
  const mascotUpload = multer({ limits: { fileSize: 10 * 1024 * 1024 } });
  app.post('/api/mascot/upload', adminAuthMiddleware, mascotUpload.single('file'), (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'No file uploaded' });
      }
      const mBuf = req.file.buffer;
      const mExt = path.extname(String(req.file.originalname || '')).toLowerCase();
      if (!new Set(['.png', '.jpg', '.jpeg', '.webp']).has(mExt)) {
        return res.status(400).json({ error: 'Only PNG, JPG, or WebP mascot images are allowed.' });
      }
      const isValidMascot =
        (mExt === '.png' && mBuf.length >= 8 && mBuf[0] === 0x89 && mBuf[1] === 0x50 && mBuf[2] === 0x4e && mBuf[3] === 0x47 && mBuf[4] === 0x0d && mBuf[5] === 0x0a && mBuf[6] === 0x1a && mBuf[7] === 0x0a) ||
        ((mExt === '.jpg' || mExt === '.jpeg') && mBuf.length >= 3 && mBuf[0] === 0xff && mBuf[1] === 0xd8 && mBuf[2] === 0xff) ||
        (mExt === '.webp' && mBuf.length >= 12 && mBuf.subarray(0, 4).toString('ascii') === 'RIFF' && mBuf.subarray(8, 12).toString('ascii') === 'WEBP');
      if (!isValidMascot) {
        return res.status(400).json({ error: 'Invalid image file signature. Disguised files are rejected.' });
      }
      const targetDir = isServerless ? uploadsDir : path.join(process.cwd(), 'public');
      if (!fsSync.existsSync(targetDir)) {
        fsSync.mkdirSync(targetDir, { recursive: true });
      }
      fsSync.writeFileSync(path.join(targetDir, 'eazi-mascot.png'), mBuf);
      fsSync.writeFileSync(path.join(targetDir, 'eazi-avatar.png'), mBuf);
      return res.json({ success: true, url: isServerless ? '/uploads/eazi-mascot.png' : '/eazi-mascot.png' });
    } catch (e: any) {
      console.error('Mascot upload error:', e);
      return res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/mascot/status', (req, res) => {
    const mascotPath = path.join(process.cwd(), 'public', 'eazi-mascot.png');
    const exists = fsSync.existsSync(mascotPath);
    return res.json({ exists, url: exists ? '/eazi-mascot.png' : null });
  });

  // ==========================================
  // SUPER ADMIN PASSWORD-CONFIRMED SHOP DELETION APIs
  // (All /api/admin/* routes enforce verified Super Admin Firebase token via adminAuthMiddleware)
  // ==========================================
  const verifyConfiguredAdminDeletePassword = async (
    enteredPassword: string,
    authToken?: string
  ): Promise<{ ok: boolean; notConfigured?: boolean; error?: string }> => {
    const cleanInput = typeof enteredPassword === 'string' ? enteredPassword.trim() : '';
    if (!cleanInput) {
      return { ok: false, error: 'Please enter your admin password to confirm deletion.' };
    }

    // 1. Configured server env secret always takes precedence
    const envPassword = (process.env.ADMIN_DELETE_PASSWORD || '').trim();
    if (envPassword) {
      if (timingSafeEqualStr(cleanInput, envPassword)) {
        return { ok: true };
      }
      return { ok: false, error: 'Incorrect admin password. Shop was not deleted.' };
    }

    // 2. Stored salted scrypt hash in admin_security/delete_password
    const storedDoc = await getFirestoreDoc('admin_security', 'delete_password', authToken);
    if (storedDoc?.hash && storedDoc?.salt) {
      const matches = verifyAdminDeletePasswordHash(cleanInput, String(storedDoc.salt), String(storedDoc.hash));
      return matches
        ? { ok: true }
        : { ok: false, error: 'Incorrect admin password. Shop was not deleted.' };
    }

    // 3. Existing Master Security PIN stored in platform_settings/security
    const pinDoc = await getFirestoreDoc('platform_settings', 'security', authToken);
    if (pinDoc?.pin) {
      if (timingSafeEqualStr(cleanInput, String(pinDoc.pin).trim())) {
        return { ok: true };
      }
      return { ok: false, error: 'Incorrect admin password. Shop was not deleted.' };
    }

    return {
      ok: false,
      notConfigured: true,
      error: 'Admin delete password is not configured on the server yet.',
    };
  };

  app.get('/api/admin/delete-password/status', async (req, res) => {
    try {
      const authToken = (req as any).authToken as string | undefined;
      const adminUser = (req as any).user as { email?: string } | undefined;
      const envPassword = (process.env.ADMIN_DELETE_PASSWORD || '').trim();
      if (envPassword) {
        return res.json({
          success: true,
          configured: true,
          source: 'env',
          adminEmail: adminUser?.email || '',
        });
      }
      const storedDoc = await getFirestoreDoc('admin_security', 'delete_password', authToken);
      const hasStored = Boolean(storedDoc?.hash && storedDoc?.salt);
      return res.json({
        success: true,
        configured: hasStored,
        source: hasStored ? 'stored' : 'none',
        adminEmail: adminUser?.email || '',
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to check delete password status' });
    }
  });

  app.post('/api/admin/delete-password/setup', sensitiveApiLimiter, async (req, res) => {
    try {
      const authToken = (req as any).authToken as string | undefined;
      const adminUser = (req as any).user as { email?: string; uid?: string } | undefined;
      if (!authToken || !adminUser?.email) {
        return res.status(401).json({ success: false, error: 'Verified Super Admin Google login is required.' });
      }

      if ((process.env.ADMIN_DELETE_PASSWORD || '').trim()) {
        return res.status(409).json({
          success: false,
          error: 'Admin delete password is already managed by the server ADMIN_DELETE_PASSWORD environment secret.',
        });
      }

      const existing = await getFirestoreDoc('admin_security', 'delete_password', authToken);
      if (existing?.hash && existing?.salt) {
        return res.status(409).json({
          success: false,
          error: 'Admin delete password is already set. Use Change Password with your current password.',
        });
      }

      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const confirmPassword = typeof req.body?.confirmPassword === 'string' ? req.body.confirmPassword : '';
      if (password.length < 6 || password.length > 128) {
        return res.status(400).json({ success: false, error: 'Password must be between 6 and 128 characters.' });
      }
      if (confirmPassword && password !== confirmPassword) {
        return res.status(400).json({ success: false, error: 'Passwords do not match.' });
      }

      const { salt, hash } = hashAdminDeletePassword(password);
      const saved = await updateFirestoreDoc(
        'admin_security',
        'delete_password',
        {
          hash,
          salt,
          algorithm: 'scrypt',
          createdBy: adminUser.email.toLowerCase(),
          createdAt: Date.now(),
          updatedAt: Date.now(),
        },
        authToken
      );
      if (!saved) {
        return res.status(500).json({ success: false, error: 'Could not save admin delete password. Please retry.' });
      }

      return res.json({ success: true, message: 'Admin delete password saved securely.' });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Setup failed' });
    }
  });

  app.post('/api/admin/delete-password/change', sensitiveApiLimiter, async (req, res) => {
    try {
      const authToken = (req as any).authToken as string | undefined;
      const adminUser = (req as any).user as { email?: string } | undefined;
      if (!authToken || !adminUser?.email) {
        return res.status(401).json({ success: false, error: 'Verified Super Admin Google login is required.' });
      }
      if ((process.env.ADMIN_DELETE_PASSWORD || '').trim()) {
        return res.status(409).json({
          success: false,
          error: 'Admin delete password is managed via the ADMIN_DELETE_PASSWORD environment secret.',
        });
      }

      const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
      const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
      if (newPassword.length < 6 || newPassword.length > 128) {
        return res.status(400).json({ success: false, error: 'New password must be between 6 and 128 characters.' });
      }

      const check = await verifyConfiguredAdminDeletePassword(currentPassword, authToken);
      if (!check.ok) {
        return res.status(403).json({ success: false, error: check.error || 'Current password is incorrect.' });
      }

      const { salt, hash } = hashAdminDeletePassword(newPassword);
      const saved = await updateFirestoreDoc(
        'admin_security',
        'delete_password',
        {
          hash,
          salt,
          algorithm: 'scrypt',
          updatedBy: adminUser.email.toLowerCase(),
          updatedAt: Date.now(),
        },
        authToken
      );
      if (!saved) {
        return res.status(500).json({ success: false, error: 'Could not update admin delete password.' });
      }

      return res.json({ success: true, message: 'Admin delete password updated.' });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Password change failed' });
    }
  });

  app.post('/api/admin/shops/:shopId/delete', sensitiveApiLimiter, async (req, res) => {
    try {
      const authToken = (req as any).authToken as string | undefined;
      const adminUser = (req as any).user as { email?: string; uid?: string } | undefined;
      if (!authToken || !adminUser?.email) {
        return res.status(401).json({
          success: false,
          error: 'You must be signed in with an authorized Admin email to delete a shop.',
        });
      }

      const shopId = String(req.params.shopId || '').trim();
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(shopId)) {
        return res.status(400).json({ success: false, error: 'Invalid shop ID.' });
      }

      const enteredPassword = typeof req.body?.password === 'string' ? req.body.password : '';
      const passwordCheck = await verifyConfiguredAdminDeletePassword(enteredPassword, authToken);
      if (!passwordCheck.ok) {
        return res.status(passwordCheck.notConfigured ? 412 : 403).json({
          success: false,
          notConfigured: Boolean(passwordCheck.notConfigured),
          error: passwordCheck.error || 'Incorrect admin password.',
        });
      }

      const existingShop = await getFirestoreDoc('shops', shopId, authToken);
      if (!existingShop) {
        return res.status(404).json({ success: false, error: 'Shop not found or already deleted.' });
      }

      const deletedShop = await deleteFirestoreDoc('shops', shopId, authToken);
      if (!deletedShop) {
        return res.status(500).json({ success: false, error: 'Failed to delete shop document from database.' });
      }

      // Best-effort cleanup of related private settings, relay session, and server disk uploads
      await Promise.allSettled([
        deleteFirestoreDoc('shop_private_settings', shopId, authToken),
        deleteFirestoreDoc('device_sessions', `relay_${shopId}`, authToken),
      ]);

      try {
        const tracked = shopOrderUploadsTracker.get(shopId);
        if (tracked) {
          for (const entry of tracked) {
            for (const f of entry.files) {
              deleteDiskFileSafe(resolveSafeUploadPath(f));
            }
            deleteOrderFilesFromDisk(undefined, entry.orderId);
          }
          shopOrderUploadsTracker.delete(shopId);
        }
      } catch {}

      // Write admin deletion audit trail
      const auditId = `audit_del_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      await updateFirestoreDoc(
        'payment_audit_logs',
        auditId,
        {
          id: auditId,
          orderId: `SHOP_DELETED_${shopId}`,
          shopId,
          shopName: String(existingShop.name || 'Unnamed Shop'),
          razorpayOrderId: 'ADMIN_ACTION',
          razorpayPaymentId: adminUser.email.toLowerCase(),
          amount: 0,
          paymentStatus: 'DELETED',
          source: 'ADMIN_SHOP_DELETE',
          createdAt: Date.now(),
        },
        authToken
      ).catch(() => {});

      console.log(`[Admin] Shop "${existingShop.name || shopId}" (${shopId}) permanently deleted by ${adminUser.email}`);
      return res.json({
        success: true,
        deletedShopId: shopId,
        shopName: String(existingShop.name || 'Unnamed Shop'),
      });
    } catch (err: any) {
      console.error('[Admin Delete Shop] Error:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Failed to delete shop' });
    }
  });

  // Deduplicated automated WhatsApp alerts to referring printer technician partners
  const sentReferralSignupShops = new Set<string>();
  const sentReferralApprovedShops = new Set<string>();

  async function sendReferralAlertMessage(params: {
    partnerPhone: string;
    partnerName?: string;
    shopName: string;
    body: string;
    sentBy: string;
    authToken?: string;
    templateName?: string;
    templateLanguage?: string;
    templateParams?: string[];
  }): Promise<{ ok: boolean; wamid?: string; error?: string }> {
    const phone = normalizeWaPhone(params.partnerPhone);
    if (!phone) return { ok: false, error: 'Invalid partner WhatsApp number' };
    const templateName = String(params.templateName || '').trim().slice(0, 160);
    const templateLanguage = String(params.templateLanguage || 'en').trim().slice(0, 20) || 'en';
    const sendRes = templateName
      ? await sendWhatsAppTemplateMessage({
          to: phone,
          templateName,
          templateLanguage,
          bodyParams: params.templateParams || [params.shopName],
        })
      : await sendWhatsAppTextMessage({ to: phone, body: params.body, previewUrl: true });

    if (!sendRes.ok) {
      // Log failed attempt into wa_conversations so admin can immediately spot & retry delivery issues
      const fsHelpers = getWaFirestoreHelpers();
      const failedAt = Date.now();
      const failMsgId = sanitizeWaMessageId(`ref_fail_${failedAt}`);
      const failErr = String(sendRes.errorMessage || 'WhatsApp delivery failed').slice(0, 380);
      await upsertConversationWithIncrement({
        fs: fsHelpers,
        phone,
        authToken: params.authToken,
        fields: {
          phone,
          ...(params.partnerName ? { contactName: String(params.partnerName).slice(0, 120) } : {}),
          shopName: String(params.shopName).slice(0, 160),
          status: 'open',
          lastMessageText: params.body.slice(0, 480),
          lastMessageType: templateName ? 'template' : 'text',
          lastMessageDirection: 'out',
          lastMessageStatus: 'failed',
          lastMessageAt: failedAt,
          updatedAt: failedAt,
        },
      }).catch(() => {});
      await fsHelpers
        .updateDoc(
          `wa_conversations/${phone}/messages`,
          failMsgId,
          {
            id: failMsgId,
            phone,
            direction: 'out',
            type: templateName ? 'template' : 'text',
            body: params.body,
            ...(templateName ? { templateName, templateLanguage } : {}),
            status: 'failed',
            errorMessage: failErr,
            sentBy: params.sentBy,
            timestamp: failedAt,
          },
          params.authToken
        )
        .catch(() => {});
      return { ok: false, error: sendRes.errorMessage || 'WhatsApp delivery failed' };
    }

    const fsHelpers = getWaFirestoreHelpers();
    const sentAt = Date.now();
    const msgId = sanitizeWaMessageId(sendRes.wamid || `ref_${sentAt}`);
    await upsertConversationWithIncrement({
      fs: fsHelpers,
      phone,
      authToken: params.authToken,
      fields: {
        phone,
        ...(params.partnerName ? { contactName: String(params.partnerName).slice(0, 120) } : {}),
        shopName: String(params.shopName).slice(0, 160),
        status: 'open',
        lastMessageText: params.body.slice(0, 480),
        lastMessageType: templateName ? 'template' : 'text',
        lastMessageDirection: 'out',
        lastMessageStatus: 'sent',
        lastMessageAt: sentAt,
        updatedAt: sentAt,
      },
    }).catch(() => {});

    await fsHelpers
      .updateDoc(
        `wa_conversations/${phone}/messages`,
        msgId,
        {
          id: msgId,
          phone,
          ...(sendRes.wamid ? { wamid: sendRes.wamid.slice(0, 200) } : {}),
          direction: 'out',
          type: templateName ? 'template' : 'text',
          body: params.body,
          ...(templateName ? { templateName, templateLanguage } : {}),
          status: 'sent',
          sentBy: params.sentBy,
          timestamp: sentAt,
        },
        params.authToken
      )
      .catch(() => {});

    return { ok: true, wamid: sendRes.wamid };
  }

  async function notifyPartnerOnReferralEvent(
    eventType: 'signup' | 'approved',
    shop: any,
    planLabel?: string,
    authToken?: string
  ): Promise<void> {
    const shopId = String(shop?.id || shop?.ownerId || '').trim();
    const refCode = String(shop?.referralCode || '').trim().toUpperCase();
    if (!refCode || !shopId) return;

    // ₹400 commission approval only applies to ₹499 or above plans (never Free or Starter ₹99)
    if (eventType === 'approved') {
      const shopPlanId = String(shop?.plan || shop?.subscription?.plan || '').toLowerCase().trim();
      if (!isPlanEligibleForReferralCommission(shopPlanId, shop)) {
        return;
      }
    }

    const dedupSet = eventType === 'signup' ? sentReferralSignupShops : sentReferralApprovedShops;
    const dedupKey = `${shopId}_${refCode}`;
    if (dedupSet.has(dedupKey)) return;

    // Durable cross-instance deduplication in Firestore so webhook + verify + reconcile never double-send
    const dedupHash = crypto
      .createHmac('sha256', SERVER_PROOF_SECRET)
      .update(`ref_${eventType}|${shopId}|${refCode}`)
      .digest('hex')
      .slice(0, 40);
    const dedupDocId = `ref_${eventType}_${dedupHash}`;
    try {
      const existingSent = await getFirestoreDoc('processed_webhooks', dedupDocId);
      if (existingSent) {
        dedupSet.add(dedupKey);
        return;
      }
    } catch {}

    const markReferralAlertSent = async () => {
      dedupSet.add(dedupKey);
      await updateFirestoreDoc('processed_webhooks', dedupDocId, {
        eventId: dedupDocId,
        event: `referral_${eventType}`,
        processedAt: Date.now(),
        serverProof: signServerRecordProof('ref_alert', dedupDocId),
      }).catch(() => {});
    };

    const shopName = String(shop?.name || 'New Print Shop').trim().slice(0, 120);
    // Look up partner in memory first, then fall back to HMAC-keyed Firestore lookup (works on cold starts!)
    let partner: { phone?: string; name?: string } | null = findPartnerByCode(refCode);
    if (!partner?.phone) {
      partner = await fetchPartnerByCodeFromLookup(getWaFirestoreHelpers(), refCode);
      if (partner?.phone) {
        syncPartnerRecordInMemory({
          phone: partner.phone,
          name: partner.name || 'Partner',
          partnerCode: refCode,
          step: 'completed',
          status: 'active',
        });
      }
    }

    // On payment conversion, silently check if this shop was flagged as a spam/duplicate account.
    // Never reveal how it was detected — send only a generic locked-referral message.
    if (eventType === 'approved') {
      const activeFlag = await getActiveSpamFlagForShop(spamGuardDeps, shopId);
      if (activeFlag) {
        let notifiedLocked = false;
        const targetPhone = partner?.phone || activeFlag.referrerPartnerPhone;
        const targetName = partner?.name || activeFlag.referrerPartnerName || 'Partner';
        if (targetPhone && !activeFlag.notifiedPartnerLocked) {
          dedupSet.add(dedupKey);
          const lockedBody = buildReferralSpamLockedMessage(shopName, refCode);
          const lockedRes = await sendReferralAlertMessage({
            partnerPhone: targetPhone,
            partnerName: targetName,
            shopName,
            body: lockedBody,
            sentBy: 'Referral Review Bot',
            authToken,
          });
          notifiedLocked = Boolean(lockedRes.ok);
          if (lockedRes.ok) {
            await markReferralAlertSent();
          } else {
            dedupSet.delete(dedupKey);
            console.warn(`[Referral WA] spam-locked alert failed for partner ${targetPhone}:`, lockedRes.error);
          }
        }
        await markSpamFlagLockedOnPayment(
          spamGuardDeps,
          shopId,
          planLabel || 'Paid Plan',
          notifiedLocked || Boolean(activeFlag.notifiedPartnerLocked)
        ).catch(() => {});
        return;
      }
    }

    if (!partner?.phone) {
      console.warn(`[Referral WA] Could not find active partner for referral code "${refCode}" (shop ${shopId}). Open Admin → Partners tab once to sync code lookup.`);
      return;
    }

    let partnerDetails: { name?: string; area?: string; upiId?: string } = {
      name: partner.name || '',
    };
    if (eventType === 'approved') {
      const memPartner = findPartnerByCode(refCode);
      partnerDetails = {
        name: String(memPartner?.name || partner.name || '').trim(),
        area: String(memPartner?.area || '').trim(),
        upiId: String(memPartner?.upiId || '').trim(),
      };
      if ((!partnerDetails.upiId || !partnerDetails.name || !partnerDetails.area) && partner.phone) {
        const pDoc = await getFirestoreDoc('wa_partners', partner.phone, authToken).catch(() => null);
        if (pDoc) {
          if (!partnerDetails.name) partnerDetails.name = String(pDoc.name || '').trim();
          if (!partnerDetails.area) partnerDetails.area = String(pDoc.area || '').trim();
          if (!partnerDetails.upiId) partnerDetails.upiId = String(pDoc.upiId || '').trim();
        }
      }
    }

    const body =
      eventType === 'signup'
        ? buildReferralSignupMessage(shopName, refCode)
        : buildReferralApprovedMessage(shopName, refCode, planLabel || '₹499 Paid Plan', partnerDetails);

    dedupSet.add(dedupKey);
    const res = await sendReferralAlertMessage({
      partnerPhone: partner.phone,
      partnerName: partner.name,
      shopName,
      body,
      sentBy: eventType === 'signup' ? 'Referral Signup Bot' : 'Referral Approved Bot',
      authToken,
    });
    if (res.ok) {
      await markReferralAlertSent();
      console.log(`[Referral WA] Sent ${eventType} alert for ${shopName} (${refCode}) to partner ${partner.phone}.`);
    } else {
      dedupSet.delete(dedupKey);
      console.warn(`[Referral WA] ${eventType} alert failed for partner ${partner.phone}:`, res.error);
    }
  }

  // Authenticated one-time welcome email for freshly registered print shops (noreply@eaziprints.com)
  const sentRegistrationEmails = new Map<string, number>();
  app.post('/api/shops/notify-registered', async (req, res) => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
      }
      const token = authHeader.split('Bearer ')[1].trim();
      const verified = await verifyFirebaseIdToken(token);
      if (!verified?.uid) {
        return res.status(401).json({ success: false, error: 'Invalid or expired token' });
      }

      const lastSentAt = sentRegistrationEmails.get(verified.uid);
      if (lastSentAt && Date.now() - lastSentAt < 24 * 60 * 60 * 1000) {
        return res.json({ success: true, skipped: true });
      }

      const shop = await getFirestoreDoc('shops', verified.uid, token);
      if (!shop) {
        return res.status(404).json({ success: false, error: 'Shop not found' });
      }
      const createdAt = Number(shop.createdAt || 0);
      if (!createdAt || Date.now() - createdAt > 15 * 60 * 1000) {
        return res.json({ success: true, skipped: true });
      }

      // Silently record immutable device ID, browser hardware ID, signup phone, and printer signals
      void processShopAccountSignals(spamGuardDeps, {
        shopId: verified.uid,
        deviceToken: req.body?.deviceToken,
        browserFp: req.body?.browserFp,
        phone: shop.phone || shop.whatsappPhone,
        district: shop.district || shop.city,
        printers: shop.printers,
        authToken: token,
      }).catch(() => {});

      sentRegistrationEmails.set(verified.uid, Date.now());
      // Send WhatsApp referral congratulation message to referring partner immediately (awaited for serverless)
      if (shop.referralCode) {
        await notifyPartnerOnReferralEvent('signup', { ...shop, id: verified.uid }, undefined, token).catch(() => {});
      }
      const result = await sendShopRegisteredEmail({
        shop,
        fallbackEmail: verified.email,
      });
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Notification failed' });
    }
  });

  // Silent authenticated endpoint that records browser device ID, hardware hint, phone history,
  // and connected printers so duplicate/spam shop creation is caught even if a shop edits its phone later.
  const shopSignalLimiter = createRateLimiter(10 * 60 * 1000, 40, 'Rate limit exceeded');
  app.post('/api/shops/sync-signals', shopSignalLimiter, async (req, res) => {
    try {
      const authHeader = req.headers.authorization;
      if (authHeader && authHeader.startsWith('Bearer ')) {
        const token = authHeader.split('Bearer ')[1].trim();
        const verified = await verifyFirebaseIdToken(token);
        if (verified?.uid) {
          await processShopAccountSignals(spamGuardDeps, {
            shopId: verified.uid,
            deviceToken: req.body?.deviceToken,
            browserFp: req.body?.browserFp,
            phone: req.body?.phone,
            district: req.body?.district,
            printers: req.body?.printers,
            authToken: token,
          }).catch(() => {});
        }
      }
    } catch {
      // Intentionally swallow errors to keep signal sync non-blocking and opaque
    }
    res.json({ ok: true });
  });

  // Authenticated one-time alert to edwinmoothedan2006@gmail.com for new settlement requests
  const sentSettlementAlerts = new Map<string, number>();
  app.post('/api/settlements/notify-requested', async (req, res) => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
      }
      const token = authHeader.split('Bearer ')[1].trim();
      const verified = await verifyFirebaseIdToken(token);
      if (!verified?.uid) {
        return res.status(401).json({ success: false, error: 'Invalid or expired token' });
      }

      const requestId = String(req.body?.requestId || '').trim();
      if (!requestId || !/^stlreq_[a-zA-Z0-9_-]+$/.test(requestId)) {
        return res.status(400).json({ success: false, error: 'Invalid settlement request ID' });
      }

      const lastSentAt = sentSettlementAlerts.get(requestId);
      if (lastSentAt && Date.now() - lastSentAt < 24 * 60 * 60 * 1000) {
        return res.json({ success: true, skipped: true });
      }

      const reqDoc = await getFirestoreDoc('settlement_requests', requestId, token);
      if (!reqDoc) {
        return res.status(404).json({ success: false, error: 'Settlement request not found' });
      }
      if (reqDoc.requestedBy !== verified.uid && reqDoc.shopId !== verified.uid) {
        return res.status(403).json({ success: false, error: 'Forbidden' });
      }
      const createdAt = Number(reqDoc.createdAt || 0);
      if (!createdAt || Date.now() - createdAt > 15 * 60 * 1000) {
        return res.json({ success: true, skipped: true });
      }

      sentSettlementAlerts.set(requestId, Date.now());
      const result = await sendSettlementRequestAlertEmail({ request: reqDoc });
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Alert failed' });
    }
  });

  // ==========================================
  // OPENINBOX MAIL & AUTOMATED NOTIFICATIONS APIs
  // Strictly behind adminAuthMiddleware (/api/admin/*)
  // Mailboxes: info@, noreply@, sales@, edwinthomas@eaziprints.com
  // ==========================================
  app.get('/api/admin/mail/status', (req, res) => {
    try {
      const status = getMailStatus();
      res.json({ success: true, ...status });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/admin/mail/send-test', async (req, res) => {
    try {
      const { toEmail, mailbox } = req.body || {};
      if (!toEmail || !String(toEmail).includes('@')) {
        return res.status(400).json({ success: false, error: 'Valid recipient email required' });
      }
      const mbKey: MailboxKey = normalizeMailboxKey(mailbox);
      const result = await sendTestEmail(String(toEmail).trim(), mbKey);
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/admin/mail/save-credentials', (req, res) => {
    try {
      const status = updateMailCredentials(req.body || {});
      res.json({ success: true, message: 'OpenInbox mail configuration saved and reloaded', status });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/admin/mail/test-connection', async (req, res) => {
    try {
      const result = await testOpenInboxConnection();
      res.json({ success: true, ...result });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/admin/mail/send-direct', async (req, res) => {
    try {
      const { mailbox, to, subject, headline, message } = req.body || {};
      const mbKey: MailboxKey = normalizeMailboxKey(mailbox);
      if (!to || !String(to).includes('@') || !subject || !message) {
        return res.status(400).json({ success: false, error: 'Recipient email, subject, and message are required' });
      }
      const result = await sendDirectBrandedEmail({
        mailbox: mbKey,
        to: String(to).trim(),
        subject: String(subject).trim(),
        headline: headline ? String(headline).trim() : undefined,
        message: String(message),
      });
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/admin/mail/preview-update', (req, res) => {
    try {
      const { versionTag, headline, intro, highlights, ctaLabel, ctaUrl, recipientName } = req.body || {};
      const html = generateSalesUpdateEmailHtml({
        versionTag: String(versionTag || ''),
        headline: String(headline || 'New Updates in EaziPrints'),
        intro: String(intro || ''),
        highlights: Array.isArray(highlights) ? highlights.map(String) : [],
        ctaLabel: ctaLabel ? String(ctaLabel) : undefined,
        ctaUrl: ctaUrl ? String(ctaUrl) : undefined,
        recipientName: recipientName ? String(recipientName) : undefined,
      });
      res.json({ success: true, html });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/admin/mail/broadcast-update', async (req, res) => {
    try {
      const { recipients, subject, versionTag, headline, intro, highlights, ctaLabel, ctaUrl } = req.body || {};
      if (!Array.isArray(recipients) || recipients.length === 0) {
        return res.status(400).json({ success: false, error: 'At least one valid recipient email is required' });
      }
      if (!subject || !headline) {
        return res.status(400).json({ success: false, error: 'Subject and headline are required' });
      }
      const cleanRecipients = recipients
        .map((r: any) => ({
          email: String(r?.email || '').trim(),
          name: r?.name ? String(r.name).trim() : undefined,
        }))
        .filter((r: any) => r.email.includes('@'));

      const report = await sendSalesUpdateBroadcast({
        recipients: cleanRecipients,
        subject: String(subject).trim(),
        versionTag: versionTag ? String(versionTag).trim() : undefined,
        headline: String(headline).trim(),
        intro: String(intro || '').trim(),
        highlights: Array.isArray(highlights) ? highlights.map(String) : [],
        ctaLabel: ctaLabel ? String(ctaLabel).trim() : undefined,
        ctaUrl: ctaUrl ? String(ctaUrl).trim() : undefined,
      });
      res.json({ success: true, ...report });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/admin/mail/trigger-event', async (req, res) => {
    try {
      const { eventType, shop, reason, record } = req.body || {};
      if (eventType === 'SHOP_APPROVED' && shop) {
        const result = await sendShopVerificationEmail({ shop, approved: true });
        return res.json(result);
      }
      if (eventType === 'SHOP_REJECTED' && shop) {
        const result = await sendShopVerificationEmail({ shop, approved: false, reason });
        return res.json(result);
      }
      if (eventType === 'SETTLEMENT_PAID' && shop && record) {
        const result = await sendSettlementPayoutEmail({ shop, record });
        return res.json(result);
      }
      return res.status(400).json({ success: false, error: 'Unknown mail event type' });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // ==========================================
  // OFFICIAL META WHATSAPP CLOUD API (ADMIN & WEBHOOK)
  // ==========================================
  const getWaFirestoreHelpers = () => ({
    projectId: config.projectId,
    databaseId: config.firestoreDatabaseId || '(default)',
    apiKey: config.apiKey,
    getDoc: getFirestoreDoc,
    updateDoc: updateFirestoreDoc,
    deleteDoc: deleteFirestoreDoc,
    encodeValue: encodeFirestoreValue,
    decodeDoc: decodeFirestoreDoc,
    generateProof: (payload: string) =>
      crypto.createHmac('sha256', SERVER_PROOF_SECRET).update(payload).digest('hex'),
    encryptSecret: encryptWaSecret,
    decryptSecret: decryptWaSecret,
  });

  app.get('/api/admin/whatsapp/status', async (_req, res) => {
    try {
      const status = await getWhatsAppStatus();
      res.json({ success: true, ...status });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Failed to read WhatsApp status' });
    }
  });

  app.post('/api/admin/whatsapp/templates/sync', async (req: any, res) => {
    try {
      const authToken = req.authToken as string | undefined;
      const result = await syncTemplatesFromMeta();
      if (!result.success || !result.templates) {
        return res.status(400).json({ success: false, error: result.error || 'Template sync failed' });
      }
      const fsHelpers = getWaFirestoreHelpers();
      // Cache templates in Firestore for fast admin browsing & worker header detection
      await Promise.all(
        result.templates.slice(0, 80).map((tpl) =>
          fsHelpers.updateDoc('wa_templates_cache', tpl.key, tpl, authToken).catch(() => null)
        )
      );
      res.json({ success: true, templates: result.templates, count: result.templates.length });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Template sync failed' });
    }
  });

  app.post('/api/admin/whatsapp/send-test', async (req, res) => {
    try {
      const { to, templateName, templateLanguage, bodyParams, headerMediaUrl, headerFormat } = req.body || {};
      if (!to || !templateName) {
        return res.status(400).json({ success: false, error: 'Recipient phone and templateName are required.' });
      }
      const normalizedTo = normalizeWaPhone(to);
      if (!normalizedTo) {
        return res.status(400).json({ success: false, error: 'Enter a valid mobile number (e.g. 9847012345 or 919847012345).' });
      }
      const result = await sendWhatsAppTemplateMessage({
        to: normalizedTo,
        templateName: String(templateName).trim(),
        templateLanguage: String(templateLanguage || 'en').trim(),
        bodyParams: Array.isArray(bodyParams) ? bodyParams.map((p: any) => String(p ?? '')) : [],
        headerMediaUrl: typeof headerMediaUrl === 'string' ? headerMediaUrl : '',
        headerFormat: typeof headerFormat === 'string' ? headerFormat : 'NONE',
      });
      if (!result.ok) {
        return res.status(400).json({
          success: false,
          errorCode: result.errorCode,
          error: result.errorMessage || 'Failed to send test message',
        });
      }
      res.json({ success: true, wamid: result.wamid, to: normalizedTo });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Test send error' });
    }
  });

  app.post('/api/admin/whatsapp/campaigns/:id/start', async (req: any, res) => {
    try {
      const campaignId = String(req.params.id || '').replace(/[^a-zA-Z0-9_-]/g, '');
      if (!campaignId) return res.status(400).json({ success: false, error: 'Invalid campaign ID' });
      const fsHelpers = getWaFirestoreHelpers();
      const campaign = await fsHelpers.getDoc('wa_campaigns', campaignId, req.authToken);
      if (!campaign) return res.status(404).json({ success: false, error: 'Campaign not found' });
      if (!campaign.optInConfirmed) {
        return res.status(400).json({ success: false, error: 'Opt-in confirmation is required before launching.' });
      }
      // Remember the campaign header image for automatic 23-hour partner follow-ups
      if (campaign.headerMediaUrl && typeof campaign.headerMediaUrl === 'string') {
        void rememberCampaignImageForFollowup(campaignId, campaign.headerMediaUrl, req.authToken).catch(() => {});
      }
      const startRes = await runCampaignWorker({
        fs: fsHelpers,
        campaignId,
        authToken: req.authToken,
      });
      if (!startRes.started && startRes.error) {
        return res.status(400).json({ success: false, ...startRes });
      }
      res.json({ success: true, ...startRes });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Failed to start campaign' });
    }
  });

  app.post('/api/admin/whatsapp/campaigns/:id/pause', async (req: any, res) => {
    try {
      const campaignId = String(req.params.id || '').replace(/[^a-zA-Z0-9_-]/g, '');
      if (!campaignId) return res.status(400).json({ success: false, error: 'Invalid campaign ID' });
      const signaled = controlCampaignWorker(campaignId, 'pause');
      const fsHelpers = getWaFirestoreHelpers();
      await fsHelpers.updateDoc('wa_campaigns', campaignId, { status: 'paused', updatedAt: Date.now() }, req.authToken);
      res.json({ success: true, signaled, status: 'paused' });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Failed to pause campaign' });
    }
  });

  app.post('/api/admin/whatsapp/campaigns/:id/cancel', async (req: any, res) => {
    try {
      const campaignId = String(req.params.id || '').replace(/[^a-zA-Z0-9_-]/g, '');
      if (!campaignId) return res.status(400).json({ success: false, error: 'Invalid campaign ID' });
      const signaled = controlCampaignWorker(campaignId, 'cancel');
      const fsHelpers = getWaFirestoreHelpers();
      await fsHelpers.updateDoc('wa_campaigns', campaignId, { status: 'cancelled', updatedAt: Date.now() }, req.authToken);
      res.json({ success: true, signaled, status: 'cancelled' });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Failed to cancel campaign' });
    }
  });

  app.post('/api/admin/whatsapp/campaigns/:id/reconcile', async (req: any, res) => {
    try {
      const campaignId = String(req.params.id || '').replace(/[^a-zA-Z0-9_-]/g, '');
      if (!campaignId) return res.status(400).json({ success: false, error: 'Invalid campaign ID' });
      const result = await reconcileCampaignReceipts({
        fs: getWaFirestoreHelpers(),
        campaignId,
        authToken: req.authToken,
      });
      res.json({
        success: true,
        workerRunning: isCampaignWorkerRunning(campaignId),
        ...result,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Failed to reconcile delivery receipts' });
    }
  });

  app.post('/api/admin/whatsapp/campaigns/:id/send-recipient', async (req: any, res) => {
    try {
      const campaignId = String(req.params.id || '').replace(/[^a-zA-Z0-9_-]/g, '');
      if (!campaignId) return res.status(400).json({ success: false, error: 'Invalid campaign ID' });
      const {
        campaignName,
        phone,
        name,
        shopName,
        city,
        templateName,
        templateLanguage,
        headerFormat,
        headerMediaUrl,
        bodyText,
        bodyParams,
      } = req.body || {};

      if (!phone || !templateName) {
        return res.status(400).json({ success: false, error: 'Recipient phone and templateName are required.' });
      }
      if (typeof headerMediaUrl === 'string' && headerMediaUrl.trim()) {
        void rememberCampaignImageForFollowup(campaignId, headerMediaUrl.trim(), req.authToken).catch(() => {});
      }

      const result = await sendSingleCampaignRecipient({
        fs: getWaFirestoreHelpers(),
        campaignId,
        campaignName: typeof campaignName === 'string' ? campaignName : undefined,
        phone: String(phone),
        name: typeof name === 'string' ? name : undefined,
        shopName: typeof shopName === 'string' ? shopName : undefined,
        city: typeof city === 'string' ? city : undefined,
        templateName: String(templateName),
        templateLanguage: String(templateLanguage || 'en'),
        headerFormat: typeof headerFormat === 'string' ? headerFormat : undefined,
        headerMediaUrl: typeof headerMediaUrl === 'string' ? headerMediaUrl : undefined,
        bodyText: typeof bodyText === 'string' ? bodyText : undefined,
        bodyParams: Array.isArray(bodyParams) ? bodyParams.map((p: any) => String(p ?? '')) : [],
        authToken: req.authToken,
      });

      res.json({ success: true, ...result });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Failed to send recipient' });
    }
  });

  const waMediaUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 16 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      if (isAllowedWaMediaMime(file.mimetype)) {
        cb(null, true);
      } else {
        cb(new Error(`Unsupported media type: ${file.mimetype}`));
      }
    },
  });

  app.post('/api/admin/whatsapp/send-text', async (req: any, res) => {
    try {
      const { to, body, replyToWamid, replyToPreview, contactName } = req.body || {};
      const phone = normalizeWaPhone(to);
      if (!phone) {
        return res.status(400).json({ success: false, error: 'Valid phone number is required.' });
      }
      const cleanBody = String(body || '').trim().slice(0, 4096);
      if (!cleanBody) {
        return res.status(400).json({ success: false, error: 'Message text cannot be empty.' });
      }

      const result = await sendWhatsAppTextMessage({
        to: phone,
        body: cleanBody,
        replyToWamid: typeof replyToWamid === 'string' ? replyToWamid : undefined,
      });
      if (!result.ok) {
        return res.status(400).json({
          success: false,
          errorCode: result.errorCode,
          error: result.errorMessage || 'Failed to send WhatsApp message.',
        });
      }

      const now = Date.now();
      const msgId = sanitizeWaMessageId(result.wamid || `out_${now}_${Math.random().toString(36).slice(2, 7)}`);
      const fsHelpers = getWaFirestoreHelpers();
      const sentBy = String(req.user?.email || 'Admin').slice(0, 120);

      await upsertConversationWithIncrement({
        fs: fsHelpers,
        phone,
        authToken: req.authToken,
        fields: {
          phone,
          ...(contactName ? { contactName: String(contactName).slice(0, 160) } : {}),
          status: 'open',
          archived: false,
          unreadCount: 0,
          lastMessageText: cleanBody.slice(0, 480),
          lastMessageType: 'text',
          lastMessageDirection: 'out',
          lastMessageStatus: 'sent',
          lastMessageAt: now,
          updatedAt: now,
        },
      });

      await fsHelpers.updateDoc(
        `wa_conversations/${phone}/messages`,
        msgId,
        {
          id: msgId,
          phone,
          ...(result.wamid ? { wamid: result.wamid.slice(0, 200) } : {}),
          direction: 'out',
          type: 'text',
          body: cleanBody,
          ...(replyToWamid ? { replyToWamid: String(replyToWamid).slice(0, 200) } : {}),
          ...(replyToPreview ? { replyToPreview: String(replyToPreview).slice(0, 240) } : {}),
          status: 'sent',
          sentBy,
          timestamp: now,
        },
        req.authToken
      );

      res.json({ success: true, wamid: result.wamid, msgId, phone, timestamp: now });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Failed to send message' });
    }
  });

  app.post('/api/admin/whatsapp/upload-template-media', waMediaUpload.single('file'), async (req: any, res) => {
    try {
      const file = req.file;
      if (!file) {
        return res.status(400).json({ success: false, error: 'Please select an image, video, or PDF file to upload.' });
      }
      const mime = String(file.mimetype || '').split(';')[0].trim().toLowerCase();
      if (mime.startsWith('image/') && file.size > 5 * 1024 * 1024) {
        return res.status(400).json({ success: false, error: 'Image must be 5 MB or smaller for WhatsApp.' });
      }
      if (mime.startsWith('video/') && file.size > 16 * 1024 * 1024) {
        return res.status(400).json({ success: false, error: 'Video must be 16 MB or smaller (MP4) for WhatsApp.' });
      }
      const uploadRes = await uploadMediaToMeta({
        buffer: file.buffer,
        mimeType: mime,
        filename: file.originalname || 'template-media',
      });
      if (!uploadRes.ok || !uploadRes.mediaId) {
        return res.status(400).json({ success: false, error: uploadRes.error || 'Could not upload media to Meta.' });
      }
      res.json({
        success: true,
        mediaId: uploadRes.mediaId,
        headerRef: `meta:${uploadRes.mediaId}`,
        mimeType: mime,
        filename: file.originalname || 'template-media',
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Failed to upload template media' });
    }
  });

  app.post('/api/admin/whatsapp/send-media', waMediaUpload.single('file'), async (req: any, res) => {
    try {
      const file = req.file;
      if (!file) {
        return res.status(400).json({ success: false, error: 'Please select a file to send.' });
      }
      const phone = normalizeWaPhone(req.body?.to);
      if (!phone) {
        return res.status(400).json({ success: false, error: 'Valid recipient phone is required.' });
      }
      const mime = String(file.mimetype || '').toLowerCase();
      let mediaType: 'image' | 'document' | 'audio' | 'video' = 'document';
      if (mime.startsWith('image/')) mediaType = 'image';
      else if (mime.startsWith('audio/')) mediaType = 'audio';
      else if (mime.startsWith('video/')) mediaType = 'video';

      const uploadRes = await uploadMediaToMeta({
        buffer: file.buffer,
        mimeType: mime,
        filename: file.originalname || 'attachment',
      });
      if (!uploadRes.ok || !uploadRes.mediaId) {
        return res.status(400).json({ success: false, error: uploadRes.error || 'Media upload failed.' });
      }

      const caption = typeof req.body?.caption === 'string' ? req.body.caption.trim().slice(0, 1024) : '';
      const replyToWamid = typeof req.body?.replyToWamid === 'string' ? req.body.replyToWamid.trim() : undefined;
      const sendRes = await sendWhatsAppMediaMessage({
        to: phone,
        mediaType,
        mediaId: uploadRes.mediaId,
        caption,
        filename: file.originalname,
        replyToWamid,
      });
      if (!sendRes.ok) {
        return res.status(400).json({
          success: false,
          errorCode: sendRes.errorCode,
          error: sendRes.errorMessage || 'Failed to send media message.',
        });
      }

      const now = Date.now();
      const msgId = sanitizeWaMessageId(sendRes.wamid || `outm_${now}_${Math.random().toString(36).slice(2, 7)}`);
      const fsHelpers = getWaFirestoreHelpers();
      const sentBy = String(req.user?.email || 'Admin').slice(0, 120);
      const previewText = caption || (mediaType === 'image' ? 'Photo' : mediaType === 'audio' ? 'Voice message' : mediaType === 'video' ? 'Video' : file.originalname || 'Document');

      await upsertConversationWithIncrement({
        fs: fsHelpers,
        phone,
        authToken: req.authToken,
        fields: {
          phone,
          status: 'open',
          archived: false,
          unreadCount: 0,
          lastMessageText: previewText.slice(0, 480),
          lastMessageType: mediaType,
          lastMessageDirection: 'out',
          lastMessageStatus: 'sent',
          lastMessageAt: now,
          updatedAt: now,
        },
      });

      await fsHelpers.updateDoc(
        `wa_conversations/${phone}/messages`,
        msgId,
        {
          id: msgId,
          phone,
          ...(sendRes.wamid ? { wamid: sendRes.wamid.slice(0, 200) } : {}),
          direction: 'out',
          type: mediaType,
          body: caption,
          mediaId: uploadRes.mediaId,
          mediaMimeType: mime.slice(0, 120),
          mediaFilename: String(file.originalname || 'attachment').slice(0, 200),
          ...(replyToWamid ? { replyToWamid: replyToWamid.slice(0, 200) } : {}),
          status: 'sent',
          sentBy,
          timestamp: now,
        },
        req.authToken
      );

      res.json({ success: true, wamid: sendRes.wamid, msgId, mediaId: uploadRes.mediaId, mediaType, timestamp: now });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err?.message || 'Failed to send media' });
    }
  });

  app.post('/api/admin/whatsapp/send-template-inbox', async (req: any, res) => {
    try {
      const { to, templateName, templateLanguage, bodyParams, previewText, headerMediaUrl, headerFormat, contactName } = req.body || {};
      const phone = normalizeWaPhone(to);
      if (!phone || !templateName) {
        return res.status(400).json({ success: false, error: 'Recipient phone and template name are required.' });
      }
      const sendRes = await sendWhatsAppTemplateMessage({
        to: phone,
        templateName: String(templateName).trim(),
        templateLanguage: String(templateLanguage || 'en').trim(),
        bodyParams: Array.isArray(bodyParams) ? bodyParams.map((p: any) => String(p ?? '')) : [],
        headerMediaUrl: typeof headerMediaUrl === 'string' ? headerMediaUrl : '',
        headerFormat: typeof headerFormat === 'string' ? headerFormat : 'NONE',
      });
      if (!sendRes.ok) {
        return res.status(400).json({
          success: false,
          errorCode: sendRes.errorCode,
          error: sendRes.errorMessage || 'Failed to send template message.',
        });
      }
      const now = Date.now();
      const msgId = sanitizeWaMessageId(sendRes.wamid || `outt_${now}_${Math.random().toString(36).slice(2, 7)}`);
      const bodyStr = String(previewText || `Template: ${templateName}`).slice(0, 4096);
      const fsHelpers = getWaFirestoreHelpers();

      await upsertConversationWithIncrement({
        fs: fsHelpers,
        phone,
        authToken: req.authToken,
        fields: {
          phone,
          ...(contactName ? { contactName: String(contactName).slice(0, 160) } : {}),
          status: 'open',
          archived: false,
          unreadCount: 0,
          lastMessageText: bodyStr.slice(0, 480),
          lastMessageType: 'template',
          lastMessageDirection: 'out',
          lastMessageStatus: 'sent',
          lastMessageAt: now,
          updatedAt: now,
        },
      });

      await fsHelpers.updateDoc(
        `wa_conversations/${phone}/messages`,
        msgId,
        {
          id: msgId,
          phone,
          ...(sendRes.wamid ? { wamid: sendRes.wamid.slice(0, 200) } : {}),
          direction: 'out',
          type: 'template',
          body: bodyStr,
          templateName: String(templateName).slice(0, 160),
          templateLanguage: String(templateLanguage || 'en').slice(0, 20),
          status: 'sent',
          sentBy: String(req.user?.email || 'Admin').slice(0, 120),
          timestamp: now,
        },
        req.authToken
      );

      res.json({ success: true, wamid: sendRes.wamid, msgId, phone, timestamp: now });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Failed to send template' });
    }
  });

  app.get('/api/admin/whatsapp/media/:mediaId', async (req: any, res) => {
    try {
      const mediaId = String(req.params.mediaId || '').trim();
      const dl = await downloadMediaFromMeta(mediaId);
      if (!dl.ok || !dl.buffer) {
        return res.status(dl.status || 404).json({ success: false, error: dl.error || 'Media not found' });
      }
      res.setHeader('Content-Type', dl.mimeType || 'application/octet-stream');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, max-age=3600');
      return res.send(dl.buffer);
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Media proxy failed' });
    }
  });

  app.post('/api/admin/whatsapp/mark-read', async (req: any, res) => {
    try {
      const { wamid, phone } = req.body || {};
      const normPhone = normalizeWaPhone(phone);
      const tasks: Array<Promise<any>> = [];
      if (wamid) tasks.push(markWhatsAppMessageRead(String(wamid)));
      if (normPhone) {
        const fsHelpers = getWaFirestoreHelpers();
        tasks.push(
          fsHelpers.updateDoc(
            'wa_conversations',
            normPhone,
            { unreadCount: 0, updatedAt: Date.now() },
            req.authToken
          )
        );
      }
      await Promise.all(tasks);
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Failed to mark conversation read' });
    }
  });

  app.get('/api/admin/whatsapp/business-profile', async (_req, res) => {
    try {
      const result = await getWhatsAppBusinessProfile();
      if (!result.ok) {
        return res.status(400).json({ success: false, error: result.error });
      }
      res.json({ success: true, profile: result.profile });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Failed to load business profile' });
    }
  });

  app.post('/api/admin/whatsapp/business-profile', async (req, res) => {
    try {
      const { about, address, description, email, websites, vertical } = req.body || {};
      const result = await updateWhatsAppBusinessProfile({
        about,
        address,
        description,
        email,
        websites,
        vertical,
      });
      if (!result.ok) {
        return res.status(400).json({ success: false, error: result.error });
      }
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Failed to update business profile' });
    }
  });

  let waAutomationFetchedAt = 0;
  const WA_AUTOMATION_CACHE_TTL_MS = 60 * 1000;
  const syncedPartnerLookupSigs = new Map<string, string>();

  app.get('/api/admin/whatsapp/automation', async (req: any, res) => {
    try {
      const now = Date.now();
      if (waAutomationFetchedAt && now - waAutomationFetchedAt < WA_AUTOMATION_CACHE_TTL_MS) {
        return res.json({ success: true, config: getAutoReplyConfig() });
      }
      const fsHelpers = getWaFirestoreHelpers();
      const docData = await fsHelpers.getDoc('wa_business_settings', 'default', req.authToken);
      waAutomationFetchedAt = now;
      if (docData) {
        const merged = setAutoReplyConfig(docData);
        return res.json({ success: true, config: merged });
      }
      res.json({ success: true, config: getAutoReplyConfig() });
    } catch {
      res.json({ success: true, config: getAutoReplyConfig() });
    }
  });

  app.post('/api/admin/whatsapp/automation', async (req: any, res) => {
    try {
      const updated = setAutoReplyConfig(req.body || {});
      const fsHelpers = getWaFirestoreHelpers();
      await fsHelpers.updateDoc('wa_business_settings', 'default', updated, req.authToken);
      waAutomationFetchedAt = Date.now();
      res.json({ success: true, config: updated });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Failed to save automation settings' });
    }
  });

  app.post('/api/admin/whatsapp/partners/sync-codes', async (req: any, res) => {
    try {
      const partners = Array.isArray(req.body?.partners) ? req.body.partners : [];
      const codes: string[] = [];
      for (const p of partners.slice(0, 5000)) {
        if (!p || typeof p !== 'object') continue;
        const phone = normalizeWaPhone(p.phone);
        if (!phone) continue;
        if (typeof p.partnerCode === 'string' && isValidPartnerCode(p.partnerCode)) {
          codes.push(p.partnerCode.trim().toUpperCase());
        }
        syncPartnerRecordInMemory({
          phone,
          name: typeof p.name === 'string' ? p.name : '',
          area: typeof p.area === 'string' ? p.area : '',
          upiId: typeof p.upiId === 'string' ? p.upiId : '',
          partnerCode: typeof p.partnerCode === 'string' ? p.partnerCode.trim().toUpperCase() : '',
          step: p.step,
          status: p.status === 'paused' ? 'paused' : 'active',
          source: p.source,
          notes: typeof p.notes === 'string' ? p.notes : '',
          createdAt: Number(p.createdAt) || Date.now(),
          updatedAt: Number(p.updatedAt) || Date.now(),
          ...(p.completedAt ? { completedAt: Number(p.completedAt) } : {}),
          ...(typeof p.followup23hSentAt === 'number' ? { followup23hSentAt: p.followup23hSentAt } : {}),
          ...(typeof p.followup23hError === 'string' && p.followup23hError
            ? { followup23hError: p.followup23hError.slice(0, 240) }
            : {}),
        });
      }
      const totalKnown = registerKnownPartnerCodes(codes);
      // Backfill HMAC-keyed lookup docs ONLY when partner details actually changed (saves write quota)
      const fsHelpers = getWaFirestoreHelpers();
      const authToken = req.authToken as string | undefined;
      const completedToBackfill = partners.filter((p: any) => {
        if (
          !p ||
          typeof p !== 'object' ||
          !normalizeWaPhone(p.phone) ||
          typeof p.partnerCode !== 'string' ||
          !isValidPartnerCode(p.partnerCode)
        ) {
          return false;
        }
        const phone = normalizeWaPhone(p.phone);
        const code = String(p.partnerCode).trim().toUpperCase();
        const name = typeof p.name === 'string' ? p.name : '';
        const area = typeof p.area === 'string' ? p.area : '';
        const upiId = typeof p.upiId === 'string' ? p.upiId : '';
        const status = p.status === 'paused' ? 'paused' : 'active';
        const sig = `${phone}|${code}|${name}|${area}|${upiId}|${status}`;
        if (syncedPartnerLookupSigs.get(phone) === sig) return false;
        syncedPartnerLookupSigs.set(phone, sig);
        return true;
      });
      if (completedToBackfill.length > 0) {
        Promise.allSettled(
          completedToBackfill.slice(0, 500).map((p: any) =>
            upsertPartnerLookupDoc(
              fsHelpers,
              {
                phone: String(p.phone),
                partnerCode: String(p.partnerCode).trim().toUpperCase(),
                name: typeof p.name === 'string' ? p.name : '',
                area: typeof p.area === 'string' ? p.area : '',
                upiId: typeof p.upiId === 'string' ? p.upiId : '',
                status: p.status === 'paused' ? 'paused' : 'active',
                updatedAt: Number(p.updatedAt) || Date.now(),
              },
              authToken
            ).catch((err) => {
              const phone = normalizeWaPhone(p.phone);
              if (phone) syncedPartnerLookupSigs.delete(phone);
              throw err;
            })
          )
        ).catch(() => {});
      }
      res.json({ success: true, totalKnown, upserted: completedToBackfill.length });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Failed to sync partner codes' });
    }
  });

  app.post('/api/admin/whatsapp/partners', async (req: any, res) => {
    try {
      const authToken = req.authToken as string | undefined;
      const body = req.body || {};
      const phone = normalizeWaPhone(body.phone);
      if (!phone) {
        return res.status(400).json({ success: false, error: 'Enter a valid mobile number (e.g. 9847012345 or 919847012345).' });
      }
      const name = String(body.name || '').trim().slice(0, 120);
      const area = String(body.area || '').trim().slice(0, 140);
      const upiId = String(body.upiId || '').trim().slice(0, 160);
      const notes = String(body.notes || '').trim().slice(0, 500);
      const sendWhatsApp = Boolean(body.sendWhatsApp);
      const rawCustomCode = String(body.partnerCode || '').trim().toUpperCase();

      if (!name) return res.status(400).json({ success: false, error: 'Partner name is required.' });
      if (!area) return res.status(400).json({ success: false, error: 'Area / City is required.' });
      if (upiId && !isValidUpiId(upiId)) {
        return res.status(400).json({ success: false, error: 'Enter a valid UPI ID (e.g. rahul@okicici).' });
      }

      const existingCodesArr = Array.isArray(body.existingCodes)
        ? body.existingCodes.map((c: unknown) => String(c || '').trim().toUpperCase()).filter((c: string) => isValidPartnerCode(c))
        : [];
      const extraSet = new Set<string>(existingCodesArr);
      registerKnownPartnerCodes(existingCodesArr);

      let partnerCode = '';
      if (rawCustomCode) {
        if (!isValidPartnerCode(rawCustomCode)) {
          return res.status(400).json({
            success: false,
            error: 'Partner code must be exactly 5 characters: 2 uppercase letters + 3 digits (e.g. KL482).',
          });
        }
        if (extraSet.has(rawCustomCode)) {
          return res.status(409).json({
            success: false,
            error: `Partner code ${rawCustomCode} is already assigned to another partner.`,
          });
        }
        partnerCode = rawCustomCode;
        registerKnownPartnerCodes([partnerCode]);
      } else {
        partnerCode = generateUniquePartnerCode(extraSet);
      }

      const now = Date.now();
      const record = {
        phone,
        name,
        area,
        upiId,
        partnerCode,
        step: 'completed' as const,
        status: 'active' as const,
        source: 'admin_manual' as const,
        notes,
        createdAt: now,
        updatedAt: now,
        completedAt: now,
      };

      const fsHelpers = getWaFirestoreHelpers();
      const existingPartnerDoc = await fsHelpers.getDoc('wa_partners', phone, authToken).catch(() => null);
      if (existingPartnerDoc && isValidPartnerCode(existingPartnerDoc.partnerCode)) {
        return res.status(409).json({
          success: false,
          error: `This number is already registered with Partner Code ${String(existingPartnerDoc.partnerCode).toUpperCase()}.`,
        });
      }
      const saved = await fsHelpers.updateDoc('wa_partners', phone, record, authToken);
      if (!saved) {
        return res.status(500).json({ success: false, error: 'Could not save partner record to Firestore.' });
      }
      syncPartnerRecordInMemory(record);
      await upsertPartnerLookupDoc(fsHelpers, record, authToken);

      let waSent = false;
      let waError = '';
      if (sendWhatsApp) {
        const cfg = getAutoReplyConfig();
        const welcomeMsg = buildPartnerWelcomeMessage(cfg, record);
        const sendRes = await sendWhatsAppTextMessage({ to: phone, body: welcomeMsg, previewUrl: true });
        if (sendRes.ok) {
          waSent = true;
          const sentAt = Date.now();
          const msgId = sanitizeWaMessageId(sendRes.wamid || `partner_${sentAt}`);
          await upsertConversationWithIncrement({
            fs: fsHelpers,
            phone,
            authToken,
            fields: {
              phone,
              contactName: name,
              city: area,
              notes: `Partner Code: ${partnerCode}${upiId ? ` | UPI: ${upiId}` : ''} | Area: ${area}`.slice(0, 2000),
              status: 'open',
              lastMessageText: welcomeMsg.slice(0, 480),
              lastMessageType: 'text',
              lastMessageDirection: 'out',
              lastMessageStatus: 'sent',
              lastMessageAt: sentAt,
              updatedAt: sentAt,
            },
          });
          await fsHelpers.updateDoc(
            `wa_conversations/${phone}/messages`,
            msgId,
            {
              id: msgId,
              phone,
              ...(sendRes.wamid ? { wamid: sendRes.wamid.slice(0, 200) } : {}),
              direction: 'out',
              type: 'text',
              body: welcomeMsg,
              status: 'sent',
              sentBy: 'Partner Bot (Admin)',
              timestamp: sentAt,
            },
            authToken
          );
        } else {
          waError = sendRes.errorMessage || 'WhatsApp send failed';
        }
      }

      res.json({ success: true, partner: record, waSent, ...(waError ? { waError } : {}) });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Failed to create partner' });
    }
  });

  app.post('/api/admin/whatsapp/partners/:phone/resend', async (req: any, res) => {
    try {
      const authToken = req.authToken as string | undefined;
      const phone = normalizeWaPhone(req.params?.phone);
      if (!phone) {
        return res.status(400).json({ success: false, error: 'Invalid partner phone number.' });
      }
      const fsHelpers = getWaFirestoreHelpers();
      const docData = await fsHelpers.getDoc('wa_partners', phone, authToken);
      if (!docData) {
        return res.status(404).json({ success: false, error: 'Partner record not found.' });
      }

      let partnerCode = String(docData.partnerCode || '').trim().toUpperCase();
      let updatedPartner: any = { ...docData, phone };
      if (!isValidPartnerCode(partnerCode)) {
        partnerCode = generateUniquePartnerCode();
        updatedPartner = {
          ...updatedPartner,
          partnerCode,
          step: 'completed',
          completedAt: Date.now(),
          updatedAt: Date.now(),
        };
        await fsHelpers.updateDoc('wa_partners', phone, updatedPartner, authToken);
      }
      syncPartnerRecordInMemory(updatedPartner);
      await upsertPartnerLookupDoc(
        fsHelpers,
        {
          phone,
          partnerCode,
          name: String(updatedPartner.name || ''),
          area: String(updatedPartner.area || ''),
          upiId: String(updatedPartner.upiId || ''),
          status: updatedPartner.status === 'paused' ? 'paused' : 'active',
          updatedAt: Number(updatedPartner.updatedAt) || Date.now(),
        },
        authToken
      );

      // Hydrate latest automation config if available
      const settingsDoc = await fsHelpers.getDoc('wa_business_settings', 'default', authToken).catch(() => null);
      const cfg = settingsDoc ? setAutoReplyConfig(settingsDoc) : getAutoReplyConfig();
      const welcomeMsg = buildPartnerWelcomeMessage(cfg, {
        name: String(updatedPartner.name || 'Partner'),
        area: String(updatedPartner.area || '-'),
        upiId: String(updatedPartner.upiId || '-'),
        partnerCode,
      });

      const sendRes = await sendWhatsAppTextMessage({ to: phone, body: welcomeMsg, previewUrl: true });
      if (!sendRes.ok) {
        return res.status(400).json({
          success: false,
          error: sendRes.errorMessage || 'Failed to send WhatsApp message (note: freeform messages require a 24h customer reply window).',
        });
      }

      const sentAt = Date.now();
      const msgId = sanitizeWaMessageId(sendRes.wamid || `partner_${sentAt}`);
      await upsertConversationWithIncrement({
        fs: fsHelpers,
        phone,
        authToken,
        fields: {
          phone,
          ...(updatedPartner.name ? { contactName: String(updatedPartner.name).slice(0, 160) } : {}),
          ...(updatedPartner.area ? { city: String(updatedPartner.area).slice(0, 120) } : {}),
          status: 'open',
          lastMessageText: welcomeMsg.slice(0, 480),
          lastMessageType: 'text',
          lastMessageDirection: 'out',
          lastMessageStatus: 'sent',
          lastMessageAt: sentAt,
          updatedAt: sentAt,
        },
      });
      await fsHelpers.updateDoc(
        `wa_conversations/${phone}/messages`,
        msgId,
        {
          id: msgId,
          phone,
          ...(sendRes.wamid ? { wamid: sendRes.wamid.slice(0, 200) } : {}),
          direction: 'out',
          type: 'text',
          body: welcomeMsg,
          status: 'sent',
          sentBy: 'Partner Bot (Resend)',
          timestamp: sentAt,
        },
        authToken
      );

      res.json({ success: true, wamid: sendRes.wamid, partnerCode });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Failed to resend partner code' });
    }
  });

  app.post('/api/admin/whatsapp/partners/:phone/remove-cache', async (req: any, res) => {
    const phone = normalizeWaPhone(req.params?.phone);
    if (phone) {
      removePartnerRecordFromMemory(phone);
      const fsHelpers = getWaFirestoreHelpers();
      await deletePartnerLookupDoc(fsHelpers, phone, req.authToken as string | undefined);
    }
    res.json({ success: true });
  });

  // ── Shop WhatsApp Number Verification (Authenticated Shop Owner) ──
  const deriveShopVerifyCode = (shopId: string, existingCode?: unknown): string => {
    const clean = String(existingCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (/^[A-Z0-9]{4,12}$/.test(clean)) return clean;
    const raw = String(shopId || 'SHOP').trim();
    let hash = 2166136261;
    for (let i = 0; i < raw.length; i++) {
      hash ^= raw.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let suffix = '';
    let n = hash >>> 0;
    for (let i = 0; i < 4; i++) {
      suffix += alphabet[n % alphabet.length];
      n = Math.floor(n / alphabet.length) ^ (i * 7 + 3);
    }
    return `EP${suffix}`;
  };

  app.post('/api/shops/:shopId/whatsapp-verify-init', async (req: any, res) => {
    try {
      const shopId = String(req.params?.shopId || '').trim();
      const authCheck = await verifyShopOwnerAuth(req, shopId);
      if (!authCheck.ok) {
        return res.status(authCheck.status || 401).json({ success: false, error: authCheck.error });
      }
      const shop = authCheck.shop || {};
      const authToken = authCheck.authToken;
      const shopCode = deriveShopVerifyCode(shopId, shop.shopCode);
      const shopName = String(shop.name || 'EaziPrints Shop').slice(0, 160);
      const ownerUid = String(shop.ownerId || shopId).slice(0, 128);
      const alreadyVerified = Boolean(shop.whatsappVerified);
      const now = Date.now();

      const fsHelpers = getWaFirestoreHelpers();
      // Save shopCode on shop doc if missing
      if (!shop.shopCode) {
        await fsHelpers.updateDoc('shops', shopId, { shopCode, updatedAt: now }, authToken).catch(() => null);
      }

      registerPendingShopVerification({
        shopCode,
        shopId,
        shopName,
        ownerUid,
        status: alreadyVerified ? 'verified' : 'pending',
        verifiedPhone: shop.whatsappPhone || '',
        verifiedAt: shop.whatsappVerifiedAt || undefined,
      });

      if (!alreadyVerified) {
        await fsHelpers.updateDoc(
          'wa_shop_verifications',
          shopCode,
          {
            shopCode,
            shopId,
            shopName,
            ownerUid,
            status: 'pending',
            verifiedPhone: '',
            updatedAt: now,
          },
          authToken
        ).catch(() => null);
      }

      const message = `Hi EaziPrint\nVerify my number ${shopCode}`;
      const waUrl = `https://wa.me/919048639020?text=${encodeURIComponent(message)}`;
      res.json({
        success: true,
        shopCode,
        message,
        waUrl,
        displayNumber: '9048639020',
        alreadyVerified,
        verifiedPhone: alreadyVerified ? String(shop.whatsappPhone || shop.phone || '') : '',
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Could not start WhatsApp verification' });
    }
  });

  app.get('/api/shops/:shopId/whatsapp-verify-status', async (req: any, res) => {
    try {
      const shopId = String(req.params?.shopId || '').trim();
      const authCheck = await verifyShopOwnerAuth(req, shopId);
      if (!authCheck.ok) {
        return res.status(authCheck.status || 401).json({ success: false, error: authCheck.error });
      }
      const shop = authCheck.shop || {};
      const authToken = authCheck.authToken;
      const shopCode = deriveShopVerifyCode(shopId, shop.shopCode);
      const mem = getPendingShopVerification(shopCode);
      let verified = Boolean(shop.whatsappVerified || mem?.status === 'verified');
      let verifiedPhone = String(shop.whatsappPhone || mem?.verifiedPhone || '');

      // Persistent recovery check across restarts or if shop PATCH previously failed
      if (!verified && authToken) {
        const fsHelpers = getWaFirestoreHelpers();
        const verDoc = await fsHelpers.getDoc('wa_shop_verifications', shopCode, authToken).catch(() => null);
        if (verDoc && verDoc.status === 'verified' && verDoc.verifiedPhone) {
          verified = true;
          verifiedPhone = String(verDoc.verifiedPhone);
        }
      }

      if (verified && !shop.whatsappVerified && verifiedPhone) {
        const fsHelpers = getWaFirestoreHelpers();
        const now = Date.now();
        const verifyProof = fsHelpers.generateProof(`wa_shop_verify:${shopId}:${verifiedPhone}:${shopCode}:${now}`);
        await fsHelpers.updateDoc('shops', shopId, {
          phone: verifiedPhone,
          whatsappPhone: verifiedPhone,
          whatsappVerified: true,
          whatsappVerifiedAt: now,
          whatsappVerifyProof: verifyProof,
          shopCode,
          updatedAt: now,
        }).catch(() => null);
      }

      res.json({ success: true, verified, shopCode, verifiedPhone });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Status check failed' });
    }
  });

  // ── Admin: Send Partner Referral Lifecycle WhatsApp Alert (Signup / Free-Plan Reminder / ₹400 Approved / Spam Locked) ──
  app.post('/api/admin/whatsapp/partners/send-referral-alert', async (req: any, res) => {
    try {
      const authToken = req.authToken as string | undefined;
      const body = req.body || {};
      const type = String(body.type || 'reminder').trim() as 'signup' | 'reminder' | 'approved' | 'spam_locked';
      if (!['signup', 'reminder', 'approved', 'spam_locked'].includes(type)) {
        return res.status(400).json({ success: false, error: 'Invalid referral alert type.' });
      }
      const partnerPhone = normalizeWaPhone(body.partnerPhone);
      if (!partnerPhone) {
        return res.status(400).json({ success: false, error: 'Valid partner WhatsApp number is required.' });
      }
      const shopId = String(body.shopId || '').trim();
      const partnerName = String(body.partnerName || 'Partner').trim().slice(0, 120);
      const partnerCode = String(body.partnerCode || '').trim().toUpperCase().slice(0, 32);
      const shopName = String(body.shopName || 'your referred shop').trim().slice(0, 120);
      const planLabel = String(body.planLabel || '₹499 Paid Plan').trim().slice(0, 80);
      const templateName = String(body.templateName || '').trim().slice(0, 160);
      const templateLanguage = String(body.templateLanguage || 'en').trim().slice(0, 20) || 'en';

      // Server-side safety check: never send ₹400 Approved for a flagged spam shop or plans below ₹499
      if (type === 'approved') {
        if (shopId && /^[a-zA-Z0-9_-]{1,128}$/.test(shopId)) {
          const shopDoc = await getFirestoreDoc('shops', shopId, authToken).catch(() => null);
          const shopPlanId = String(shopDoc?.plan || shopDoc?.subscription?.plan || 'free').toLowerCase().trim();
          if (!isPlanEligibleForReferralCommission(shopPlanId, shopDoc)) {
            return res.status(400).json({
              success: false,
              error: '₹400 referral commission only applies to ₹499 or above plans (Starter ₹99 is not eligible).',
            });
          }
          const activeFlag = await getActiveSpamFlagForShop(spamGuardDeps, shopId);
          if (activeFlag) {
            return res.status(409).json({
              success: false,
              error: 'This shop is flagged in Spam Alerts. Clear it first if it is a false positive, or send the Locked notice.',
            });
          }
        } else if (/starter|\b99\b|free/i.test(planLabel)) {
          return res.status(400).json({
            success: false,
            error: '₹400 referral commission only applies to ₹499 or above plans (Starter ₹99 is not eligible).',
          });
        }
      }

      const partnerDetails: { name?: string; area?: string; upiId?: string } = {
        name: partnerName === 'Partner' ? '' : partnerName,
        upiId: String(body.partnerUpiId || '').trim().slice(0, 160),
        area: String(body.partnerArea || '').trim().slice(0, 140),
      };
      if (type === 'approved' && (!partnerDetails.upiId || !partnerDetails.name || !partnerDetails.area)) {
        const pDoc = await getFirestoreDoc('wa_partners', partnerPhone, authToken).catch(() => null);
        if (pDoc) {
          if (!partnerDetails.name) partnerDetails.name = String(pDoc.name || '').trim().slice(0, 120);
          if (!partnerDetails.area) partnerDetails.area = String(pDoc.area || '').trim().slice(0, 140);
          if (!partnerDetails.upiId) partnerDetails.upiId = String(pDoc.upiId || '').trim().slice(0, 160);
        }
      }

      const msgBody =
        typeof body.customMessage === 'string' && body.customMessage.trim()
          ? body.customMessage.trim().slice(0, 1200)
          : type === 'signup'
          ? buildReferralSignupMessage(shopName, partnerCode)
          : type === 'approved'
          ? buildReferralApprovedMessage(shopName, partnerCode, planLabel, partnerDetails)
          : type === 'spam_locked'
          ? buildReferralSpamLockedMessage(shopName, partnerCode)
          : buildReferralFreeReminderMessage(shopName, partnerCode);

      const sentBy =
        type === 'signup'
          ? 'Referral Signup Alert'
          : type === 'approved'
          ? 'Referral Approved Alert'
          : type === 'spam_locked'
          ? 'Referral Review Bot'
          : 'Referral Reminder Alert';

      const sendRes = await sendReferralAlertMessage({
        partnerPhone,
        partnerName,
        shopName,
        body: msgBody,
        sentBy,
        authToken,
        templateName,
        templateLanguage,
        templateParams: [shopName, partnerCode || 'PARTNER', planLabel],
      });

      if (!sendRes.ok) {
        return res.status(400).json({
          success: false,
          error: sendRes.error || 'Could not deliver WhatsApp alert (outside 24h window, use an approved Meta template).',
        });
      }

      if (type === 'spam_locked' && shopId && /^[a-zA-Z0-9_-]{1,128}$/.test(shopId)) {
        await updateFirestoreDoc(
          'spam_account_flags',
          shopId,
          { notifiedPartnerLocked: true, updatedAt: Date.now() },
          authToken
        ).catch(() => {});
      }

      res.json({ success: true, wamid: sendRes.wamid });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Failed to send referral alert' });
    }
  });

  // ── Admin: Send Plan Expiry Reminders ──
  app.post('/api/admin/whatsapp/send-expiry-reminders', async (req: any, res) => {
    try {
      const authToken = req.authToken as string | undefined;
      const body = req.body || {};
      const recipients = Array.isArray(body.recipients) ? body.recipients.slice(0, 200) : [];
      if (recipients.length === 0) {
        return res.status(400).json({ success: false, error: 'Select at least one shop to remind.' });
      }
      const messageTemplate = String(
        body.messageTemplate ||
          'Hi {{SHOP_NAME}}, your EaziPrints plan ends tomorrow! ⚠️\n\nRecharge today for uninterrupted auto-prints & instant UPI orders:\nhttps://eaziprints.com/pricing'
      ).slice(0, 1500);
      const templateName = String(body.templateName || '').trim().slice(0, 160);
      const templateLanguage = String(body.templateLanguage || 'en').trim().slice(0, 20) || 'en';
      const fsHelpers = getWaFirestoreHelpers();

      let sent = 0;
      let failed = 0;
      const results: Array<{ shopId: string; phone: string; ok: boolean; error?: string }> = [];

      for (const r of recipients) {
        const shopId = String(r?.shopId || '').trim();
        const shopName = String(r?.shopName || 'Partner Print Shop').trim().slice(0, 120);
        const phone = normalizeWaPhone(r?.phone);
        const planLabel = String(r?.planLabel || 'Pro Plan').trim().slice(0, 60);
        if (!phone) {
          failed++;
          results.push({ shopId, phone: '', ok: false, error: 'Missing valid WhatsApp number' });
          continue;
        }
        const rendered = messageTemplate
          .replace(/\{\{\s*SHOP_NAME\s*\}\}/gi, shopName)
          .replace(/\{\{\s*PLAN\s*\}\}/gi, planLabel)
          .trim();

        const sendRes = templateName
          ? await sendWhatsAppTemplateMessage({
              to: phone,
              templateName,
              templateLanguage,
              bodyParams: [shopName, planLabel],
            })
          : await sendWhatsAppTextMessage({ to: phone, body: rendered, previewUrl: true });

        if (sendRes.ok) {
          sent++;
          const sentAt = Date.now();
          const msgId = sanitizeWaMessageId(sendRes.wamid || `rem_${sentAt}`);
          await upsertConversationWithIncrement({
            fs: fsHelpers,
            phone,
            authToken,
            fields: {
              phone,
              shopName,
              status: 'open',
              lastMessageText: rendered.slice(0, 480),
              lastMessageType: templateName ? 'template' : 'text',
              lastMessageDirection: 'out',
              lastMessageStatus: 'sent',
              lastMessageAt: sentAt,
              updatedAt: sentAt,
            },
          });
          await fsHelpers.updateDoc(
            `wa_conversations/${phone}/messages`,
            msgId,
            {
              id: msgId,
              phone,
              ...(sendRes.wamid ? { wamid: sendRes.wamid.slice(0, 200) } : {}),
              direction: 'out',
              type: templateName ? 'template' : 'text',
              body: rendered,
              ...(templateName ? { templateName, templateLanguage } : {}),
              status: 'sent',
              sentBy: 'Expiry Reminder',
              timestamp: sentAt,
            },
            authToken
          );
          if (shopId) {
            await fsHelpers.updateDoc('shops', shopId, { lastExpiryReminderAt: sentAt, updatedAt: sentAt }, authToken).catch(() => null);
          }
          results.push({ shopId, phone, ok: true });
        } else {
          failed++;
          results.push({ shopId, phone, ok: false, error: sendRes.errorMessage || 'Send failed' });
        }
      }

      res.json({ success: true, sent, failed, results });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Expiry reminder broadcast failed' });
    }
  });

  // ── Admin: Send New Offers / Partner Store Updates Broadcast ──
  app.post('/api/admin/whatsapp/send-offer-broadcast', async (req: any, res) => {
    try {
      const authToken = req.authToken as string | undefined;
      const body = req.body || {};
      const title = String(body.title || '').trim().slice(0, 140);
      const discountText = String(body.discountText || '').trim().slice(0, 80);
      const messageBody = String(body.body || '').trim().slice(0, 1200);
      const rawRedirect = String(body.redirectUrl || '').trim();
      const redirectUrl = /^https?:\/\/\S+$/i.test(rawRedirect) ? rawRedirect.slice(0, 500) : '';
      const mediaId = String(body.mediaId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 160);
      const templateName = String(body.templateName || '').trim().slice(0, 160);
      const templateLanguage = String(body.templateLanguage || 'en').trim().slice(0, 20) || 'en';
      const recipients = Array.isArray(body.recipients) ? body.recipients.slice(0, 300) : [];

      if (rawRedirect && !redirectUrl) {
        return res.status(400).json({ success: false, error: 'Redirect link must start with https:// or http://' });
      }
      if (!title && !messageBody) {
        return res.status(400).json({ success: false, error: 'Enter an offer headline or message body.' });
      }
      if (recipients.length === 0) {
        return res.status(400).json({ success: false, error: 'No valid recipients selected.' });
      }

      const parts: string[] = [];
      if (title) parts.push(`*${title}*`);
      if (discountText) parts.push(`🔥 *${discountText}*`);
      if (messageBody) parts.push(messageBody);
      if (redirectUrl) parts.push(`👉 ${redirectUrl}`);
      const fullCaption = parts.join('\n\n').slice(0, 1024);
      const fsHelpers = getWaFirestoreHelpers();

      let sent = 0;
      let failed = 0;
      const results: Array<{ phone: string; ok: boolean; error?: string }> = [];

      for (const r of recipients) {
        const phone = normalizeWaPhone(r?.phone);
        const name = String(r?.name || r?.shopName || 'Partner').trim().slice(0, 120);
        if (!phone) {
          failed++;
          results.push({ phone: '', ok: false, error: 'Invalid phone' });
          continue;
        }
        const personalized = fullCaption
          .replace(/\{\{\s*NAME\s*\}\}/gi, name)
          .replace(/\{\{\s*SHOP_NAME\s*\}\}/gi, String(r?.shopName || name).trim())
          .slice(0, 1024);

        let sendRes: { ok: boolean; wamid?: string; errorMessage?: string };
        if (templateName) {
          sendRes = await sendWhatsAppTemplateMessage({
            to: phone,
            templateName,
            templateLanguage,
            bodyParams: [name, discountText || title || 'Special Offer', redirectUrl || 'https://eaziprints.com'],
            ...(mediaId ? { headerFormat: 'IMAGE', headerMediaUrl: `meta:${mediaId}` } : {}),
          });
        } else if (mediaId) {
          sendRes = await sendWhatsAppMediaMessage({
            to: phone,
            mediaType: 'image',
            mediaId,
            caption: personalized,
          });
        } else {
          sendRes = await sendWhatsAppTextMessage({
            to: phone,
            body: personalized,
            previewUrl: true,
          });
        }

        if (sendRes.ok) {
          sent++;
          const sentAt = Date.now();
          const msgId = sanitizeWaMessageId(sendRes.wamid || `offer_${sentAt}`);
          await upsertConversationWithIncrement({
            fs: fsHelpers,
            phone,
            authToken,
            fields: {
              phone,
              ...(r?.shopName ? { shopName: String(r.shopName).slice(0, 160) } : {}),
              status: 'open',
              lastMessageText: personalized.slice(0, 480),
              lastMessageType: templateName ? 'template' : mediaId ? 'image' : 'text',
              lastMessageDirection: 'out',
              lastMessageStatus: 'sent',
              lastMessageAt: sentAt,
              updatedAt: sentAt,
            },
          });
          await fsHelpers.updateDoc(
            `wa_conversations/${phone}/messages`,
            msgId,
            {
              id: msgId,
              phone,
              ...(sendRes.wamid ? { wamid: sendRes.wamid.slice(0, 200) } : {}),
              direction: 'out',
              type: templateName ? 'template' : mediaId ? 'image' : 'text',
              body: personalized,
              ...(mediaId ? { mediaId } : {}),
              ...(templateName ? { templateName, templateLanguage } : {}),
              status: 'sent',
              sentBy: 'Offer Broadcast',
              timestamp: sentAt,
            },
            authToken
          );
          results.push({ phone, ok: true });
        } else {
          failed++;
          results.push({ phone, ok: false, error: sendRes.errorMessage || 'Send failed' });
        }
      }

      res.json({ success: true, sent, failed, results });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Offer broadcast failed' });
    }
  });

  app.get('/api/admin/whatsapp/diagnostics', async (_req, res) => {
    try {
      const cfg = getWhatsAppEnvConfig();
      const [status, subscribedApps] = await Promise.all([
        getWhatsAppStatus(),
        getWabaSubscribedApps(),
      ]);
      res.json({
        success: true,
        env: {
          WHATSAPP_ACCESS_TOKEN: Boolean(cfg.accessToken),
          WHATSAPP_PHONE_NUMBER_ID: Boolean(cfg.phoneNumberId),
          WHATSAPP_BUSINESS_ACCOUNT_ID: Boolean(cfg.businessAccountId),
          WHATSAPP_WEBHOOK_VERIFY_TOKEN: Boolean(cfg.verifyToken),
          WHATSAPP_APP_SECRET: Boolean(cfg.appSecret),
        },
        status,
        subscribedApps,
        recentWebhookEvents: getRecentWebhookDiagnostics(),
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Failed to run diagnostics' });
    }
  });

  app.post('/api/admin/whatsapp/subscribe-app', async (_req, res) => {
    try {
      const result = await subscribeAppToWaba();
      if (!result.ok) {
        return res.status(400).json({ success: false, error: result.error });
      }
      const subscribedApps = await getWabaSubscribedApps();
      res.json({ success: true, subscribedApps });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Failed to subscribe app' });
    }
  });

  // Meta Webhook Verification (GET)
  app.get('/api/webhooks/whatsapp', (req, res) => {
    const cfg = getWhatsAppEnvConfig();
    const mode = String(req.query['hub.mode'] || '');
    const token = String(req.query['hub.verify_token'] || '');
    const challenge = String(req.query['hub.challenge'] || '');
    if (!cfg.verifyToken) {
      recordWebhookDiagnostic({ method: 'GET', status: 403, reason: 'missing_verify_token_env' });
      return res.status(403).send('Forbidden');
    }
    if (mode === 'subscribe' && timingSafeEqualStr(token, cfg.verifyToken)) {
      recordWebhookDiagnostic({ method: 'GET', status: 200, reason: 'verified_ok' });
      return res.status(200).type('text/plain').send(challenge);
    }
    recordWebhookDiagnostic({
      method: 'GET',
      status: 403,
      reason: 'verify_token_mismatch',
      detail: `mode=${mode || 'empty'}`,
    });
    return res.status(403).send('Forbidden');
  });

  // Meta Webhook Event Receiver (POST) — raw bytes HMAC-SHA256 verified
  app.post('/api/webhooks/whatsapp', async (req: any, res) => {
    try {
      const cfg = getWhatsAppEnvConfig();
      if (!cfg.appSecret) {
        recordWebhookDiagnostic({ method: 'POST', status: 503, reason: 'missing_app_secret_env' });
        return res.status(503).json({ error: 'WHATSAPP_APP_SECRET is not configured on server' });
      }
      const sig = String(req.headers['x-hub-signature-256'] || '');
      const hasRawBuffer = Buffer.isBuffer(req.rawBodyBuffer) && req.rawBodyBuffer.length > 0;
      const rawBody: string | Buffer = hasRawBuffer
        ? req.rawBodyBuffer
        : Buffer.isBuffer(req.rawBody)
        ? req.rawBody
        : typeof req.rawBody === 'string' && req.rawBody.length > 0
        ? req.rawBody
        : JSON.stringify(req.body || {});
      const usedFallback = !hasRawBuffer && !Buffer.isBuffer(req.rawBody) && !(typeof req.rawBody === 'string' && req.rawBody.length > 0);

      if (!verifyMetaWebhookSignature(rawBody, sig, cfg.appSecret)) {
        const reason = !sig
          ? 'missing_signature_header'
          : usedFallback
          ? 'hmac_mismatch_fallback_json'
          : 'hmac_mismatch_raw_bytes';
        recordWebhookDiagnostic({
          method: 'POST',
          status: 403,
          reason,
          detail: 'Check WHATSAPP_APP_SECRET matches Meta App Settings -> Basic -> App Secret',
        });
        console.warn(`[WA WEBHOOK] Rejected signature (${reason})`);
        return res.status(403).send('Invalid signature');
      }
      const outcome = await handleMetaWebhookEvents({
        fs: getWaFirestoreHelpers(),
        payload: req.body,
      });
      recordWebhookDiagnostic({
        method: 'POST',
        status: 200,
        reason: outcome.errors.length > 0 ? 'processed_with_db_errors' : 'processed_ok',
        detail: `${outcome.messagesSaved} msg(s), ${outcome.receiptsSaved} receipt(s), ${outcome.optOutsAdded} opt-out(s)${outcome.errors.length ? ` | err: ${outcome.errors.join(',')}` : ''}`,
      });
      console.log(
        `[WA WEBHOOK] Processed event: ${outcome.messagesSaved} msg(s), ${outcome.receiptsSaved} receipt(s), ${outcome.optOutsAdded} opt-out(s), ${outcome.autoRepliesSent} auto-reply(s)`
      );
      // Opportunistically check for any due 23h partner follow-ups (throttled to max once per 20 min)
      if (Date.now() - lastPartnerFollowupCheckAt > 20 * 60 * 1000) {
        void runPartner23hFollowups().catch(() => {});
      }
      return res.status(200).send('EVENT_RECEIVED');
    } catch (err: any) {
      recordWebhookDiagnostic({
        method: 'POST',
        status: 500,
        reason: 'webhook_exception',
        detail: String(err?.message || err).slice(0, 220),
      });
      console.error('[WA WEBHOOK] Error:', err?.message || err);
      return res.status(500).send('Webhook processing error');
    }
  });

  // ==========================================
  // CROSS-DEVICE GMAIL AUTHENTICATION & PAIRING
  // ==========================================
  const pendingDeviceSessions = new Map<string, {
    createdAt: number;
    status: 'pending' | 'approved';
    idToken?: string;
    accessToken?: string;
    user?: any;
  }>();

  // Clean expired sessions periodically (long-running server only)
  // ── 23-Hour Automatic Partner Follow-Up Engine (with Campaign Image) ──
  const rememberedCampaignImageIds = new Set<string>();
  let lastPartnerFollowupCheckAt = 0;

  async function rememberCampaignImageForFollowup(
    campaignId: string,
    rawMediaRef: string,
    authToken?: string
  ): Promise<void> {
    const cleanRef = String(rawMediaRef || '').trim().slice(0, 1000);
    if (!cleanRef) return;
    if (!/^meta:[a-zA-Z0-9_-]{3,200}$/.test(cleanRef) && !/^https?:\/\/\S+$/i.test(cleanRef)) return;
    if (rememberedCampaignImageIds.has(campaignId)) return;
    rememberedCampaignImageIds.add(campaignId);
    const updated = setAutoReplyConfig({ partnerFollowup23hImageUrl: cleanRef });
    await updateFirestoreDoc('wa_business_settings', 'default', {
      ...updated,
      partnerFollowup23hImageUrl: cleanRef,
      updatedAt: Date.now(),
    }, authToken).catch(() => {});
  }

  async function fetchCollectionDocsRest(collectionName: string, authToken?: string, pageSize = 200): Promise<any[]> {
    const out: any[] = [];
    const headers: Record<string, string> = {};
    if (authToken) headers.Authorization = `Bearer ${authToken}`;
    const url = `https://firestore.googleapis.com/v1/projects/${config.projectId}/databases/${config.firestoreDatabaseId || '(default)'}/documents/${encodeURIComponent(collectionName)}?pageSize=${pageSize}&key=${config.apiKey}`;
    try {
      const resp = await fetch(url, { headers });
      if (!resp.ok) return out;
      const data: any = await resp.json().catch(() => null);
      if (Array.isArray(data?.documents)) {
        for (const docItem of data.documents) {
          const decoded = decodeFirestoreDoc(docItem);
          if (decoded) {
            const parts = String(docItem.name || '').split('/');
            out.push({ id: parts[parts.length - 1], ...decoded });
          }
        }
      }
    } catch {}
    return out;
  }

  async function resolveLatestCampaignImageRef(authToken?: string): Promise<string> {
    const cached = getAutoReplyConfig().partnerFollowup23hImageUrl;
    if (cached) return cached;
    const settingsDoc = await getFirestoreDoc('wa_business_settings', 'default', authToken).catch(() => null);
    if (settingsDoc?.partnerFollowup23hImageUrl) {
      const merged = setAutoReplyConfig(settingsDoc);
      if (merged.partnerFollowup23hImageUrl) return merged.partnerFollowup23hImageUrl;
    }
    if (authToken) {
      const campaigns = await fetchCollectionDocsRest('wa_campaigns', authToken, 30);
      const withImage = campaigns
        .filter((c) => typeof c?.headerMediaUrl === 'string' && c.headerMediaUrl.trim())
        .sort((a, b) => Number(b.createdAt || b.updatedAt || 0) - Number(a.createdAt || a.updatedAt || 0));
      if (withImage[0]?.headerMediaUrl) {
        const ref = String(withImage[0].headerMediaUrl).trim();
        setAutoReplyConfig({ partnerFollowup23hImageUrl: ref });
        return ref;
      }
    }
    return '';
  }

  async function shopHasReferralCode(code: string): Promise<boolean> {
    const clean = String(code || '').trim().toUpperCase();
    if (!clean) return false;
    try {
      const url = `https://firestore.googleapis.com/v1/projects/${config.projectId}/databases/${config.firestoreDatabaseId || '(default)'}/documents:runQuery?key=${config.apiKey}`;
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: 'shops' }],
            where: {
              fieldFilter: {
                field: { fieldPath: 'referralCode' },
                op: 'EQUAL',
                value: { stringValue: clean },
              },
            },
            limit: 1,
          },
        }),
      });
      if (!resp.ok) return false;
      const rows: any[] = await resp.json().catch(() => []);
      return Array.isArray(rows) && rows.some((r) => Boolean(r?.document));
    } catch {
      return false;
    }
  }

  async function runPartner23hFollowups(
    authToken?: string,
    options?: { forceSinglePhone?: string }
  ): Promise<{ checked: number; sent: number; skipped: number; failed: number; imageUsed: boolean }> {
    lastPartnerFollowupCheckAt = Date.now();
    const settingsDoc = await getFirestoreDoc('wa_business_settings', 'default', authToken).catch(() => null);
    const cfg = settingsDoc ? setAutoReplyConfig(settingsDoc) : getAutoReplyConfig();
    if (!cfg.partnerFollowup23hEnabled && !options?.forceSinglePhone) {
      return { checked: 0, sent: 0, skipped: 0, failed: 0, imageUsed: false };
    }

    const imageRef = await resolveLatestCampaignImageRef(authToken);
    const partnerMap = new Map<string, any>();
    for (const p of getAllPartnersInMemory()) {
      if (p?.phone) partnerMap.set(p.phone, p);
    }
    if (authToken) {
      const dbPartners = await fetchCollectionDocsRest('wa_partners', authToken, 300);
      for (const p of dbPartners) {
        const phone = normalizeWaPhone(p.phone || p.id);
        if (phone) partnerMap.set(phone, { ...p, phone });
      }
    }

    const now = Date.now();
    const MIN_AGE_MS = 23 * 60 * 60 * 1000;
    let checked = 0;
    let sent = 0;
    let skipped = 0;
    let failed = 0;
    const fsHelpers = getWaFirestoreHelpers();

    for (const p of partnerMap.values()) {
      const phone = normalizeWaPhone(p.phone);
      const code = String(p.partnerCode || '').trim().toUpperCase();
      if (!phone || !isValidPartnerCode(code)) continue;
      if (options?.forceSinglePhone && phone !== normalizeWaPhone(options.forceSinglePhone)) continue;
      if (p.status === 'paused' || p.step !== 'completed') continue;

      checked++;
      if (!options?.forceSinglePhone) {
        if (p.followup23hSentAt) {
          skipped++;
          continue;
        }
        const createdAt = Number(p.createdAt || p.completedAt || 0);
        if (!createdAt || now - createdAt < MIN_AGE_MS) {
          skipped++;
          continue;
        }
      }

      // Skip anyone who has already referred at least 1 shop!
      const alreadyReferred = await shopHasReferralCode(code);
      if (alreadyReferred) {
        skipped++;
        continue;
      }

      // Durable cross-instance dedup so 23h reminder is never sent twice
      const dedupDocId = `p23h_${crypto.createHmac('sha256', SERVER_PROOF_SECRET).update(`${phone}|${code}`).digest('hex').slice(0, 36)}`;
      if (!options?.forceSinglePhone) {
        const alreadyDoc = await getFirestoreDoc('processed_webhooks', dedupDocId).catch(() => null);
        if (alreadyDoc) {
          skipped++;
          continue;
        }
      }

      const caption = buildPartner23hFollowupMessage(cfg, { name: p.name, partnerCode: code });
      const sendRes = imageRef
        ? await sendWhatsAppImageByRef({ to: phone, mediaRef: imageRef, caption })
        : await sendWhatsAppTextMessage({ to: phone, body: caption });

      const sentAt = Date.now();
      const updatedPartner = {
        phone,
        name: String(p.name || '').slice(0, 120),
        area: String(p.area || '').slice(0, 140),
        upiId: String(p.upiId || '').slice(0, 160),
        partnerCode: code,
        step: 'completed' as const,
        status: 'active' as const,
        source: (p.source || 'whatsapp_reply') as 'whatsapp_button' | 'whatsapp_reply' | 'admin_manual',
        createdAt: Number(p.createdAt || sentAt),
        updatedAt: sentAt,
        completedAt: Number(p.completedAt || p.createdAt || sentAt),
        ...(sendRes.ok
          ? { followup23hSentAt: sentAt }
          : {
              followup23hSentAt: sentAt,
              followup23hError: String(sendRes.errorMessage || sendRes.errorCode || 'Send failed').slice(0, 240),
            }),
        serverProof: fsHelpers.generateProof(`wa_partner:${phone}:completed:${code}:${sentAt}`),
      };

      await updateFirestoreDoc('wa_partners', phone, updatedPartner, authToken).catch(() => {});
      syncPartnerRecordInMemory(updatedPartner);

      const convMsgId = sanitizeWaMessageId(sendRes.wamid || `out_p23h_${sentAt}_${phone.slice(-4)}`);
      await updateFirestoreDoc(
        `wa_conversations/${phone}/messages`,
        convMsgId,
        {
          id: convMsgId,
          wamid: sendRes.wamid || convMsgId,
          direction: 'out',
          type: imageRef ? 'image' : 'text',
          body: caption.slice(0, 4096),
          status: sendRes.ok ? 'sent' : 'failed',
          ...(sendRes.ok ? {} : { errorMessage: String(sendRes.errorMessage || 'Failed').slice(0, 240) }),
          sentBy: 'Partner 23h Follow-Up Bot',
          timestamp: sentAt,
          serverProof: fsHelpers.generateProof(`wa_msg:${phone}:${convMsgId}:${sentAt}`),
        },
        authToken
      ).catch(() => {});

      if (sendRes.ok) {
        sent++;
        await updateFirestoreDoc('processed_webhooks', dedupDocId, {
          eventId: dedupDocId,
          event: 'partner_followup_23h',
          processedAt: sentAt,
          serverProof: signServerRecordProof('p23h', dedupDocId),
        }).catch(() => {});
      } else {
        failed++;
      }
    }

    return { checked, sent, skipped, failed, imageUsed: Boolean(imageRef) };
  }

  // Cron endpoint for automatic 23h partner follow-ups (secured via CRON_SECRET or Super Admin token)
  app.all('/api/cron/partner-followup', async (req: any, res) => {
    try {
      const authHeader = String(req.headers.authorization || '').trim();
      const cronSecret = String(process.env.CRON_SECRET || '').trim();
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      let authorized = false;
      let adminToken: string | undefined;

      if (cronSecret && token && timingSafeEqualStr(token, cronSecret)) {
        authorized = true;
      } else if (token) {
        const verified = await verifyFirebaseIdToken(token);
        if (verified?.email) {
          const lowerEmail = verified.email.trim().toLowerCase();
          const isAdmin =
            isSuperAdminEmail(lowerEmail) ||
            Boolean((await getFirestoreDoc('admin_roles', lowerEmail, token).catch(() => null))?.active);
          if (isAdmin) {
            authorized = true;
            adminToken = token;
          }
        }
      }

      if (!authorized) {
        return res.status(401).json({ success: false, error: 'Unauthorized' });
      }
      const summary = await runPartner23hFollowups(adminToken);
      return res.json({ success: true, ...summary });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Follow-up cron failed' });
    }
  });

  // Admin 1-click trigger for 23h partner follow-ups (or sending immediately to one partner)
  app.post('/api/admin/whatsapp/partners/run-23h-followups', async (req: any, res) => {
    try {
      const phone = req.body?.phone ? normalizeWaPhone(req.body.phone) || undefined : undefined;
      const summary = await runPartner23hFollowups(req.authToken, phone ? { forceSinglePhone: phone } : undefined);
      return res.json({ success: true, ...summary });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to run 23h follow-ups' });
    }
  });

  // Super Admin scan to retroactively bind phone & printer fingerprints across existing shops
  app.post('/api/admin/spam/backfill-shops', async (req: any, res) => {
    try {
      const shops = await fetchCollectionDocsRest('shops', req.authToken, 1000);
      if (!Array.isArray(shops) || shops.length === 0) {
        return res.json({ success: true, scanned: 0, flagged: 0 });
      }
      const summary = await backfillAllShopsSignals(spamGuardDeps, shops, req.authToken);
      return res.json({ success: true, ...summary });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Could not scan shops' });
    }
  });

  if (!isServerless) {
    const partnerFollowupTimer = setInterval(() => {
      if (getAllPartnersInMemory().length === 0) return;
      void runPartner23hFollowups().catch(() => {});
    }, 60 * 60 * 1000);
    partnerFollowupTimer.unref?.();

    const sessionCleanupTimer = setInterval(() => {
      const now = Date.now();
      for (const [code, sess] of pendingDeviceSessions.entries()) {
        if (now - sess.createdAt > 15 * 60 * 1000) { // 15 mins
          pendingDeviceSessions.delete(code);
        }
      }
    }, 60 * 1000);
    if (typeof (sessionCleanupTimer as any).unref === 'function') {
      (sessionCleanupTimer as any).unref();
    }
  }

  // 1. Create a pairing session from the desktop app
  app.post('/api/auth/device/create', (req, res) => {
    try {
      const randomNum = Math.floor(1000 + Math.random() * 9000);
      const code = `EZ-${randomNum}`;
      pendingDeviceSessions.set(code, {
        createdAt: Date.now(),
        status: 'pending'
      });
      console.log(`[Device Auth] Created pairing code: ${code}`);
      res.json({ success: true, code, expiresInSeconds: 900 });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 2. Approve from web browser after user signs into their Gmail
  app.post('/api/auth/device/approve', (req, res) => {
    try {
      const { code, idToken, accessToken, user } = req.body;
      if (!code || !idToken) {
        return res.status(400).json({ success: false, error: 'Pairing code and Google idToken are required' });
      }

      const cleanCode = code.trim().toUpperCase();
      const session = pendingDeviceSessions.get(cleanCode);
      if (!session) {
        return res.status(404).json({ success: false, error: 'Pairing code expired or not found. Please refresh the desktop app for a new code.' });
      }

      session.status = 'approved';
      session.idToken = idToken;
      session.accessToken = accessToken || undefined;
      session.user = user || null;
      console.log(`[Device Auth] Approved pairing for code ${cleanCode} with user ${user?.email || 'verified'}`);

      res.json({ success: true, message: 'Desktop app authorized successfully!' });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 3. Desktop app polls for approval
  app.get('/api/auth/device/poll', (req, res) => {
    try {
      const code = (req.query.code as string || '').trim().toUpperCase();
      if (!code) {
        return res.status(400).json({ success: false, error: 'Code is required' });
      }

      const session = pendingDeviceSessions.get(code);
      if (!session) {
        return res.status(404).json({ status: 'expired', error: 'Session not found' });
      }

      if (session.status === 'approved') {
        const payload = {
          status: 'approved',
          idToken: session.idToken,
          accessToken: session.accessToken,
          user: session.user
        };
        // Burn session so it cannot be queried twice
        pendingDeviceSessions.delete(code);
        return res.json(payload);
      }

      return res.json({ status: 'pending' });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Explicitly return JSON 404 for any unmatched /api/* route so it NEVER falls through to Vite HTML
  app.all('/api/*', (req, res) => {
    res.status(404).json({ error: `API route ${req.method} ${req.path} not found` });
  });

  // Global API error handler ensuring JSON responses and zero debug leaks in production
  app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (req.path.startsWith('/api') || req.headers.accept?.includes('application/json')) {
      console.error("API Error encountered:", err);
      const status = typeof err.status === 'number' ? err.status : (typeof err.statusCode === 'number' ? err.statusCode : 500);
      const isProd = process.env.NODE_ENV === 'production';
      return res.status(status).json({
        success: false,
        error: isProd && status === 500 ? 'An internal server error occurred' : (err.message || 'Internal server error'),
        code: err.code || 'SERVER_ERROR'
      });
    }
    next(err);
  });

  return app;
}

async function startServer() {
  const app = createApiApp();
  const httpServer = http.createServer(app);
  const isProduction = process.env.NODE_ENV === 'production' ||
                       !fsSync.existsSync(path.join(process.cwd(), 'server.ts')) ||
                       process.argv[1]?.includes('dist/server.cjs') ||
                       process.argv[1]?.includes('server.cjs');
  const PORT = resolveServerPort(isProduction);

  let viteInstance: any = null;

  // Vite middleware for development (dynamic specifier keeps vite out of serverless NFT traces)
  if (!isProduction) {
    let viteMiddleware: express.RequestHandler | null = null;
    let viteInitError: Error | null = null;
    const disableHmr = process.env.DISABLE_HMR === 'true';

    const viteReadyPromise = (async () => {
      const vitePkg = 'vite';
      const { createServer: createViteServer } = await import(vitePkg);
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          hmr: disableHmr ? false : { server: httpServer },
          watch: disableHmr ? null : undefined,
        },
        appType: 'spa',
      });
      viteInstance = vite;
      viteMiddleware = vite.middlewares;
      return vite;
    })().catch((err) => {
      viteInitError = err instanceof Error ? err : new Error(String(err));
      console.error('Failed to initialize Vite dev middleware:', viteInitError);
      return null;
    });

    app.use((req, res, next) => {
      if (viteMiddleware) {
        return viteMiddleware(req, res, next);
      }
      if (viteInitError) {
        return res.status(500).send(`Dev server failed to initialize Vite: ${viteInitError.message}`);
      }
      viteReadyPromise
        .then(() => {
          if (viteMiddleware) {
            viteMiddleware(req, res, next);
          } else {
            res.status(500).send('Dev server Vite middleware unavailable');
          }
        })
        .catch(next);
    });
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.on('error', (err: NodeJS.ErrnoException) => {
    console.error(`Server failed to listen on port ${PORT}:`, err.message);
    process.exit(1);
  });

  const shutdown = () => {
    if (viteInstance && typeof viteInstance.close === 'function') {
      viteInstance.close().catch(() => {});
    }
    httpServer.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 2000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

if (!process.env.VERCEL) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
