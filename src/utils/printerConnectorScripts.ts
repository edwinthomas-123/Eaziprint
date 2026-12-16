// Self-contained local + Firestore Cloud-Synced printer connector scripts (Windows, macOS/Linux, Docker)
// v4.5.4: Fixes Windows CMD silent close/crash caused by cmd.exe 8,191-char -EncodedCommand limit; clean multi-section .cmd bootstrap
import firebaseConfig from '../../firebase-applet-config.json';

export const LOCAL_AGENT_PORT = 17777;
export const LOCAL_AGENT_URL = `http://127.0.0.1:${LOCAL_AGENT_PORT}`;
export const AGENT_VERSION = '4.5.4';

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

/**
 * Generates a 100% self-contained Windows PowerShell Print Agent (v4.4.0).
 * - Compiled C# .NET System.Drawing.Printing.PrintDocument engine (zero PowerShell delegate bugs, zero Adobe/SumatraPDF needed!)
 * - Automatic mspaint /pt fallback if a printer driver rejects GDI+ PrintDocument
 * - FIFO multi-job queue (orderQueueJson + orderJobJson) so simultaneous orders never overwrite each other
 * - Live error reporting to Firestore (lastOrderError) + local log file (%LOCALAPPDATA%\EaziPrints\agent.log)
 * - Clean PID + port 17777 takeover on upgrades
 */
export function buildWindowsAgentPs1(config: ConnectorConfig): string {
  const shopId = safeId(config.shopId);
  const token = safeToken(config.agentToken);
  const origin = safeOrigin(config.origin);
  const { baseUrl, docUrl, apiKey } = getFirestoreUrls(shopId);

  return `# EaziPrints Local + Cloud Sync Printer Agent v${AGENT_VERSION} (Pure ASCII, Zero-Admin, Native C# Silent Print)
try { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor 3072 } catch { try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch {} }
try { [Net.WebRequest]::DefaultWebProxy = $null } catch {}
try { Add-Type -AssemblyName System.Drawing } catch {}
$ErrorActionPreference = "SilentlyContinue"
$Port = ${LOCAL_AGENT_PORT}
$ShopId = "${shopId}"
$AgentToken = "${token}"
$AllowedOrigin = "${origin}"
$FsBaseUrl = "${baseUrl}"
$FsDocUrl = "${docUrl}"
$FsApiKey = "${apiKey}"
$AppBaseDir = if ($env:LOCALAPPDATA) { $env:LOCALAPPDATA } elseif ($env:APPDATA) { $env:APPDATA } else { $env:TEMP }
$InstallDir = Join-Path $AppBaseDir "EaziPrints"
if (-not (Test-Path -LiteralPath $InstallDir)) { New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null }
$TempDir = if ($env:TEMP -and (Test-Path -LiteralPath $env:TEMP)) { $env:TEMP } else { $InstallDir }
$LogFile = Join-Path $InstallDir "agent.log"
$PidFile = Join-Path $InstallDir "agent.pid"
try { Set-Content -LiteralPath $PidFile -Value ([string]$PID) -Encoding ASCII -Force } catch {}

$script:UnixEpoch = New-Object DateTime(1970,1,1,0,0,0,[DateTimeKind]::Utc)
function Get-UnixMs { return [int64][Math]::Floor(([DateTime]::UtcNow - $script:UnixEpoch).TotalMilliseconds) }
function Get-UnixSec { return [int64][Math]::Floor(([DateTime]::UtcNow - $script:UnixEpoch).TotalSeconds) }

function Write-AgentLog($Msg) {
    try {
        $line = (Get-Date -Format "yyyy-MM-dd HH:mm:ss") + " " + [string]$Msg
        Add-Content -LiteralPath $LogFile -Value $line -Encoding ASCII
        if ((Get-Item -LiteralPath $LogFile).Length -gt 200000) {
            $tail = Get-Content -LiteralPath $LogFile | Select-Object -Last 120
            Set-Content -LiteralPath $LogFile -Value $tail -Encoding ASCII
        }
    } catch {}
}
Write-AgentLog "Booting EaziPrints Printer Agent v${AGENT_VERSION} (PID $PID)"

$NativePrinterCode = @"
using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Printing;
using System.IO;
using System.Runtime.InteropServices;

public class EaziNativePrinter {
    [DllImport("kernel32.dll", ExactSpelling = true)]
    private static extern IntPtr GlobalLock(IntPtr hMem);

    [DllImport("kernel32.dll", ExactSpelling = true)]
    private static extern bool GlobalUnlock(IntPtr hMem);

    [DllImport("kernel32.dll", ExactSpelling = true)]
    private static extern IntPtr GlobalFree(IntPtr hMem);

    // Forces Windows printer driver DEVMODEW fields (dmColor, dmOrientation, dmDuplex) so
    // Color jobs ALWAYS print in full color even if Windows Printing Preferences defaults to Grayscale,
    // and Black & White jobs ALWAYS print in true monochrome.
    private static void ForceDevModeSettings(PrintDocument pd, bool isColor, bool landscape, bool duplex) {
        IntPtr hDevMode = IntPtr.Zero;
        try {
            hDevMode = pd.PrinterSettings.GetHdevmode(pd.DefaultPageSettings);
            if (hDevMode == IntPtr.Zero) return;
            IntPtr pDevMode = GlobalLock(hDevMode);
            if (pDevMode != IntPtr.Zero) {
                try {
                    short dmSize = Marshal.ReadInt16(pDevMode, 68);
                    if (dmSize >= 96) {
                        int dmFields = Marshal.ReadInt32(pDevMode, 72);
                        // DM_ORIENTATION (0x1) | DM_COLOR (0x800)
                        dmFields |= 0x00000001 | 0x00000800;
                        Marshal.WriteInt16(pDevMode, 76, (short)(landscape ? 2 : 1));
                        // DMCOLOR_COLOR = 2, DMCOLOR_MONOCHROME = 1
                        Marshal.WriteInt16(pDevMode, 92, (short)(isColor ? 2 : 1));
                        if (pd.PrinterSettings.CanDuplex) {
                            dmFields |= 0x00001000; // DM_DUPLEX
                            Marshal.WriteInt16(pDevMode, 94, (short)(duplex ? 2 : 1));
                        }
                        Marshal.WriteInt32(pDevMode, 72, dmFields);
                    }
                } finally {
                    GlobalUnlock(hDevMode);
                }
                pd.PrinterSettings.SetHdevmode(hDevMode);
                pd.DefaultPageSettings.SetHdevmode(hDevMode);
            }
        } catch {}
        finally {
            if (hDevMode != IntPtr.Zero) {
                try { GlobalFree(hDevMode); } catch {}
            }
        }
    }

    private static PaperSize FindMatchingPaperSize(PrinterSettings settings, string paperSize) {
        if (settings == null || string.IsNullOrEmpty(paperSize)) return null;
        string req = paperSize.Trim().ToLowerInvariant();
        try {
            foreach (PaperSize ps in settings.PaperSizes) {
                if (ps == null) continue;
                if (req == "a4" && ps.Kind == PaperKind.A4) return ps;
                if (req == "a3" && ps.Kind == PaperKind.A3) return ps;
                if (req == "legal" && ps.Kind == PaperKind.Legal) return ps;
                if (req == "letter" && ps.Kind == PaperKind.Letter) return ps;
            }
            foreach (PaperSize ps in settings.PaperSizes) {
                if (ps == null || string.IsNullOrEmpty(ps.PaperName)) continue;
                string pn = ps.PaperName.ToLowerInvariant();
                if (req == "a4" && pn.Contains("a4")) return ps;
                if (req == "a3" && pn.Contains("a3")) return ps;
                if (req == "legal" && pn.Contains("legal")) return ps;
                if (req == "letter" && pn.Contains("letter")) return ps;
                if ((req.Contains("6x4") || req.Contains("4x6")) && (pn.Contains("4x6") || pn.Contains("6x4") || pn.Contains("4 x 6") || pn.Contains("10x15") || pn.Contains("100x150"))) return ps;
                if ((req.Contains("7x5") || req.Contains("5x7")) && (pn.Contains("5x7") || pn.Contains("7x5") || pn.Contains("5 x 7"))) return ps;
                if ((req.Contains("8x6") || req.Contains("6x8")) && (pn.Contains("6x8") || pn.Contains("8x6") || pn.Contains("6 x 8"))) return ps;
            }
        } catch {}
        return null;
    }

    public static string PrintImages(string[] files, string printerName, int copies, bool duplex, bool landscape, bool isColor, bool fitToPage, string paperSize) {
        if (files == null || files.Length == 0) return "ERR:No page files";
        try {
            int safeCopies = copies < 1 ? 1 : (copies > 50 ? 50 : copies);
            int driverCopies = safeCopies;
            int loopRuns = 1;

            using (PrintDocument probe = new PrintDocument()) {
                if (!string.IsNullOrEmpty(printerName)) {
                    probe.PrinterSettings.PrinterName = printerName;
                }
                if (!probe.PrinterSettings.IsValid) {
                    probe.PrinterSettings.PrinterName = new PrinterSettings().PrinterName;
                }
                if (!probe.PrinterSettings.IsValid) {
                    return "ERR:No valid Windows printer found";
                }
                int maxC = probe.PrinterSettings.MaximumCopies;
                if (maxC > 0 && maxC < safeCopies) {
                    driverCopies = 1;
                    loopRuns = safeCopies;
                }
            }

            for (int run = 0; run < loopRuns; run++) {
                int idx = 0;
                using (PrintDocument pd = new PrintDocument()) {
                    pd.DocumentName = "EaziPrints Job";
                    pd.PrintController = new StandardPrintController();
                    if (!string.IsNullOrEmpty(printerName)) {
                        pd.PrinterSettings.PrinterName = printerName;
                    }
                    if (!pd.PrinterSettings.IsValid) {
                        pd.PrinterSettings.PrinterName = new PrinterSettings().PrinterName;
                    }
                    try { pd.PrinterSettings.Copies = (short)driverCopies; } catch {}
                    PaperSize matchedPaper = FindMatchingPaperSize(pd.PrinterSettings, paperSize);
                    try {
                        if (matchedPaper != null) {
                            pd.DefaultPageSettings.PaperSize = matchedPaper;
                            pd.PrinterSettings.DefaultPageSettings.PaperSize = matchedPaper;
                        }
                    } catch {}
                    try { pd.DefaultPageSettings.Margins = new Margins(0, 0, 0, 0); } catch {}
                    try { pd.DefaultPageSettings.Color = isColor; } catch {}
                    try { pd.PrinterSettings.DefaultPageSettings.Color = isColor; } catch {}
                    try { pd.DefaultPageSettings.Landscape = landscape; } catch {}
                    try { pd.PrinterSettings.DefaultPageSettings.Landscape = landscape; } catch {}
                    try {
                        if (duplex && pd.PrinterSettings.CanDuplex) {
                            pd.PrinterSettings.Duplex = Duplex.Vertical;
                        } else {
                            pd.PrinterSettings.Duplex = Duplex.Simplex;
                        }
                    } catch {}

                    // Apply explicit Win32 DEVMODE color/orientation/duplex overrides
                    ForceDevModeSettings(pd, isColor, landscape, duplex);

                    // Re-assert page settings after SetHdevmode
                    try { pd.DefaultPageSettings.Margins = new Margins(0, 0, 0, 0); } catch {}
                    try { pd.DefaultPageSettings.Color = isColor; } catch {}
                    try { pd.DefaultPageSettings.Landscape = landscape; } catch {}
                    try { if (matchedPaper != null) pd.DefaultPageSettings.PaperSize = matchedPaper; } catch {}

                    pd.QueryPageSettings += delegate(object sender, QueryPageSettingsEventArgs qe) {
                        try {
                            qe.PageSettings.Color = isColor;
                            qe.PageSettings.Landscape = landscape;
                            qe.PageSettings.Margins = new Margins(0, 0, 0, 0);
                            if (matchedPaper != null) qe.PageSettings.PaperSize = matchedPaper;
                        } catch {}
                    };

                    pd.PrintPage += delegate(object sender, PrintPageEventArgs e) {
                        if (idx < files.Length && File.Exists(files[idx])) {
                            using (Image img = Image.FromFile(files[idx])) {
                                // Always draw onto full PageBounds (1:1 WYSIWYG) because our 300-DPI sheet canvas
                                // already encodes exact Fit / Actual / Custom % scaling and margins!
                                Rectangle bounds = e.PageBounds;
                                if (bounds.Width <= 0 || bounds.Height <= 0) bounds = e.MarginBounds;
                                double rx = (double)bounds.Width / (double)img.Width;
                                double ry = (double)bounds.Height / (double)img.Height;
                                double r = Math.Min(rx, ry);
                                int dw = (int)Math.Round(img.Width * r);
                                int dh = (int)Math.Round(img.Height * r);
                                int dx = bounds.Left + (bounds.Width - dw) / 2;
                                int dy = bounds.Top + (bounds.Height - dh) / 2;
                                e.Graphics.InterpolationMode = InterpolationMode.HighQualityBicubic;
                                e.Graphics.PixelOffsetMode = PixelOffsetMode.HighQuality;
                                e.Graphics.CompositingQuality = CompositingQuality.HighQuality;
                                e.Graphics.SmoothingMode = SmoothingMode.HighQuality;
                                e.Graphics.DrawImage(img, dx, dy, dw, dh);
                            }
                        }
                        idx++;
                        e.HasMorePages = (idx < files.Length);
                    };

                    pd.Print();
                }
            }
            return "OK";
        } catch (Exception ex) {
            return "ERR:" + ex.Message;
        }
    }
}
"@

$script:NativeCompilerErr = ""
$script:NativeCompilerReady = $false
function Ensure-NativePrinter {
    if ($script:NativeCompilerReady) { return $true }
    try {
        if (-not ("EaziNativePrinter" -as [type])) {
            Add-Type -TypeDefinition $NativePrinterCode -ReferencedAssemblies "System.Drawing" -ErrorAction Stop
        }
        $script:NativeCompilerReady = $true
        Write-AgentLog "v${AGENT_VERSION} Native C# print engine ready"
        return $true
    } catch {
        $script:NativeCompilerErr = [string]$_.Exception.Message
        Write-AgentLog ("Native C# compiler note: " + $script:NativeCompilerErr)
        return $false
    }
}

function Get-RealPrinters {
    $bad = @("microsoft print to pdf","microsoft xps document writer","onenote","send to onenote","fax","adobe pdf","root print queue","foxit pdf","cutepdf","anydesk printer")
    $out = @()
    $raw = @()
    try {
        $raw = @(Get-CimInstance -ClassName Win32_Printer | Select-Object Name, DriverName, PortName, PrinterStatus, PrinterState, DetectedErrorState, ExtendedDetectedErrorState, WorkOffline, Default)
    } catch {}
    if (-not $raw -or $raw.Count -eq 0) {
        try {
            $raw = @(Get-Printer | Select-Object Name, DriverName, PortName, PrinterStatus, WorkOffline)
        } catch {}
    }
    if (-not $raw -or $raw.Count -eq 0) {
        try {
            $raw = @(Get-WmiObject -Class Win32_Printer | Select-Object Name, DriverName, PortName, PrinterStatus, PrinterState, DetectedErrorState, ExtendedDetectedErrorState, WorkOffline, Default)
        } catch {}
    }
    if (-not $raw -or $raw.Count -eq 0) {
        try {
            $defName = ""
            try { $defName = (New-Object System.Drawing.Printing.PrinterSettings).PrinterName } catch {}
            $raw = @([System.Drawing.Printing.PrinterSettings]::InstalledPrinters | ForEach-Object {
                [PSCustomObject]@{
                    Name = [string]$_
                    DriverName = ""
                    PortName = "Local"
                    PrinterStatus = "3"
                    PrinterState = 0
                    DetectedErrorState = 0
                    ExtendedDetectedErrorState = 0
                    WorkOffline = $false
                    Default = ([string]$_ -eq $defName)
                }
            })
        } catch {}
    }
    foreach ($p in $raw) {
        if (-not $p.Name) { continue }
        $lo = ([string]$p.Name).ToLower()
        $skip = $false
        foreach ($b in $bad) { if ($lo.Contains($b)) { $skip = $true; break } }
        if ($skip) { continue }
        $pt = [string]$p.PortName
        $conn = "Local"
        if ($pt -match "(?i)ipp|dnssd|airprint") { $conn = "AirPrint / IPP" }
        elseif ($pt -match "(?i)usb") { $conn = "USB" }
        elseif ($pt -match "(?i)wsd|ip_|tcp|socket|http|\\d+\\.\\d+\\.\\d+\\.\\d+") { $conn = "Wi-Fi / Network" }
        $offline = [bool]$p.WorkOffline
        $rawSt = [string]$p.PrinterStatus
        $errCode = 0
        try { if ($p.DetectedErrorState) { $errCode = [int]$p.DetectedErrorState } } catch {}
        $extErrCode = 0
        try { if ($p.ExtendedDetectedErrorState) { $extErrCode = [int]$p.ExtendedDetectedErrorState } } catch {}
        $pState = 0
        try { if ($p.PrinterState) { $pState = [int]$p.PrinterState } } catch {}
        $st = "Ready"
        if ($offline -or $errCode -eq 9 -or $extErrCode -eq 9 -or ($pState -band 128) -ne 0 -or $rawSt -eq "7" -or $rawSt -eq "Offline") {
            $st = "Offline"
        } elseif ($errCode -eq 8 -or $extErrCode -eq 8 -or ($pState -band 16) -ne 0 -or $rawSt -match "(?i)jam") {
            $st = "Paper Jam"
        } elseif ($errCode -eq 4 -or $extErrCode -eq 4 -or ($pState -band 32) -ne 0 -or $rawSt -match "(?i)paperout|out of paper|no paper") {
            $st = "Out of Paper"
        } elseif ($errCode -eq 6 -or $extErrCode -eq 6 -or ($pState -band 131072) -ne 0 -or $rawSt -match "(?i)notoner|toner|ink") {
            $st = "Out of Ink / Toner"
        } elseif ($errCode -eq 7 -or $extErrCode -eq 7 -or ($pState -band 4194304) -ne 0 -or $rawSt -match "(?i)door|cover") {
            $st = "Cover Open"
        } elseif ($errCode -eq 11 -or $extErrCode -eq 11) {
            $st = "Output Bin Full"
        } elseif ($errCode -eq 10 -or $extErrCode -eq 10 -or ($pState -band 2) -ne 0 -or $rawSt -match "(?i)error|fault") {
            $st = "Printer Error"
        } elseif (($pState -band 1) -ne 0 -or $rawSt -eq "6" -or $rawSt -match "(?i)pause|stop") {
            $st = "Paused"
        } elseif ($rawSt -eq "4" -or $rawSt -eq "Printing") {
            $st = "Printing"
        } elseif ($rawSt -eq "5" -or $rawSt -eq "Warmup") {
            $st = "Warming Up"
        } elseif ($rawSt -eq "3" -or $rawSt -eq "1" -or $rawSt -eq "2" -or $rawSt -eq "0" -or $rawSt -eq "Normal" -or $rawSt -eq "Idle" -or $rawSt -eq "Other" -or $rawSt -eq "Unknown" -or -not $rawSt) {
            # Note: In WMI Win32_Printer, PrinterStatus 1 = Other and 2 = Unknown (commonly reported briefly while spooling job 1 -> job 2)
            $st = "Ready"
        } else {
            $st = $rawSt
        }
        $ready = (-not $offline) -and ($st -eq "Ready" -or $st -eq "Printing" -or $st -eq "Warming Up")
        $out += @{
            id = "win_" + (([string]$p.Name) -replace "[^a-zA-Z0-9]","_")
            name = [string]$p.Name
            driver = [string]$p.DriverName
            port = $pt
            connectionType = $conn
            status = $st
            isReady = $ready
            isDefault = [bool]$p.Default
        }
    }
    return ,$out
}

function Clean-Name($s) {
    if (-not $s) { return "" }
    return (([string]$s) -replace '[^a-zA-Z0-9 ._()/+:#,-]','').Trim()
}

function Resolve-PrinterName($Requested) {
    $req = Clean-Name $Requested
    $real = Get-RealPrinters
    if ($req) {
        foreach ($p in $real) {
            if ($p.name -eq $req) { return $p.name }
        }
        foreach ($p in $real) {
            if ($p.name.ToLower() -eq $req.ToLower()) { return $p.name }
        }
    }
    foreach ($p in $real) {
        if ($p.isDefault -and $p.isReady) { return $p.name }
    }
    foreach ($p in $real) {
        if ($p.isReady) { return $p.name }
    }
    if ($real.Count -gt 0) { return $real[0].name }
    return $req
}

function Print-TestSheet($TargetName) {
    $target = Resolve-PrinterName $TargetName
    $sheet = @(
        "==========================================",
        "      EAZIPRINTS PRINTER TEST SHEET       ",
        "==========================================",
        "Printer   : $(if ($target) { $target } else { 'Default Printer' })",
        "Computer  : $env:COMPUTERNAME",
        "Agent     : v${AGENT_VERSION}",
        "Shop ID   : $ShopId",
        "Time      : $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')",
        "",
        "Status    : CONNECTED & AUTO-PRINT READY!",
        "=========================================="
    ) -join [Environment]::NewLine
    if ($target) { $sheet | Out-Printer -Name $target } else { $sheet | Out-Printer }
    Write-AgentLog ("Printed test sheet to " + $target)
    return $target
}

function Print-ImagePages($PageFiles, $PrinterName, $Copies, $Duplex, $Landscape, $IsColor, $FitToPage, $PaperSize) {
    $arr = @($PageFiles | Where-Object { $_ -and (Test-Path -LiteralPath $_) })
    if ($arr.Count -eq 0) { return @{ ok = $false; error = "No page files to print"; printer = $PrinterName } }
    $target = Resolve-PrinterName $PrinterName
    $c = 1
    if ($Copies -and [int]$Copies -gt 1) { $c = [Math]::Min(50, [int]$Copies) }
    $pSize = if ($PaperSize) { [string]$PaperSize } else { "A4" }
    $modeTag = ($(if ($IsColor) { "Color" } else { "B&W" }) + " | " + $pSize + " | " + $(if ($Landscape) { "Landscape" } else { "Portrait" }) + " | " + $(if ($Duplex) { "Duplex" } else { "Simplex" }))

    # Primary: Compiled native C# .NET PrintDocument (silent, Win32 DEVMODE color forcing + 1:1 WYSIWYG + PaperSize)
    if (Ensure-NativePrinter) {
        try {
            [string[]]$strArr = @($arr | ForEach-Object { [string]$_ })
            $res = [EaziNativePrinter]::PrintImages($strArr, [string]$target, [int]$c, [bool]$Duplex, [bool]$Landscape, [bool]$IsColor, [bool]$FitToPage, [string]$pSize)
            if ($res -eq "OK") {
                Write-AgentLog ("Native C# printed " + $arr.Count + " page(s) x" + $c + " [" + $modeTag + "] on " + $target)
                return @{ ok = $true; error = ""; printer = $target }
            }
            Write-AgentLog ("Native C# print error: " + $res)
            $nativeErr = [string]$res
        } catch {
            $nativeErr = [string]$_.Exception.Message
            Write-AgentLog ("Native C# invocation error: " + $nativeErr)
        }
    } else {
        $nativeErr = $script:NativeCompilerErr
    }

    # Secondary fallback: Windows built-in mspaint /pt (zero external dependencies)
    try {
        $mspaint = Join-Path $env:SystemRoot "System32\\mspaint.exe"
        if (Test-Path -LiteralPath $mspaint) {
            for ($ci = 0; $ci -lt $c; $ci++) {
                foreach ($pf in $arr) {
                    if ($target) {
                        Start-Process -FilePath $mspaint -ArgumentList "/pt \`"$pf\`" \`"$target\`"" -WindowStyle Hidden -Wait
                    } else {
                        Start-Process -FilePath $mspaint -ArgumentList "/p \`"$pf\`"" -WindowStyle Hidden -Wait
                    }
                }
            }
            Write-AgentLog ("Fallback mspaint printed " + $arr.Count + " page(s) on " + $target)
            return @{ ok = $true; error = ""; printer = $target }
        }
    } catch {
        $nativeErr = $nativeErr + " | Fallback: " + [string]$_.Exception.Message
    }

    return @{ ok = $false; error = $nativeErr; printer = $target }
}

function Print-PdfFile($FilePath, $PrinterName, $Copies) {
    $target = Resolve-PrinterName $PrinterName
    $sumatra = @(
        "$env:LOCALAPPDATA\\SumatraPDF\\SumatraPDF.exe",
        "$env:ProgramFiles\\SumatraPDF\\SumatraPDF.exe",
        "\${env:ProgramFiles(x86)}\\SumatraPDF\\SumatraPDF.exe"
    ) | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
    $c = if ($Copies -and [int]$Copies -gt 1) { [Math]::Min(50, [int]$Copies) } else { 1 }
    if ($sumatra) {
        for ($i = 0; $i -lt $c; $i++) {
            if ($target) {
                Start-Process -FilePath $sumatra -ArgumentList "-print-to \`"$target\`" -silent \`"$FilePath\`"" -WindowStyle Hidden -Wait
            } else {
                Start-Process -FilePath $sumatra -ArgumentList "-print-to-default -silent \`"$FilePath\`"" -WindowStyle Hidden -Wait
            }
        }
        return $target
    }
    for ($i = 0; $i -lt $c; $i++) {
        if ($target) {
            Start-Process -FilePath $FilePath -Verb PrintTo -ArgumentList "\`"$target\`"" -WindowStyle Hidden
        } else {
            Start-Process -FilePath $FilePath -Verb Print -WindowStyle Hidden
        }
    }
    return $target
}

$script:LastCloudErr = ""
$script:LastOrderDoneId = ""
$script:LastOrderMsg = ""
$script:LastOrderErr = ""

function Sync-CloudHeartbeat($PrintersList, $DoneTestId, $DoneTestMsg, $DoneOrderId, $DoneOrderMsg, $OrderErrMsg) {
    if (-not $FsDocUrl -or -not $FsApiKey) { $script:LastCloudErr = "Missing cloud config"; return $false }
    try {
        $nowMs = [string](Get-UnixMs)
        $prnJson = "[]"
        if ($PrintersList -and $PrintersList.Count -gt 0) {
            $tmp = @($PrintersList) | ConvertTo-Json -Depth 4 -Compress
            if ($PrintersList.Count -eq 1 -and -not $tmp.StartsWith("[")) { $prnJson = "[$tmp]" } else { $prnJson = $tmp }
        }
        $fields = @{
            shopId = @{ stringValue = $ShopId }
            hostName = @{ stringValue = [string]$env:COMPUTERNAME }
            platform = @{ stringValue = "win32" }
            version = @{ stringValue = "${AGENT_VERSION}" }
            lastPing = @{ integerValue = $nowMs }
            printersJson = @{ stringValue = $prnJson }
        }
        $masks = @("shopId","hostName","platform","version","lastPing","printersJson")
        if ($DoneTestId) {
            $fields["lastTestDoneId"] = @{ stringValue = [string]$DoneTestId }
            $fields["lastTestMessage"] = @{ stringValue = [string]$DoneTestMsg }
            $masks += "lastTestDoneId"
            $masks += "lastTestMessage"
        }
        if ($DoneOrderId) {
            $fields["lastOrderDoneId"] = @{ stringValue = [string]$DoneOrderId }
            $fields["lastOrderMessage"] = @{ stringValue = [string]$DoneOrderMsg }
            $fields["lastOrderError"] = @{ stringValue = [string]$OrderErrMsg }
            $masks += "lastOrderDoneId"
            $masks += "lastOrderMessage"
            $masks += "lastOrderError"
        } elseif ($OrderErrMsg) {
            $fields["lastOrderError"] = @{ stringValue = [string]$OrderErrMsg }
            $masks += "lastOrderError"
        }
        $maskQs = ($masks | ForEach-Object { "updateMask.fieldPaths=$_" }) -join "&"
        $url = "$FsDocUrl" + "?" + $maskQs + "&key=" + $FsApiKey
        $body = (@{ fields = $fields } | ConvertTo-Json -Depth 6 -Compress)
        $utf8Bytes = [Text.Encoding]::UTF8.GetBytes($body)
        Invoke-RestMethod -Uri $url -Method Patch -Body $utf8Bytes -ContentType "application/json; charset=utf-8" -TimeoutSec 5 -UseBasicParsing | Out-Null
        $script:LastCloudErr = ""
        return $true
    } catch {
        $script:LastCloudErr = [string]$_.Exception.Message
        return $false
    }
}

$script:VerifiedOrderIds = New-Object 'System.Collections.Generic.HashSet[string]'

function Verify-OrderBelongsToShop($OrderId) {
    if (-not $OrderId) { return $false }
    $cleanId = ([string]$OrderId -replace "[^a-zA-Z0-9_-]","")
    if (-not $cleanId) { return $false }
    if ($script:VerifiedOrderIds.Contains($cleanId)) { return $true }
    for ($attempt = 0; $attempt -lt 2; $attempt++) {
        try {
            $oUrl = "$FsBaseUrl/orders/$cleanId" + "?key=" + $FsApiKey
            $oDoc = Invoke-RestMethod -Uri $oUrl -Method Get -TimeoutSec 8 -UseBasicParsing
            if (-not $oDoc -or -not $oDoc.fields) { return $false }
            $oShop = [string]$oDoc.fields.shopId.stringValue
            if ($oShop -ne $ShopId) { return $false }
            $pay = [string]$oDoc.fields.paymentStatus.stringValue
            $st = [string]$oDoc.fields.status.stringValue
            if ($pay -eq "PAID" -or $st -eq "Payment Complete" -or $st -eq "Waiting" -or $st -eq "Printing Started" -or $st -eq "Ready for Pickup") {
                [void]$script:VerifiedOrderIds.Add($cleanId)
                return $true
            }
            return $false
        } catch {
            if ($attempt -eq 0) { Start-Sleep -Milliseconds 350 }
        }
    }
    return $false
}

function Mark-OrderPrintedInFirestore($OrderId, $PrinterName) {
    if (-not $OrderId) { return }
    $cleanId = ([string]$OrderId -replace "[^a-zA-Z0-9_-]","")
    if (-not $cleanId) { return }
    try {
        $nowMs = [string](Get-UnixMs)
        $fields = @{
            status = @{ stringValue = "Printing Started" }
            autoPrinted = @{ booleanValue = $true }
            printedOnPrinter = @{ stringValue = [string]$PrinterName }
            printedAt = @{ integerValue = $nowMs }
            updatedAt = @{ integerValue = $nowMs }
        }
        $masks = "updateMask.fieldPaths=status&updateMask.fieldPaths=autoPrinted&updateMask.fieldPaths=printedOnPrinter&updateMask.fieldPaths=printedAt&updateMask.fieldPaths=updatedAt"
        $u = "$FsBaseUrl/orders/$cleanId" + "?" + $masks + "&key=" + $FsApiKey
        $b = [Text.Encoding]::UTF8.GetBytes((@{ fields = $fields } | ConvertTo-Json -Depth 5 -Compress))
        Invoke-RestMethod -Uri $u -Method Patch -Body $b -ContentType "application/json; charset=utf-8" -TimeoutSec 6 -UseBasicParsing | Out-Null
    } catch {}
}

$script:HandledTestId = ""
$script:PrintedStateFile = Join-Path $InstallDir "printed_orders.json"
$script:HandledOrderIds = New-Object 'System.Collections.Generic.HashSet[string]'
$script:PrintedKeyList = New-Object 'System.Collections.Generic.List[string]'

try {
    if (Test-Path -LiteralPath $script:PrintedStateFile) {
        $loadedKeys = @(([IO.File]::ReadAllText($script:PrintedStateFile)) | ConvertFrom-Json)
        foreach ($lk in $loadedKeys) {
            if ($lk) {
                $s = [string]$lk
                if ($script:HandledOrderIds.Add($s)) { $script:PrintedKeyList.Add($s) }
            }
        }
    }
} catch {}

function Test-PrintedKey($Key) {
    if (-not $Key) { return $false }
    return $script:HandledOrderIds.Contains([string]$Key)
}

function Add-PrintedKey($Key) {
    if (-not $Key) { return }
    $s = [string]$Key
    if ($script:HandledOrderIds.Add($s)) {
        $script:PrintedKeyList.Add($s)
        while ($script:PrintedKeyList.Count -gt 500) {
            $old = $script:PrintedKeyList[0]
            $script:PrintedKeyList.RemoveAt(0)
            [void]$script:HandledOrderIds.Remove($old)
        }
        try {
            $jsonOut = ConvertTo-Json -InputObject @($script:PrintedKeyList.ToArray()) -Compress
            Set-Content -LiteralPath $script:PrintedStateFile -Value $jsonOut -Encoding ASCII -Force
        } catch {}
    }
}

function Process-CloudOrderJob($oj) {
    if (-not $oj -or -not $oj.id) { return $false }
    $jobId = [string]$oj.id
    $ordIdKey = if ($oj.orderId) { [string]$oj.orderId } else { "" }
    $groupIdx = if ($null -ne $oj.groupIndex) { [int]$oj.groupIndex } else { 0 }
    $ordGroupKey = if ($ordIdKey) { "og_" + $ordIdKey + "_g" + $groupIdx } else { "" }
    $isManualReprint = ($oj.isManualReprint -eq $true) -or ($oj.isReprint -eq $true -and $oj.isPartJob -ne $true -and $groupIdx -eq 0)

    if (Test-PrintedKey $jobId) { return $false }
    if (-not $isManualReprint -and $ordGroupKey -and (Test-PrintedKey $ordGroupKey)) {
        Add-PrintedKey $jobId
        Write-AgentLog ("Skipped duplicate cloud job " + $jobId + " (" + $ordGroupKey + " already printed)")
        return $false
    }
    $ageMs = (Get-UnixMs) - [int64]$oj.requestedAt
    if ($ageMs -gt 600000) {
        Add-PrintedKey $jobId
        return $false
    }
    $tokValid = ($AgentToken -and $oj.token -eq $AgentToken)
    $ordValid = $false
    if (-not $tokValid -and $oj.orderId) { $ordValid = Verify-OrderBelongsToShop $oj.orderId }
    if (-not $tokValid -and -not $ordValid) {
        Write-AgentLog ("Skipped unauthorized job " + $jobId)
        Add-PrintedKey $jobId
        return $false
    }

    $chunkList = @($oj.pageDocIds)
    if ($chunkList.Count -eq 0) {
        Add-PrintedKey $jobId
        $script:LastOrderErr = "Order #" + [string]$oj.orderToken + " had no rendered pages."
        Sync-CloudHeartbeat (Get-RealPrinters) "" "" $jobId "" $script:LastOrderErr | Out-Null
        return $false
    }

    # Check genuine hard printer faults BEFORE downloading or deleting page chunks
    $prnNow = Get-RealPrinters
    $target = Resolve-PrinterName $oj.printerName
    $targetObj = $null
    foreach ($pItem in $prnNow) {
        if ($pItem.name -eq $target) { $targetObj = $pItem; break }
    }
    $hardFaults = @("Offline","Paper Jam","Out of Paper","Out of Ink / Toner","Cover Open","Output Bin Full","Paused","Printer Error")
    if ($targetObj -and ($hardFaults -contains [string]$targetObj.status)) {
        Add-PrintedKey $jobId
        $script:LastOrderErr = "Printing paused: " + [string]$targetObj.name + " is " + [string]$targetObj.status
        Write-AgentLog $script:LastOrderErr
        Sync-CloudHeartbeat $prnNow "" "" $jobId "" $script:LastOrderErr | Out-Null
        return $false
    }

    Add-PrintedKey $jobId
    if ($ordGroupKey) { Add-PrintedKey $ordGroupKey }
    Write-AgentLog ("Received cloud order job " + $jobId + " for order #" + [string]$oj.orderToken + " (group " + $groupIdx + ")")

    $savedFiles = @()
    $downloadedChunkUrls = @()
    $idx = 0
    foreach ($chunkId in $chunkList) {
        $cleanChunk = ([string]$chunkId -replace "[^a-zA-Z0-9_-]","")
        if (-not $cleanChunk) { continue }
        try {
            $cUrl = "$FsBaseUrl/device_sessions/$cleanChunk" + "?key=" + $FsApiKey
            $cDoc = Invoke-RestMethod -Uri $cUrl -Method Get -TimeoutSec 15 -UseBasicParsing
            $b64 = $cDoc.fields.data.stringValue
            if ($b64) {
                $imgFile = Join-Path $TempDir ("ep_" + $cleanChunk + "_" + $idx + ".jpg")
                [IO.File]::WriteAllBytes($imgFile, [Convert]::FromBase64String($b64))
                $savedFiles += $imgFile
                $downloadedChunkUrls += $cUrl
                $idx++
            }
        } catch {
            Write-AgentLog ("Chunk fetch error (" + $cleanChunk + "): " + [string]$_.Exception.Message)
        }
    }

    if ($savedFiles.Count -eq 0) {
        $script:LastOrderErr = "Could not download page data for order #" + [string]$oj.orderToken
        Write-AgentLog $script:LastOrderErr
        Sync-CloudHeartbeat (Get-RealPrinters) "" "" $jobId "" $script:LastOrderErr | Out-Null
        return $false
    }

    $copies = if ($oj.copies -and [int]$oj.copies -gt 1) { [Math]::Min(50, [int]$oj.copies) } else { 1 }
    $duplex = [bool]$oj.duplex
    $landscape = ([string]$oj.orientation -eq "Landscape")
    $isColor = ([string]$oj.color -eq "Color")
    $fitPage = ($oj.fitToPage -ne $false)
    $paperSize = if ($oj.paperSize) { [string]$oj.paperSize } else { "A4" }

    $res = Print-ImagePages $savedFiles $target $copies $duplex $landscape $isColor $fitPage $paperSize
    foreach ($sf in $savedFiles) { Remove-Item -LiteralPath $sf -Force -ErrorAction SilentlyContinue }

    $prn = Get-RealPrinters
    if ($res.ok) {
        # Delete temporary page chunks only AFTER the Windows Print Spooler accepted the job
        foreach ($du in $downloadedChunkUrls) {
            try { Invoke-RestMethod -Uri $du -Method Delete -TimeoutSec 5 -UseBasicParsing | Out-Null } catch {}
        }
        $finalPrinter = if ($res.printer) { [string]$res.printer } else { "Default Printer" }
        $script:LastOrderDoneId = $jobId
        $script:LastOrderMsg = "Printed order #" + [string]$oj.orderToken + " (" + $savedFiles.Count + " page(s), " + $(if ($isColor) { "Color" } else { "B&W" }) + ") on " + $finalPrinter
        $script:LastOrderErr = ""
        if ($oj.orderId) { Mark-OrderPrintedInFirestore $oj.orderId $finalPrinter }
        Sync-CloudHeartbeat $prn "" "" $jobId $script:LastOrderMsg "" | Out-Null
        return $true
    } else {
        $script:LastOrderErr = "Print failed for #" + [string]$oj.orderToken + ": " + [string]$res.error
        Write-AgentLog $script:LastOrderErr
        Sync-CloudHeartbeat $prn "" "" $jobId "" $script:LastOrderErr | Out-Null
        return $false
    }
}

function Poll-CloudJobs {
    if (-not $FsDocUrl -or -not $FsApiKey) { return }
    try {
        $url = "$FsDocUrl" + "?key=" + $FsApiKey
        $doc = Invoke-RestMethod -Uri $url -Method Get -TimeoutSec 6 -UseBasicParsing
        if (-not $doc -or -not $doc.fields) { return }

        # 1. Check cloud-triggered Test Print job
        $tjRaw = $doc.fields.testJobJson.stringValue
        if ($tjRaw) {
            $tj = $tjRaw | ConvertFrom-Json
            if ($tj -and $tj.id -and $tj.id -ne $script:HandledTestId) {
                $okTok = (-not $AgentToken) -or ($tj.token -eq $AgentToken)
                $ageMs = (Get-UnixMs) - [int64]$tj.requestedAt
                if ($okTok -and $ageMs -lt 120000) {
                    $script:HandledTestId = [string]$tj.id
                    $printedTo = Print-TestSheet $tj.printerName
                    $prn = Get-RealPrinters
                    Sync-CloudHeartbeat $prn $tj.id ("Test sheet printed on " + $(if ($printedTo) { $printedTo } else { "Default Printer" }) + "!") "" "" "" | Out-Null
                }
            }
        }

        # 2. Check FIFO Order Queue (orderQueueJson array) so concurrent & multi-file orders ALL print cleanly in sequence
        $oqRaw = $doc.fields.orderQueueJson.stringValue
        if ($oqRaw) {
            try {
                $qItems = @($oqRaw | ConvertFrom-Json)
                foreach ($item in $qItems) {
                    $didPrint = Process-CloudOrderJob $item
                    if ($didPrint) {
                        # Brief spooler settle delay so consecutive groups apply distinct DEVMODE color/size settings cleanly
                        Start-Sleep -Milliseconds 700
                    }
                }
            } catch {
                Write-AgentLog ("Queue parse error: " + [string]$_.Exception.Message)
            }
        }

        # 3. Also check legacy single orderJobJson slot
        $ojRaw = $doc.fields.orderJobJson.stringValue
        if ($ojRaw) {
            try {
                $oj = $ojRaw | ConvertFrom-Json
                Process-CloudOrderJob $oj | Out-Null
            } catch {}
        }
    } catch {}
}

function Send-Http($Stream, $Code, $Status, $Body, $ReqOrigin) {
    $allowOrig = $AllowedOrigin
    if ($ReqOrigin -and ($ReqOrigin -eq $AllowedOrigin -or $ReqOrigin -match "^https://[a-zA-Z0-9.-]+(:\\d+)?$" -or $ReqOrigin -match "^http://(localhost|127\\.0\\.0\\.1|192\\.168\\.\\d+\\.\\d+|10\\.\\d+\\.\\d+\\.\\d+)(:\\d+)?$")) {
        $allowOrig = $ReqOrigin
    }
    $bytes = [Text.Encoding]::UTF8.GetBytes($Body)
    $hdr = "HTTP/1.1 $Code $Status\`r\`n" +
           "Content-Type: application/json; charset=utf-8\`r\`n" +
           "Content-Length: $($bytes.Length)\`r\`n" +
           "Access-Control-Allow-Origin: $allowOrig\`r\`n" +
           "Access-Control-Allow-Methods: GET, POST, OPTIONS\`r\`n" +
           "Access-Control-Allow-Headers: Content-Type, X-EaziPrints-Token\`r\`n" +
           "Access-Control-Allow-Private-Network: true\`r\`n" +
           "Access-Control-Max-Age: 86400\`r\`n" +
           "Vary: Origin\`r\`n" +
           "Connection: close\`r\`n\`r\`n"
    $hBytes = [Text.Encoding]::ASCII.GetBytes($hdr)
    $Stream.Write($hBytes, 0, $hBytes.Length)
    if ($bytes.Length -gt 0) { $Stream.Write($bytes, 0, $bytes.Length) }
    $Stream.Flush()
}

# Bind local port 17777 IMMEDIATELY before slow WMI/C#/cloud steps so installer & browser see live status right away!
$listener = New-Object System.Net.Sockets.TcpListener([Net.IPAddress]::Loopback, $Port)
try { $listener.ExclusiveAddressUse = $false } catch {}
try { $listener.Server.SetSocketOption([Net.Sockets.SocketOptionLevel]::Socket, [Net.Sockets.SocketOptionName]::ReuseAddress, $true) } catch {}
$started = $false
$bindErr = ""
for ($try = 0; $try -lt 10; $try++) {
    try {
        $listener.Start()
        $started = $true
        Write-AgentLog "Listening on 127.0.0.1:$Port"
        break
    } catch {
        $bindErr = [string]$_.Exception.Message
        Start-Sleep -Milliseconds 350
    }
}
if (-not $started) {
    Write-AgentLog ("Port $Port bind failed ($bindErr) - running in Cloud-Sync-Only mode")
}

$cloudOk = $false
$script:InitWarmupDone = $false
$script:CachedPrinters = @()
$lastHb = [DateTime]::MinValue
$lastPoll = [DateTime]::UtcNow

try {
    while ($true) {
        # Perform initial printer scan, cloud sync, and C# engine warmup AFTER listener is bound & idle
        if (-not $script:InitWarmupDone -and (-not $started -or -not $listener.Pending())) {
            $script:InitWarmupDone = $true
            $script:CachedPrinters = Get-RealPrinters
            $cloudOk = Sync-CloudHeartbeat $script:CachedPrinters "" "" "" "" ""
            $lastHb = [DateTime]::UtcNow
            Ensure-NativePrinter | Out-Null
        }

        $nowUtc = [DateTime]::UtcNow
        if ($script:InitWarmupDone -and ($nowUtc - $lastHb).TotalSeconds -ge 15) {
            $lastHb = $nowUtc
            $curPrn = Get-RealPrinters
            $script:CachedPrinters = $curPrn
            $cloudOk = Sync-CloudHeartbeat $curPrn "" "" "" "" ""
        }
        if ($script:InitWarmupDone -and ($nowUtc - $lastPoll).TotalSeconds -ge 1.5) {
            $lastPoll = $nowUtc
            Poll-CloudJobs
        }

        if (-not $started -or -not $listener.Pending()) { Start-Sleep -Milliseconds 50; continue }
        $client = $listener.AcceptTcpClient()
        try {
            $client.ReceiveTimeout = 2500
            $client.SendTimeout = 5000
            $stream = $client.GetStream()
            $ms = New-Object IO.MemoryStream
            $buf = New-Object byte[] 16384
            $headerEnd = -1
            $contentLen = 0
            while ($true) {
                $read = $stream.Read($buf, 0, $buf.Length)
                if ($read -le 0) { break }
                $ms.Write($buf, 0, $read)
                $allBytes = $ms.ToArray()
                if ($headerEnd -lt 0) {
                    $txt = [Text.Encoding]::ASCII.GetString($allBytes)
                    $idx = $txt.IndexOf("\`r\`n\`r\`n")
                    if ($idx -ge 0) {
                        $headerEnd = $idx + 4
                        $hdrPart = $txt.Substring(0, $idx)
                        if ($hdrPart -match "(?im)^Content-Length:\\s*(\\d+)") { $contentLen = [int]$Matches[1] }
                    }
                }
                if ($headerEnd -ge 0 -and ($allBytes.Length - $headerEnd) -ge $contentLen) { break }
            }
            $rawAll = $ms.ToArray()
            if ($headerEnd -lt 0) { $client.Close(); continue }
            $hdrText = [Text.Encoding]::ASCII.GetString($rawAll, 0, $headerEnd)
            $lines = $hdrText -split "\`r\`n"
            $reqParts = $lines[0] -split " "
            $method = $reqParts[0]
            $path = ($reqParts[1] -split "\\?")[0]
            $reqOrigin = ""
            $reqTok = ""
            foreach ($l in $lines) {
                if ($l -match "(?i)^Origin:\\s*(.+)$") { $reqOrigin = $Matches[1].Trim() }
                if ($l -match "(?i)^X-EaziPrints-Token:\\s*(.+)$") { $reqTok = $Matches[1].Trim() }
            }
            $bodyText = ""
            if ($contentLen -gt 0 -and $rawAll.Length -gt $headerEnd) {
                $bodyText = [Text.Encoding]::UTF8.GetString($rawAll, $headerEnd, [Math]::Min($contentLen, $rawAll.Length - $headerEnd))
            }

            if ($method -eq "OPTIONS") {
                Send-Http $stream 204 "No Content" "" $reqOrigin
            } elseif ($path -eq "/health") {
                Send-Http $stream 200 "OK" '{"ok":true,"version":"${AGENT_VERSION}"}' $reqOrigin
            } elseif ($path -eq "/status" -or $path -eq "/printers") {
                $prn = if ($script:InitWarmupDone) { Get-RealPrinters } else { $script:CachedPrinters }
                $script:CachedPrinters = $prn
                $respObj = @{
                    ok = $true
                    online = $true
                    cloudSynced = $cloudOk
                    cloudError = $script:LastCloudErr
                    lastOrderDoneId = $script:LastOrderDoneId
                    lastOrderMessage = $script:LastOrderMsg
                    lastOrderError = $script:LastOrderErr
                    shopId = $ShopId
                    hostName = $env:COMPUTERNAME
                    platform = "win32"
                    version = "${AGENT_VERSION}"
                    printers = @($prn)
                }
                $json = $respObj | ConvertTo-Json -Depth 5 -Compress
                Send-Http $stream 200 "OK" $json $reqOrigin
            } elseif ($method -eq "POST" -and $path -eq "/test-print") {
                if ($AgentToken -and $reqTok -ne $AgentToken) {
                    Send-Http $stream 401 "Unauthorized" '{"ok":false,"error":"Token mismatch"}' $reqOrigin
                } else {
                    $data = $bodyText | ConvertFrom-Json
                    $target = Print-TestSheet $data.printerName
                    $okJson = (@{ ok = $true; printerName = $target; message = "Test page printed on $target!" } | ConvertTo-Json -Compress)
                    Send-Http $stream 200 "OK" $okJson $reqOrigin
                }
            } elseif ($method -eq "POST" -and $path -eq "/print-pages") {
                $data = $bodyText | ConvertFrom-Json
                $tokOk = (-not $AgentToken) -or ($reqTok -eq $AgentToken)
                if (-not $tokOk -and $data.orderId) { $tokOk = Verify-OrderBelongsToShop $data.orderId }
                if (-not $tokOk) {
                    Send-Http $stream 401 "Unauthorized" '{"ok":false,"error":"Unauthorized"}' $reqOrigin
                } else {
                    $locOrderId = if ($data.orderId) { [string]$data.orderId } else { "" }
                    $locGroupIdx = if ($null -ne $data.groupIndex) { [int]$data.groupIndex } else { 0 }
                    $locOrdGroupKey = if ($locOrderId) { "og_" + $locOrderId + "_g" + $locGroupIdx } else { "" }
                    $locManualReprint = ($data.isManualReprint -eq $true) -or ($data.isReprint -eq $true -and $data.isPartJob -ne $true)
                    $target = Resolve-PrinterName $data.printerName
                    if (-not $locManualReprint -and $locOrdGroupKey -and (Test-PrintedKey $locOrdGroupKey)) {
                        Write-AgentLog ("Skipped duplicate local /print-pages for " + $locOrdGroupKey)
                        $skipJson = (@{ ok = $true; skippedDuplicate = $true; printerName = $target; error = ""; pages = 0 } | ConvertTo-Json -Compress)
                        Send-Http $stream 200 "OK" $skipJson $reqOrigin
                    } else {
                        if ($locOrdGroupKey) { Add-PrintedKey $locOrdGroupKey }
                        $savedFiles = @()
                        $idx = 0
                        foreach ($pB64 in @($data.pages)) {
                            if (-not $pB64) { continue }
                            $imgFile = Join-Path $TempDir ("ep_loc_" + (Get-UnixMs) + "_" + $idx + ".jpg")
                            [IO.File]::WriteAllBytes($imgFile, [Convert]::FromBase64String([string]$pB64))
                            $savedFiles += $imgFile
                            $idx++
                        }
                        $copies = if ($data.copies -and [int]$data.copies -gt 1) { [Math]::Min(50, [int]$data.copies) } else { 1 }
                        $paperSize = if ($data.paperSize) { [string]$data.paperSize } else { "A4" }
                        $res = Print-ImagePages $savedFiles $target $copies ([bool]$data.duplex) ([string]$data.orientation -eq "Landscape") ([string]$data.color -eq "Color") ($data.fitToPage -ne $false) $paperSize
                        foreach ($sf in $savedFiles) { Remove-Item -LiteralPath $sf -Force -ErrorAction SilentlyContinue }
                        if ($res.ok -and $data.orderId) { Mark-OrderPrintedInFirestore $data.orderId $res.printer }
                        $okJson = (@{ ok = [bool]$res.ok; printerName = $res.printer; error = $res.error; pages = $savedFiles.Count } | ConvertTo-Json -Compress)
                        Send-Http $stream 200 "OK" $okJson $reqOrigin
                    }
                }
            } elseif ($method -eq "POST" -and $path -eq "/print-pdf") {
                if ($AgentToken -and $reqTok -ne $AgentToken) {
                    Send-Http $stream 401 "Unauthorized" '{"ok":false,"error":"Token mismatch"}' $reqOrigin
                } else {
                    $data = $bodyText | ConvertFrom-Json
                    $tok = ([string]$data.token -replace "[^a-zA-Z0-9_-]","")
                    if (-not $tok) { $tok = (Get-UnixSec) }
                    $copies = if ($data.copies -and [int]$data.copies -gt 1) { [Math]::Min(50, [int]$data.copies) } else { 1 }
                    $pdfBytes = [Convert]::FromBase64String([string]$data.pdfBase64)
                    $pdfFile = Join-Path $TempDir "EaziPrints_$tok.pdf"
                    [IO.File]::WriteAllBytes($pdfFile, $pdfBytes)
                    $target = Print-PdfFile $pdfFile $data.printerName $copies
                    $okJson = (@{ ok = $true; printerName = $target; copies = $copies } | ConvertTo-Json -Compress)
                    Send-Http $stream 200 "OK" $okJson $reqOrigin
                }
            } else {
                Send-Http $stream 404 "Not Found" '{"ok":false,"error":"Not found"}' $reqOrigin
            }
        } catch {
            try { Send-Http $stream 500 "Internal Server Error" (@{ ok = $false; error = $_.Exception.Message } | ConvertTo-Json -Compress) "" } catch {}
        } finally {
            try { $client.Close() } catch {}
        }
    }
} finally {
    if ($started) { try { $listener.Stop() } catch {} }
}
`;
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

function buildWindowsInstallAndStartFooter(): string {
  return [
    "try{[Net.WebRequest]::DefaultWebProxy=$null}catch{}",
    "try{Unblock-File -LiteralPath $f -EA SilentlyContinue}catch{}",
    "if($PSVersionTable.PSVersion.Major -lt 3){Write-Host '[ERROR] Windows PowerShell 3.0+ is required (Windows 7 users: install Microsoft Windows Management Framework 5.1, or use Windows 8/10/11).' -ForegroundColor Red;return}",
    "if($ExecutionContext.SessionState.LanguageMode -eq 'ConstrainedLanguage'){Write-Host '[ERROR] Windows AppLocker / S Mode blocked PowerShell scripts on this PC.' -ForegroundColor Red;return}",
    "$psExe=Join-Path $PSHOME 'powershell.exe';if(-not(Test-Path -LiteralPath $psExe)){$psExe=Join-Path $env:SystemRoot 'System32\\WindowsPowerShell\\v1.0\\powershell.exe'}",
    "$runCmd='\"'+$psExe+'\" -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File \"'+$f+'\"'",
    "try{Set-ItemProperty -Path 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run' -Name 'EaziPrintsPrinterAgent' -Value $runCmd -Force -EA SilentlyContinue}catch{}",
    // Reliably stop ANY previous agent process across Windows 7/8/10/11 (PID file, NetTCPConnection / netstat, CimInstance / WmiObject, taskkill fallback)
    "$pf=Join-Path $d 'agent.pid';if(Test-Path -LiteralPath $pf){try{$op=[int]([IO.File]::ReadAllText($pf)).Trim();if($op -gt 0 -and $op -ne $PID){Stop-Process -Id $op -Force -EA SilentlyContinue;try{& taskkill.exe /F /PID $op 2>$null|Out-Null}catch{}}}catch{}}",
    "try{Get-NetTCPConnection -LocalPort " + LOCAL_AGENT_PORT + " -EA SilentlyContinue|Select-Object -ExpandProperty OwningProcess -Unique|ForEach-Object{if($_ -gt 0 -and $_ -ne $PID){Stop-Process -Id $_ -Force -EA SilentlyContinue;try{& taskkill.exe /F /PID $_ 2>$null|Out-Null}catch{}}}}catch{try{netstat -ano -p tcp 2>$null|Select-String ':" + LOCAL_AGENT_PORT + "\\s+.*LISTENING'|ForEach-Object{$pts=($_ -split '\\s+');$op=[int]$pts[-1];if($op -gt 0 -and $op -ne $PID){Stop-Process -Id $op -Force -EA SilentlyContinue;try{& taskkill.exe /F /PID $op 2>$null|Out-Null}catch{}}}}catch{}}",
    "try{Get-CimInstance Win32_Process -Filter \"Name='powershell.exe'\"|Where-Object{$_.ProcessId -ne $PID -and $_.CommandLine -like '*eaziprints-agent.ps1*'}|ForEach-Object{Stop-Process -Id $_.ProcessId -Force -EA SilentlyContinue}}catch{}",
    "try{Get-WmiObject Win32_Process -Filter \"Name='powershell.exe'\"|Where-Object{$_.ProcessId -ne $PID -and $_.CommandLine -like '*eaziprints-agent.ps1*'}|ForEach-Object{Stop-Process -Id $_.ProcessId -Force -EA SilentlyContinue}}catch{}",
    "for($w=0;$w -lt 10;$w++){$busy=$false;try{$busy=[bool](Get-NetTCPConnection -LocalPort " + LOCAL_AGENT_PORT + " -State Listen -EA SilentlyContinue)}catch{try{$busy=[bool](netstat -ano -p tcp 2>$null|Select-String ':" + LOCAL_AGENT_PORT + "\\s+.*LISTENING')}catch{}};if(-not $busy){break};Start-Sleep -Milliseconds 300}",
    // CRITICAL: Wrap $f in double quotes so Windows usernames with spaces (e.g. 'C:\\Users\\Bindu Thomas\\...') never split -File!
    "$quotedFile='\"'+$f+'\"'",
    "$startErr='';try{Start-Process -FilePath $psExe -WindowStyle Hidden -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-File',$quotedFile) -ErrorAction Stop}catch{$startErr=$_.Exception.Message}",
    "$h=$null;for($i=0;$i -lt 20;$i++){Start-Sleep -Milliseconds 500;try{$h=Invoke-RestMethod 'http://127.0.0.1:" + LOCAL_AGENT_PORT + "/health' -TimeoutSec 2 -UseBasicParsing;if($h -and $h.version -eq '" + AGENT_VERSION + "'){break}}catch{}}",
    // Fallback if antivirus (Quick Heal / NPAV / McAfee) silently blocked -WindowStyle Hidden: retry in Minimized mode!
    "if(-not $h -or $h.version -ne '" + AGENT_VERSION + "'){Write-Host 'Retrying background start (minimized mode)...' -ForegroundColor Yellow;try{Start-Process -FilePath $psExe -WindowStyle Minimized -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-File',$quotedFile) -ErrorAction Stop}catch{if(-not $startErr){$startErr=$_.Exception.Message}};for($i=0;$i -lt 16;$i++){Start-Sleep -Milliseconds 500;try{$h=Invoke-RestMethod 'http://127.0.0.1:" + LOCAL_AGENT_PORT + "/health' -TimeoutSec 2 -UseBasicParsing;if($h -and $h.version -eq '" + AGENT_VERSION + "'){break}}catch{}}}",
    "$r=$null;if($h -and $h.ok){for($j=0;$j -lt 12;$j++){try{$r=Invoke-RestMethod 'http://127.0.0.1:" + LOCAL_AGENT_PORT + "/status' -TimeoutSec 8 -UseBasicParsing;if($r -and $r.ok -and $r.cloudSynced){break}}catch{};Start-Sleep -Milliseconds 500}}",
    "if($r -and $r.ok){if($r.cloudSynced){Write-Host \"[CONNECTED] Local + Cloud Sync v$($r.version) LIVE!\" -ForegroundColor Green}else{Write-Host \"[LOCAL OK] v$($r.version) - retrying cloud sync... ($($r.cloudError))\" -ForegroundColor Yellow};Write-Host \"[PRINTERS] Found $($r.printers.Count) physical printer(s):\" -ForegroundColor Cyan;$r.printers|ForEach-Object{Write-Host \"   -> $($_.name) [$($_.connectionType) | $($_.status)]\" -ForegroundColor White}}elseif($h -and $h.ok){Write-Host \"[CONNECTED] Printer Agent v$($h.version) is running on port " + LOCAL_AGENT_PORT + "!\" -ForegroundColor Green}else{Write-Host '[ERROR] Agent did not answer on port " + LOCAL_AGENT_PORT + ".' -ForegroundColor Red;if($startErr){Write-Host ('Start error: ' + $startErr) -ForegroundColor Red};try{$errs=$null;[void][System.Management.Automation.Language.Parser]::ParseFile($f,[ref]$null,[ref]$errs);if($errs){$errs|ForEach-Object{Write-Host $_.Message -ForegroundColor Red}}}catch{};$lf=Join-Path $d 'agent.log';if(Test-Path -LiteralPath $lf){Get-Content -LiteralPath $lf|Select-Object -Last 8|ForEach-Object{Write-Host ('  log> ' + $_) -ForegroundColor DarkYellow}}}",
  ].join(';');
}

export async function buildWindowsOneLinePowerShell(config: ConnectorConfig): Promise<string> {
  // Keep here-string lines intact (do NOT strip leading spaces inside @" ... "@ or strip blank lines that matter)
  const fullPs1 = buildWindowsAgentPs1(config);
  const { b64, compressed } = await gzipToBase64(fullPs1);

  const decodeExpr = compressed
    ? `$b=[Convert]::FromBase64String('${b64}');$s=New-Object IO.StreamReader(New-Object IO.Compression.GzipStream((New-Object IO.MemoryStream(,$b)),[IO.Compression.CompressionMode]::Decompress));$c=$s.ReadToEnd()`
    : `$c=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${b64}'))`;

  return `$ab=if($env:LOCALAPPDATA){$env:LOCALAPPDATA}elseif($env:APPDATA){$env:APPDATA}else{$env:TEMP};$d=Join-Path $ab 'EaziPrints';New-Item -ItemType Directory -Path $d -Force|Out-Null;${decodeExpr};$f=Join-Path $d 'eaziprints-agent.ps1';Set-Content -LiteralPath $f -Value $c -Encoding ASCII -Force;${buildWindowsInstallAndStartFooter()}`;
}

export async function buildWindowsCmdInstaller(config: ConnectorConfig): Promise<string> {
  const agentPs1 = buildWindowsAgentPs1(config).replace(/\r?\n/g, '\r\n');
  const bootstrapPs = [
    "$ErrorActionPreference='Continue'",
    "$t=[IO.File]::ReadAllText($env:EP_SELF)",
    "$m='#__EAZI_'+'PS1_START__'",
    "$idx=$t.LastIndexOf($m)",
    "if($idx -lt 0){throw 'Agent payload marker not found inside installer.'}",
    "$c=$t.Substring($idx+$m.Length).TrimStart()",
    "$ab=if($env:LOCALAPPDATA){$env:LOCALAPPDATA}elseif($env:APPDATA){$env:APPDATA}else{$env:TEMP}",
    "$d=Join-Path $ab 'EaziPrints'",
    "New-Item -ItemType Directory -Path $d -Force|Out-Null",
    "$f=Join-Path $d 'eaziprints-agent.ps1'",
    "Set-Content -LiteralPath $f -Value $c -Encoding ASCII -Force",
    buildWindowsInstallAndStartFooter(),
  ].join('\r\n');

  // Short (<320 chars) ASCII command well below Windows cmd.exe's 8,191-char limit
  const psCommand =
    "try{$t=[IO.File]::ReadAllText($env:EP_SELF);$a='#__EAZI_'+'BOOT_START__';$b='#__EAZI_'+'PS1_START__';$i=$t.IndexOf($a);$j=$t.IndexOf($b);if($i -lt 0 -or $j -le $i){throw 'Installer script block missing'};$code=$t.Substring($i+$a.Length,$j-$i-$a.Length);&([scriptblock]::Create($code))}catch{Write-Host ('[ERROR] '+$_.Exception.Message) -ForegroundColor Red}";

  return [
    '@echo off',
    'setlocal EnableExtensions',
    'title EaziPrints Printer Connector',
    'color 0B',
    'set "EP_SELF=%~f0"',
    'set "PS_BIN=powershell.exe"',
    'if exist "%SystemRoot%\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" set "PS_BIN=%SystemRoot%\\System32\\WindowsPowerShell\\v1.0\\powershell.exe"',
    'echo ====================================================================',
    `echo            EAZIPRINTS PRINTER CONNECTOR v${AGENT_VERSION}`,
    'echo ====================================================================',
    'echo.',
    'echo Installing printer connector + Auto-Print engine...',
    'echo.',
    `"%PS_BIN%" -NoProfile -ExecutionPolicy Bypass -Command "${psCommand}"`,
    'if errorlevel 9009 echo [ERROR] Windows PowerShell was not found on this PC.',
    'echo.',
    'echo Done! Return to your EaziPrints browser tab.',
    'pause',
    'exit /b',
    '#__EAZI_BOOT_START__',
    bootstrapPs,
    '#__EAZI_PS1_START__',
    agentPs1,
  ].join('\r\n');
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
        if now - last_hb >= 15:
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
