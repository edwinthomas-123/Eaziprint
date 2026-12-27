import crypto from 'crypto';

export type PrinterSignalType =
  | 'machine_guid'
  | 'bios_uuid'
  | 'board_serial'
  | 'usb_printer_serial'
  | 'device_token'
  | 'browser_fp'
  | 'phone_number'
  | 'printer_id'
  | 'printer_profile';

export interface HostMetaPayload {
  mId?: unknown;
  bId?: unknown;
  sId?: unknown;
  pIds?: unknown;
  printers?: unknown;
  hostName?: unknown;
}

export interface ShopAccountSignalPayload {
  shopId: string;
  deviceToken?: unknown;
  browserFp?: unknown;
  phone?: unknown;
  printers?: unknown;
  district?: unknown;
  authToken?: string;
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

const VIRTUAL_PRINTER_RE =
  /\b(microsoft\s+print\s+to\s+pdf|microsoft\s+xps|onenote|fax|send\s+to\s+onenote|adobe\s+pdf|foxit\s+.*pdf|pdfcreator|cutepdf|anydesk|teamviewer|virtual|save\s+as\s+pdf|google\s+cloud\s+print|root\s+print\s+queue)\b/i;

export function isVirtualPrinterName(raw: unknown): boolean {
  const s = String(raw || '').trim();
  if (!s || s.length < 3) return true;
  return VIRTUAL_PRINTER_RE.test(s);
}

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

export function normalizePhoneSignal(raw: unknown): string {
  const digits = String(raw || '').replace(/\D+/g, '');
  if (digits.length < 10) return '';
  const tail10 = digits.slice(-10);
  // Reject obvious dummy sequences like 0000000000 or 9999999999
  if (/^(\d)\1{9}$/.test(tail10)) return '';
  return tail10;
}

function normalizeDistrictKey(raw: unknown): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9 ]+/g, '')
    .replace(/\s+/g, ' ')
    .slice(0, 48);
}

function normalizePrinterNameKey(raw: unknown): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/\s*\(COPY\s*\d+\)\s*/gi, '')
    .replace(/\s+/g, ' ')
    .slice(0, 80);
}

function isDistinctHardwarePrinterId(raw: unknown, printerName?: string): boolean {
  const s = String(raw || '').trim();
  if (s.length < 8) return false;
  // Ignore synthetic IDs derived purely from the printer model name (e.g. "prn_EPSON_L3210")
  if (/^prn_/i.test(s)) return false;
  const compactId = s.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const compactName = String(printerName || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (compactName && compactId === compactName) return false;
  // Require real ID-like structure (USB/WSD/serial/IP/UUID/hex/long alphanumeric)
  return /[0-9]/.test(compactId) && compactId.length >= 8;
}

export function extractNormalizedSignals(
  meta: HostMetaPayload | null | undefined
): Array<{ type: PrinterSignalType; value: string }> {
  if (!meta || typeof meta !== 'object') return [];
  const results: Array<{ type: PrinterSignalType; value: string }> = [];
  const seen = new Set<string>();

  const push = (type: PrinterSignalType, raw: unknown) => {
    if (results.length >= 16) return;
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

export function extractPrinterSignals(
  printers: unknown,
  district?: unknown
): Array<{ type: PrinterSignalType; value: string }> {
  if (!Array.isArray(printers) || printers.length === 0) return [];
  const results: Array<{ type: PrinterSignalType; value: string }> = [];
  const seen = new Set<string>();

  const push = (type: PrinterSignalType, val: string) => {
    if (results.length >= 12 || !val) return;
    const key = `${type}:${val}`;
    if (seen.has(key)) return;
    seen.add(key);
    results.push({ type, value: val });
  };

  const realNames: string[] = [];
  for (const item of printers.slice(0, 12)) {
    const pName = typeof item === 'string' ? item : String(item?.name || '');
    if (isVirtualPrinterName(pName)) continue;

    const cleanName = normalizePrinterNameKey(pName);
    if (cleanName && !realNames.includes(cleanName)) {
      realNames.push(cleanName);
    }

    if (item && typeof item === 'object') {
      const pIdRaw = item.serialNumber || item.usbSerial || item.deviceId || item.portName || item.id;
      if (isDistinctHardwarePrinterId(pIdRaw, pName)) {
        const cleanPid = normalizeSignalValue(String(pIdRaw));
        if (cleanPid) push('printer_id', cleanPid);
      }
    }
  }

  // Only match same printer model when in the SAME district to avoid false positives across cities
  const distKey = normalizeDistrictKey(district);
  if (distKey.length >= 3 && realNames.length > 0) {
    for (const nm of realNames.slice(0, 4)) {
      if (nm.length >= 4) {
        push('printer_profile', `${distKey}|${nm}`);
      }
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
      : type === 'usb_printer_serial'
      ? 'up'
      : type === 'device_token'
      ? 'dt'
      : type === 'browser_fp'
      ? 'bf'
      : type === 'phone_number'
      ? 'pn'
      : type === 'printer_id'
      ? 'pi'
      : 'pr';
  return `fp_${shortType}_${hmacHex(secret, `fp|${type}|${value}`).slice(0, 32)}`;
}

async function recordAndMatchSignals(
  deps: SpamGuardDeps,
  shopId: string,
  shop: any,
  signals: Array<{ type: PrinterSignalType; value: string }>,
  adminAuthToken?: string
): Promise<boolean> {
  if (!VALID_SHOP_ID_RE.test(shopId) || !shop || signals.length === 0) return false;

  const shopName = String(shop.name || 'Print Shop').trim().slice(0, 160);
  const ownerEmail = String(shop.email || '').trim().toLowerCase().slice(0, 200);
  const phone = String(shop.whatsappPhone || shop.phone || '').trim().slice(0, 32);
  const referralCode = String(shop.referralCode || '').trim().toUpperCase().slice(0, 32);
  const now = Date.now();
  const shopCreatedAt = Number(shop.createdAt) || now;

  const matches: Array<{
    signalType: PrinterSignalType;
    firstDoc: any;
  }> = [];

  for (const sig of signals) {
    const fpId = buildFingerprintDocId(deps.hmacSecret, sig.type, sig.value);
    const existingFp = await deps.getDoc('printer_fingerprints', fpId, adminAuthToken).catch(() => null);

    if (!existingFp) {
      const proof = hmacHex(deps.hmacSecret, `pfp:${fpId}:${shopId}:${now}`);
      await deps
        .updateDoc(
          'printer_fingerprints',
          fpId,
          {
            fpId,
            signalType: sig.type,
            firstShopId: shopId,
            firstShopName: shopName,
            firstOwnerEmail: ownerEmail,
            firstPhone: phone,
            firstReferralCode: referralCode,
            firstSeenAt: shopCreatedAt < now ? shopCreatedAt : now,
            lastSeenAt: now,
            serverProof: proof,
          },
          adminAuthToken
        )
        .catch(() => {});
      continue;
    }

    const firstShopId = String(existingFp.firstShopId || '').trim();
    if (!firstShopId || firstShopId === shopId) {
      const lastSeen = Number(existingFp.lastSeenAt || 0);
      if (now - lastSeen > 12 * 60 * 60 * 1000) {
        const proof = hmacHex(deps.hmacSecret, `pfp_touch:${fpId}:${firstShopId || shopId}:${now}`);
        await deps
          .updateDoc(
            'printer_fingerprints',
            fpId,
            {
              lastSeenAt: now,
              serverProof: proof,
            },
            adminAuthToken
          )
          .catch(() => {});
      }
      continue;
    }

    // Matched a DIFFERENT previously registered shop
    matches.push({ signalType: sig.type, firstDoc: existingFp });
  }

  if (matches.length === 0) return false;

  // Never overwrite an admin's explicit 'cleared' decision (enforced by Firestore rules too!)
  const existingFlag = adminAuthToken
    ? await deps.getDoc('spam_account_flags', shopId, adminAuthToken).catch(() => null)
    : null;
  if (existingFlag && existingFlag.status === 'cleared') {
    return false;
  }

  // Prefer strong hardware / device / phone matches as the primary matched shop record
  const strengthRank: Record<PrinterSignalType, number> = {
    usb_printer_serial: 1,
    machine_guid: 2,
    bios_uuid: 3,
    board_serial: 4,
    printer_id: 5,
    device_token: 6,
    phone_number: 7,
    browser_fp: 8,
    printer_profile: 9,
  };
  matches.sort((a, b) => (strengthRank[a.signalType] || 99) - (strengthRank[b.signalType] || 99));

  const primary = matches[0].firstDoc;
  const mergedSignals = Array.from(
    new Set([
      ...(Array.isArray(existingFlag?.matchedSignals) ? existingFlag.matchedSignals : []),
      ...matches.map((m) => m.signalType),
    ])
  )
    .map((s) => String(s).slice(0, 40))
    .slice(0, 20);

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

  // Preserve original flagged phone number even if the shop later edits its profile phone
  const recordedPhone = String(existingFlag?.phone || phone || '').trim().slice(0, 32);

  await deps.updateDoc(
    'spam_account_flags',
    shopId,
    {
      shopId,
      shopName,
      ownerEmail,
      phone: recordedPhone,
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
    },
    adminAuthToken
  );

  return true;
}

export async function processAgentHostMeta(
  deps: SpamGuardDeps,
  params: { shopId: string; meta: HostMetaPayload }
): Promise<void> {
  const shopId = String(params.shopId || '').trim();
  if (!VALID_SHOP_ID_RE.test(shopId)) return;

  const shop = await deps.getDoc('shops', shopId);
  if (!shop) return;

  const signals: Array<{ type: PrinterSignalType; value: string }> = [
    ...extractNormalizedSignals(params.meta),
    ...extractPrinterSignals(params.meta?.printers ?? shop.printers, shop.district || shop.city),
  ];

  // Also bind current shop phone(s) so changing number later in Edit Profile stays caught
  const seenPhones = new Set<string>();
  for (const rawPh of [shop.phone, shop.whatsappPhone]) {
    const pKey = normalizePhoneSignal(rawPh);
    if (pKey && !seenPhones.has(pKey)) {
      seenPhones.add(pKey);
      signals.push({ type: 'phone_number', value: pKey });
    }
  }

  if (signals.length === 0) return;
  await recordAndMatchSignals(deps, shopId, shop, signals);
}

export async function processShopAccountSignals(
  deps: SpamGuardDeps,
  params: ShopAccountSignalPayload
): Promise<boolean> {
  const shopId = String(params.shopId || '').trim();
  if (!VALID_SHOP_ID_RE.test(shopId)) return false;

  const shop = await deps.getDoc('shops', shopId, params.authToken);
  if (!shop) return false;

  const signals: Array<{ type: PrinterSignalType; value: string }> = [];

  // 1. Persistent browser/device ID token (localStorage + cookie + IndexedDB)
  const devTok = typeof params.deviceToken === 'string' ? params.deviceToken.trim().toUpperCase() : '';
  if (/^DEV_[A-F0-9]{16,48}$/.test(devTok)) {
    signals.push({ type: 'device_token', value: devTok });
  }

  // 2. Deterministic browser hardware fingerprint (survives Incognito / clearing storage)
  const bfp = typeof params.browserFp === 'string' ? params.browserFp.trim().toUpperCase() : '';
  if (/^[A-F0-9]{24,64}$/.test(bfp)) {
    signals.push({ type: 'browser_fp', value: bfp });
  }

  // 3. Permanent phone history (captures signup phone, whatsapp phone, AND any edited phone)
  const seenPhones = new Set<string>();
  for (const rawPh of [params.phone, shop.phone, shop.whatsappPhone]) {
    const pKey = normalizePhoneSignal(rawPh);
    if (pKey && !seenPhones.has(pKey)) {
      seenPhones.add(pKey);
      signals.push({ type: 'phone_number', value: pKey });
    }
  }

  // 4. Connected printer IDs & same-district printer profile
  const districtVal = params.district || shop.district || shop.city;
  const printerSignals = extractPrinterSignals(
    Array.isArray(params.printers) && params.printers.length > 0 ? params.printers : shop.printers,
    districtVal
  );
  signals.push(...printerSignals);

  if (signals.length === 0) return false;
  // Pass undefined for adminAuthToken so writes execute as unauthenticated server-proofed REST calls
  return recordAndMatchSignals(deps, shopId, shop, signals, undefined);
}

export async function backfillAllShopsSignals(
  deps: SpamGuardDeps,
  shops: any[],
  authToken?: string
): Promise<{ scanned: number; flagged: number }> {
  // Sort oldest-first so the original legitimate shop permanently owns each phone/printer fingerprint
  const ordered = [...shops]
    .filter((s) => s && VALID_SHOP_ID_RE.test(String(s.id || s.shopId || '')))
    .sort((a, b) => (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0));

  let scanned = 0;
  let flagged = 0;
  for (const s of ordered) {
    const shopId = String(s.id || s.shopId).trim();
    const signals: Array<{ type: PrinterSignalType; value: string }> = [];
    const seenPhones = new Set<string>();
    for (const rawPh of [s.phone, s.whatsappPhone]) {
      const pKey = normalizePhoneSignal(rawPh);
      if (pKey && !seenPhones.has(pKey)) {
        seenPhones.add(pKey);
        signals.push({ type: 'phone_number', value: pKey });
      }
    }
    signals.push(...extractPrinterSignals(s.printers, s.district || s.city));
    if (signals.length === 0) continue;
    scanned++;
    const matched = await recordAndMatchSignals(deps, shopId, s, signals, authToken).catch(() => false);
    if (matched) flagged++;
  }
  return { scanned, flagged };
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
