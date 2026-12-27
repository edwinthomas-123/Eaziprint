import crypto from 'crypto';
import type express from 'express';

export interface RelayPrinter {
  id: string;
  name: string;
  displayName?: string;
  driver?: string;
  port?: string;
  connectionType?: 'USB' | 'Wi-Fi / Network' | 'AirPrint / IPP' | 'CUPS' | 'Local';
  status?: string;
  isDefault?: boolean;
  mappedServices?: string[];
  testPrinted?: boolean;
}

export interface RelayJob {
  id: string;
  shopId: string;
  type: 'test' | 'order';
  printerName?: string;
  token?: string;
  title?: string;
  copies?: number;
  color?: boolean;
  duplex?: boolean;
  createdAt: number;
  status: 'queued' | 'dispatched' | 'completed' | 'failed';
  error?: string;
}

interface ShopRelayState {
  shopId: string;
  relayToken: string;
  hostName: string;
  platform: string;
  version: string;
  airprintCapable: boolean;
  lastHeartbeat: number;
  lastFirestorePingAt?: number;
  printers: RelayPrinter[];
  deletedPrinterNames: Set<string>;
  jobs: RelayJob[];
}

interface PairCodeEntry {
  code: string;
  shopId: string;
  relayToken: string;
  expiresAt: number;
}

const VALID_SHOP_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const VALID_TOKEN_RE = /^[a-fA-F0-9]{16,128}$/;
const VALID_HOST_RE = /^[a-zA-Z0-9.-]+(:\d{1,5})?$/;

const VIRTUAL_PRINTER_PATTERNS = [
  'microsoft print to pdf',
  'microsoft xps document writer',
  'onenote',
  'send to onenote',
  'fax',
  'adobe pdf',
  'root print queue',
  'foxit pdf',
  'cutepdf',
  'anydesk printer',
  'default system printer',
  'canon pixma / imageclass',
  'hp laserjet / smart tank',
  'epson ecotank l-series',
  'brother dcp series',
];

function sanitizePrinterName(raw: string): string {
  return String(raw || '')
    .replace(/["'`$;|&<>\\\r\n\t]/g, '')
    .trim()
    .slice(0, 100);
}

function sanitizeOrderToken(raw: string): string {
  return String(raw || '')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 32) || 'JOB';
}

export function isVirtualOrMockPrinter(name: string): boolean {
  if (!name || typeof name !== 'string') return true;
  const lower = name.trim().toLowerCase();
  if (!lower) return true;
  return VIRTUAL_PRINTER_PATTERNS.some((p) => lower.includes(p));
}

function inferConnectionType(port?: string, driver?: string, platform?: string): RelayPrinter['connectionType'] {
  const p = (port || '').toLowerCase();
  const d = (driver || '').toLowerCase();
  if (p.includes('ipp') || p.includes('dnssd') || p.includes('airprint') || d.includes('airprint') || d.includes('ipp everywhere')) {
    return 'AirPrint / IPP';
  }
  if (p.includes('usb')) return 'USB';
  if (p.includes('wsd') || p.includes('ip_') || p.includes('tcp') || p.includes('socket') || p.includes('http') || /\d+\.\d+\.\d+\.\d+/.test(p)) {
    return 'Wi-Fi / Network';
  }
  if (platform === 'darwin' || platform === 'linux' || platform === 'docker') return 'CUPS';
  return 'Local';
}

function safeTokenCompare(a: string, b: string): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function sanitizeBaseUrl(req: express.Request): string {
  const rawHost = String(req.get('x-forwarded-host') || req.get('host') || '').split(',')[0].trim();
  const host = VALID_HOST_RE.test(rawHost)
    ? rawHost
    : 'ais-dev-egrk2wowcq2iiigeyghws5-162617806363.asia-southeast1.run.app';
  const rawProto = String(req.get('x-forwarded-proto') || req.protocol || 'https').split(',')[0].trim().toLowerCase();
  const proto = rawProto === 'http' && (host.startsWith('localhost') || host.startsWith('127.0.0.1')) ? 'http' : 'https';
  return `${proto}://${host}`;
}

export interface RelayDependencies {
  authenticateShopOwner: express.RequestHandler;
  getFirestoreDoc: (collectionName: string, docId: string, authToken?: string) => Promise<any | null>;
  updateFirestoreDoc: (collectionName: string, docId: string, fields: Record<string, any>, authToken?: string) => Promise<any | null>;
  queryFirestorePendingOrders: (shopId: string) => Promise<any[]>;
  onHostMeta?: (shopId: string, meta: any, hostName?: string, platform?: string) => Promise<void>;
}

export function registerPrintRelayRoutes(app: express.Express, deps: RelayDependencies) {
  const shopRelays = new Map<string, ShopRelayState>();
  const pairCodes = new Map<string, PairCodeEntry>();
  const pairAttempts = new Map<string, { count: number; resetAt: number }>();

  const getOrCreateRelayState = async (shopId: string, authToken?: string, ownerUid?: string): Promise<ShopRelayState> => {
    let state = shopRelays.get(shopId);
    if (state) return state;

    // Attempt to restore persisted relayToken and deleted printers from Firestore (only when authenticated)
    let relayToken = '';
    let deletedNames: string[] = [];
    let existingPrinters: RelayPrinter[] = [];

    if (authToken) {
      try {
        const priv = await deps.getFirestoreDoc('shop_private_settings', shopId, authToken);
        if (priv?.relayToken && typeof priv.relayToken === 'string' && VALID_TOKEN_RE.test(priv.relayToken)) {
          relayToken = priv.relayToken;
        }
        if (Array.isArray(priv?.deletedPrinterNames)) {
          deletedNames = priv.deletedPrinterNames.filter((n: any) => typeof n === 'string');
        }
      } catch (_) {}
    }

    if (!relayToken) {
      relayToken = crypto.randomBytes(24).toString('hex');
      if (authToken) {
        try {
          await deps.updateFirestoreDoc('shop_private_settings', shopId, {
            shopId,
            ownerId: ownerUid || shopId,
            relayToken,
            updatedAt: Date.now(),
          }, authToken);
        } catch (_) {}
      }
    }

    try {
      const shop = await deps.getFirestoreDoc('shops', shopId);
      if (Array.isArray(shop?.printers)) {
        existingPrinters = shop.printers.filter((p: any) => p?.name && !isVirtualOrMockPrinter(p.name));
      }
    } catch (_) {}

    state = {
      shopId,
      relayToken,
      hostName: '',
      platform: '',
      version: '',
      airprintCapable: false,
      lastHeartbeat: 0,
      printers: existingPrinters,
      deletedPrinterNames: new Set(deletedNames.map((n) => n.toLowerCase())),
      jobs: [],
    };
    shopRelays.set(shopId, state);
    return state;
  };

  const verifyRelayToken = async (shopId: string, providedToken?: string): Promise<ShopRelayState | null> => {
    if (!shopId || !VALID_SHOP_ID_RE.test(shopId)) return null;
    if (!providedToken || !VALID_TOKEN_RE.test(providedToken)) return null;
    const state = await getOrCreateRelayState(shopId);
    if (!safeTokenCompare(state.relayToken, providedToken)) return null;
    return state;
  };

  const formatPrintersForShop = (
    rawList: any[],
    deletedSet: Set<string>,
    platform: string,
    includeVirtual = false
  ): RelayPrinter[] => {
    const seen = new Set<string>();
    const results: RelayPrinter[] = [];
    for (const item of rawList) {
      const name = sanitizePrinterName(typeof item === 'string' ? item : String(item?.name || item?.Name || ''));
      if (!name) continue;
      const lower = name.toLowerCase();
      if (seen.has(lower)) continue;
      if (deletedSet.has(lower)) continue;
      if (!includeVirtual && isVirtualOrMockPrinter(name)) continue;

      seen.add(lower);
      const driver = typeof item === 'object' ? String(item?.driver || item?.DriverName || '') : '';
      const port = typeof item === 'object' ? String(item?.port || item?.PortName || '') : '';
      const rawStatus = typeof item === 'object' ? String(item?.status || item?.PrinterStatus || 'Ready') : 'Ready';
      const isDefault = typeof item === 'object' ? Boolean(item?.isDefault || item?.Default) : false;

      results.push({
        id: `rel_${name.replace(/[^a-zA-Z0-9]/g, '_').slice(0, 60)}`,
        name,
        displayName: name,
        driver: driver || undefined,
        port: port || undefined,
        connectionType: inferConnectionType(port, driver, platform),
        status: rawStatus === '0' || rawStatus.toLowerCase() === 'normal' ? 'Ready' : rawStatus,
        isDefault,
        mappedServices: ['Black & White Printing', 'Color Printing', 'Photo Printing'],
        testPrinted: true,
      });
    }
    return results;
  };

  // 1. Get live relay status & pairing credentials (Dashboard - Authenticated)
  app.get('/api/relay/status', deps.authenticateShopOwner, async (req, res) => {
    try {
      const shopId = String(req.query.shopId || '').trim();
      if (!VALID_SHOP_ID_RE.test(shopId)) {
        return res.status(400).json({ error: 'Invalid shopId' });
      }
      const state = await getOrCreateRelayState(shopId, (req as any).authToken, (req as any).user?.uid);
      const now = Date.now();
      const isOnline = state.lastHeartbeat > 0 && now - state.lastHeartbeat < 25_000;

      res.json({
        success: true,
        online: isOnline,
        lastHeartbeat: state.lastHeartbeat || null,
        secondsSincePing: state.lastHeartbeat ? Math.max(0, Math.round((now - state.lastHeartbeat) / 1000)) : null,
        hostName: state.hostName || null,
        platform: state.platform || null,
        version: state.version || null,
        airprintCapable: state.airprintCapable,
        relayToken: state.relayToken,
        printers: state.printers,
        deletedCount: state.deletedPrinterNames.size,
        pendingJobs: state.jobs.filter((j) => j.status === 'queued' || j.status === 'dispatched').length,
      });
    } catch (e: any) {
      res.status(500).json({ error: e.message || 'Failed to get relay status' });
    }
  });

  // 2. Generate 6-digit Pairing Code (PaperCut / PrintRelay style - Authenticated)
  app.post('/api/relay/pair-code', deps.authenticateShopOwner, async (req, res) => {
    try {
      const shopId = String(req.body?.shopId || '').trim();
      if (!VALID_SHOP_ID_RE.test(shopId)) {
        return res.status(400).json({ error: 'Invalid shopId' });
      }
      const state = await getOrCreateRelayState(shopId, (req as any).authToken, (req as any).user?.uid);

      // Clean expired codes
      const now = Date.now();
      for (const [k, v] of pairCodes.entries()) {
        if (v.expiresAt < now) pairCodes.delete(k);
      }

      const rawNum = crypto.randomInt(100000, 999999).toString();
      const formattedCode = `${rawNum.slice(0, 3)}-${rawNum.slice(3)}`;
      const expiresAt = now + 15 * 60 * 1000;

      pairCodes.set(rawNum, {
        code: formattedCode,
        shopId,
        relayToken: state.relayToken,
        expiresAt,
      });

      res.json({
        success: true,
        code: formattedCode,
        rawCode: rawNum,
        expiresAt,
        relayToken: state.relayToken,
      });
    } catch (e: any) {
      res.status(500).json({ error: e.message || 'Failed to generate pairing code' });
    }
  });

  // 3. Exchange 6-digit Pairing Code from local PC/Mac/Linux/Docker agent (rate-limited)
  app.post('/api/relay/pair-exchange', async (req, res) => {
    try {
      const ip = String(req.headers['x-forwarded-for'] || req.ip || 'unknown').split(',')[0].trim();
      const now = Date.now();
      const record = pairAttempts.get(ip);
      if (record && record.resetAt > now) {
        if (record.count >= 10) {
          return res.status(429).json({ error: 'Too many pairing attempts. Please wait a few minutes and try again.' });
        }
        record.count += 1;
      } else {
        pairAttempts.set(ip, { count: 1, resetAt: now + 10 * 60 * 1000 });
      }

      const rawCode = String(req.body?.code || '').replace(/[^0-9]/g, '');
      if (rawCode.length !== 6) {
        return res.status(400).json({ error: 'Invalid 6-digit pairing code' });
      }
      const entry = pairCodes.get(rawCode);
      if (!entry || entry.expiresAt < now) {
        pairCodes.delete(rawCode);
        return res.status(404).json({ error: 'Pairing code invalid or expired. Generate a new code in your dashboard.' });
      }
      pairCodes.delete(rawCode);
      pairAttempts.delete(ip);
      res.json({
        success: true,
        shopId: entry.shopId,
        relayToken: entry.relayToken,
      });
    } catch (e: any) {
      res.status(500).json({ error: e.message || 'Pairing failed' });
    }
  });

  // 4. Relay Heartbeat & Real Printer Sync (Called by local agent every 5s)
  app.post('/api/relay/heartbeat', async (req, res) => {
    try {
      const shopId = String(req.body?.shopId || '').trim();
      const token = String(req.headers['x-relay-token'] || req.body?.relayToken || '').trim();
      const state = await verifyRelayToken(shopId, token);
      if (!state) {
        return res.status(401).json({ error: 'Invalid shopId or relay token' });
      }

      const hostName = String(req.body?.hostName || 'Shop PC').slice(0, 80);
      const platform = String(req.body?.platform || 'win32').slice(0, 32);
      const version = String(req.body?.version || '3.0.0').slice(0, 24);
      const includeVirtual = Boolean(req.body?.includeVirtual);
      const airprintCapable = Boolean(req.body?.airprintCapable || platform === 'darwin' || platform === 'docker');

      // Normalize printers (handles PowerShell single-object vs array)
      let rawPrinters: any[] = [];
      if (Array.isArray(req.body?.printers)) {
        rawPrinters = req.body.printers;
      } else if (req.body?.printers && typeof req.body.printers === 'object') {
        rawPrinters = [req.body.printers];
      }

      const filtered = formatPrintersForShop(rawPrinters, state.deletedPrinterNames, platform, includeVirtual);
      const prevSignature = JSON.stringify(state.printers.map((p) => `${p.name}:${p.isDefault}:${p.status}`));
      const nextSignature = JSON.stringify(filtered.map((p) => `${p.name}:${p.isDefault}:${p.status}`));

      state.hostName = hostName;
      state.platform = platform;
      state.version = version;
      state.airprintCapable = airprintCapable;
      state.lastHeartbeat = Date.now();
      state.printers = filtered;

      // Persist printer snapshot & live lastPing in device_sessions/relay_<shopId>
      // on printer changes AND every 30s so steady printers never falsely expire to Offline.
      const nowMs = Date.now();
      const shouldPersistPing =
        prevSignature !== nextSignature ||
        nowMs - (state.lastFirestorePingAt || 0) >= 30_000;
      if (shouldPersistPing) {
        const cleanShopId = shopId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80) || 'shop';
        try {
          await deps.updateFirestoreDoc('device_sessions', `relay_${cleanShopId}`, {
            shopId: cleanShopId,
            online: true,
            hostName,
            platform,
            version,
            lastPing: state.lastHeartbeat,
            printersJson: JSON.stringify(filtered),
            updatedAt: nowMs,
          });
          state.lastFirestorePingAt = nowMs;
        } catch (_) {}
      }

      if (deps.onHostMeta && ((req.body?.meta && typeof req.body.meta === 'object') || filtered.length > 0)) {
        const mergedMeta = {
          ...(req.body?.meta && typeof req.body.meta === 'object' ? req.body.meta : {}),
          printers: filtered,
          hostName,
        };
        void deps.onHostMeta(shopId, mergedMeta, hostName, platform).catch(() => {});
      }

      res.json({
        success: true,
        printersSynced: filtered.length,
        serverTime: Date.now(),
      });
    } catch (e: any) {
      res.status(500).json({ error: e.message || 'Heartbeat error' });
    }
  });

  // 5. Relay Poll for Pending Jobs (Queued Test Prints + Paid Customer Orders)
  app.get('/api/relay/poll', async (req, res) => {
    try {
      const shopId = String(req.query.shopId || '').trim();
      const token = String(req.headers['x-relay-token'] || req.query.token || '').trim();
      const state = await verifyRelayToken(shopId, token);
      if (!state) {
        return res.status(401).json({ error: 'Invalid shopId or relay token' });
      }

      state.lastHeartbeat = Date.now();
      if (state.lastHeartbeat - (state.lastFirestorePingAt || 0) >= 30_000) {
        const cleanShopId = shopId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80) || 'shop';
        try {
          await deps.updateFirestoreDoc('device_sessions', `relay_${cleanShopId}`, {
            shopId: cleanShopId,
            online: true,
            lastPing: state.lastHeartbeat,
            updatedAt: state.lastHeartbeat,
          });
          state.lastFirestorePingAt = state.lastHeartbeat;
        } catch (_) {}
      }

      // Clean old completed jobs (> 5 min)
      const cutoff = Date.now() - 5 * 60 * 1000;
      state.jobs = state.jobs.filter((j) => j.createdAt > cutoff || j.status === 'queued');

      const queuedJobs: RelayJob[] = [];
      for (const job of state.jobs) {
        if (job.status === 'queued') {
          job.status = 'dispatched';
          queuedJobs.push(job);
        }
      }

      // Also check paid customer orders in Firestore
      let pendingOrders: any[] = [];
      try {
        pendingOrders = await deps.queryFirestorePendingOrders(shopId);
      } catch (_) {}

      const orderJobs = pendingOrders.map((ord: any) => ({
        id: String(ord.id || '').replace(/[^a-zA-Z0-9_-]/g, ''),
        shopId,
        type: 'order',
        token: sanitizeOrderToken(ord.token || String(ord.id || '').slice(0, 6)),
        printerName: sanitizePrinterName(ord.targetPrinter || state.printers.find((p) => p.isDefault)?.name || state.printers[0]?.name || ''),
        copies: Math.min(99, Math.max(1, Number(ord.settings?.copies) || 1)),
        color: ord.settings?.color === 'Color',
        duplex: ord.settings?.sides === 'Double',
        downloadPath: `/api/companion/download-pdf/${encodeURIComponent(ord.id)}`,
      }));

      res.json({
        success: true,
        jobs: [...queuedJobs, ...orderJobs],
      });
    } catch (e: any) {
      res.status(500).json({ error: e.message || 'Poll error' });
    }
  });

  // 6. Relay Job Acknowledgment
  app.post('/api/relay/ack', async (req, res) => {
    try {
      const shopId = String(req.body?.shopId || '').trim();
      const token = String(req.headers['x-relay-token'] || req.body?.relayToken || '').trim();
      const state = await verifyRelayToken(shopId, token);
      if (!state) {
        return res.status(401).json({ error: 'Invalid shopId or relay token' });
      }

      const jobId = String(req.body?.jobId || '').trim();
      const jobType = String(req.body?.type || 'order');
      const status = String(req.body?.status || 'completed');
      const errorMsg = req.body?.error ? String(req.body.error).slice(0, 200) : undefined;

      if (jobType === 'test') {
        const job = state.jobs.find((j) => j.id === jobId);
        if (job) {
          job.status = status === 'failed' ? 'failed' : 'completed';
          job.error = errorMsg;
        }
      } else if (jobId && VALID_SHOP_ID_RE.test(jobId)) {
        const isFailed = status === 'failed';
        await deps.updateFirestoreDoc('orders', jobId, {
          status: isFailed ? 'Payment Complete' : 'Printing Started',
          autoPrinted: !isFailed,
          ...(isFailed && errorMsg ? { autoPrintError: errorMsg } : {}),
          ...(isFailed ? {} : { printedAt: Date.now() }),
          updatedAt: Date.now(),
        });
      }

      res.json({ success: true });
    } catch (e: any) {
      res.status(500).json({ error: e.message || 'Ack error' });
    }
  });

  // 7. Enqueue Cloud Test Print from Web Dashboard (Authenticated)
  app.post('/api/relay/test-print', deps.authenticateShopOwner, async (req, res) => {
    try {
      const shopId = String(req.body?.shopId || '').trim();
      const printerName = sanitizePrinterName(String(req.body?.printerName || ''));
      if (!VALID_SHOP_ID_RE.test(shopId)) {
        return res.status(400).json({ error: 'Invalid shopId' });
      }
      const state = await getOrCreateRelayState(shopId, (req as any).authToken, (req as any).user?.uid);
      const isOnline = state.lastHeartbeat > 0 && Date.now() - state.lastHeartbeat < 25_000;
      if (!isOnline) {
        return res.status(503).json({
          error: 'Relay is offline on your computer. Start the EaziPrints Connector once to enable cloud test printing.',
          offline: true,
        });
      }

      const job: RelayJob = {
        id: `test_${crypto.randomBytes(6).toString('hex')}`,
        shopId,
        type: 'test',
        printerName: printerName || sanitizePrinterName(state.printers.find((p) => p.isDefault)?.name || state.printers[0]?.name || ''),
        title: 'EaziPrints Connection Test Sheet',
        copies: 1,
        createdAt: Date.now(),
        status: 'queued',
      };
      state.jobs.push(job);

      res.json({
        success: true,
        jobId: job.id,
        printerName: job.printerName,
        message: `Test sheet queued for "${job.printerName || 'Default Printer'}"! Printing in ~2 seconds.`,
      });
    } catch (e: any) {
      res.status(500).json({ error: e.message || 'Failed to queue test print' });
    }
  });

  // 8. Delete Unwanted Printer (Persists blocklist so relay never re-adds it - Authenticated)
  app.delete('/api/relay/printer', deps.authenticateShopOwner, async (req, res) => {
    try {
      const shopId = String(req.body?.shopId || req.query?.shopId || '').trim();
      const printerName = String(req.body?.printerName || req.query?.printerName || '').trim();
      if (!VALID_SHOP_ID_RE.test(shopId) || !printerName) {
        return res.status(400).json({ error: 'shopId and printerName are required' });
      }
      const authToken = (req as any).authToken;
      const ownerUid = (req as any).user?.uid || shopId;
      const state = await getOrCreateRelayState(shopId, authToken, ownerUid);
      state.deletedPrinterNames.add(printerName.toLowerCase());
      state.printers = state.printers.filter((p) => p.name.toLowerCase() !== printerName.toLowerCase());

      try {
        if (authToken) {
          await deps.updateFirestoreDoc('shop_private_settings', shopId, {
            shopId,
            ownerId: ownerUid,
            deletedPrinterNames: Array.from(state.deletedPrinterNames),
            updatedAt: Date.now(),
          }, authToken);
        }
        await deps.updateFirestoreDoc('shops', shopId, {
          printers: state.printers,
          updatedAt: Date.now(),
        }, authToken);
      } catch (_) {}

      res.json({
        success: true,
        printers: state.printers,
        deletedCount: state.deletedPrinterNames.size,
      });
    } catch (e: any) {
      res.status(500).json({ error: e.message || 'Failed to delete printer' });
    }
  });

  // 9. Reset Ignored / Deleted Printers (Authenticated)
  app.post('/api/relay/reset-ignored', deps.authenticateShopOwner, async (req, res) => {
    try {
      const shopId = String(req.body?.shopId || '').trim();
      if (!VALID_SHOP_ID_RE.test(shopId)) {
        return res.status(400).json({ error: 'Invalid shopId' });
      }
      const authToken = (req as any).authToken;
      const ownerUid = (req as any).user?.uid || shopId;
      const state = await getOrCreateRelayState(shopId, authToken, ownerUid);
      state.deletedPrinterNames.clear();

      try {
        if (authToken) {
          await deps.updateFirestoreDoc('shop_private_settings', shopId, {
            shopId,
            ownerId: ownerUid,
            deletedPrinterNames: [],
            updatedAt: Date.now(),
          }, authToken);
        }
      } catch (_) {}

      res.json({ success: true, message: 'Hidden printers cleared. Next heartbeat will re-discover all physical printers.' });
    } catch (e: any) {
      res.status(500).json({ error: e.message || 'Failed to reset ignored printers' });
    }
  });

  // =========================================================================
  // DYNAMIC ZERO-FRICTION INSTALLER SCRIPTS (Windows, macOS/Linux, Docker)
  // =========================================================================

  // A. Windows PowerShell Auto-Installing Background Relay (inspired by Windows-AirPrint-Bridge & print-relay)
  app.get(['/relay.ps1', '/bridge.ps1', '/connect.ps1'], async (req, res) => {
    const shopId = String(req.query.shopId || '').trim();
    const token = String(req.query.token || '').trim();

    if (shopId && !VALID_SHOP_ID_RE.test(shopId)) {
      return res.status(400).type('text/plain').send('# Invalid shopId');
    }
    if (token && !VALID_TOKEN_RE.test(token)) {
      return res.status(400).type('text/plain').send('# Invalid relay token');
    }

    const apiHost = sanitizeBaseUrl(req);

    const psScript = `# EaziPrints Mobility Print Relay for Windows (Auto-Start + Real Physical Printer Discovery)
# Installs once to %LOCALAPPDATA%\\EaziPrints and runs silently every time Windows starts.
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$ErrorActionPreference = "SilentlyContinue"
$ApiHost = "${apiHost}"
$ShopId = "${shopId}"
$RelayToken = "${token}"
$InstallDir = Join-Path $env:LOCALAPPDATA "EaziPrints"
$ConfigFile = Join-Path $InstallDir "relay-config.json"
$RelayScript = Join-Path $InstallDir "eaziprints-relay.ps1"
$StartupVbs = Join-Path ([Environment]::GetFolderPath("Startup")) "EaziPrints-PrintRelay.vbs"
$LogFile = Join-Path $InstallDir "relay.log"

if (-not (Test-Path $InstallDir)) { New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null }

# Load saved config if not passed
if ((-not $ShopId -or -not $RelayToken) -and (Test-Path $ConfigFile)) {
    try {
        $saved = Get-Content $ConfigFile -Raw | ConvertFrom-Json
        if (-not $ShopId -and $saved.shopId) { $ShopId = $saved.shopId }
        if (-not $RelayToken -and $saved.relayToken) { $RelayToken = $saved.relayToken }
    } catch {}
}

# Interactive 6-digit Pairing Code fallback if still unconfigured
if (-not $ShopId -or -not $RelayToken) {
    Clear-Host
    Write-Host "====================================================================" -ForegroundColor Cyan
    Write-Host "              EAZIPRINTS EASY PRINTER CONNECTOR (WINDOWS)           " -ForegroundColor White
    Write-Host "====================================================================" -ForegroundColor Cyan
    Write-Host ""
    Write-Host "Enter the 6-digit Pairing Code shown in your EaziPrints Dashboard:" -ForegroundColor Yellow
    $code = Read-Host "6-Digit Code"
    $code = ($code -replace "[^0-9]", "")
    try {
        $pairBody = @{ code = $code } | ConvertTo-Json
        $pairRes = Invoke-RestMethod -Uri "$ApiHost/api/relay/pair-exchange" -Method Post -Body $pairBody -ContentType "application/json" -TimeoutSec 10
        if ($pairRes.success) {
            $ShopId = $pairRes.shopId
            $RelayToken = $pairRes.relayToken
            Write-Host "[OK] Paired successfully with Shop ID: $ShopId" -ForegroundColor Green
        } else {
            Write-Host "[ERROR] Invalid pairing code. Please generate a new code and try again." -ForegroundColor Red
            exit 1
        }
    } catch {
        Write-Host "[ERROR] Could not verify pairing code. Check internet connection." -ForegroundColor Red
        exit 1
    }
}

# Persist config for automatic restarts after reboot
@{
    shopId = $ShopId
    relayToken = $RelayToken
    apiHost = $ApiHost
} | ConvertTo-Json | Set-Content -Path $ConfigFile -Encoding UTF8

# Install self as persistent script + Windows Startup silent launcher if running interactively
if ($MyInvocation.MyCommand.Path -ne $RelayScript) {
    try {
        $dlScriptUrl = "$ApiHost/relay.ps1?shopId=$ShopId&token=$RelayToken"
        Invoke-WebRequest -Uri $dlScriptUrl -OutFile $RelayScript -TimeoutSec 15
        $vbsContent = "Set objShell = CreateObject(""WScript.Shell"")" + [Environment]::NewLine + "objShell.Run ""powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File """"$RelayScript"""""", 0, False"
        Set-Content -Path $StartupVbs -Value $vbsContent -Encoding ASCII
        Write-Host "[OK] Auto-Start installed! EaziPrints will stay connected even after PC restarts." -ForegroundColor Green
    } catch {}
}

function Get-PhysicalWindowsPrinters {
    $virtualPatterns = @(
        "microsoft print to pdf",
        "microsoft xps document writer",
        "onenote",
        "send to onenote",
        "fax",
        "adobe pdf",
        "root print queue",
        "foxit pdf",
        "cutepdf"
    )
    $list = New-Object System.Collections.ArrayList
    try {
        $raw = @(Get-Printer | Select-Object Name, DriverName, PortName, PrinterStatus, Default)
        foreach ($p in $raw) {
            if (-not $p.Name) { continue }
            $lower = $p.Name.ToLower()
            $isVirtual = $false
            foreach ($vp in $virtualPatterns) {
                if ($lower.Contains($vp)) { $isVirtual = $true; break }
            }
            if ($isVirtual) { continue }
            [void]$list.Add(@{
                name = [string]$p.Name
                driver = [string]$p.DriverName
                port = [string]$p.PortName
                status = [string]$p.PrinterStatus
                isDefault = [bool]$p.Default
            })
        }
    } catch {}
    return ,$list
}

function Send-RelayHeartbeat {
    $printers = Get-PhysicalWindowsPrinters
    $mId = ""; $bId = ""; $sId = ""; $pIds = @()
    try { $mId = [string](Get-ItemProperty -Path "HKLM:\\SOFTWARE\\Microsoft\\Cryptography" -Name "MachineGuid" -EA SilentlyContinue).MachineGuid } catch {}
    try { $bId = [string](Get-CimInstance Win32_ComputerSystemProduct -EA SilentlyContinue | Select-Object -First 1 -ExpandProperty UUID) } catch {}
    try { $sId = [string](Get-CimInstance Win32_BaseBoard -EA SilentlyContinue | Select-Object -First 1 -ExpandProperty SerialNumber) } catch {}
    try {
        foreach ($d in @(Get-CimInstance Win32_PnPEntity -Filter "PNPClass='Printer' OR PNPClass='Image' OR Service='usbprint'" -EA SilentlyContinue)) {
            $did = [string]$d.DeviceID
            if ($did -match "^(?i)(USB|USBPRINT)\\\\") {
                $parts = $did -split "\\\\"
                if ($parts.Count -ge 3) {
                    $tail = $parts[$parts.Count - 1].Trim()
                    if ($tail.Length -ge 6 -and $tail.Length -le 80 -and $tail -notmatch "&") { $pIds += $tail }
                }
            }
        }
    } catch {}
    $payload = @{
        shopId = $ShopId
        relayToken = $RelayToken
        hostName = $env:COMPUTERNAME
        platform = "win32"
        version = "3.0.0"
        airprintCapable = $false
        printers = @($printers)
        meta = @{ mId = $mId; bId = $bId; sId = $sId; pIds = @($pIds) }
    }
    $json = $payload | ConvertTo-Json -Depth 5
    $headers = @{ "x-relay-token" = $RelayToken }
    try {
        $res = Invoke-RestMethod -Uri "$ApiHost/api/relay/heartbeat" -Method Post -Body $json -ContentType "application/json; charset=utf-8" -Headers $headers -TimeoutSec 8
        return $printers
    } catch {
        return $printers
    }
}

function Print-FileSilently($FilePath, $PrinterName) {
    # Prefer SumatraPDF for 100% silent zero-popup PDF printing if installed
    $sumatraPaths = @(
        "$env:LOCALAPPDATA\\SumatraPDF\\SumatraPDF.exe",
        "$env:ProgramFiles\\SumatraPDF\\SumatraPDF.exe",
        "\${env:ProgramFiles(x86)}\\SumatraPDF\\SumatraPDF.exe"
    )
    $sumatra = $sumatraPaths | Where-Object { Test-Path $_ } | Select-Object -First 1
    if ($sumatra -and $FilePath.EndsWith(".pdf")) {
        if ($PrinterName) {
            Start-Process -FilePath $sumatra -ArgumentList "-print-to \`"$PrinterName\`" -silent \`"$FilePath\`"" -WindowStyle Hidden -Wait
        } else {
            Start-Process -FilePath $sumatra -ArgumentList "-print-to-default -silent \`"$FilePath\`"" -WindowStyle Hidden -Wait
        }
        return
    }
    if ($PrinterName) {
        Start-Process -FilePath $FilePath -Verb PrintTo -ArgumentList "\`"$PrinterName\`"" -WindowStyle Hidden
    } else {
        Start-Process -FilePath $FilePath -Verb Print -WindowStyle Hidden
    }
}

Write-Host ""
Write-Host "====================================================================" -ForegroundColor Cyan
Write-Host "  EAZIPRINTS PRINT RELAY ACTIVE  |  Shop: $ShopId" -ForegroundColor Green
Write-Host "====================================================================" -ForegroundColor Cyan

$detected = Send-RelayHeartbeat
Write-Host "[OK] Connected $($detected.Count) physical printer(s) to your web dashboard:" -ForegroundColor Green
foreach ($p in $detected) {
    $tag = if ($p.isDefault) { " [DEFAULT]" } else { "" }
    Write-Host "   -> $($p.name) ($($p.port))$tag" -ForegroundColor White
}
Write-Host ""
Write-Host "Auto-start is installed — this runs silently in the background every time Windows starts." -ForegroundColor Gray

# Prevent duplicate background loops using a named Mutex
$mutexName = "Global\\EaziPrintsRelay_$ShopId"
$createdNew = $false
$mutex = New-Object System.Threading.Mutex($true, $mutexName, [ref]$createdNew)
if (-not $createdNew) {
    Write-Host "[INFO] EaziPrints Relay is already running in the background!" -ForegroundColor Yellow
    Start-Sleep -Seconds 3
    exit 0
}

$lastHb = [DateTime]::Now
try {
    while ($true) {
        if (([DateTime]::Now - $lastHb).TotalSeconds -ge 6) {
            $lastHb = [DateTime]::Now
            Send-RelayHeartbeat | Out-Null
        }

        try {
            $headers = @{ "x-relay-token" = $RelayToken }
            $pollRes = Invoke-RestMethod -Uri "$ApiHost/api/relay/poll?shopId=$ShopId" -Method Get -Headers $headers -TimeoutSec 8
            if ($pollRes -and $pollRes.jobs) {
                foreach ($job in @($pollRes.jobs)) {
                    $target = [string]$job.printerName
                    if ($job.type -eq "test") {
                        Write-Host "[TEST PRINT] Printing test sheet on '$target'..." -ForegroundColor Cyan
                        $testText = @(
                            "==========================================",
                            "   EAZIPRINTS CLOUD PRINT RELAY TEST OK   ",
                            "==========================================",
                            "Printer   : $target",
                            "Computer  : $env:COMPUTERNAME",
                            "Shop ID   : $ShopId",
                            "Timestamp : $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')",
                            "",
                            "Status    : CONNECTED & AUTO-PRINT READY!",
                            "=========================================="
                        ) -join [Environment]::NewLine
                        try {
                            if ($target) {
                                $testText | Out-Printer -Name $target
                            } else {
                                $testText | Out-Printer
                            }
                            $ack = @{ shopId = $ShopId; jobId = $job.id; type = "test"; status = "completed" } | ConvertTo-Json
                            Invoke-RestMethod -Uri "$ApiHost/api/relay/ack" -Method Post -Body $ack -ContentType "application/json" -Headers $headers -TimeoutSec 6 | Out-Null
                            Write-Host "[SUCCESS] Test sheet printed on '$target'!" -ForegroundColor Green
                        } catch {
                            $ack = @{ shopId = $ShopId; jobId = $job.id; type = "test"; status = "failed"; error = $_.Exception.Message } | ConvertTo-Json
                            Invoke-RestMethod -Uri "$ApiHost/api/relay/ack" -Method Post -Body $ack -ContentType "application/json" -Headers $headers -TimeoutSec 6 | Out-Null
                        }
                    } else {
                        Write-Host "[ORDER PRINT] Processing Order #$($job.token) on '$target'..." -ForegroundColor Yellow
                        $pdfPath = Join-Path $env:TEMP "EaziPrints_Order_$($job.token).pdf"
                        $dlUrl = "$ApiHost$($job.downloadPath)"
                        try {
                            Invoke-WebRequest -Uri $dlUrl -OutFile $pdfPath -TimeoutSec 20
                            if (Test-Path $pdfPath) {
                                $copies = if ($job.copies -and $job.copies -gt 1) { [int]$job.copies } else { 1 }
                                for ($c = 0; $c -lt $copies; $c++) {
                                    Print-FileSilently $pdfPath $target
                                }
                                $ack = @{ shopId = $ShopId; jobId = $job.id; type = "order"; status = "completed" } | ConvertTo-Json
                                Invoke-RestMethod -Uri "$ApiHost/api/relay/ack" -Method Post -Body $ack -ContentType "application/json" -Headers $headers -TimeoutSec 6 | Out-Null
                                Write-Host "[SUCCESS] Order #$($job.token) dispatched to '$target'!" -ForegroundColor Green
                            }
                        } catch {
                            $ack = @{ shopId = $ShopId; jobId = $job.id; type = "order"; status = "failed"; error = $_.Exception.Message } | ConvertTo-Json
                            Invoke-RestMethod -Uri "$ApiHost/api/relay/ack" -Method Post -Body $ack -ContentType "application/json" -Headers $headers -TimeoutSec 6 | Out-Null
                        }
                    }
                }
            }
        } catch {}

        Start-Sleep -Seconds 2
    }
} finally {
    if ($mutex) { $mutex.ReleaseMutex(); $mutex.Dispose() }
}
`;

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.send(psScript);
  });

  // B. Windows 1-Click Downloadable .cmd Installer (Zero Typing! Double-click once and done!)
  app.get('/relay.cmd', async (req, res) => {
    const shopId = String(req.query.shopId || '').trim();
    const token = String(req.query.token || '').trim();

    if (!VALID_SHOP_ID_RE.test(shopId) || !VALID_TOKEN_RE.test(token)) {
      return res.status(400).type('text/plain').send('REM Invalid shopId or token');
    }

    const apiHost = sanitizeBaseUrl(req);
    const cmdContent = `@echo off
title EaziPrints 1-Click Printer Connector
color 0B
echo ====================================================================
echo          EAZIPRINTS 1-CLICK AUTO-CONNECT PRINTER INSTALLER
echo ====================================================================
echo.
echo Connecting your Windows USB and Wi-Fi printers to EaziPrints...
echo Auto-Start will also be enabled so it stays connected after reboots.
echo.
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "irm '${apiHost}/relay.ps1?shopId=${shopId}&token=${token}' | iex"
pause
`;

    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', 'attachment; filename="Connect-EaziPrints-Printer.cmd"');
    res.send(cmdContent);
  });

  // C. macOS & Linux 1-Line CUPS / AirPrint Installer (inspired by cups-avahi-airprint & print-relay)
  app.get('/relay.sh', async (req, res) => {
    const shopId = String(req.query.shopId || '').trim();
    const token = String(req.query.token || '').trim();

    if (shopId && !VALID_SHOP_ID_RE.test(shopId)) {
      return res.status(400).type('text/plain').send('# Invalid shopId');
    }
    if (token && !VALID_TOKEN_RE.test(token)) {
      return res.status(400).type('text/plain').send('# Invalid relay token');
    }

    const apiHost = sanitizeBaseUrl(req);
    const shScript = `#!/usr/bin/env bash
# EaziPrints CUPS / AirPrint Relay for macOS & Linux (Auto-Start Enabled)
set -u

API_HOST="${apiHost}"
SHOP_ID="${shopId}"
RELAY_TOKEN="${token}"
INSTALL_DIR="$HOME/.eaziprints"
SCRIPT_PATH="$INSTALL_DIR/relay.sh"
mkdir -p "$INSTALL_DIR"

if [ -z "$SHOP_ID" ] || [ -z "$RELAY_TOKEN" ]; then
  echo "Enter the 6-digit Pairing Code from your EaziPrints Dashboard:"
  read -r RAW_CODE
  CLEAN_CODE=$(echo "$RAW_CODE" | tr -cd '0-9')
  PAIR_JSON=$(curl -fsSL -X POST "$API_HOST/api/relay/pair-exchange" \\
    -H "Content-Type: application/json" \\
    -d "{\\"code\\":\\"$CLEAN_CODE\\"}" || true)
  SHOP_ID=$(echo "$PAIR_JSON" | sed -n 's/.*"shopId":"\\([^"]*\\)".*/\\1/p')
  RELAY_TOKEN=$(echo "$PAIR_JSON" | sed -n 's/.*"relayToken":"\\([^"]*\\)".*/\\1/p')
  if [ -z "$SHOP_ID" ] || [ -z "$RELAY_TOKEN" ]; then
    echo "[ERROR] Invalid or expired pairing code."
    exit 1
  fi
fi

# Save persistent copy and register auto-start if not already running from INSTALL_DIR
if [ "\${0:-}" != "$SCRIPT_PATH" ]; then
  curl -fsSL "$API_HOST/relay.sh?shopId=$SHOP_ID&token=$RELAY_TOKEN" -o "$SCRIPT_PATH" && chmod +x "$SCRIPT_PATH"
  if [ "$(uname -s)" = "Darwin" ]; then
    PLIST="$HOME/Library/LaunchAgents/com.eaziprints.relay.plist"
    mkdir -p "$HOME/Library/LaunchAgents"
    cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>com.eaziprints.relay</string>
  <key>ProgramArguments</key><array><string>/bin/bash</string><string>$SCRIPT_PATH</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
</dict></plist>
EOF
    launchctl unload "$PLIST" 2>/dev/null || true
    launchctl load "$PLIST" 2>/dev/null || true
    echo "[OK] Installed macOS LaunchAgent (auto-starts on every boot)."
  elif command -v systemctl >/dev/null 2>&1; then
    mkdir -p "$HOME/.config/systemd/user"
    cat > "$HOME/.config/systemd/user/eaziprints-relay.service" <<EOF
[Unit]
Description=EaziPrints CUPS Print Relay
After=network-online.target cups.service

[Service]
ExecStart=/bin/bash $SCRIPT_PATH
Restart=always
RestartSec=5

[Install]
WantedBy=default.target
EOF
    systemctl --user daemon-reload 2>/dev/null || true
    systemctl --user enable --now eaziprints-relay.service 2>/dev/null || true
    echo "[OK] Installed Linux systemd user service (auto-starts on boot)."
  fi
fi

OS_NAME=$(uname -s | tr '[:upper:]' '[:lower:]')
HOST_NAME=$(hostname | tr -cd 'a-zA-Z0-9._-')

send_heartbeat() {
  DEFAULT_PRINTER=$(lpstat -d 2>/dev/null | awk -F': ' '{print $2}' | tr -d '\\r\\n')
  PRINTERS_JSON="["
  FIRST=1
  while IFS= read -r line; do
    PNAME=$(echo "$line" | awk '{print $2}')
    [ -z "$PNAME" ] && continue
    IS_DEF="false"
    [ "$PNAME" = "$DEFAULT_PRINTER" ] && IS_DEF="true"
    [ "$FIRST" -eq 0 ] && PRINTERS_JSON="$PRINTERS_JSON,"
    FIRST=0
    ESC_NAME=$(echo "$PNAME" | sed 's/"/\\\\"/g')
    PRINTERS_JSON="$PRINTERS_JSON{\\"name\\":\\"$ESC_NAME\\",\\"port\\":\\"CUPS/AirPrint\\",\\"status\\":\\"Ready\\",\\"isDefault\\":$IS_DEF}"
  done < <(lpstat -p 2>/dev/null || true)
  PRINTERS_JSON="$PRINTERS_JSON]"

  curl -fsSL -X POST "$API_HOST/api/relay/heartbeat" \\
    -H "Content-Type: application/json" \\
    -H "x-relay-token: $RELAY_TOKEN" \\
    -d "{\\"shopId\\":\\"$SHOP_ID\\",\\"hostName\\":\\"$HOST_NAME\\",\\"platform\\":\\"$OS_NAME\\",\\"version\\":\\"3.0.0\\",\\"airprintCapable\\":true,\\"printers\\":$PRINTERS_JSON}" >/dev/null 2>&1 || true
}

echo "===================================================================="
echo "  EaziPrints CUPS / AirPrint Relay Active  |  Shop: $SHOP_ID"
echo "===================================================================="
send_heartbeat

TICK=0
while true; do
  TICK=$((TICK + 1))
  if [ $((TICK % 3)) -eq 0 ]; then
    send_heartbeat
  fi

  POLL_DATA=$(curl -fsSL "$API_HOST/api/relay/poll?shopId=$SHOP_ID" -H "x-relay-token: $RELAY_TOKEN" 2>/dev/null || true)
  if echo "$POLL_DATA" | grep -q '"id"'; then
    if command -v python3 >/dev/null 2>&1; then
      python3 - "$API_HOST" "$SHOP_ID" "$RELAY_TOKEN" "$POLL_DATA" <<'PYEOF'
import json, subprocess, sys, tempfile, urllib.request

api_host, shop_id, token, raw = sys.argv[1:5]
data = json.loads(raw)
for job in data.get("jobs", []):
    printer = job.get("printerName") or ""
    job_id = job.get("id")
    job_type = job.get("type", "order")
    try:
        if job_type == "test":
            with tempfile.NamedTemporaryFile("w", suffix=".txt", delete=False) as f:
                f.write(f"EaziPrints CUPS/AirPrint Test Sheet\\nPrinter: {printer}\\nShop: {shop_id}\\nStatus: CONNECTED & READY!\\n")
                path = f.name
            cmd = ["lp"] + (["-d", printer] if printer else []) + [path]
            subprocess.run(cmd, check=True)
        else:
            dl = api_host + job["downloadPath"]
            with tempfile.NamedTemporaryFile("wb", suffix=".pdf", delete=False) as f:
                f.write(urllib.request.urlopen(dl, timeout=20).read())
                path = f.name
            cmd = ["lp", "-n", str(job.get("copies", 1))]
            if printer:
                cmd += ["-d", printer]
            if job.get("duplex"):
                cmd += ["-o", "sides=two-sided-long-edge"]
            cmd.append(path)
            subprocess.run(cmd, check=True)
        ack = json.dumps({"shopId": shop_id, "jobId": job_id, "type": job_type, "status": "completed"}).encode()
    except Exception as ex:
        ack = json.dumps({"shopId": shop_id, "jobId": job_id, "type": job_type, "status": "failed", "error": str(ex)}).encode()
    req = urllib.request.Request(f"{api_host}/api/relay/ack", data=ack, headers={"Content-Type": "application/json", "x-relay-token": token}, method="POST")
    try:
        urllib.request.urlopen(req, timeout=8)
    except Exception:
        pass
PYEOF
    fi
  fi
  sleep 2
done
`;

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.send(shScript);
  });

  // D. Docker Compose Bundle (CUPS + Avahi AirPrint + EaziPrints Cloud Relay — inspired by chuckcharlie & SickHub)
  app.get('/relay-docker.yml', async (req, res) => {
    const shopId = String(req.query.shopId || '').trim();
    const token = String(req.query.token || '').trim();

    if (!VALID_SHOP_ID_RE.test(shopId) || !VALID_TOKEN_RE.test(token)) {
      return res.status(400).type('text/plain').send('# Invalid shopId or token');
    }

    const apiHost = sanitizeBaseUrl(req);
    const generatedCupsPassword = crypto.randomBytes(9).toString('base64url');
    const composeYml = `# EaziPrints Docker Print Server (CUPS + Avahi AirPrint + Cloud Auto-Print Relay)
# Turns any Linux PC or Raspberry Pi + USB printer into an AirPrint & EaziPrints Auto-Print Server!
# Run with: docker compose -f docker-compose.eaziprints.yml up -d
services:
  cups-airprint:
    image: olbat/cupsd:latest
    container_name: eaziprints-cups-airprint
    restart: unless-stopped
    network_mode: host
    privileged: true
    environment:
      - CUPSADMIN=admin
      - CUPSPASSWORD=${generatedCupsPassword}
    volumes:
      - /var/run/dbus:/var/run/dbus
      - /dev/bus/usb:/dev/bus/usb
      - cups_config:/etc/cups

  eaziprints-relay:
    image: python:3.12-slim
    container_name: eaziprints-cloud-relay
    restart: unless-stopped
    network_mode: host
    depends_on:
      - cups-airprint
    command: >
      sh -c "apt-get update -qq && apt-get install -y -qq cups-client curl >/dev/null &&
      curl -fsSL '${apiHost}/relay.sh?shopId=${shopId}&token=${token}' | bash"

volumes:
  cups_config:
`;

    res.setHeader('Content-Type', 'text/yaml; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="docker-compose.eaziprints.yml"');
    res.send(composeYml);
  });
}
