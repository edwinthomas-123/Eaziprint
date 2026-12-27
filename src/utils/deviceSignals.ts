const STORAGE_KEY = 'ezp_client_did';
const COOKIE_KEY = 'ezp_did';
const IDB_NAME = 'eaziprints_meta';
const IDB_STORE = 'kv';
const VALID_TOKEN_RE = /^DEV_[A-F0-9]{16,48}$/;

function randomDeviceToken(): string {
  const bytes = new Uint8Array(12);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  return `DEV_${hex}`;
}

function readCookieToken(): string {
  try {
    const m = document.cookie.match(new RegExp(`(?:^|;\\s*)${COOKIE_KEY}=([^;]+)`));
    const val = m ? decodeURIComponent(m[1]).trim().toUpperCase() : '';
    return VALID_TOKEN_RE.test(val) ? val : '';
  } catch {
    return '';
  }
}

function writeCookieToken(token: string): void {
  try {
    const maxAge = 60 * 60 * 24 * 365 * 2;
    document.cookie = `${COOKIE_KEY}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAge}; SameSite=Lax`;
  } catch {}
}

function readIdbToken(): Promise<string> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') return resolve('');
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        try {
          req.result.createObjectStore(IDB_STORE);
        } catch {}
      };
      req.onerror = () => resolve('');
      req.onsuccess = () => {
        try {
          const db = req.result;
          const tx = db.transaction(IDB_STORE, 'readonly');
          const g = tx.objectStore(IDB_STORE).get(STORAGE_KEY);
          g.onsuccess = () => {
            const val = typeof g.result === 'string' ? g.result.trim().toUpperCase() : '';
            db.close();
            resolve(VALID_TOKEN_RE.test(val) ? val : '');
          };
          g.onerror = () => {
            db.close();
            resolve('');
          };
        } catch {
          resolve('');
        }
      };
    } catch {
      resolve('');
    }
  });
}

function writeIdbToken(token: string): void {
  try {
    if (typeof indexedDB === 'undefined') return;
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      try {
        req.result.createObjectStore(IDB_STORE);
      } catch {}
    };
    req.onsuccess = () => {
      try {
        const db = req.result;
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(token, STORAGE_KEY);
        tx.oncomplete = () => db.close();
        tx.onerror = () => db.close();
      } catch {}
    };
  } catch {}
}

export async function getOrCreateDeviceToken(): Promise<string> {
  let token = '';
  try {
    const ls = (localStorage.getItem(STORAGE_KEY) || '').trim().toUpperCase();
    if (VALID_TOKEN_RE.test(ls)) token = ls;
  } catch {}
  if (!token) token = readCookieToken();
  if (!token) token = await readIdbToken();
  if (!token) token = randomDeviceToken();

  // Mirror across all three client stores so clearing only one store doesn't reset the ID
  try {
    localStorage.setItem(STORAGE_KEY, token);
  } catch {}
  writeCookieToken(token);
  writeIdbToken(token);
  return token;
}

function getWebglSignature(): string {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (!gl) return '';
    const g = gl as WebGLRenderingContext;
    const ext = g.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      const vendor = String(g.getParameter(ext.UNMASKED_VENDOR_WEBGL) || '');
      const renderer = String(g.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
      return `${vendor}|${renderer}`;
    }
    return String(g.getParameter(g.RENDERER) || '');
  } catch {
    return '';
  }
}

function getCanvasSignature(): string {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 240;
    canvas.height = 48;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    ctx.textBaseline = 'top';
    ctx.font = '14px Arial';
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(10, 4, 120, 22);
    ctx.fillStyle = '#10b981';
    ctx.fillText('EP-sig-9410', 14, 8);
    ctx.strokeStyle = 'rgba(14,165,233,0.7)';
    ctx.beginPath();
    ctx.arc(170, 24, 14, 0, Math.PI * 2);
    ctx.stroke();
    return canvas.toDataURL().slice(-120);
  } catch {
    return '';
  }
}

async function sha256Hex(input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(input);
    const hash = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase();
  }
  // Simple fallback hash if SubtleCrypto unavailable
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  return (
    (h1 >>> 0).toString(16).padStart(8, '0') +
    (h2 >>> 0).toString(16).padStart(8, '0') +
    (h1 ^ h2 >>> 0).toString(16).padStart(8, '0')
  ).toUpperCase();
}

export async function computeBrowserHardwareHash(): Promise<string> {
  try {
    const nav = typeof navigator !== 'undefined' ? navigator : ({} as any);
    const scr = typeof screen !== 'undefined' ? screen : ({} as any);
    const tz = Intl?.DateTimeFormat?.().resolvedOptions?.().timeZone || '';
    const parts = [
      String(scr.width || 0),
      String(scr.height || 0),
      String(scr.colorDepth || 0),
      String(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1),
      String(nav.hardwareConcurrency || 0),
      String((nav as any).deviceMemory || 0),
      String(nav.platform || ''),
      String(nav.maxTouchPoints || 0),
      tz,
      getWebglSignature(),
      getCanvasSignature(),
    ];
    return await sha256Hex(parts.join('||'));
  } catch {
    return '';
  }
}

export async function collectDeviceSignals(): Promise<{ deviceToken: string; browserFp: string }> {
  try {
    const [deviceToken, browserFp] = await Promise.all([
      getOrCreateDeviceToken(),
      computeBrowserHardwareHash(),
    ]);
    return { deviceToken, browserFp };
  } catch {
    return { deviceToken: '', browserFp: '' };
  }
}

export async function syncShopAccountSignals(
  idToken: string,
  payload?: { phone?: string; district?: string; printers?: any[] }
): Promise<void> {
  if (!idToken) return;
  try {
    const { deviceToken, browserFp } = await collectDeviceSignals();
    const printers = Array.isArray(payload?.printers)
      ? payload.printers.slice(0, 12).map((p: any) => ({
          id: String(p?.id || '').slice(0, 120),
          name: String(p?.name || '').slice(0, 120),
          serialNumber: p?.serialNumber ? String(p.serialNumber).slice(0, 120) : undefined,
          usbSerial: p?.usbSerial ? String(p.usbSerial).slice(0, 120) : undefined,
          deviceId: p?.deviceId ? String(p.deviceId).slice(0, 120) : undefined,
          portName: p?.portName ? String(p.portName).slice(0, 120) : undefined,
        }))
      : undefined;
    await fetch('/api/shops/sync-signals', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        deviceToken,
        browserFp,
        ...(payload?.phone ? { phone: String(payload.phone).slice(0, 32) } : {}),
        ...(payload?.district ? { district: String(payload.district).slice(0, 80) } : {}),
        ...(printers ? { printers } : {}),
      }),
    }).catch(() => {});
  } catch {}
}
