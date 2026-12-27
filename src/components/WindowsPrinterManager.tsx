import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Printer,
  Check,
  AlertCircle,
  RefreshCw,
  Trash2,
  Plus,
  Play,
  Copy,
  Download,
  Terminal,
  Laptop,
  Wifi,
  Usb,
  RotateCcw,
  Radio,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { doc, onSnapshot, getDoc, setDoc } from 'firebase/firestore';
import { auth, db } from '../firebase';
import {
  LOCAL_AGENT_URL,
  AGENT_VERSION,
  RELAY_ONLINE_TIMEOUT_MS,
  getRelayDocId,
  getOrCreateLocalAgentToken,
  buildWindowsCmdInstaller,
  buildWindowsTinyCmdInstaller,
  buildWindowsSafeZipBlob,
  buildWindowsOneLinePowerShell,
  triggerFileDownload,
  triggerBlobDownload,
} from '../utils/printerConnectorScripts';

import {
  PrinterColorMode,
  getPrinterColorMode,
  mappedServicesForColorMode,
} from '../types';

interface MappedPrinter {
  id: string;
  name: string;
  mappedServices: string[];
  colorMode?: PrinterColorMode;
  testPrinted?: boolean;
  isDefault?: boolean;
  connectionType?: string;
  status?: string;
  isReady?: boolean;
}

interface LiveAgentStatus {
  online: boolean;
  mode: 'local' | 'firestore' | 'electron' | 'offline';
  hostName: string | null;
  platform: string | null;
  version: string | null;
  lastPingMs: number | null;
  printers: Array<{
    id: string;
    name: string;
    driver?: string;
    port?: string;
    connectionType?: string;
    status?: string;
    isReady?: boolean;
    isDefault?: boolean;
  }>;
}

interface WindowsPrinterManagerProps {
  shopId: string;
  mappedPrinters?: MappedPrinter[];
  onPrintersUpdated?: (printers: MappedPrinter[]) => void;
  onRelayOnlineChange?: (online: boolean) => void;
}

export const isFakeMockPrinter = (name: string): boolean => {
  if (!name) return true;
  const n = name.trim().toLowerCase();
  if (!n) return true;
  return (
    n.includes('canon pixma / imageclass') ||
    n.includes('hp laserjet / smart') ||
    n.includes('epson ecotank l-series') ||
    n.includes('brother dcp series') ||
    n.includes('canon lbp2900 (windows usb)') ||
    n.includes('epson l3150 series (wi-fi)') ||
    n.includes('hp laserjet pro mfp m126nw') ||
    n.includes('microsoft print to pdf') ||
    n.includes('microsoft xps document writer') ||
    n.includes('send to onenote') ||
    n.includes('default system printer') ||
    n === 'fax' ||
    n === 'onenote' ||
    n === 'printer 1' ||
    n === 'printer 2'
  );
};

function getDeletedStorageKey(shopId: string) {
  return `eaziprints_deleted_printers_${shopId || 'default'}`;
}

export function loadDeletedPrinterNames(shopId: string): string[] {
  try {
    const raw = localStorage.getItem(getDeletedStorageKey(shopId));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map((x) => String(x).toLowerCase());
    }
  } catch {}
  return [];
}

export function saveDeletedPrinterNames(shopId: string, names: string[]) {
  try {
    localStorage.setItem(getDeletedStorageKey(shopId), JSON.stringify(Array.from(new Set(names))));
  } catch {}
}

export function WindowsPrinterManager({
  shopId,
  mappedPrinters = [],
  onPrintersUpdated,
  onRelayOnlineChange,
}: WindowsPrinterManagerProps) {
  const [agentStatus, setAgentStatus] = useState<LiveAgentStatus>({
    online: false,
    mode: 'offline',
    hostName: null,
    platform: null,
    version: null,
    lastPingMs: null,
    printers: [],
  });
  const [showInstaller, setShowInstaller] = useState(false);
  const [checkingNow, setCheckingNow] = useState(false);
  const [failedCheckCount, setFailedCheckCount] = useState(0);
  const [downloadedOnce, setDownloadedOnce] = useState(false);
  const [testingPrinter, setTestingPrinter] = useState<string | null>(null);
  const [deletingPrinter, setDeletingPrinter] = useState<string | null>(null);
  const [showManualAdd, setShowManualAdd] = useState(false);
  const [manualPrinterName, setManualPrinterName] = useState('');
  const [manualPrinterMode, setManualPrinterMode] = useState<PrinterColorMode>('both');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [deletedNames, setDeletedNames] = useState<string[]>(() => loadDeletedPrinterNames(shopId));
  const [showAlternateMethods, setShowAlternateMethods] = useState(false);

  const [winOneLiner, setWinOneLiner] = useState<string>('');

  const pendingTestRef = useRef<{ id: string; toastId: string; printerName: string } | null>(null);
  const onPrintersUpdatedRef = useRef(onPrintersUpdated);
  const onRelayOnlineChangeRef = useRef(onRelayOnlineChange);
  const agentModeRef = useRef<LiveAgentStatus['mode']>('offline');
  const failedCheckCountRef = useRef(0);
  const justDeletedInSessionRef = useRef(false);
  const lastLocalAliveAtRef = useRef<number>(0);
  const lastCloudAliveAtRef = useRef<number>(0);
  const lastReportedOnlineRef = useRef<boolean | null>(null);
  const lastCloudMirrorAtRef = useRef<number>(0);

  const emitRelayOnline = useCallback((nextOnline: boolean) => {
    if (lastReportedOnlineRef.current === nextOnline) return;
    lastReportedOnlineRef.current = nextOnline;
    onRelayOnlineChangeRef.current?.(nextOnline);
  }, []);

  useEffect(() => {
    onPrintersUpdatedRef.current = onPrintersUpdated;
  }, [onPrintersUpdated]);

  useEffect(() => {
    onRelayOnlineChangeRef.current = onRelayOnlineChange;
  }, [onRelayOnlineChange]);

  const origin =
    typeof window !== 'undefined'
      ? window.location.origin
      : 'https://eaziprints.com';

  const localToken = useMemo(() => getOrCreateLocalAgentToken(shopId), [shopId]);
  const relayDocId = useMemo(() => getRelayDocId(shopId), [shopId]);

  const [printers, setPrinters] = useState<MappedPrinter[]>(() => {
    const del = new Set(loadDeletedPrinterNames(shopId));
    return mappedPrinters.filter((p) => !isFakeMockPrinter(p.name) && !del.has(p.name.toLowerCase()));
  });
  const printersRef = useRef<MappedPrinter[]>(printers);

  useEffect(() => {
    printersRef.current = printers;
  }, [printers]);

  // Pre-build self-contained Windows PowerShell fallback command
  useEffect(() => {
    let active = true;
    const cfg = { shopId: shopId || 'shop', agentToken: localToken, origin };
    buildWindowsOneLinePowerShell(cfg).then((cmd) => {
      if (active) setWinOneLiner(cmd);
    });
    return () => {
      active = false;
    };
  }, [shopId, localToken, origin]);

  useEffect(() => {
    const cleaned = mappedPrinters.filter((p) => !isFakeMockPrinter(p.name));
    const configuredLower = new Set(cleaned.map((p) => p.name.toLowerCase()));
    const currentDeleted = loadDeletedPrinterNames(shopId);
    const pruned = currentDeleted.filter((n) => !configuredLower.has(n));
    if (pruned.length !== currentDeleted.length) {
      saveDeletedPrinterNames(shopId, pruned);
      setDeletedNames(pruned);
    }
    if (cleaned.length > 0 && printersRef.current.length === 0) {
      printersRef.current = cleaned;
      setPrinters(cleaned);
    }
  }, [mappedPrinters, shopId]);

  const applyDiscoveredPrinters = useCallback(
    (
      rawList: any[],
      mode: 'local' | 'firestore' | 'electron',
      hostName: string | null,
      platform: string | null,
      lastPingMs: number,
      version: string | null = null
    ) => {
      const delSet = new Set(loadDeletedPrinterNames(shopId));
      const configuredLower = new Set(
        (printersRef.current.length > 0 ? printersRef.current : mappedPrinters)
          .map((p) => p?.name?.toLowerCase())
          .filter(Boolean) as string[]
      );
      const nonFake = rawList.filter((p) => {
        const name = typeof p === 'string' ? p : p?.name;
        return name && !isFakeMockPrinter(name);
      });
      let visible = nonFake.filter((p) => {
        const name = typeof p === 'string' ? p : p?.name;
        if (!name) return false;
        const lower = name.toLowerCase();
        return configuredLower.has(lower) || !delSet.has(lower);
      });
      if (
        visible.length === 0 &&
        nonFake.length > 0 &&
        printersRef.current.length === 0 &&
        !justDeletedInSessionRef.current
      ) {
        visible = nonFake;
        if (delSet.size > 0) {
          saveDeletedPrinterNames(shopId, []);
          setDeletedNames([]);
        }
      }
      const real = visible
        .map((p) => {
          const name = typeof p === 'string' ? p : p.name;
          return {
            id: p.id || `prn_${name.replace(/[^a-zA-Z0-9]/g, '_')}`,
            name,
            driver: p.driver,
            port: p.port,
            connectionType: p.connectionType || 'Local',
            status: p.status || 'Ready',
            isReady: p.isReady !== undefined ? Boolean(p.isReady) : (p.status || 'Ready').toLowerCase() !== 'offline',
            isDefault: Boolean(p.isDefault),
          };
        });

      if (mode === 'local' || mode === 'electron') {
        lastLocalAliveAtRef.current = Date.now();
      } else {
        lastCloudAliveAtRef.current = Date.now();
      }
      agentModeRef.current = mode;
      setAgentStatus((prev) => {
        const prevSig = prev.printers.map((x) => `${x.name}:${x.status}:${x.isReady}:${Boolean(x.isDefault)}`).join('|');
        const nextSig = real.map((x) => `${x.name}:${x.status}:${x.isReady}:${Boolean(x.isDefault)}`).join('|');
        if (
          prev.online === true &&
          prev.mode === mode &&
          prev.hostName === hostName &&
          prev.version === version &&
          prevSig === nextSig
        ) {
          return prev;
        }
        return {
          online: true,
          mode,
          hostName,
          platform,
          version,
          lastPingMs,
          printers: real,
        };
      });
      failedCheckCountRef.current = 0;
      setFailedCheckCount(0);
      emitRelayOnline(true);

      if (real.length > 0) {
        const prev = printersRef.current;
        const prevByName = new Map<string, MappedPrinter>(prev.map((x) => [x.name.toLowerCase(), x]));
        const merged: MappedPrinter[] = real.map((rp) => {
          const existing = prevByName.get(rp.name.toLowerCase());
          const mode = existing ? getPrinterColorMode(existing) : 'both';
          return {
            id: existing?.id || rp.id,
            name: rp.name,
            colorMode: mode,
            mappedServices: mappedServicesForColorMode(mode),
            testPrinted: existing?.testPrinted ?? true,
            isDefault: rp.isDefault,
            connectionType: rp.connectionType,
            status: rp.status,
            isReady: rp.isReady,
          };
        });
        const prevSig = prev.map((x) => `${x.name}:${x.status}:${x.isReady}:${Boolean(x.isDefault)}`).join('|');
        const nextSig = merged.map((x) => `${x.name}:${x.status}:${x.isReady}:${Boolean(x.isDefault)}`).join('|');
        if (prevSig !== nextSig) {
          printersRef.current = merged;
          setPrinters(merged);
          onPrintersUpdatedRef.current?.(merged);
          try {
            localStorage.setItem('eaziprints_saved_printers', JSON.stringify(merged));
          } catch {}
        }
      }
      return real;
    },
    [shopId, emitRelayOnline]
  );

  // 1. REAL-TIME FIRESTORE LISTENER (Works reliably across browsers and embedded frames)
  useEffect(() => {
    if (!shopId) return;
    const unsub = onSnapshot(
      doc(db, 'device_sessions', relayDocId),
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as any;
        const lastPing = Number(data?.lastPing || 0);
        const ageMs = Date.now() - lastPing;

        // Check if a pending cloud Test Print just completed!
        if (pendingTestRef.current && data?.lastTestDoneId === pendingTestRef.current.id) {
          toast.success(
            data?.lastTestMessage || `Test page printed on ${pendingTestRef.current.printerName}! Check paper tray.`,
            { id: pendingTestRef.current.toastId }
          );
          pendingTestRef.current = null;
          setTestingPrinter(null);
        }

        // Consider live if agent pinged within the online window (RELAY_ONLINE_TIMEOUT_MS)
        if (lastPing > 0 && ageMs < RELAY_ONLINE_TIMEOUT_MS) {
          let parsedPrinters: any[] = [];
          try {
            if (typeof data.printersJson === 'string') {
              const p = JSON.parse(data.printersJson);
              parsedPrinters = Array.isArray(p) ? p : p ? [p] : [];
            } else if (Array.isArray(data.printers)) {
              parsedPrinters = data.printers;
            }
          } catch {}
          applyDiscoveredPrinters(
            parsedPrinters,
            'firestore',
            data.hostName || 'Your Computer',
            data.platform || 'win32',
            lastPing,
            data.version || null
          );
        } else if (
          agentModeRef.current !== 'local' &&
          agentModeRef.current !== 'electron' &&
          Date.now() - lastLocalAliveAtRef.current >= 35_000
        ) {
          agentModeRef.current = 'offline';
          setAgentStatus((prev) =>
            !prev.online && prev.mode === 'offline'
              ? prev
              : {
                  ...prev,
                  online: false,
                  mode: 'offline',
                  lastPingMs: lastPing || null,
                }
          );
          emitRelayOnline(false);
        }
      },
      () => {}
    );
    return () => unsub();
  }, [shopId, relayDocId, applyDiscoveredPrinters, emitRelayOnline]);

  // 2. Manual & periodic check (Local 127.0.0.1 + Firestore Cloud Sync + Electron)
  const checkLiveConnection = useCallback(
    async (manual = false) => {
      if (manual) {
        setCheckingNow(true);
        justDeletedInSessionRef.current = false;
        if (printersRef.current.length === 0) {
          saveDeletedPrinterNames(shopId, []);
          setDeletedNames([]);
        }
      }

      // Try Direct Local Agent (127.0.0.1:17777) — works on top-level browser tabs
      try {
        const res = await fetch(`${LOCAL_AGENT_URL}/status${manual ? '?refresh=1' : ''}`, {
          signal: AbortSignal.timeout(2500),
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.ok) {
            const real = applyDiscoveredPrinters(
              data.printers || [],
              'local',
              data.hostName || 'This Computer',
              data.platform || 'win32',
              Date.now(),
              data.version || null
            );
            const now = Date.now();
            const mirrorPrinters =
              real.length > 0
                ? real
                : !justDeletedInSessionRef.current
                ? printersRef.current.filter((p) => p?.name && !isFakeMockPrinter(p.name))
                : real;
            if (shopId && (data.cloudSynced === false || now - lastCloudMirrorAtRef.current >= 45_000)) {
              lastCloudMirrorAtRef.current = now;
              setDoc(
                doc(db, 'device_sessions', relayDocId),
                {
                  shopId,
                  hostName: data.hostName || 'Windows PC',
                  platform: data.platform || 'win32',
                  version: data.version || AGENT_VERSION,
                  lastPing: now,
                  printersJson: JSON.stringify(mirrorPrinters),
                },
                { merge: true }
              ).catch(() => {});
            }
            if (manual) {
              if (data.cloudSynced === false && data.cloudError) {
                toast(
                  `Printer works locally, but background cloud sync is failing (${data.cloudError}). Keep this tab open or check internet/firewall.`,
                  { icon: '⚠️', duration: 7000 }
                );
              } else {
                toast.success(
                  real.length > 0
                    ? `Connected! ${real.length} physical printer${real.length === 1 ? '' : 's'} ready.`
                    : 'Connector is online, but no physical USB/Wi-Fi printer is detected yet.'
                );
              }
              setCheckingNow(false);
            }
            return;
          }
        }
      } catch {}

      // Try Native Electron Desktop Spooler
      if (window.electronAPI?.getWindowsPrinters) {
        try {
          const res = await window.electronAPI.getWindowsPrinters();
          if (res.success && res.printers) {
            const real = applyDiscoveredPrinters(res.printers, 'electron', 'Desktop App', 'win32', Date.now());
            if (manual) {
              toast.success(`Desktop app connected (${real.length} printer${real.length === 1 ? '' : 's'}).`);
              setCheckingNow(false);
            }
            return;
          }
        } catch {}
      }

      // Check Firestore Cloud Sync doc directly (works inside iframes & across any network!)
      if (shopId) {
        try {
          const snap = await getDoc(doc(db, 'device_sessions', relayDocId));
          if (snap.exists()) {
            const data = snap.data() as any;
            const lastPing = Number(data?.lastPing || 0);
            if (lastPing > 0 && Date.now() - lastPing < RELAY_ONLINE_TIMEOUT_MS) {
              let parsedPrinters: any[] = [];
              try {
                if (typeof data.printersJson === 'string') {
                  const p = JSON.parse(data.printersJson);
                  parsedPrinters = Array.isArray(p) ? p : p ? [p] : [];
                }
              } catch {}
              const real = applyDiscoveredPrinters(
                parsedPrinters,
                'firestore',
                data.hostName || 'Your Computer',
                data.platform || 'win32',
                lastPing,
                data.version || null
              );
              if (manual) {
                const secs = Math.max(0, Math.round((Date.now() - lastPing) / 1000));
                toast.success(
                  `Connected & Ready! Verified ${secs}s ago from ${data.hostName || 'your PC'} (${real.length} printer${real.length === 1 ? '' : 's'}).`
                );
                setCheckingNow(false);
              }
              return;
            }
          }
        } catch {}
      }

      // Grace hysteresis: never flicker offline on a single missed localhost check if verified recently
      const recentlyVerifiedLocally = Date.now() - lastLocalAliveAtRef.current < 35_000;
      const recentlyVerifiedCloud = Date.now() - lastCloudAliveAtRef.current < RELAY_ONLINE_TIMEOUT_MS;
      if (!manual && (recentlyVerifiedLocally || recentlyVerifiedCloud)) {
        return;
      }

      agentModeRef.current = 'offline';
      setAgentStatus((prev) =>
        !prev.online && prev.mode === 'offline'
          ? prev
          : {
              ...prev,
              online: false,
              mode: 'offline',
            }
      );
      emitRelayOnline(false);
      if (manual) {
        const nextCount = failedCheckCountRef.current + 1;
        failedCheckCountRef.current = nextCount;
        setFailedCheckCount(nextCount);
        if (nextCount >= 2) {
          toast('Still not connected — try the Copy & Paste method shown below.');
        } else {
          toast('Not connected yet. Double-click the downloaded file, then click Check again.');
        }
        setCheckingNow(false);
      }
    },
    [shopId, relayDocId, applyDiscoveredPrinters, emitRelayOnline]
  );

  // Periodic staleness + localhost check every 8 seconds (pause when tab is hidden)
  useEffect(() => {
    checkLiveConnection(false);
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      checkLiveConnection(false);
    }, 8000);
    return () => clearInterval(id);
  }, [checkLiveConnection]);

  const resetHiddenOnFreshSetup = () => {
    justDeletedInSessionRef.current = false;
    if (loadDeletedPrinterNames(shopId).length > 0) {
      saveDeletedPrinterNames(shopId, []);
      setDeletedNames([]);
    }
  };

  const handleDownloadWindowsCmd = async () => {
    resetHiddenOnFreshSetup();
    const cmd = await buildWindowsCmdInstaller({
      shopId: shopId || 'shop',
      agentToken: localToken,
      origin,
    });
    triggerFileDownload('Connect-EaziPrints-Printer.cmd', cmd, 'text/plain;charset=utf-8');
    setDownloadedOnce(true);
    toast.success('Downloaded! Double-click "Connect-EaziPrints-Printer.cmd" to connect.');
  };

  const handleDownloadSafeZip = () => {
    resetHiddenOnFreshSetup();
    const blob = buildWindowsSafeZipBlob({
      shopId: shopId || 'shop',
      agentToken: localToken,
      origin,
    });
    triggerBlobDownload('EaziPrints-Printer-Setup.zip', blob);
    setDownloadedOnce(true);
    toast.success('ZIP downloaded! Right-click -> Extract All, then open Connect-EaziPrints-Printer.cmd.');
  };

  const handleDownloadTinyCmd = () => {
    resetHiddenOnFreshSetup();
    const cmd = buildWindowsTinyCmdInstaller({
      shopId: shopId || 'shop',
      agentToken: localToken,
      origin,
    });
    triggerFileDownload('Connect-EaziPrints-Lite.cmd', cmd, 'text/plain;charset=utf-8');
    setDownloadedOnce(true);
    toast.success('Lite 1 KB connector downloaded! Double-click "Connect-EaziPrints-Lite.cmd".');
  };

  const copyCommand = (text: string, key: string, label: string) => {
    if (!text) return;
    resetHiddenOnFreshSetup();
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    toast.success(`${label} copied! Paste into terminal and press Enter.`);
    setTimeout(() => setCopiedKey(null), 2500);
  };

  const handleTestPrint = async (printerName: string) => {
    setTestingPrinter(printerName);
    const toastId = toast.loading(`Sending real test sheet to "${printerName}"...`);

    // 1. Direct Local Agent (instant if top-level tab allows 127.0.0.1)
    try {
      const res = await fetch(`${LOCAL_AGENT_URL}/test-print`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-EaziPrints-Token': localToken,
        },
        body: JSON.stringify({ printerName }),
        signal: AbortSignal.timeout(2500),
      });
      if (res.ok) {
        const data = await res.json();
        toast.success(data.message || `Test page printed on ${printerName}! Check your tray.`, { id: toastId });
        setTestingPrinter(null);
        return;
      }
    } catch {}

    // 2. Cloud Firestore Relay Test Print
    if (agentStatus.online && shopId) {
      try {
        const jobId = `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        pendingTestRef.current = { id: jobId, toastId, printerName };
        await setDoc(
          doc(db, 'device_sessions', relayDocId),
          {
            testJobJson: JSON.stringify({
              id: jobId,
              printerName,
              token: localToken,
              requestedAt: Date.now(),
            }),
          },
          { merge: true }
        );
        // Wait up to 12 seconds for agent to confirm completion via onSnapshot
        setTimeout(() => {
          if (pendingTestRef.current?.id === jobId) {
            toast.success(`Test sheet dispatched to ${printerName}! Check your printer tray.`, { id: toastId });
            pendingTestRef.current = null;
            setTestingPrinter(null);
          }
        }, 12000);
        return;
      } catch {}
    }

    // 3. Electron Native
    if (window.electronAPI?.printTestPage) {
      try {
        const res = await window.electronAPI.printTestPage(printerName);
        if (res.success) {
          toast.success(`Test page printed on ${printerName}!`, { id: toastId });
          setTestingPrinter(null);
          return;
        }
      } catch {}
    }

    // 4. Browser Print Dialog Fallback
    try {
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      document.body.appendChild(iframe);
      const docRef = iframe.contentWindow?.document;
      if (docRef) {
        docRef.open();
        docRef.write(`<!DOCTYPE html><html><body style="font-family:sans-serif;padding:32px;">
          <h2>EaziPrints Browser Test Sheet</h2>
          <p><strong>Printer:</strong> ${printerName.replace(/</g, '&lt;')}</p>
          <p><strong>Time:</strong> ${new Date().toLocaleString()}</p>
          <p><strong>Status:</strong> Browser Print Ready</p>
        </body></html>`);
        docRef.close();
        setTimeout(() => {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
          setTimeout(() => {
            try {
              document.body.removeChild(iframe);
            } catch {}
          }, 15000);
        }, 200);
      }
      toast.success(`Opened browser print dialog for "${printerName}".`, { id: toastId });
    } catch {
      toast.error('Could not print test page. Check printer power & paper.', { id: toastId });
    } finally {
      setTestingPrinter(null);
    }
  };

  const handleDeletePrinter = async (printer: MappedPrinter) => {
    justDeletedInSessionRef.current = true;
    setDeletingPrinter(printer.id);
    const updatedDeleted = Array.from(new Set([...deletedNames, printer.name.toLowerCase()]));
    setDeletedNames(updatedDeleted);
    saveDeletedPrinterNames(shopId, updatedDeleted);

    const updated = printers.filter((p) => p.id !== printer.id && p.name.toLowerCase() !== printer.name.toLowerCase());
    setPrinters(updated);
    onPrintersUpdated?.(updated);
    try {
      localStorage.setItem('eaziprints_saved_printers', JSON.stringify(updated));
    } catch {}

    if (shopId) {
      try {
        const idToken = await auth.currentUser?.getIdToken().catch(() => null);
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (idToken) headers.Authorization = `Bearer ${idToken}`;
        await fetch('/api/relay/printer', {
          method: 'DELETE',
          headers,
          body: JSON.stringify({ shopId, printerName: printer.name }),
        });
      } catch {}
    }

    toast.success(`Deleted "${printer.name}". It won't be re-added automatically.`);
    setDeletingPrinter(null);
  };

  const handleResetHidden = async () => {
    justDeletedInSessionRef.current = false;
    setDeletedNames([]);
    saveDeletedPrinterNames(shopId, []);
    if (shopId) {
      try {
        const idToken = await auth.currentUser?.getIdToken().catch(() => null);
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (idToken) headers.Authorization = `Bearer ${idToken}`;
        await fetch('/api/relay/reset-ignored', {
          method: 'POST',
          headers,
          body: JSON.stringify({ shopId }),
        });
      } catch {}
    }
    toast.success('Hidden printers restored! Re-checking now...');
    checkLiveConnection(true);
  };

  const handleAddManualPrinter = () => {
    const trimmed = manualPrinterName.trim();
    if (!trimmed) return;
    if (isFakeMockPrinter(trimmed)) {
      toast.error('Please enter your real physical printer name (e.g. Epson L3210, Canon G2010).');
      return;
    }
    if (printers.some((p) => p.name.toLowerCase() === trimmed.toLowerCase())) {
      toast.error('This printer is already connected.');
      return;
    }
    const lower = trimmed.toLowerCase();
    if (deletedNames.includes(lower)) {
      const nextDel = deletedNames.filter((n) => n !== lower);
      setDeletedNames(nextDel);
      saveDeletedPrinterNames(shopId, nextDel);
    }
    const next: MappedPrinter[] = [
      ...printers,
      {
        id: `man_${Date.now()}`,
        name: trimmed,
        colorMode: manualPrinterMode,
        mappedServices: mappedServicesForColorMode(manualPrinterMode),
        testPrinted: false,
        connectionType: 'Local',
        status: 'Ready',
        isReady: true,
      },
    ];
    setPrinters(next);
    onPrintersUpdated?.(next);
    setManualPrinterName('');
    setManualPrinterMode('both');
    setShowManualAdd(false);
    toast.success(`Added "${trimmed}"!`);
  };

  const setPrinterColorMode = (printerId: string, mode: PrinterColorMode) => {
    const updated = printers.map((p) => {
      if (p.id !== printerId) return p;
      return {
        ...p,
        colorMode: mode,
        mappedServices: mappedServicesForColorMode(mode),
      };
    });
    setPrinters(updated);
    onPrintersUpdated?.(updated);
  };

  const readyPrintersCount = printers.filter((p) => p.isReady !== false && (p.status || 'Ready').toLowerCase() !== 'offline').length;

  const renderConnectionBadge = (type?: string) => {
    if (type === 'USB') {
      return (
        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200">
          <Usb className="w-3 h-3" /> USB
        </span>
      );
    }
    if (type === 'AirPrint / IPP') {
      return (
        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-violet-50 text-violet-700 border border-violet-200">
          <Radio className="w-3 h-3" /> AirPrint / IPP
        </span>
      );
    }
    if (type === 'Wi-Fi / Network') {
      return (
        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
          <Wifi className="w-3 h-3" /> Wi-Fi / LAN
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
        <Printer className="w-3 h-3" /> {type || 'Local'}
      </span>
    );
  };

  const needsAgentUpdate = agentStatus.online && agentStatus.version !== AGENT_VERSION;
  const installerVisible = !agentStatus.online || needsAgentUpdate || showInstaller;
  const showCopyPasteFallback = !agentStatus.online && (showAlternateMethods || failedCheckCount >= 1);

  return (
    <div className="space-y-4">
      {/* Live Status Bar */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:p-5 text-white">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                agentStatus.online
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'bg-amber-500/20 text-amber-300'
              }`}
            >
              <Printer className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm sm:text-base font-bold text-white">Windows Printer Status</h3>
                <span
                  className={`text-xs font-semibold ${
                    agentStatus.online ? 'text-emerald-300' : 'text-amber-300'
                  }`}
                >
                  {agentStatus.online
                    ? readyPrintersCount > 0
                      ? `Connected · ${readyPrintersCount} printer${readyPrintersCount === 1 ? '' : 's'} ready`
                      : 'Connected'
                    : 'Not connected'}
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-0.5">
                {agentStatus.online
                  ? `${agentStatus.hostName || 'Windows PC'}${agentStatus.version ? ` · v${agentStatus.version}` : ''} · Stays connected automatically`
                  : 'Use the 1-Click Windows Connector below to connect your printer.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {agentStatus.online && !needsAgentUpdate && (
              <button
                type="button"
                onClick={() => setShowInstaller((v) => !v)}
                className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-slate-200 text-xs font-semibold transition cursor-pointer whitespace-nowrap"
              >
                {showInstaller ? 'Hide Setup' : 'Reinstall'}
              </button>
            )}
            <button
              type="button"
              onClick={() => checkLiveConnection(true)}
              disabled={checkingNow}
              className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checkingNow ? 'animate-spin' : ''}`} />
              <span>{checkingNow ? 'Checking...' : 'Check Connection'}</span>
            </button>
          </div>
        </div>

        {needsAgentUpdate && (
          <div className="mt-4 pt-3.5 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-amber-200">
              Update v{AGENT_VERSION} available for automatic printing.
            </p>
            <button
              type="button"
              onClick={handleDownloadWindowsCmd}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Update Connector (.cmd)</span>
            </button>
          </div>
        )}
      </div>

      {/* Stage 1: Windows-Only Simple 1-Click Setup */}
      {installerVisible && (
        <div className="space-y-3">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                  <Laptop className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="font-bold text-slate-900 text-sm">1-Click Windows Connection</h4>
                  <p className="text-xs text-slate-500">Connects your USB or Wi-Fi printer automatically</p>
                </div>
              </div>
              <span className="text-[11px] font-semibold text-slate-500 bg-slate-100 px-2.5 py-1 rounded-lg whitespace-nowrap">
                Windows 7 / 8 / 10 / 11
              </span>
            </div>

            {/* 3 Simple Visual Steps */}
            <ol className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <li className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-indigo-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                  1
                </span>
                <div>
                  <p className="font-semibold text-slate-900">Download file</p>
                  <p className="text-slate-500 mt-0.5">Click the button below.</p>
                </div>
              </li>
              <li className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-indigo-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                  2
                </span>
                <div>
                  <p className="font-semibold text-slate-900">Double-click it</p>
                  <p className="text-slate-500 mt-0.5">Open the downloaded file once.</p>
                </div>
              </li>
              <li className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-indigo-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                  3
                </span>
                <div>
                  <p className="font-semibold text-slate-900">Check connection</p>
                  <p className="text-slate-500 mt-0.5">Your printer appears here.</p>
                </div>
              </li>
            </ol>

            {/* Primary Actions */}
            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={handleDownloadWindowsCmd}
                className="flex-1 py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs sm:text-sm transition flex items-center justify-center gap-2 shadow-xs cursor-pointer active:scale-[0.99]"
              >
                <Download className="w-4 h-4" />
                <span>Download 1-Click Connector</span>
              </button>

              <button
                type="button"
                onClick={() => checkLiveConnection(true)}
                disabled={checkingNow}
                className="sm:w-auto py-2.5 px-5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold text-xs sm:text-sm transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <RefreshCw className={`w-4 h-4 ${checkingNow ? 'animate-spin' : ''}`} />
                <span>{checkingNow ? 'Checking...' : 'Check Connection'}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-xs">
              <span className="text-slate-500">
                Windows SmartScreen popup? Click <strong>More info</strong> &rarr; <strong>Run anyway</strong>.
              </span>
              <button
                type="button"
                onClick={() => setShowAlternateMethods((v) => !v)}
                className="font-semibold text-indigo-700 hover:text-indigo-800 underline underline-offset-2 cursor-pointer"
              >
                {showAlternateMethods
                  ? 'Hide alternative methods'
                  : "Window didn't open / Antivirus blocked?"}
              </button>
            </div>

            {downloadedOnce && failedCheckCount === 0 && !agentStatus.online && (
              <p className="text-xs text-indigo-700 bg-indigo-50 border border-indigo-100 rounded-xl px-3.5 py-2">
                File downloaded! Double-click <strong>Connect-EaziPrints-Printer.cmd</strong> in your Downloads folder, then click <strong>Check Connection</strong>.
              </p>
            )}

            {failedCheckCount === 1 && !agentStatus.online && (
              <div className="flex items-start gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  Still not connected. If the file didn&apos;t open or Antivirus blocked it, use the <strong>Safe ZIP</strong>, <strong>Tiny 1 KB .cmd</strong>, or <strong>Copy-Paste PowerShell</strong> option below.
                </span>
              </div>
            )}
          </div>

          {/* Alternative & Antivirus-Safe Methods */}
          {showCopyPasteFallback && (
            <div className="bg-slate-900 text-white rounded-2xl border border-slate-800 p-5 space-y-4 animate-fade-in">
              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-300 flex items-center justify-center shrink-0 mt-0.5">
                  <Terminal className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="font-bold text-white text-sm">
                    Works on Every Shop PC (Antivirus / Security Bypass Options)
                  </h4>
                  <p className="text-xs text-slate-300 mt-0.5">
                    If your Antivirus or Windows blocked the standard <code>.cmd</code> file, use one of these lightweight methods instead:
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleDownloadSafeZip}
                  className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-left transition cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-xs text-white">Download Safe ZIP (.zip)</span>
                    <Download className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Extract &amp; open tiny 1 KB .cmd inside (avoids browser warnings).
                  </p>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadTinyCmd}
                  className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-left transition cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-xs text-white">Tiny Lite (.cmd · 1.4 KB)</span>
                    <Download className="w-3.5 h-3.5 text-indigo-300 shrink-0" />
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Lightweight 1.4 KB loader for strict PC scanners.
                  </p>
                </button>
              </div>

              <div className="space-y-1.5 pt-1 border-t border-slate-800">
                <p className="text-xs text-slate-300">
                  <strong>Fastest Zero-File Method:</strong> Open <strong>PowerShell</strong> from the Windows Start menu, paste this line, and press <strong>Enter</strong>:
                </p>
                <div className="bg-slate-950 border border-slate-700 rounded-xl p-2.5 flex items-center justify-between gap-2">
                  <code className="text-[11px] font-mono text-emerald-300 truncate select-all flex-1">
                    {winOneLiner ? `${winOneLiner.slice(0, 80)}...` : 'Preparing command...'}
                  </code>
                  <button
                    type="button"
                    disabled={!winOneLiner}
                    onClick={() => copyCommand(winOneLiner, 'win', 'PowerShell command')}
                    className="shrink-0 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {copiedKey === 'win' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKey === 'win' ? 'Copied' : 'Copy Command'}</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Connected Physical Printers List */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h4 className="font-bold text-slate-900 text-sm">Connected Printers</h4>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 tabular-nums">
                {printers.length}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {deletedNames.length > 0 && (
              <button
                type="button"
                onClick={handleResetHidden}
                className="px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer"
                title="Restore printers you previously deleted"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restore {deletedNames.length} hidden</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowManualAdd((v) => !v)}
              className="px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Manually</span>
            </button>
          </div>
        </div>

        {showManualAdd && (
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={manualPrinterName}
              onChange={(e) => setManualPrinterName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleAddManualPrinter()}
              placeholder="Exact Windows printer name (e.g. Canon G3030 series)"
              className="flex-1 px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <select
              value={manualPrinterMode}
              onChange={(e) => setManualPrinterMode(e.target.value as PrinterColorMode)}
              className="px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              aria-label="Printer color capability"
            >
              <option value="both">Color &amp; B&amp;W</option>
              <option value="bw">B&amp;W Only</option>
              <option value="color">Color Only</option>
            </select>
            <button
              type="button"
              onClick={handleAddManualPrinter}
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
            >
              Save Printer
            </button>
          </div>
        )}

        {printers.length === 0 ? (
          <div className="p-6 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200 space-y-1.5">
            <Printer className="w-7 h-7 text-slate-300 mx-auto" />
            <p className="text-xs font-semibold text-slate-700">No printers connected yet</p>
            <p className="text-[11px] text-slate-500">
              Run the 1-Click Connector above and your Windows printer will show up here.
            </p>
          </div>
        ) : (
          <div className="grid gap-3">
            {printers.map((p) => {
              const statusText = String(p.status || 'Ready');
              const isOffline = p.isReady === false || statusText.toLowerCase() === 'offline';
              const badgeLabel =
                statusText.toLowerCase() === 'offline'
                  ? 'Offline / Power Off'
                  : statusText;
              return (
                <div
                  key={p.id}
                  className="p-4 bg-slate-50/80 hover:bg-slate-50 rounded-2xl border border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 transition"
                >
                  <div className="space-y-2 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-extrabold text-slate-900 text-sm truncate">{p.name}</span>
                      {p.isDefault && (
                        <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                          Default
                        </span>
                      )}
                      {renderConnectionBadge(p.connectionType)}
                      {agentStatus.online && (
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                            isOffline
                              ? 'bg-amber-50 text-amber-700 border-amber-200'
                              : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          }`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${isOffline ? 'bg-amber-500' : 'bg-emerald-500'}`} />
                          {badgeLabel}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mr-1">
                        Printer Type:
                      </span>
                      {(
                        [
                          { id: 'bw', label: 'B&W Only' },
                          { id: 'color', label: 'Color Only' },
                          { id: 'both', label: 'Color & B&W' },
                        ] as const
                      ).map((opt) => {
                        const currentMode = getPrinterColorMode(p);
                        const active = currentMode === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setPrinterColorMode(p.id, opt.id)}
                            className={`text-[11px] px-2.5 py-1 rounded-lg border font-semibold transition cursor-pointer flex items-center gap-1 ${
                              active
                                ? opt.id === 'bw'
                                  ? 'bg-slate-900 border-slate-900 text-white'
                                  : 'bg-indigo-600 border-indigo-600 text-white'
                                : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900 hover:border-slate-300'
                            }`}
                          >
                            {active && <Check className="w-3 h-3" />}
                            <span>{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 self-end lg:self-center">
                    <button
                      type="button"
                      onClick={() => handleTestPrint(p.name)}
                      disabled={testingPrinter === p.name}
                      className="px-3.5 py-2 rounded-xl bg-white hover:bg-indigo-50 border border-slate-200 hover:border-indigo-200 text-slate-800 hover:text-indigo-700 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-2xs disabled:opacity-50"
                    >
                      {testingPrinter === p.name ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          <span>Printing...</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5 text-indigo-600" />
                          <span>Test Print</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeletePrinter(p)}
                      disabled={deletingPrinter === p.id}
                      className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      title={`Permanently delete unwanted printer "${p.name}"`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
