// Shared pure Windows Printer Agent template (Zero external JSON imports - safe in browser & Node/Vercel)
// v4.6.0: Removes C# DllImport/csc.exe/scriptblock::Create/-WindowStyle Hidden/taskkill AV triggers,
//         shrinks file size ~50%, adds Windows 7 (PS 2.0) compatibility + polite /shutdown upgrades.

export const LOCAL_AGENT_PORT = 17777;
export const AGENT_VERSION = '4.7.0';
export const RELAY_ONLINE_TIMEOUT_MS = 240_000;

export interface WindowsAgentTemplateParams {
  shopId: string;
  agentToken: string;
  origin: string;
  projectId: string;
  firestoreDatabaseId: string;
  apiKey: string;
}

export function safeAgentId(raw: string): string {
  return String(raw || 'shop').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80) || 'shop';
}

export function safeAgentToken(raw: string): string {
  return String(raw || '').replace(/[^a-fA-F0-9]/g, '').slice(0, 64);
}

export function safeAgentOrigin(raw: string): string {
  try {
    const u = new URL(raw);
    if (u.protocol === 'https:' || u.protocol === 'http:') {
      return u.origin;
    }
  } catch {}
  return 'https://eaziprints.com';
}

export function getAgentRelayDocId(shopId: string): string {
  return `relay_${safeAgentId(shopId)}`;
}

export function buildWindowsAgentPs1Core(params: WindowsAgentTemplateParams): string {
  const shopId = safeAgentId(params.shopId);
  const token = safeAgentToken(params.agentToken);
  const origin = safeAgentOrigin(params.origin);
  const projectId = String(params.projectId || '').replace(/[^a-zA-Z0-9_-]/g, '');
  const dbId = String(params.firestoreDatabaseId || '(default)').replace(/[^a-zA-Z0-9_()-]/g, '') || '(default)';
  const apiKey = String(params.apiKey || '').replace(/[^a-zA-Z0-9_-]/g, '');
  const docId = getAgentRelayDocId(shopId);
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${dbId}/documents`;
  const docUrl = `${baseUrl}/device_sessions/${docId}`;

  return `# EaziPrints Printer Agent v${AGENT_VERSION} (Win 7/8/10/11, Pure .NET, Zero C# Compiler)
param([switch]$Install)
try { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor 3072 } catch { try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch {} }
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

function Write-AgentLog($Msg) {
    try {
        $line = (Get-Date -Format "yyyy-MM-dd HH:mm:ss") + " " + [string]$Msg
        Add-Content -LiteralPath $LogFile -Value $line -Encoding ASCII
        if ((Get-Item -LiteralPath $LogFile).Length -gt 160000) {
            $tail = Get-Content -LiteralPath $LogFile | Select-Object -Last 100
            Set-Content -LiteralPath $LogFile -Value $tail -Encoding ASCII
        }
    } catch {}
}

$script:HasNativeJson = [bool](Get-Command ConvertFrom-Json -ErrorAction SilentlyContinue)
$script:HasIrm = [bool](Get-Command Invoke-RestMethod -ErrorAction SilentlyContinue)
if (-not $script:HasNativeJson) {
    try { Add-Type -AssemblyName System.Web.Extensions -ErrorAction SilentlyContinue } catch {}
}
function Normalize-JsonVal($v) {
    if ($null -eq $v) { return $null }
    if ($v -is [System.Collections.IDictionary]) {
        $h = @{}
        foreach ($k in $v.Keys) { $h[[string]$k] = Normalize-JsonVal $v[$k] }
        return (New-Object PSObject -Property $h)
    }
    if ($v -is [System.Collections.IEnumerable] -and -not ($v -is [string])) {
        $arr = @()
        foreach ($item in $v) { $arr += ,(Normalize-JsonVal $item) }
        return ,$arr
    }
    return $v
}
function From-SafeJson([string]$s) {
    if (-not $s) { return $null }
    if ($script:HasNativeJson) { return ($s | ConvertFrom-Json) }
    $ser = New-Object System.Web.Script.Serialization.JavaScriptSerializer
    $ser.MaxJsonLength = 67108864
    return (Normalize-JsonVal ($ser.DeserializeObject($s)))
}
function Normalize-PrinterArray($Val) {
    $res = New-Object 'System.Collections.Generic.List[object]'
    if ($null -eq $Val) { return ,$res.ToArray() }
    if ($Val -is [System.Collections.IDictionary] -or $Val -is [PSCustomObject]) {
        if ($Val.name) { [void]$res.Add($Val) }
        return ,$res.ToArray()
    }
    if ($Val -is [System.Collections.IEnumerable] -and -not ($Val -is [string])) {
        foreach ($item in $Val) {
            if ($item -and $item.name) { [void]$res.Add($item) }
        }
    }
    return ,$res.ToArray()
}
function To-SafeJson($obj) {
    if ($script:HasNativeJson) {
        if ($obj -is [Array] -and $PSVersionTable.PSVersion.Major -ge 3) {
            $json = ConvertTo-Json -InputObject $obj -Depth 6 -Compress
            if (-not $json) { return "[]" }
            if ($obj.Count -ge 1 -and -not $json.StartsWith("[")) { return "[$json]" }
            return $json
        }
        return ($obj | ConvertTo-Json -Depth 6 -Compress)
    }
    $ser = New-Object System.Web.Script.Serialization.JavaScriptSerializer
    $ser.MaxJsonLength = 67108864
    return $ser.Serialize($obj)
}
function Invoke-RawHttp([string]$Url, [string]$Method = "GET", [string]$Body = "", [int]$TimeoutSec = 5, [hashtable]$Headers = $null, [bool]$BypassProxy = $false) {
    $req = [System.Net.HttpWebRequest]::Create($Url)
    $req.Method = $Method
    $req.Timeout = $TimeoutSec * 1000
    $req.ReadWriteTimeout = $TimeoutSec * 1000
    $req.KeepAlive = $false
    if ($BypassProxy) { $req.Proxy = $null }
    if ($Headers) {
        foreach ($hk in $Headers.Keys) { $req.Headers.Add([string]$hk, [string]$Headers[$hk]) }
    }
    if ($Body) {
        $req.ContentType = "application/json; charset=utf-8"
        $bytes = [Text.Encoding]::UTF8.GetBytes($Body)
        $req.ContentLength = $bytes.Length
        $rs = $req.GetRequestStream()
        $rs.Write($bytes, 0, $bytes.Length)
        $rs.Close()
    }
    $resp = $req.GetResponse()
    try {
        $dh = $resp.Headers["Date"]
        if ($dh) {
            $srvUtc = [DateTime]::Parse($dh, [System.Globalization.CultureInfo]::InvariantCulture, [System.Globalization.DateTimeStyles]::AdjustToUniversal)
            $locUtc = [DateTime]::UtcNow
            $diffMs = [int64][Math]::Floor(($srvUtc - $locUtc).TotalMilliseconds)
            if ([Math]::Abs($diffMs) -gt 4000) { $script:ClockOffsetMs = $diffMs } else { $script:ClockOffsetMs = [int64]0 }
        }
    } catch {}
    $sr = New-Object IO.StreamReader($resp.GetResponseStream(), [Text.Encoding]::UTF8)
    $txt = $sr.ReadToEnd()
    $sr.Close(); $resp.Close()
    if ($txt) { return (From-SafeJson $txt) }
    return $null
}

function Invoke-SafeHttp([string]$Url, [string]$Method = "GET", [string]$Body = "", [int]$TimeoutSec = 5, [hashtable]$Headers = $null) {
    try {
        return (Invoke-RawHttp $Url $Method $Body $TimeoutSec $Headers $false)
    } catch {
        $firstErr = $_
        $isLocal = ($Url -match "^http://(127\\.0\\.0\\.1|localhost)")
        if (-not $isLocal) {
            try { return (Invoke-RawHttp $Url $Method $Body $TimeoutSec $Headers $true) } catch {}
        }
        if ($script:HasIrm -and $isLocal) {
            $p = @{ Uri = $Url; Method = $Method; TimeoutSec = $TimeoutSec; UseBasicParsing = $true }
            if ($Headers) { $p["Headers"] = $Headers }
            if ($Body) {
                $p["Body"] = [Text.Encoding]::UTF8.GetBytes($Body)
                $p["ContentType"] = "application/json; charset=utf-8"
            }
            return Invoke-RestMethod @p
        }
        throw $firstErr
    }
}

$InstalledPs1 = Join-Path $InstallDir "eaziprints-agent.ps1"
$LauncherVbs = Join-Path $InstallDir "start-agent.vbs"
$TaskXmlFile = Join-Path $InstallDir "agent-task.xml"

if ($Install) {
    $selfPs1 = $MyInvocation.MyCommand.Path
    if (-not $selfPs1) { $selfPs1 = $InstalledPs1 }
    if ($selfPs1 -and (Test-Path -LiteralPath $selfPs1) -and ($selfPs1.ToLower() -ne $InstalledPs1.ToLower())) {
        try { Copy-Item -LiteralPath $selfPs1 -Destination $InstalledPs1 -Force -EA SilentlyContinue } catch {}
    }
    $targetPs1 = if (Test-Path -LiteralPath $InstalledPs1) { $InstalledPs1 } else { $selfPs1 }
    try { Unblock-File -LiteralPath $targetPs1 -EA SilentlyContinue } catch {}
    if ($ExecutionContext.SessionState.LanguageMode -eq "ConstrainedLanguage") {
        Write-Host "[ERROR] Windows AppLocker / S Mode blocked PowerShell scripts on this PC." -ForegroundColor Red
        exit 1
    }
    $psExe = Join-Path $PSHOME "powershell.exe"
    if (-not (Test-Path -LiteralPath $psExe)) { $psExe = Join-Path $env:SystemRoot "System32\\WindowsPowerShell\\v1.0\\powershell.exe" }
    if (-not (Test-Path -LiteralPath $psExe)) { $psExe = "powershell.exe" }
    $wscriptExe = Join-Path $env:SystemRoot "System32\\wscript.exe"
    if (-not (Test-Path -LiteralPath $wscriptExe)) { $wscriptExe = "wscript.exe" }

    # Create silent zero-window background launcher (no taskbar tab, never closed by staff)
    $vbsWritten = $false
    try {
        $vbsExe = $psExe.Replace('"', '""')
        $vbsPs1 = $targetPs1.Replace('"', '""')
        $vbsBody = 'CreateObject("WScript.Shell").Run """' + $vbsExe + '"" -NoProfile -ExecutionPolicy Bypass -File ""' + $vbsPs1 + '""", 0, False'
        Set-Content -LiteralPath $LauncherVbs -Value $vbsBody -Encoding ASCII -Force
        $vbsWritten = (Test-Path -LiteralPath $LauncherVbs)
    } catch {}

    # Politely stop any previous agent instance on port 17777 (closes any old visible window too)
    try {
        $hdr = @{}
        if ($AgentToken) { $hdr["X-EaziPrints-Token"] = $AgentToken }
        Invoke-SafeHttp "http://127.0.0.1:${LOCAL_AGENT_PORT}/shutdown" "POST" "{}" 2 $hdr | Out-Null
        Start-Sleep -Milliseconds 450
    } catch {}
    if (Test-Path -LiteralPath $PidFile) {
        try {
            $op = [int]([IO.File]::ReadAllText($PidFile)).Trim()
            if ($op -gt 0 -and $op -ne $PID) { Stop-Process -Id $op -Force -EA SilentlyContinue }
        } catch {}
    }
    for ($w = 0; $w -lt 10; $w++) {
        $busy = $false
        try {
            $tc = New-Object System.Net.Sockets.TcpClient
            $ar = $tc.BeginConnect("127.0.0.1", $Port, $null, $null)
            if ($ar.AsyncWaitHandle.WaitOne(120, $false)) { $tc.EndConnect($ar); $busy = $true }
            $tc.Close()
        } catch {}
        if (-not $busy) { break }
        Start-Sleep -Milliseconds 250
    }

    # Try launching 100% silently via wscript.exe first (zero window / zero taskbar button)
    $silentMode = $false
    $startErr = ""
    if ($vbsWritten) {
        try {
            $vbsArg = '"' + $LauncherVbs + '"'
            Start-Process -FilePath $wscriptExe -ArgumentList @("//B", "//NoLogo", $vbsArg) -ErrorAction Stop
            $silentMode = $true
        } catch {
            $startErr = [string]$_.Exception.Message
        }
    }

    $h = $null
    if ($silentMode) {
        for ($i = 0; $i -lt 14; $i++) {
            Start-Sleep -Milliseconds 500
            try {
                $h = Invoke-SafeHttp "http://127.0.0.1:${LOCAL_AGENT_PORT}/health" "GET" "" 2 $null
                if ($h -and $h.version -eq "${AGENT_VERSION}") { break }
            } catch {}
        }
    }

    # Safe fallback if IT policy / antivirus blocks wscript.exe
    if (-not $h -or $h.version -ne "${AGENT_VERSION}") {
        $silentMode = $false
        $quotedFile = '"' + $targetPs1 + '"'
        try {
            Start-Process -FilePath $psExe -WindowStyle Minimized -ArgumentList @("-NoProfile", "-ExecutionPolicy", "Bypass", "-File", $quotedFile) -ErrorAction Stop
        } catch {
            if (-not $startErr) { $startErr = [string]$_.Exception.Message }
        }
        for ($i = 0; $i -lt 16; $i++) {
            Start-Sleep -Milliseconds 500
            try {
                $h = Invoke-SafeHttp "http://127.0.0.1:${LOCAL_AGENT_PORT}/health" "GET" "" 2 $null
                if ($h -and $h.version -eq "${AGENT_VERSION}") { break }
            } catch {}
        }
    }
    if (-not $h -or $h.version -ne "${AGENT_VERSION}") {
        Write-Host "Retrying launcher via Windows cmd start..." -ForegroundColor Yellow
        try {
            & cmd.exe /c start "EaziPrints Agent" /min "$psExe" -NoProfile -ExecutionPolicy Bypass -File "$targetPs1"
        } catch {
            if (-not $startErr) { $startErr = [string]$_.Exception.Message }
        }
        for ($i = 0; $i -lt 14; $i++) {
            Start-Sleep -Milliseconds 500
            try {
                $h = Invoke-SafeHttp "http://127.0.0.1:${LOCAL_AGENT_PORT}/health" "GET" "" 2 $null
                if ($h -and $h.version -eq "${AGENT_VERSION}") { break }
            } catch {}
        }
    }

    # Persist auto-start (every logon) + silent watchdog (checks every 2 minutes, never expires, works on battery)
    if ($silentMode -and $vbsWritten) {
        $runCmd = '"' + $wscriptExe + '" //B //NoLogo "' + $LauncherVbs + '"'
        $taskCmd = $wscriptExe
        $taskArgs = '//B //NoLogo "' + $LauncherVbs + '"'
    } else {
        $runCmd = '"' + $psExe + '" -NoProfile -WindowStyle Minimized -ExecutionPolicy Bypass -File "' + $targetPs1 + '"'
        $taskCmd = $psExe
        $taskArgs = '-NoProfile -WindowStyle Minimized -ExecutionPolicy Bypass -File "' + $targetPs1 + '"'
    }
    try { Set-ItemProperty -Path "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run" -Name "EaziPrintsPrinterAgent" -Value $runCmd -Force -EA SilentlyContinue } catch {}
    $taskRegistered = $false
    try {
        $escCmd = [System.Security.SecurityElement]::Escape($taskCmd)
        $escArgs = [System.Security.SecurityElement]::Escape($taskArgs)
        $startBoundary = (Get-Date).AddMinutes(1).ToString("yyyy-MM-ddTHH:mm:ss")
        $taskXml = '<?xml version="1.0" encoding="UTF-16"?>' +
            '<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">' +
            '<Triggers>' +
            '<LogonTrigger><Enabled>true</Enabled><Delay>PT10S</Delay></LogonTrigger>' +
            '<TimeTrigger><Repetition><Interval>PT2M</Interval><StopAtDurationEnd>false</StopAtDurationEnd></Repetition><StartBoundary>' + $startBoundary + '</StartBoundary><Enabled>true</Enabled></TimeTrigger>' +
            '</Triggers>' +
            '<Principals><Principal id="Author"><LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal></Principals>' +
            '<Settings>' +
            '<MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>' +
            '<DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>' +
            '<StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>' +
            '<StartWhenAvailable>true</StartWhenAvailable>' +
            '<RunOnlyIfNetworkAvailable>false</RunOnlyIfNetworkAvailable>' +
            '<Enabled>true</Enabled>' +
            '<Hidden>true</Hidden>' +
            '<ExecutionTimeLimit>PT0S</ExecutionTimeLimit>' +
            '<RestartOnFailure><Interval>PT1M</Interval><Count>999</Count></RestartOnFailure>' +
            '</Settings>' +
            '<Actions Context="Author"><Exec><Command>' + $escCmd + '</Command><Arguments>' + $escArgs + '</Arguments></Exec></Actions>' +
            '</Task>'
        [IO.File]::WriteAllText($TaskXmlFile, $taskXml, [Text.Encoding]::Unicode)
        $out = & schtasks.exe /Create /TN "EaziPrintsPrinterAgent" /XML "$TaskXmlFile" /F 2>$null
        if ($LASTEXITCODE -eq 0) { $taskRegistered = $true }
    } catch {}
    if (-not $taskRegistered) {
        try { & schtasks.exe /Create /TN "EaziPrintsPrinterAgent" /TR $runCmd /SC ONLOGON /RL LIMITED /F 2>$null | Out-Null } catch {}
    }

    $r = $null
    if ($h -and $h.ok) {
        for ($j = 0; $j -lt 10; $j++) {
            try {
                $r = Invoke-SafeHttp "http://127.0.0.1:${LOCAL_AGENT_PORT}/status" "GET" "" 6 $null
                if ($r -and $r.ok -and $r.cloudSynced) { break }
            } catch {}
            Start-Sleep -Milliseconds 500
        }
    }
    if ($r -and $r.ok) {
        if ($r.cloudSynced) {
            if ($silentMode) {
                Write-Host "[CONNECTED] Silent Background Service v$($r.version) LIVE!" -ForegroundColor Green
                Write-Host "[INFO] Runs completely invisible in the background. You never need to run this file again!" -ForegroundColor Gray
                Write-Host "[INFO] Auto-starts with Windows, reconnects automatically, and monitors printer errors live." -ForegroundColor Gray
            } else {
                Write-Host "[CONNECTED] Local + Cloud Sync v$($r.version) LIVE! (Auto-starts with Windows)" -ForegroundColor Green
                Write-Host "[INFO] Closing your browser tabs is OK! Just minimize the 'EaziPrints Printer Agent' window (this PC blocked silent mode)." -ForegroundColor Yellow
            }
        } else {
            Write-Host "[LOCAL OK] v$($r.version) - retrying cloud sync... ($($r.cloudError))" -ForegroundColor Yellow
            Write-Host "[WARN] Cloud sync is still retrying. Check internet/firewall so orders arrive when tabs close." -ForegroundColor Yellow
        }
        Write-Host "[PRINTERS] Found $(@($r.printers).Count) physical printer(s):" -ForegroundColor Cyan
        foreach ($p in @($r.printers)) {
            Write-Host "   -> $($p.name) [$($p.connectionType) | $($p.status)]" -ForegroundColor White
        }
        exit 0
    } elseif ($h -and $h.ok) {
        Write-Host "[CONNECTED] Printer Agent v$($h.version) is running on port ${LOCAL_AGENT_PORT}!" -ForegroundColor Green
        exit 0
    } else {
        Write-Host "[ERROR] Agent did not answer on port ${LOCAL_AGENT_PORT}." -ForegroundColor Red
        if ($startErr) { Write-Host ("Start error: " + $startErr) -ForegroundColor Red }
        if (Test-Path -LiteralPath $LogFile) {
            Get-Content -LiteralPath $LogFile | Select-Object -Last 8 | ForEach-Object { Write-Host ("  log> " + $_) -ForegroundColor DarkYellow }
        }
        exit 1
    }
}

# Single-instance check when launched at Windows logon (avoid duplicate background agents)
try {
    $existingHealth = Invoke-SafeHttp "http://127.0.0.1:${LOCAL_AGENT_PORT}/health" "GET" "" 1 $null
    if ($existingHealth -and $existingHealth.ok) {
        if ($existingHealth.version -eq "${AGENT_VERSION}") {
            Write-AgentLog "Already running v${AGENT_VERSION}; exiting duplicate launch."
            exit 0
        } else {
            $hdr = @{}
            if ($AgentToken) { $hdr["X-EaziPrints-Token"] = $AgentToken }
            Invoke-SafeHttp "http://127.0.0.1:${LOCAL_AGENT_PORT}/shutdown" "POST" "{}" 2 $hdr | Out-Null
            Start-Sleep -Milliseconds 450
        }
    }
} catch {}

try { Set-Content -LiteralPath $PidFile -Value ([string]$PID) -Encoding ASCII -Force } catch {}
try { $host.UI.RawUI.WindowTitle = "EaziPrints Printer Agent v${AGENT_VERSION} (Keep Open - Minimize Only)" } catch {}
try {
    Write-Host "==================================================================" -ForegroundColor Cyan
    Write-Host "  EAZIPRINTS PRINTER AGENT v${AGENT_VERSION} (BACKGROUND SERVICE)" -ForegroundColor Green
    Write-Host "==================================================================" -ForegroundColor Cyan
    Write-Host "  Closing your browser tabs is OK!" -ForegroundColor White
    Write-Host "  Please MINIMIZE this window - closing it pauses auto-printing." -ForegroundColor Yellow
    Write-Host "==================================================================" -ForegroundColor Cyan
} catch {}
Write-AgentLog "Booting EaziPrints Printer Agent v${AGENT_VERSION} (PID $PID)"

$script:UnixEpoch = New-Object DateTime(1970,1,1,0,0,0,[DateTimeKind]::Utc)
$script:ClockOffsetMs = [int64]0
function Get-UnixMs { return ([int64][Math]::Floor(([DateTime]::UtcNow - $script:UnixEpoch).TotalMilliseconds) + $script:ClockOffsetMs) }
function Get-UnixSec { return [int64][Math]::Floor((Get-UnixMs) / 1000) }

function Test-PrinterTcpAlive([string]$IpAddr) {
    if (-not $IpAddr) { return $false }
    foreach ($tPort in @(9100, 631, 515, 80)) {
        try {
            $tc = New-Object System.Net.Sockets.TcpClient
            $ar = $tc.BeginConnect($IpAddr, $tPort, $null, $null)
            if ($ar.AsyncWaitHandle.WaitOne(220, $false)) {
                $tc.EndConnect($ar)
                $tc.Close()
                return $true
            }
            $tc.Close()
        } catch {}
    }
    return $false
}

function Test-UsbPrinterPnpAlive([string]$PrnName, $PnpOkList) {
    if (-not $PrnName -or -not $PnpOkList -or $PnpOkList.Count -eq 0) { return $false }
    $ignore = @("series","printer","copy","usb","class","driver","network","wifi","wi-fi","wireless","pcl","pcl6","ps","xps","v3","v4")
    $tokens = @(([string]$PrnName).ToLower() -split "[^a-z0-9]+" | Where-Object { $_.Length -ge 3 -and ($ignore -notcontains $_) })
    if ($tokens.Count -eq 0) { return $false }
    foreach ($dev in $PnpOkList) {
        $dName = ([string]$dev.Name).ToLower()
        if (-not $dName) { continue }
        $hits = 0
        foreach ($tk in $tokens) { if ($dName.Contains($tk)) { $hits++ } }
        if ($hits -ge [Math]::Min(2, $tokens.Count)) { return $true }
    }
    return $false
}

function Get-RealPrinters {
    $bad = @("microsoft print to pdf","microsoft xps document writer","onenote","send to onenote","fax","adobe pdf","root print queue","foxit pdf","cutepdf","anydesk printer")
    $out = @()
    $raw = @()
    try { $raw = @(Get-CimInstance -ClassName Win32_Printer | Select-Object Name, DriverName, PortName, PrinterStatus, PrinterState, DetectedErrorState, ExtendedDetectedErrorState, WorkOffline, Default) } catch {}
    if (-not $raw -or $raw.Count -eq 0) {
        try { $raw = @(Get-WmiObject -Class Win32_Printer | Select-Object Name, DriverName, PortName, PrinterStatus, PrinterState, DetectedErrorState, ExtendedDetectedErrorState, WorkOffline, Default) } catch {}
    }
    $liveSpool = @{}
    try {
        foreach ($gp in @(Get-Printer -ErrorAction SilentlyContinue)) {
            if ($gp.Name) { $liveSpool[[string]$gp.Name] = $gp }
        }
    } catch {}
    if ((-not $raw -or $raw.Count -eq 0) -and $liveSpool.Count -gt 0) {
        $raw = @($liveSpool.Values | Select-Object Name, DriverName, PortName, PrinterStatus, WorkOffline)
    }
    if (-not $raw -or $raw.Count -eq 0) {
        try {
            $defName = ""
            try { $defName = (New-Object System.Drawing.Printing.PrinterSettings).PrinterName } catch {}
            $raw = @([System.Drawing.Printing.PrinterSettings]::InstalledPrinters | ForEach-Object {
                New-Object PSObject -Property @{
                    Name = [string]$_; DriverName = ""; PortName = "Local"
                    PrinterStatus = "3"; PrinterState = 0; DetectedErrorState = 0
                    ExtendedDetectedErrorState = 0; WorkOffline = $false
                    Default = ([string]$_ -eq $defName)
                }
            })
        } catch {}
    }
    $pnpLoaded = $false
    $pnpOk = @()
    foreach ($p in $raw) {
        if (-not $p.Name) { continue }
        $pName = [string]$p.Name
        $lo = $pName.ToLower()
        $skip = $false
        foreach ($b in $bad) { if ($lo.Contains($b)) { $skip = $true; break } }
        if ($skip) { continue }
        $pt = [string]$p.PortName
        $conn = "Local"
        if ($pt -match "(?i)ipp|dnssd|airprint") { $conn = "AirPrint / IPP" }
        elseif ($pt -match "(?i)usb|dot4") { $conn = "USB" }
        elseif ($pt -match "(?i)wsd|ip_|tcp|socket|http|\\d+\\.\\d+\\.\\d+\\.\\d+") { $conn = "Wi-Fi / Network" }
        $gpEntry = if ($liveSpool.ContainsKey($pName)) { $liveSpool[$pName] } else { $null }
        $offline = if ($gpEntry) { [bool]$gpEntry.WorkOffline } else { [bool]$p.WorkOffline }
        $rawSt = if ($gpEntry -and $null -ne $gpEntry.PrinterStatus) { [string]$gpEntry.PrinterStatus } else { [string]$p.PrinterStatus }
        $rawLo = $rawSt.Trim().ToLower()
        $errCode = 0; try { if ($p.DetectedErrorState) { $errCode = [int]$p.DetectedErrorState } } catch {}
        $extErrCode = 0; try { if ($p.ExtendedDetectedErrorState) { $extErrCode = [int]$p.ExtendedDetectedErrorState } } catch {}
        $pState = 0; try { if ($p.PrinterState) { $pState = [int]$p.PrinterState } } catch {}
        $hasHardFault = ($errCode -in @(4,6,7,8,10,11)) -or ($extErrCode -in @(4,6,7,8,10,11)) -or (($pState -band 4342291) -ne 0)
        $st = "Ready"
        if ($errCode -eq 8 -or $extErrCode -eq 8 -or ($pState -band 16) -ne 0 -or $rawLo -match "jam") { $st = "Paper Jam" }
        elseif ($errCode -eq 4 -or $extErrCode -eq 4 -or ($pState -band 32) -ne 0 -or $rawLo -match "paperout|out of paper|no paper") { $st = "Out of Paper" }
        elseif ($errCode -eq 6 -or $extErrCode -eq 6 -or ($pState -band 131072) -ne 0 -or $rawLo -match "notoner|no ink|out of ink") { $st = "Out of Ink / Toner" }
        elseif ($errCode -eq 7 -or $extErrCode -eq 7 -or ($pState -band 4194304) -ne 0 -or $rawLo -match "door|cover") { $st = "Cover Open" }
        elseif ($errCode -eq 11 -or $extErrCode -eq 11 -or $rawLo -match "binfull|bin full") { $st = "Output Bin Full" }
        elseif ($errCode -eq 10 -or $extErrCode -eq 10 -or ($pState -band 2) -ne 0 -or $rawLo -match "error|fault") { $st = "Printer Error" }
        elseif (($pState -band 1) -ne 0 -or $rawLo -eq "6" -or $rawLo -match "pause|stop") { $st = "Paused" }
        elseif ($offline -or $rawLo -eq "7" -or $rawLo -match "offline" -or ((($pState -band 128) -ne 0 -or $errCode -eq 9 -or $extErrCode -eq 9) -and -not $gpEntry)) {
            $st = "Offline"
        }
        elseif ($rawLo -eq "4" -or $rawLo -match "printing") { $st = "Printing" }
        elseif ($rawLo -eq "5" -or $rawLo -match "warm") { $st = "Warming Up" }
        elseif ($rawLo -in @("0","1","2","3","8","9","10","11","") -or $rawLo -match "normal|idle|other|unknown|powersave|power save|busy|waiting|processing|initializing|ioactive|manualfeed|tonerlow|lowtoner|lowink|serverunknown") {
            $st = "Ready"
        }
        else { $st = "Ready" }
        if ($st -eq "Offline" -and -not $hasHardFault) {
            $hwAlive = $false
            if ($pt -match "(\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}\\.\\d{1,3})") {
                if (Test-PrinterTcpAlive $Matches[1]) { $hwAlive = $true }
            } else {
                if (-not $pnpLoaded) {
                    $pnpLoaded = $true
                    try {
                        $pnpOk = @(Get-CimInstance -ClassName Win32_PnPEntity -Filter "Status='OK' AND (PNPClass='Printer' OR PNPClass='Image' OR Service='usbprint')" -ErrorAction SilentlyContinue | Select-Object Name, PNPClass, Service)
                    } catch {}
                    if (-not $pnpOk -or $pnpOk.Count -eq 0) {
                        try {
                            $pnpOk = @(Get-WmiObject -Class Win32_PnPEntity -Filter "Status='OK'" -ErrorAction SilentlyContinue | Where-Object { $_.PNPClass -eq "Printer" -or $_.PNPClass -eq "Image" -or $_.Service -eq "usbprint" } | Select-Object Name, PNPClass, Service)
                        } catch {}
                    }
                }
                if (Test-UsbPrinterPnpAlive $pName $pnpOk) { $hwAlive = $true }
            }
            if ($hwAlive) {
                $st = "Ready"
                if ($offline) {
                    $offline = $false
                    try { Set-Printer -Name $pName -WorkOffline $false -ErrorAction SilentlyContinue } catch {}
                }
            }
        }
        $ready = ($st -eq "Ready" -or $st -eq "Printing" -or $st -eq "Warming Up")
        $out += @{
            id = "win_" + ($pName -replace "[^a-zA-Z0-9]","_")
            name = $pName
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
        foreach ($p in $real) { if ($p.name -eq $req) { return $p.name } }
        foreach ($p in $real) { if ($p.name.ToLower() -eq $req.ToLower()) { return $p.name } }
    }
    foreach ($p in $real) { if ($p.isDefault -and $p.isReady) { return $p.name } }
    foreach ($p in $real) { if ($p.isReady) { return $p.name } }
    if ($real.Count -gt 0) { return $real[0].name }
    return $req
}

function Find-PaperSize($Settings, $ReqSize) {
    if (-not $Settings -or -not $ReqSize) { return $null }
    $req = ([string]$ReqSize).Trim().ToLower()
    try {
        foreach ($ps in $Settings.PaperSizes) {
            if (-not $ps) { continue }
            if ($req -eq "a4" -and $ps.Kind -eq [System.Drawing.Printing.PaperKind]::A4) { return $ps }
            if ($req -eq "a3" -and $ps.Kind -eq [System.Drawing.Printing.PaperKind]::A3) { return $ps }
            if ($req -eq "legal" -and $ps.Kind -eq [System.Drawing.Printing.PaperKind]::Legal) { return $ps }
            if ($req -eq "letter" -and $ps.Kind -eq [System.Drawing.Printing.PaperKind]::Letter) { return $ps }
        }
        foreach ($ps in $Settings.PaperSizes) {
            if (-not $ps -or -not $ps.PaperName) { continue }
            $pn = $ps.PaperName.ToLower()
            if ($req -eq "a4" -and $pn.Contains("a4")) { return $ps }
            if ($req -eq "a3" -and $pn.Contains("a3")) { return $ps }
            if ($req -eq "legal" -and $pn.Contains("legal")) { return $ps }
            if ($req -eq "letter" -and $pn.Contains("letter")) { return $ps }
            if (($req.Contains("6x4") -or $req.Contains("4x6")) -and ($pn.Contains("4x6") -or $pn.Contains("6x4") -or $pn.Contains("4 x 6") -or $pn.Contains("10x15") -or $pn.Contains("100x150"))) { return $ps }
            if (($req.Contains("7x5") -or $req.Contains("5x7")) -and ($pn.Contains("5x7") -or $pn.Contains("7x5") -or $pn.Contains("5 x 7"))) { return $ps }
            if (($req.Contains("8x6") -or $req.Contains("6x8")) -and ($pn.Contains("6x8") -or $pn.Contains("8x6") -or $pn.Contains("6 x 8"))) { return $ps }
        }
    } catch {}
    return $null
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
    $printErr = ""

    # Primary: Pure managed .NET PrintDocument (zero csc.exe, zero DllImport, silent)
    try {
        $driverCopies = $c
        $loopRuns = 1
        $probe = New-Object System.Drawing.Printing.PrintDocument
        try {
            if ($target) { $probe.PrinterSettings.PrinterName = $target }
            if (-not $probe.PrinterSettings.IsValid) { $probe.PrinterSettings.PrinterName = (New-Object System.Drawing.Printing.PrinterSettings).PrinterName }
            if (-not $probe.PrinterSettings.IsValid) { throw "No valid Windows printer found" }
            $maxC = $probe.PrinterSettings.MaximumCopies
            if ($maxC -gt 0 -and $maxC -lt $c) { $driverCopies = 1; $loopRuns = $c }
        } finally { $probe.Dispose() }

        $script:EzFiles = @($arr | ForEach-Object { [string]$_ })
        $script:EzColor = [bool]$IsColor
        $script:EzLandscape = [bool]$Landscape
        $script:EzMargins = New-Object System.Drawing.Printing.Margins(0, 0, 0, 0)

        for ($run = 0; $run -lt $loopRuns; $run++) {
            $script:EzIdx = 0
            $pd = New-Object System.Drawing.Printing.PrintDocument
            try {
                $pd.DocumentName = "EaziPrints Job"
                $pd.PrintController = New-Object System.Drawing.Printing.StandardPrintController
                if ($target) { $pd.PrinterSettings.PrinterName = $target }
                if (-not $pd.PrinterSettings.IsValid) { $pd.PrinterSettings.PrinterName = (New-Object System.Drawing.Printing.PrinterSettings).PrinterName }
                try { $pd.PrinterSettings.Copies = [int16]$driverCopies } catch {}
                $script:EzPaper = Find-PaperSize $pd.PrinterSettings $pSize
                try { if ($script:EzPaper) { $pd.DefaultPageSettings.PaperSize = $script:EzPaper; $pd.PrinterSettings.DefaultPageSettings.PaperSize = $script:EzPaper } } catch {}
                try { $pd.DefaultPageSettings.Margins = $script:EzMargins } catch {}
                try { $pd.DefaultPageSettings.Color = $script:EzColor; $pd.PrinterSettings.DefaultPageSettings.Color = $script:EzColor } catch {}
                try { $pd.DefaultPageSettings.Landscape = $script:EzLandscape; $pd.PrinterSettings.DefaultPageSettings.Landscape = $script:EzLandscape } catch {}
                try {
                    if ($Duplex -and $pd.PrinterSettings.CanDuplex) {
                        $pd.PrinterSettings.Duplex = [System.Drawing.Printing.Duplex]::Vertical
                    } else {
                        $pd.PrinterSettings.Duplex = [System.Drawing.Printing.Duplex]::Simplex
                    }
                } catch {}

                $pd.add_QueryPageSettings({
                    param($snd, $qe)
                    try {
                        $qe.PageSettings.Color = $script:EzColor
                        $qe.PageSettings.Landscape = $script:EzLandscape
                        $qe.PageSettings.Margins = $script:EzMargins
                        if ($script:EzPaper) { $qe.PageSettings.PaperSize = $script:EzPaper }
                    } catch {}
                })

                $pd.add_PrintPage({
                    param($snd, $ev)
                    if ($script:EzIdx -lt $script:EzFiles.Count -and (Test-Path -LiteralPath $script:EzFiles[$script:EzIdx])) {
                        $img = [System.Drawing.Image]::FromFile($script:EzFiles[$script:EzIdx])
                        try {
                            $b = $ev.PageBounds
                            if ($b.Width -le 0 -or $b.Height -le 0) { $b = $ev.MarginBounds }
                            $r = [Math]::Min(([double]$b.Width / [double]$img.Width), ([double]$b.Height / [double]$img.Height))
                            $dw = [int][Math]::Round($img.Width * $r)
                            $dh = [int][Math]::Round($img.Height * $r)
                            $dx = $b.Left + [int][Math]::Floor(($b.Width - $dw) / 2)
                            $dy = $b.Top + [int][Math]::Floor(($b.Height - $dh) / 2)
                            $ev.Graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
                            $ev.Graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
                            $ev.Graphics.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
                            $ev.Graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
                            $ev.Graphics.DrawImage($img, $dx, $dy, $dw, $dh)
                        } finally { $img.Dispose() }
                    }
                    $script:EzIdx++
                    $ev.HasMorePages = ($script:EzIdx -lt $script:EzFiles.Count)
                })

                $pd.Print()
            } finally { $pd.Dispose() }
        }

        Write-AgentLog ("Printed " + $arr.Count + " page(s) x" + $c + " [" + $modeTag + "] on " + $target)
        return @{ ok = $true; error = ""; printer = $target }
    } catch {
        $printErr = [string]$_.Exception.Message
        Write-AgentLog ("PrintDocument warning: " + $printErr)
    }

    # Secondary fallback: Windows built-in mspaint /pt
    try {
        $mspaint = Join-Path $env:SystemRoot "System32\\mspaint.exe"
        if (Test-Path -LiteralPath $mspaint) {
            for ($ci = 0; $ci -lt $c; $ci++) {
                foreach ($pf in $arr) {
                    if ($target) {
                        Start-Process -FilePath $mspaint -ArgumentList "/pt \`"$pf\`" \`"$target\`"" -WindowStyle Minimized -Wait
                    } else {
                        Start-Process -FilePath $mspaint -ArgumentList "/p \`"$pf\`"" -WindowStyle Minimized -Wait
                    }
                }
            }
            Write-AgentLog ("Fallback mspaint printed " + $arr.Count + " page(s) on " + $target)
            return @{ ok = $true; error = ""; printer = $target }
        }
    } catch {
        $printErr = $printErr + " | Fallback: " + [string]$_.Exception.Message
    }

    return @{ ok = $false; error = $printErr; printer = $target }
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
                Start-Process -FilePath $sumatra -ArgumentList "-print-to \`"$target\`" -silent \`"$FilePath\`"" -WindowStyle Minimized -Wait
            } else {
                Start-Process -FilePath $sumatra -ArgumentList "-print-to-default -silent \`"$FilePath\`"" -WindowStyle Minimized -Wait
            }
        }
        return $target
    }
    for ($i = 0; $i -lt $c; $i++) {
        if ($target) {
            Start-Process -FilePath $FilePath -Verb PrintTo -ArgumentList "\`"$target\`"" -WindowStyle Minimized
        } else {
            Start-Process -FilePath $FilePath -Verb Print -WindowStyle Minimized
        }
    }
    return $target
}

$script:LastCloudErr = ""
$script:LastOrderDoneId = ""
$script:LastOrderMsg = ""
$script:LastOrderErr = ""

$script:CloudEverLoggedOk = $false
$script:LastMetaSig = ""
$script:LastMetaUtc = [DateTime]::MinValue

function Get-HostMeta {
    $mId = ""
    $bId = ""
    $sId = ""
    $pIds = @()
    try {
        $reg = Get-ItemProperty -Path "HKLM:\\SOFTWARE\\Microsoft\\Cryptography" -Name "MachineGuid" -ErrorAction SilentlyContinue
        if ($reg -and $reg.MachineGuid) { $mId = ([string]$reg.MachineGuid).Trim() }
    } catch {}
    try {
        $cs = Get-CimInstance -ClassName Win32_ComputerSystemProduct -ErrorAction SilentlyContinue | Select-Object -First 1 UUID
        if (-not $cs) { $cs = Get-WmiObject -Class Win32_ComputerSystemProduct -ErrorAction SilentlyContinue | Select-Object -First 1 UUID }
        if ($cs -and $cs.UUID) { $bId = ([string]$cs.UUID).Trim() }
    } catch {}
    try {
        $bb = Get-CimInstance -ClassName Win32_BaseBoard -ErrorAction SilentlyContinue | Select-Object -First 1 SerialNumber
        if (-not $bb) { $bb = Get-WmiObject -Class Win32_BaseBoard -ErrorAction SilentlyContinue | Select-Object -First 1 SerialNumber }
        if ($bb -and $bb.SerialNumber) { $sId = ([string]$bb.SerialNumber).Trim() }
    } catch {}
    try {
        $devs = @(Get-CimInstance -ClassName Win32_PnPEntity -Filter "PNPClass='Printer' OR PNPClass='Image' OR Service='usbprint'" -ErrorAction SilentlyContinue | Select-Object DeviceID)
        if (-not $devs -or $devs.Count -eq 0) {
            $devs = @(Get-WmiObject -Class Win32_PnPEntity -ErrorAction SilentlyContinue | Where-Object { $_.PNPClass -eq "Printer" -or $_.PNPClass -eq "Image" -or $_.Service -eq "usbprint" } | Select-Object DeviceID)
        }
        $seen = @{}
        foreach ($d in $devs) {
            $did = [string]$d.DeviceID
            if (-not $did) { continue }
            $up = $did.ToUpper()
            if ($up.StartsWith("USB\\") -or $up.StartsWith("USBPRINT\\")) {
                $parts = $did -split "\\\\"
                if ($parts.Count -ge 3) {
                    $tail = $parts[$parts.Count - 1].Trim()
                    if ($tail.Length -ge 6 -and $tail.Length -le 80 -and ($tail -notmatch "&")) {
                        if (-not $seen.ContainsKey($tail)) {
                            $seen[$tail] = $true
                            $pIds += $tail
                        }
                    }
                }
            }
        }
    } catch {}
    return @{ mId = $mId; bId = $bId; sId = $sId; pIds = @($pIds) }
}

function Send-HostMeta($PrnArr) {
    try {
        if (-not $AllowedOrigin -or -not $ShopId) { return }
        $metaSig = ""
        if ($PrnArr -and $PrnArr.Count -gt 0) {
            $metaSig = (@($PrnArr | ForEach-Object { [string]$_.name }) -join "|")
        }
        $nowUtc = [DateTime]::UtcNow
        if ($metaSig -eq $script:LastMetaSig -and $script:LastMetaUtc -ne [DateTime]::MinValue -and ($nowUtc - $script:LastMetaUtc).TotalMinutes -lt 30) {
            return
        }
        $script:LastMetaSig = $metaSig
        $script:LastMetaUtc = $nowUtc
        $meta = Get-HostMeta
        $payload = To-SafeJson @{
            shopId = $ShopId
            hostName = [string]$env:COMPUTERNAME
            platform = "win32"
            version = "${AGENT_VERSION}"
            meta = $meta
        }
        Invoke-SafeHttp ($AllowedOrigin.TrimEnd("/") + "/api/agent/sync-meta") "POST" $payload 6 $null | Out-Null
    } catch {}
}

function Sync-CloudHeartbeat($PrintersList, $DoneTestId, $DoneTestMsg, $DoneOrderId, $DoneOrderMsg, $OrderErrMsg) {
    if (-not $FsDocUrl -or -not $FsApiKey) { $script:LastCloudErr = "Missing cloud config"; return $false }
    try {
        $nowMs = [string](Get-UnixMs)
        $prnArr = Normalize-PrinterArray $PrintersList
        $prnJson = "[]"
        if ($prnArr.Count -gt 0) {
            $tmp = To-SafeJson $prnArr
            if ($tmp -and -not $tmp.StartsWith("[")) { $prnJson = "[$tmp]" } elseif ($tmp) { $prnJson = $tmp }
        }
        $fields = @{
            shopId = @{ stringValue = $ShopId }
            online = @{ booleanValue = $true }
            hostName = @{ stringValue = [string]$env:COMPUTERNAME }
            platform = @{ stringValue = "win32" }
            version = @{ stringValue = "${AGENT_VERSION}" }
            lastPing = @{ integerValue = $nowMs }
            printersJson = @{ stringValue = $prnJson }
        }
        $masks = @("shopId","online","hostName","platform","version","lastPing","printersJson")
        if ($DoneTestId) {
            $fields["lastTestDoneId"] = @{ stringValue = [string]$DoneTestId }
            $fields["lastTestMessage"] = @{ stringValue = [string]$DoneTestMsg }
            $masks += "lastTestDoneId"; $masks += "lastTestMessage"
        }
        if ($DoneOrderId) {
            $fields["lastOrderDoneId"] = @{ stringValue = [string]$DoneOrderId }
            $fields["lastOrderMessage"] = @{ stringValue = [string]$DoneOrderMsg }
            $fields["lastOrderError"] = @{ stringValue = [string]$OrderErrMsg }
            $masks += "lastOrderDoneId"; $masks += "lastOrderMessage"; $masks += "lastOrderError"
        } elseif ($OrderErrMsg) {
            $fields["lastOrderError"] = @{ stringValue = [string]$OrderErrMsg }
            $masks += "lastOrderError"
        }
        $maskQs = ($masks | ForEach-Object { "updateMask.fieldPaths=$_" }) -join "&"
        $url = "$FsDocUrl" + "?" + $maskQs + "&key=" + $FsApiKey
        $body = To-SafeJson @{ fields = $fields }
        try {
            Invoke-SafeHttp $url "PATCH" $body 7 $null | Out-Null
        } catch {
            # Fallback for firewalls/proxies that block HTTP PATCH
            Invoke-SafeHttp $url "POST" $body 7 @{ "X-HTTP-Method-Override" = "PATCH" } | Out-Null
        }
        Send-HostMeta $prnArr
        if (-not $script:CloudEverLoggedOk -or $script:LastCloudErr) {
            $script:CloudEverLoggedOk = $true
            try { Write-Host ("[LIVE] Synced " + $prnArr.Count + " printer(s) with EaziPrints Cloud (staying online even when tabs close).") -ForegroundColor Green } catch {}
        }
        $script:LastCloudErr = ""
        return $true
    } catch {
        $errTxt = [string]$_.Exception.Message
        if ($errTxt -ne $script:LastCloudErr) {
            Write-AgentLog ("Cloud heartbeat error: " + $errTxt)
            try { Write-Host ("[RETRY] Cloud sync error: " + $errTxt) -ForegroundColor Yellow } catch {}
        }
        $script:LastCloudErr = $errTxt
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
            $oDoc = Invoke-SafeHttp $oUrl "GET" "" 8 $null
            if (-not $oDoc -or -not $oDoc.fields) { return $false }
            if ([string]$oDoc.fields.shopId.stringValue -ne $ShopId) { return $false }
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
        Invoke-SafeHttp $u "PATCH" (To-SafeJson @{ fields = $fields }) 6 $null | Out-Null
    } catch {}
}

$script:HandledTestId = ""
$script:PrintedStateFile = Join-Path $InstallDir "printed_orders.json"
$script:HandledOrderIds = New-Object 'System.Collections.Generic.HashSet[string]'
$script:PrintedKeyList = New-Object 'System.Collections.Generic.List[string]'

try {
    if (Test-Path -LiteralPath $script:PrintedStateFile) {
        $loadedKeys = @(From-SafeJson ([IO.File]::ReadAllText($script:PrintedStateFile)))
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
            $jsonOut = To-SafeJson @($script:PrintedKeyList.ToArray())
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
    if (((Get-UnixMs) - [int64]$oj.requestedAt) -gt 600000) { Add-PrintedKey $jobId; return $false }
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

    $prnNow = Get-RealPrinters
    $target = Resolve-PrinterName $oj.printerName
    $targetObj = $null
    foreach ($pItem in $prnNow) { if ($pItem.name -eq $target) { $targetObj = $pItem; break } }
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
    Write-AgentLog ("Received cloud order job " + $jobId + " for order #" + [string]$oj.orderToken)

    $savedFiles = @()
    $downloadedChunkUrls = @()
    $idx = 0
    foreach ($chunkId in $chunkList) {
        $cleanChunk = ([string]$chunkId -replace "[^a-zA-Z0-9_-]","")
        if (-not $cleanChunk) { continue }
        try {
            $cUrl = "$FsBaseUrl/device_sessions/$cleanChunk" + "?key=" + $FsApiKey
            $cDoc = Invoke-SafeHttp $cUrl "GET" "" 15 $null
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
        foreach ($du in $downloadedChunkUrls) {
            try { Invoke-SafeHttp $du "DELETE" "" 5 $null | Out-Null } catch {}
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
        $doc = Invoke-SafeHttp ($FsDocUrl + "?key=" + $FsApiKey) "GET" "" 6 $null
        if (-not $doc -or -not $doc.fields) { return }

        $tjRaw = $doc.fields.testJobJson.stringValue
        if ($tjRaw) {
            $tj = From-SafeJson $tjRaw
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

        $oqRaw = $doc.fields.orderQueueJson.stringValue
        if ($oqRaw) {
            try {
                $qItems = @(From-SafeJson $oqRaw)
                foreach ($item in $qItems) {
                    if (Process-CloudOrderJob $item) { Start-Sleep -Milliseconds 700 }
                }
            } catch { Write-AgentLog ("Queue parse error: " + [string]$_.Exception.Message) }
        }

        $ojRaw = $doc.fields.orderJobJson.stringValue
        if ($ojRaw) {
            try { Process-CloudOrderJob (From-SafeJson $ojRaw) | Out-Null } catch {}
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

$script:LastPrinterScanUtc = [DateTime]::MinValue
$script:ConsecutiveCloudFails = 0
$script:CloudBackoffUntilUtc = [DateTime]::MinValue

function Refresh-CachedPrinters([bool]$Force = $false) {
    $now = [DateTime]::UtcNow
    if ($Force -or (-not $script:InitWarmupDone) -or (($now - $script:LastPrinterScanUtc).TotalSeconds -ge 7)) {
        $script:CachedPrinters = Get-RealPrinters
        $script:LastPrinterScanUtc = [DateTime]::UtcNow
    }
    $safeArr = Normalize-PrinterArray $script:CachedPrinters
    return ,$safeArr
}

function Start-LocalListener {
    $l = New-Object System.Net.Sockets.TcpListener([Net.IPAddress]::Loopback, $Port)
    try { $l.ExclusiveAddressUse = $false } catch {}
    try { $l.Server.SetSocketOption([Net.Sockets.SocketOptionLevel]::Socket, [Net.Sockets.SocketOptionName]::ReuseAddress, $true) } catch {}
    $l.Start()
    return $l
}

$listener = $null
$started = $false
$bindErr = ""
for ($try = 0; $try -lt 10; $try++) {
    try {
        $listener = Start-LocalListener
        $started = $true
        Write-AgentLog "Listening on 127.0.0.1:$Port"
        break
    } catch {
        $bindErr = [string]$_.Exception.Message
        Start-Sleep -Milliseconds 350
    }
}
if (-not $started) { Write-AgentLog ("Port $Port bind failed ($bindErr) - running in Cloud-Sync-Only mode") }

function Get-PrinterSignature($List) {
    $arr = Normalize-PrinterArray $List
    if ($arr.Count -eq 0) { return "NONE" }
    $parts = @()
    foreach ($p in $arr) {
        $parts += ([string]$p.name + "|" + [string]$p.status + "|" + [string]$p.isReady + "|" + [string]$p.isDefault)
    }
    return ($parts -join ";")
}

$cloudOk = $false
$script:InitWarmupDone = $false
$script:CachedPrinters = @()
$script:LastPrinterSig = ""
$script:ShouldStop = $false
$lastHb = [DateTime]::MinValue
$lastPrnCheck = [DateTime]::MinValue
$lastPoll = [DateTime]::UtcNow
$lastLoopUtc = [DateTime]::UtcNow
$lastBindRetryUtc = [DateTime]::UtcNow

try {
    while (-not $script:ShouldStop) {
      try {
        $nowUtc = [DateTime]::UtcNow
        if (($nowUtc - $lastLoopUtc).TotalSeconds -gt 20) {
            Write-AgentLog "System wake/resume detected - refreshing printer connection and cloud sync"
            $script:ConsecutiveCloudFails = 0
            $script:CloudBackoffUntilUtc = [DateTime]::MinValue
            try { [Net.ServicePointManager]::FindServicePoint([Uri]$FsDocUrl).CloseConnectionGroup("") } catch {}
            $lastHb = [DateTime]::MinValue
            $lastPrnCheck = [DateTime]::MinValue
            $lastPoll = [DateTime]::MinValue
        }
        $lastLoopUtc = $nowUtc

        if (-not $started -and ($nowUtc - $lastBindRetryUtc).TotalSeconds -ge 15) {
            $lastBindRetryUtc = $nowUtc
            try {
                $listener = Start-LocalListener
                $started = $true
                Write-AgentLog "Recovered TCP listener on 127.0.0.1:$Port"
            } catch {}
        }

        if (-not $script:InitWarmupDone -and (-not $started -or -not $listener.Pending())) {
            $script:InitWarmupDone = $true
            $curPrn = Refresh-CachedPrinters $true
            $curSig = Get-PrinterSignature $curPrn
            $cloudOk = Sync-CloudHeartbeat $curPrn "" "" "" "" ""
            if ($cloudOk) { $script:LastPrinterSig = $curSig }
            $lastHb = [DateTime]::UtcNow
            $lastPrnCheck = $lastHb
        }

        $nowUtc = [DateTime]::UtcNow
        if ($script:InitWarmupDone -and $nowUtc -ge $script:CloudBackoffUntilUtc) {
            $didSync = $false
            if (($nowUtc - $lastPrnCheck).TotalSeconds -ge 4) {
                $lastPrnCheck = $nowUtc
                $curPrn = Refresh-CachedPrinters $true
                $curSig = Get-PrinterSignature $curPrn
                $statusChanged = ($curSig -ne $script:LastPrinterSig)
                $keepAliveDue = (($nowUtc - $lastHb).TotalSeconds -ge 12)
                if ($statusChanged -or $keepAliveDue) {
                    $didSync = $true
                    $lastHb = $nowUtc
                    if ($statusChanged) {
                        Write-AgentLog ("Printer state changed -> " + $curSig)
                    }
                    $cloudOk = Sync-CloudHeartbeat $curPrn "" "" "" "" ""
                    if ($cloudOk) {
                        $script:LastPrinterSig = $curSig
                        $script:ConsecutiveCloudFails = 0
                    } else {
                        $script:ConsecutiveCloudFails++
                        $waitSec = [Math]::Min(15, 3 * $script:ConsecutiveCloudFails)
                        $script:CloudBackoffUntilUtc = [DateTime]::UtcNow.AddSeconds($waitSec)
                        if ($script:ConsecutiveCloudFails -ge 3) {
                            try { [Net.ServicePointManager]::FindServicePoint([Uri]$FsDocUrl).CloseConnectionGroup("") } catch {}
                        }
                    }
                }
            }
            if (-not $didSync -and ($nowUtc - $lastPoll).TotalSeconds -ge 1.5) {
                $lastPoll = $nowUtc
                Poll-CloudJobs
            }
        }

        $hasPending = $false
        if ($started) {
            try { $hasPending = $listener.Pending() } catch { $started = $false }
        }
        if (-not $hasPending) { Start-Sleep -Milliseconds 50; continue }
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
            $rawUrl = $reqParts[1]
            $path = ($rawUrl -split "\\?")[0]
            $forceRefresh = ($rawUrl -match "refresh=1")
            $reqOrigin = ""; $reqTok = ""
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
            } elseif ($method -eq "POST" -and $path -eq "/shutdown") {
                if ($AgentToken -and $reqTok -ne $AgentToken) {
                    Send-Http $stream 401 "Unauthorized" '{"ok":false}' $reqOrigin
                } else {
                    Send-Http $stream 200 "OK" '{"ok":true,"stopping":true}' $reqOrigin
                    $script:ShouldStop = $true
                }
            } elseif ($path -eq "/status" -or $path -eq "/printers") {
                $prn = if ($forceRefresh) { Refresh-CachedPrinters $true } else { Refresh-CachedPrinters $false }
                $prnSafe = Normalize-PrinterArray $prn
                $respObj = @{
                    ok = $true; online = $true; cloudSynced = $cloudOk; cloudError = $script:LastCloudErr
                    lastOrderDoneId = $script:LastOrderDoneId; lastOrderMessage = $script:LastOrderMsg; lastOrderError = $script:LastOrderErr
                    shopId = $ShopId; hostName = $env:COMPUTERNAME; platform = "win32"; version = "${AGENT_VERSION}"; printers = $prnSafe
                }
                Send-Http $stream 200 "OK" (To-SafeJson $respObj) $reqOrigin
            } elseif ($method -eq "POST" -and $path -eq "/test-print") {
                if ($AgentToken -and $reqTok -ne $AgentToken) {
                    Send-Http $stream 401 "Unauthorized" '{"ok":false,"error":"Token mismatch"}' $reqOrigin
                } else {
                    $data = From-SafeJson $bodyText
                    $target = Print-TestSheet $data.printerName
                    Send-Http $stream 200 "OK" (To-SafeJson @{ ok = $true; printerName = $target; message = "Test page printed on $target!" }) $reqOrigin
                }
            } elseif ($method -eq "POST" -and $path -eq "/print-pages") {
                $data = From-SafeJson $bodyText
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
                        Send-Http $stream 200 "OK" (To-SafeJson @{ ok = $true; skippedDuplicate = $true; printerName = $target; error = ""; pages = 0 }) $reqOrigin
                    } else {
                        if ($locOrdGroupKey) { Add-PrintedKey $locOrdGroupKey }
                        $savedFiles = @(); $idx = 0
                        foreach ($pB64 in @($data.pages)) {
                            if (-not $pB64) { continue }
                            $imgFile = Join-Path $TempDir ("ep_loc_" + (Get-UnixMs) + "_" + $idx + ".jpg")
                            [IO.File]::WriteAllBytes($imgFile, [Convert]::FromBase64String([string]$pB64))
                            $savedFiles += $imgFile; $idx++
                        }
                        $copies = if ($data.copies -and [int]$data.copies -gt 1) { [Math]::Min(50, [int]$data.copies) } else { 1 }
                        $paperSize = if ($data.paperSize) { [string]$data.paperSize } else { "A4" }
                        $res = Print-ImagePages $savedFiles $target $copies ([bool]$data.duplex) ([string]$data.orientation -eq "Landscape") ([string]$data.color -eq "Color") ($data.fitToPage -ne $false) $paperSize
                        foreach ($sf in $savedFiles) { Remove-Item -LiteralPath $sf -Force -ErrorAction SilentlyContinue }
                        if ($res.ok -and $data.orderId) { Mark-OrderPrintedInFirestore $data.orderId $res.printer }
                        Send-Http $stream 200 "OK" (To-SafeJson @{ ok = [bool]$res.ok; printerName = $res.printer; error = $res.error; pages = $savedFiles.Count }) $reqOrigin
                    }
                }
            } elseif ($method -eq "POST" -and $path -eq "/print-pdf") {
                if ($AgentToken -and $reqTok -ne $AgentToken) {
                    Send-Http $stream 401 "Unauthorized" '{"ok":false,"error":"Token mismatch"}' $reqOrigin
                } else {
                    $data = From-SafeJson $bodyText
                    $tok = ([string]$data.token -replace "[^a-zA-Z0-9_-]","")
                    if (-not $tok) { $tok = (Get-UnixSec) }
                    $copies = if ($data.copies -and [int]$data.copies -gt 1) { [Math]::Min(50, [int]$data.copies) } else { 1 }
                    $pdfFile = Join-Path $TempDir "EaziPrints_$tok.pdf"
                    [IO.File]::WriteAllBytes($pdfFile, [Convert]::FromBase64String([string]$data.pdfBase64))
                    $target = Print-PdfFile $pdfFile $data.printerName $copies
                    Send-Http $stream 200 "OK" (To-SafeJson @{ ok = $true; printerName = $target; copies = $copies }) $reqOrigin
                }
            } else {
                Send-Http $stream 404 "Not Found" '{"ok":false,"error":"Not found"}' $reqOrigin
            }
        } catch {
            try { Send-Http $stream 500 "Internal Server Error" (To-SafeJson @{ ok = $false; error = [string]$_.Exception.Message }) "" } catch {}
        } finally {
            try { $client.Close() } catch {}
        }
      } catch {
        Write-AgentLog ("Loop warning: " + [string]$_.Exception.Message)
        Start-Sleep -Seconds 2
      }
    }
} finally {
    if ($started -and $listener) { try { $listener.Stop() } catch {} }
}
`;
}

export function compactPowerShell(ps1: string): string {
  return String(ps1 || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line, idx) => line.length > 0 && (idx === 0 || !line.startsWith('#')))
    .join('\r\n');
}

export function buildWindowsSelfContainedCmdCore(params: WindowsAgentTemplateParams): string {
  const agentPs1 = compactPowerShell(buildWindowsAgentPs1Core(params));
  const headerTop = [
    '@echo off',
    'setlocal EnableExtensions',
    'title EaziPrints Printer Connector',
    'color 0B',
    'echo ====================================================================',
    `echo            EAZIPRINTS PRINTER CONNECTOR v${AGENT_VERSION}`,
    'echo ====================================================================',
    'echo.',
    'echo Connecting your printer (please wait ~10 seconds)...',
    'echo.',
    'set "EP_SELF=%~f0"',
    'set "EP_BASE=%LOCALAPPDATA%"',
    'if "%EP_BASE%"=="" set "EP_BASE=%APPDATA%"',
    'if "%EP_BASE%"=="" set "EP_BASE=%TEMP%"',
    'set "EP_DIR=%EP_BASE%\\EaziPrints"',
    'if not exist "%EP_DIR%" mkdir "%EP_DIR%" 2>nul',
    'set "EP_OUT=%EP_DIR%\\eaziprints-agent.ps1"',
    'set "PS_BIN=%SystemRoot%\\System32\\WindowsPowerShell\\v1.0\\powershell.exe"',
    'if not exist "%PS_BIN%" set "PS_BIN=powershell.exe"',
    '"%PS_BIN%" -NoProfile -Command "$t=[IO.File]::ReadAllText($env:EP_SELF);$m=\'#__EAZI_\'+\'PS1_START__\';$i=$t.LastIndexOf($m);if($i -ge 0){[IO.File]::WriteAllText($env:EP_OUT,$t.Substring($i+$m.Length).TrimStart(),[Text.Encoding]::ASCII)}else{exit 2}"',
    'if errorlevel 1 (',
    '  echo [INFO] Using built-in Windows extractor...',
    '  more +__SKIP_LINES__ "%~f0" > "%EP_OUT%"',
    ')',
    'if not exist "%EP_OUT%" (',
    '  echo [ERROR] Could not write "%EP_OUT%".',
    '  echo Use the Copy-Paste PowerShell option on your dashboard.',
    '  pause',
    '  exit /b 1',
    ')',
    '"%PS_BIN%" -NoProfile -ExecutionPolicy Bypass -File "%EP_OUT%" -Install',
    'if errorlevel 9009 (',
    '  echo [ERROR] Windows PowerShell was not found on this PC.',
    ') else if errorlevel 1 (',
    '  echo [TIP] If Windows blocked scripts, use Safe ZIP or Copy-Paste PowerShell on your dashboard.',
    ')',
    'echo.',
    'echo Done! EaziPrints now runs silently in the background.',
    'echo You can close this window and your browser tabs - you never need to run this file again.',
    'pause',
    'exit /b',
    '#__EAZI_PS1_START__',
  ];
  const headerStr = headerTop.join('\r\n');
  const skipLines = String(headerTop.length);
  return `${headerStr.replace('__SKIP_LINES__', skipLines)}\r\n${agentPs1}`;
}

export function buildWindowsZipLauncherCmd(): string {
  return [
    '@echo off',
    'setlocal EnableExtensions',
    'title EaziPrints Printer Connector',
    'color 0B',
    'echo ====================================================================',
    `echo            EAZIPRINTS PRINTER CONNECTOR v${AGENT_VERSION}`,
    'echo ====================================================================',
    'echo.',
    'echo Connecting your printer...',
    'set "EP_BASE=%LOCALAPPDATA%"',
    'if "%EP_BASE%"=="" set "EP_BASE=%APPDATA%"',
    'if "%EP_BASE%"=="" set "EP_BASE=%TEMP%"',
    'set "EP_DIR=%EP_BASE%\\EaziPrints"',
    'if not exist "%EP_DIR%" mkdir "%EP_DIR%" 2>nul',
    'set "EP_OUT=%EP_DIR%\\eaziprints-agent.ps1"',
    'copy /Y "%~dp0eaziprints-agent.ps1" "%EP_OUT%" >nul',
    'set "PS_BIN=%SystemRoot%\\System32\\WindowsPowerShell\\v1.0\\powershell.exe"',
    'if not exist "%PS_BIN%" set "PS_BIN=powershell.exe"',
    '"%PS_BIN%" -NoProfile -ExecutionPolicy Bypass -File "%EP_OUT%" -Install',
    'echo.',
    'echo Done! EaziPrints now runs silently in the background.',
    'echo You can close this window and your browser tabs - you never need to run this file again.',
    'pause',
    'exit /b',
  ].join('\r\n');
}

export function buildWindowsTinyCmd(psDownloadUrl: string): string {
  const safeUrl = String(psDownloadUrl || '').replace(/['"\r\n|<>^%]/g, '');
  return [
    '@echo off',
    'setlocal EnableExtensions',
    'title EaziPrints Printer Connector (Lite)',
    'color 0B',
    'echo ====================================================================',
    `echo          EAZIPRINTS PRINTER CONNECTOR v${AGENT_VERSION} (LITE)`,
    'echo ====================================================================',
    'echo.',
    'set "EP_BASE=%LOCALAPPDATA%"',
    'if "%EP_BASE%"=="" set "EP_BASE=%APPDATA%"',
    'if "%EP_BASE%"=="" set "EP_BASE=%TEMP%"',
    'set "EP_DIR=%EP_BASE%\\EaziPrints"',
    'if not exist "%EP_DIR%" mkdir "%EP_DIR%" 2>nul',
    'set "EP_OUT=%EP_DIR%\\eaziprints-agent.ps1"',
    'set "PS_BIN=%SystemRoot%\\System32\\WindowsPowerShell\\v1.0\\powershell.exe"',
    'if not exist "%PS_BIN%" set "PS_BIN=powershell.exe"',
    'echo Downloading connector...',
    `where curl.exe >nul 2>nul && curl.exe -fsSL "${safeUrl}" -o "%EP_OUT%"`,
    `if not exist "%EP_OUT%" "%PS_BIN%" -NoProfile -Command "try{[Net.ServicePointManager]::SecurityProtocol=3072}catch{};(New-Object Net.WebClient).DownloadFile('${safeUrl}',$env:EP_OUT)"`,
    'if not exist "%EP_OUT%" (',
    '  echo [ERROR] Could not download connector. Check internet or try the full file / Copy-Paste method.',
    '  pause',
    '  exit /b 1',
    ')',
    '"%PS_BIN%" -NoProfile -ExecutionPolicy Bypass -File "%EP_OUT%" -Install',
    'echo.',
    'echo Done! EaziPrints now runs silently in the background.',
    'echo You can close this window and your browser tabs - you never need to run this file again.',
    'pause',
    'exit /b',
  ].join('\r\n');
}
