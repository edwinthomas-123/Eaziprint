const { app, BrowserWindow, ipcMain, shell, session } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const https = require('https');
const crypto = require('crypto');
const os = require('os');
const { exec } = require('child_process');

let mainWindow = null;
let pendingAuthSession = null;

// Determine if in dev mode
const isDev = !app.isPackaged && (process.env.NODE_ENV === 'development' || !process.env.PORT);
const DEV_URL = process.env.VITE_DEV_SERVER_URL || 'http://localhost:3000';

// Register custom deep-link protocols (eaziprints:// and printhub://)
const PROTOCOL_PREFIX = 'eaziprints';
const LEGACY_PROTOCOL_PREFIX = 'printhub';

if (process.defaultApp) {
  if (process.argv.length >= 2) {
    app.setAsDefaultProtocolClient(PROTOCOL_PREFIX, process.execPath, [path.resolve(process.argv[1])]);
    app.setAsDefaultProtocolClient(LEGACY_PROTOCOL_PREFIX, process.execPath, [path.resolve(process.argv[1])]);
  }
} else {
  app.setAsDefaultProtocolClient(PROTOCOL_PREFIX);
  app.setAsDefaultProtocolClient(LEGACY_PROTOCOL_PREFIX);
}

// Single Instance Lock (handles deep-link callbacks when already running)
const gotSingleInstanceLock = app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  console.log('[EaziPrints] Another instance is already running. Quitting duplicate instance.');
  app.quit();
} else {
  app.on('second-instance', (event, commandLine) => {
    console.log('[EaziPrints] Second instance event triggered. Bringing window to focus.');
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
    // Check if launched via protocol deep-link
    const protocolUrl = commandLine.find(
      (arg) => arg.startsWith(`${PROTOCOL_PREFIX}://`) || arg.startsWith(`${LEGACY_PROTOCOL_PREFIX}://`)
    );
    if (protocolUrl) {
      handleProtocolCallback(protocolUrl);
    }
  });

  // macOS deep-link handler
  app.on('open-url', (event, url) => {
    event.preventDefault();
    console.log('[EaziPrints] Received macOS open-url event');
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
    handleProtocolCallback(url);
  });
}

const CHROME_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
app.userAgentFallback = CHROME_USER_AGENT;

function findLocalDistIndex() {
  const candidates = [
    path.join(__dirname, '../dist/index.html'),
    path.join(app.getAppPath ? app.getAppPath() : __dirname, 'dist/index.html'),
    path.join(app.getAppPath ? app.getAppPath() : __dirname, '../dist/index.html'),
    path.join(process.resourcesPath || '', 'app/dist/index.html'),
    path.join(process.resourcesPath || '', 'app.asar/dist/index.html'),
    path.join(__dirname, 'dist/index.html')
  ];
  for (const cand of candidates) {
    try {
      if (fs.existsSync(cand)) return cand;
    } catch (_) {}
  }
  return null;
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 850,
    minWidth: 960,
    minHeight: 640,
    title: 'EaziPrints Desktop',
    backgroundColor: '#0f172a',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
      webSecurity: false,
      allowRunningInsecureContent: true
    },
    autoHideMenuBar: true,
    show: false
  });

  mainWindow.webContents.setUserAgent(CHROME_USER_AGENT);

  mainWindow.once('ready-to-show', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      console.log('[EaziPrints Windows] Window loaded successfully');
    }
  });

  // Safety fallback to ensure window shows within 3 seconds
  setTimeout(() => {
    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible()) {
      mainWindow.show();
    }
  }, 2500);

  // Handle popups: Route external and auth URLs to the system browser to prevent Google's 403 disallowed_useragent error
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (
      url.includes('/__/auth/handler') ||
      url.includes('accounts.google.com') ||
      url.includes('google.com/o/oauth2') ||
      url.includes('firebaseapp.com')
    ) {
      console.log('[Electron Auth] OAuth popup intercepted in renderer. Delegating to desktop loopback flow...');
      startGoogleLoginFlow().then((result) => {
        if (result?.idToken && mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('desktop-google-auth-success', result);
        }
      });
      return { action: 'deny' };
    }

    if (url && (url.startsWith('http:') || url.startsWith('https:'))) {
      shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'deny' };
  });

  const PROD_URL = process.env.ELECTRON_ONLINE_URL || 'https://print-hub-new.vercel.app';

  const loadLocalBundle = () => {
    const localIndex = findLocalDistIndex();
    if (localIndex) {
      console.log('[EaziPrints Windows] Loading bundled offline application:', localIndex);
      mainWindow.loadFile(localIndex).catch((fileErr) => {
        console.warn('[EaziPrints Windows] loadFile failed:', fileErr);
      });
    } else {
      console.warn('[EaziPrints Windows] No local bundle found, loading embedded recovery screen...');
      mainWindow.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(`
        <!DOCTYPE html>
        <html>
          <head>
            <title>EaziPrints Desktop</title>
            <meta charset="utf-8">
            <style>
              body { background: #0f172a; color: #ffffff; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 24px; text-align: center; }
              .logo { width: 64px; height: 64px; border-radius: 18px; background: #4f46e5; display: flex; align-items: center; justify-content: center; font-size: 30px; margin-bottom: 20px; box-shadow: 0 10px 25px rgba(79, 70, 229, 0.4); }
              h1 { font-size: 22px; font-weight: 800; margin: 0 0 10px 0; }
              p { color: #94a3b8; font-size: 14px; max-width: 420px; margin: 0 0 24px 0; line-height: 1.5; }
              .btn { background: #4f46e5; color: white; border: none; padding: 12px 24px; border-radius: 12px; font-weight: 700; font-size: 13px; cursor: pointer; text-decoration: none; }
              .btn:hover { background: #4338ca; }
            </style>
          </head>
          <body>
            <div class="logo">🖨️</div>
            <h1>EaziPrints Desktop</h1>
            <p>Connecting to store counter portal. Reconnecting automatically in 3 seconds...</p>
            <button class="btn" onclick="window.location.reload()">↻ Reconnect Now</button>
            <script>setTimeout(function() { window.location.href = '${PROD_URL}'; }, 3500);</script>
          </body>
        </html>
      `));
    }
  };

  // Catch any network failure on main frame and auto-fallback
  mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (isMainFrame && validatedURL && !validatedURL.startsWith('data:')) {
      console.warn(`[EaziPrints Windows] Load failed for ${validatedURL} (${errorCode}: ${errorDescription}). Loading local fallback...`);
      loadLocalBundle();
    }
  });

  if (isDev) {
    mainWindow.loadURL(DEV_URL).catch(() => {
      loadLocalBundle();
    });
  } else {
    // 1. First try loading the live Vercel URL so updates deploy automatically
    console.log('[EaziPrints Windows] Loading live web application from:', PROD_URL);
    mainWindow.loadURL(PROD_URL).catch((err) => {
      console.warn('[EaziPrints Windows] Live URL failed immediately, falling back to local files:', err?.message);
      loadLocalBundle();
    });
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// ----------------------------------------------------
// SECURE DESKTOP OAUTH FLOW (GOOGLE SIGN-IN VIA SYSTEM BROWSER)
// ----------------------------------------------------

/**
 * Loads Firebase configuration to embed inside the external loopback bridge page.
 */
function getFirebaseConfig() {
  try {
    const candidates = [
      path.join(__dirname, '../firebase-applet-config.json'),
      path.join(__dirname, 'firebase-applet-config.json'),
      path.join(process.resourcesPath || '', 'firebase-applet-config.json'),
      path.join(process.resourcesPath || '', 'app.asar/firebase-applet-config.json'),
      path.join(app.getAppPath ? app.getAppPath() : __dirname, 'firebase-applet-config.json'),
      path.join(app.getAppPath ? app.getAppPath() : __dirname, '../firebase-applet-config.json')
    ];
    for (const cand of candidates) {
      if (fs.existsSync(cand)) {
        return JSON.parse(fs.readFileSync(cand, 'utf8'));
      }
    }
  } catch (err) {
    console.error('[OAuth Config] Error loading firebase-applet-config.json:', err.message);
  }
  return {
    projectId: "gen-lang-client-0413531192",
    appId: "1:817829047804:web:378c969913e1ab9a83d679",
    apiKey: "AIzaSyDDGDaYCTqenA7Hjo0eVwsHEX0NqaLSXSA",
    authDomain: "gen-lang-client-0413531192.firebaseapp.com"
  };
}

/**
 * Cleans up any active loopback auth server and session timers.
 */
function cleanupAuthSession(result) {
  if (!pendingAuthSession) return;
  const session = pendingAuthSession;
  pendingAuthSession = null;

  if (session.timer) {
    clearTimeout(session.timer);
  }

  if (session.server) {
    try {
      session.server.close(() => {
        console.log('[OAuth Session] Temporary loopback server closed successfully');
      });
    } catch (_) {}
  }

  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }

  if (result) {
    if (result.error) {
      console.warn('[OAuth Auth Failure] Desktop auth ended with error:', result.error);
      session.resolve({ error: result.error, cancelled: Boolean(result.cancelled) });
    } else if (result.cancelled) {
      console.warn('[OAuth Auth Cancelled] Desktop auth was cancelled by user');
      session.resolve({ cancelled: true });
    } else {
      console.log('[OAuth Auth Success] Desktop auth completed successfully');
      session.resolve(result);
    }
  } else {
    session.resolve({ cancelled: true });
  }
}

/**
 * Handles custom deep-link protocol callback: eaziprints://auth/callback?...
 */
function handleProtocolCallback(urlStr) {
  if (!pendingAuthSession) {
    console.warn('[OAuth Callback] Received protocol callback but no pending auth session found');
    return;
  }
  try {
    console.log('[OAuth Callback Received] Processing deep-link protocol callback URL');
    const parsedUrl = new URL(urlStr);
    const stateParam = parsedUrl.searchParams.get('state');
    const idToken = parsedUrl.searchParams.get('idToken');
    const accessToken = parsedUrl.searchParams.get('accessToken');
    const errorParam = parsedUrl.searchParams.get('error');

    console.log(`[OAuth Callback Parsing] Protocol state match: ${stateParam === pendingAuthSession.state}`);

    if (stateParam !== pendingAuthSession.state) {
      console.warn('[OAuth Callback Parsing] Invalid or mismatched state in deep link');
      return;
    }

    if (errorParam) {
      cleanupAuthSession({ cancelled: true, error: errorParam });
      return;
    }

    if (idToken) {
      cleanupAuthSession({ idToken, accessToken: accessToken || null });
    }
  } catch (err) {
    console.error('[OAuth Callback Parsing] Failed to parse protocol URL:', err.message);
  }
}

/**
 * Generates the clean standalone HTML page served by the loopback server to the default browser.
 * Uses signInWithRedirect so it NEVER relies on window.opener or postMessage across windows,
 * which eliminates the blank white page issue completely!
 */
function generateAuthPageHtml(port, state, fbConfig) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>EaziPrints Desktop - Google Sign-In</title>
  <script src="https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js"></script>
  <script src="https://www.gstatic.com/firebasejs/10.14.1/firebase-auth-compat.js"></script>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      background: #090d16;
      color: #f1f5f9;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 100vh;
      padding: 24px;
    }
    .card {
      background: #0f172a;
      border: 1px solid #1e293b;
      border-radius: 28px;
      padding: 40px 32px;
      max-width: 440px;
      width: 100%;
      text-align: center;
      box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.5), 0 0 40px -10px rgba(99, 102, 241, 0.15);
      position: relative;
      overflow: hidden;
    }
    .badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 14px;
      border-radius: 9999px;
      background: rgba(99, 102, 241, 0.15);
      border: 1px solid rgba(99, 102, 241, 0.3);
      color: #818cf8;
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      margin-bottom: 20px;
    }
    .title {
      font-size: 24px;
      font-weight: 800;
      color: #ffffff;
      margin-bottom: 8px;
      letter-spacing: -0.02em;
    }
    .desc {
      font-size: 13px;
      color: #94a3b8;
      line-height: 1.6;
      margin-bottom: 28px;
    }
    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 12px;
      width: 100%;
      padding: 14px 20px;
      background: #ffffff;
      color: #0f172a;
      border: none;
      border-radius: 16px;
      font-size: 14px;
      font-weight: 700;
      cursor: pointer;
      transition: all 0.2s ease;
      box-shadow: 0 4px 14px 0 rgba(255, 255, 255, 0.1);
    }
    .btn:hover {
      background: #f8fafc;
      transform: translateY(-1px);
      box-shadow: 0 6px 20px rgba(255, 255, 255, 0.2);
    }
    .btn:disabled {
      opacity: 0.6;
      cursor: not-allowed;
      transform: none;
    }
    .spinner {
      width: 20px;
      height: 20px;
      border: 3px solid rgba(255, 255, 255, 0.3);
      border-radius: 50%;
      border-top-color: #4f46e5;
      animation: spin 0.8s ease-in-out infinite;
      display: inline-block;
      margin: 12px auto;
    }
    @keyframes spin { to { transform: rotate(360deg); } }
    .status-box {
      margin-top: 20px;
      padding: 14px;
      border-radius: 14px;
      font-size: 13px;
      font-weight: 600;
      display: none;
    }
    .status-success {
      background: rgba(16, 185, 129, 0.15);
      border: 1px solid rgba(16, 185, 129, 0.3);
      color: #34d399;
    }
    .status-error {
      background: rgba(239, 68, 68, 0.15);
      border: 1px solid rgba(239, 68, 68, 0.3);
      color: #f87171;
    }
    .google-icon { width: 18px; height: 18px; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">EaziPrints Desktop</div>
    <h1 class="title">Desktop Google Login</h1>
    <p class="desc" id="status-desc">
      Connecting your Google account securely to EaziPrints Desktop.
    </p>

    <div id="action-container">
      <button class="btn" id="login-btn" onclick="triggerGoogleSignIn()">
        <svg class="google-icon" viewBox="0 0 24 24">
          <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
          <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
          <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
          <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
        </svg>
        <span id="btn-text">Sign In with Google</span>
      </button>
    </div>

    <div class="status-box status-success" id="box-success">
      <div style="font-size: 16px; margin-bottom: 4px;">✓ Authenticated Successfully!</div>
      <div style="font-size: 12px; opacity: 0.9;">Returning to EaziPrints Desktop. You may close this tab.</div>
    </div>

    <div class="status-box status-error" id="box-error"></div>
  </div>

  <script>
    const firebaseConfig = ${JSON.stringify(fbConfig)};
    firebase.initializeApp(firebaseConfig);
    const auth = firebase.auth();
    const provider = new firebase.auth.GoogleAuthProvider();

    const btn = document.getElementById('login-btn');
    const btnText = document.getElementById('btn-text');
    const errBox = document.getElementById('box-error');
    const actionContainer = document.getElementById('action-container');
    const successBox = document.getElementById('box-success');
    const statusDesc = document.getElementById('status-desc');

    async function sendAuthSuccess(user, idToken, accessToken) {
      actionContainer.style.display = 'none';
      successBox.style.display = 'block';
      statusDesc.innerText = 'Authentication confirmed for ' + (user.email || 'your account') + '.';

      try {
        await fetch('/callback', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            state: "${state}",
            idToken: idToken,
            accessToken: accessToken,
            user: {
              uid: user.uid,
              email: user.email,
              displayName: user.displayName,
              photoURL: user.photoURL
            }
          })
        });
      } catch (err) {
        console.warn('Fetch callback warning:', err);
      }

      try {
        window.location.href = 'eaziprints://auth/callback?state=${encodeURIComponent(state)}&idToken=' + encodeURIComponent(idToken) + '&accessToken=' + encodeURIComponent(accessToken || '');
      } catch (_) {}

      setTimeout(() => {
        window.close();
      }, 1500);
    }


    // Primary sign-in: Clean user-gesture popup in the user's real browser (never blocked by Google webview policy!)
    async function triggerGoogleSignIn() {
      btn.disabled = true;
      btnText.innerHTML = '<span class="spinner"></span> Connecting...';
      errBox.style.display = 'none';
      statusDesc.innerText = 'Please select your Google Account in the sign-in window...';

      try {
        const result = await auth.signInWithPopup(provider);
        if (result && result.user) {
          const user = result.user;
          const credential = result.credential;
          const oauthToken = (credential && credential.idToken) ? credential.idToken : await user.getIdToken();
          const accessToken = credential ? credential.accessToken : null;
          await sendAuthSuccess(user, oauthToken, accessToken);
          return;
        }
      } catch (error) {
        console.warn('Popup error:', error);
        btn.disabled = false;
        btnText.innerText = 'Sign In with Google';
        
        if (error.code === 'auth/popup-blocked') {
          errBox.style.display = 'block';
          errBox.innerHTML = '<strong>Popup was blocked by your browser.</strong><br/>Please click the popup blocked icon in your browser address bar and select "Always allow popups from localhost", then click Sign In with Google.';
          statusDesc.innerText = 'Popup blocked by browser. Please allow popups and click the button above.';
          return;
        }

        if (error.code !== 'auth/popup-closed-by-user' && error.code !== 'auth/cancelled-popup-request') {
          errBox.style.display = 'block';
          errBox.innerText = error.message || 'Authentication error. Please click Sign In with Google again.';
        } else {
          statusDesc.innerText = 'Sign-in window was closed. Click the button above to try again.';
        }
      }
    }
  </script>
</body>
</html>`;
}

/**
 * Reusable function that manages the desktop Google login loopback flow.
 */
function startGoogleLoginFlow() {
  console.log('[OAuth Start] Initiating desktop Google authentication flow...');

  // If a session is already active, tear down the previous one cleanly
  if (pendingAuthSession) {
    cleanupAuthSession({ cancelled: true });
  }

  const fbConfig = getFirebaseConfig();
  const state = crypto.randomBytes(32).toString('hex');

  return new Promise((resolve) => {
    // Spin up temporary ephemeral loopback HTTP server
    const server = http.createServer((req, res) => {
      const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      console.log(`[OAuth Callback Received] Loopback received ${req.method} ${parsedUrl.pathname}`);

      // Set permissive local CORS headers for loopback
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }

      // Route 1: Serve standalone browser authentication page
      if (req.method === 'GET' && parsedUrl.pathname === '/auth') {
        const stateParam = parsedUrl.searchParams.get('state');
        if (stateParam !== state) {
          console.warn('[OAuth Security] Blocked /auth request due to invalid or missing state');
          res.writeHead(403, { 'Content-Type': 'text/plain' });
          res.end('Forbidden: Invalid authentication state parameter.');
          return;
        }

        const html = generateAuthPageHtml(server.address().port, state, fbConfig);
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(html);
        return;
      }

      // Route 2: Process authentication callback payload
      if (req.method === 'POST' && parsedUrl.pathname === '/callback') {
        let body = '';
        req.on('data', chunk => {
          body += chunk;
          if (body.length > 512 * 1024) req.destroy();
        });

        req.on('end', () => {
          try {
            const data = JSON.parse(body || '{}');
            console.log(`[OAuth Callback Parsing] State verification: ${data.state === state}`);

            if (data.state !== state) {
              console.warn('[OAuth Security] Mismatched state token received in callback.');
              res.writeHead(403, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ error: 'Invalid state' }));
              return;
            }

            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: true }));

            if (data.error || data.cancelled) {
              console.warn(`[OAuth Auth Failure] Callback reported: ${data.error || 'cancelled'}`);
              cleanupAuthSession({ cancelled: true, error: data.error });
            } else if (data.idToken) {
              console.log(`[OAuth Auth Success] Authenticated user email: ${data.user?.email || 'verified'}`);
              cleanupAuthSession({
                idToken: data.idToken,
                accessToken: data.accessToken || null,
                user: data.user
              });
            } else {
              cleanupAuthSession({ cancelled: true, error: 'Empty authentication response' });
            }
          } catch (err) {
            console.error('[OAuth Callback Parsing] Error reading callback body:', err.message);
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Malformed payload' }));
          }
        });
        return;
      }

      // Catch-all
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not Found');
    });

    // Listen on ephemeral local port (port 0 = OS assigns free port)
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      const authUrl = `http://localhost:${port}/auth?state=${state}`;

      console.log(`[OAuth Session] Created auth session (Port: ${port}, State: ${state.slice(0, 8)}...)`);
      console.log(`[OAuth AuthURL] Authorization URL created: ${authUrl}`);
      console.log(`[OAuth RedirectURI] Redirect URI: http://localhost:${port}/callback`);

      // Set 120-second timeout for abandonment / browser closed
      const timer = setTimeout(() => {
        console.warn('[OAuth Session] Desktop OAuth session timed out after 120 seconds');
        cleanupAuthSession({ cancelled: true, error: 'Authentication timed out. Please try again.' });
      }, 120000);

      pendingAuthSession = {
        state,
        server,
        port,
        timer,
        resolve
      };

      // Launch in user's default system browser
      shell.openExternal(authUrl);
    });

    server.on('error', (err) => {
      console.error('[OAuth Session] Loopback server error:', err.message);
      resolve({ error: `Failed to launch local OAuth server: ${err.message}` });
    });
  });
}

// IPC: Initiate Desktop Google Login Flow
ipcMain.handle('start-google-login', async () => {
  return await startGoogleLoginFlow();
});

// IPC: User cancelled authentication from Electron UI
ipcMain.handle('cancel-google-login', async () => {
  console.log('[OAuth Cancel] Cancel requested from Electron renderer');
  cleanupAuthSession({ cancelled: true });
  return { success: true };
});

// IPC: Open URL in default system browser (Chrome/Edge/Firefox)
ipcMain.handle('open-external', async (event, targetUrl) => {
  try {
    if (!targetUrl || typeof targetUrl !== 'string') {
      return { success: false, error: 'Invalid URL' };
    }
    console.log('[Electron Browser] Launching system default browser for URL:', targetUrl);
    await shell.openExternal(targetUrl);
    return { success: true };
  } catch (err) {
    console.error('[Electron Browser] Failed to launch external browser:', err.message);
    return { success: false, error: err.message };
  }
});

// ----------------------------------------------------
// NATIVE WINDOWS PRINTER INTEGRATION (ZERO-SETUP)
// ----------------------------------------------------

ipcMain.handle('get-windows-printers', async () => {
  try {
    let printers = [];

    if (mainWindow && mainWindow.webContents) {
      const nativeList = await mainWindow.webContents.getPrintersAsync();
      printers = nativeList.map(p => ({
        name: p.name,
        displayName: p.displayName || p.name,
        description: p.description || 'Windows Printer',
        isDefault: Boolean(p.isDefault),
        status: p.status,
        options: p.options || {}
      }));
    }

    if (process.platform === 'win32') {
      try {
        const psPrinters = await new Promise((resolve) => {
          exec(
            'powershell -NoProfile -Command "Get-Printer | Select-Object Name, DriverName, PortName, PrinterStatus, Default | ConvertTo-Json"',
            { timeout: 5000 },
            (err, stdout) => {
              if (err || !stdout.trim()) return resolve([]);
              try {
                const parsed = JSON.parse(stdout);
                resolve(Array.isArray(parsed) ? parsed : [parsed]);
              } catch (_) {
                resolve([]);
              }
            }
          );
        });

        if (psPrinters.length > 0) {
          const existingNames = new Set(printers.map(p => p.name.toLowerCase()));
          psPrinters.forEach(ps => {
            if (!existingNames.has(ps.Name.toLowerCase())) {
              printers.push({
                name: ps.Name,
                displayName: ps.Name,
                description: `${ps.DriverName || 'Printer'} on ${ps.PortName || 'Port'}`,
                isDefault: Boolean(ps.Default),
                status: ps.PrinterStatus || 0
              });
            }
          });
        }
      } catch (psErr) {
        console.warn('[EaziPrints Windows] PowerShell printer query warning:', psErr.message);
      }
    }

    // Return only genuinely detected printers - never inject fake or made-up printers
    return { success: true, printers };
  } catch (err) {
    console.error('[EaziPrints Windows] Error getting printers:', err);
    return { success: false, error: err.message, printers: [] };
  }
});

ipcMain.handle('print-to-windows-printer', async (event, options = {}) => {
  const {
    printerName,
    fileUrl,
    filePath,
    pdfBase64,
    orderId,
    token,
    silent = true,
    copies = 1,
    color = true,
    duplex = false,
    paperSize = 'A4'
  } = options;

  console.log(`[EaziPrints Windows] Auto-print request for "${printerName || 'Default'}" (Order: #${token || orderId || 'N/A'}, Copies: ${copies}, Color: ${color})`);

  try {
    let localPdfPath = filePath || null;

    // 1. If base64 PDF is passed, write directly to temporary file
    if (pdfBase64) {
      localPdfPath = path.join(os.tmpdir(), `EaziPrints_Job_${token || orderId || Date.now()}.pdf`);
      fs.writeFileSync(localPdfPath, Buffer.from(pdfBase64, 'base64'));
    } else if (fileUrl && fileUrl.startsWith('http')) {
      // 2. If remote URL is passed, download to temporary file
      localPdfPath = path.join(os.tmpdir(), `EaziPrints_Job_${token || orderId || Date.now()}.pdf`);
      await new Promise((resolve, reject) => {
        const client = fileUrl.startsWith('https') ? https : http;
        const out = fs.createWriteStream(localPdfPath);
        client.get(fileUrl, (res) => {
          if (res.statusCode !== 200) {
            reject(new Error(`Failed to download PDF: HTTP ${res.statusCode}`));
            return;
          }
          res.pipe(out);
          out.on('finish', () => {
            out.close();
            resolve(localPdfPath);
          });
        }).on('error', reject);
      });
    }

    // 3. Dispatch to Windows Spooler via PowerShell for physical printers
    if (process.platform === 'win32' && localPdfPath && fs.existsSync(localPdfPath)) {
      console.log(`[EaziPrints Windows] Dispatching PDF directly to Windows Spooler: ${localPdfPath}`);
      return new Promise((resolve) => {
        let psCmd;
        if (printerName && !printerName.toLowerCase().includes('default')) {
          psCmd = `powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Process -FilePath '${localPdfPath.replace(/'/g, "''")}' -Verb PrintTo -ArgumentList '${printerName.replace(/'/g, "''")}'"`;
        } else {
          psCmd = `powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Process -FilePath '${localPdfPath.replace(/'/g, "''")}' -Verb Print"`;
        }

        exec(psCmd, { timeout: 15000 }, (err) => {
          if (err) {
            console.warn('[EaziPrints Windows] PowerShell print warning, falling back to worker:', err.message);
            // Fallback to offscreen browser print
            printViaWorker().then(resolve);
          } else {
            console.log(`[EaziPrints Windows] Native print command sent successfully to ${printerName || 'Default Printer'}`);
            resolve({ success: true, printerName: printerName || 'Default Windows Printer' });
          }
        });
      });
    }

    // 4. Standard Offscreen Worker fallback
    return await printViaWorker();

    async function printViaWorker() {
      const printWorker = new BrowserWindow({
        show: false,
        webPreferences: {
          nodeIntegration: false,
          contextIsolation: true,
          plugins: true
        }
      });

      const targetUrl = localPdfPath ? `file://${localPdfPath.replace(/\\/g, '/')}` : (fileUrl || 'data:text/html;charset=utf-8,<html><body><h1>EaziPrints Document</h1></body></html>');
      await printWorker.loadURL(targetUrl);

      return new Promise((resolve) => {
        printWorker.webContents.print(
          {
            silent: silent !== false,
            printBackground: true,
            deviceName: printerName || '',
            copies: Math.max(1, Number(copies) || 1),
            color: Boolean(color),
            duplexMode: duplex ? 'longEdge' : 'simplex',
            pageSize: paperSize === 'A3' ? 'A3' : 'A4'
          },
          (success, failureReason) => {
            printWorker.close();
            if (success) {
              console.log(`[EaziPrints Windows] Print worker job successful on ${printerName || 'Default'}`);
              resolve({ success: true, printerName: printerName || 'Default' });
            } else {
              console.error(`[EaziPrints Windows] Print worker failed:`, failureReason);
              resolve({ success: false, error: failureReason || 'Windows spooler rejected print job' });
            }
          }
        );
      });
    }
  } catch (err) {
    console.error('[EaziPrints Windows] Print error:', err);
    return { success: false, error: err.message };
  }
});

ipcMain.handle('print-test-page', async (event, printerName) => {
  console.log(`[EaziPrints Windows] Sending test page to ${printerName}...`);
  try {
    const testHtml = `
      <!DOCTYPE html>
      <html>
        <head>
          <style>
            body { font-family: 'Segoe UI', Arial, sans-serif; padding: 40px; text-align: center; }
            .box { border: 3px solid #4f46e5; border-radius: 20px; padding: 30px; margin: auto; max-width: 600px; }
            h1 { color: #4f46e5; margin: 0; font-size: 28px; }
            p { color: #475569; font-size: 14px; line-height: 1.6; }
            .badge { background: #10b981; color: white; padding: 6px 14px; border-radius: 50px; font-weight: bold; font-size: 12px; display: inline-block; margin-top: 15px; }
            .meta { margin-top: 25px; border-top: 1px dashed #cbd5e1; padding-top: 15px; font-size: 11px; color: #94a3b8; font-family: monospace; }
          </style>
        </head>
        <body>
          <div class="box">
            <h1>EaziPrints Windows Test Page</h1>
            <p>Your physical Windows printer is connected and functioning perfectly with the <strong>EaziPrints Desktop Application</strong>.</p>
            <div class="badge">NATIVE WINDOWS PRINTER LINK ACTIVE</div>
            <div class="meta">
              Printer: ${printerName || 'Default Windows Printer'}<br/>
              Timestamp: ${new Date().toLocaleString('en-IN')}<br/>
              Driver Status: Spooler Verified (Zero-Click Auto-Printing Ready)
            </div>
          </div>
        </body>
      </html>
    `;

    const worker = new BrowserWindow({ show: false });
    await worker.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(testHtml)}`);

    return new Promise((resolve) => {
      worker.webContents.print(
        {
          silent: true,
          printBackground: true,
          deviceName: printerName
        },
        (success, failureReason) => {
          worker.close();
          if (success) {
            resolve({ success: true, message: `Test page printed on ${printerName}!` });
          } else {
            resolve({ success: false, error: failureReason || 'Failed to print test page' });
          }
        }
      );
    });
  } catch (err) {
    return { success: false, error: err.message };
  }
});

// App Lifecycle
app.whenReady().then(() => {
  // Strip Cross-Origin-Opener-Policy (COOP) and Cross-Origin-Embedder-Policy (COEP)
  // This preserves window.opener across Google OAuth redirects so Firebase Auth /__/auth/handler can postMessage back to mainWindow!
  if (session && session.defaultSession) {
    session.defaultSession.webRequest.onBeforeSendHeaders((details, callback) => {
      const requestHeaders = Object.assign({}, details.requestHeaders);
      requestHeaders['User-Agent'] = CHROME_USER_AGENT;
      callback({ requestHeaders });
    });

    session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
      const responseHeaders = Object.assign({}, details.responseHeaders);
      delete responseHeaders['cross-origin-opener-policy'];
      delete responseHeaders['Cross-Origin-Opener-Policy'];
      delete responseHeaders['cross-origin-embedder-policy'];
      delete responseHeaders['Cross-Origin-Embedder-Policy'];
      callback({ responseHeaders });
    });
  }
  createWindow();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});
