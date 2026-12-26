// Self-contained local + Firestore Cloud-Synced printer connector scripts (Windows, macOS/Linux, Docker)
// v4.6.0: Zero-AV-trigger Windows installer (~50% smaller, no C# DllImport/csc.exe/scriptblock::Create/-WindowStyle Hidden)
import firebaseConfig from '../../firebase-applet-config.json';
import {
  LOCAL_AGENT_PORT as SHARED_AGENT_PORT,
  AGENT_VERSION as SHARED_AGENT_VERSION,
  RELAY_ONLINE_TIMEOUT_MS as SHARED_RELAY_TIMEOUT_MS,
  buildWindowsAgentPs1Core,
  buildWindowsSelfContainedCmdCore,
  buildWindowsZipLauncherCmd,
  buildWindowsTinyCmd,
  compactPowerShell,
} from '../../windowsAgentTemplate';

export const LOCAL_AGENT_PORT = SHARED_AGENT_PORT;
export const LOCAL_AGENT_URL = `http://127.0.0.1:${LOCAL_AGENT_PORT}`;
export const AGENT_VERSION = SHARED_AGENT_VERSION;
export const RELAY_ONLINE_TIMEOUT_MS = SHARED_RELAY_TIMEOUT_MS;

export interface ConnectorConfig {
  shopId: string;
  agentToken: string;
  origin: string;
}

export function getRelayDocId(shopId: string): string {
  const clean = String(shopId || 'shop').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80) || 'shop';
  return `relay_${clean}`;
}

export function getOrCreateLocalAgentToken(shopId: string): string {
  const key = `eaziprints_local_token_${shopId || 'default'}`;
  try {
    const existing = localStorage.getItem(key);
    if (existing && /^[a-f0-9]{24,64}$/i.test(existing)) {
      return existing;
    }
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    const token = Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    localStorage.setItem(key, token);
    return token;
  } catch {
    return 'eaziprints0000000000000000000000';
  }
}

function safeId(raw: string): string {
  return String(raw || 'shop').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80) || 'shop';
}

function safeToken(raw: string): string {
  return String(raw || '').replace(/[^a-fA-F0-9]/g, '').slice(0, 64);
}

function safeOrigin(raw: string): string {
  try {
    const u = new URL(raw);
    if (u.protocol === 'https:' || u.protocol === 'http:') {
      return u.origin;
    }
  } catch {}
  if (typeof window !== 'undefined' && window.location?.origin?.startsWith('http')) {
    return window.location.origin;
  }
  return 'https://eaziprints.com';
}

function getFirestoreUrls(shopId: string): { baseUrl: string; docUrl: string; apiKey: string } {
  const projectId = firebaseConfig.projectId || '';
  const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
  const apiKey = firebaseConfig.apiKey || '';
  const docId = getRelayDocId(shopId);
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${dbId}/documents`;
  const docUrl = `${baseUrl}/device_sessions/${docId}`;
  return { baseUrl, docUrl, apiKey };
}

function toTemplateParams(config: ConnectorConfig) {
  return {
    shopId: safeId(config.shopId),
    agentToken: safeToken(config.agentToken),
    origin: safeOrigin(config.origin),
    projectId: firebaseConfig.projectId || '',
    firestoreDatabaseId: firebaseConfig.firestoreDatabaseId || '(default)',
    apiKey: firebaseConfig.apiKey || '',
  };
}

export function buildWindowsAgentPs1(config: ConnectorConfig): string {
  return buildWindowsAgentPs1Core(toTemplateParams(config));
}

async function gzipToBase64(text: string): Promise<{ b64: string; compressed: boolean }> {
  const utf8 = new TextEncoder().encode(text);
  if (typeof CompressionStream !== 'undefined') {
    try {
      const cs = new CompressionStream('gzip');
      const writer = cs.writable.getWriter();
      writer.write(utf8);
      writer.close();
      const ab = await new Response(cs.readable).arrayBuffer();
      const bytes = new Uint8Array(ab);
      let bin = '';
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      return { b64: btoa(bin), compressed: true };
    } catch {}
  }
  let bin = '';
  for (let i = 0; i < utf8.length; i++) bin += String.fromCharCode(utf8[i]);
  return { b64: btoa(bin), compressed: false };
}

export async function buildWindowsOneLinePowerShell(config: ConnectorConfig): Promise<string> {
  const fullPs1 = compactPowerShell(buildWindowsAgentPs1(config));
  const { b64, compressed } = await gzipToBase64(fullPs1);

  const decodeExpr = compressed
    ? `$b=[Convert]::FromBase64String('${b64}');$s=New-Object IO.StreamReader(New-Object IO.Compression.GzipStream((New-Object IO.MemoryStream(,$b)),[IO.Compression.CompressionMode]::Decompress));$c=$s.ReadToEnd()`
    : `$c=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${b64}'))`;

  return `$ab=if($env:LOCALAPPDATA){$env:LOCALAPPDATA}elseif($env:APPDATA){$env:APPDATA}else{$env:TEMP};$d=Join-Path $ab 'EaziPrints';New-Item -ItemType Directory -Path $d -Force|Out-Null;${decodeExpr};$f=Join-Path $d 'eaziprints-agent.ps1';Set-Content -LiteralPath $f -Value $c -Encoding ASCII -Force;$ps=Join-Path $PSHOME 'powershell.exe';if(-not(Test-Path -LiteralPath $ps)){$ps='powershell.exe'};& $ps -NoProfile -ExecutionPolicy Bypass -File $f -Install`;
}

export async function buildWindowsCmdInstaller(config: ConnectorConfig): Promise<string> {
  return buildWindowsSelfContainedCmdCore(toTemplateParams(config));
}

export function buildWindowsTinyCmdInstaller(config: ConnectorConfig): string {
  const p = toTemplateParams(config);
  const psUrl = `${p.origin}/api/agent/windows.ps1?shopId=${encodeURIComponent(p.shopId)}&token=${encodeURIComponent(p.agentToken)}`;
  return buildWindowsTinyCmd(psUrl);
}

// Pure TypeScript IEEE 802.3 CRC32 + STORE ZIP archive builder (works offline/preview & all browsers)
function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c ^= bytes[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

export function buildWindowsSafeZipBlob(config: ConnectorConfig): Blob {
  const enc = new TextEncoder();
  const cmdContent = buildWindowsZipLauncherCmd().replace(/\r?\n/g, '\r\n');
  const ps1Content = buildWindowsAgentPs1(config).replace(/\r?\n/g, '\r\n');
  const readmeContent = [
    `EAZIPRINTS PRINTER CONNECTOR v${AGENT_VERSION}`,
    '==========================================',
    '1. Right-click this ZIP -> Extract All (do not run from inside ZIP).',
    '2. Double-click "Connect-EaziPrints-Printer.cmd" inside the extracted folder.',
    '3. If Windows shows "Windows protected your PC", click More info -> Run anyway.',
    '4. Return to your browser and click Check Connection.',
  ].join('\r\n');

  const files = [
    { name: 'Connect-EaziPrints-Printer.cmd', data: enc.encode(cmdContent) },
    { name: 'eaziprints-agent.ps1', data: enc.encode(ps1Content) },
    { name: 'READ-ME-FIRST.txt', data: enc.encode(readmeContent) },
  ];

  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const f of files) {
    const nameBytes = enc.encode(f.name);
    const sum = crc32(f.data);
    const len = f.data.length;

    const lfh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lfh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0, true);
    lv.setUint16(8, 0, true); // STORE
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0x5421, true);
    lv.setUint32(14, sum, true);
    lv.setUint32(18, len, true);
    lv.setUint32(22, len, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    lfh.set(nameBytes, 30);

    const cdh = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cdh.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0, true);
    cv.setUint16(10, 0, true); // STORE
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, sum, true);
    cv.setUint32(20, len, true);
    cv.setUint32(24, len, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    cdh.set(nameBytes, 46);

    localParts.push(lfh, f.data);
    centralParts.push(cdh);
    offset += lfh.length + f.data.length;
  }

  let cdSize = 0;
  for (const c of centralParts) cdSize += c.length;
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const blobParts: BlobPart[] = [...localParts, ...centralParts, eocd].map((u) => {
    const ab = new ArrayBuffer(u.byteLength);
    new Uint8Array(ab).set(u);
    return ab;
  });
  return new Blob(blobParts, { type: 'application/zip' });
}

export function triggerBlobDownload(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * Generates a 100% self-contained macOS & Linux CUPS / AirPrint agent (v4.4.0)
 * Supports FIFO orderQueueJson + legacy orderJobJson + live error reporting!
 */
export function buildUnixAgentSh(config: ConnectorConfig): string {
  const shopId = safeId(config.shopId);
  const token = safeToken(config.agentToken);
  const origin = safeOrigin(config.origin);
  const { baseUrl, docUrl, apiKey } = getFirestoreUrls(shopId);

  return `#!/usr/bin/env bash
# EaziPrints Self-Contained CUPS / AirPrint Agent v${AGENT_VERSION}
set -euo pipefail

INSTALL_DIR="$HOME/.eaziprints"
PY_AGENT="$INSTALL_DIR/eaziprints_agent.py"
mkdir -p "$INSTALL_DIR"

cat > "$PY_AGENT" <<'PYEOF'
import base64, json, os, platform, re, socket, subprocess, tempfile, threading, time, urllib.request
from http.server import BaseHTTPRequestHandler, HTTPServer

PORT = ${LOCAL_AGENT_PORT}
SHOP_ID = "${shopId}"
AGENT_TOKEN = "${token}"
ALLOWED_ORIGIN = "${origin}"
FS_BASE_URL = "${baseUrl}"
FS_DOC_URL = "${docUrl}"
FS_API_KEY = "${apiKey}"

def get_printers():
    default_prn = ""
    try:
        out = subprocess.check_output(["lpstat", "-d"], text=True, stderr=subprocess.DEVNULL)
        if ":" in out:
            default_prn = out.split(":", 1)[1].strip()
    except Exception:
        pass
    printers = []
    try:
        out = subprocess.check_output(["lpstat", "-p", "-l"], text=True, stderr=subprocess.DEVNULL)
        blocks = []
        cur = None
        for line in out.splitlines():
            if line.startswith("printer "):
                if cur:
                    blocks.append(cur)
                cur = line
            elif cur is not None:
                cur += " " + line.strip()
        if cur:
            blocks.append(cur)
        for blk in blocks:
            parts = blk.split()
            if len(parts) >= 2 and parts[0] == "printer":
                name = parts[1].strip()
                low = blk.lower()
                status = "Ready"
                is_ready = True
                if "paper-jam" in low or "media-jam" in low or "jam" in low:
                    status = "Paper Jam"
                    is_ready = False
                elif "media-empty" in low or "out of paper" in low or "no paper" in low:
                    status = "Out of Paper"
                    is_ready = False
                elif "door-open" in low or "cover-open" in low:
                    status = "Cover Open"
                    is_ready = False
                elif "toner-empty" in low or "marker-supply-empty" in low:
                    status = "Out of Ink / Toner"
                    is_ready = False
                elif "disabled" in low or "paused" in low:
                    status = "Paused"
                    is_ready = False
                elif "offline" in low or "unreachable" in low or "not connected" in low:
                    status = "Offline"
                    is_ready = False
                elif "error" in low or "fault" in low or "stopped" in low:
                    status = "Printer Error"
                    is_ready = False
                printers.append({
                    "id": "cups_" + re.sub(r"[^a-zA-Z0-9]", "_", name),
                    "name": name,
                    "connectionType": "AirPrint / IPP" if platform.system() == "Darwin" else "CUPS",
                    "status": status,
                    "isReady": is_ready,
                    "isDefault": name == default_prn,
                })
    except Exception:
        pass
    return printers

def clean_name(s):
    return re.sub(r'[^a-zA-Z0-9 ._()/+:#,-]', "", str(s or "")).strip()[:100]

def print_test(target_name):
    target = clean_name(target_name)
    with tempfile.NamedTemporaryFile("w", suffix=".txt", delete=False) as f:
        f.write(f"EaziPrints Test Sheet\\nPrinter: {target or 'Default'}\\nHost: {socket.gethostname()}\\nAgent: v${AGENT_VERSION}\\nStatus: READY!\\n")
        tmp = f.name
    cmd = ["lp"] + (["-d", target] if target else []) + [tmp]
    subprocess.run(cmd, check=True)
    return target

def map_cups_media(paper_size):
    req = str(paper_size or "A4").strip().lower()
    if req == "a3":
        return "A3"
    if req == "legal":
        return "Legal"
    if req == "letter":
        return "Letter"
    if "6x4" in req or "4x6" in req:
        return "4x6"
    if "7x5" in req or "5x7" in req:
        return "5x7"
    if "8x6" in req or "6x8" in req:
        return "6x8"
    return "A4"

def print_page_files(files, target_name, copies=1, duplex=False, landscape=False, is_color=True, fit=True, paper_size="A4"):
    if not files:
        return False
    target = clean_name(target_name)
    cmd = ["lp", "-n", str(max(1, min(50, int(copies or 1))))]
    if target:
        cmd += ["-d", target]
    if duplex:
        cmd += ["-o", "sides=two-sided-long-edge"]
    else:
        cmd += ["-o", "sides=one-sided"]
    if landscape:
        cmd += ["-o", "landscape"]
    if is_color:
        cmd += ["-o", "ColorModel=RGB", "-o", "print-color-mode=color"]
    else:
        cmd += ["-o", "ColorModel=Gray", "-o", "print-color-mode=monochrome"]
    cmd += ["-o", f"media={map_cups_media(paper_size)}"]
    if fit:
        cmd += ["-o", "fit-to-page"]
    cmd += files
    subprocess.run(cmd, check=True)
    return True

verified_order_ids = set()

def verify_order(order_id):
    clean = re.sub(r"[^a-zA-Z0-9_-]", "", str(order_id or ""))
    if not clean:
        return False
    if clean in verified_order_ids:
        return True
    for attempt in range(2):
        try:
            with urllib.request.urlopen(f"{FS_BASE_URL}/orders/{clean}?key={FS_API_KEY}", timeout=8) as resp:
                doc = json.loads(resp.read().decode("utf-8"))
            fields = doc.get("fields", {})
            if fields.get("shopId", {}).get("stringValue") != SHOP_ID:
                return False
            pay = fields.get("paymentStatus", {}).get("stringValue", "")
            st = fields.get("status", {}).get("stringValue", "")
            if pay == "PAID" or st in ("Payment Complete", "Waiting", "Printing Started", "Ready for Pickup"):
                verified_order_ids.add(clean)
                return True
            return False
        except Exception:
            if attempt == 0:
                time.sleep(0.35)
    return False

def mark_order_printed(order_id, printer_name):
    clean = re.sub(r"[^a-zA-Z0-9_-]", "", str(order_id or ""))
    if not clean:
        return
    try:
        now_ms = str(int(time.time() * 1000))
        payload = {"fields": {
            "status": {"stringValue": "Printing Started"},
            "autoPrinted": {"booleanValue": True},
            "printedOnPrinter": {"stringValue": str(printer_name)},
            "printedAt": {"integerValue": now_ms},
            "updatedAt": {"integerValue": now_ms},
        }}
        masks = "&".join(f"updateMask.fieldPaths={k}" for k in payload["fields"].keys())
        req = urllib.request.Request(f"{FS_BASE_URL}/orders/{clean}?{masks}&key={FS_API_KEY}", data=json.dumps(payload).encode("utf-8"), headers={"Content-Type": "application/json"}, method="PATCH")
        urllib.request.urlopen(req, timeout=6)
    except Exception:
        pass

_last_meta_sig = ""
_last_meta_ts = 0.0

def collect_host_meta():
    m_id = ""
    b_id = ""
    p_ids = []
    try:
        sys_name = platform.system()
        if sys_name == "Darwin":
            out = subprocess.check_output(["ioreg", "-rd1", "-c", "IOPlatformExpertDevice"], text=True, stderr=subprocess.DEVNULL)
            m1 = re.search(r'"IOPlatformUUID"\\s*=\\s*"([^"]+)"', out)
            if m1:
                m_id = m1.group(1).strip()
            m2 = re.search(r'"IOPlatformSerialNumber"\\s*=\\s*"([^"]+)"', out)
            if m2:
                b_id = m2.group(1).strip()
        else:
            for pth in ("/etc/machine-id", "/var/lib/dbus/machine-id"):
                if os.path.exists(pth):
                    with open(pth, "r", encoding="utf-8") as mf:
                        val = mf.read().strip()
                        if val:
                            m_id = val
                            break
    except Exception:
        pass
    try:
        out = subprocess.check_output(["lpstat", "-v"], text=True, stderr=subprocess.DEVNULL)
        for line in out.splitlines():
            ms = re.search(r"serial=([A-Za-z0-9._:-]{6,80})", line, re.IGNORECASE)
            if ms:
                sv = ms.group(1).strip()
                if sv not in p_ids:
                    p_ids.append(sv)
    except Exception:
        pass
    return {"mId": m_id, "bId": b_id, "sId": "", "pIds": p_ids}

def send_host_meta(prn):
    global _last_meta_sig, _last_meta_ts
    try:
        if not ALLOWED_ORIGIN or not SHOP_ID:
            return
        sig = "|".join(str(p.get("name", "")) for p in (prn or []))
        now_ts = time.time()
        if sig == _last_meta_sig and _last_meta_ts > 0 and (now_ts - _last_meta_ts) < 1800:
            return
        _last_meta_sig = sig
        _last_meta_ts = now_ts
        payload = json.dumps({
            "shopId": SHOP_ID,
            "hostName": socket.gethostname(),
            "platform": platform.system().lower(),
            "version": "${AGENT_VERSION}",
            "meta": collect_host_meta(),
        }).encode("utf-8")
        req = urllib.request.Request(
            ALLOWED_ORIGIN.rstrip("/") + "/api/agent/sync-meta",
            data=payload,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        urllib.request.urlopen(req, timeout=6)
    except Exception:
        pass

def sync_cloud(done_id="", done_msg="", order_done_id="", order_done_msg="", order_err=""):
    if not FS_DOC_URL or not FS_API_KEY:
        return
    try:
        prn = get_printers()
        fields = {
            "shopId": {"stringValue": SHOP_ID},
            "hostName": {"stringValue": socket.gethostname()},
            "platform": {"stringValue": platform.system().lower()},
            "version": {"stringValue": "${AGENT_VERSION}"},
            "lastPing": {"integerValue": str(int(time.time() * 1000))},
            "printersJson": {"stringValue": json.dumps(prn)},
        }
        masks = ["shopId", "hostName", "platform", "version", "lastPing", "printersJson"]
        if done_id:
            fields["lastTestDoneId"] = {"stringValue": str(done_id)}
            fields["lastTestMessage"] = {"stringValue": str(done_msg)}
            masks += ["lastTestDoneId", "lastTestMessage"]
        if order_done_id:
            fields["lastOrderDoneId"] = {"stringValue": str(order_done_id)}
            fields["lastOrderMessage"] = {"stringValue": str(order_done_msg)}
            fields["lastOrderError"] = {"stringValue": str(order_err)}
            masks += ["lastOrderDoneId", "lastOrderMessage", "lastOrderError"]
        elif order_err:
            fields["lastOrderError"] = {"stringValue": str(order_err)}
            masks += ["lastOrderError"]
        qs = "&".join(f"updateMask.fieldPaths={m}" for m in masks) + f"&key={FS_API_KEY}"
        req = urllib.request.Request(f"{FS_DOC_URL}?{qs}", data=json.dumps({"fields": fields}).encode("utf-8"), headers={"Content-Type": "application/json"}, method="PATCH")
        urllib.request.urlopen(req, timeout=8)
        send_host_meta(prn)
    except Exception:
        pass

PRINTED_STATE_FILE = os.path.join(os.path.expanduser("~"), ".eaziprints", "printed_orders.json")
printed_lock = threading.Lock()
handled_orders = set()
printed_key_list = []

try:
    if os.path.exists(PRINTED_STATE_FILE):
        with open(PRINTED_STATE_FILE, "r", encoding="utf-8") as sf:
            loaded = json.load(sf)
            if isinstance(loaded, list):
                for item in loaded:
                    s = str(item or "")
                    if s and s not in handled_orders:
                        handled_orders.add(s)
                        printed_key_list.append(s)
except Exception:
    pass

def has_printed_key(key):
    if not key:
        return False
    with printed_lock:
        return str(key) in handled_orders

def add_printed_key(key):
    if not key:
        return
    s = str(key)
    with printed_lock:
        if s not in handled_orders:
            handled_orders.add(s)
            printed_key_list.append(s)
            while len(printed_key_list) > 500:
                old = printed_key_list.pop(0)
                handled_orders.discard(old)
            try:
                os.makedirs(os.path.dirname(PRINTED_STATE_FILE), exist_ok=True)
                with open(PRINTED_STATE_FILE, "w", encoding="utf-8") as sf:
                    json.dump(printed_key_list, sf)
            except Exception:
                pass

def process_order_job(oj):
    if not isinstance(oj, dict):
        return False
    oid = str(oj.get("id", ""))
    ord_id = str(oj.get("orderId", "") or "")
    group_idx = int(oj.get("groupIndex", 0) or 0)
    ord_group_key = f"og_{ord_id}_g{group_idx}" if ord_id else ""
    is_manual_reprint = bool(oj.get("isManualReprint")) or (bool(oj.get("isReprint")) and not bool(oj.get("isPartJob")) and group_idx == 0)

    if not oid or has_printed_key(oid):
        return False
    if not is_manual_reprint and ord_group_key and has_printed_key(ord_group_key):
        add_printed_key(oid)
        return False
    if int(time.time() * 1000) - int(oj.get("requestedAt", 0)) > 600000:
        add_printed_key(oid)
        return False
    ok_auth = (AGENT_TOKEN and oj.get("token") == AGENT_TOKEN) or verify_order(oj.get("orderId"))
    add_printed_key(oid)
    if ord_group_key:
        add_printed_key(ord_group_key)
    if not ok_auth or not oj.get("pageDocIds"):
        return False
    saved = []
    downloaded_urls = []
    for cid in oj.get("pageDocIds", []):
        clean_c = re.sub(r"[^a-zA-Z0-9_-]", "", str(cid))
        if not clean_c:
            continue
        try:
            c_url = f"{FS_BASE_URL}/device_sessions/{clean_c}?key={FS_API_KEY}"
            with urllib.request.urlopen(c_url, timeout=15) as cr:
                cdoc = json.loads(cr.read().decode("utf-8"))
            b64 = cdoc.get("fields", {}).get("data", {}).get("stringValue", "")
            if b64:
                with tempfile.NamedTemporaryFile("wb", suffix=".jpg", delete=False) as tf:
                    tf.write(base64.b64decode(b64))
                    saved.append(tf.name)
                    downloaded_urls.append(c_url)
        except Exception:
            pass
    if saved:
        target = clean_name(oj.get("printerName"))
        is_color = oj.get("color") == "Color"
        paper_size = str(oj.get("paperSize", "A4") or "A4")
        try:
            print_page_files(saved, target, oj.get("copies", 1), bool(oj.get("duplex")), oj.get("orientation") == "Landscape", is_color, oj.get("fitToPage") is not False, paper_size)
            for du in downloaded_urls:
                try:
                    urllib.request.urlopen(urllib.request.Request(du, method="DELETE"), timeout=5)
                except Exception:
                    pass
            if oj.get("orderId"):
                mark_order_printed(oj.get("orderId"), target or "Default Printer")
            sync_cloud(order_done_id=oid, order_done_msg=f"Printed order #{oj.get('orderToken', '')} ({len(saved)} page(s), {'Color' if is_color else 'B&W'}) on {target or 'Default Printer'}")
            return True
        except Exception as e:
            sync_cloud(order_done_id=oid, order_err=f"Print failed: {e}")
            return False
        finally:
            for sf in saved:
                try:
                    os.remove(sf)
                except Exception:
                    pass
    return False

def cloud_loop():
    handled_test = ""
    last_hb = 0
    while True:
        now = time.time()
        if now - last_hb >= 12:
            last_hb = now
            sync_cloud()
        try:
            with urllib.request.urlopen(f"{FS_DOC_URL}?key={FS_API_KEY}", timeout=6) as resp:
                doc = json.loads(resp.read().decode("utf-8"))
            fields = doc.get("fields", {})
            tj_raw = fields.get("testJobJson", {}).get("stringValue", "")
            if tj_raw:
                tj = json.loads(tj_raw)
                tid = tj.get("id", "")
                if tid and tid != handled_test and (not AGENT_TOKEN or tj.get("token") == AGENT_TOKEN):
                    if int(time.time() * 1000) - int(tj.get("requestedAt", 0)) < 120000:
                        handled_test = tid
                        target = print_test(tj.get("printerName"))
                        sync_cloud(tid, f"Test sheet printed on {target or 'Default Printer'}!")

            oq_raw = fields.get("orderQueueJson", {}).get("stringValue", "")
            if oq_raw:
                try:
                    q_items = json.loads(oq_raw)
                    if isinstance(q_items, list):
                        for item in q_items:
                            if process_order_job(item):
                                time.sleep(0.7)
                except Exception:
                    pass

            oj_raw = fields.get("orderJobJson", {}).get("stringValue", "")
            if oj_raw:
                try:
                    process_order_job(json.loads(oj_raw))
                except Exception:
                    pass
        except Exception:
            pass
        time.sleep(1.5)

class Handler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        pass

    def _cors(self):
        req_origin = self.headers.get("Origin", "")
        allow = ALLOWED_ORIGIN
        if req_origin and (req_origin == ALLOWED_ORIGIN or re.match(r"^https://[a-zA-Z0-9.-]+(:\\d+)?$", req_origin) or re.match(r"^http://(localhost|127\\.0\\.0\\.1)(:\\d+)?$", req_origin)):
            allow = req_origin
        self.send_header("Access-Control-Allow-Origin", allow)
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, X-EaziPrints-Token")
        self.send_header("Access-Control-Allow-Private-Network", "true")

    def _json(self, code, payload):
        raw = json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self._cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_GET(self):
        path = self.path.split("?")[0]
        if path == "/health":
            return self._json(200, {"ok": True, "version": "${AGENT_VERSION}"})
        if path in ("/status", "/printers"):
            return self._json(200, {
                "ok": True,
                "online": True,
                "shopId": SHOP_ID,
                "hostName": socket.gethostname(),
                "platform": platform.system().lower(),
                "version": "${AGENT_VERSION}",
                "printers": get_printers(),
            })
        return self._json(404, {"ok": False, "error": "Not found"})

    def do_POST(self):
        path = self.path.split("?")[0]
        length = int(self.headers.get("Content-Length", "0"))
        body = json.loads(self.rfile.read(length).decode("utf-8") or "{}")
        tok_ok = (not AGENT_TOKEN) or (self.headers.get("X-EaziPrints-Token", "") == AGENT_TOKEN)
        if not tok_ok and path == "/print-pages" and body.get("orderId"):
            tok_ok = verify_order(body.get("orderId"))
        if not tok_ok:
            return self._json(401, {"ok": False, "error": "Unauthorized"})
        if path == "/test-print":
            target = print_test(body.get("printerName"))
            return self._json(200, {"ok": True, "printerName": target, "message": f"Test page sent to {target or 'default printer'}!"})
        if path == "/print-pages":
            loc_order_id = str(body.get("orderId", "") or "")
            loc_group_idx = int(body.get("groupIndex", 0) or 0)
            loc_key = f"og_{loc_order_id}_g{loc_group_idx}" if loc_order_id else ""
            loc_manual_reprint = bool(body.get("isManualReprint")) or (bool(body.get("isReprint")) and not bool(body.get("isPartJob")))
            target = clean_name(body.get("printerName"))
            if not loc_manual_reprint and loc_key and has_printed_key(loc_key):
                return self._json(200, {"ok": True, "skippedDuplicate": True, "printerName": target, "pages": 0})
            if loc_key:
                add_printed_key(loc_key)
            saved = []
            for p_b64 in body.get("pages", []):
                with tempfile.NamedTemporaryFile("wb", suffix=".jpg", delete=False) as tf:
                    tf.write(base64.b64decode(p_b64))
                    saved.append(tf.name)
            paper_size = str(body.get("paperSize", "A4") or "A4")
            print_page_files(saved, target, body.get("copies", 1), bool(body.get("duplex")), body.get("orientation") == "Landscape", body.get("color") == "Color", body.get("fitToPage") is not False, paper_size)
            for sf in saved:
                try:
                    os.remove(sf)
                except Exception:
                    pass
            if body.get("orderId"):
                mark_order_printed(body.get("orderId"), target or "Default Printer")
            return self._json(200, {"ok": True, "printerName": target, "pages": len(saved)})
        if path == "/print-pdf":
            pdf_bytes = base64.b64decode(body.get("pdfBase64", ""))
            with tempfile.NamedTemporaryFile("wb", suffix=".pdf", delete=False) as f:
                f.write(pdf_bytes)
                tmp = f.name
            target = clean_name(body.get("printerName"))
            copies = str(max(1, min(50, int(body.get("copies", 1)))))
            cmd = ["lp", "-n", copies] + (["-d", target] if target else []) + [tmp]
            subprocess.run(cmd, check=True)
            return self._json(200, {"ok": True, "printerName": target})
        return self._json(404, {"ok": False, "error": "Not found"})

if __name__ == "__main__":
    threading.Thread(target=cloud_loop, daemon=True).start()
    HTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
PYEOF

chmod +x "$PY_AGENT"
pkill -f "eaziprints_agent.py" 2>/dev/null || true
sleep 0.5
nohup python3 "$PY_AGENT" >/dev/null 2>&1 &
sleep 1.2

if curl -sf "http://127.0.0.1:${LOCAL_AGENT_PORT}/health" >/dev/null; then
  echo "[CONNECTED] EaziPrints CUPS / AirPrint Agent v${AGENT_VERSION} is LIVE!"
else
  echo "[ERROR] Could not verify local agent on port ${LOCAL_AGENT_PORT}."
fi
`;
}

export async function buildUnixOneLineBash(config: ConnectorConfig): Promise<string> {
  const sh = buildUnixAgentSh(config);
  const { b64, compressed } = await gzipToBase64(sh);
  if (compressed) {
    return `echo '${b64}' | base64 -d | gunzip | bash`;
  }
  return `echo '${b64}' | base64 -d | bash`;
}

export function buildDockerComposeYml(config?: Partial<ConnectorConfig>): string {
  const shopId = safeId(config?.shopId || 'shop');
  const origin = safeOrigin(config?.origin || '');
  return `# EaziPrints Docker CUPS + Avahi AirPrint Stack
# Run: docker compose up -d
services:
  cups-airprint:
    image: olbat/cupsd:latest
    container_name: eaziprints-cups-airprint
    restart: unless-stopped
    network_mode: host
    privileged: true
    environment:
      - CUPSADMIN=admin
      - CUPSPASSWORD=eaziprints
      - EAZIPRINTS_SHOP_ID=${shopId}
      - EAZIPRINTS_SERVER=${origin}
    volumes:
      - /var/run/dbus:/var/run/dbus
      - /dev/bus/usb:/dev/bus/usb
`;
}

export function triggerFileDownload(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
