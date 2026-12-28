import type {
  AppWorkspaceState,
  CloudDriveProvider,
  DriveAssetArchiveResult,
  StudyGroup,
  SyncedCloudSettings,
} from '../types';

/**
 * Personal Cloud Drive Storage Engine for 「偷卷不揪」
 *
 * Primary cross-device backup:
 * - Google Identity Services (GIS) OAuth + Google Drive `appDataFolder`
 *   - Uses Vercel build-injected `GOOGLE_CLIENT_ID` (or `VITE_GOOGLE_CLIENT_ID`) automatically
 *   - One-click Google account sign-in, reconnect (`prompt: ''`), switch account (`select_account`), & sign-out
 *   - Stores `toujuan_bujiu_cloud_save_v1.json` privately in the user's hidden Google Drive `appDataFolder`
 *   - Fetches Google avatar, display name, and email via OIDC `userinfo`
 *   - Persists short-lived access token in `sessionStorage` across refreshes & detects 401 expiry cleanly
 *
 * Optional desktop fallback:
 * - Local Synced Cloud Drive Folder (File System Access API `showDirectoryPicker`)
 */

const WORKSPACE_FOLDER_NAME = '偷卷不揪書院';
const WORKSPACE_FILE_NAME = 'toujuan-workspace.json';
const CLOUD_APPDATA_FILE_NAME = 'toujuan_bujiu_cloud_save_v1.json';
const ASSETS_SUBFOLDER_NAME = 'assets';
const EXPORTS_SUBFOLDER_NAME = 'exports';

const IDB_NAME = 'toujuan-bujiu-drive-handles-v1';
const IDB_STORE = 'handles';
const IDB_KEY_LOCAL_DIR = 'local-cloud-folder';

const SS_GOOGLE_OAUTH_SESSION = 'toujuan_google_oauth_session_v1';
const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';
const GOOGLE_DRIVE_API = 'https://www.googleapis.com/drive/v3';
const GOOGLE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const GOOGLE_APPDATA_SCOPE = 'https://www.googleapis.com/auth/drive.appdata openid email profile';
const CLOUD_FETCH_TIMEOUT_MS = 9000;
const OAUTH_POPUP_TIMEOUT_MS = 90000;
const MAX_APPDATA_PAYLOAD_BYTES = 4.6 * 1024 * 1024;

interface WritableStreamLike {
  write(data: Blob | string | ArrayBuffer | Uint8Array): Promise<void>;
  close(): Promise<void>;
}

interface FileHandleLike {
  readonly kind: 'file';
  readonly name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<WritableStreamLike>;
}

interface DirectoryHandleLike {
  readonly kind: 'directory';
  readonly name: string;
  getDirectoryHandle(
    name: string,
    options?: { readonly create?: boolean },
  ): Promise<DirectoryHandleLike>;
  getFileHandle(
    name: string,
    options?: { readonly create?: boolean },
  ): Promise<FileHandleLike>;
  queryPermission?: (descriptor?: { readonly mode?: 'read' | 'readwrite' }) => Promise<string>;
  requestPermission?: (descriptor?: { readonly mode?: 'read' | 'readwrite' }) => Promise<string>;
}

interface PickerWindow extends Window {
  showDirectoryPicker?: (options?: {
    readonly id?: string;
    readonly mode?: 'read' | 'readwrite';
    readonly startIn?: 'desktop' | 'documents' | 'downloads';
  }) => Promise<DirectoryHandleLike>;
  __GOOGLE_CLIENT_ID__?: string;
  google?: {
    accounts?: {
      oauth2?: {
        initTokenClient: (config: {
          client_id: string;
          scope: string;
          hint?: string;
          callback: (resp: {
            access_token?: string;
            expires_in?: number | string;
            error?: string;
            error_description?: string;
          }) => void;
          error_callback?: (err: { type?: string; message?: string }) => void;
        }) => {
          requestAccessToken: (override?: { prompt?: string; hint?: string }) => void;
        };
        revoke?: (token: string, done?: () => void) => void;
      };
    };
  };
}

export interface GoogleAccountProfile {
  readonly name: string;
  readonly email: string;
  readonly picture: string;
}

export interface GoogleOAuthOptions {
  readonly switchAccount?: boolean;
  readonly loginHint?: string;
}

export interface DriveWorkspaceFilePayload {
  readonly schemaVersion: number;
  readonly app: 'toujuan-bujiu';
  readonly savedAt: number;
  readonly darkMode: boolean;
  readonly groups: readonly StudyGroup[];
  readonly cloudSettings?: SyncedCloudSettings;
}

export interface BindDriveSuccess {
  readonly ok: true;
  readonly provider: Exclude<CloudDriveProvider, 'none'>;
  readonly accountLabel: string;
  readonly userName?: string;
  readonly userEmail?: string;
  readonly userAvatar?: string;
  readonly tokenExpiresAt?: number | null;
  readonly folderName: string;
  readonly folderId: string;
  readonly loadedWorkspace: DriveWorkspaceFilePayload | null;
  readonly message: string;
}

export interface BindDriveFailure {
  readonly ok: false;
  readonly error: string;
  readonly blockedByIframe?: boolean;
}

export type BindDriveOutcome = BindDriveSuccess | BindDriveFailure;

interface GoogleDriveRuntime {
  accessToken: string;
  expiresAt: number | null;
  profile: GoogleAccountProfile;
  workspaceFileId: string | null;
}

let activeLocalRootHandle: DirectoryHandleLike | null = null;
let activeLocalAppDirHandle: DirectoryHandleLike | null = null;
let activeGoogleRuntime: GoogleDriveRuntime | null = null;
let gisLoadPromise: Promise<NonNullable<NonNullable<PickerWindow['google']>['accounts']>['oauth2']> | null =
  null;

// =============================================================================
// Build-Time Vercel GOOGLE_CLIENT_ID Helper & Validation
// =============================================================================
export type BuildGoogleClientIdStatus = 'ok' | 'empty' | 'looks_like_secret' | 'invalid_format';

export function isValidGoogleClientId(cid: string): boolean {
  const s = String(cid || '')
    .trim()
    .replace(/^["'`]+|["'`]+$/g, '');
  return (
    s.length >= 20 &&
    s.endsWith('.apps.googleusercontent.com') &&
    !/\s/.test(s) &&
    !s.includes('..')
  );
}

export function getBuildGoogleClientIdStatus(): BuildGoogleClientIdStatus {
  try {
    if (
      typeof __BUILD_GOOGLE_CLIENT_ID_STATUS__ === 'string' &&
      (__BUILD_GOOGLE_CLIENT_ID_STATUS__ === 'ok' ||
        __BUILD_GOOGLE_CLIENT_ID_STATUS__ === 'empty' ||
        __BUILD_GOOGLE_CLIENT_ID_STATUS__ === 'looks_like_secret' ||
        __BUILD_GOOGLE_CLIENT_ID_STATUS__ === 'invalid_format')
    ) {
      return __BUILD_GOOGLE_CLIENT_ID_STATUS__;
    }
  } catch {
    // ignore
  }
  return getBuildInjectedGoogleClientId() ? 'ok' : 'empty';
}

export function getBuildInjectedGoogleClientId(): string {
  try {
    if (typeof __BUILD_GOOGLE_CLIENT_ID__ === 'string' && __BUILD_GOOGLE_CLIENT_ID__.trim()) {
      return __BUILD_GOOGLE_CLIENT_ID__.trim();
    }
  } catch {
    // ignore if undefined in non-Vite test runners
  }
  try {
    const win = window as PickerWindow;
    if (typeof win.__GOOGLE_CLIENT_ID__ === 'string' && win.__GOOGLE_CLIENT_ID__.trim()) {
      return win.__GOOGLE_CLIENT_ID__.trim();
    }
  } catch {
    // ignore
  }
  return '';
}

export function resolveEffectiveGoogleClientId(customClientId?: string): {
  readonly clientId: string;
  readonly fromEnv: boolean;
} {
  const envCid = getBuildInjectedGoogleClientId();
  const custom = (customClientId || '')
    .trim()
    .replace(/^["'`]+|["'`]+$/g, '');
  if (isValidGoogleClientId(custom)) {
    return { clientId: custom, fromEnv: false };
  }
  if (isValidGoogleClientId(envCid)) {
    return { clientId: envCid, fromEnv: true };
  }
  return { clientId: custom || envCid, fromEnv: Boolean(envCid && !custom) };
}

function sanitizeHttpsUrl(url?: string): string {
  const s = String(url || '').trim();
  if (!s) return '';
  return /^https:\/\/[^\s"'<>]+$/i.test(s) ? s.slice(0, 512) : '';
}

function isSupportedOAuthOrigin(): boolean {
  try {
    if (typeof window === 'undefined' || !window.location) return false;
    const proto = window.location.protocol;
    const host = String(window.location.hostname || '').toLowerCase();
    if (proto === 'https:') return true;
    if (proto === 'http:') {
      return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
    }
    return false;
  } catch {
    return false;
  }
}

// =============================================================================
// SessionStorage Token Persistence (Seamless Reload Within Token Lifetime)
// =============================================================================
function persistGoogleSession(accessToken: string, expiresAt: number | null): void {
  try {
    window.sessionStorage.setItem(
      SS_GOOGLE_OAUTH_SESSION,
      JSON.stringify({ accessToken, expiresAt }),
    );
  } catch {
    // Ignore storage restriction
  }
}

function readStoredGoogleSession(): { readonly accessToken: string; readonly expiresAt: number | null } | null {
  try {
    const raw = window.sessionStorage.getItem(SS_GOOGLE_OAUTH_SESSION);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { accessToken?: string; expiresAt?: number | null };
    if (!parsed?.accessToken) return null;
    if (typeof parsed.expiresAt === 'number' && parsed.expiresAt <= Date.now() + 30000) {
      window.sessionStorage.removeItem(SS_GOOGLE_OAUTH_SESSION);
      return null;
    }
    return {
      accessToken: parsed.accessToken,
      expiresAt: typeof parsed.expiresAt === 'number' ? parsed.expiresAt : null,
    };
  } catch {
    return null;
  }
}

function clearStoredGoogleSession(): void {
  try {
    window.sessionStorage.removeItem(SS_GOOGLE_OAUTH_SESSION);
  } catch {
    // ignore
  }
}

// Keep exported no-op helper for backwards compatibility with App/useRealtimeSync boot
export function consumeOAuthPopupCallbackIfPresent(): boolean {
  return false;
}

// =============================================================================
// Capabilities & Runtime Status
// =============================================================================
export function isLocalFolderPickerSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return typeof (window as PickerWindow).showDirectoryPicker === 'function';
}

export function isRunningInsideIframe(): boolean {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

export function getActiveDriveRuntimeProvider(): CloudDriveProvider {
  if (activeLocalAppDirHandle) return 'local-folder';
  if (activeGoogleRuntime) return 'google-drive';
  return 'none';
}

export function clearActiveDriveRuntime(alsoForgetSavedHandle = false): void {
  const tokenToRevoke = activeGoogleRuntime?.accessToken;
  activeLocalRootHandle = null;
  activeLocalAppDirHandle = null;
  activeGoogleRuntime = null;
  clearStoredGoogleSession();
  if (tokenToRevoke) {
    try {
      (window as PickerWindow).google?.accounts?.oauth2?.revoke?.(tokenToRevoke, () => undefined);
    } catch {
      // ignore revoke errors
    }
  }
  if (alsoForgetSavedHandle) {
    void deleteSavedLocalFolderHandle();
  }
}

// =============================================================================
// IndexedDB Persistence for FileSystemDirectoryHandle (Optional Desktop Folder)
// =============================================================================
function openHandleDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function saveLocalFolderHandleToIdb(handle: DirectoryHandleLike): Promise<void> {
  const db = await openHandleDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(handle, IDB_KEY_LOCAL_DIR);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function loadSavedLocalFolderHandle(): Promise<DirectoryHandleLike | null> {
  const db = await openHandleDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_KEY_LOCAL_DIR);
      req.onsuccess = () => resolve((req.result as DirectoryHandleLike | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function deleteSavedLocalFolderHandle(): Promise<void> {
  const db = await openHandleDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(IDB_KEY_LOCAL_DIR);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function hasSavedLocalFolderHandle(): Promise<{
  readonly exists: boolean;
  readonly folderName: string;
}> {
  const handle = await loadSavedLocalFolderHandle();
  if (!handle) return { exists: false, folderName: '' };
  return { exists: true, folderName: handle.name || WORKSPACE_FOLDER_NAME };
}

// =============================================================================
// Shared Sanitization & Asset Helpers
// =============================================================================
function sanitizeFilename(raw: string, fallbackExt: string): string {
  const cleaned = raw
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '_')
    .replace(/\s+/g, '_')
    .slice(0, 72);
  if (!cleaned) return `toujuan_${Date.now()}.${fallbackExt}`;
  return cleaned.includes('.') ? cleaned : `${cleaned}.${fallbackExt}`;
}

export function buildPortableWorkspacePayload(
  state: AppWorkspaceState,
): DriveWorkspaceFilePayload {
  const supabaseUrl = state.cloud.supabaseUrl.trim();
  const supabaseAnonKey = state.cloud.supabaseAnonKey.trim();
  const aiApiKey = (state.cloud.aiApiKey || state.cloud.geminiApiKey || '').trim();
  const aiApiBaseUrl = state.cloud.aiApiBaseUrl.trim();
  const aiModel = state.cloud.aiModel.trim();
  const hasAnyCloudSettings = Boolean(
    supabaseUrl || supabaseAnonKey || aiApiKey || aiApiBaseUrl || aiModel,
  );
  const now = Date.now();

  return {
    schemaVersion: 2,
    app: 'toujuan-bujiu',
    savedAt: now,
    darkMode: state.darkMode,
    groups: state.groups,
    ...(hasAnyCloudSettings
      ? {
          cloudSettings: {
            ...(supabaseUrl ? { supabaseUrl } : {}),
            ...(supabaseAnonKey ? { supabaseAnonKey } : {}),
            ...(aiApiKey ? { aiApiKey } : {}),
            ...(aiApiBaseUrl ? { aiApiBaseUrl } : {}),
            ...(aiModel ? { aiModel } : {}),
            updatedAt: now,
          },
        }
      : {}),
  };
}

function parseWorkspaceJson(rawText: string): DriveWorkspaceFilePayload | null {
  try {
    const parsed = JSON.parse(rawText) as Partial<DriveWorkspaceFilePayload>;
    if (!parsed || !Array.isArray(parsed.groups)) return null;
    const rawSettings = parsed.cloudSettings;
    const cloudSettings: SyncedCloudSettings | undefined =
      rawSettings && typeof rawSettings === 'object'
        ? {
            supabaseUrl:
              typeof rawSettings.supabaseUrl === 'string' ? rawSettings.supabaseUrl.trim() : '',
            supabaseAnonKey:
              typeof rawSettings.supabaseAnonKey === 'string'
                ? rawSettings.supabaseAnonKey.trim()
                : '',
            aiApiKey:
              typeof rawSettings.aiApiKey === 'string' ? rawSettings.aiApiKey.trim() : '',
            aiApiBaseUrl:
              typeof rawSettings.aiApiBaseUrl === 'string' ? rawSettings.aiApiBaseUrl.trim() : '',
            aiModel: typeof rawSettings.aiModel === 'string' ? rawSettings.aiModel.trim() : '',
            updatedAt:
              typeof rawSettings.updatedAt === 'number' ? rawSettings.updatedAt : undefined,
          }
        : undefined;
    return {
      schemaVersion: Number(parsed.schemaVersion || 1),
      app: 'toujuan-bujiu',
      savedAt: Number(parsed.savedAt || Date.now()),
      darkMode: Boolean(parsed.darkMode),
      groups: parsed.groups,
      ...(cloudSettings ? { cloudSettings } : {}),
    };
  } catch {
    return null;
  }
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    return new Blob([dataUrl], { type: 'application/octet-stream' });
  }
  const meta = dataUrl.slice(0, commaIdx);
  const mimeMatch = meta.match(/data:([^;]+);base64/i);
  const mimeType = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
  const base64 = dataUrl.slice(commaIdx + 1);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

export async function compressImageDataUrlForSupabase(
  dataUrl: string,
  maxDimension = 960,
  targetMaxChars = 115000,
): Promise<string> {
  if (!dataUrl.startsWith('data:image/') || dataUrl.length <= targetMaxChars) {
    return dataUrl;
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(
          1,
          maxDimension / Math.max(img.naturalWidth || 1, img.naturalHeight || 1),
        );
        const w = Math.max(1, Math.round((img.naturalWidth || 640) * scale));
        const h = Math.max(1, Math.round((img.naturalHeight || 480) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.fillStyle = '#FAF6EE';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);

        let compressed = canvas.toDataURL('image/webp', 0.78);
        if (!compressed.startsWith('data:image/webp') || compressed.length > targetMaxChars) {
          compressed = canvas.toDataURL('image/jpeg', 0.74);
        }
        if (compressed.length > targetMaxChars) {
          compressed = canvas.toDataURL('image/jpeg', 0.58);
        }
        resolve(compressed.length < dataUrl.length ? compressed : dataUrl);
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

// =============================================================================
// 1. LOCAL SYNCED CLOUD DRIVE FOLDER ADAPTER (Optional Desktop Chrome/Edge)
// =============================================================================
async function resolveLocalAppDirectory(rootHandle: DirectoryHandleLike): Promise<DirectoryHandleLike> {
  if (rootHandle.name === WORKSPACE_FOLDER_NAME) {
    return rootHandle;
  }
  return rootHandle.getDirectoryHandle(WORKSPACE_FOLDER_NAME, { create: true });
}

async function readLocalWorkspaceFile(
  appDir: DirectoryHandleLike,
): Promise<DriveWorkspaceFilePayload | null> {
  try {
    const fileHandle = await appDir.getFileHandle(WORKSPACE_FILE_NAME, { create: false });
    const file = await fileHandle.getFile();
    const text = await file.text();
    return parseWorkspaceJson(text);
  } catch {
    return null;
  }
}

async function finalizeLocalFolderBind(rootHandle: DirectoryHandleLike): Promise<BindDriveOutcome> {
  const appDir = await resolveLocalAppDirectory(rootHandle);
  await appDir.getDirectoryHandle(ASSETS_SUBFOLDER_NAME, { create: true });
  await appDir.getDirectoryHandle(EXPORTS_SUBFOLDER_NAME, { create: true });

  const existing = await readLocalWorkspaceFile(appDir);

  activeGoogleRuntime = null;
  activeLocalRootHandle = rootHandle;
  activeLocalAppDirHandle = appDir;
  await saveLocalFolderHandleToIdb(rootHandle);

  const displayFolder =
    rootHandle.name === WORKSPACE_FOLDER_NAME
      ? WORKSPACE_FOLDER_NAME
      : `${rootHandle.name} / ${WORKSPACE_FOLDER_NAME}`;

  return {
    ok: true,
    provider: 'local-folder',
    accountLabel: '本機同步雲端資料夾',
    folderName: displayFolder,
    folderId: appDir.name,
    loadedWorkspace: existing,
    message: existing
      ? `已連結「${displayFolder}」並載入 ${existing.groups.filter((g) => !g.isEmpty).length} 個書卷群組。`
      : `已連結「${displayFolder}」，筆記將自動同步寫入。`,
  };
}

export async function connectLocalCloudFolder(): Promise<BindDriveOutcome> {
  const win = window as PickerWindow;
  if (typeof win.showDirectoryPicker !== 'function') {
    return {
      ok: false,
      error: '此瀏覽器不支援選擇本機資料夾，請直接使用 Google 帳號雲端同步。',
    };
  }
  try {
    const rootHandle = await win.showDirectoryPicker({
      id: 'toujuan-personal-cloud-drive',
      mode: 'readwrite',
      startIn: 'documents',
    });
    return await finalizeLocalFolderBind(rootHandle);
  } catch (err) {
    const domErr = err as { name?: string; message?: string };
    if (domErr?.name === 'AbortError') {
      return { ok: false, error: '已取消選擇資料夾。' };
    }
    if (domErr?.name === 'SecurityError' || isRunningInsideIframe()) {
      return {
        ok: false,
        blockedByIframe: true,
        error: '目前預覽框架限制本機資料夾選擇，請於正式網址使用 Google 帳號登入同步。',
      };
    }
    return { ok: false, error: domErr?.message || '選擇本機資料夾失敗。' };
  }
}

export async function reconnectSavedLocalCloudFolder(): Promise<BindDriveOutcome> {
  const saved = await loadSavedLocalFolderHandle();
  if (!saved) {
    return { ok: false, error: '找不到先前連結的資料夾紀錄，請重新選擇。' };
  }
  try {
    if (typeof saved.queryPermission === 'function') {
      const current = await saved.queryPermission({ mode: 'readwrite' });
      if (current !== 'granted' && typeof saved.requestPermission === 'function') {
        const granted = await saved.requestPermission({ mode: 'readwrite' });
        if (granted !== 'granted') {
          return { ok: false, error: '未取得資料夾讀寫權限。' };
        }
      }
    }
    return await finalizeLocalFolderBind(saved);
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : '重新授權資料夾失敗。',
    };
  }
}

// =============================================================================
// 2. GOOGLE IDENTITY SERVICES (GIS) + GOOGLE DRIVE `appDataFolder` ADAPTER
// =============================================================================
async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = CLOUD_FETCH_TIMEOUT_MS,
): Promise<Response> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('目前處於離線狀態，已暫停雲端同步。');
  }
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if ((err as { name?: string })?.name === 'AbortError') {
      throw new Error('連線 Google 雲端逾時，請檢查網路後重試。');
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}

async function gdriveFetch(
  url: string,
  accessToken: string,
  init: RequestInit = {},
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);
  return fetchWithTimeout(url, { ...init, headers });
}

class GoogleAuthExpiredError extends Error {
  readonly status = 401;
  constructor(msg = 'Google 授權已過期，請點「重新連線 Google 雲端同步」續連。') {
    super(msg);
  }
}

async function parseGoogleError(res: Response, fallback: string): Promise<Error> {
  if (res.status === 401) {
    clearStoredGoogleSession();
    activeGoogleRuntime = null;
    return new GoogleAuthExpiredError();
  }
  try {
    const data = (await res.json()) as {
      error?: { message?: string };
      error_description?: string;
    };
    const msg = data.error?.message || data.error_description;
    return new Error(msg ? `${fallback}：${msg}` : `${fallback} (HTTP ${res.status})`);
  } catch {
    return new Error(`${fallback} (HTTP ${res.status})`);
  }
}

async function fetchGoogleUserProfile(accessToken: string): Promise<GoogleAccountProfile> {
  // Primary: OIDC userinfo
  try {
    const res = await gdriveFetch('https://www.googleapis.com/oauth2/v3/userinfo', accessToken);
    if (res.status === 401) throw new GoogleAuthExpiredError();
    if (res.ok) {
      const info = (await res.json()) as {
        name?: string;
        given_name?: string;
        email?: string;
        picture?: string;
      };
      if (info.email) {
        const email = info.email.trim().toLowerCase();
        return {
          name: (info.name || info.given_name || email.split('@')[0] || 'Google 書生').trim().slice(0, 28),
          email,
          picture: sanitizeHttpsUrl(info.picture),
        };
      }
    }
  } catch (err) {
    if (err instanceof GoogleAuthExpiredError) throw err;
  }

  // Fallback: Drive about API
  const aboutRes = await gdriveFetch(
    `${GOOGLE_DRIVE_API}/about?fields=user(displayName,emailAddress,photoLink)`,
    accessToken,
  );
  if (aboutRes.status === 401) throw new GoogleAuthExpiredError();
  if (aboutRes.ok) {
    const about = (await aboutRes.json()) as {
      user?: { displayName?: string; emailAddress?: string; photoLink?: string };
    };
    if (about.user?.emailAddress) {
      const email = about.user.emailAddress.trim().toLowerCase();
      return {
        name: (about.user.displayName || email.split('@')[0] || 'Google 書生').trim().slice(0, 28),
        email,
        picture: sanitizeHttpsUrl(about.user.photoLink),
      };
    }
  }

  return {
    name: 'Google 帳號',
    email: '',
    picture: '',
  };
}

async function findAppDataWorkspaceFile(accessToken: string): Promise<string | null> {
  const q = encodeURIComponent(`name='${CLOUD_APPDATA_FILE_NAME}' and trashed=false`);
  const url = `${GOOGLE_DRIVE_API}/files?spaces=appDataFolder&q=${q}&fields=files(id,name,modifiedTime)&orderBy=modifiedTime%20desc&pageSize=5`;
  const res = await gdriveFetch(url, accessToken);
  if (!res.ok) {
    throw await parseGoogleError(res, '查詢 Google 雲端存檔失敗');
  }
  const data = (await res.json()) as { files?: { id: string }[] };
  return data.files?.[0]?.id ?? null;
}

async function downloadAppDataWorkspaceFile(
  accessToken: string,
  fileId: string,
): Promise<DriveWorkspaceFilePayload | null> {
  const res = await gdriveFetch(
    `${GOOGLE_DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media`,
    accessToken,
  );
  if (res.status === 404) return null;
  if (!res.ok) {
    throw await parseGoogleError(res, '下載 Google 雲端存檔失敗');
  }
  const text = await res.text();
  if (!text.trim()) return null;
  return parseWorkspaceJson(text);
}

async function uploadAppDataWorkspaceFile(
  accessToken: string,
  jsonString: string,
  existingFileId: string | null,
): Promise<string> {
  if (jsonString.length > MAX_APPDATA_PAYLOAD_BYTES) {
    throw new Error('存檔體積超過 Google Drive 單次上傳上限（4.6 MB），請減少大圖後再備份。');
  }

  // Update existing file via media PATCH (safe for appDataFolder without re-sending parents)
  if (existingFileId) {
    const patchUrl = `${GOOGLE_UPLOAD_API}/files/${encodeURIComponent(existingFileId)}?uploadType=media&fields=id,modifiedTime`;
    const patchRes = await gdriveFetch(patchUrl, accessToken, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: jsonString,
    });
    if (patchRes.ok) {
      const updated = (await patchRes.json()) as { id: string };
      return updated.id;
    }
    if (patchRes.status !== 404) {
      throw await parseGoogleError(patchRes, '更新 Google 雲端存檔失敗');
    }
  }

  // First create inside appDataFolder via multipart/related
  let boundary = `toujuan_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
  while (jsonString.includes(boundary)) {
    boundary += Math.random().toString(36).slice(2, 5);
  }
  const metadata = {
    name: CLOUD_APPDATA_FILE_NAME,
    parents: ['appDataFolder'],
    mimeType: 'application/json',
  };
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${jsonString}\r\n` +
    `--${boundary}--\r\n`;

  const postRes = await gdriveFetch(
    `${GOOGLE_UPLOAD_API}/files?uploadType=multipart&fields=id,modifiedTime`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    },
  );
  if (!postRes.ok) {
    throw await parseGoogleError(postRes, '建立 Google 雲端存檔失敗');
  }
  const created = (await postRes.json()) as { id: string };
  return created.id;
}

// Dynamic on-demand Google Identity Services (GIS) loader
function loadGoogleIdentityServices(): Promise<
  NonNullable<NonNullable<PickerWindow['google']>['accounts']>['oauth2']
> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('僅支援於瀏覽器環境進行 Google 登入。'));
  }
  const win = window as PickerWindow;
  if (win.google?.accounts?.oauth2) {
    return Promise.resolve(win.google.accounts.oauth2);
  }
  if (gisLoadPromise) return gisLoadPromise;

  gisLoadPromise = new Promise((resolve, reject) => {
    let scriptEl = document.querySelector<HTMLScriptElement>(`script[src="${GIS_SCRIPT_URL}"]`);
    if (scriptEl && scriptEl.dataset.gisFailed === '1') {
      scriptEl.remove();
      scriptEl = null;
    }

    const cleanupFailed = () => {
      if (scriptEl) {
        scriptEl.dataset.gisFailed = '1';
        scriptEl.remove();
      }
      gisLoadPromise = null;
    };

    const timer = window.setTimeout(() => {
      cleanupFailed();
      reject(new Error('載入 Google 登入元件逾時，請確認網路連線正常。'));
    }, 12000);

    const onLoad = () => {
      window.clearTimeout(timer);
      const oauth2 = (window as PickerWindow).google?.accounts?.oauth2;
      if (oauth2) {
        resolve(oauth2);
      } else {
        cleanupFailed();
        reject(new Error('Google 登入元件尚未就緒，請稍後重試。'));
      }
    };

    const onError = () => {
      window.clearTimeout(timer);
      cleanupFailed();
      reject(new Error('無法連線至 Google 登入服務，請檢查網路或廣告攔截器設定。'));
    };

    if (scriptEl) {
      scriptEl.addEventListener('load', onLoad, { once: true });
      scriptEl.addEventListener('error', onError, { once: true });
      return;
    }

    scriptEl = document.createElement('script');
    scriptEl.src = GIS_SCRIPT_URL;
    scriptEl.async = true;
    scriptEl.defer = true;
    scriptEl.onload = onLoad;
    scriptEl.onerror = onError;
    document.head.appendChild(scriptEl);
  });

  return gisLoadPromise;
}

async function finalizeGoogleTokenConnection(
  accessToken: string,
  expiresAt: number | null,
): Promise<BindDriveOutcome> {
  try {
    const [profile, workspaceFileId] = await Promise.all([
      fetchGoogleUserProfile(accessToken),
      findAppDataWorkspaceFile(accessToken),
    ]);
    const loadedWorkspace = workspaceFileId
      ? await downloadAppDataWorkspaceFile(accessToken, workspaceFileId)
      : null;

    activeLocalRootHandle = null;
    activeLocalAppDirHandle = null;
    activeGoogleRuntime = {
      accessToken,
      expiresAt,
      profile,
      workspaceFileId,
    };
    persistGoogleSession(accessToken, expiresAt);

    const accountLabel = profile.email
      ? `${profile.name} (${profile.email})`
      : profile.name || 'Google 雲端硬碟';

    return {
      ok: true,
      provider: 'google-drive',
      accountLabel,
      userName: profile.name,
      userEmail: profile.email,
      userAvatar: profile.picture,
      tokenExpiresAt: expiresAt,
      folderName: 'Google 雲端專屬存檔空間',
      folderId: 'appDataFolder',
      loadedWorkspace,
      message: loadedWorkspace
        ? `已連線 Google 帳號（${profile.email || profile.name}），並載入 ${loadedWorkspace.groups.filter((g) => !g.isEmpty).length} 個雲端共讀群組。`
        : `已連線 Google 帳號（${profile.email || profile.name}），已建立個人跨裝置雲端存檔。`,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Google 雲端連線失敗。';
    return { ok: false, error: message };
  }
}

export async function tryRestoreGoogleDriveSession(): Promise<BindDriveOutcome | null> {
  const stored = readStoredGoogleSession();
  if (!stored) return null;
  const outcome = await finalizeGoogleTokenConnection(stored.accessToken, stored.expiresAt);
  if (!outcome.ok) {
    clearStoredGoogleSession();
    return null;
  }
  return outcome;
}

export async function connectGoogleDriveWithToken(rawToken: string): Promise<BindDriveOutcome> {
  const accessToken = rawToken.trim().replace(/^Bearer\s+/i, '');
  if (!accessToken) {
    return { ok: false, error: '請填入有效的 Google Access Token。' };
  }
  return finalizeGoogleTokenConnection(accessToken, Date.now() + 50 * 60 * 1000);
}

export async function connectGoogleDriveWithOAuthPopup(
  rawClientId?: string,
  options?: GoogleOAuthOptions,
): Promise<BindDriveOutcome> {
  const { clientId } = resolveEffectiveGoogleClientId(rawClientId);
  if (!isValidGoogleClientId(clientId)) {
    return {
      ok: false,
      error:
        '尚未設定 Google Client ID。部署至 Vercel 請在環境變數填入 GOOGLE_CLIENT_ID，或於下方展開填入。',
    };
  }
  if (!isSupportedOAuthOrigin()) {
    return {
      ok: false,
      error: 'Google 帳號登入需在 Vercel 正式網址（https://）或 localhost 環境下使用。',
    };
  }

  let oauth2: NonNullable<NonNullable<PickerWindow['google']>['accounts']>['oauth2'];
  try {
    oauth2 = await loadGoogleIdentityServices();
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : '載入 Google 登入元件失敗。',
    };
  }
  if (!oauth2) {
    return { ok: false, error: 'Google 登入元件未能初始化。' };
  }

  const loginHint = options?.switchAccount ? undefined : options?.loginHint?.trim() || undefined;
  const promptMode = options?.switchAccount
    ? 'select_account'
    : loginHint
      ? ''
      : 'select_account';

  const tokenResult = await new Promise<{
    readonly accessToken?: string;
    readonly expiresAt?: number;
    readonly error?: string;
  }>((resolve) => {
    let settled = false;
    const finish = (outcome: {
      readonly accessToken?: string;
      readonly expiresAt?: number;
      readonly error?: string;
    }) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(outcome);
    };

    const timer = window.setTimeout(() => {
      finish({ error: 'Google 登入授權逾時，請重新點擊連線。' });
    }, OAUTH_POPUP_TIMEOUT_MS);

    try {
      const tokenClient = oauth2.initTokenClient({
        client_id: clientId,
        scope: GOOGLE_APPDATA_SCOPE,
        hint: loginHint,
        callback: (resp) => {
          if (resp.error) {
            finish({
              error:
                resp.error === 'access_denied'
                  ? '您已取消 Google 雲端授權。'
                  : `Google 授權未完成：${resp.error_description || resp.error}`,
            });
            return;
          }
          if (!resp.access_token) {
            finish({ error: 'Google 未回傳存取憑證，請稍後再試。' });
            return;
          }
          const expiresSec = Math.max(300, Number(resp.expires_in) || 3600);
          finish({
            accessToken: resp.access_token,
            expiresAt: Date.now() + expiresSec * 1000,
          });
        },
        error_callback: (err) => {
          if (err?.type === 'popup_closed') {
            finish({ error: 'Google 登入視窗已關閉。' });
          } else if (err?.type === 'popup_failed_to_open') {
            finish({ error: '瀏覽器攔截了 Google 登入視窗，請允許彈出視窗後重試。' });
          } else {
            finish({ error: err?.message || 'Google 登入發生異常。' });
          }
        },
      });

      tokenClient.requestAccessToken({
        prompt: promptMode,
        ...(loginHint ? { hint: loginHint } : {}),
      });
    } catch (err) {
      finish({ error: err instanceof Error ? err.message : '啟動 Google 登入失敗。' });
    }
  });

  if (!tokenResult.accessToken) {
    return { ok: false, error: tokenResult.error || '未能完成 Google 登入授權。' };
  }

  return finalizeGoogleTokenConnection(
    tokenResult.accessToken,
    tokenResult.expiresAt ?? Date.now() + 55 * 60 * 1000,
  );
}

// =============================================================================
// 3. UNIFIED WORKSPACE READ / WRITE & ASSET ARCHIVING
// =============================================================================
export async function saveWorkspaceToActiveDrive(
  state: AppWorkspaceState,
): Promise<{
  readonly ok: boolean;
  readonly savedAt?: number;
  readonly tokenExpired?: boolean;
  readonly error?: string;
}> {
  const payload = buildPortableWorkspacePayload(state);
  const jsonString = JSON.stringify(payload);

  if (activeLocalAppDirHandle) {
    try {
      const fileHandle = await activeLocalAppDirHandle.getFileHandle(WORKSPACE_FILE_NAME, {
        create: true,
      });
      const writable = await fileHandle.createWritable();
      await writable.write(JSON.stringify(payload, null, 2));
      await writable.close();
      return { ok: true, savedAt: payload.savedAt };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : '寫入本機雲端資料夾失敗',
      };
    }
  }

  if (activeGoogleRuntime) {
    if (
      typeof activeGoogleRuntime.expiresAt === 'number' &&
      activeGoogleRuntime.expiresAt <= Date.now() + 10000
    ) {
      clearStoredGoogleSession();
      activeGoogleRuntime = null;
      return {
        ok: false,
        tokenExpired: true,
        error: 'Google 授權已過期，請點「重新連線 Google 雲端同步」。',
      };
    }
    try {
      const fileId = await uploadAppDataWorkspaceFile(
        activeGoogleRuntime.accessToken,
        jsonString,
        activeGoogleRuntime.workspaceFileId,
      );
      activeGoogleRuntime.workspaceFileId = fileId;
      return { ok: true, savedAt: payload.savedAt };
    } catch (err) {
      const expired = err instanceof GoogleAuthExpiredError;
      return {
        ok: false,
        tokenExpired: expired,
        error: err instanceof Error ? err.message : '備份至 Google 雲端失敗',
      };
    }
  }

  return { ok: false, error: '尚未登入 Google 雲端同步。' };
}

export async function loadWorkspaceFromActiveDrive(): Promise<{
  readonly ok: boolean;
  readonly payload?: DriveWorkspaceFilePayload;
  readonly tokenExpired?: boolean;
  readonly error?: string;
}> {
  if (activeLocalAppDirHandle) {
    const loaded = await readLocalWorkspaceFile(activeLocalAppDirHandle);
    if (!loaded) {
      return { ok: false, error: '資料夾內尚未有「toujuan-workspace.json」存檔。' };
    }
    return { ok: true, payload: loaded };
  }

  if (activeGoogleRuntime) {
    try {
      const fileId =
        activeGoogleRuntime.workspaceFileId ||
        (await findAppDataWorkspaceFile(activeGoogleRuntime.accessToken));
      if (!fileId) {
        return { ok: false, error: 'Google 雲端尚未建立存檔紀錄。' };
      }
      activeGoogleRuntime.workspaceFileId = fileId;
      const loaded = await downloadAppDataWorkspaceFile(activeGoogleRuntime.accessToken, fileId);
      if (!loaded) {
        return { ok: false, error: '無法解析 Google 雲端存檔內容。' };
      }
      return { ok: true, payload: loaded };
    } catch (err) {
      const expired = err instanceof GoogleAuthExpiredError;
      return {
        ok: false,
        tokenExpired: expired,
        error: err instanceof Error ? err.message : '讀取 Google 雲端存檔失敗',
      };
    }
  }

  return { ok: false, error: '尚未登入 Google 雲端同步。' };
}

export async function archiveAssetToActiveDrive(
  subfolder: 'assets' | 'exports',
  rawFilename: string,
  blobOrDataUrl: Blob | string,
): Promise<DriveAssetArchiveResult> {
  const blob = typeof blobOrDataUrl === 'string' ? dataUrlToBlob(blobOrDataUrl) : blobOrDataUrl;
  const fallbackExt =
    subfolder === 'exports'
      ? 'pdf'
      : blob.type.includes('png')
        ? 'png'
        : blob.type.includes('webp')
          ? 'webp'
          : 'jpg';
  const fileName = sanitizeFilename(rawFilename, fallbackExt);

  if (activeLocalAppDirHandle) {
    try {
      const dir = await activeLocalAppDirHandle.getDirectoryHandle(subfolder, { create: true });
      const fileHandle = await dir.getFileHandle(fileName, { create: true });
      const writable = await fileHandle.createWritable();
      await writable.write(blob);
      await writable.close();
      const folderDisplay = activeLocalRootHandle
        ? `${activeLocalRootHandle.name}/${WORKSPACE_FOLDER_NAME}/${subfolder}`
        : `${WORKSPACE_FOLDER_NAME}/${subfolder}`;
      return {
        ok: true,
        provider: 'local-folder',
        fileName,
        folderPath: folderDisplay,
      };
    } catch (err) {
      return {
        ok: false,
        provider: 'local-folder',
        fileName,
        folderPath: `${WORKSPACE_FOLDER_NAME}/${subfolder}`,
        error: err instanceof Error ? err.message : '寫入本機雲端資料夾失敗',
      };
    }
  }

  return {
    ok: false,
    provider: 'none',
    fileName,
    folderPath: '',
    error: '未啟用本機資料夾歸檔',
  };
}
