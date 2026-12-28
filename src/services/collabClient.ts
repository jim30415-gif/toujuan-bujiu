import {
  RealtimeClient,
  type RealtimeChannel,
  REALTIME_SUBSCRIBE_STATES,
} from '@supabase/realtime-js';
import type {
  AuthUser,
  CollaboratorPresence,
  MindMapLiveDelta,
  PeerActionKind,
  RemoteCursor,
  StudyGroup,
  SubjectIsland,
  SubjectMindMap,
  SupabaseTestResult,
} from '../types';
import { createBlankSubjectMindMap, ISLAND_SLOTS } from '../data/mockData';
import { compressImageDataUrlForSupabase } from './cloudDriveService';

export const SUPABASE_KEEP_LOCAL_IMAGE_SENTINEL = '__KEEP_LOCAL_IMG__';

export interface AiOutlineSection {
  readonly heading: string;
  readonly points: readonly string[];
}

export interface AiOutlineRelation {
  readonly fromIndex: number;
  readonly toIndex: number;
  readonly label: string;
}

export interface AiPdfOutline {
  readonly title: string;
  readonly sections: readonly AiOutlineSection[];
  readonly relations: readonly AiOutlineRelation[];
}

export type AiPdfParseMode =
  | 'native-inline'
  | 'gemini-files-api'
  | 'text-extract'
  | 'vision-pages';

export interface AiPdfParseResult {
  readonly ok: true;
  readonly source: 'gemini-ai';
  readonly model: string;
  readonly outline: AiPdfOutline;
  readonly parseMode?: AiPdfParseMode;
  readonly notice?: string;
}

export interface BackendHealthStatus {
  readonly online: boolean;
  readonly aiConfigured: boolean;
  readonly onlineConnections: number;
}

export interface AuthSessionPayload {
  readonly token: string;
  readonly user: AuthUser;
  readonly groups: readonly StudyGroup[];
}

export type CollabRealtimeEvent =
  | { readonly type: 'CONNECTING' }
  | { readonly type: 'CONNECTED' }
  | { readonly type: 'DISCONNECTED' }
  | { readonly type: 'ERROR'; readonly message?: string }
  | {
      readonly type: 'ROOM_PRESENCE';
      readonly groupId: string;
      readonly members: readonly CollaboratorPresence[];
      readonly onlineCount: number;
    }
  | { readonly type: 'REMOTE_CURSOR'; readonly cursor: RemoteCursor }
  | {
      readonly type: 'CURSOR_LEAVE';
      readonly userId: string;
      readonly clientId?: string;
      readonly groupId?: string;
      readonly subjectId?: string;
    }
  | {
      readonly type: 'MINDMAP_DELTA';
      readonly senderClientId: string;
      readonly senderUserId: string;
      readonly senderName: string;
      readonly senderAccentToken: CollaboratorPresence['accentToken'];
      readonly groupId: string;
      readonly subjectId: string;
      readonly delta: MindMapLiveDelta;
      readonly updatedAt: number;
    }
  | {
      readonly type: 'MINDMAP_UPDATED';
      readonly senderClientId?: string;
      readonly groupId: string;
      readonly subjectId: string;
      readonly mindMap: SubjectMindMap;
      readonly strippedImageIds?: readonly string[];
      readonly updatedAt: number;
      readonly updatedBy?: {
        readonly id: string;
        readonly name: string;
        readonly sealChar: string;
      };
    }
  | {
      readonly type: 'MINDMAP_SYNC_HINT';
      readonly senderClientId: string;
      readonly groupId: string;
      readonly subjectId: string;
      readonly updatedAt: number;
    }
  | {
      readonly type: 'SUBJECT_ADDED';
      readonly groupId: string;
      readonly subject: SubjectIsland;
    }
  | {
      readonly type: 'SUBJECT_DELETED';
      readonly groupId: string;
      readonly subjectId: string;
    }
  | { readonly type: 'GROUP_UPDATED'; readonly group: StudyGroup }
  | {
      readonly type: 'MINDMAP_ACK';
      readonly groupId: string;
      readonly subjectId: string;
      readonly updatedAt: number;
    };

export interface RealtimeConnectionHandle {
  readonly joinRoom: (
    groupId: string | null,
    subjectId: string | null,
    subjectName?: string | null,
  ) => void;
  readonly sendCursor: (
    groupId: string,
    subjectId: string,
    x: number,
    y: number,
    activity?: { readonly activeNodeId?: string | null; readonly action?: PeerActionKind },
  ) => void;
  readonly sendPeerActivity: (
    groupId: string,
    subjectId: string | null,
    activity: {
      readonly subjectName?: string | null;
      readonly activeNodeId?: string | null;
      readonly action?: PeerActionKind;
    },
  ) => void;
  readonly sendLiveDelta: (
    groupId: string,
    subjectId: string,
    delta: MindMapLiveDelta,
  ) => void;
  readonly sendMindMapPatch: (
    groupId: string,
    subjectId: string,
    mindMap: SubjectMindMap,
  ) => void;
  readonly sendMindMapSyncHint?: (
    groupId: string,
    subjectId: string,
    updatedAt: number,
  ) => void;
  readonly sendSubjectChange?: (
    groupId: string,
    action: 'upsert' | 'delete',
    payload: { readonly subject?: SubjectIsland; readonly subjectId?: string },
  ) => void;
  readonly updateAuth?: (nextToken: string) => void;
  readonly ensureConnected?: () => void;
  readonly reconnect?: () => void;
  readonly close: () => void;
}

/**
 * Resolves the HTTP base URL for the real Node backend.
 * Returns empty string ('') for same-origin http(s) deployments (works with Vite proxy),
 * explicit normalized URL when user supplies one, or null inside standalone file:// / srcdoc sandboxes.
 */
export function resolveApiBaseUrl(customServerUrl: string): string | null {
  const trimmed = customServerUrl.trim().replace(/\/+$/, '');
  if (trimmed) {
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    return `http://${trimmed}`;
  }
  if (typeof window === 'undefined') return null;
  const host = window.location.hostname;
  if (host === 'localhost' || host === '127.0.0.1') {
    return '';
  }
  return null;
}

export function resolveWsUrl(customServerUrl: string, token: string, clientId: string): string | null {
  const base = resolveApiBaseUrl(customServerUrl);
  if (base === null) return null;
  const qs = `token=${encodeURIComponent(token)}&clientId=${encodeURIComponent(clientId)}`;
  if (!base) {
    const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${wsProto}//${window.location.host}/ws?${qs}`;
  }
  const wsBase = base.replace(/^http:/i, 'ws:').replace(/^https:/i, 'wss:');
  return `${wsBase}/ws?${qs}`;
}

async function parseErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const data = (await response.json()) as { message?: string; error?: string; msg?: string; error_description?: string };
    return data.message || data.error_description || data.msg || data.error || fallback;
  } catch {
    return fallback;
  }
}

export async function checkBackendHealth(customServerUrl: string): Promise<BackendHealthStatus> {
  const base = resolveApiBaseUrl(customServerUrl);
  if (base === null) {
    return { online: false, aiConfigured: false, onlineConnections: 0 };
  }
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 2800);
  try {
    const res = await fetch(`${base}/api/health`, {
      method: 'GET',
      signal: controller.signal,
    });
    if (!res.ok) {
      return { online: false, aiConfigured: false, onlineConnections: 0 };
    }
    const data = (await res.json()) as {
      ok?: boolean;
      aiConfigured?: boolean;
      onlineConnections?: number;
    };
    return {
      online: Boolean(data.ok),
      aiConfigured: Boolean(data.aiConfigured),
      onlineConnections: Number(data.onlineConnections || 0),
    };
  } catch {
    return { online: false, aiConfigured: false, onlineConnections: 0 };
  } finally {
    window.clearTimeout(timeout);
  }
}

export async function backendRegister(
  customServerUrl: string,
  payload: {
    readonly email: string;
    readonly password: string;
    readonly displayName: string;
    readonly sealChar: string;
  },
): Promise<AuthSessionPayload> {
  const base = resolveApiBaseUrl(customServerUrl);
  if (base === null) {
    throw new Error('尚未設定遠端共編伺服器網址，請於「連線與 AI 設定」填入伺服器位址或切換至 Supabase 雲端同步。');
  }
  const res = await fetch(`${base}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, '註冊書生帳號失敗'));
  }
  return (await res.json()) as AuthSessionPayload;
}

export async function backendLogin(
  customServerUrl: string,
  payload: { readonly email: string; readonly password: string },
): Promise<AuthSessionPayload> {
  const base = resolveApiBaseUrl(customServerUrl);
  if (base === null) {
    throw new Error('尚未設定遠端共編伺服器網址，請於「連線與 AI 設定」填入伺服器位址或切換至 Supabase 雲端同步。');
  }
  const res = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, '登入帳號失敗'));
  }
  return (await res.json()) as AuthSessionPayload;
}

export async function backendGetMe(
  customServerUrl: string,
  token: string,
): Promise<{ readonly user: AuthUser; readonly groups: readonly StudyGroup[] }> {
  const base = resolveApiBaseUrl(customServerUrl);
  if (base === null) {
    throw new Error('BACKEND_UNAVAILABLE');
  }
  const res = await fetch(`${base}/api/auth/me`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    const err = new Error(await parseErrorMessage(res, '無法載入帳號資料')) as Error & {
      status?: number;
    };
    err.status = res.status;
    throw err;
  }
  return (await res.json()) as { readonly user: AuthUser; readonly groups: readonly StudyGroup[] };
}

export async function backendLogout(customServerUrl: string, token: string): Promise<void> {
  const base = resolveApiBaseUrl(customServerUrl);
  if (base === null) return;
  await fetch(`${base}/api/auth/logout`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  }).catch(() => undefined);
}

export async function backendCreateGroup(
  customServerUrl: string,
  token: string,
  payload: {
    readonly id?: string;
    readonly code?: string;
    readonly name: string;
    readonly sealText: string;
  },
): Promise<StudyGroup> {
  const base = resolveApiBaseUrl(customServerUrl);
  if (base === null) throw new Error('BACKEND_UNAVAILABLE');
  const res = await fetch(`${base}/api/groups`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, '建立群組失敗'));
  }
  const data = (await res.json()) as { readonly group: StudyGroup };
  return data.group;
}

export async function backendDeleteGroup(
  customServerUrl: string,
  token: string,
  groupId: string,
): Promise<void> {
  const base = resolveApiBaseUrl(customServerUrl);
  if (base === null) return;
  await fetch(`${base}/api/groups/${encodeURIComponent(groupId)}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  }).catch(() => undefined);
}

export async function backendJoinGroup(
  customServerUrl: string,
  token: string,
  code: string,
): Promise<StudyGroup> {
  const base = resolveApiBaseUrl(customServerUrl);
  if (base === null) throw new Error('BACKEND_UNAVAILABLE');
  const res = await fetch(`${base}/api/groups/join`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ code }),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, '找不到對應的群組代碼'));
  }
  const data = (await res.json()) as { readonly group: StudyGroup };
  return data.group;
}

export async function backendAddSubject(
  customServerUrl: string,
  token: string,
  groupId: string,
  payload: {
    readonly id?: string;
    readonly name: string;
    readonly variantIndex?: number;
    readonly position?: { readonly x: number; readonly y: number };
    readonly mindMap?: SubjectMindMap;
  },
): Promise<SubjectIsland> {
  const base = resolveApiBaseUrl(customServerUrl);
  if (base === null) throw new Error('BACKEND_UNAVAILABLE');
  const res = await fetch(`${base}/api/groups/${encodeURIComponent(groupId)}/subjects`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, '新增科目空島失敗'));
  }
  const data = (await res.json()) as { readonly subject: SubjectIsland };
  return data.subject;
}

export async function backendSaveMindMap(
  customServerUrl: string,
  token: string,
  clientId: string,
  groupId: string,
  subjectId: string,
  mindMap: SubjectMindMap,
  keepalive = false,
): Promise<{ readonly updatedAt: number }> {
  const base = resolveApiBaseUrl(customServerUrl);
  if (base === null) throw new Error('BACKEND_UNAVAILABLE');
  const res = await fetch(
    `${base}/api/groups/${encodeURIComponent(groupId)}/subjects/${encodeURIComponent(subjectId)}/mindmap`,
    {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        'X-Client-Id': clientId,
      },
      body: JSON.stringify({ mindMap }),
      keepalive,
    },
  );
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, '儲存心智圖失敗'));
  }
  return (await res.json()) as { readonly updatedAt: number };
}

export async function backendParsePdfWithAi(
  customServerUrl: string,
  pdfBase64: string,
  filename: string,
  clientApiKey?: string,
): Promise<AiPdfParseResult> {
  const base = resolveApiBaseUrl(customServerUrl);
  if (base === null) {
    throw new Error('BACKEND_UNAVAILABLE');
  }
  const res = await fetch(`${base}/api/ai/pdf-to-mindmap`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      pdfBase64,
      filename,
      clientApiKey: clientApiKey?.trim() || undefined,
    }),
  });
  if (!res.ok) {
    const err = new Error(await parseErrorMessage(res, 'AI PDF 解析失敗')) as Error & {
      status?: number;
    };
    err.status = res.status;
    throw err;
  }
  return (await res.json()) as AiPdfParseResult;
}

const PDF_MINDMAP_SYSTEM_PROMPT = `你是專業的繁體中文學術閱讀與心智圖架構師。請仔細閱讀這份上傳的 PDF 講義/論文內容，理解其文字、章節標題、公式、表格與核心脈絡，萃取出一份邏輯清晰的心智圖大綱。

請嚴格只回傳純 JSON 物件（繁體中文），不得包含多餘解釋文字，符合以下結構：
{
  "title": "主旨核心標題（18字內）",
  "sections": [
    {
      "heading": "第一層主分支標題（14字內）",
      "points": ["精要子節點1（22字內）", "精要子節點2（22字內）", "精要子節點3（22字內）"]
    }
  ],
  "relations": [
    {
      "fromIndex": 0,
      "toIndex": 1,
      "label": "跨分支因果或比較關聯說明（14字內）"
    }
  ]
}

要求：
1. sections 數量為 3 至 6 個，每個 section 包含 2 至 3 個高資訊密度重點。
2. relations 數量為 1 至 3 條，精準指出不同主分支（依 sections 陣列 0-based 索引）之間的深層邏輯連結。
3. 所有內容必須忠實於上傳的 PDF 實際內容，不得捏造。`;

function parseAiOutlineJson(rawText: string, filename: string): AiPdfOutline {
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();

  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  const jsonSlice =
    firstBrace >= 0 && lastBrace > firstBrace ? cleaned.slice(firstBrace, lastBrace + 1) : cleaned;

  const parsed = JSON.parse(jsonSlice) as {
    title?: string;
    sections?: Array<{ heading?: string; points?: string[] }>;
    relations?: Array<{ fromIndex?: number; toIndex?: number; label?: string }>;
  };

  const sections: AiOutlineSection[] = (Array.isArray(parsed.sections) ? parsed.sections : [])
    .filter(
      (s): s is { heading: string; points?: string[] } =>
        typeof s?.heading === 'string' && s.heading.trim().length > 0,
    )
    .slice(0, 6)
    .map((s) => ({
      heading: s.heading.trim().slice(0, 24),
      points: (Array.isArray(s.points) ? s.points : [])
        .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
        .slice(0, 4)
        .map((p) => p.trim().slice(0, 32)),
    }));

  if (sections.length === 0) {
    throw new Error('AI 未能從此份 PDF 萃取出有效章節結構。');
  }

  const relations: AiOutlineRelation[] = (Array.isArray(parsed.relations) ? parsed.relations : [])
    .filter(
      (r): r is { fromIndex: number; toIndex: number; label: string } =>
        Number.isInteger(r?.fromIndex) &&
        Number.isInteger(r?.toIndex) &&
        (r.fromIndex as number) >= 0 &&
        (r.toIndex as number) >= 0 &&
        (r.fromIndex as number) < sections.length &&
        (r.toIndex as number) < sections.length &&
        r.fromIndex !== r.toIndex &&
        typeof r?.label === 'string' &&
        r.label.trim().length > 0,
    )
    .slice(0, 4)
    .map((r) => ({
      fromIndex: r.fromIndex,
      toIndex: r.toIndex,
      label: r.label.trim().slice(0, 22),
    }));

  return {
    title:
      typeof parsed.title === 'string' && parsed.title.trim()
        ? parsed.title.trim().slice(0, 28)
        : filename.replace(/\.pdf$/i, '').slice(0, 24),
    sections,
    relations,
  };
}

export type DetectedAiProvider = 'gemini' | 'anthropic' | 'openai-compatible';

export function detectAiProvider(apiKey: string, baseUrl?: string): DetectedAiProvider {
  const cleanUrl = (baseUrl || '').trim().toLowerCase();
  const cleanKey = apiKey.trim();
  if (cleanUrl.includes('generativelanguage.googleapis.com')) return 'gemini';
  if (cleanUrl.includes('api.anthropic.com')) return 'anthropic';
  if (!cleanUrl && cleanKey.startsWith('AIza')) return 'gemini';
  if (!cleanUrl && cleanKey.startsWith('sk-ant-')) return 'anthropic';
  return 'openai-compatible';
}

export const GEMINI_INLINE_MAX_BYTES = 14 * 1024 * 1024;
export const GEMINI_FILES_API_MAX_BYTES = 50 * 1024 * 1024;
export const CLAUDE_INLINE_MAX_BYTES = 22 * 1024 * 1024;
export const MAX_PDF_UPLOAD_BYTES = 150 * 1024 * 1024;

export interface UniversalAiPdfRequest {
  readonly pdfBase64?: string;
  readonly pdfFile?: Blob;
  readonly extractedText?: string;
  readonly pageImagesBase64?: readonly string[];
  readonly filename: string;
  readonly apiKey: string;
  readonly baseUrl?: string;
  readonly model?: string;
  readonly onProgress?: (status: string) => void;
}

/**
 * Preserves head (50%), middle (30%), and tail (20%) when document text exceeds character budget
 * so large multi-chapter textbooks retain full structural coverage.
 */
function sampleTextBudget(rawText: string, maxChars: number): string {
  const trimmed = rawText.trim();
  if (trimmed.length <= maxChars) return trimmed;
  const headLen = Math.floor(maxChars * 0.5);
  const midLen = Math.floor(maxChars * 0.3);
  const tailLen = Math.max(0, maxChars - headLen - midLen);
  const midStart = Math.max(headLen, Math.floor((trimmed.length - midLen) / 2));
  return [
    trimmed.slice(0, headLen),
    '\n\n[⋯ 中間略過部分內容，以下為中段重點 ⋯]\n\n',
    trimmed.slice(midStart, midStart + midLen),
    '\n\n[⋯ 以下為後段與結論重點 ⋯]\n\n',
    trimmed.slice(trimmed.length - tailLen),
  ].join('');
}

function isOfficialGeminiHost(baseHost: string): boolean {
  return baseHost.toLowerCase().includes('generativelanguage.googleapis.com');
}

interface GeminiUploadedFile {
  readonly name: string;
  readonly uri: string;
  readonly mimeType: string;
}

async function uploadPdfToGeminiFilesApi(
  pdfFile: Blob,
  apiKey: string,
  baseHost: string,
  onProgress?: (status: string) => void,
): Promise<GeminiUploadedFile> {
  const versionMatch = baseHost.match(/\/(v1(?:beta|alpha)?)(?:\/|$)/i);
  const apiVersion = versionMatch ? versionMatch[1] : 'v1beta';
  const uploadUrl = `https://generativelanguage.googleapis.com/upload/${apiVersion}/files?uploadType=media&key=${encodeURIComponent(
    apiKey,
  )}`;

  const sizeMb = (pdfFile.size / (1024 * 1024)).toFixed(1);
  onProgress?.(`正在透過 Gemini Files API 上傳原始 PDF（${sizeMb} MB）⋯`);

  const uploadRes = await fetch(uploadUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/pdf',
    },
    body: pdfFile,
  });

  if (!uploadRes.ok) {
    const detail = await parseErrorMessage(uploadRes, `HTTP ${uploadRes.status}`);
    throw new Error(`Gemini Files API 上傳失敗（${detail}）`);
  }

  const uploadJson = (await uploadRes.json()) as {
    file?: { name?: string; uri?: string; state?: string; mimeType?: string };
    name?: string;
    uri?: string;
    state?: string;
    mimeType?: string;
  };
  const fileObj = uploadJson.file ?? uploadJson;
  const fileName = fileObj.name || '';
  const fileUri = fileObj.uri || '';
  let state = fileObj.state || 'ACTIVE';

  if (!fileName || !fileUri) {
    throw new Error('Gemini Files API 未回傳有效檔案 URI。');
  }

  // Poll until file processing finishes (typically < 2s for PDFs)
  if (state === 'PROCESSING') {
    onProgress?.('等待 Gemini 雲端完成 PDF 索引處理⋯');
    const statusUrl = `https://generativelanguage.googleapis.com/${apiVersion}/${fileName}?key=${encodeURIComponent(
      apiKey,
    )}`;
    for (let attempt = 0; attempt < 20; attempt += 1) {
      await new Promise((resolve) => window.setTimeout(resolve, 1200));
      const pollRes = await fetch(statusUrl);
      if (!pollRes.ok) break;
      const pollJson = (await pollRes.json()) as { state?: string; error?: { message?: string } };
      state = pollJson.state || 'ACTIVE';
      if (state === 'ACTIVE') break;
      if (state === 'FAILED') {
        throw new Error(pollJson.error?.message || 'Gemini 雲端處理此 PDF 失敗。');
      }
    }
  }

  return {
    name: fileName,
    uri: fileUri,
    mimeType: fileObj.mimeType || 'application/pdf',
  };
}

function deleteGeminiUploadedFileBestEffort(fileName: string, apiKey: string, baseHost: string): void {
  const versionMatch = baseHost.match(/\/(v1(?:beta|alpha)?)(?:\/|$)/i);
  const apiVersion = versionMatch ? versionMatch[1] : 'v1beta';
  const deleteUrl = `https://generativelanguage.googleapis.com/${apiVersion}/${fileName}?key=${encodeURIComponent(
    apiKey,
  )}`;
  void fetch(deleteUrl, { method: 'DELETE' }).catch(() => {
    // Temp files expire automatically after 48h anyway
  });
}

async function callGeminiParts(
  parts: readonly Record<string, unknown>[],
  filename: string,
  apiKey: string,
  customModel?: string,
  customBaseUrl?: string,
): Promise<{ readonly model: string; readonly outline: AiPdfOutline }> {
  const trimmedKey = apiKey.trim();
  const model = customModel?.trim() || 'gemini-2.5-flash';
  const baseHost =
    customBaseUrl?.trim().replace(/\/+$/, '') || 'https://generativelanguage.googleapis.com/v1beta';
  const endpoint = baseHost.includes(':generateContent')
    ? `${baseHost}${baseHost.includes('?') ? '&' : '?'}key=${encodeURIComponent(trimmedKey)}`
    : `${baseHost}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(
        trimmedKey,
      )}`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts }],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.2,
      },
    }),
  });

  if (!response.ok) {
    let detail = '';
    try {
      const errJson = (await response.json()) as { error?: { message?: string } };
      detail = errJson.error?.message || '';
    } catch {
      detail = '';
    }
    throw new Error(
      detail
        ? `AI API 呼叫失敗（HTTP ${response.status}）：${detail}`
        : `AI API 呼叫失敗（HTTP ${response.status}），請檢查您的 API Key 與設定。`,
    );
  }

  const data = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) {
    throw new Error('AI 未回傳有效結構文字，請稍後再試。');
  }

  return {
    model,
    outline: parseAiOutlineJson(rawText, filename),
  };
}

/**
 * Direct Browser Gemini Multimodal PDF parser (inline <=14MB, Files API <=50MB, text/vision fallback).
 */
export async function callGeminiPdfDirect(
  pdfBase64: string,
  filename: string,
  apiKey: string,
  customModel?: string,
  customBaseUrl?: string,
): Promise<AiPdfParseResult> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    throw new Error('請先填入 AI API Key。');
  }
  const cleanBase64 = pdfBase64.replace(/^data:application\/pdf;base64,/, '').trim();
  const { model, outline } = await callGeminiParts(
    [
      {
        inline_data: {
          mime_type: 'application/pdf',
          data: cleanBase64,
        },
      },
      { text: `${PDF_MINDMAP_SYSTEM_PROMPT}\n\n檔名：${filename || 'document.pdf'}` },
    ],
    filename,
    trimmedKey,
    customModel,
    customBaseUrl,
  );

  return {
    ok: true,
    source: 'gemini-ai',
    model,
    outline,
    parseMode: 'native-inline',
    notice: `AI 原生多模態解析完成（${model}）`,
  };
}

/**
 * Uploads a 14MB–50MB PDF directly through Gemini Files API (no base64 inflation) and generates MindMap.
 */
export async function callGeminiPdfViaFilesApi(
  pdfFile: Blob,
  filename: string,
  apiKey: string,
  customModel?: string,
  customBaseUrl?: string,
  onProgress?: (status: string) => void,
): Promise<AiPdfParseResult> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    throw new Error('請先填入 AI API Key。');
  }
  const baseHost =
    customBaseUrl?.trim().replace(/\/+$/, '') || 'https://generativelanguage.googleapis.com/v1beta';
  if (!isOfficialGeminiHost(baseHost)) {
    throw new Error('自訂代理不支援官方 Gemini Files API。');
  }

  const uploaded = await uploadPdfToGeminiFilesApi(pdfFile, trimmedKey, baseHost, onProgress);
  try {
    onProgress?.('AI 正在研讀雲端完整 PDF 並建構心智圖⋯');
    const { model, outline } = await callGeminiParts(
      [
        {
          file_data: {
            mime_type: uploaded.mimeType,
            file_uri: uploaded.uri,
          },
        },
        { text: `${PDF_MINDMAP_SYSTEM_PROMPT}\n\n檔名：${filename || 'document.pdf'}` },
      ],
      filename,
      trimmedKey,
      customModel,
      customBaseUrl,
    );
    return {
      ok: true,
      source: 'gemini-ai',
      model,
      outline,
      parseMode: 'gemini-files-api',
      notice: `AI 大檔原生多模態解析完成（${model} · Files API）`,
    };
  } finally {
    deleteGeminiUploadedFileBestEffort(uploaded.name, trimmedKey, baseHost);
  }
}

/**
 * Provider-agnostic browser AI PDF-to-MindMap caller.
 * Supports:
 * - Google Gemini (AIza...): inline PDF (<=14MB), Files API PDF (<=50MB), text extraction (<=120K chars), or scanned page vision JPEGs
 * - Anthropic Claude (sk-ant-...): native PDF (<=22MB), text extraction (<=90K chars), or scanned page vision JPEGs
 * - OpenAI, OpenRouter, DeepSeek, Groq, xAI, Ollama, or any OpenAI-compatible endpoint: text extraction (<=48K chars) or vision JPEGs
 */
export async function callUniversalAiPdfDirect(
  req: UniversalAiPdfRequest,
): Promise<AiPdfParseResult> {
  const apiKey = req.apiKey.trim();
  const baseUrl = (req.baseUrl || '').trim();
  const customModel = (req.model || '').trim();
  if (!apiKey && !baseUrl) {
    throw new Error('請先設定 AI API Key。');
  }

  const provider = detectAiProvider(apiKey, baseUrl);
  const pageImages = req.pageImagesBase64 ?? [];
  const rawText = (req.extractedText || '').trim();

  if (provider === 'gemini') {
    if (req.pdfBase64) {
      req.onProgress?.('AI 正在原生多模態研讀 PDF 並生成心智圖⋯');
      return callGeminiPdfDirect(req.pdfBase64, req.filename, apiKey, customModel, baseUrl);
    }

    if (req.pdfFile && req.pdfFile.size <= GEMINI_FILES_API_MAX_BYTES) {
      return callGeminiPdfViaFilesApi(
        req.pdfFile,
        req.filename,
        apiKey,
        customModel,
        baseUrl,
        req.onProgress,
      );
    }

    if (rawText.length >= 120) {
      req.onProgress?.('AI 正在分析大型 PDF 全文脈絡並建構心智圖⋯');
      const budgeted = sampleTextBudget(rawText, 120000);
      const { model, outline } = await callGeminiParts(
        [
          {
            text: `${PDF_MINDMAP_SYSTEM_PROMPT}\n\n檔名：${req.filename || 'document.pdf'}\n\n以下為從大型 PDF 擷取的完整內文，請整理為心智圖 JSON：\n\n${budgeted}`,
          },
        ],
        req.filename,
        apiKey,
        customModel,
        baseUrl,
      );
      return {
        ok: true,
        source: 'gemini-ai',
        model,
        outline,
        parseMode: 'text-extract',
        notice: `AI 大檔全文解析完成（${model}）`,
      };
    }

    if (pageImages.length > 0) {
      req.onProgress?.(`AI 正在視覺辨識 ${pageImages.length} 張掃描頁面並建構心智圖⋯`);
      const parts: Record<string, unknown>[] = pageImages.map((imgB64) => ({
        inline_data: {
          mime_type: 'image/jpeg',
          data: imgB64,
        },
      }));
      parts.push({
        text: `${PDF_MINDMAP_SYSTEM_PROMPT}\n\n檔名：${req.filename || 'document.pdf'}\n以上為大型掃描 PDF 的代表性頁面，請綜合整理出完整心智圖 JSON。`,
      });
      const { model, outline } = await callGeminiParts(
        parts,
        req.filename,
        apiKey,
        customModel,
        baseUrl,
      );
      return {
        ok: true,
        source: 'gemini-ai',
        model,
        outline,
        parseMode: 'vision-pages',
        notice: `AI 掃描頁面視覺解析完成（${model} · ${pageImages.length} 頁）`,
      };
    }

    throw new Error('未能從此 PDF 讀取有效文字或頁面內容，請確認檔案未受密碼加密。');
  }

  if (provider === 'anthropic') {
    const model = customModel || 'claude-sonnet-4-20250514';
    const endpoint = baseUrl
      ? baseUrl.endsWith('/messages')
        ? baseUrl
        : `${baseUrl.replace(/\/+$/, '')}/messages`
      : 'https://api.anthropic.com/v1/messages';

    const contentBlocks: Record<string, unknown>[] = [];
    let parseMode: AiPdfParseMode = 'native-inline';
    let notice = `AI 原生多模態解析完成（${model}）`;

    if (req.pdfBase64) {
      req.onProgress?.('AI 正在原生多模態研讀 PDF 並生成心智圖⋯');
      const cleanBase64 = req.pdfBase64.replace(/^data:application\/pdf;base64,/, '').trim();
      contentBlocks.push({
        type: 'document',
        source: {
          type: 'base64',
          media_type: 'application/pdf',
          data: cleanBase64,
        },
      });
      contentBlocks.push({
        type: 'text',
        text: `${PDF_MINDMAP_SYSTEM_PROMPT}\n\n檔名：${req.filename || 'document.pdf'}`,
      });
    } else if (rawText.length >= 120) {
      req.onProgress?.('AI 正在分析大型 PDF 全文脈絡並建構心智圖⋯');
      parseMode = 'text-extract';
      notice = `AI 大檔全文解析完成（${model}）`;
      const budgeted = sampleTextBudget(rawText, 90000);
      contentBlocks.push({
        type: 'text',
        text: `${PDF_MINDMAP_SYSTEM_PROMPT}\n\n檔名：${req.filename || 'document.pdf'}\n\n以下為從大型 PDF 擷取的內文，請整理為心智圖 JSON：\n\n${budgeted}`,
      });
    } else if (pageImages.length > 0) {
      req.onProgress?.(`AI 正在視覺辨識 ${pageImages.length} 張掃描頁面並建構心智圖⋯`);
      parseMode = 'vision-pages';
      notice = `AI 掃描頁面視覺解析完成（${model} · ${pageImages.length} 頁）`;
      pageImages.forEach((imgB64) => {
        contentBlocks.push({
          type: 'image',
          source: {
            type: 'base64',
            media_type: 'image/jpeg',
            data: imgB64,
          },
        });
      });
      contentBlocks.push({
        type: 'text',
        text: `${PDF_MINDMAP_SYSTEM_PROMPT}\n\n檔名：${req.filename || 'document.pdf'}\n以上為大型掃描 PDF 的代表性頁面，請綜合整理出完整心智圖 JSON。`,
      });
    } else {
      throw new Error('未能從此 PDF 讀取有效文字或頁面內容，請確認檔案未受密碼加密。');
    }

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({
        model,
        max_tokens: 2048,
        temperature: 0.2,
        messages: [{ role: 'user', content: contentBlocks }],
      }),
    });

    if (!response.ok) {
      const detail = await parseErrorMessage(response, `HTTP ${response.status}`);
      throw new Error(`AI API 呼叫失敗（${detail}）`);
    }

    const data = (await response.json()) as {
      content?: Array<{ type?: string; text?: string }>;
    };
    const rawResp = data.content?.find((item) => typeof item.text === 'string')?.text;
    if (!rawResp) {
      throw new Error('AI 未回傳有效結構文字，請稍後再試。');
    }

    return {
      ok: true,
      source: 'gemini-ai',
      model,
      outline: parseAiOutlineJson(rawResp, req.filename),
      parseMode,
      notice,
    };
  }

  // OpenAI-compatible (OpenAI, OpenRouter, DeepSeek, Groq, xAI, Ollama, custom proxy)
  const isOpenRouter = !baseUrl && apiKey.startsWith('sk-or-');
  const resolvedBase = (
    baseUrl || (isOpenRouter ? 'https://openrouter.ai/api/v1' : 'https://api.openai.com/v1')
  ).replace(/\/+$/, '');
  const endpoint = resolvedBase.endsWith('/chat/completions')
    ? resolvedBase
    : `${resolvedBase}/chat/completions`;
  const model = customModel || (isOpenRouter ? 'google/gemini-2.5-flash' : 'gpt-4o-mini');

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  let userMessageContent: string | Array<Record<string, unknown>>;
  let parseMode: AiPdfParseMode = 'text-extract';
  let notice = `AI 全文解析完成（${model}）`;

  if (rawText.length >= 120) {
    req.onProgress?.('AI 正在分析 PDF 全文脈絡並建構心智圖⋯');
    const textBody = sampleTextBudget(rawText, 48000);
    userMessageContent = `請根據以下 PDF（檔名：${req.filename || 'document.pdf'}）擷取的內文，回傳純 JSON 心智圖結構：\n\n${textBody}`;
  } else if (pageImages.length > 0) {
    req.onProgress?.(`AI 正在視覺辨識 ${pageImages.length} 張掃描頁面並建構心智圖⋯`);
    parseMode = 'vision-pages';
    notice = `AI 掃描頁面視覺解析完成（${model} · ${pageImages.length} 頁）`;
    userMessageContent = [
      {
        type: 'text',
        text: `請根據以下掃描 PDF（檔名：${req.filename || 'document.pdf'}）的代表性頁面圖片，整理並回傳純 JSON 心智圖結構：`,
      },
      ...pageImages.map((imgB64) => ({
        type: 'image_url',
        image_url: {
          url: `data:image/jpeg;base64,${imgB64}`,
          detail: 'low',
        },
      })),
    ];
  } else {
    throw new Error(
      '未能從此份 PDF 擷取文字或頁面影像，請確認檔案未受密碼加密，或改用支援原生 PDF 的 Gemini / Claude API。',
    );
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model,
      temperature: 0.2,
      messages: [
        { role: 'system', content: PDF_MINDMAP_SYSTEM_PROMPT },
        { role: 'user', content: userMessageContent },
      ],
    }),
  });

  if (!response.ok) {
    const detail = await parseErrorMessage(response, `HTTP ${response.status}`);
    throw new Error(`AI API 呼叫失敗（${detail}）`);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const rawResp = data.choices?.[0]?.message?.content;
  if (!rawResp) {
    throw new Error('AI 未回傳有效結構文字，請稍後再試。');
  }

  return {
    ok: true,
    source: 'gemini-ai',
    model,
    outline: parseAiOutlineJson(rawResp, req.filename),
    parseMode,
    notice,
  };
}

/**
 * Real Backend WebSocket Client with auto-reconnect and automatic room rejoin.
 */
export function createBackendRealtimeConnection(
  customServerUrl: string,
  token: string,
  clientId: string,
  onEvent: (event: CollabRealtimeEvent) => void,
): RealtimeConnectionHandle {
  let ws: WebSocket | null = null;
  let closed = false;
  let reconnectAttempt = 0;
  let reconnectTimer: number | null = null;
  let pingTimer: number | null = null;
  let currentGroupId: string | null = null;
  let currentSubjectId: string | null = null;

  const sendRaw = (payload: Record<string, unknown>) => {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  };

  const connect = () => {
    if (closed) return;
    const url = resolveWsUrl(customServerUrl, token, clientId);
    if (!url) return;

    try {
      ws = new WebSocket(url);
    } catch {
      scheduleReconnect();
      return;
    }

    ws.onopen = () => {
      reconnectAttempt = 0;
      onEvent({ type: 'CONNECTED' });
      if (currentGroupId) {
        sendRaw({
          type: 'JOIN_ROOM',
          groupId: currentGroupId,
          subjectId: currentSubjectId,
        });
      }
      if (pingTimer !== null) window.clearInterval(pingTimer);
      pingTimer = window.setInterval(() => {
        sendRaw({ type: 'PING' });
      }, 25000);
    };

    ws.onmessage = (event) => {
      let data: Record<string, unknown>;
      try {
        data = JSON.parse(String(event.data)) as Record<string, unknown>;
      } catch {
        return;
      }

      if (data.type === 'ROOM_PRESENCE' && typeof data.groupId === 'string') {
        onEvent({
          type: 'ROOM_PRESENCE',
          groupId: data.groupId,
          members: Array.isArray(data.members) ? (data.members as CollaboratorPresence[]) : [],
          onlineCount: Number(data.onlineCount || 0),
        });
      } else if (data.type === 'REMOTE_CURSOR' && typeof data.userId === 'string') {
        onEvent({
          type: 'REMOTE_CURSOR',
          cursor: {
            userId: data.userId,
            name: String(data.name || '共讀書友'),
            sealChar: String(data.sealChar || '墨'),
            accentToken: (data.accentToken as RemoteCursor['accentToken']) || 'mineral-cyan',
            groupId: String(data.groupId || ''),
            subjectId: String(data.subjectId || ''),
            x: Number(data.x || 0),
            y: Number(data.y || 0),
            updatedAt: Number(data.updatedAt || Date.now()),
          },
        });
      } else if (data.type === 'CURSOR_LEAVE' && typeof data.userId === 'string') {
        onEvent({
          type: 'CURSOR_LEAVE',
          userId: data.userId,
          groupId: typeof data.groupId === 'string' ? data.groupId : undefined,
          subjectId: typeof data.subjectId === 'string' ? data.subjectId : undefined,
        });
      } else if (
        data.type === 'MINDMAP_UPDATED' &&
        typeof data.groupId === 'string' &&
        typeof data.subjectId === 'string' &&
        data.mindMap
      ) {
        onEvent({
          type: 'MINDMAP_UPDATED',
          groupId: data.groupId,
          subjectId: data.subjectId,
          mindMap: data.mindMap as SubjectMindMap,
          updatedAt: Number(data.updatedAt || Date.now()),
          updatedBy: data.updatedBy as {
            readonly id: string;
            readonly name: string;
            readonly sealChar: string;
          } | undefined,
        });
      } else if (
        data.type === 'SUBJECT_ADDED' &&
        typeof data.groupId === 'string' &&
        data.subject
      ) {
        onEvent({
          type: 'SUBJECT_ADDED',
          groupId: data.groupId,
          subject: data.subject as SubjectIsland,
        });
      } else if (data.type === 'GROUP_UPDATED' && data.group) {
        onEvent({
          type: 'GROUP_UPDATED',
          group: data.group as StudyGroup,
        });
      } else if (
        data.type === 'MINDMAP_ACK' &&
        typeof data.groupId === 'string' &&
        typeof data.subjectId === 'string'
      ) {
        onEvent({
          type: 'MINDMAP_ACK',
          groupId: data.groupId,
          subjectId: data.subjectId,
          updatedAt: Number(data.updatedAt || Date.now()),
        });
      }
    };

    ws.onclose = (ev) => {
      if (pingTimer !== null) {
        window.clearInterval(pingTimer);
        pingTimer = null;
      }
      onEvent({ type: 'DISCONNECTED' });
      // Do not auto-reconnect on explicit logout or unauthorized token
      if (!closed && ev.code !== 4001 && ev.code !== 4002) {
        scheduleReconnect();
      }
    };

    ws.onerror = () => {
      // onclose handles reconnect
    };
  };

  const scheduleReconnect = () => {
    if (closed) return;
    if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
    const delay = Math.min(12000, 1000 * Math.pow(2, reconnectAttempt));
    reconnectAttempt += 1;
    reconnectTimer = window.setTimeout(connect, delay);
  };

  connect();

  return {
    joinRoom(groupId, subjectId) {
      currentGroupId = groupId;
      currentSubjectId = subjectId;
      sendRaw({ type: 'JOIN_ROOM', groupId, subjectId });
    },
    sendCursor(groupId, subjectId, x, y, activity) {
      sendRaw({
        type: 'CURSOR_MOVE',
        groupId,
        subjectId,
        x,
        y,
        activeNodeId: activity?.activeNodeId ?? null,
        action: activity?.action ?? 'viewing',
      });
    },
    sendPeerActivity(groupId, subjectId, activity) {
      sendRaw({
        type: 'PEER_ACTIVITY',
        groupId,
        subjectId,
        activeNodeId: activity.activeNodeId ?? null,
        action: activity.action ?? 'viewing',
      });
    },
    sendLiveDelta(groupId, subjectId, delta) {
      sendRaw({ type: 'MINDMAP_DELTA', groupId, subjectId, delta });
    },
    sendMindMapPatch(groupId, subjectId, mindMap) {
      sendRaw({ type: 'MINDMAP_PATCH', groupId, subjectId, mindMap });
    },
    reconnect() {
      if (ws) {
        try {
          ws.close(1000, 'Manual reconnect');
        } catch {
          // ignore
        }
      } else if (!closed) {
        connect();
      }
    },
    close() {
      closed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (pingTimer !== null) window.clearInterval(pingTimer);
      if (ws) {
        try {
          ws.close(1000, 'Client disconnect');
        } catch {
          // ignore
        }
        ws = null;
      }
    },
  };
}

// =============================================================================
// Optional Serverless Supabase Adapter (GoTrue + PostgREST + Phoenix Realtime)
// =============================================================================

function normalizeSupabaseUrl(url: string): string {
  return url
    .trim()
    .replace(/^["'`]+|["'`]+$/g, '')
    .replace(/\/+$/, '');
}

export function getBuildInjectedSupabaseConfig(): {
  readonly supabaseUrl: string;
  readonly supabaseAnonKey: string;
  readonly configured: boolean;
} {
  let supabaseUrl = '';
  let supabaseAnonKey = '';
  try {
    if (typeof __BUILD_SUPABASE_URL__ === 'string') {
      supabaseUrl = normalizeSupabaseUrl(__BUILD_SUPABASE_URL__);
    }
    if (typeof __BUILD_SUPABASE_ANON_KEY__ === 'string') {
      supabaseAnonKey = __BUILD_SUPABASE_ANON_KEY__.trim();
    }
  } catch {
    // Ignore when running outside Vite define context
  }
  return {
    supabaseUrl,
    supabaseAnonKey,
    configured: Boolean(supabaseUrl && supabaseAnonKey),
  };
}

export function getSupabaseOAuthCallbackUrl(supabaseUrl: string): string {
  const base = normalizeSupabaseUrl(supabaseUrl);
  if (!/^https:\/\/[^\s"'<>]+$/i.test(base)) return '';
  return `${base}/auth/v1/callback`;
}

function supabaseHeaders(anonKey: string, token?: string): Record<string, string> {
  const headers: Record<string, string> = {
    apikey: anonKey.trim(),
    'Content-Type': 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

class NetworkOfflineOrTimeoutError extends Error {
  readonly isNetworkOrTimeout = true;
  constructor(message: string) {
    super(message);
    this.name = 'NetworkOfflineOrTimeoutError';
  }
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 9000,
): Promise<Response> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new NetworkOfflineOrTimeoutError('目前離線，已暫停雲端請求');
  }
  if (init.keepalive) {
    return await fetch(url, init);
  }
  const controller = new AbortController();
  const timer =
    typeof window !== 'undefined'
      ? window.setTimeout(() => controller.abort(), timeoutMs)
      : setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if ((err as { name?: string })?.name === 'AbortError') {
      throw new NetworkOfflineOrTimeoutError('網路請求逾時');
    }
    throw err;
  } finally {
    if (typeof window !== 'undefined') {
      window.clearTimeout(timer as number);
    } else {
      clearTimeout(timer);
    }
  }
}

function sanitizeAvatarUrl(url?: unknown): string | undefined {
  const s = typeof url === 'string' ? url.trim() : '';
  return /^https:\/\/[^\s"'<>]+$/i.test(s) ? s.slice(0, 512) : undefined;
}

function mapSupabaseUser(
  rawUser: Record<string, unknown>,
  token: string,
  refreshToken?: string,
): AuthUser {
  const meta = (rawUser.user_metadata as Record<string, unknown> | undefined) ?? {};
  const email = String(rawUser.email || '');
  const displayName = String(
    meta.display_name || meta.full_name || meta.name || email.split('@')[0] || '書生',
  ).slice(0, 20);
  const sealChar = Array.from(String(meta.seal_char || displayName || '卷'))[0] || '卷';
  const accentToken =
    (meta.accent_token as AuthUser['accentToken']) || 'cinnabar';
  const avatarUrl = sanitizeAvatarUrl(meta.avatar_url || meta.picture);
  return {
    id: String(rawUser.id || ''),
    email,
    displayName,
    sealChar,
    accentToken,
    ...(avatarUrl ? { avatarUrl } : {}),
    token,
    ...(refreshToken ? { refreshToken } : {}),
  };
}

const LS_SUPABASE_OAUTH_PENDING = 'toujuan_supabase_oauth_pending_v1';
const LS_SUPABASE_OAUTH_RESULT = 'toujuan_supabase_oauth_result_v1';
const SUPABASE_OAUTH_MSG_TYPE = 'TOUJUAN_SUPABASE_OAUTH_RESULT_V1';
const SUPABASE_DRIVE_APPDATA_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';

export interface SupabaseOAuthCallbackPayload {
  readonly ok: boolean;
  readonly accessToken?: string;
  readonly refreshToken?: string;
  readonly providerToken?: string;
  readonly expiresIn?: number;
  readonly error?: string;
}

interface PendingSupabaseOAuthMeta {
  readonly mode: 'popup' | 'redirect';
  readonly includeDriveScope: boolean;
  readonly supabaseUrl: string;
  readonly supabaseAnonKey: string;
  readonly startedAt: number;
}

export type SupabaseGoogleOAuthStartResult =
  | { readonly status: 'success'; readonly payload: SupabaseOAuthCallbackPayload }
  | { readonly status: 'redirected' }
  | { readonly status: 'error'; readonly error: string };

export interface ConsumedSupabaseOAuthCallback {
  readonly handledAsPopup: boolean;
  readonly result?: SupabaseOAuthCallbackPayload;
  readonly includeDriveScope?: boolean;
  readonly supabaseUrl?: string;
  readonly supabaseAnonKey?: string;
}

function readPendingSupabaseOAuth(): PendingSupabaseOAuthMeta | null {
  try {
    const raw = window.localStorage.getItem(LS_SUPABASE_OAUTH_PENDING);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingSupabaseOAuthMeta>;
    if (!parsed || typeof parsed.startedAt !== 'number') return null;
    if (Date.now() - parsed.startedAt > 5 * 60 * 1000) {
      window.localStorage.removeItem(LS_SUPABASE_OAUTH_PENDING);
      return null;
    }
    return {
      mode: parsed.mode === 'popup' ? 'popup' : 'redirect',
      includeDriveScope: parsed.includeDriveScope !== false,
      supabaseUrl: typeof parsed.supabaseUrl === 'string' ? parsed.supabaseUrl : '',
      supabaseAnonKey: typeof parsed.supabaseAnonKey === 'string' ? parsed.supabaseAnonKey : '',
      startedAt: parsed.startedAt,
    };
  } catch {
    return null;
  }
}

function clearPendingSupabaseOAuth(): void {
  try {
    window.localStorage.removeItem(LS_SUPABASE_OAUTH_PENDING);
  } catch {
    // ignore
  }
}

/**
 * Inspects window.location.hash / search on boot for a Supabase OAuth redirect.
 * If this tab is the OAuth popup, relays tokens back to the opener and closes itself;
 * if full-page redirect fallback was used, returns the parsed payload for immediate sign-in.
 */
export function consumeSupabaseOAuthCallbackIfPresent(): ConsumedSupabaseOAuthCallback | null {
  if (typeof window === 'undefined' || !window.location) return null;

  const rawHash = window.location.hash.startsWith('#')
    ? window.location.hash.slice(1)
    : window.location.hash;
  const hashParams = new URLSearchParams(rawHash);
  const queryParams = new URLSearchParams(window.location.search);

  const accessToken = hashParams.get('access_token') || '';
  const refreshToken = hashParams.get('refresh_token') || '';
  const providerToken = hashParams.get('provider_token') || '';
  const expiresInRaw = hashParams.get('expires_in');
  const expiresIn = expiresInRaw ? Number(expiresInRaw) : undefined;

  const oauthError =
    hashParams.get('error_description') ||
    hashParams.get('error') ||
    queryParams.get('error_description') ||
    queryParams.get('error') ||
    '';

  const pending = readPendingSupabaseOAuth();
  const hasSupabaseSession = Boolean(accessToken && refreshToken);
  const hasSupabaseError = Boolean(oauthError && (pending || hashParams.has('error') || queryParams.has('error_code')));

  if (!hasSupabaseSession && !hasSupabaseError) {
    return null;
  }

  // Strip sensitive tokens / OAuth params from the visible URL immediately
  try {
    const cleanUrl = `${window.location.origin}${window.location.pathname}`;
    window.history.replaceState(null, document.title, cleanUrl);
  } catch {
    // ignore history restriction
  }

  const payload: SupabaseOAuthCallbackPayload = hasSupabaseSession
    ? {
        ok: true,
        accessToken,
        refreshToken,
        ...(providerToken ? { providerToken } : {}),
        ...(typeof expiresIn === 'number' && Number.isFinite(expiresIn) ? { expiresIn } : {}),
      }
    : {
        ok: false,
        error: oauthError || 'Google 登入未完成，請再試一次。',
      };

  let hasOpener = false;
  try {
    hasOpener = Boolean(window.opener && window.opener !== window);
  } catch {
    hasOpener = false;
  }

  const isPopup = hasOpener || pending?.mode === 'popup';
  if (isPopup) {
    clearPendingSupabaseOAuth();
    try {
      window.localStorage.setItem(
        LS_SUPABASE_OAUTH_RESULT,
        JSON.stringify({ ts: Date.now(), payload }),
      );
    } catch {
      // ignore storage errors
    }
    if (hasOpener) {
      try {
        window.opener.postMessage(
          { type: SUPABASE_OAUTH_MSG_TYPE, payload },
          window.location.origin,
        );
      } catch {
        // COOP fallback already written to localStorage above
      }
    }
    try {
      window.close();
    } catch {
      // ignore
    }
    return { handledAsPopup: true };
  }

  clearPendingSupabaseOAuth();
  return {
    handledAsPopup: false,
    result: payload,
    includeDriveScope: pending?.includeDriveScope ?? true,
    supabaseUrl: pending?.supabaseUrl || undefined,
    supabaseAnonKey: pending?.supabaseAnonKey || undefined,
  };
}

/**
 * Initiates Supabase Google OAuth via a clean centered popup (with automatic
 * full-page redirect fallback when popups are blocked on mobile/Safari).
 */
export function startSupabaseGoogleOAuth(
  supabaseUrl: string,
  supabaseAnonKey: string,
  options?: {
    readonly includeDriveScope?: boolean;
    readonly loginHint?: string;
  },
): Promise<SupabaseGoogleOAuthStartResult> {
  const base = normalizeSupabaseUrl(supabaseUrl);
  const cleanKey = supabaseAnonKey.trim();
  if (!base || !cleanKey) {
    return Promise.resolve({
      status: 'error',
      error: '請先填入 Supabase Project URL 與 Anon Key。',
    });
  }
  if (typeof window === 'undefined' || !window.location) {
    return Promise.resolve({
      status: 'error',
      error: '目前環境不支援瀏覽器 OAuth 登入。',
    });
  }

  const includeDriveScope = options?.includeDriveScope !== false;
  const redirectTo = window.location.origin;
  const params = new URLSearchParams({
    provider: 'google',
    redirect_to: redirectTo,
    prompt: 'select_account',
  });
  if (includeDriveScope) {
    params.set('scopes', SUPABASE_DRIVE_APPDATA_SCOPE);
  }
  if (options?.loginHint) {
    params.set('login_hint', options.loginHint);
  }

  const authUrl = `${base}/auth/v1/authorize?${params.toString()}`;
  const startedAt = Date.now();

  let inIframe = false;
  try {
    inIframe = window.self !== window.top;
  } catch {
    inIframe = true;
  }

  // In normal top-level browser tabs, direct same-tab redirect avoids Google's
  // COOP `same-origin` header severing popup handles and works reliably on mobile/Safari.
  if (!inIframe) {
    try {
      window.localStorage.removeItem(LS_SUPABASE_OAUTH_RESULT);
      window.localStorage.setItem(
        LS_SUPABASE_OAUTH_PENDING,
        JSON.stringify({
          mode: 'redirect',
          includeDriveScope,
          supabaseUrl: base,
          supabaseAnonKey: cleanKey,
          startedAt,
        } satisfies PendingSupabaseOAuthMeta),
      );
    } catch {
      // ignore storage restriction
    }
    window.location.assign(authUrl);
    return Promise.resolve({ status: 'redirected' });
  }

  // Embedded iframe fallback: open centered popup (Google blocks iframe login)
  try {
    window.localStorage.removeItem(LS_SUPABASE_OAUTH_RESULT);
    window.localStorage.setItem(
      LS_SUPABASE_OAUTH_PENDING,
      JSON.stringify({
        mode: 'popup',
        includeDriveScope,
        supabaseUrl: base,
        supabaseAnonKey: cleanKey,
        startedAt,
      } satisfies PendingSupabaseOAuthMeta),
    );
  } catch {
    // ignore storage restriction
  }

  const popupWidth = 520;
  const popupHeight = 660;
  const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - popupWidth) / 2));
  const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - popupHeight) / 2));
  const popup = window.open(
    authUrl,
    'toujuan_supabase_google_oauth',
    `width=${popupWidth},height=${popupHeight},left=${left},top=${top},resizable=yes,scrollbars=yes`,
  );

  if (!popup) {
    return Promise.resolve({
      status: 'error',
      error: '瀏覽器封鎖了 Google 登入彈出視窗，請允許彈窗或於獨立分頁開啟正式網址。',
    });
  }

  return new Promise<SupabaseGoogleOAuthStartResult>((resolve) => {
    let settled = false;

    const cleanup = () => {
      window.removeEventListener('message', handleMessage);
      window.removeEventListener('storage', handleStorage);
      window.clearInterval(pollTimer);
      window.clearTimeout(timeoutTimer);
    };

    const finish = (outcome: SupabaseGoogleOAuthStartResult) => {
      if (settled) return;
      settled = true;
      cleanup();
      clearPendingSupabaseOAuth();
      try {
        window.localStorage.removeItem(LS_SUPABASE_OAUTH_RESULT);
      } catch {
        // ignore
      }
      resolve(outcome);
    };

    const handlePayload = (payload: SupabaseOAuthCallbackPayload) => {
      if (payload.ok && payload.accessToken) {
        finish({ status: 'success', payload });
      } else {
        finish({
          status: 'error',
          error: payload.error || 'Google 登入失敗，請確認 Supabase 已啟用 Google Provider 並設定正確的 Callback URL。',
        });
      }
    };

    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as {
        readonly type?: string;
        readonly payload?: SupabaseOAuthCallbackPayload;
      } | null;
      if (data?.type === SUPABASE_OAUTH_MSG_TYPE && data.payload) {
        handlePayload(data.payload);
      }
    };

    const checkLocalStorageResult = (): boolean => {
      try {
        const raw = window.localStorage.getItem(LS_SUPABASE_OAUTH_RESULT);
        if (!raw) return false;
        const parsed = JSON.parse(raw) as {
          readonly ts?: number;
          readonly payload?: SupabaseOAuthCallbackPayload;
        };
        if (parsed?.payload && (!parsed.ts || parsed.ts >= startedAt - 2000)) {
          handlePayload(parsed.payload);
          return true;
        }
      } catch {
        // ignore
      }
      return false;
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key === LS_SUPABASE_OAUTH_RESULT) {
        checkLocalStorageResult();
      }
    };

    window.addEventListener('message', handleMessage);
    window.addEventListener('storage', handleStorage);

    // Poll localStorage without aborting on popup.closed (Google's COOP header falsely reports closed=true)
    const pollTimer = window.setInterval(() => {
      checkLocalStorageResult();
    }, 450);

    const timeoutTimer = window.setTimeout(() => {
      finish({ status: 'error', error: 'Google 登入逾時，請再試一次。' });
    }, 180000);
  });
}

/**
 * Verifies Supabase Project URL, Anon Key, Auth reachability (including Google Provider status),
 * and whether `study_groups` / `study_subjects` tables from supabase-schema.sql exist.
 */
export async function testSupabaseConnection(
  supabaseUrl: string,
  anonKey: string,
): Promise<SupabaseTestResult> {
  const base = normalizeSupabaseUrl(supabaseUrl);
  const cleanKey = anonKey.trim();
  if (!base || !cleanKey) {
    return {
      ok: false,
      tablesReady: false,
      message: '請先填入 Supabase Project URL 與 Anon Key。',
    };
  }
  try {
    const authRes = await fetch(`${base}/auth/v1/settings`, {
      method: 'GET',
      headers: supabaseHeaders(cleanKey),
    });
    if (!authRes.ok) {
      const detail = await parseErrorMessage(authRes, '無法驗證 Supabase Anon Key');
      return {
        ok: false,
        tablesReady: false,
        message: `Supabase 連線驗證失敗：${detail}`,
      };
    }

    let emailConfirmEnabled: boolean | undefined;
    let googleOAuthEnabled: boolean | undefined;
    try {
      const settings = (await authRes.json()) as {
        mailer_autoconfirm?: boolean;
        external?: { google?: boolean };
      };
      if (typeof settings.mailer_autoconfirm === 'boolean') {
        emailConfirmEnabled = !settings.mailer_autoconfirm;
      }
      if (typeof settings.external?.google === 'boolean') {
        googleOAuthEnabled = settings.external.google;
      }
    } catch {
      // Ignore settings JSON parsing issues
    }

    const tableRes = await fetch(`${base}/rest/v1/study_groups?select=id&limit=1`, {
      method: 'GET',
      headers: supabaseHeaders(cleanKey),
    });

    if (tableRes.ok) {
      const googleHint =
        googleOAuthEnabled === true
          ? 'Supabase 連線、資料表與 Google 登入皆已就緒，點下方「使用 Google 一鍵登入共編」即可開始！'
          : googleOAuthEnabled === false
            ? 'Supabase 連線與資料表皆已就緒！若要使用 Google 一鍵登入，請於 Supabase → Authentication → Providers → Google 開啟並填入 Client ID 與 Secret。'
            : 'Supabase 連線與資料表皆已就緒，點下方按鈕即可登入啟用多人即時共編！';
      return {
        ok: true,
        tablesReady: true,
        emailConfirmEnabled,
        googleOAuthEnabled,
        message: googleHint,
      };
    }

    const tableText = await tableRes.text().catch(() => '');
    const missingTable =
      tableRes.status === 404 ||
      tableText.includes('42P01') ||
      tableText.includes('PGRST205') ||
      tableText.toLowerCase().includes('does not exist') ||
      tableText.toLowerCase().includes('could not find the table');

    if (missingTable) {
      return {
        ok: true,
        tablesReady: false,
        emailConfirmEnabled,
        googleOAuthEnabled,
        message:
          '已成功連上 Supabase，但尚未建立「偷卷不揪」資料表！請點擊「複製建表 SQL」並貼到 Supabase SQL Editor（確認目標為 Postgres）執行。',
      };
    }

    return {
      ok: true,
      tablesReady: true,
      emailConfirmEnabled,
      googleOAuthEnabled,
      message:
        googleOAuthEnabled === true
          ? '已成功連上 Supabase 且 Google 登入已啟用，點下方即可一鍵共編！'
          : googleOAuthEnabled === false
            ? '已成功連上 Supabase！請於 Supabase → Authentication → Providers → Google 開啟後，即可一鍵用 Google 登入共編。'
            : '已成功連上 Supabase 專案，點下方按鈕即可一鍵登入共編！',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '網路無法連線至 Supabase';
    return {
      ok: false,
      tablesReady: false,
      message: `連線失敗（請確認 Project URL 格式如 https://xxxxx.supabase.co）：${msg}`,
    };
  }
}

interface SupabaseGroupRow {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly seal_text: string;
  readonly created_at: number;
}

interface SupabaseMemberRow {
  readonly group_id: string;
  readonly user_id: string;
  readonly display_name: string;
  readonly seal_char: string;
  readonly accent_token: CollaboratorPresence['accentToken'];
  readonly joined_at: number;
}

interface SupabaseSubjectRow {
  readonly id: string;
  readonly group_id: string;
  readonly name: string;
  readonly variant_index: number;
  readonly pos_x: number;
  readonly pos_y: number;
  readonly mind_map_json: SubjectMindMap;
  readonly created_at: number;
  readonly updated_at: number;
}

async function fetchSupabaseGroups(
  supabaseUrl: string,
  anonKey: string,
  token: string,
): Promise<readonly StudyGroup[]> {
  const base = normalizeSupabaseUrl(supabaseUrl);
  const headers = supabaseHeaders(anonKey, token);

  const [groupsRes, membersRes, subjectsRes] = await Promise.all([
    fetchWithTimeout(`${base}/rest/v1/study_groups?select=*&order=created_at.asc`, { headers }, 9000),
    fetchWithTimeout(`${base}/rest/v1/study_group_members?select=*&order=joined_at.asc`, { headers }, 9000),
    fetchWithTimeout(`${base}/rest/v1/study_subjects?select=*&order=created_at.asc`, { headers }, 9000),
  ]);

  if (!groupsRes.ok) {
    throw new Error(await parseErrorMessage(groupsRes, '無法讀取 Supabase 書院群組，請確認已執行建表 SQL'));
  }

  const groupRows = (await groupsRes.json()) as SupabaseGroupRow[];
  const memberRows = membersRes.ok ? ((await membersRes.json()) as SupabaseMemberRow[]) : [];
  const subjectRows = subjectsRes.ok ? ((await subjectsRes.json()) as SupabaseSubjectRow[]) : [];

  return groupRows.map((g) => ({
    id: g.id,
    code: g.code,
    name: g.name,
    isEmpty: false,
    sealText: g.seal_text,
    syncOrigin: 'supabase' as const,
    createdAt: Number(g.created_at || Date.now()),
    members: memberRows
      .filter((m) => m.group_id === g.id)
      .map((m) => ({
        id: m.user_id,
        name: m.display_name,
        sealChar: m.seal_char,
        accentToken: m.accent_token || 'mineral-cyan',
        lastSeen: Number(m.joined_at || Date.now()),
      })),
    subjects: subjectRows
      .filter((s) => s.group_id === g.id)
      .map((s) => ({
        id: s.id,
        name: s.name,
        variantIndex: Number(s.variant_index || 0),
        position: { x: Number(s.pos_x || 50), y: Number(s.pos_y || 46) },
        createdAt: Number(s.created_at || Date.now()),
        updatedAt: Number(s.updated_at || Date.now()),
        mindMap: s.mind_map_json || createBlankSubjectMindMap(),
      })),
  }));
}

export async function supabaseRegister(
  supabaseUrl: string,
  anonKey: string,
  payload: {
    readonly email: string;
    readonly password: string;
    readonly displayName: string;
    readonly sealChar: string;
  },
): Promise<AuthSessionPayload> {
  const base = normalizeSupabaseUrl(supabaseUrl);
  if (!base || !anonKey.trim()) {
    throw new Error('請先填寫 Supabase Project URL 與 Anon Key。');
  }
  const res = await fetch(`${base}/auth/v1/signup`, {
    method: 'POST',
    headers: supabaseHeaders(anonKey),
    body: JSON.stringify({
      email: payload.email.trim().toLowerCase(),
      password: payload.password,
      data: {
        display_name: payload.displayName.trim() || '書生',
        seal_char: Array.from(payload.sealChar.trim() || '卷')[0] || '卷',
        accent_token: 'cinnabar',
      },
    }),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Supabase 註冊失敗'));
  }
  const data = (await res.json()) as {
    access_token?: string;
    refresh_token?: string;
    user?: Record<string, unknown>;
  };
  if (!data.access_token || !data.user) {
    throw new Error('已送出驗證信，請至信箱點擊確認連結後再登入（或在 Supabase Auth → Providers → Email 關閉 Confirm Email）。');
  }
  const user = mapSupabaseUser(data.user, data.access_token, data.refresh_token);
  const groups = await fetchSupabaseGroups(base, anonKey, data.access_token);
  return { token: data.access_token, user, groups };
}

export async function supabaseLogin(
  supabaseUrl: string,
  anonKey: string,
  payload: { readonly email: string; readonly password: string },
): Promise<AuthSessionPayload> {
  const base = normalizeSupabaseUrl(supabaseUrl);
  if (!base || !anonKey.trim()) {
    throw new Error('請先填寫 Supabase Project URL 與 Anon Key。');
  }
  const res = await fetch(`${base}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: supabaseHeaders(anonKey),
    body: JSON.stringify({
      email: payload.email.trim().toLowerCase(),
      password: payload.password,
    }),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Supabase 登入失敗'));
  }
  const data = (await res.json()) as {
    access_token: string;
    refresh_token?: string;
    user: Record<string, unknown>;
  };
  const user = mapSupabaseUser(data.user, data.access_token, data.refresh_token);
  const groups = await fetchSupabaseGroups(base, anonKey, data.access_token);
  return { token: data.access_token, user, groups };
}

async function supabaseRefreshSession(
  supabaseUrl: string,
  anonKey: string,
  refreshToken: string,
): Promise<AuthSessionPayload> {
  const base = normalizeSupabaseUrl(supabaseUrl);
  const res = await fetch(`${base}/auth/v1/token?grant_type=refresh_token`, {
    method: 'POST',
    headers: supabaseHeaders(anonKey),
    body: JSON.stringify({ refresh_token: refreshToken }),
  });
  if (!res.ok) {
    const err = new Error(await parseErrorMessage(res, 'Supabase 憑證已過期')) as Error & {
      status?: number;
    };
    err.status = res.status;
    throw err;
  }
  const data = (await res.json()) as {
    access_token: string;
    refresh_token?: string;
    user: Record<string, unknown>;
  };
  const user = mapSupabaseUser(
    data.user,
    data.access_token,
    data.refresh_token ?? refreshToken,
  );
  const groups = await fetchSupabaseGroups(base, anonKey, data.access_token);
  return { token: data.access_token, user, groups };
}

export async function supabaseGetMe(
  supabaseUrl: string,
  anonKey: string,
  token: string,
  refreshToken?: string,
): Promise<{ readonly user: AuthUser; readonly groups: readonly StudyGroup[] }> {
  const base = normalizeSupabaseUrl(supabaseUrl);
  const res = await fetch(`${base}/auth/v1/user`, {
    method: 'GET',
    headers: supabaseHeaders(anonKey, token),
  });
  if (!res.ok) {
    if (res.status === 401 && refreshToken) {
      const refreshed = await supabaseRefreshSession(base, anonKey, refreshToken);
      return { user: refreshed.user, groups: refreshed.groups };
    }
    const err = new Error(await parseErrorMessage(res, 'Supabase 憑證失效')) as Error & {
      status?: number;
    };
    err.status = res.status;
    throw err;
  }
  const rawUser = (await res.json()) as Record<string, unknown>;
  const user = mapSupabaseUser(rawUser, token, refreshToken);
  const groups = await fetchSupabaseGroups(base, anonKey, token);
  return { user, groups };
}

export async function supabaseLogout(
  supabaseUrl: string,
  anonKey: string,
  token: string,
): Promise<void> {
  const base = normalizeSupabaseUrl(supabaseUrl);
  if (!base || !anonKey.trim()) return;
  await fetch(`${base}/auth/v1/logout`, {
    method: 'POST',
    headers: supabaseHeaders(anonKey, token),
  }).catch(() => undefined);
}

export async function supabaseCreateGroup(
  supabaseUrl: string,
  anonKey: string,
  user: AuthUser,
  payload: { readonly id: string; readonly code: string; readonly name: string; readonly sealText: string },
): Promise<StudyGroup> {
  const base = normalizeSupabaseUrl(supabaseUrl);
  const headers = { ...supabaseHeaders(anonKey, user.token), Prefer: 'return=representation' };
  const now = Date.now();
  const groupRes = await fetch(`${base}/rest/v1/study_groups`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      id: payload.id,
      code: payload.code,
      name: payload.name,
      seal_text: payload.sealText,
      owner_id: user.id,
      created_at: now,
    }),
  });
  if (!groupRes.ok) {
    const err = new Error(await parseErrorMessage(groupRes, '建立 Supabase 群組失敗')) as Error & {
      status?: number;
    };
    err.status = groupRes.status;
    throw err;
  }

  const memberRes = await fetch(`${base}/rest/v1/study_group_members`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      group_id: payload.id,
      user_id: user.id,
      display_name: user.displayName,
      seal_char: user.sealChar,
      accent_token: user.accentToken,
      joined_at: now,
    }),
  });
  if (!memberRes.ok) {
    throw new Error(await parseErrorMessage(memberRes, '寫入群組成員紀錄失敗'));
  }

  return {
    id: payload.id,
    code: payload.code,
    name: payload.name,
    isEmpty: false,
    sealText: payload.sealText,
    syncOrigin: 'supabase',
    createdAt: now,
    members: [
      {
        id: user.id,
        name: user.displayName,
        sealChar: user.sealChar,
        accentToken: user.accentToken,
        lastSeen: now,
      },
    ],
    subjects: [],
  };
}

export async function supabaseDeleteGroup(
  supabaseUrl: string,
  anonKey: string,
  user: AuthUser,
  groupId: string,
): Promise<void> {
  const base = normalizeSupabaseUrl(supabaseUrl);
  const headers = supabaseHeaders(anonKey, user.token);
  // Owners delete the group (cascading members & subjects via FK); non-owners leave cleanly if permitted.
  const delGroupRes = await fetch(
    `${base}/rest/v1/study_groups?id=eq.${encodeURIComponent(groupId)}`,
    {
      method: 'DELETE',
      headers,
    },
  );
  if (!delGroupRes.ok) {
    throw new Error(await parseErrorMessage(delGroupRes, '移除 Supabase 群組失敗'));
  }
}

export async function supabaseJoinGroup(
  supabaseUrl: string,
  anonKey: string,
  user: AuthUser,
  code: string,
): Promise<StudyGroup> {
  const base = normalizeSupabaseUrl(supabaseUrl);
  const rpcRes = await fetchWithTimeout(
    `${base}/rest/v1/rpc/join_study_group_by_code`,
    {
      method: 'POST',
      headers: supabaseHeaders(anonKey, user.token),
      body: JSON.stringify({
        p_code: code.trim().toUpperCase(),
        p_display_name: user.displayName,
        p_seal_char: user.sealChar,
        p_accent_token: user.accentToken,
      }),
    },
    8000,
  );
  if (!rpcRes.ok) {
    throw new Error(await parseErrorMessage(rpcRes, '無法透過代碼加入 Supabase 群組'));
  }
  const groupId = (await rpcRes.json()) as string | null;
  if (!groupId) {
    throw new Error(`找不到代碼「${code.trim().toUpperCase()}」的共讀群組。`);
  }
  const groups = await fetchSupabaseGroups(base, anonKey, user.token);
  const found = groups.find((g) => g.id === groupId);
  if (!found) {
    throw new Error('已加入群組但無法讀取群組內容。');
  }
  return found;
}

export async function supabaseAddSubject(
  supabaseUrl: string,
  anonKey: string,
  token: string,
  groupId: string,
  subject: SubjectIsland,
): Promise<SubjectIsland> {
  const base = normalizeSupabaseUrl(supabaseUrl);
  const slot = subject.position || ISLAND_SLOTS[0];
  const res = await fetchWithTimeout(
    `${base}/rest/v1/study_subjects`,
    {
      method: 'POST',
      headers: { ...supabaseHeaders(anonKey, token), Prefer: 'return=representation' },
      body: JSON.stringify({
        id: subject.id,
        group_id: groupId,
        name: subject.name,
        variant_index: subject.variantIndex,
        pos_x: slot.x,
        pos_y: slot.y,
        mind_map_json: subject.mindMap,
        created_at: subject.createdAt,
        updated_at: subject.updatedAt,
      }),
    },
    8000,
  );
  if (!res.ok) {
    const err = new Error(await parseErrorMessage(res, '新增 Supabase 科目失敗')) as Error & {
      status?: number;
    };
    err.status = res.status;
    throw err;
  }
  return subject;
}

export async function supabaseSaveMindMap(
  supabaseUrl: string,
  anonKey: string,
  token: string,
  groupId: string,
  subjectId: string,
  mindMap: SubjectMindMap,
  keepalive = false,
): Promise<{ readonly updatedAt: number; readonly matchedRows?: number }> {
  const base = normalizeSupabaseUrl(supabaseUrl);
  const updatedAt = Date.now();
  const headers = keepalive
    ? supabaseHeaders(anonKey, token)
    : { ...supabaseHeaders(anonKey, token), Prefer: 'return=representation' };
  const res = await fetchWithTimeout(
    `${base}/rest/v1/study_subjects?id=eq.${encodeURIComponent(subjectId)}&group_id=eq.${encodeURIComponent(groupId)}`,
    {
      method: 'PATCH',
      headers,
      keepalive,
      body: JSON.stringify({
        mind_map_json: mindMap,
        updated_at: updatedAt,
      }),
    },
    8000,
  );
  if (!res.ok) {
    const err = new Error(await parseErrorMessage(res, '儲存 Supabase 心智圖失敗')) as Error & {
      status?: number;
    };
    err.status = res.status;
    throw err;
  }
  if (!keepalive) {
    try {
      const rows = (await res.json()) as unknown;
      if (Array.isArray(rows)) {
        return { updatedAt, matchedRows: rows.length };
      }
    } catch {
      // Ignore empty body responses
    }
  }
  return { updatedAt };
}

export async function supabaseSaveSubjectPosition(
  supabaseUrl: string,
  anonKey: string,
  user: AuthUser,
  subjectId: string,
  position: { readonly x: number; readonly y: number },
): Promise<void> {
  const base = normalizeSupabaseUrl(supabaseUrl);
  await fetchWithTimeout(
    `${base}/rest/v1/study_subjects?id=eq.${encodeURIComponent(subjectId)}`,
    {
      method: 'PATCH',
      headers: supabaseHeaders(anonKey, user.token),
      body: JSON.stringify({
        pos_x: Number(position.x.toFixed(2)),
        pos_y: Number(position.y.toFixed(2)),
        updated_at: Date.now(),
      }),
    },
    7000,
  ).catch(() => undefined);
}

export async function supabaseUpdateGroup(
  supabaseUrl: string,
  anonKey: string,
  user: AuthUser,
  groupId: string,
  patch: { readonly name?: string; readonly sealText?: string },
): Promise<void> {
  const base = normalizeSupabaseUrl(supabaseUrl);
  const body: Record<string, unknown> = {};
  if (patch.name !== undefined) body.name = patch.name;
  if (patch.sealText !== undefined) body.seal_text = patch.sealText;
  if (Object.keys(body).length === 0) return;
  await fetchWithTimeout(
    `${base}/rest/v1/study_groups?id=eq.${encodeURIComponent(groupId)}`,
    {
      method: 'PATCH',
      headers: supabaseHeaders(anonKey, user.token),
      body: JSON.stringify(body),
    },
    8000,
  ).catch(() => undefined);
}

export async function supabaseUpdateSubjectMeta(
  supabaseUrl: string,
  anonKey: string,
  user: AuthUser,
  subjectId: string,
  patch: { readonly name?: string; readonly variantIndex?: number },
): Promise<void> {
  const base = normalizeSupabaseUrl(supabaseUrl);
  const body: Record<string, unknown> = { updated_at: Date.now() };
  if (patch.name !== undefined) body.name = patch.name;
  if (typeof patch.variantIndex === 'number') body.variant_index = patch.variantIndex;
  await fetchWithTimeout(
    `${base}/rest/v1/study_subjects?id=eq.${encodeURIComponent(subjectId)}`,
    {
      method: 'PATCH',
      headers: supabaseHeaders(anonKey, user.token),
      body: JSON.stringify(body),
    },
    8000,
  ).catch(() => undefined);
}

export async function supabaseDeleteSubject(
  supabaseUrl: string,
  anonKey: string,
  user: AuthUser,
  subjectId: string,
): Promise<void> {
  const base = normalizeSupabaseUrl(supabaseUrl);
  await fetchWithTimeout(
    `${base}/rest/v1/study_subjects?id=eq.${encodeURIComponent(subjectId)}`,
    {
      method: 'DELETE',
      headers: supabaseHeaders(anonKey, user.token),
    },
    8000,
  ).catch(() => undefined);
}

function generateUniqueCollabCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let result = '';
  for (let i = 0; i < 6; i += 1) {
    result += chars[Math.floor(Math.random() * chars.length)];
  }
  return result;
}

function isSupabaseDuplicateError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  const status = (err as { status?: number })?.status;
  return (
    status === 409 ||
    msg.includes('23505') ||
    msg.includes('duplicate key') ||
    msg.includes('already exists') ||
    msg.includes('unique constraint')
  );
}

async function prepareMindMapForSupabase(mindMap: SubjectMindMap): Promise<SubjectMindMap> {
  if (!mindMap.images || mindMap.images.length === 0) return mindMap;
  const compressedImages = await Promise.all(
    mindMap.images.map(async (img) => {
      if (!img.src || !img.src.startsWith('data:image/')) return img;
      try {
        const slimSrc = await compressImageDataUrlForSupabase(img.src);
        return slimSrc === img.src ? img : { ...img, src: slimSrc };
      } catch {
        return img;
      }
    }),
  );
  return { ...mindMap, images: compressedImages };
}

export interface SupabaseUpsertGroupOutcome {
  readonly group: StudyGroup;
  readonly action: 'created' | 'updated';
  readonly codeChanged: boolean;
  readonly uploadedSubjects: number;
}

/**
 * Safely uploads (creates or updates) a local or Google-Drive StudyGroup and ALL of its
 * subjects & mind maps into Supabase Postgres so collaborators can immediately co-edit.
 * Automatically handles duplicate room codes, primary-key ID collisions, and large inline images.
 */
export async function supabaseUpsertGroupWithSubjects(
  supabaseUrl: string,
  anonKey: string,
  user: AuthUser,
  localGroup: StudyGroup,
  existingRemoteGroups: readonly StudyGroup[],
  onProgress?: (status: string) => void,
): Promise<SupabaseUpsertGroupOutcome> {
  const normalizedCode = (localGroup.code || '').trim().toUpperCase();
  const matchedRemote =
    existingRemoteGroups.find((g) => g.id === localGroup.id) ??
    (normalizedCode
      ? existingRemoteGroups.find((g) => g.code.trim().toUpperCase() === normalizedCode)
      : undefined);

  let targetGroup: StudyGroup;
  let action: 'created' | 'updated';
  let codeChanged = false;

  if (matchedRemote) {
    action = 'updated';
    targetGroup = {
      ...matchedRemote,
      name: localGroup.name || matchedRemote.name,
      sealText: localGroup.sealText || matchedRemote.sealText,
      themeColor: localGroup.themeColor ?? matchedRemote.themeColor,
      iconKey: localGroup.iconKey ?? matchedRemote.iconKey,
      syncOrigin: 'supabase',
    };
    if (localGroup.name && localGroup.name !== matchedRemote.name) {
      await supabaseUpdateGroup(supabaseUrl, anonKey, user, matchedRemote.id, {
        name: localGroup.name,
        sealText: localGroup.sealText || matchedRemote.sealText,
      });
    }
  } else {
    action = 'created';
    let candidateId =
      localGroup.id && !localGroup.id.startsWith('grp-empty-')
        ? localGroup.id
        : `grp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    let candidateCode = normalizedCode || generateUniqueCollabCode();
    let created: StudyGroup | null = null;
    let lastError: unknown = null;

    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        onProgress?.(
          attempt === 0
            ? `正在建立共編房間「${localGroup.name}」⋯`
            : `房間代碼已存在，正在自動配發新代碼並建立「${localGroup.name}」⋯`,
        );
        created = await supabaseCreateGroup(supabaseUrl, anonKey, user, {
          id: candidateId,
          code: candidateCode,
          name: localGroup.name || '未命名共編空間',
          sealText: localGroup.sealText || Array.from(localGroup.name || 'N')[0] || 'N',
        });
        break;
      } catch (err) {
        lastError = err;
        if (!isSupabaseDuplicateError(err)) {
          throw err;
        }
        candidateId = `grp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        candidateCode = generateUniqueCollabCode();
        codeChanged = true;
      }
    }

    if (!created) {
      throw lastError instanceof Error ? lastError : new Error('建立 Supabase 共編群組失敗');
    }

    targetGroup = {
      ...created,
      themeColor: localGroup.themeColor,
      iconKey: localGroup.iconKey,
      syncOrigin: 'supabase',
    };
  }

  const existingRemoteSubjects = matchedRemote?.subjects ?? [];
  const usedRemoteSubjectIds = new Set<string>();
  const uploadedSubjectsList: SubjectIsland[] = [];
  const totalSubjects = localGroup.subjects.length;

  for (let i = 0; i < totalSubjects; i += 1) {
    const rawSubj = localGroup.subjects[i];
    onProgress?.(
      `正在上傳「${targetGroup.name}」科目（${i + 1} / ${totalSubjects}）：${rawSubj.name}⋯`,
    );

    const preparedMindMap = await prepareMindMapForSupabase(rawSubj.mindMap);
    const matchingRemoteSubj =
      existingRemoteSubjects.find(
        (rs) => rs.id === rawSubj.id && !usedRemoteSubjectIds.has(rs.id),
      ) ??
      existingRemoteSubjects.find(
        (rs) => rs.name.trim() === rawSubj.name.trim() && !usedRemoteSubjectIds.has(rs.id),
      );

    if (matchingRemoteSubj) {
      usedRemoteSubjectIds.add(matchingRemoteSubj.id);
      const saveRes = await supabaseSaveMindMap(
        supabaseUrl,
        anonKey,
        user.token,
        targetGroup.id,
        matchingRemoteSubj.id,
        preparedMindMap,
      );
      await supabaseUpdateSubjectMeta(supabaseUrl, anonKey, user, matchingRemoteSubj.id, {
        name: rawSubj.name,
        variantIndex: rawSubj.variantIndex,
      });
      if (rawSubj.position) {
        await supabaseSaveSubjectPosition(
          supabaseUrl,
          anonKey,
          user,
          matchingRemoteSubj.id,
          rawSubj.position,
        );
      }
      uploadedSubjectsList.push({
        ...rawSubj,
        id: matchingRemoteSubj.id,
        updatedAt: saveRes.updatedAt,
        mindMap: preparedMindMap,
      });
      continue;
    }

    // Insert brand-new subject into Supabase, auto-regenerating ID if primary key collides
    let candidateSubjId = rawSubj.id || `subj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    let insertedSubj: SubjectIsland | null = null;
    let lastSubjErr: unknown = null;

    for (let attempt = 0; attempt < 4; attempt += 1) {
      try {
        const subjectToInsert: SubjectIsland = {
          ...rawSubj,
          id: candidateSubjId,
          mindMap: preparedMindMap,
          updatedAt: Date.now(),
        };
        insertedSubj = await supabaseAddSubject(
          supabaseUrl,
          anonKey,
          user.token,
          targetGroup.id,
          subjectToInsert,
        );
        break;
      } catch (err) {
        lastSubjErr = err;
        if (!isSupabaseDuplicateError(err)) {
          throw err;
        }
        candidateSubjId = `subj-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      }
    }

    if (!insertedSubj) {
      throw lastSubjErr instanceof Error
        ? lastSubjErr
        : new Error(`上傳科目「${rawSubj.name}」至 Supabase 失敗`);
    }
    usedRemoteSubjectIds.add(insertedSubj.id);
    uploadedSubjectsList.push(insertedSubj);
  }

  // Keep any untouched remote-only subjects in this matched group so collaborators' other subjects aren't lost
  const preservedRemoteOnlySubjects = existingRemoteSubjects.filter(
    (rs) => !usedRemoteSubjectIds.has(rs.id),
  );

  return {
    group: {
      ...targetGroup,
      subjects: [...uploadedSubjectsList, ...preservedRemoteOnlySubjects],
      syncOrigin: 'supabase',
    },
    action,
    codeChanged,
    uploadedSubjects: uploadedSubjectsList.length,
  };
}

/**
 * Checks if a Supabase JWT access token is expired or within `bufferSec` seconds of expiring.
 */
export function isJwtExpiringSoon(token: string, bufferSec = 300): boolean {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return false;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = atob(base64);
    const payload = JSON.parse(json) as { exp?: number };
    if (typeof payload.exp !== 'number') return false;
    return payload.exp * 1000 <= Date.now() + bufferSec * 1000;
  } catch {
    return false;
  }
}

/**
 * Refreshes a Supabase Auth access token using the stored refresh token without requiring full reload.
 */
export async function supabaseRefreshAccessToken(
  supabaseUrl: string,
  anonKey: string,
  refreshToken: string,
): Promise<AuthUser | null> {
  const base = normalizeSupabaseUrl(supabaseUrl);
  if (!base || !anonKey.trim() || !refreshToken.trim()) return null;
  try {
    const res = await fetchWithTimeout(
      `${base}/auth/v1/token?grant_type=refresh_token`,
      {
        method: 'POST',
        headers: supabaseHeaders(anonKey),
        body: JSON.stringify({ refresh_token: refreshToken }),
      },
      8000,
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      access_token?: string;
      refresh_token?: string;
      user?: Record<string, unknown>;
    };
    if (!data.access_token || !data.user) return null;
    return mapSupabaseUser(
      data.user,
      data.access_token,
      data.refresh_token ?? refreshToken,
    );
  } catch {
    return null;
  }
}

/**
 * Fetches a single subject row (including full mind_map_json and images) from Supabase PostgREST.
 */
export async function supabaseFetchSubject(
  supabaseUrl: string,
  anonKey: string,
  token: string,
  subjectId: string,
): Promise<SubjectIsland | null> {
  const base = normalizeSupabaseUrl(supabaseUrl);
  if (!base || !anonKey.trim() || !token || !subjectId) return null;
  try {
    const res = await fetchWithTimeout(
      `${base}/rest/v1/study_subjects?id=eq.${encodeURIComponent(subjectId)}&select=*&limit=1`,
      {
        method: 'GET',
        headers: supabaseHeaders(anonKey, token),
      },
      7000,
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as SupabaseSubjectRow[];
    const row = rows[0];
    if (!row || !row.id) return null;
    return {
      id: row.id,
      name: row.name,
      variantIndex: Number(row.variant_index || 0),
      position: { x: Number(row.pos_x || 50), y: Number(row.pos_y || 46) },
      createdAt: Number(row.created_at || Date.now()),
      updatedAt: Number(row.updated_at || Date.now()),
      mindMap: row.mind_map_json || createBlankSubjectMindMap(),
    };
  } catch {
    return null;
  }
}

/**
 * Fetches all subjects belonging to a single Supabase group so entering a room hub
 * immediately displays teammates' newest subjects and mind-map edits without manual syncing.
 */
export async function supabaseFetchGroupSubjects(
  supabaseUrl: string,
  anonKey: string,
  token: string,
  groupId: string,
): Promise<readonly SubjectIsland[] | null> {
  const base = normalizeSupabaseUrl(supabaseUrl);
  if (!base || !anonKey.trim() || !token || !groupId) return null;
  try {
    const res = await fetchWithTimeout(
      `${base}/rest/v1/study_subjects?group_id=eq.${encodeURIComponent(groupId)}&select=*&order=created_at.asc`,
      {
        method: 'GET',
        headers: supabaseHeaders(anonKey, token),
      },
      7000,
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as SupabaseSubjectRow[];
    if (!Array.isArray(rows)) return null;
    return rows
      .filter((row) => Boolean(row && row.id))
      .map((row) => ({
        id: row.id,
        name: row.name,
        variantIndex: Number(row.variant_index || 0),
        position: { x: Number(row.pos_x || 50), y: Number(row.pos_y || 46) },
        createdAt: Number(row.created_at || Date.now()),
        updatedAt: Number(row.updated_at || Date.now()),
        mindMap: row.mind_map_json || createBlankSubjectMindMap(),
      }));
  } catch {
    return null;
  }
}

/**
 * Prepares a SubjectMindMap for low-latency WebSocket broadcast under Supabase Realtime's 256 KB
 * frame limit by replacing large inline base64 images with a lightweight sentinel.
 */
function stripHeavyImagesForBroadcast(mindMap: SubjectMindMap): {
  readonly mindMap: SubjectMindMap;
  readonly strippedImageIds: readonly string[];
  readonly tooLarge: boolean;
} {
  const strippedImageIds: string[] = [];
  const slimImages = (mindMap.images ?? []).map((img) => {
    if (img.src && img.src.startsWith('data:image/') && img.src.length > 24000) {
      strippedImageIds.push(img.id);
      return { ...img, src: SUPABASE_KEEP_LOCAL_IMAGE_SENTINEL };
    }
    return img;
  });

  const slimMap: SubjectMindMap =
    strippedImageIds.length > 0 ? { ...mindMap, images: slimImages } : mindMap;

  let tooLarge = false;
  try {
    if (JSON.stringify(slimMap).length > 180000) {
      tooLarge = true;
    }
  } catch {
    tooLarge = true;
  }

  return { mindMap: slimMap, strippedImageIds, tooLarge };
}

/**
 * Official @supabase/realtime-js dual-channel Realtime connection:
 *  - Channel 1 (`toujuan-room-<groupId>`): Ultra-low-latency Broadcast (cursors, live dragging,
 *    live resizing, live typing, live drawing strokes, structural patches) + Presence CRDT sync.
 *  - Channel 2 (`toujuan-db-<groupId>`): Independent Postgres Changes listener on `study_subjects`
 *    so Broadcast & Presence ALWAYS work even if database replication isn't enabled yet.
 */
export function createSupabaseRealtimeConnection(
  supabaseUrl: string,
  anonKey: string,
  user: AuthUser,
  clientId: string,
  onEvent: (event: CollabRealtimeEvent) => void,
  getFreshToken?: () => Promise<string | null>,
): RealtimeConnectionHandle {
  const base = normalizeSupabaseUrl(supabaseUrl);
  const wsEndpoint = `${base.replace(/^https:/i, 'wss:').replace(/^http:/i, 'ws:')}/realtime/v1`;
  const presenceKey = `${user.id}:${clientId}`;

  let closed = false;
  let currentToken = user.token;
  let currentGroupId: string | null = null;
  let currentSubjectId: string | null = null;
  let currentSubjectName: string | null = null;
  let currentActiveNodeId: string | null = null;
  let currentAction: PeerActionKind = 'viewing';
  let roomChannel: RealtimeChannel | null = null;
  let dbChannel: RealtimeChannel | null = null;
  let roomSubscribed = false;
  let subscribeGeneration = 0;
  let retryJoinTimer: number | null = null;
  let trackThrottleTimer: number | null = null;
  let lastTrackAt = 0;
  let lastTrackedSignature = '';

  onEvent({ type: 'CONNECTING' });

  const client = new RealtimeClient(wsEndpoint, {
    params: {
      apikey: anonKey.trim(),
      eventsPerSecond: 20,
    },
    heartbeatIntervalMs: 15000,
    timeout: 15000,
    accessToken: async () => {
      if (getFreshToken) {
        const fresh = await getFreshToken().catch(() => null);
        if (fresh) {
          currentToken = fresh;
          return fresh;
        }
      }
      return currentToken;
    },
  });

  if (currentToken) {
    void client.setAuth(currentToken);
  }
  client.connect();

  /**
   * Prevents `@supabase/realtime-js` from silently falling back to HTTP POST `/realtime/v1/api/broadcast`
   * on every 60ms cursor/stroke frame when the WebSocket is disconnected, offline, or backpressured.
   * On poor Wi-Fi / cellular, those HTTP fallback storms exhaust Safari's 6-connection limit and freeze the page.
   */
  const canSendOverLiveSocket = (): boolean => {
    if (closed || !roomChannel || !roomSubscribed) return false;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
    if (!client.isConnected() || roomChannel.state !== 'joined') return false;
    const rawConn = (
      client as unknown as {
        readonly conn?: { readonly readyState?: number; readonly bufferedAmount?: number } | null;
      }
    ).conn;
    if (rawConn) {
      if (typeof rawConn.readyState === 'number' && rawConn.readyState !== 1) return false;
      if (typeof rawConn.bufferedAmount === 'number' && rawConn.bufferedAmount > 65536) return false;
    }
    return true;
  };

  const buildPresenceSignature = () =>
    `${currentGroupId ?? ''}|${currentSubjectId ?? ''}|${currentSubjectName ?? ''}|${currentActiveNodeId ?? ''}|${currentAction}`;

  const buildPresencePayload = () => ({
    id: user.id,
    clientId,
    name: user.displayName,
    sealChar: user.sealChar,
    accentToken: user.accentToken,
    avatarUrl: user.avatarUrl || undefined,
    activeSubjectId: currentSubjectId ?? undefined,
    activeSubjectName: currentSubjectName ?? undefined,
    activeNodeId: currentActiveNodeId ?? null,
    activeAction: currentAction,
    onlineAt: Date.now(),
  });

  const flushTrackSelfPresence = (force = false) => {
    if (!currentGroupId || !canSendOverLiveSocket() || !roomChannel) return;
    const nextSig = buildPresenceSignature();
    if (!force && nextSig === lastTrackedSignature) return;
    lastTrackAt = Date.now();
    lastTrackedSignature = nextSig;
    void roomChannel.track(buildPresencePayload()).catch(() => undefined);
  };

  const scheduleTrackSelfPresence = (immediate = false, force = false) => {
    if (!currentGroupId || !canSendOverLiveSocket()) return;
    if (!force && buildPresenceSignature() === lastTrackedSignature) return;
    const elapsed = Date.now() - lastTrackAt;
    if (immediate || elapsed >= 220) {
      if (trackThrottleTimer !== null) {
        window.clearTimeout(trackThrottleTimer);
        trackThrottleTimer = null;
      }
      flushTrackSelfPresence(force);
      return;
    }
    if (trackThrottleTimer === null) {
      trackThrottleTimer = window.setTimeout(() => {
        trackThrottleTimer = null;
        flushTrackSelfPresence(force);
      }, Math.max(50, 220 - elapsed));
    }
  };

  const emitPresenceFromChannel = (channel: RealtimeChannel, groupId: string) => {
    const rawState = channel.presenceState<Record<string, unknown>>();
    const members: CollaboratorPresence[] = [];
    const seenClients = new Set<string>();
    let selfPresentInState = false;

    for (const [key, metas] of Object.entries(rawState)) {
      if (!Array.isArray(metas) || metas.length === 0) continue;
      // Pick the latest meta for this presence key
      const meta = metas[metas.length - 1];
      if (!meta || typeof meta !== 'object') continue;
      const metaClientId = typeof meta.clientId === 'string' ? meta.clientId : key;
      if (metaClientId === clientId || key === presenceKey) {
        selfPresentInState = true;
      }
      if (seenClients.has(metaClientId)) continue;
      seenClients.add(metaClientId);

      members.push({
        id: String(meta.id || key.split(':')[0] || key),
        clientId: metaClientId,
        name: String(meta.name || '共讀書友'),
        sealChar: String(meta.sealChar || '墨'),
        accentToken:
          (meta.accentToken as CollaboratorPresence['accentToken']) || 'mineral-cyan',
        avatarUrl: typeof meta.avatarUrl === 'string' ? meta.avatarUrl : undefined,
        isOnline: true,
        activeSubjectId:
          typeof meta.activeSubjectId === 'string' ? meta.activeSubjectId : undefined,
        activeSubjectName:
          typeof meta.activeSubjectName === 'string' ? meta.activeSubjectName : undefined,
        activeNodeId:
          typeof meta.activeNodeId === 'string' ? meta.activeNodeId : null,
        activeAction: (meta.activeAction as PeerActionKind) || 'viewing',
        lastSeen: Number(meta.onlineAt || Date.now()),
      });
    }

    // If Phoenix silently rejoined the socket after a brief mobile/iPad Wi-Fi blink,
    // our own presence entry may have been cleared server-side; re-track immediately once.
    if (
      !selfPresentInState &&
      roomSubscribed &&
      roomChannel === channel &&
      Date.now() - lastTrackAt > 3000
    ) {
      scheduleTrackSelfPresence(true, true);
    }

    onEvent({
      type: 'ROOM_PRESENCE',
      groupId,
      members,
      onlineCount: members.length,
    });
  };

  const removeChannelCleanly = async (ch: RealtimeChannel): Promise<void> => {
    try {
      await Promise.race([
        client.removeChannel(ch),
        new Promise<void>((resolve) => window.setTimeout(resolve, 600)),
      ]);
    } catch {
      // ignore unsubscribe timeout
    }
    try {
      ch.teardown();
    } catch {
      // ignore teardown errors
    }
  };

  const teardownChannels = async (): Promise<void> => {
    roomSubscribed = false;
    lastTrackedSignature = '';
    if (retryJoinTimer !== null) {
      window.clearTimeout(retryJoinTimer);
      retryJoinTimer = null;
    }
    if (trackThrottleTimer !== null) {
      window.clearTimeout(trackThrottleTimer);
      trackThrottleTimer = null;
    }
    const pendingRemovals: Promise<void>[] = [];
    if (roomChannel) {
      const ch = roomChannel;
      roomChannel = null;
      pendingRemovals.push(removeChannelCleanly(ch));
    }
    if (dbChannel) {
      const ch = dbChannel;
      dbChannel = null;
      pendingRemovals.push(removeChannelCleanly(ch));
    }
    if (pendingRemovals.length > 0) {
      await Promise.all(pendingRemovals);
    }
  };

  const subscribeToGroup = async (groupId: string): Promise<void> => {
    if (closed) return;
    const gen = ++subscribeGeneration;
    await teardownChannels();
    if (closed || gen !== subscribeGeneration || currentGroupId !== groupId) return;

    onEvent({ type: 'CONNECTING' });
    if (!client.isConnected() && !client.isConnecting()) {
      client.connect();
    }

    // Channel 1: Broadcast + Presence (guaranteed low-latency live co-editing)
    const nextRoomChannel = client.channel(`toujuan-room-${groupId}`, {
      config: {
        broadcast: { self: false, ack: false },
        presence: { key: presenceKey, enabled: true },
      },
    });

    nextRoomChannel
      .on('presence', { event: 'sync' }, () => {
        if (roomChannel !== nextRoomChannel) return;
        emitPresenceFromChannel(nextRoomChannel, groupId);
      })
      .on('presence', { event: 'leave' }, ({ key, currentPresences, leftPresences }) => {
        if (roomChannel !== nextRoomChannel) return;
        // CRITICAL: Phoenix Presence fires `leave` with `currentPresences.length > 0` whenever
        // a client updates metadata via `track()` (e.g. tapping empty canvas on iPad changes
        // selectedNodeId -> null). Only emit CURSOR_LEAVE when the client ACTUALLY left!
        const stillHere = Array.isArray(currentPresences) && currentPresences.length > 0;
        if (!stillHere) {
          const leftList = Array.isArray(leftPresences) ? leftPresences : [];
          if (leftList.length === 0) {
            onEvent({
              type: 'CURSOR_LEAVE',
              userId: key.split(':')[0] || key,
              clientId: key,
              groupId,
            });
          } else {
            for (const meta of leftList) {
              const rec = meta as Record<string, unknown>;
              onEvent({
                type: 'CURSOR_LEAVE',
                userId: String(rec.id || key.split(':')[0] || key),
                clientId: typeof rec.clientId === 'string' ? rec.clientId : key,
                groupId,
              });
            }
          }
        }
        emitPresenceFromChannel(nextRoomChannel, groupId);
      })
      .on('broadcast', { event: 'cursor_move' }, (msg) => {
        const payload = (msg?.payload ?? msg) as Record<string, unknown> | undefined;
        if (!payload || typeof payload.userId !== 'string') return;
        const senderClientId =
          typeof payload.clientId === 'string' ? payload.clientId : payload.userId;
        if (senderClientId === clientId) return;

        onEvent({
          type: 'REMOTE_CURSOR',
          cursor: {
            clientId: senderClientId,
            userId: payload.userId,
            name: String(payload.name || '共讀書友'),
            sealChar: String(payload.sealChar || '墨'),
            accentToken:
              (payload.accentToken as RemoteCursor['accentToken']) || 'mineral-cyan',
            avatarUrl: typeof payload.avatarUrl === 'string' ? payload.avatarUrl : undefined,
            groupId: String(payload.groupId || groupId),
            subjectId: String(payload.subjectId || ''),
            x: Number(payload.x || 0),
            y: Number(payload.y || 0),
            activeNodeId:
              typeof payload.activeNodeId === 'string' ? payload.activeNodeId : null,
            action: (payload.action as PeerActionKind) || 'viewing',
            updatedAt: Number(payload.updatedAt || Date.now()),
          },
        });
      })
      .on('broadcast', { event: 'mindmap_delta' }, (msg) => {
        const payload = (msg?.payload ?? msg) as Record<string, unknown> | undefined;
        if (!payload || !payload.delta || typeof payload.subjectId !== 'string') return;
        const senderClientId =
          typeof payload.clientId === 'string' ? payload.clientId : String(payload.userId || '');
        if (senderClientId === clientId) return;

        onEvent({
          type: 'MINDMAP_DELTA',
          senderClientId,
          senderUserId: String(payload.userId || senderClientId),
          senderName: String(payload.name || '共讀書友'),
          senderAccentToken:
            (payload.accentToken as CollaboratorPresence['accentToken']) || 'mineral-cyan',
          groupId: String(payload.groupId || groupId),
          subjectId: payload.subjectId,
          delta: payload.delta as MindMapLiveDelta,
          updatedAt: Number(payload.updatedAt || Date.now()),
        });
      })
      .on('broadcast', { event: 'mindmap_patch' }, (msg) => {
        const payload = (msg?.payload ?? msg) as Record<string, unknown> | undefined;
        if (!payload || !payload.mindMap || typeof payload.subjectId !== 'string') return;
        const senderClientId =
          typeof payload.clientId === 'string' ? payload.clientId : undefined;
        if (senderClientId && senderClientId === clientId) return;

        onEvent({
          type: 'MINDMAP_UPDATED',
          senderClientId,
          groupId: String(payload.groupId || groupId),
          subjectId: payload.subjectId,
          mindMap: payload.mindMap as SubjectMindMap,
          strippedImageIds: Array.isArray(payload.strippedImageIds)
            ? (payload.strippedImageIds as string[])
            : undefined,
          updatedAt: Number(payload.updatedAt || Date.now()),
          updatedBy:
            typeof payload.userId === 'string'
              ? {
                  id: payload.userId,
                  name: String(payload.name || '共讀書友'),
                  sealChar: String(payload.sealChar || '墨'),
                }
              : undefined,
        });
      })
      .on('broadcast', { event: 'mindmap_sync_hint' }, (msg) => {
        const payload = (msg?.payload ?? msg) as Record<string, unknown> | undefined;
        if (!payload || typeof payload.subjectId !== 'string') return;
        const senderClientId =
          typeof payload.clientId === 'string' ? payload.clientId : '';
        if (senderClientId === clientId) return;

        onEvent({
          type: 'MINDMAP_SYNC_HINT',
          senderClientId,
          groupId: String(payload.groupId || groupId),
          subjectId: payload.subjectId,
          updatedAt: Number(payload.updatedAt || Date.now()),
        });
      })
      .on('broadcast', { event: 'subject_changed' }, (msg) => {
        const payload = (msg?.payload ?? msg) as Record<string, unknown> | undefined;
        if (!payload) return;
        const senderClientId =
          typeof payload.clientId === 'string' ? payload.clientId : '';
        if (senderClientId === clientId) return;

        if (payload.action === 'delete' && typeof payload.subjectId === 'string') {
          onEvent({
            type: 'SUBJECT_DELETED',
            groupId: String(payload.groupId || groupId),
            subjectId: payload.subjectId,
          });
        } else if (payload.action === 'upsert' && payload.subject) {
          onEvent({
            type: 'SUBJECT_ADDED',
            groupId: String(payload.groupId || groupId),
            subject: payload.subject as SubjectIsland,
          });
        }
      });

    roomChannel = nextRoomChannel;
    nextRoomChannel.subscribe((status, err) => {
      if (closed || roomChannel !== nextRoomChannel) return;
      if (status === REALTIME_SUBSCRIBE_STATES.SUBSCRIBED) {
        roomSubscribed = true;
        onEvent({ type: 'CONNECTED' });
        scheduleTrackSelfPresence(true, true);
      } else if (
        status === REALTIME_SUBSCRIBE_STATES.CHANNEL_ERROR ||
        status === REALTIME_SUBSCRIBE_STATES.TIMED_OUT
      ) {
        roomSubscribed = false;
        onEvent({ type: 'ERROR', message: err?.message });
        if (!closed && retryJoinTimer === null && currentGroupId === groupId) {
          retryJoinTimer = window.setTimeout(() => {
            retryJoinTimer = null;
            if (!closed && currentGroupId === groupId) {
              void (async () => {
                if (getFreshToken) {
                  const fresh = await getFreshToken().catch(() => null);
                  if (fresh) {
                    currentToken = fresh;
                    await client.setAuth(fresh);
                  }
                }
                if (!closed && currentGroupId === groupId) {
                  void subscribeToGroup(groupId);
                }
              })();
            }
          }, 2500);
        }
      } else if (status === REALTIME_SUBSCRIBE_STATES.CLOSED) {
        roomSubscribed = false;
        onEvent({ type: 'DISCONNECTED' });
      }
    });

    // Channel 2: Companion Postgres Changes listener (independent so Broadcast/Presence never fail)
    const nextDbChannel = client.channel(`toujuan-db-${groupId}`);
    nextDbChannel.on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'study_subjects',
        filter: `group_id=eq.${groupId}`,
      },
      (payload) => {
        if (closed || dbChannel !== nextDbChannel) return;
        const evType = payload.eventType;
        if (evType === 'DELETE') {
          const oldRec = payload.old as Partial<SupabaseSubjectRow> | undefined;
          if (oldRec?.id) {
            onEvent({
              type: 'SUBJECT_DELETED',
              groupId,
              subjectId: oldRec.id,
            });
          }
          return;
        }
        const record = payload.new as Partial<SupabaseSubjectRow> | undefined;
        if (!record?.id || !record.group_id) return;
        if (evType === 'INSERT') {
          onEvent({
            type: 'SUBJECT_ADDED',
            groupId: record.group_id,
            subject: {
              id: record.id,
              name: record.name || '未命名科目',
              variantIndex: Number(record.variant_index || 0),
              position: { x: Number(record.pos_x || 50), y: Number(record.pos_y || 46) },
              createdAt: Number(record.created_at || Date.now()),
              updatedAt: Number(record.updated_at || Date.now()),
              mindMap: record.mind_map_json || createBlankSubjectMindMap(),
            },
          });
        } else if (evType === 'UPDATE' && record.mind_map_json) {
          onEvent({
            type: 'MINDMAP_UPDATED',
            groupId: record.group_id,
            subjectId: record.id,
            mindMap: record.mind_map_json,
            updatedAt: Number(record.updated_at || Date.now()),
          });
        }
      },
    );
    dbChannel = nextDbChannel;
    nextDbChannel.subscribe();
  };

  // Auto-recover silently after iPad/Safari wake, tab focus, or brief Wi-Fi drop
  const ensureSocketAndChannelLive = (forceRebind = false) => {
    if (closed || !currentGroupId) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    const isHealthy =
      !forceRebind &&
      client.isConnected() &&
      roomSubscribed &&
      roomChannel !== null &&
      roomChannel.state === 'joined';

    if (isHealthy) {
      // Gently refresh self presence if we haven't tracked recently or just resumed foreground
      if (Date.now() - lastTrackAt > 5000) {
        scheduleTrackSelfPresence(true, true);
      }
      return;
    }

    const gid = currentGroupId;
    if (forceRebind || !client.isConnected()) {
      void (async () => {
        const gen = ++subscribeGeneration;
        await teardownChannels();
        if (closed || gen !== subscribeGeneration || currentGroupId !== gid) return;
        if (getFreshToken) {
          const fresh = await getFreshToken().catch(() => null);
          if (fresh) {
            currentToken = fresh;
            await client.setAuth(fresh);
          }
        }
        if (closed || gen !== subscribeGeneration || currentGroupId !== gid) return;
        if (forceRebind) {
          await client.disconnect().catch(() => undefined);
        }
        if (closed || gen !== subscribeGeneration || currentGroupId !== gid) return;
        client.connect();
        await subscribeToGroup(gid);
      })();
    } else if (!roomSubscribed && retryJoinTimer === null) {
      void subscribeToGroup(gid);
    }
  };

  const handleVisibilityWake = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      ensureSocketAndChannelLive(false);
    }
  };
  const handleNetworkOnline = () => {
    ensureSocketAndChannelLive(false);
  };
  const handleWindowFocus = () => {
    ensureSocketAndChannelLive(false);
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibilityWake);
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('online', handleNetworkOnline);
    window.addEventListener('pageshow', handleWindowFocus);
    window.addEventListener('focus', handleWindowFocus);
  }

  // Watchdog every 12s while visible: catches silent iPad Safari half-open sockets automatically
  const watchdogTimer =
    typeof window !== 'undefined'
      ? window.setInterval(() => {
          if (closed || !currentGroupId) return;
          if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
          if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
          if (!client.isConnected() || !roomSubscribed || roomChannel?.state !== 'joined') {
            ensureSocketAndChannelLive(false);
          }
        }, 12000)
      : null;

  return {
    joinRoom(groupId, subjectId, subjectName) {
      const groupChanged = currentGroupId !== groupId;
      currentGroupId = groupId;
      currentSubjectId = subjectId;
      currentSubjectName = subjectName ?? null;
      if (groupChanged) {
        currentActiveNodeId = null;
        currentAction = 'viewing';
        if (!groupId) {
          subscribeGeneration += 1;
          void teardownChannels();
          onEvent({ type: 'CONNECTED' });
        } else {
          void subscribeToGroup(groupId);
        }
      } else if (groupId) {
        currentActiveNodeId = null;
        currentAction = 'viewing';
        scheduleTrackSelfPresence(true, false);
      }
    },
    sendCursor(groupId, subjectId, x, y, activity) {
      if (currentGroupId !== groupId || !canSendOverLiveSocket() || !roomChannel) return;
      if (activity?.activeNodeId !== undefined) {
        currentActiveNodeId = activity.activeNodeId;
      }
      if (activity?.action !== undefined) {
        currentAction = activity.action;
      }
      void roomChannel
        .send({
          type: 'broadcast',
          event: 'cursor_move',
          payload: {
            clientId,
            userId: user.id,
            name: user.displayName,
            sealChar: user.sealChar,
            accentToken: user.accentToken,
            avatarUrl: user.avatarUrl || undefined,
            groupId,
            subjectId: subjectId || currentSubjectId,
            x: Number(x.toFixed(1)),
            y: Number(y.toFixed(1)),
            activeNodeId: currentActiveNodeId,
            action: currentAction,
            updatedAt: Date.now(),
          },
        })
        .catch(() => undefined);
    },
    sendPeerActivity(groupId, subjectId, activity) {
      if (currentGroupId !== groupId) return;
      const nextSubjectId = subjectId !== undefined ? subjectId : currentSubjectId;
      const nextSubjectName =
        activity.subjectName !== undefined ? activity.subjectName : currentSubjectName;
      const nextActiveNodeId =
        activity.activeNodeId !== undefined ? activity.activeNodeId : currentActiveNodeId;
      const nextAction = activity.action !== undefined ? activity.action : currentAction;
      if (
        nextSubjectId === currentSubjectId &&
        nextSubjectName === currentSubjectName &&
        nextActiveNodeId === currentActiveNodeId &&
        nextAction === currentAction
      ) {
        return;
      }
      currentSubjectId = nextSubjectId;
      currentSubjectName = nextSubjectName;
      currentActiveNodeId = nextActiveNodeId;
      currentAction = nextAction;
      scheduleTrackSelfPresence(false, false);
    },
    sendLiveDelta(groupId, subjectId, delta) {
      if (currentGroupId !== groupId || !canSendOverLiveSocket() || !roomChannel) return;
      void roomChannel
        .send({
          type: 'broadcast',
          event: 'mindmap_delta',
          payload: {
            clientId,
            userId: user.id,
            name: user.displayName,
            accentToken: user.accentToken,
            groupId,
            subjectId,
            delta,
            updatedAt: Date.now(),
          },
        })
        .catch(() => undefined);
    },
    sendMindMapPatch(groupId, subjectId, mindMap) {
      if (currentGroupId !== groupId || !canSendOverLiveSocket() || !roomChannel) return;
      const prepared = stripHeavyImagesForBroadcast(mindMap);
      if (prepared.tooLarge) {
        void roomChannel
          .send({
            type: 'broadcast',
            event: 'mindmap_sync_hint',
            payload: {
              clientId,
              groupId,
              subjectId,
              updatedAt: Date.now(),
            },
          })
          .catch(() => undefined);
        return;
      }
      void roomChannel
        .send({
          type: 'broadcast',
          event: 'mindmap_patch',
          payload: {
            clientId,
            userId: user.id,
            name: user.displayName,
            sealChar: user.sealChar,
            groupId,
            subjectId,
            mindMap: prepared.mindMap,
            strippedImageIds: prepared.strippedImageIds,
            updatedAt: Date.now(),
          },
        })
        .catch(() => undefined);
    },
    sendMindMapSyncHint(groupId, subjectId, updatedAt) {
      if (currentGroupId !== groupId || !canSendOverLiveSocket() || !roomChannel) return;
      void roomChannel
        .send({
          type: 'broadcast',
          event: 'mindmap_sync_hint',
          payload: {
            clientId,
            groupId,
            subjectId,
            updatedAt,
          },
        })
        .catch(() => undefined);
    },
    sendSubjectChange(groupId, action, payload) {
      if (currentGroupId !== groupId || !canSendOverLiveSocket() || !roomChannel) return;
      void roomChannel
        .send({
          type: 'broadcast',
          event: 'subject_changed',
          payload: {
            clientId,
            groupId,
            action,
            subject: payload.subject,
            subjectId: payload.subjectId,
            updatedAt: Date.now(),
          },
        })
        .catch(() => undefined);
    },
    updateAuth(nextToken) {
      if (!nextToken || nextToken === currentToken) return;
      currentToken = nextToken;
      void client.setAuth(nextToken);
    },
    ensureConnected() {
      ensureSocketAndChannelLive(false);
    },
    reconnect() {
      if (closed) return;
      onEvent({ type: 'CONNECTING' });
      ensureSocketAndChannelLive(true);
    },
    close() {
      closed = true;
      subscribeGeneration += 1;
      if (watchdogTimer !== null && typeof window !== 'undefined') {
        window.clearInterval(watchdogTimer);
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityWake);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleNetworkOnline);
        window.removeEventListener('pageshow', handleWindowFocus);
        window.removeEventListener('focus', handleWindowFocus);
      }
      void teardownChannels().finally(() => {
        void client.disconnect().catch(() => undefined);
      });
    },
  };
}
