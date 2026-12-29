const { app, BrowserWindow, ipcMain, shell, safeStorage, dialog, nativeTheme } = require('electron');
nativeTheme.themeSource = 'dark';
const path = require('path');
const fs = require('fs');

// ── Chromium Cache & GPU Lock Fix ─────────────────────────────────────────────
// Disable GPU shader cache to eliminate Windows (0x5) "Access is denied"
// race conditions caused when Chromium instances initialize disk caches.
app.commandLine.appendSwitch('disable-gpu-shader-disk-cache');
app.commandLine.appendSwitch('disable-http-cache');
// ─────────────────────────────────────────────────────────────────────────────

function createWindow() {
  const iconPath = path.join(__dirname, 'Logo', 'NEWLOGO PUTA APP.png');

  const mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    title: "PUTA-Monitor",
    icon: iconPath,
    backgroundColor: '#0f172a',
    autoHideMenuBar: true,
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#f8fafc',
      symbolColor: '#0f172a',
      height: 52
    },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  // Sync native Windows overlay controls when toggling Wayfind Platform / Night theme
  ipcMain.removeHandler('set-titlebar-theme');
  ipcMain.handle('set-titlebar-theme', (event, isDark) => {
    if (!mainWindow || mainWindow.isDestroyed() || typeof mainWindow.setTitleBarOverlay !== 'function') return;
    mainWindow.setTitleBarOverlay(
      isDark
        ? { color: '#0f172a', symbolColor: '#f1f5f9', height: 52 }
        : { color: '#f8fafc', symbolColor: '#0f172a', height: 52 }
    );
  });

  // Load the dashboard layout
  mainWindow.setMenuBarVisibility(false);
  mainWindow.loadFile('index.html');

  // Auto-updater (electron-updater via GitHub Releases, active in packaged NSIS builds)
  let autoUpdater = null;
  if (app.isPackaged) {
    try {
      ({ autoUpdater } = require('electron-updater'));
      autoUpdater.autoDownload = false;
      autoUpdater.autoInstallOnAppQuit = true;
      const sendUpdater = (payload) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('updater-event', payload);
        }
      };
      autoUpdater.on('checking-for-update', () => sendUpdater({ type: 'checking' }));
      autoUpdater.on('update-available', (info) => sendUpdater({ type: 'available', version: info.version, releaseNotes: info.releaseNotes || '' }));
      autoUpdater.on('update-not-available', (info) => sendUpdater({ type: 'none', version: info?.version || '' }));
      autoUpdater.on('download-progress', (p) => sendUpdater({ type: 'progress', percent: Math.round(p.percent || 0) }));
      autoUpdater.on('update-downloaded', (info) => sendUpdater({ type: 'downloaded', version: info.version }));
      autoUpdater.on('error', (err) => sendUpdater({ type: 'error', message: err?.message || String(err) }));
    } catch (err) {
      console.warn('autoUpdater init skipped:', err.message);
      autoUpdater = null;
    }
  }

  ipcMain.removeHandler('updater-check');
  ipcMain.removeHandler('updater-download');
  ipcMain.removeHandler('updater-install');
  ipcMain.handle('updater-check', async () => {
    if (!app.isPackaged || !autoUpdater) return { supported: false };
    try {
      const res = await autoUpdater.checkForUpdates();
      return { supported: true, success: true, version: res?.updateInfo?.version || null };
    } catch (err) {
      return { supported: true, success: false, error: err?.message || String(err) };
    }
  });
  ipcMain.handle('updater-download', async () => {
    if (!app.isPackaged || !autoUpdater) return { supported: false };
    try {
      await autoUpdater.downloadUpdate();
      return { supported: true, success: true };
    } catch (err) {
      return { supported: true, success: false, error: err?.message || String(err) };
    }
  });
  ipcMain.handle('updater-install', () => {
    if (app.isPackaged && autoUpdater) autoUpdater.quitAndInstall();
    return { supported: !!(app.isPackaged && autoUpdater) };
  });


  // Open devtools so we can debug auth issues
  // mainWindow.webContents.openDevTools();

  // Add F12 / Ctrl+Shift+I shortcuts to toggle DevTools
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown') {
      const isF12 = input.key === 'F12';
      const isCtrlShiftI = input.control && input.shift && input.key.toLowerCase() === 'i';
      if (isF12 || isCtrlShiftI) {
        mainWindow.webContents.toggleDevTools();
        event.preventDefault();
      }
    }
  });
}

app.whenReady().then(() => {
  createWindow();

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', function () {
  if (process.platform !== 'darwin') app.quit();
});

// Helper to find Google Drive directory
function findGDriveFolder() {
  const userProfile = process.env.USERPROFILE || 'C:\\Users\\lukma';
  const candidates = [
    "G:\\My Drive\\6. KOBU VI - PADANG",
    "G:\\Drive Saya\\6. KOBU VI - PADANG",
    path.join(userProfile, "Google Drive\\My Drive\\6. KOBU VI - PADANG"),
    path.join(userProfile, "Google Drive\\Drive Saya\\6. KOBU VI - PADANG"),
    path.join(userProfile, "OneDrive\\Documents\\Project Latsar\\6. KOBU VI - PADANG"),
    path.join(__dirname, "6. KOBU VI - PADANG"),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) {
      return c;
    }
  }
  return null;
}

// Session Storage Helper (secure encryption fallback)
const SESSION_FILE = path.join(__dirname, 'data', 'session.json');
let activeSession = null;

function saveSession(sessionData) {
  try {
    const dir = path.dirname(SESSION_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const raw = JSON.stringify(sessionData);
    if (safeStorage && safeStorage.isEncryptionAvailable()) {
      const encrypted = safeStorage.encryptString(raw);
      fs.writeFileSync(SESSION_FILE, encrypted);
    } else {
      fs.writeFileSync(SESSION_FILE, raw, 'utf8');
    }
  } catch (err) {
    console.error("Failed to save session:", err);
  }
}

function loadSession() {
  try {
    if (fs.existsSync(SESSION_FILE)) {
      if (safeStorage && safeStorage.isEncryptionAvailable()) {
        const encrypted = fs.readFileSync(SESSION_FILE);
        try {
          const decrypted = safeStorage.decryptString(encrypted);
          return JSON.parse(decrypted);
        } catch (decryptErr) {
          console.warn("[Session] Stored session belongs to a different device or encryption key changed. Clearing old session.");
          clearSession();
          return null;
        }
      } else {
        const raw = fs.readFileSync(SESSION_FILE, 'utf8');
        return JSON.parse(raw);
      }
    }
  } catch (err) {
    console.error("Failed to load session:", err);
  }
  return null;
}

function clearSession() {
  try {
    if (fs.existsSync(SESSION_FILE)) {
      fs.unlinkSync(SESSION_FILE);
    }
  } catch (err) {
    console.error("Failed to clear session:", err);
  }
}

function getSupabaseHeaders(authRequired = false) {
  loadEnv();
  const supabaseKey = process.env.SUPABASE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  const headers = {
    'apikey': supabaseKey,
    'Content-Type': 'application/json'
  };
  if (authRequired && activeSession && activeSession.access_token) {
    headers['Authorization'] = `Bearer ${activeSession.access_token}`;
  } else if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    headers['Authorization'] = `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`;
  } else {
    headers['Authorization'] = `Bearer ${supabaseKey}`;
  }
  return headers;
}

// IPC Handler to load permits (cloud-first with local fallback cache)
ipcMain.handle('load-permits', async () => {
  loadEnv();
  const supabaseUrl = process.env.SUPABASE_URL;
  const permitsPath = path.join(__dirname, 'data', 'permits.json');

  if (activeSession && supabaseUrl) {
    const url = `${supabaseUrl.replace(/\/$/, '')}/rest/v1/permits?select=*`;
    try {
      const res = await fetch(url, {
        method: 'GET',
        headers: getSupabaseHeaders(true),
        signal: AbortSignal.timeout(3000) // Fast 3s timeout to prevent UI lag on network delay
      });
      if (res.ok) {
        const data = await res.json();
        // Update local file cache
        const dir = path.dirname(permitsPath);
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(permitsPath, JSON.stringify(data, null, 2), 'utf8');
        return data;
      }
    } catch (err) {
      console.warn("Failed to fetch permits from Supabase, loading from local cache:", err);
    }
  }

  // Fallback to local cache
  try {
    if (fs.existsSync(permitsPath)) {
      const rawData = fs.readFileSync(permitsPath, 'utf8');
      return JSON.parse(rawData);
    }
    return [];
  } catch (error) {
    console.error("Failed to load permits.json:", error);
    return [];
  }
});

// Security helpers: safe PDF path confinement, IPC session/role checks, PNG data-URL allow-list
function resolveSafePdfPath(baseDir, fileName) {
  if (!baseDir || !fileName || typeof fileName !== 'string') return null;
  if (fileName.includes('\0') || path.isAbsolute(fileName)) return null;
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, fileName);
  const inside = resolvedTarget.startsWith(resolvedBase + path.sep);
  if (!inside || path.extname(resolvedTarget).toLowerCase() !== '.pdf') return null;
  return resolvedTarget;
}

function requireRole(allowedRoles) {
  if (!activeSession || !activeSession.user) {
    return 'Authentication required.';
  }
  const role = activeSession.profile?.role;
  if (Array.isArray(allowedRoles) && allowedRoles.length > 0 && !allowedRoles.includes(role)) {
    return 'Unauthorized role for this action.';
  }
  return null;
}

function safePngDataUrl(val) {
  if (typeof val !== 'string') return '';
  return /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(val) ? val : '';
}

function isValidUuidLike(val) {
  return typeof val === 'string' && /^[a-zA-Z0-9_-]{8,64}$/.test(val);
}

// Public project endpoint only (never hardcode service role or secret keys)
const DEFAULT_SUPABASE_URL = 'https://fmporacvrfwtipujohxl.supabase.co';

function loadEnv() {
  const envPaths = [
    path.join(__dirname, '.env'),
    path.join(__dirname, 'data', 'Cred.env')
  ];
  for (const envPath of envPaths) {
    if (fs.existsSync(envPath)) {
      const content = fs.readFileSync(envPath, 'utf8');
      content.split('\n').forEach(line => {
        const trimmed = line.trim();
        if (trimmed && !trimmed.startsWith('#') && trimmed.includes('=')) {
          const index = trimmed.indexOf('=');
          const key = trimmed.substring(0, index).trim();
          const val = trimmed.substring(index + 1).trim().replace(/^['"]|['"]$/g, '');
          process.env[key] = val;
        }
      });
      break;
    }
  }
  if (!process.env.SUPABASE_URL) {
    process.env.SUPABASE_URL = DEFAULT_SUPABASE_URL;
  }
}

// IPC Auth Handlers
ipcMain.handle('auth-sign-up', async (event, email, password, role) => {
  console.log(`[IPC] auth-sign-up called: email=${email}, role=${role}`);
  loadEnv();
  const supabaseUrl = process.env.SUPABASE_URL;
  if (!supabaseUrl) {
    console.error("[IPC] auth-sign-up failed: Supabase not configured");
    return { success: false, error: "Supabase not configured." };
  }

  const url = `${supabaseUrl.replace(/\/$/, '')}/auth/v1/signup`;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: getSupabaseHeaders(),
      body: JSON.stringify({
        email,
        password,
        data: { role }
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.msg || data.message || `Status ${res.status}`);
    console.log(`[IPC] auth-sign-up successful for ${email}`);
    return { success: true, data };
  } catch (err) {
    console.error("[IPC] auth-sign-up error:", err);
    return { success: false, error: err.message };
  }
});

ipcMain.handle('auth-sign-in', async (event, email, password) => {
  console.log(`[IPC] auth-sign-in called: email=${email}`);
  loadEnv();
  const supabaseUrl = process.env.SUPABASE_URL;
  if (!supabaseUrl) {
    console.error("[IPC] auth-sign-in failed: Supabase not configured");
    return { success: false, error: "Supabase not configured." };
  }

  const url = `${supabaseUrl.replace(/\/$/, '')}/auth/v1/token?grant_type=password`;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: getSupabaseHeaders(),
      body: JSON.stringify({ email, password })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error_description || data.msg || data.message || `Status ${res.status}`);

    console.log(`[IPC] auth-sign-in token acquired for ${email}. Fetching profile...`);

    // Fetch Profile from DB (if it exists)
    const profileUrl = `${supabaseUrl.replace(/\/$/, '')}/rest/v1/profiles?id=eq.${data.user.id}`;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY;
    const profRes = await fetch(profileUrl, {
      method: 'GET',
      headers: {
        'apikey': serviceKey,
        'Authorization': `Bearer ${serviceKey}`
      }
    });

    let profile = null;
    if (profRes.ok) {
      const profData = await profRes.json();
      if (profData && profData.length > 0) {
        profile = profData[0];
        console.log(`[IPC] Profile loaded from DB: role=${profile.role}, approved=${profile.approved}`);
      }
    }

    // Fallback profile if database triggers are missing or RLS prevents fetching
    if (!profile) {
      console.log(`[IPC] Profile not found in database. Reconstructing from metadata fallback...`);
      const metaRole = data.user.user_metadata ? data.user.user_metadata.role : 'regular';

      // Only exact bootstrap allow-list gets dev role on fallback
      const assignedRole = (email === 'admin@puta.com' || email === 'lukmanyudand@gmail.com') ? 'dev' : (metaRole === 'inspector' ? 'inspector' : 'regular');
      profile = { id: data.user.id, email: data.user.email, role: assignedRole, approved: assignedRole !== 'inspector' };
      console.log(`[IPC] Fallback profile generated: role=${assignedRole}, approved=${profile.approved}`);
    } else if (email === 'lukmanyudand@gmail.com') {
      profile.role = 'dev';
      profile.approved = true;
    }

    activeSession = {
      access_token: data.access_token,
      user: data.user,
      profile: profile
    };

    saveSession(activeSession);
    console.log(`[IPC] auth-sign-in success for ${email}!`);
    return { success: true, session: activeSession };
  } catch (err) {
    console.error("[IPC] auth-sign-in error:", err);
    return { success: false, error: err.message };
  }
});

ipcMain.handle('auth-get-session', async () => {
  console.log("[IPC] auth-get-session called");
  if (activeSession) {
    console.log("[IPC] auth-get-session: active session in-memory");
    return { success: true, session: activeSession };
  }
  const saved = loadSession();
  if (saved && saved.access_token) {
    // If the saved session already contains a valid profile, return it INSTANTLY (0ms delay)
    // so the app feels snappy and doesn't block UI waiting for network timeouts.
    if (saved.profile) {
      console.log(`[IPC] auth-get-session: instant restore from local cache for ${saved.user?.email || 'user'}`);
      activeSession = saved;
      
      // Background non-blocking profile sync (fire and forget)
      loadEnv();
      const supabaseUrl = process.env.SUPABASE_URL;
      if (supabaseUrl && saved.user?.id) {
        const profileUrl = `${supabaseUrl.replace(/\/$/, '')}/rest/v1/profiles?id=eq.${saved.user.id}`;
        const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY;
        fetch(profileUrl, {
          method: 'GET',
          headers: { 'apikey': serviceKey, 'Authorization': `Bearer ${serviceKey}` },
          signal: AbortSignal.timeout(2000)
        }).then(res => res.ok ? res.json() : null)
          .then(profData => {
            if (profData && profData.length > 0) {
              saved.profile = profData[0];
              if (saved.user.email === 'lukmanyudand@gmail.com') {
                saved.profile.role = 'dev';
                saved.profile.approved = true;
              }
              activeSession = saved;
              saveSession(activeSession);
              console.log("[IPC] Background profile sync completed.");
            }
          }).catch(() => {});
      }
      return { success: true, session: activeSession };
    }

    // Fallback only if saved session somehow has no profile yet
    console.log("[IPC] auth-get-session: generating fallback profile for saved session...");
    const metaRole = saved.user?.user_metadata ? saved.user.user_metadata.role : 'regular';
    const assignedRole = (saved.user?.email === 'admin@puta.com' || saved.user?.email === 'lukmanyudand@gmail.com') ? 'dev' : (metaRole === 'inspector' ? 'inspector' : 'regular');
    saved.profile = { id: saved.user?.id, email: saved.user?.email, role: assignedRole, approved: assignedRole !== 'inspector' };
    activeSession = saved;
    saveSession(activeSession);
    return { success: true, session: activeSession };
  }
  console.log("[IPC] auth-get-session: no active or saved session found");
  return { success: false };
});

ipcMain.handle('auth-logout', async () => {
  activeSession = null;
  clearSession();
  return { success: true };
});

ipcMain.handle('auth-get-pending', async () => {
  loadEnv();
  const supabaseUrl = process.env.SUPABASE_URL;
  if (!supabaseUrl) return { success: false, error: "Supabase not configured." };
  if (!activeSession || activeSession.profile.role !== 'dev') {
    return { success: false, error: "Unauthorized access." };
  }

  const url = `${supabaseUrl.replace(/\/$/, '')}/rest/v1/profiles?role=eq.inspector&approved=eq.false&select=*`;
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: getSupabaseHeaders(true)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || `Status ${res.status}`);
    return { success: true, list: data };
  } catch (err) {
    console.error("Get pending inspectors error:", err);
    return { success: false, error: err.message };
  }
});

ipcMain.handle('auth-approve-inspector', async (event, userId) => {
  loadEnv();
  const supabaseUrl = process.env.SUPABASE_URL;
  if (!supabaseUrl) return { success: false, error: "Supabase not configured." };
  if (!activeSession || activeSession.profile.role !== 'dev') {
    return { success: false, error: "Unauthorized access." };
  }
  if (!isValidUuidLike(userId)) {
    return { success: false, error: "Invalid user ID." };
  }

  const url = `${supabaseUrl.replace(/\/$/, '')}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}`;
  try {
    const res = await fetch(url, {
      method: 'PATCH',
      headers: getSupabaseHeaders(true),
      body: JSON.stringify({ approved: true })
    });
    if (!res.ok) {
      const data = await res.json();
      throw new Error(data.message || `Status ${res.status}`);
    }
    return { success: true };
  } catch (err) {
    console.error("Approve inspector error:", err);
    return { success: false, error: err.message };
  }
});

ipcMain.handle('auth-get-all-profiles', async () => {
  loadEnv();
  const supabaseUrl = process.env.SUPABASE_URL;
  if (!supabaseUrl) return { success: false, error: "Supabase not configured." };
  if (!activeSession || activeSession.profile?.role !== 'dev') {
    return { success: false, error: "Unauthorized access." };
  }

  const url = `${supabaseUrl.replace(/\/$/, '')}/rest/v1/profiles?select=*`;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY;
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        'apikey': serviceKey,
        'Authorization': `Bearer ${serviceKey}`
      }
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || `Status ${res.status}`);
    return { success: true, list: data };
  } catch (err) {
    console.error("Get all profiles error:", err);
    return { success: false, error: err.message };
  }
});

ipcMain.handle('auth-update-profile', async (event, userId, updates) => {
  loadEnv();
  const supabaseUrl = process.env.SUPABASE_URL;
  if (!supabaseUrl) return { success: false, error: "Supabase not configured." };
  if (!activeSession || activeSession.profile?.role !== 'dev') {
    return { success: false, error: "Unauthorized access." };
  }
  const safeUpdates = {};
  if (updates && ['regular', 'inspector', 'dev'].includes(updates.role)) {
    safeUpdates.role = updates.role;
  }
  if (updates && typeof updates.approved === 'boolean') {
    safeUpdates.approved = updates.approved;
  }
  if (Object.keys(safeUpdates).length === 0) {
    return { success: false, error: "No valid profile fields provided." };
  }

  const url = `${supabaseUrl.replace(/\/$/, '')}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}`;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY;
  try {
    const res = await fetch(url, {
      method: 'PATCH',
      headers: {
        'apikey': serviceKey,
        'Authorization': `Bearer ${serviceKey}`,
        'Content-Type': 'application/json',
        'Prefer': 'return=representation'
      },
      body: JSON.stringify(safeUpdates)
    });
    if (!res.ok) {
      const data = await res.json();
      throw new Error(data.message || `Status ${res.status}`);
    }
    return { success: true };
  } catch (err) {
    console.error("Update profile error:", err);
    return { success: false, error: err.message };
  }
});

ipcMain.handle('sys-get-diagnostics', async () => {
  loadEnv();
  const gdrive = findGDriveFolder();
  const permitsPath = path.join(__dirname, 'data', 'permits.json');
  let cacheSize = 0;
  if (fs.existsSync(permitsPath)) {
    cacheSize = fs.statSync(permitsPath).size;
  }
  return {
    success: true,
    gdrivePath: gdrive || "Not found",
    supabaseUrl: process.env.SUPABASE_URL || "Not configured",
    hasServiceKey: !!(process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY),
    cacheSize: cacheSize
  };
});

// IPC Handler to open PDF reference files
ipcMain.handle('open-pdf', async (event, fileName, year) => {
  try {
    const gdriveBase = findGDriveFolder();
    if (gdriveBase) {
      const parsedYear = parseInt(year);
      const relativePath = parsedYear >= 2024 ? path.join(String(parsedYear), String(fileName || '')) : String(fileName || '');

      let fullPath = resolveSafePdfPath(gdriveBase, relativePath);
      if (fullPath && !fs.existsSync(fullPath) && parsedYear >= 2026) {
        const legacyRootPath = resolveSafePdfPath(gdriveBase, String(fileName || ''));
        if (legacyRootPath && fs.existsSync(legacyRootPath)) fullPath = legacyRootPath;
      }
      if (fullPath && fs.existsSync(fullPath)) {
        const err = await shell.openPath(fullPath);
        if (!err) {
          return { success: true, openedLocally: true };
        }
        console.warn(`Local file open failed: ${err}, trying cloud URL...`);
      }
    }

    // Fallback: Open Cloud URL
    loadEnv();
    const supabaseUrl = process.env.SUPABASE_URL;
    if (supabaseUrl && fileName && path.extname(String(fileName)).toLowerCase() === '.pdf') {
      const safeName = path.basename(String(fileName));
      const safeYear = parseInt(year) || '';
      const sanitizedUrl = supabaseUrl.replace(/\/$/, '');
      const cloudUrl = `${sanitizedUrl}/storage/v1/object/public/permit-pdfs/${safeYear}/${encodeURIComponent(safeName)}`;
      await shell.openExternal(cloudUrl);
      return { success: true, openedLocally: false };
    }

    return {
      success: false,
      error: "PDF not found locally, and cloud storage (Supabase) is not configured."
    };
  } catch (error) {
    console.error("Error opening PDF:", error);
    return { success: false, error: error.message };
  }
});

function runPythonJson(scriptPath, args = [], opts = {}) {
  const { execFile } = require('child_process');
  return new Promise((resolve) => {
    execFile('python', [scriptPath, ...args], opts, (error, stdout, stderr) => {
      if (stderr) console.error(`[Python ${path.basename(scriptPath)}] stderr:`, stderr);
      if (error) {
        console.error(`[Python ${path.basename(scriptPath)}] error:`, error);
        resolve({ success: false, error: stderr || error.message });
        return;
      }
      try {
        const trimmed = stdout.trim();
        const lastJsonLine = trimmed.split('\n').reverse().find(l => l.trim().startsWith('{'));
        if (lastJsonLine) {
          resolve(JSON.parse(lastJsonLine));
          return;
        }
        const s = trimmed.indexOf('{');
        const e = trimmed.lastIndexOf('}');
        if (s === -1 || e === -1) throw new Error('No JSON object found in stdout');
        resolve(JSON.parse(trimmed.substring(s, e + 1)));
      } catch (err) {
        resolve({ success: false, error: 'Parser output was not valid JSON: ' + stdout.substring(0, 500) });
      }
    });
  });
}

function cleanFilenameStr(s) {
  return s.replace(/[\/*?:"<>|]/g, '_').replace(/\s+/g, ' ').trim().replace(/\.$/, '');
}

async function syncToSupabase(newPermit, localFilePath) {
  loadEnv();
  const supabaseUrl = process.env.SUPABASE_URL;
  if (!supabaseUrl) {
    console.warn("Supabase credentials not configured, skipping real-time cloud sync.");
    return;
  }

  const sanitizedUrl = supabaseUrl.replace(/\/$/, '');

  // 1. Upload Database Record
  try {
    const dbUrl = `${sanitizedUrl}/rest/v1/permits`;
    const dbResponse = await fetch(dbUrl, {
      method: 'POST',
      headers: getSupabaseHeaders(true),
      body: JSON.stringify([newPermit])
    });
    if (!dbResponse.ok) {
      const errText = await dbResponse.text();
      console.error("Database sync failed:", errText);
      throw new Error(`Database sync returned status ${dbResponse.status}: ${errText}`);
    }
    console.log("Database record synced successfully.");
  } catch (err) {
    console.error("Error syncing database record:", err);
    throw err;
  }

  // 2. Upload PDF file to Storage Bucket
  try {
    const fileBuffer = fs.readFileSync(localFilePath);
    const storagePath = `${newPermit.year}/${encodeURIComponent(newPermit.file_name)}`;
    const storageUrl = `${sanitizedUrl}/storage/v1/object/permit-pdfs/${storagePath}`;
    const storageResponse = await fetch(storageUrl, {
      method: 'POST',
      headers: {
        ...getSupabaseHeaders(true),
        'Content-Type': 'application/pdf',
        'x-upsert': 'true'
      },
      body: fileBuffer
    });
    if (!storageResponse.ok) {
      const errText = await storageResponse.text();
      console.error("Storage sync failed:", errText);
      throw new Error(`Storage upload returned status ${storageResponse.status}: ${errText}`);
    }
    console.log("PDF file uploaded to Storage successfully.");
  } catch (err) {
    console.error("Error uploading PDF to Storage:", err);
    throw err;
  }
}

// IPC Handler to save a new permit into permits.json
ipcMain.handle('save-permit', async (event, newPermit, localFilePath) => {
  const authErr = requireRole(['dev', 'inspector']);
  if (authErr) return { success: false, error: authErr };
  const permitsPath = path.join(__dirname, 'data', 'permits.json');
  try {
    // 1. Auto-generate standardized filename
    const opClean = cleanFilenameStr(newPermit.operator_name || 'Unknown');
    const locClean = cleanFilenameStr(newPermit.location || 'Unknown');
    const numClean = cleanFilenameStr((newPermit.permit_id || 'Unknown').split('/')[0]);
    const standardizedName = `${newPermit.year} - ${opClean} - ${locClean} - ${numClean}.pdf`;

    newPermit.file_name = standardizedName;

    // 2. Copy physical file locally to GDrive or fallback local folder
    const gdrive = findGDriveFolder();
    let targetPath = '';

    const relDir = Number(newPermit.year) >= 2024 ? String(newPermit.year) : '';
    if (gdrive) {
      const targetDir = path.join(gdrive, relDir);
      if (!fs.existsSync(targetDir)) fs.mkdirSync(targetDir, { recursive: true });
      targetPath = path.join(targetDir, standardizedName);
      fs.copyFileSync(localFilePath, targetPath);
      console.log(`Copied new PDF to local Google Drive: ${targetPath}`);
    } else {
      const fallbackDir = path.join(__dirname, '6. KOBU VI - PADANG');
      const targetDir = path.join(fallbackDir, relDir);
      if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
      }
      targetPath = path.join(targetDir, standardizedName);
      fs.copyFileSync(localFilePath, targetPath);
      console.log(`Copied new PDF to local fallback folder: ${targetPath}`);
    }

    // 3. Perform real-time sync with Supabase before claiming cloud sync succeeded
    let cloudSynced = false;
    let syncError = null;
    try {
      await syncToSupabase(newPermit, localFilePath);
      cloudSynced = !!process.env.SUPABASE_URL;
    } catch (syncErr) {
      syncError = syncErr.message;
      console.warn("Supabase sync failed (saved locally only):", syncError);
    }

    // 4. Update local permits.json cache
    let permits = [];
    if (fs.existsSync(permitsPath)) {
      const rawData = fs.readFileSync(permitsPath, 'utf8');
      permits = JSON.parse(rawData);
    }
    permits.push(newPermit);
    fs.writeFileSync(permitsPath, JSON.stringify(permits, null, 2), 'utf8');
    console.log("Updated local permits.json.");

    return { success: true, fileName: standardizedName, cloudSynced, syncError };
  } catch (error) {
    console.error("Failed to save new permit:", error);
    return { success: false, error: error.message };
  }
});

// Delete a permit from local permits.json and Supabase (keeps PDF archive untouched on disk/Drive)
ipcMain.handle('delete-permit', async (event, permitId) => {
  const authErr = requireRole(['dev', 'inspector']);
  if (authErr) return { success: false, error: authErr };
  const permitsPath = path.join(__dirname, 'data', 'permits.json');
  const id = String(permitId || '').trim();
  if (!id) return { success: false, error: 'Missing permit ID.' };
  try {
    let removed = false;
    if (fs.existsSync(permitsPath)) {
      const list = JSON.parse(fs.readFileSync(permitsPath, 'utf8'));
      const next = list.filter((p) => String(p.permit_id) !== id);
      removed = next.length !== list.length;
      if (removed) {
        fs.writeFileSync(permitsPath, JSON.stringify(next, null, 2), 'utf8');
      }
    }

    let cloudSynced = false;
    let syncError = null;
    const { url, key } = getSupabaseServiceConfig();
    if (url && key) {
      try {
        const res = await fetch(`${url}/rest/v1/permits?permit_id=eq.${encodeURIComponent(id)}`, {
          method: 'DELETE',
          headers: { apikey: key, Authorization: `Bearer ${key}` }
        });
        if (!res.ok) {
          syncError = await res.text();
        } else {
          cloudSynced = true;
        }
      } catch (err) {
        syncError = err.message || String(err);
      }
    }
    return { success: true, removed, cloudSynced, syncError };
  } catch (err) {
    console.error('Failed to delete permit:', err);
    return { success: false, error: err.message || String(err) };
  }
});

// Helper function to sync NOTAM to Supabase Cloud
async function syncNotamToSupabase(permit, notamFilePath) {
  loadEnv();
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY;
  if (!supabaseUrl || !serviceKey) {
    console.warn("Supabase credentials not configured, skipping NOTAM cloud sync.");
    return { synced: false, error: 'Supabase credentials not configured.' };
  }

  const sanitizedUrl = supabaseUrl.replace(/\/$/, '');
  const errors = [];

  // 1. Upload NOTAM PDF to 'notam-pdfs' storage bucket
  try {
    const fileBuffer = fs.readFileSync(notamFilePath);
    const storagePath = encodeURIComponent(permit.notam_file);
    const storageUrl = `${sanitizedUrl}/storage/v1/object/notam-pdfs/${storagePath}`;
    const uploadRes = await fetch(storageUrl, {
      method: 'POST',
      headers: {
        'apikey': serviceKey,
        'Authorization': `Bearer ${serviceKey}`,
        'Content-Type': 'application/pdf',
        'x-upsert': 'true'
      },
      body: fileBuffer
    });
    if (!uploadRes.ok) {
      const msg = await uploadRes.text();
      console.warn("NOTAM Storage upload warning:", msg);
      errors.push(`Storage: ${msg}`);
    } else {
      console.log(`Uploaded NOTAM ${permit.notam_file} to Supabase notam-pdfs storage bucket.`);
    }
  } catch (err) {
    console.warn("Failed to upload NOTAM to Storage:", err.message);
    errors.push(`Storage: ${err.message}`);
  }

  // 2. Update Database Record in 'permits' table
  try {
    const dbUrl = `${sanitizedUrl}/rest/v1/permits?permit_id=eq.${encodeURIComponent(permit.permit_id)}`;
    const updateBody = {
      notam_file: permit.notam_file,
      notam_reference: permit.notam_reference,
      coordinates: permit.coordinates,
      max_altitude_ft: permit.max_altitude_ft,
      altitude_ceiling_note: permit.altitude_ceiling_note
    };
    const patchRes = await fetch(dbUrl, {
      method: 'PATCH',
      headers: {
        'apikey': serviceKey,
        'Authorization': `Bearer ${serviceKey}`,
        'Content-Type': 'application/json',
        'Prefer': 'return=minimal'
      },
      body: JSON.stringify(updateBody)
    });
    if (!patchRes.ok) {
      const msg = await patchRes.text();
      console.warn("Permit NOTAM PATCH warning:", msg);
      errors.push(`DB: ${msg}`);
    } else {
      console.log(`Updated permit ${permit.permit_id} in Supabase with NOTAM metadata.`);
    }
  } catch (err) {
    console.warn("Failed to update permit in Supabase:", err.message);
    errors.push(`DB: ${err.message}`);
  }

  return errors.length ? { synced: false, error: errors.join(' | ') } : { synced: true };
}

// IPC Handler to attach a NOTAM PDF to an existing permit
ipcMain.handle('attach-notam', async (event, permitId, localFilePath) => {
  const authErr = requireRole(['dev', 'inspector']);
  if (authErr) return { success: false, error: authErr };
  try {
    const permitsPath = path.join(__dirname, 'data', 'permits.json');
    if (!fs.existsSync(permitsPath)) {
      throw new Error("permits.json does not exist.");
    }
    const permits = JSON.parse(fs.readFileSync(permitsPath, 'utf8'));
    const permitIndex = permits.findIndex(p => p.permit_id === permitId);
    if (permitIndex === -1) {
      throw new Error(`Permit with ID ${permitId} not found.`);
    }

    // 1. Parse NOTAM to extract real coordinates, NOTAM ID & altitude ceiling
    const pythonScript = path.join(__dirname, 'convert_to_kml.py');
    const parsedRaw = await runPythonJson(pythonScript, [localFilePath]);
    const parsedData = parsedRaw && parsedRaw.success ? parsedRaw : null;

    // 2. Standardized File Naming: e.g. "B0598_26 NOTAMN - PT Timah Tbk - 0015.pdf"
    const permit = permits[permitIndex];
    const rawNotamCode = (parsedData && parsedData.permit_id) ? parsedData.permit_id : 'NOTAM';
    const notamCodeClean = cleanFilenameStr(rawNotamCode);
    const opClean = cleanFilenameStr(permit.operator_name || 'Operator');
    const numClean = cleanFilenameStr((permit.permit_id || 'Unknown').split('/')[0]);
    const standardizedNotamName = `${notamCodeClean} - ${opClean} - ${numClean}.pdf`;

    // 3. Save copy to project Notam directory with standardized name
    const notamDir = path.join(__dirname, 'Notam');
    if (!fs.existsSync(notamDir)) {
      fs.mkdirSync(notamDir, { recursive: true });
    }
    const destPath = path.join(notamDir, standardizedNotamName);
    fs.copyFileSync(localFilePath, destPath);

    // 4. Update permit fields and multi-NOTAM record
    permit.notam_file = standardizedNotamName;
    const notamId = (parsedData && parsedData.permit_id) ? parsedData.permit_id : rawNotamCode;
    
    if (parsedData && parsedData.success) {
      permit.notam_reference = notamId;
      if (parsedData.coordinates && parsedData.coordinates.length > 0) {
        // If permit has location Belitung or Bangka, pick the matching area if multi-area
        if (parsedData.areas && parsedData.areas.length > 1) {
          const locLower = (permit.location || '').toLowerCase();
          let matchedArea = parsedData.areas.find(a => locLower.includes(a.name.toLowerCase().replace(' area', '')));
          if (matchedArea) {
            permit.coordinates = matchedArea.coordinates;
          } else {
            permit.coordinates = parsedData.areas[0].coordinates;
          }
        } else {
          permit.coordinates = parsedData.coordinates;
        }
      }
      if (parsedData.max_altitude_ft) {
        permit.max_altitude_ft = parsedData.max_altitude_ft;
      }
      if (parsedData.upper_limit) {
        permit.altitude_ceiling_note = parsedData.upper_limit;
      }
    } else {
      permit.notam_reference = notamCodeClean;
    }

    // Append to multi-NOTAM list if not already recorded
    if (!permit.notams) {
      permit.notams = [];
    }
    const existingIndex = permit.notams.findIndex(n => n.notam_number === permit.notam_reference || n.file_name === standardizedNotamName);
    const notamStartDate = parsedData?.date_start || permit.date_start || '';
    const notamEndDate = parsedData?.date_end || permit.date_end || '';
    
    // Determine status based on current date
    const todayStr = new Date().toLocaleDateString('en-CA');
    const isPast = notamEndDate && notamEndDate < todayStr;
    const notamStatus = isPast ? 'EXPIRED' : 'ACTIVE';

    const newNotamEntry = {
      notam_number: permit.notam_reference,
      file_name: standardizedNotamName,
      date_start: notamStartDate,
      date_end: notamEndDate,
      ceiling_ft: permit.max_altitude_ft || 1000,
      datum: (permit.altitude_ceiling_note || '').toUpperCase().includes('AMSL') ? 'AMSL' : 'AGL',
      status: notamStatus
    };

    // Mark previous notams as expired if they don't match this one
    permit.notams.forEach(n => {
      if (n.notam_number !== permit.notam_reference && n.file_name !== standardizedNotamName) {
        n.status = 'EXPIRED';
      }
    });

    if (existingIndex >= 0) {
      permit.notams[existingIndex] = { ...permit.notams[existingIndex], ...newNotamEntry };
    } else {
      permit.notams.push(newNotamEntry);
    }

    permits[permitIndex] = permit;
    fs.writeFileSync(permitsPath, JSON.stringify(permits, null, 2), 'utf8');

    // 4. Automatic Cloud Sync to Supabase (Database & notam-pdfs Storage Bucket)
    const syncResult = await syncNotamToSupabase(permit, destPath);

    return {
      success: true,
      notam_file: permit.notam_file,
      notam_reference: permit.notam_reference,
      coordinates_count: permit.coordinates ? permit.coordinates.length : 0,
      max_altitude_ft: permit.max_altitude_ft,
      cloudSynced: syncResult.synced,
      syncError: syncResult.error || null
    };
  } catch (error) {
    console.error("Failed to attach NOTAM:", error);
    return { success: false, error: error.message };
  }
});


// Haversine distance in kilometers
function getHaversineDistKm(lat1, lon1, lat2, lon2) {
  const R = 6371; // Radius of the Earth in km
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}


const LOCATION_COORDS_MAP = {
  "ogan komering ilir": [-3.30, 104.80],
  "palembang": [-2.99, 104.76],
  "jambi": [-1.61, 103.61],
  "bungo": [-1.50, 102.10],
  "belitung": [-2.73, 107.82],
  "belitung timur": [-2.88, 108.15],
  "bangka": [-2.10, 106.10],
  "muara enim": [-3.65, 103.77],
  "tanjung enim": [-3.75, 103.80],
  "swp": [-2.80, 108.05],
  "bulian jaya": [-1.65, 103.25],
  "sumatera selatan": [-3.20, 104.20],
  "padang": [-0.94, 100.35],
  "kota padang": [-0.94, 100.35],
  "kayu agung": [-3.39, 104.83],
  "surveillance sinarmas": [-2.50, 104.00],
  "musi hutan persada": [-3.58, 103.95],
  "candi muaro jambi": [-1.477, 103.67],
  "sengeti": [-1.40, 103.60],
  "merlung": [-1.26, 103.04],
  "pesisir selatan": [-1.35, 100.57],
  "mukomuko": [-2.58, 101.12],
  "air manjunto": [-2.54, 101.14],
  "pangkal pinang": [-2.13, 106.11]
};

function getFallbackPermitCentroid(locStr) {
  if (!locStr) return null;
  const normalized = locStr.toLowerCase().trim();
  for (const [key, coords] of Object.entries(LOCATION_COORDS_MAP)) {
    if (normalized.includes(key)) {
      return coords;
    }
  }
  return null;
}

// Check polygon bounding box overlap or proximity
function getPolygonCentroid(coords) {
  if (!coords || coords.length === 0) return null;
  let sumLat = 0, sumLon = 0;
  coords.forEach(pt => {
    sumLat += Number(pt[0]);
    sumLon += Number(pt[1]);
  });
  return [sumLat / coords.length, sumLon / coords.length];
}


// =========================================================================
// UNIVERSAL AUTO-MATCH NOTAM INGESTION
// =========================================================================
ipcMain.handle('auto-ingest-notam', async (event, localFilePath) => {
  const authErr = requireRole(['dev', 'inspector']);
  if (authErr) return { success: false, error: authErr };
  try {
    const permitsPath = path.join(__dirname, 'data', 'permits.json');
    if (!fs.existsSync(permitsPath)) {
      throw new Error("permits.json does not exist.");
    }
    const permits = JSON.parse(fs.readFileSync(permitsPath, 'utf8'));

    // 1. Parse NOTAM PDF using convert_to_kml.py
    const pythonScript = path.join(__dirname, 'convert_to_kml.py');
    const parsedData = await runPythonJson(pythonScript, [localFilePath]);

    if (!parsedData || !parsedData.success) {
      throw new Error("Unable to parse NOTAM document. Please ensure it is a valid AirNav NOTAM PDF.");
    }

    const notamId = parsedData.permit_id || 'NOTAM';
    const notamClean = cleanFilenameStr(notamId);
    const notamStartDate = parsedData.date_start || '';
    const notamEndDate = parsedData.date_end || '';
    const notamAreas = parsedData.areas || [];
    const notamCeiling = parsedData.max_altitude_ft || 1000;
    const notamCeilingNote = parsedData.upper_limit || `${notamCeiling}FT AMSL`;

    // 2. Multi-Tier Matching Engine
    // For each permit, calculate a match score (0 - 100)
    const matches = [];

    permits.forEach((permit, pIdx) => {
      let score = 0;
      let reasons = [];
      let matchedAreaObj = null;

      const pOp = (permit.operator_name || '').toLowerCase();
      const pLoc = (permit.location || '').toLowerCase();
      const pId = (permit.permit_id || '').toLowerCase();
      const pNum = pId.split('/')[0].trim();

      // Check against areas in NOTAM
      for (const area of notamAreas) {
        const aName = (area.name || '').toLowerCase();
        
        // Match Area name in permit location (e.g. 'BANGKA', 'BELITUNG', 'PADANG')
        if (aName && (pLoc.includes(aName) || aName.includes(pLoc) || pLoc.includes(aName.replace(' area', '')))) {
          score += 45;
          reasons.push(`Area name match (${area.name})`);
          matchedAreaObj = area;
          break;
        }

        // Spatial centroid proximity
        const notamCentroid = getPolygonCentroid(area.coordinates);
        let permitCentroid = getPolygonCentroid(permit.coordinates);
        if (!permitCentroid && permit.coordinates && permit.coordinates.length > 0) {
          permitCentroid = [permit.coordinates[0][0], permit.coordinates[0][1]];
        }
        if (!permitCentroid) {
          permitCentroid = getFallbackPermitCentroid(permit.location);
        }

        if (notamCentroid && permitCentroid) {
          const distKm = getHaversineDistKm(notamCentroid[0], notamCentroid[1], permitCentroid[0], permitCentroid[1]);
          if (distKm < 15) {
            score += 55;
            reasons.push(`Spatial proximity (${distKm.toFixed(1)} km)`);
            matchedAreaObj = area;
            break;
          } else if (distKm < 50) {
            score += 35;
            reasons.push(`Regional proximity (${distKm.toFixed(1)} km)`);
            matchedAreaObj = area;
            break;
          }
        }
      }

      // If no area matched specifically but there are coordinates
      if (!matchedAreaObj && notamAreas.length > 0) {
        matchedAreaObj = notamAreas[0];
      }

      // Check text or operator match & known concession areas
      if (pOp && (pOp.includes('timah') && (notamId.includes('B0959') || notamId.includes('B0598')))) {
        score += 40;
        reasons.push('Operator matched known series');
      } else if (pOp && (pOp.includes('indo maju') && (notamId.includes('A2847') || notamId.includes('A2827')))) {
        score += 40;
        reasons.push('Operator matched known series');
      } else if (pOp && (pOp.includes('musi') || pOp.includes('hutan persada'))) {
        // MHP PBPH concessions in South Sumatra include Benakat and Subanjeriji
        for (const area of notamAreas) {
          const aName = (area.name || '').toLowerCase();
          if (aName.includes('benakat') || aName.includes('suban') || aName.includes('jeriji')) {
            score += 65;
            reasons.push(`Matched MHP PBPH concession area: ${area.name}`);
            matchedAreaObj = area;
            break;
          }
        }
      }

      // Check permit number mention (e.g. 0015, 0016, 307)
      if (pNum && pNum.length >= 3 && notamId.toLowerCase().includes(pNum)) {
        score += 30;
        reasons.push(`Permit #${pNum} found`);
      }

      // Check date window compatibility
      if (notamStartDate && permit.date_start && permit.date_end) {
        // High confidence match: Exact date_end alignment
        if (notamEndDate && permit.date_end && notamEndDate === permit.date_end) {
          score += 45;
          reasons.push(`Exact end-date match (${notamEndDate})`);
        } else if (notamStartDate >= permit.date_start && notamStartDate <= permit.date_end) {
          score += 20;
          reasons.push('Dates overlap permit validity');
        } else if (notamEndDate >= permit.date_start && notamEndDate <= permit.date_end) {
          score += 20;
          reasons.push('Dates overlap permit validity');
        }
      }

      // Year filter bonus / penalty
      const notamYear = notamStartDate ? parseInt(notamStartDate.split('-')[0], 10) : 2026;
      if (permit.year && permit.year === notamYear) {
        score += 20;
        reasons.push(`Permit year matches NOTAM year (${permit.year})`);
      } else if (permit.year && permit.year !== notamYear) {
        score -= 30; // Deprioritize expired previous year permits
      }

      if (score >= 50) {
        matches.push({
          permitIndex: pIdx,
          permitId: permit.permit_id,
          operator: permit.operator_name,
          location: permit.location,
          year: permit.year,
          score,
          reasons,
          matchedArea: matchedAreaObj
        });
      }
    });

    if (matches.length === 0) {
      // Build candidate list sorted by calculated score so the closest permits are on top!
      const scoredCandidates = permits.map((p, idx) => {
        let pScore = 0;
        const pOp = (p.operator_name || '').toLowerCase();
        const pLoc = (p.location || '').toLowerCase();
        const notamYear = notamStartDate ? parseInt(notamStartDate.split('-')[0], 10) : 2026;

        if (p.year === notamYear) pScore += 15;
        if (notamEndDate && p.date_end && notamEndDate === p.date_end) pScore += 35;
        if (notamStartDate && p.date_start && notamStartDate >= p.date_start && notamStartDate <= p.date_end) pScore += 15;
        
        return {
          permit_id: p.permit_id,
          operator_name: p.operator_name,
          location: p.location,
          year: p.year,
          score: pScore
        };
      })
      .sort((a, b) => b.score - a.score);

      return {
        success: false,
        isAmbiguous: true,
        notam_id: notamId,
        notam_file_path: localFilePath,
        candidates: scoredCandidates,
        error: `Could not automatically determine permit for NOTAM ${notamId}. Coordinates and operator did not match any active permit.`
      };
    }

    // 3. Attach NOTAM to all matching permits (supports multi-permit NOTAM like B0959 for Bangka & Belitung)
    const notamDir = path.join(__dirname, 'Notam');
    if (!fs.existsSync(notamDir)) {
      fs.mkdirSync(notamDir, { recursive: true });
    }

    const updatedPermits = [];
    const syncPromises = [];
    const todayStr = new Date().toLocaleDateString('en-CA');
    const isPast = notamEndDate && notamEndDate < todayStr;
    const notamStatus = isPast ? 'EXPIRED' : 'ACTIVE';

    for (const match of matches) {
      const permit = permits[match.permitIndex];
      const opClean = cleanFilenameStr(permit.operator_name || 'Operator');
      const numClean = cleanFilenameStr((permit.permit_id || 'Unknown').split('/')[0]);
      const standardizedNotamName = `${notamClean} - ${opClean} - ${numClean}.pdf`;
      const destPath = path.join(notamDir, standardizedNotamName);
      
      try {
        fs.copyFileSync(localFilePath, destPath);
      } catch (err) {
        console.warn("Could not copy NOTAM file:", err.message);
      }

      permit.notam_file = standardizedNotamName;
      permit.notam_reference = notamId;
      // If NOTAM has multiple areas and all belong to this permit, store as MultiPolygon [ring1, ring2]
      if (notamAreas.length > 1 && matches.length === 1) {
        // Single permit owns all NOTAM areas (e.g. AREA 1 + AREA 2 in B0731 for PT Bukit Asam)
        permit.coordinates = notamAreas.map(a => a.coordinates).filter(c => c && c.length >= 3);
      } else if (match.matchedArea && match.matchedArea.coordinates && match.matchedArea.coordinates.length > 0) {
        permit.coordinates = match.matchedArea.coordinates;
      }
      if (notamCeiling) {
        permit.max_altitude_ft = notamCeiling;
      }
      if (notamCeilingNote) {
        permit.altitude_ceiling_note = notamCeilingNote;
      }

      if (!permit.notams) {
        permit.notams = [];
      }

      const existingIndex = permit.notams.findIndex(n => n.notam_number === notamId || n.file_name === standardizedNotamName);
      const newNotamEntry = {
        notam_number: notamId,
        file_name: standardizedNotamName,
        date_start: notamStartDate || permit.date_start || '',
        date_end: notamEndDate || permit.date_end || '',
        ceiling_ft: notamCeiling,
        datum: notamCeilingNote.toUpperCase().includes('AMSL') ? 'AMSL' : 'AGL',
        area_name: match.matchedArea ? match.matchedArea.name : '',
        status: notamStatus
      };

      // Mark other notams expired if they don't match
      permit.notams.forEach(n => {
        if (n.notam_number !== notamId && n.file_name !== standardizedNotamName) {
          n.status = 'EXPIRED';
        }
      });

      if (existingIndex >= 0) {
        permit.notams[existingIndex] = { ...permit.notams[existingIndex], ...newNotamEntry };
      } else {
        permit.notams.push(newNotamEntry);
      }

      permits[match.permitIndex] = permit;
      updatedPermits.push({
        permit_id: permit.permit_id,
        operator: permit.operator_name,
        location: permit.location,
        area: match.matchedArea ? match.matchedArea.name : 'Primary Area',
        vertices: permit.coordinates ? permit.coordinates.length : 0
      });

      // Track cloud sync status instead of swallowing errors
      syncPromises.push(syncNotamToSupabase(permit, destPath));
    }

    fs.writeFileSync(permitsPath, JSON.stringify(permits, null, 2), 'utf8');
    const syncResults = await Promise.all(syncPromises);
    const syncErrors = syncResults.filter(r => !r.synced).map(r => r.error);

    return {
      success: true,
      notam_reference: notamId,
      updated_count: updatedPermits.length,
      updated_permits: updatedPermits,
      cloudSynced: syncErrors.length === 0,
      syncError: syncErrors.length ? syncErrors.join(' | ') : null
    };

  } catch (err) {
    console.error("auto-ingest-notam error:", err);
    return { success: false, error: err.message };
  }
});

// IPC Handler to open attached NOTAM file
ipcMain.handle('open-notam', async (event, notamFile) => {
  try {
    const notamBase = path.join(__dirname, 'Notam');
    const notamPath = resolveSafePdfPath(notamBase, String(notamFile || ''));
    if (notamPath && fs.existsSync(notamPath)) {
      const err = await shell.openPath(notamPath);
      if (!err) return { success: true, openedLocally: true };
    }

    // Cloud fallback from Supabase Storage
    loadEnv();
    const supabaseUrl = process.env.SUPABASE_URL;
    if (supabaseUrl && notamFile && path.extname(String(notamFile)).toLowerCase() === '.pdf') {
      const safeName = path.basename(String(notamFile));
      const sanitizedUrl = supabaseUrl.replace(/\/$/, '');
      const cloudUrl = `${sanitizedUrl}/storage/v1/object/public/notam-pdfs/${encodeURIComponent(safeName)}`;
      await shell.openExternal(cloudUrl);
      return { success: true, openedLocally: false };
    }

    return { success: false, error: "NOTAM file not found locally or in cloud." };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

// IPC Handler to convert PDF/Image to KML
ipcMain.handle('convert-to-kml', async (event, filePath) => {
  return runPythonJson(path.join(__dirname, 'convert_to_kml.py'), [filePath]);
});

ipcMain.handle('parse-permit-pdf', async (event, filePath) => {
  return runPythonJson(path.join(__dirname, 'extract_permit_pdf.py'), [filePath]);
});

// Shared flight sortie sync (Supabase JSON summary + optional Google Drive raw file URL)
function getSupabaseServiceConfig() {
  loadEnv();
  const url = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || '';
  return { url, key };
}

function downsampleArray(arr, maxPoints = 600) {
  if (!Array.isArray(arr) || arr.length <= maxPoints) return arr;
  const step = Math.ceil(arr.length / maxPoints);
  const out = [];
  for (let i = 0; i < arr.length; i += step) out.push(arr[i]);
  if (out[out.length - 1] !== arr[arr.length - 1]) out.push(arr[arr.length - 1]);
  return out;
}

function compactSortieForCloud(sortie) {
  const copy = { ...sortie };
  delete copy.filePath; // machine-local path never useful on another PC
  if (Array.isArray(copy.track)) copy.track = downsampleArray(copy.track, 600);
  if (Array.isArray(copy.points)) copy.points = downsampleArray(copy.points, 600);
  if (copy.studioData && typeof copy.studioData === 'object') {
    const sd = { ...copy.studioData };
    if (Array.isArray(sd.track)) sd.track = downsampleArray(sd.track, 600);
    if (Array.isArray(sd.telemetry)) sd.telemetry = downsampleArray(sd.telemetry, 600);
    copy.studioData = sd;
  }
  return copy;
}

ipcMain.handle('sorties-load-all', async () => {
  const authErr = requireRole(['dev', 'inspector', 'regular']);
  if (authErr) return { success: false, error: authErr, sorties: {} };
  const { url, key } = getSupabaseServiceConfig();
  if (!url || !key) return { success: false, offline: true, sorties: {} };
  try {
    const res = await fetch(`${url}/rest/v1/flight_sorties?select=id,permit_id,sortie_name,raw_file_url,payload&order=created_at.asc`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` }
    });
    if (!res.ok) {
      const msg = await res.text();
      return { success: false, error: msg, sorties: {} };
    }
    const rows = await res.json();
    const grouped = {};
    for (const row of rows) {
      if (!row.permit_id || !row.payload) continue;
      const item = { ...row.payload, id: row.id, raw_file_url: row.raw_file_url || row.payload.raw_file_url || '' };
      if (!grouped[row.permit_id]) grouped[row.permit_id] = [];
      grouped[row.permit_id].push(item);
    }
    return { success: true, sorties: grouped };
  } catch (err) {
    return { success: false, error: err.message || String(err), sorties: {} };
  }
});

ipcMain.handle('sorties-save', async (event, permitId, sortie) => {
  const authErr = requireRole(['dev', 'inspector']);
  if (authErr) return { success: false, error: authErr };
  const { url, key } = getSupabaseServiceConfig();
  if (!url || !key) return { success: false, offline: true };
  try {
    const compact = compactSortieForCloud(sortie);
    const body = {
      id: String(sortie.id),
      permit_id: String(permitId),
      sortie_name: sortie.sortie_name || null,
      raw_file_url: sortie.raw_file_url || null,
      payload: compact
    };
    const res = await fetch(`${url}/rest/v1/flight_sorties?on_conflict=id`, {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal'
      },
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      const msg = await res.text();
      return { success: false, error: msg };
    }
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message || String(err) };
  }
});

ipcMain.handle('sorties-delete', async (event, sortieId) => {
  const authErr = requireRole(['dev', 'inspector']);
  if (authErr) return { success: false, error: authErr };
  const { url, key } = getSupabaseServiceConfig();
  if (!url || !key) return { success: false, offline: true };
  try {
    const res = await fetch(`${url}/rest/v1/flight_sorties?id=eq.${encodeURIComponent(String(sortieId))}`, {
      method: 'DELETE',
      headers: { apikey: key, Authorization: `Bearer ${key}` }
    });
    if (!res.ok) return { success: false, error: await res.text() };
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message || String(err) };
  }
});

ipcMain.handle('sorties-update-raw-url', async (event, sortieId, rawFileUrl) => {
  const authErr = requireRole(['dev', 'inspector']);
  if (authErr) return { success: false, error: authErr };
  if (rawFileUrl && !/^https?:\/\//i.test(String(rawFileUrl).trim())) {
    return { success: false, error: 'Only http:// and https:// URLs are allowed.' };
  }
  const { url, key } = getSupabaseServiceConfig();
  if (!url || !key) return { success: false, offline: true };
  try {
    const res = await fetch(`${url}/rest/v1/flight_sorties?id=eq.${encodeURIComponent(String(sortieId))}`, {
      method: 'PATCH',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal'
      },
      body: JSON.stringify({ raw_file_url: rawFileUrl || null })
    });
    if (!res.ok) return { success: false, error: await res.text() };
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message || String(err) };
  }
});

ipcMain.handle('open-external-url', async (event, targetUrl) => {
  if (!targetUrl || !/^https?:\/\//i.test(String(targetUrl).trim())) {
    return { success: false, error: 'Only http:// and https:// URLs are allowed.' };
  }
  await shell.openExternal(String(targetUrl).trim());
  return { success: true };
});

// Modern Registry Report Exports: PDF (native printToPDF), Word (.docx), Excel (.xlsx)
function escapeReportHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildPdfReportHtml(rows, summary) {
  const generated = escapeReportHtml(summary.generated_at || new Date().toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' }));
  const bodyRows = rows.map((r, i) => {
    const status = String(r.status || 'EXPIRED').toUpperCase();
    const badgeCls = status === 'ACTIVE' ? 'st-active' : (status === 'PENDING' ? 'st-pending' : 'st-expired');
    const altTxt = (r.max_altitude_ft !== null && r.max_altitude_ft !== undefined && r.max_altitude_ft !== '' && r.max_altitude_ft !== 'No data')
      ? `${escapeReportHtml(r.max_altitude_ft)} ft`
      : '<span class="muted">No data</span>';
    return `
      <tr>
        <td class="num">${i + 1}</td>
        <td class="mono bold">${escapeReportHtml(r.permit_id || '-')}</td>
        <td class="bold">${escapeReportHtml(r.operator_name || '-')}</td>
        <td>${escapeReportHtml(r.location || '-')}</td>
        <td>${escapeReportHtml(r.province || '-')}</td>
        <td class="num nowrap">${escapeReportHtml(r.date_start || '-')}<br><span class="muted">s/d ${escapeReportHtml(r.date_end || '-')}</span></td>
        <td class="num nowrap">${altTxt}</td>
        <td class="center"><span class="badge ${badgeCls}">${escapeReportHtml(status)}</span></td>
        <td class="center">${r.has_polygon ? 'Ya' : 'Tidak'}</td>
        <td class="small"><div><strong>P:</strong> ${escapeReportHtml(r.pilots || '-')}</div><div><strong>R:</strong> ${escapeReportHtml(r.puta_registry || '-')}</div></td>
      </tr>`;
  }).join('');

  return `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="UTF-8">
<style>
  @page { size: A4 landscape; margin: 12mm; }
  * { box-sizing: border-box; }
  body { font-family: "Segoe UI", Arial, sans-serif; color: #0f172a; margin: 0; font-size: 8.5pt; }
  .banner { display: flex; background: #0f172a; color: #fff; margin-bottom: 10px; border: 2px solid #0f172a; }
  .banner-l { flex: 1; padding: 12px 16px; }
  .banner-r { width: 220px; background: #2554d9; padding: 12px 16px; text-align: right; display: flex; flex-direction: column; justify-content: center; }
  .kicker { font-size: 6.8pt; letter-spacing: 0.08em; color: #94a3b8; font-weight: 700; text-transform: uppercase; }
  .title { font-size: 13pt; font-weight: 800; margin: 2px 0; }
  .sub { font-size: 8pt; color: #e2e8f0; }
  .date-lbl { font-size: 6.5pt; letter-spacing: 0.08em; color: #dbeafe; font-weight: 700; }
  .date-val { font-size: 9pt; font-weight: 800; margin-top: 2px; }
  .kpis { display: grid; grid-template-columns: repeat(5, 1fr); border: 2px solid #0f172a; margin-bottom: 12px; background: #f8fafc; }
  .kpi { padding: 7px 10px; border-right: 1px solid #cbd5e1; }
  .kpi:last-child { border-right: none; }
  .kpi-lbl { font-size: 6.5pt; font-weight: 700; color: #64748b; text-transform: uppercase; }
  .kpi-val { font-size: 13pt; font-weight: 800; margin-top: 1px; }
  table { width: 100%; border-collapse: collapse; }
  thead { display: table-header-group; }
  tr { page-break-inside: avoid; }
  th { background: #0f172a; color: #fff; font-size: 7pt; text-transform: uppercase; letter-spacing: 0.03em; padding: 6px 5px; text-align: left; }
  td { padding: 5px; border-bottom: 1px solid #cbd5e1; vertical-align: top; font-size: 7pt; line-height: 1.25; }
  tbody tr:nth-child(even) { background: #f8fafc; }
  .mono { font-family: Consolas, monospace; font-size: 6.5pt; }
  .bold { font-weight: 700; }
  .num { font-variant-numeric: tabular-nums; }
  .nowrap { white-space: nowrap; }
  .center { text-align: center; }
  .small { font-size: 6.4pt; }
  .muted { color: #64748b; }
  .badge { display: inline-block; padding: 2px 5px; font-size: 6.2pt; font-weight: 800; }
  .st-active { background: #dcfce7; color: #166534; }
  .st-pending { background: #fef3c7; color: #92400e; }
  .st-expired { background: #e2e8f0; color: #334155; }
  .footer { margin-top: 8px; font-size: 6.5pt; color: #64748b; text-align: right; }
</style>
</head>
<body>
  <div class="banner">
    <div class="banner-l">
      <div class="kicker">Kementerian Perhubungan / Ditjen Perhubungan Udara</div>
      <div class="title">LAPORAN REKAPITULASI PERIZINAN OPERASI PUTA</div>
      <div class="sub">Kantor Otoritas Bandar Udara Wilayah VI - Padang</div>
    </div>
    <div class="banner-r">
      <div class="date-lbl">TANGGAL CETAK</div>
      <div class="date-val">${generated}</div>
    </div>
  </div>
  <div class="kpis">
    <div class="kpi"><div class="kpi-lbl">Total Izin</div><div class="kpi-val">${summary.total ?? rows.length}</div></div>
    <div class="kpi"><div class="kpi-lbl">Aktif</div><div class="kpi-val" style="color:#166534">${summary.active ?? 0}</div></div>
    <div class="kpi"><div class="kpi-lbl">Pending</div><div class="kpi-val" style="color:#92400e">${summary.pending ?? 0}</div></div>
    <div class="kpi"><div class="kpi-lbl">Selesai</div><div class="kpi-val" style="color:#475569">${summary.expired ?? 0}</div></div>
    <div class="kpi"><div class="kpi-lbl">Poligon Resmi</div><div class="kpi-val" style="color:#2554d9">${summary.with_polygon ?? 0}</div></div>
  </div>
  <table>
    <thead>
      <tr>
        <th style="width:24px">No</th>
        <th style="width:128px">No. Izin (Permit ID)</th>
        <th style="width:118px">Operator</th>
        <th style="width:102px">Lokasi</th>
        <th style="width:74px">Provinsi</th>
        <th style="width:76px">Periode</th>
        <th style="width:48px">Ceiling</th>
        <th style="width:52px" class="center">Status</th>
        <th style="width:40px" class="center">Poligon</th>
        <th>Pilot / Registrasi PUTA</th>
      </tr>
    </thead>
    <tbody>${bodyRows}</tbody>
  </table>
  <div class="footer">PUTA-Monitor • OBU Wilayah VI Padang</div>
</body>
</html>`;
}

ipcMain.handle('export-registry-report', async (event, format, rows, summary) => {
  const fmt = String(format || '').toLowerCase();
  if (!['pdf', 'docx', 'xlsx'].includes(fmt)) {
    return { success: false, error: `Unsupported format: ${fmt}` };
  }
  const now = new Date();
  const dateTag = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const prefix = (summary && summary.prefix) ? String(summary.prefix).replace(/[^a-zA-Z0-9_-]/g, '_') : 'Data_Perizinan_PUTA_OBU_VI';
  const filters = {
    pdf: [{ name: 'PDF Report', extensions: ['pdf'] }],
    docx: [{ name: 'Word Document', extensions: ['docx'] }],
    xlsx: [{ name: 'Excel Workbook', extensions: ['xlsx'] }]
  };
  const { canceled, filePath } = await dialog.showSaveDialog({
    title: `Export PUTA Report (${fmt.toUpperCase()})`,
    defaultPath: `${prefix}_${dateTag}.${fmt}`,
    filters: filters[fmt]
  });
  if (canceled || !filePath) return { canceled: true };

  if (fmt === 'pdf') {
    let win = null;
    try {
      const html = buildPdfReportHtml(rows || [], summary || {});
      win = new BrowserWindow({ show: false, webPreferences: { offscreen: false, nodeIntegration: false, contextIsolation: true } });
      await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
      const pdfBuf = await win.webContents.printToPDF({ landscape: true, pageSize: 'A4', printBackground: true });
      fs.writeFileSync(filePath, pdfBuf);
      return { success: true, filePath };
    } catch (err) {
      return { success: false, error: err.message || String(err) };
    } finally {
      if (win && !win.isDestroyed()) win.close();
    }
  }

  // DOCX / XLSX via Python helper (python-docx / openpyxl)
  const os = require('os');
  const tmpJson = path.join(os.tmpdir(), `puta_export_${Date.now()}.json`);
  try {
    fs.writeFileSync(tmpJson, JSON.stringify({ rows: rows || [], summary: summary || {} }), 'utf8');
    const res = await runPythonJson(path.join(__dirname, 'export_reports.py'), [fmt, tmpJson, filePath], { timeout: 60000 });
    return res;
  } catch (err) {
    return { success: false, error: err.message || String(err) };
  } finally {
    try { if (fs.existsSync(tmpJson)) fs.unlinkSync(tmpJson); } catch (_) {}
  }
});

function buildAnalyticsPdfHtml(payload) {
  const s = payload.summary || {};
  const monthly = payload.monthly || [];
  const yearly = payload.yearly || [];
  const charts = payload.charts || {};
  const generated = escapeReportHtml(s.generated_at || '');
  const selYr = escapeReportHtml(s.selected_year || '2026');

  const yearlyRows = yearly.map((y) => `
    <tr>
      <td class="bold">Tahun ${escapeReportHtml(y.year)}</td>
      <td class="num bold">${y.total} Dokumen</td>
      <td class="num">${y.active}</td>
      <td class="num">${y.expired}</td>
      <td class="num">${y.with_polygon} (${y.polygon_pct}%)</td>
      <td class="num">${y.high_alt}</td>
      <td class="num">${y.pilots} Personel</td>
    </tr>`).join('');

  const monthlyRows = monthly.map((m) => `
    <tr>
      <td class="bold">${escapeReportHtml(m.month)}</td>
      <td class="num">${m.total}</td>
      <td class="num">${m.with_polygon}</td>
      <td class="num">${m.pct}%</td>
    </tr>`).join('');

  return `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="UTF-8">
<style>
  @page { size: A4 landscape; margin: 12mm; }
  * { box-sizing: border-box; }
  body { font-family: "Segoe UI", Arial, sans-serif; color: #0f172a; margin: 0; font-size: 8.5pt; }
  .banner { display: flex; background: #0f172a; color: #fff; margin-bottom: 10px; border: 2px solid #0f172a; }
  .banner-l { flex: 1; padding: 12px 16px; }
  .banner-r { width: 220px; background: #2554d9; padding: 12px 16px; text-align: right; display: flex; flex-direction: column; justify-content: center; }
  .kicker { font-size: 6.8pt; letter-spacing: 0.08em; color: #94a3b8; font-weight: 700; text-transform: uppercase; }
  .title { font-size: 13pt; font-weight: 800; margin: 2px 0; }
  .sub { font-size: 8pt; color: #e2e8f0; }
  .date-lbl { font-size: 6.5pt; letter-spacing: 0.08em; color: #dbeafe; font-weight: 700; }
  .date-val { font-size: 9pt; font-weight: 800; margin-top: 2px; }
  .kpis { display: grid; grid-template-columns: repeat(4, 1fr); border: 2px solid #0f172a; margin-bottom: 12px; background: #f8fafc; }
  .kpi { padding: 7px 10px; border-right: 1px solid #cbd5e1; }
  .kpi:last-child { border-right: none; }
  .kpi-lbl { font-size: 6.5pt; font-weight: 700; color: #64748b; text-transform: uppercase; }
  .kpi-val { font-size: 13pt; font-weight: 800; margin-top: 1px; }
  .charts { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 12px; }
  .card { border: 2px solid #0f172a; padding: 8px 10px; background: #fff; page-break-inside: avoid; }
  .card-title { font-size: 8pt; font-weight: 800; text-transform: uppercase; margin-bottom: 6px; color: #0f172a; }
  .card img { width: 100%; height: auto; max-height: 210px; object-fit: contain; display: block; }
  .tables { display: grid; grid-template-columns: 1.55fr 1fr; gap: 10px; }
  table { width: 100%; border-collapse: collapse; }
  th { background: #0f172a; color: #fff; font-size: 6.8pt; text-transform: uppercase; padding: 5px; text-align: left; }
  td { padding: 4px 5px; border-bottom: 1px solid #cbd5e1; font-size: 7pt; }
  tbody tr:nth-child(even) { background: #f8fafc; }
  .bold { font-weight: 700; }
  .num { font-variant-numeric: tabular-nums; }
  .footer { margin-top: 8px; font-size: 6.5pt; color: #64748b; text-align: right; }
</style>
</head>
<body>
  <div class="banner">
    <div class="banner-l">
      <div class="kicker">Kementerian Perhubungan / Ditjen Perhubungan Udara</div>
      <div class="title">LAPORAN ANALYTICS &amp; TREN PENGAWASAN PUTA</div>
      <div class="sub">Kantor Otoritas Bandar Udara Wilayah VI - Padang (${selYr})</div>
    </div>
    <div class="banner-r">
      <div class="date-lbl">TANGGAL CETAK</div>
      <div class="date-val">${generated}</div>
    </div>
  </div>
  <div class="kpis">
    <div class="kpi"><div class="kpi-lbl">Tahun Terdata</div><div class="kpi-val">${escapeReportHtml(s.years_label || '3 Tahun')}</div></div>
    <div class="kpi"><div class="kpi-lbl">Akumulasi Izin</div><div class="kpi-val">${Number(s.total_permits) || 0} Dokumen</div></div>
    <div class="kpi"><div class="kpi-lbl">Operator Unik</div><div class="kpi-val">${Number(s.unique_operators) || 0} Instansi</div></div>
    <div class="kpi"><div class="kpi-lbl">Rata-rata Pilot / Izin</div><div class="kpi-val" style="color:#2554d9">${escapeReportHtml(s.avg_pilots || '0.0')} Pilot</div></div>
  </div>
  <div class="charts">
    <div class="card">
      <div class="card-title">Tren Bulanan Penerbitan Izin (${selYr})</div>
      ${safePngDataUrl(charts.monthly_png) ? `<img src="${safePngDataUrl(charts.monthly_png)}" alt="Monthly Chart">` : '<p>Chart unavailable</p>'}
    </div>
    <div class="card">
      <div class="card-title">Tren Pertahun &amp; Kepatuhan Geospasial (2024–2026)</div>
      ${safePngDataUrl(charts.yearly_png) ? `<img src="${safePngDataUrl(charts.yearly_png)}" alt="Yearly Chart">` : '<p>Chart unavailable</p>'}
    </div>
  </div>
  <div class="tables">
    <div class="card">
      <div class="card-title">Rekapitulasi Tahunan</div>
      <table>
        <thead><tr><th>Tahun</th><th>Total Izin</th><th>Aktif</th><th>Selesai</th><th>Poligon/NOTAM</th><th>&gt;400 ft</th><th>Pilot RPC</th></tr></thead>
        <tbody>${yearlyRows}</tbody>
      </table>
    </div>
    <div class="card">
      <div class="card-title">Rincian Bulanan (${selYr})</div>
      <table>
        <thead><tr><th>Bulan</th><th>Total</th><th>Poligon</th><th>Rasio</th></tr></thead>
        <tbody>${monthlyRows}</tbody>
      </table>
    </div>
  </div>
  <div class="footer">PUTA-Monitor • OBU Wilayah VI Padang</div>
</body>
</html>`;
}

ipcMain.handle('export-analytics-report', async (event, format, payload) => {
  const fmt = String(format || '').toLowerCase();
  if (!['pdf', 'docx', 'xlsx'].includes(fmt)) {
    return { success: false, error: `Unsupported format: ${fmt}` };
  }
  const now = new Date();
  const dateTag = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const filters = {
    pdf: [{ name: 'PDF Report', extensions: ['pdf'] }],
    docx: [{ name: 'Word Document', extensions: ['docx'] }],
    xlsx: [{ name: 'Excel Workbook', extensions: ['xlsx'] }]
  };
  const { canceled, filePath } = await dialog.showSaveDialog({
    title: `Export PUTA Analytics (${fmt.toUpperCase()})`,
    defaultPath: `Analytics_Rekap_PUTA_OBU_VI_${dateTag}.${fmt}`,
    filters: filters[fmt]
  });
  if (canceled || !filePath) return { canceled: true };

  if (fmt === 'pdf') {
    let win = null;
    try {
      const html = buildAnalyticsPdfHtml(payload || {});
      win = new BrowserWindow({ show: false, webPreferences: { offscreen: false, nodeIntegration: false, contextIsolation: true } });
      await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
      const pdfBuf = await win.webContents.printToPDF({ landscape: true, pageSize: 'A4', printBackground: true });
      fs.writeFileSync(filePath, pdfBuf);
      return { success: true, filePath };
    } catch (err) {
      return { success: false, error: err.message || String(err) };
    } finally {
      if (win && !win.isDestroyed()) win.close();
    }
  }

  const os = require('os');
  const tmpJson = path.join(os.tmpdir(), `puta_analytics_${Date.now()}.json`);
  try {
    fs.writeFileSync(tmpJson, JSON.stringify(payload || {}), 'utf8');
    return await runPythonJson(path.join(__dirname, 'export_reports.py'), [`analytics_${fmt}`, tmpJson, filePath], { timeout: 60000 });
  } catch (err) {
    return { success: false, error: err.message || String(err) };
  } finally {
    try { if (fs.existsSync(tmpJson)) fs.unlinkSync(tmpJson); } catch (_) {}
  }
});

// IPC Handler to convert ULG (PX4 drone log) to CSV/KML/GPX
ipcMain.handle('convert-ulg', async (event, filePath, outputDir, formats, ceilingFt) => {
  const args = [filePath, outputDir || '', formats && formats.length ? formats.join(',') : '', String(Number(ceilingFt) > 0 ? Number(ceilingFt) : 400)];
  return runPythonJson(path.join(__dirname, 'ulg_converter.py'), args, { timeout: 120000 });
});

const { parseDjiLog } = require('./dji_parser');

// IPC Handler to convert & parse DJI Flight Logs (.txt)
ipcMain.handle('convert-dji', async (event, filePath, apiKey, outputDir, formats, ceilingFt) => {
  loadEnv();
  return await parseDjiLog(filePath, apiKey || process.env.DJI_API_KEY || '', outputDir, formats, ceilingFt);
});

// Universal Smart Autodetect Flight Log Parser (ULog or DJI)
ipcMain.handle('parse-flight-log', async (event, filePath, apiKey, outputDir, formats, ceilingFt) => {
  try {
    if (!filePath || !fs.existsSync(filePath)) {
      return { success: false, error: 'File path not provided or does not exist.' };
    }

    const ext = path.extname(filePath).toLowerCase();
    const baseName = path.basename(filePath).toLowerCase();

    // Check if file is DJI (either .txt extension, or DJIFlightRecord name prefix)
    if (ext === '.txt' || baseName.startsWith('djiflightrecord')) {
      loadEnv();
      return await parseDjiLog(filePath, apiKey || process.env.DJI_API_KEY || '', outputDir, formats, ceilingFt);
    }

    // Default to PX4 / Wingtra ULog converter
    const args = [filePath, outputDir || '', formats && formats.length ? formats.join(',') : '', String(Number(ceilingFt) > 0 ? Number(ceilingFt) : 400)];
    const result = await runPythonJson(path.join(__dirname, 'ulg_converter.py'), args, { timeout: 120000 });
    if (result && result.success) result.drone_brand = 'PX4 / Wingtra';
    return result;
  } catch (err) {
    return { success: false, error: err.message || String(err) };
  }
});

ipcMain.handle('load-airport-kml', async () => {
  const airportDir = path.join(__dirname, 'Airport', 'Depati Amir');
  try {
    if (fs.existsSync(airportDir)) {
      const files = fs.readdirSync(airportDir);
      const kmlFiles = files.filter(f => f.toLowerCase().endsWith('.kml'));
      const results = kmlFiles.map(filename => {
        const fullPath = path.join(airportDir, filename);
        const content = fs.readFileSync(fullPath, 'utf8');
        return { filename, content };
      });
      return { success: true, files: results };
    }
    return { success: false, error: "Airport/Depati Amir directory not found." };
  } catch (error) {
    console.error("Failed to load airport KML files:", error);
    return { success: false, error: error.message };
  }
});

// IPC Handler for native file selection dialog (bypasses Electron webUtils file.path security issues)
ipcMain.handle('dialog-select-file', async (event, options = {}) => {
  const result = await dialog.showOpenDialog({
    properties: ['openFile'],
    filters: options.filters || [{ name: 'All Files', extensions: ['*'] }],
    title: options.title || 'Select File'
  });
  if (result.canceled || !result.filePaths.length) {
    return { canceled: true };
  }
  const filePath = result.filePaths[0];
  const stats = fs.statSync(filePath);
  return {
    canceled: false,
    filePath: filePath,
    name: path.basename(filePath),
    size: stats.size
  };
});
