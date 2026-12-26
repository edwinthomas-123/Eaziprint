import crypto from 'crypto';

export type PrinterSignalType =
  | 'machine_guid'
  | 'bios_uuid'
  | 'board_serial'
  | 'usb_printer_serial';

export interface HostMetaPayload {
  mId?: unknown;
  bId?: unknown;
  sId?: unknown;
  pIds?: unknown;
}

export interface SpamFlagRecord {
  shopId: string;
  shopName: string;
  ownerEmail: string;
  phone: string;
  referralCode: string;
  referrerPartnerPhone: string;
  referrerPartnerName: string;
  matchedShopId: string;
  matchedShopName: string;
  matchedOwnerEmail: string;
  matchedPhone: string;
  matchedReferralCode: string;
  matchedSignals: string[];
  status: 'flagged' | 'locked_on_payment' | 'confirmed_spam' | 'cleared';
  notifiedPartnerLocked: boolean;
  paymentLockedAt?: number;
  planAtLock?: string;
  adminNote?: string;
  createdAt: number;
  updatedAt: number;
  serverProof: string;
}

export interface SpamGuardDeps {
  hmacSecret: string;
  getDoc: (collectionName: string, docId: string, authToken?: string) => Promise<any | null>;
  updateDoc: (
    collectionName: string,
    docId: string,
    fields: Record<string, any>,
    authToken?: string
  ) => Promise<any | null>;
  findPartnerByCode: (code: string) => { phone?: string; name?: string } | null;
}

const VALID_SHOP_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

const PLACEHOLDER_SUBSTRINGS = [
  'DEFAULT STRING',
  'TO BE FILLED',
  'NOT APPLICABLE',
  'NOT SPECIFIED',
  'BASE BOARD',
  'SERIAL NUMBER',
  'SYSTEM SERIAL',
  'UNKNOWN',
  'INVALID',
  'NONE',
  'OEM',
  '03000200-0400-0500-0006-000700080009',
  '123456789',
  '0123456789',
  '00000000-0000-0000-0000-000000000000',
  'FFFFFFFF-FFFF-FFFF-FFFF-FFFFFFFFFFFF',
];

export function normalizeSignalValue(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .slice(0, 120);
  if (cleaned.length < 6) return '';

  // Reject all-same-char values like "00000000" or "FFFFFF"
  const compact = cleaned.replace(/[-_:.\s]/g, '');
  if (compact.length < 6 || /^([A-Z0-9])\1+$/.test(compact)) return '';

  for (const bad of PLACEHOLDER_SUBSTRINGS) {
    if (cleaned === bad || cleaned.includes(bad)) return '';
  }
  return cleaned;
}

export function extractNormalizedSignals(
  meta: HostMetaPayload | null | undefined
): Array<{ type: PrinterSignalType; value: string }> {
  if (!meta || typeof meta !== 'object') return [];
  const results: Array<{ type: PrinterSignalType; value: string }> = [];
  const seen = new Set<string>();

  const push = (type: PrinterSignalType, raw: unknown) => {
    if (results.length >= 12) return;
    const value = normalizeSignalValue(raw);
    if (!value) return;
    const key = `${type}:${value}`;
    if (seen.has(key)) return;
    seen.add(key);
    results.push({ type, value });
  };

  push('machine_guid', meta.mId);
  push('bios_uuid', meta.bId);
  push('board_serial', meta.sId);

  if (Array.isArray(meta.pIds)) {
    for (const p of meta.pIds.slice(0, 8)) {
      push('usb_printer_serial', p);
    }
  }

  return results;
}

function hmacHex(secret: string, input: string): string {
  return crypto.createHmac('sha256', secret).update(input).digest('hex');
}

export function buildFingerprintDocId(
  secret: string,
  type: PrinterSignalType,
  value: string
): string {
  const shortType =
    type === 'machine_guid'
      ? 'mg'
      : type === 'bios_uuid'
      ? 'bu'
      : type === 'board_serial'
      ? 'bs'
      : 'up';
  return `fp_${shortType}_${hmacHex(secret, `fp|${type}|${value}`).slice(0, 32)}`;
}

export async function processAgentHostMeta(
  deps: SpamGuardDeps,
  params: { shopId: string; meta: HostMetaPayload }
): Promise<void> {
  const shopId = String(params.shopId || '').trim();
  if (!VALID_SHOP_ID_RE.test(shopId)) return;

  const signals = extractNormalizedSignals(params.meta);
  if (signals.length === 0) return;

  // Verify shop exists before recording or flagging (prevents fabricated shopId poisoning)
  const shop = await deps.getDoc('shops', shopId);
  if (!shop) return;

  const shopName = String(shop.name || 'Print Shop').trim().slice(0, 160);
  const ownerEmail = String(shop.email || '').trim().toLowerCase().slice(0, 200);
  const phone = String(shop.whatsappPhone || shop.phone || '').trim().slice(0, 32);
  const referralCode = String(shop.referralCode || '').trim().toUpperCase().slice(0, 32);
  const now = Date.now();

  const matches: Array<{
    signalType: PrinterSignalType;
    firstDoc: any;
  }> = [];

  for (const sig of signals) {
    const fpId = buildFingerprintDocId(deps.hmacSecret, sig.type, sig.value);
    const existingFp = await deps.getDoc('printer_fingerprints', fpId);

    if (!existingFp) {
      const proof = hmacHex(deps.hmacSecret, `pfp:${fpId}:${shopId}:${now}`);
      await deps.updateDoc('printer_fingerprints', fpId, {
        fpId,
        signalType: sig.type,
        firstShopId: shopId,
        firstShopName: shopName,
        firstOwnerEmail: ownerEmail,
        firstPhone: phone,
        firstReferralCode: referralCode,
        firstSeenAt: now,
        lastSeenAt: now,
        serverProof: proof,
      });
      continue;
    }

    const firstShopId = String(existingFp.firstShopId || '').trim();
    if (!firstShopId || firstShopId === shopId) {
      // Same shop reporting again — lightly refresh lastSeenAt if older than 12 hours
      const lastSeen = Number(existingFp.lastSeenAt || 0);
      if (now - lastSeen > 12 * 60 * 60 * 1000) {
        const proof = hmacHex(deps.hmacSecret, `pfp_touch:${fpId}:${firstShopId || shopId}:${now}`);
        await deps.updateDoc('printer_fingerprints', fpId, {
          lastSeenAt: now,
          serverProof: proof,
        });
      }
      continue;
    }

    // Matched a DIFFERENT previously registered shop
    matches.push({ signalType: sig.type, firstDoc: existingFp });
  }

  if (matches.length === 0) return;

  // Check existing flag so we never overwrite an admin's explicit 'cleared' decision
  const existingFlag = await deps.getDoc('spam_account_flags', shopId);
  if (existingFlag && existingFlag.status === 'cleared') {
    return;
  }

  const primary = matches[0].firstDoc;
  const mergedSignals = Array.from(
    new Set([
      ...(Array.isArray(existingFlag?.matchedSignals) ? existingFlag.matchedSignals : []),
      ...matches.map((m) => m.signalType),
    ])
  )
    .map((s) => String(s).slice(0, 40))
    .slice(0, 10);

  const partner = referralCode ? deps.findPartnerByCode(referralCode) : null;
  const nextStatus: SpamFlagRecord['status'] =
    existingFlag?.status === 'locked_on_payment' || existingFlag?.status === 'confirmed_spam'
      ? existingFlag.status
      : 'flagged';

  const createdAt = Number(existingFlag?.createdAt) || now;
  const flagProof = hmacHex(
    deps.hmacSecret,
    `spam_flag:${shopId}:${String(primary.firstShopId || '')}:${nextStatus}:${now}`
  );

  await deps.updateDoc('spam_account_flags', shopId, {
    shopId,
    shopName,
    ownerEmail,
    phone,
    referralCode,
    referrerPartnerPhone: String(partner?.phone || existingFlag?.referrerPartnerPhone || '').slice(0, 20),
    referrerPartnerName: String(partner?.name || existingFlag?.referrerPartnerName || '').slice(0, 120),
    matchedShopId: String(primary.firstShopId || existingFlag?.matchedShopId || '').slice(0, 128),
    matchedShopName: String(primary.firstShopName || existingFlag?.matchedShopName || '').slice(0, 160),
    matchedOwnerEmail: String(primary.firstOwnerEmail || existingFlag?.matchedOwnerEmail || '').slice(0, 200),
    matchedPhone: String(primary.firstPhone || existingFlag?.matchedPhone || '').slice(0, 32),
    matchedReferralCode: String(primary.firstReferralCode || existingFlag?.matchedReferralCode || '').slice(0, 32),
    matchedSignals: mergedSignals,
    status: nextStatus,
    notifiedPartnerLocked: Boolean(existingFlag?.notifiedPartnerLocked),
    ...(existingFlag?.paymentLockedAt ? { paymentLockedAt: Number(existingFlag.paymentLockedAt) } : {}),
    ...(existingFlag?.planAtLock ? { planAtLock: String(existingFlag.planAtLock).slice(0, 80) } : {}),
    ...(existingFlag?.adminNote ? { adminNote: String(existingFlag.adminNote).slice(0, 400) } : {}),
    createdAt,
    updatedAt: now,
    serverProof: flagProof,
  });
}

export async function getActiveSpamFlagForShop(
  deps: Pick<SpamGuardDeps, 'getDoc'>,
  shopId: string
): Promise<SpamFlagRecord | null> {
  const cleanId = String(shopId || '').trim();
  if (!VALID_SHOP_ID_RE.test(cleanId)) return null;
  try {
    const flag = await deps.getDoc('spam_account_flags', cleanId);
    if (!flag) return null;
    if (flag.status === 'cleared') return null;
    return flag as SpamFlagRecord;
  } catch {
    return null;
  }
}

export async function markSpamFlagLockedOnPayment(
  deps: Pick<SpamGuardDeps, 'hmacSecret' | 'updateDoc'>,
  shopId: string,
  planLabel: string,
  notifiedPartnerLocked: boolean
): Promise<void> {
  const cleanId = String(shopId || '').trim();
  if (!VALID_SHOP_ID_RE.test(cleanId)) return;
  const now = Date.now();
  const proof = hmacHex(deps.hmacSecret, `spam_lock:${cleanId}:${now}`);
  await deps.updateDoc('spam_account_flags', cleanId, {
    status: 'locked_on_payment',
    paymentLockedAt: now,
    planAtLock: String(planLabel || 'Paid Plan').slice(0, 80),
    notifiedPartnerLocked: Boolean(notifiedPartnerLocked),
    updatedAt: now,
    serverProof: proof,
  });
}
