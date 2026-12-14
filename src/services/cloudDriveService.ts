import type {
  AppWorkspaceState,
  CloudDriveProvider,
  DriveAssetArchiveResult,
  StudyGroup,
} from '../types';

/**
 * Personal Cloud Drive Storage Engine for 「偷卷不揪」
 *
 * Supports two zero-backend ways for users to bind their OWN idle cloud drive:
 * 1. Local Synced Cloud Drive Folder (File System Access API `showDirectoryPicker`):
 *    - Works natively in Edge / Chrome / Brave with Google Drive for Desktop, OneDrive, iCloud, Dropbox.
 *    - Zero OAuth / zero API Key setup! Persists directory handle in IndexedDB for one-click reconnect.
 * 2. Google Drive REST API v3 (`drive.file` scope):
 *    - Works via Google OAuth 2.0 Popup (with user's Google Web Client ID) OR direct OAuth Access Token.
 *    - Creates/reuses `偷卷不揪書院/` + `assets/` + `exports/` directly inside the user's Google Drive.
 *
 * Used in TWO modes:
 * - Solo Personal Drive Mode (`personal-drive`): ALL notes, groups, mind maps, images & PDFs are stored
 *   exclusively on the user's own Cloud Drive (0% Supabase quota used).
 * - Plan A Hybrid Mode (`supabase` + bound Cloud Drive): Lightweight text/JSON syncs in real time via
 *   Supabase, while heavy binary images & exported PDFs archive automatically into the user's own Drive.
 */

const WORKSPACE_FOLDER_NAME = '偷卷不揪書院';
const WORKSPACE_FILE_NAME = 'toujuan-workspace.json';
const ASSETS_SUBFOLDER_NAME = 'assets';
const EXPORTS_SUBFOLDER_NAME = 'exports';

const IDB_NAME = 'toujuan-bujiu-drive-handles-v1';
const IDB_STORE = 'handles';
const IDB_KEY_LOCAL_DIR = 'local-cloud-folder';

const GOOGLE_DRIVE_API = 'https://www.googleapis.com/drive/v3';
const GOOGLE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const GOOGLE_OAUTH_SCOPE =
  'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/userinfo.profile';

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
}

export interface DriveWorkspaceFilePayload {
  readonly schemaVersion: number;
  readonly app: 'toujuan-bujiu';
  readonly savedAt: number;
  readonly darkMode: boolean;
  readonly groups: readonly StudyGroup[];
}

export interface BindDriveSuccess {
  readonly ok: true;
  readonly provider: Exclude<CloudDriveProvider, 'none'>;
  readonly accountLabel: string;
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
  accountLabel: string;
  rootFolderId: string;
  assetsFolderId: string;
  exportsFolderId: string;
  workspaceFileId: string | null;
}

let activeLocalRootHandle: DirectoryHandleLike | null = null;
let activeLocalAppDirHandle: DirectoryHandleLike | null = null;
let activeGoogleRuntime: GoogleDriveRuntime | null = null;

// =============================================================================
// OAuth Popup Callback Helper (runs safely if this page is opened as redirect)
// =============================================================================
export function consumeOAuthPopupCallbackIfPresent(): boolean {
  try {
    if (typeof window === 'undefined' || !window.opener || !window.location.hash) {
      return false;
    }
    const hash = window.location.hash.replace(/^#/, '');
    const params = new URLSearchParams(hash);
    const accessToken = params.get('access_token');
    const state = params.get('state');
    const error = params.get('error');
    if (state !== 'toujuan-gdrive-oauth') {
      return false;
    }
    if (accessToken) {
      window.opener.postMessage(
        { type: 'TOUJUAN_GDRIVE_OAUTH_TOKEN', accessToken },
        window.location.origin,
      );
      window.close();
      return true;
    }
    if (error) {
      window.opener.postMessage(
        { type: 'TOUJUAN_GDRIVE_OAUTH_ERROR', error },
        window.location.origin,
      );
      window.close();
      return true;
    }
  } catch {
    // Ignore cross-origin opener errors
  }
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
  activeLocalRootHandle = null;
  activeLocalAppDirHandle = null;
  activeGoogleRuntime = null;
  if (alsoForgetSavedHandle) {
    void deleteSavedLocalFolderHandle();
  }
}

// =============================================================================
// IndexedDB Persistence for FileSystemDirectoryHandle (Zero-Friction Reconnect)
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
  return {
    schemaVersion: 1,
    app: 'toujuan-bujiu',
    savedAt: Date.now(),
    darkMode: state.darkMode,
    groups: state.groups,
  };
}

function parseWorkspaceJson(rawText: string): DriveWorkspaceFilePayload | null {
  try {
    const parsed = JSON.parse(rawText) as Partial<DriveWorkspaceFilePayload>;
    if (!parsed || !Array.isArray(parsed.groups)) return null;
    return {
      schemaVersion: Number(parsed.schemaVersion || 1),
      app: 'toujuan-bujiu',
      savedAt: Number(parsed.savedAt || Date.now()),
      darkMode: Boolean(parsed.darkMode),
      groups: parsed.groups,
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

/**
 * Compresses large uploaded image data URLs for lightweight Supabase Postgres storage
 * while keeping full-resolution masters archived on the user's own Cloud Drive (Plan A).
 */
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
        const scale = Math.min(1, maxDimension / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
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
// 1. LOCAL SYNCED CLOUD DRIVE FOLDER ADAPTER (Google Drive / OneDrive / iCloud)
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
  // Ensure assets/ and exports/ subfolders exist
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
    accountLabel: '本機同步雲端硬碟資料夾',
    folderName: displayFolder,
    folderId: appDir.name,
    loadedWorkspace: existing,
    message: existing
      ? `已綁定「${displayFolder}」並成功載入既有的 ${existing.groups.filter((g) => !g.isEmpty).length} 個共讀群組！`
      : `已綁定「${displayFolder}」，之後的筆記、圖片與匯出 PDF 將自動同步至您的雲端硬碟資料夾！`,
  };
}

export async function connectLocalCloudFolder(): Promise<BindDriveOutcome> {
  if (!isLocalFolderPickerSupported()) {
    return {
      ok: false,
      error:
        '目前瀏覽器不支援直接存取本機資料夾（建議使用電腦版 Chrome / Microsoft Edge，或改用下方 Google Drive API 綁定）。',
    };
  }
  try {
    const picker = (window as PickerWindow).showDirectoryPicker;
    if (!picker) {
      return { ok: false, error: '目前環境無法開啟資料夾選取視窗。' };
    }
    const handle = await picker({
      id: 'toujuan-cloud-drive',
      mode: 'readwrite',
      startIn: 'documents',
    });
    return await finalizeLocalFolderBind(handle);
  } catch (err) {
    if (err instanceof DOMException) {
      if (err.name === 'AbortError') {
        return { ok: false, error: '已取消選擇雲端硬碟資料夾。' };
      }
      if (err.name === 'SecurityError') {
        return {
          ok: false,
          blockedByIframe: true,
          error:
            '目前位於預覽內嵌視窗（iframe），瀏覽器安全政策禁止直接選取本機資料夾；請將本 HTML 檔下載後直接用 Edge / Chrome 開啟即可免 Key 一鍵綁定，或直接使用下方的 Google Drive API 綁定！',
        };
      }
    }
    const message = err instanceof Error ? err.message : '綁定雲端資料夾失敗，請重試。';
    return { ok: false, error: message };
  }
}

export async function reconnectSavedLocalCloudFolder(): Promise<BindDriveOutcome> {
  const saved = await loadSavedLocalFolderHandle();
  if (!saved) {
    return { ok: false, error: '尚未儲存上次綁定的資料夾，請重新選擇資料夾。' };
  }
  try {
    const currentPerm = saved.queryPermission
      ? await saved.queryPermission({ mode: 'readwrite' })
      : 'granted';
    if (currentPerm !== 'granted' && saved.requestPermission) {
      const requested = await saved.requestPermission({ mode: 'readwrite' });
      if (requested !== 'granted') {
        return { ok: false, error: '未獲得資料夾讀寫授權，請重新授權或另選資料夾。' };
      }
    }
    return await finalizeLocalFolderBind(saved);
  } catch (err) {
    const message = err instanceof Error ? err.message : '重新連接資料夾失敗，請重新選擇。';
    return { ok: false, error: message };
  }
}

// =============================================================================
// 2. GOOGLE DRIVE REST API v3 ADAPTER (OAuth 2.0 Popup OR Direct Access Token)
// =============================================================================
async function gdriveFetch(
  url: string,
  accessToken: string,
  init: RequestInit = {},
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);
  return fetch(url, { ...init, headers });
}

async function parseGoogleError(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as {
      error?: { message?: string; status?: string };
      error_description?: string;
    };
    const msg = data.error?.message || data.error_description;
    if (res.status === 401) {
      return 'Google Drive 授權 Token 已失效或過期，請重新登入授權。';
    }
    if (res.status === 403) {
      return `Google Drive 權限不足（請確認已勾選 drive.file 權限）：${msg || fallback}`;
    }
    return msg || fallback;
  } catch {
    return `${fallback} (HTTP ${res.status})`;
  }
}

async function findOrCreateGoogleFolder(
  accessToken: string,
  name: string,
  parentId?: string,
): Promise<string> {
  const safeName = name.replace(/'/g, "\\'");
  const parentFilter = parentId ? ` and '${parentId}' in parents` : '';
  const query = `mimeType='application/vnd.google-apps.folder' and name='${safeName}' and trashed=false${parentFilter}`;
  const listRes = await gdriveFetch(
    `${GOOGLE_DRIVE_API}/files?q=${encodeURIComponent(query)}&fields=files(id,name)&pageSize=5`,
    accessToken,
  );
  if (!listRes.ok) {
    throw new Error(await parseGoogleError(listRes, `查詢 Google Drive 資料夾「${name}」失敗`));
  }
  const listData = (await listRes.json()) as { files?: { id: string; name: string }[] };
  if (listData.files && listData.files.length > 0) {
    return listData.files[0].id;
  }

  const createRes = await gdriveFetch(`${GOOGLE_DRIVE_API}/files?fields=id,name`, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name,
      mimeType: 'application/vnd.google-apps.folder',
      ...(parentId ? { parents: [parentId] } : {}),
    }),
  });
  if (!createRes.ok) {
    throw new Error(await parseGoogleError(createRes, `建立 Google Drive 資料夾「${name}」失敗`));
  }
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

async function fetchGoogleAccountLabel(accessToken: string): Promise<string> {
  try {
    const aboutRes = await gdriveFetch(
      `${GOOGLE_DRIVE_API}/about?fields=user(displayName,emailAddress)`,
      accessToken,
    );
    if (aboutRes.ok) {
      const about = (await aboutRes.json()) as {
        user?: { displayName?: string; emailAddress?: string };
      };
      if (about.user?.emailAddress) {
        return about.user.displayName
          ? `${about.user.displayName} (${about.user.emailAddress})`
          : about.user.emailAddress;
      }
    }
  } catch {
    // fallback to userinfo
  }
  try {
    const infoRes = await gdriveFetch('https://www.googleapis.com/oauth2/v3/userinfo', accessToken);
    if (infoRes.ok) {
      const info = (await infoRes.json()) as { name?: string; email?: string };
      if (info.email) return info.name ? `${info.name} (${info.email})` : info.email;
    }
  } catch {
    // ignore
  }
  return 'Google Drive 個人雲端硬碟';
}

async function findWorkspaceFileInGoogleDrive(
  accessToken: string,
  rootFolderId: string,
): Promise<string | null> {
  const query = `name='${WORKSPACE_FILE_NAME}' and '${rootFolderId}' in parents and trashed=false`;
  const res = await gdriveFetch(
    `${GOOGLE_DRIVE_API}/files?q=${encodeURIComponent(query)}&fields=files(id,name,modifiedTime)&pageSize=1`,
    accessToken,
  );
  if (!res.ok) return null;
  const data = (await res.json()) as { files?: { id: string }[] };
  return data.files?.[0]?.id ?? null;
}

async function readWorkspaceFromGoogleDrive(
  accessToken: string,
  fileId: string,
): Promise<DriveWorkspaceFilePayload | null> {
  const res = await gdriveFetch(`${GOOGLE_DRIVE_API}/files/${fileId}?alt=media`, accessToken);
  if (!res.ok) return null;
  const text = await res.text();
  return parseWorkspaceJson(text);
}

async function uploadMultipartToGoogleDrive(
  accessToken: string,
  metadata: Record<string, unknown>,
  blob: Blob,
  existingFileId?: string | null,
): Promise<{ readonly id: string; readonly webViewLink?: string }> {
  const boundary = `toujuan_boundary_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const metaPart = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(
    metadata,
  )}\r\n--${boundary}\r\nContent-Type: ${blob.type || 'application/octet-stream'}\r\n\r\n`;
  const closingPart = `\r\n--${boundary}--`;
  const body = new Blob([metaPart, blob, closingPart], {
    type: `multipart/related; boundary=${boundary}`,
  });

  const url = existingFileId
    ? `${GOOGLE_UPLOAD_API}/files/${encodeURIComponent(existingFileId)}?uploadType=multipart&fields=id,webViewLink`
    : `${GOOGLE_UPLOAD_API}/files?uploadType=multipart&fields=id,webViewLink`;

  const res = await gdriveFetch(url, accessToken, {
    method: existingFileId ? 'PATCH' : 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  });

  if (!res.ok) {
    throw new Error(await parseGoogleError(res, '上傳檔案至 Google Drive 失敗'));
  }
  return (await res.json()) as { readonly id: string; readonly webViewLink?: string };
}

export async function connectGoogleDriveWithToken(rawToken: string): Promise<BindDriveOutcome> {
  const accessToken = rawToken.trim().replace(/^Bearer\s+/i, '');
  if (!accessToken) {
    return { ok: false, error: '請填入有效的 Google OAuth Access Token。' };
  }
  try {
    const accountLabel = await fetchGoogleAccountLabel(accessToken);
    const rootFolderId = await findOrCreateGoogleFolder(accessToken, WORKSPACE_FOLDER_NAME);
    const [assetsFolderId, exportsFolderId, workspaceFileId] = await Promise.all([
      findOrCreateGoogleFolder(accessToken, ASSETS_SUBFOLDER_NAME, rootFolderId),
      findOrCreateGoogleFolder(accessToken, EXPORTS_SUBFOLDER_NAME, rootFolderId),
      findWorkspaceFileInGoogleDrive(accessToken, rootFolderId),
    ]);

    const loadedWorkspace = workspaceFileId
      ? await readWorkspaceFromGoogleDrive(accessToken, workspaceFileId)
      : null;

    activeLocalRootHandle = null;
    activeLocalAppDirHandle = null;
    activeGoogleRuntime = {
      accessToken,
      accountLabel,
      rootFolderId,
      assetsFolderId,
      exportsFolderId,
      workspaceFileId,
    };

    return {
      ok: true,
      provider: 'google-drive',
      accountLabel,
      folderName: `Google Drive / ${WORKSPACE_FOLDER_NAME}`,
      folderId: rootFolderId,
      loadedWorkspace,
      message: loadedWorkspace
        ? `已綁定 Google Drive（${accountLabel}），並載入 ${loadedWorkspace.groups.filter((g) => !g.isEmpty).length} 個既有共讀群組！`
        : `已綁定 Google Drive（${accountLabel}），並建立「${WORKSPACE_FOLDER_NAME}」專屬資料夾！`,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Google Drive 綁定失敗。';
    return { ok: false, error: message };
  }
}

export async function connectGoogleDriveWithOAuthPopup(
  rawClientId: string,
): Promise<BindDriveOutcome> {
  const clientId = rawClientId.trim();
  if (!clientId) {
    return { ok: false, error: '請先填入 Google Cloud OAuth 2.0 Web Client ID。' };
  }
  if (typeof window === 'undefined' || !window.location.origin.startsWith('http')) {
    return {
      ok: false,
      error:
        'Google OAuth 彈窗授權需在 http(s) 網址下執行；若您是雙擊本機 HTML 檔開啟，建議直接使用上方的「本機同步雲端資料夾」或貼上 Google Access Token！',
    };
  }

  const redirectUri = `${window.location.origin}${window.location.pathname}`;
  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'token');
  authUrl.searchParams.set('scope', GOOGLE_OAUTH_SCOPE);
  authUrl.searchParams.set('include_granted_scopes', 'true');
  authUrl.searchParams.set('prompt', 'consent');
  authUrl.searchParams.set('state', 'toujuan-gdrive-oauth');

  const popup = window.open(
    authUrl.toString(),
    'toujuan-gdrive-auth',
    'width=520,height=640,menubar=no,toolbar=no,status=no',
  );
  if (!popup) {
    return {
      ok: false,
      error: '瀏覽器攔截了 Google 登入彈窗，請允許彈出式視窗後再試一次。',
    };
  }

  const tokenResult = await new Promise<{ readonly token?: string; readonly error?: string }>(
    (resolve) => {
      let settled = false;
      const finish = (outcome: { readonly token?: string; readonly error?: string }) => {
        if (settled) return;
        settled = true;
        window.removeEventListener('message', onMessage);
        window.clearInterval(pollTimer);
        window.clearTimeout(timeoutTimer);
        resolve(outcome);
      };

      const onMessage = (event: MessageEvent) => {
        if (event.origin !== window.location.origin) return;
        const data = event.data as {
          type?: string;
          accessToken?: string;
          error?: string;
        } | null;
        if (!data) return;
        if (data.type === 'TOUJUAN_GDRIVE_OAUTH_TOKEN' && data.accessToken) {
          finish({ token: data.accessToken });
        } else if (data.type === 'TOUJUAN_GDRIVE_OAUTH_ERROR') {
          finish({ error: `Google 授權未完成：${data.error || 'access_denied'}` });
        }
      };

      const pollTimer = window.setInterval(() => {
        if (popup.closed) {
          finish({ error: 'Google 登入視窗已關閉，授權尚未完成。' });
        }
      }, 450);

      const timeoutTimer = window.setTimeout(() => {
        try {
          popup.close();
        } catch {
          // ignore
        }
        finish({ error: 'Google 授權逾時，請重新點擊綁定。' });
      }, 120000);

      window.addEventListener('message', onMessage);
    },
  );

  if (!tokenResult.token) {
    return { ok: false, error: tokenResult.error || '未能取得 Google 授權 Token。' };
  }
  return connectGoogleDriveWithToken(tokenResult.token);
}

// =============================================================================
// 3. UNIFIED WORKSPACE READ / WRITE & BINARY ASSET VAULTING
// =============================================================================
export async function saveWorkspaceToActiveDrive(
  state: AppWorkspaceState,
): Promise<{ readonly ok: boolean; readonly savedAt?: number; readonly error?: string }> {
  const payload = buildPortableWorkspacePayload(state);
  const jsonString = JSON.stringify(payload, null, 2);

  if (activeLocalAppDirHandle) {
    try {
      const fileHandle = await activeLocalAppDirHandle.getFileHandle(WORKSPACE_FILE_NAME, {
        create: true,
      });
      const writable = await fileHandle.createWritable();
      await writable.write(jsonString);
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
    try {
      const blob = new Blob([jsonString], { type: 'application/json' });
      const metadata = activeGoogleRuntime.workspaceFileId
        ? { name: WORKSPACE_FILE_NAME }
        : {
            name: WORKSPACE_FILE_NAME,
            parents: [activeGoogleRuntime.rootFolderId],
          };
      const uploaded = await uploadMultipartToGoogleDrive(
        activeGoogleRuntime.accessToken,
        metadata,
        blob,
        activeGoogleRuntime.workspaceFileId,
      );
      activeGoogleRuntime.workspaceFileId = uploaded.id;
      return { ok: true, savedAt: payload.savedAt };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : '寫入 Google Drive 失敗',
      };
    }
  }

  return { ok: false, error: '尚未綁定個人雲端硬碟。' };
}

export async function loadWorkspaceFromActiveDrive(): Promise<{
  readonly ok: boolean;
  readonly payload?: DriveWorkspaceFilePayload;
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
        (await findWorkspaceFileInGoogleDrive(
          activeGoogleRuntime.accessToken,
          activeGoogleRuntime.rootFolderId,
        ));
      if (!fileId) {
        return { ok: false, error: 'Google Drive 尚未有「toujuan-workspace.json」存檔。' };
      }
      activeGoogleRuntime.workspaceFileId = fileId;
      const loaded = await readWorkspaceFromGoogleDrive(activeGoogleRuntime.accessToken, fileId);
      if (!loaded) {
        return { ok: false, error: '無法解析 Google Drive 中的工作區檔案。' };
      }
      return { ok: true, payload: loaded };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : '讀取 Google Drive 存檔失敗',
      };
    }
  }

  return { ok: false, error: '尚未綁定個人雲端硬碟。' };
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
        error: err instanceof Error ? err.message : '歸檔檔案至本機雲端資料夾失敗',
      };
    }
  }

  if (activeGoogleRuntime) {
    try {
      const parentId =
        subfolder === 'assets'
          ? activeGoogleRuntime.assetsFolderId
          : activeGoogleRuntime.exportsFolderId;
      const uploaded = await uploadMultipartToGoogleDrive(
        activeGoogleRuntime.accessToken,
        {
          name: fileName,
          parents: [parentId],
        },
        blob,
      );
      return {
        ok: true,
        provider: 'google-drive',
        fileId: uploaded.id,
        fileName,
        folderPath: `Google Drive/${WORKSPACE_FOLDER_NAME}/${subfolder}`,
      };
    } catch (err) {
      return {
        ok: false,
        provider: 'google-drive',
        fileName,
        folderPath: `Google Drive/${WORKSPACE_FOLDER_NAME}/${subfolder}`,
        error: err instanceof Error ? err.message : '歸檔檔案至 Google Drive 失敗',
      };
    }
  }

  return {
    ok: false,
    provider: 'none',
    fileName,
    folderPath: '',
    error: '尚未綁定個人雲端硬碟',
  };
}
