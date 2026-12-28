import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createBlankSubjectMindMap,
  DEFAULT_COLLABORATORS,
  INITIAL_GROUPS,
  INITIAL_WORKSPACE_STATE,
  ISLAND_SLOTS,
  JOINABLE_DIRECTORY_GROUPS,
  MAX_SUBJECT_ISLANDS,
  pruneUntouchedLegacyDemoGroups,
  SUBJECT_BLOB_COLOR_ORDER,
} from '../data/mockData';
import {
  archiveAssetToActiveDrive,
  clearActiveDriveRuntime,
  connectGoogleDriveWithOAuthPopup,
  connectGoogleDriveWithToken,
  connectLocalCloudFolder,
  consumeOAuthPopupCallbackIfPresent,
  getActiveDriveRuntimeProvider,
  hasSavedLocalFolderHandle,
  loadWorkspaceFromActiveDrive,
  reconnectSavedLocalCloudFolder,
  saveWorkspaceToActiveDrive,
  tryRestoreGoogleDriveSession,
  type BindDriveOutcome,
  type GoogleOAuthOptions,
} from '../services/cloudDriveService';
import {
  backendAddSubject,
  backendCreateGroup,
  backendDeleteGroup,
  backendGetMe,
  backendJoinGroup,
  backendLogin,
  backendLogout,
  backendRegister,
  backendSaveMindMap,
  checkBackendHealth,
  consumeSupabaseOAuthCallbackIfPresent,
  createBackendRealtimeConnection,
  createSupabaseRealtimeConnection,
  getBuildInjectedSupabaseConfig,
  isJwtExpiringSoon,
  startSupabaseGoogleOAuth,
  SUPABASE_KEEP_LOCAL_IMAGE_SENTINEL,
  supabaseAddSubject,
  supabaseCreateGroup,
  supabaseDeleteGroup,
  supabaseDeleteSubject,
  supabaseFetchGroupSubjects,
  supabaseFetchSubject,
  supabaseGetMe,
  supabaseJoinGroup,
  supabaseLogin,
  supabaseLogout,
  supabaseRefreshAccessToken,
  supabaseRegister,
  supabaseSaveMindMap,
  supabaseSaveSubjectPosition,
  supabaseUpdateGroup,
  supabaseUpdateSubjectMeta,
  supabaseUpsertGroupWithSubjects,
  testSupabaseConnection,
  type CollabRealtimeEvent,
  type RealtimeConnectionHandle,
  type SupabaseOAuthCallbackPayload,
} from '../services/collabClient';
import type {
  AppWorkspaceState,
  AuthActionResult,
  CloudBackendMode,
  CloudConfigPatch,
  CloudSyncState,
  CollabUploadedGroupSummary,
  CollabUploadOptions,
  CollabUploadResult,
  CollaboratorPresence,
  DriveAssetArchiveResult,
  MindMapLiveDelta,
  PeerActionKind,
  PersonalDriveState,
  RemoteCursor,
  RemoteLiveStroke,
  RoomIconKey,
  StudyGroup,
  SubjectBlobColorKey,
  SubjectBlobSizeKey,
  SubjectIsland,
  SubjectMindMap,
  SupabaseTestResult,
} from '../types';

const STORAGE_KEY = 'toujuan-bujiu-workspace-v3';
const LEGACY_STORAGE_KEY = 'toujuan-bujiu-workspace-v2';
const CHANNEL_NAME = 'toujuan-bujiu-realtime-sync-v3';

interface SyncEnvelope {
  readonly type: 'STATE_SYNC' | 'TAB_PING' | 'TAB_PONG';
  readonly senderId: string;
  readonly payload?: AppWorkspaceState;
  readonly timestamp: number;
}

export interface JoinGroupResult {
  readonly ok: boolean;
  readonly groupId?: string;
  readonly error?: string;
  readonly pending?: Promise<JoinGroupResult>;
}

function generateGroupCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let result = '';
  for (let i = 0; i < 6; i += 1) {
    result += chars[Math.floor(Math.random() * chars.length)];
  }
  return result;
}

function createEmptySlip(id?: string): StudyGroup {
  return {
    id: id ?? `grp-empty-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    code: '',
    name: '',
    isEmpty: true,
    sealText: '',
    createdAt: Date.now(),
    members: [],
    subjects: [],
  };
}

function ensureTrailingEmptySlip(groups: readonly StudyGroup[]): readonly StudyGroup[] {
  const realGroups = groups.filter((g) => !g.isEmpty);
  const existingEmpties = groups.filter((g) => g.isEmpty);
  if (existingEmpties.length > 0) {
    return [...realGroups, ...existingEmpties];
  }
  return [...realGroups, createEmptySlip()];
}

/**
 * Merges remote Supabase/Backend rooms with any local or Google-Drive-only rooms so
 * logging into co-editing or syncing NEVER silently wipes the user's personal notes.
 */
function normalizeRoomCode(code?: string): string {
  return (code ?? '').trim().replace(/^#/, '').toUpperCase();
}

function findRemappedGroupId(
  activeGroupId: string | null,
  remoteGroups: readonly StudyGroup[],
  existingGroups: readonly StudyGroup[],
): string | null {
  if (!activeGroupId) return null;
  if (remoteGroups.some((rg) => !rg.isEmpty && rg.id === activeGroupId)) return null;
  const activeExisting = existingGroups.find((g) => !g.isEmpty && g.id === activeGroupId);
  const code = normalizeRoomCode(activeExisting?.code);
  if (!code) return null;
  const matchedRemote = remoteGroups.find(
    (rg) => !rg.isEmpty && normalizeRoomCode(rg.code) === code,
  );
  return matchedRemote && matchedRemote.id !== activeGroupId ? matchedRemote.id : null;
}

function mergeRemoteAndLocalGroups(
  remoteGroups: readonly StudyGroup[],
  existingGroups: readonly StudyGroup[],
  remoteOrigin: 'supabase' | 'backend',
): readonly StudyGroup[] {
  const existingById = new Map<string, StudyGroup>();
  const existingByCode = new Map<string, StudyGroup>();
  for (const g of existingGroups) {
    if (g.isEmpty) continue;
    existingById.set(g.id, g);
    const code = normalizeRoomCode(g.code);
    if (code && !existingByCode.has(code)) {
      existingByCode.set(code, g);
    }
  }

  const remoteIdSet = new Set<string>();
  const remoteCodeSet = new Set<string>();
  const hydratedRemote: StudyGroup[] = remoteGroups
    .filter((g) => !g.isEmpty)
    .map((rg) => {
      remoteIdSet.add(rg.id);
      const rCode = normalizeRoomCode(rg.code);
      if (rCode) remoteCodeSet.add(rCode);
      const prev = existingById.get(rg.id) ?? (rCode ? existingByCode.get(rCode) : undefined);
      const prevSubjectById = new Map((prev?.subjects ?? []).map((s) => [s.id, s]));
      return {
        ...rg,
        themeColor: rg.themeColor ?? prev?.themeColor,
        iconKey: rg.iconKey ?? prev?.iconKey,
        syncOrigin: remoteOrigin,
        subjects: rg.subjects.map((rs) => {
          const prevSubj = prevSubjectById.get(rs.id);
          return {
            ...rs,
            blobColor: rs.blobColor ?? prevSubj?.blobColor,
            blobSize: rs.blobSize ?? prevSubj?.blobSize,
            scale: rs.scale ?? prevSubj?.scale,
          };
        }),
      };
    });

  // Preserve any local or Google-Drive-only rooms that don't duplicate a remote room by ID or room code
  const preservedLocalOnly: StudyGroup[] = existingGroups.filter((g) => {
    if (g.isEmpty) return false;
    if (remoteIdSet.has(g.id)) return false;
    const code = normalizeRoomCode(g.code);
    if (code && remoteCodeSet.has(code)) return false;
    return g.syncOrigin !== remoteOrigin;
  });

  return ensureTrailingEmptySlip([...hydratedRemote, ...preservedLocalOnly]);
}

function providerNameForMode(mode: CloudBackendMode): string {
  switch (mode) {
    case 'personal-drive':
      return '個人雲端硬碟（免用 Supabase）';
    case 'supabase':
      return 'Supabase 即時共編書庫';
    case 'local':
      return '本機暫存書庫';
    case 'backend':
    default:
      return '青雲即時共編伺服器';
  }
}

function hydratePersonalDrive(raw?: Partial<PersonalDriveState>): PersonalDriveState {
  const base = INITIAL_WORKSPACE_STATE.cloud.personalDrive;
  return {
    provider:
      raw?.provider === 'local-folder' || raw?.provider === 'google-drive' ? raw.provider : 'none',
    // Live file handle / OAuth access token is restored via sessionStorage on boot when still valid
    connected: false,
    accountLabel: typeof raw?.accountLabel === 'string' ? raw.accountLabel : base.accountLabel,
    userName: typeof raw?.userName === 'string' ? raw.userName : '',
    userEmail: typeof raw?.userEmail === 'string' ? raw.userEmail : '',
    userAvatar: typeof raw?.userAvatar === 'string' ? raw.userAvatar : '',
    tokenExpiresAt: typeof raw?.tokenExpiresAt === 'number' ? raw.tokenExpiresAt : null,
    folderName: typeof raw?.folderName === 'string' ? raw.folderName : base.folderName,
    folderId: typeof raw?.folderId === 'string' ? raw.folderId : base.folderId,
    googleClientId:
      typeof raw?.googleClientId === 'string' ? raw.googleClientId : base.googleClientId,
    lastSavedAt: typeof raw?.lastSavedAt === 'number' ? raw.lastSavedAt : null,
    archivedAssetCount: Number(raw?.archivedAssetCount || 0),
    autoArchiveAssets:
      typeof raw?.autoArchiveAssets === 'boolean' ? raw.autoArchiveAssets : true,
    hasSavedFolderHandle: false,
  };
}

function hydrateCloudState(rawCloud?: Partial<CloudSyncState>): CloudSyncState {
  const base = INITIAL_WORKSPACE_STATE.cloud;
  const buildSupabase = getBuildInjectedSupabaseConfig();
  const resolvedSupabaseUrl =
    (typeof rawCloud?.supabaseUrl === 'string' && rawCloud.supabaseUrl.trim()) ||
    buildSupabase.supabaseUrl;
  const resolvedSupabaseAnonKey =
    (typeof rawCloud?.supabaseAnonKey === 'string' && rawCloud.supabaseAnonKey.trim()) ||
    buildSupabase.supabaseAnonKey;

  const hasSupabaseCreds = Boolean(resolvedSupabaseUrl && resolvedSupabaseAnonKey);
  const hasSavedUser = Boolean(rawCloud?.user?.token);

  // Collab-first: whenever the user has configured Supabase AND signed into their collab account,
  // ALWAYS stay in Supabase co-editing mode instead of getting trapped in personal-drive/local mode.
  const mode: CloudBackendMode =
    hasSavedUser && hasSupabaseCreds && rawCloud?.mode !== 'backend'
      ? 'supabase'
      : rawCloud?.mode === 'personal-drive' ||
          rawCloud?.mode === 'supabase' ||
          rawCloud?.mode === 'local' ||
          rawCloud?.mode === 'backend'
        ? rawCloud.mode
        : hasSupabaseCreds || buildSupabase.configured
          ? 'supabase'
          : 'backend';

  const optimisticConnected =
    hasSavedUser && ((mode === 'supabase' && hasSupabaseCreds) || mode === 'backend');

  return {
    ...base,
    ...rawCloud,
    mode,
    providerName: providerNameForMode(mode),
    user: rawCloud?.user ?? null,
    accountEmail: rawCloud?.user?.email ?? rawCloud?.accountEmail ?? '',
    serverUrl: typeof rawCloud?.serverUrl === 'string' ? rawCloud.serverUrl : '',
    supabaseUrl: resolvedSupabaseUrl,
    supabaseAnonKey: resolvedSupabaseAnonKey,
    geminiApiKey:
      typeof rawCloud?.aiApiKey === 'string' && rawCloud.aiApiKey
        ? rawCloud.aiApiKey
        : typeof rawCloud?.geminiApiKey === 'string'
          ? rawCloud.geminiApiKey
          : '',
    aiApiKey:
      typeof rawCloud?.aiApiKey === 'string' && rawCloud.aiApiKey
        ? rawCloud.aiApiKey
        : typeof rawCloud?.geminiApiKey === 'string'
          ? rawCloud.geminiApiKey
          : '',
    aiApiBaseUrl: typeof rawCloud?.aiApiBaseUrl === 'string' ? rawCloud.aiApiBaseUrl : '',
    aiModel: typeof rawCloud?.aiModel === 'string' ? rawCloud.aiModel : '',
    backendOnline: false,
    aiBackendConfigured: false,
    activeTabCount: 1,
    onlinePeerCount: 0,
    demoCollabEnabled: false,
    connected: optimisticConnected,
    syncStatus: hasSavedUser ? 'syncing' : 'offline',
    personalDrive: hydratePersonalDrive(rawCloud?.personalDrive),
  };
}

function mergeSyncedCloudSettings(
  current: CloudSyncState,
  synced:
    | {
        readonly supabaseUrl?: string;
        readonly supabaseAnonKey?: string;
        readonly aiApiKey?: string;
        readonly aiApiBaseUrl?: string;
        readonly aiModel?: string;
      }
    | undefined,
  preferSynced: boolean,
): CloudSyncState {
  if (!synced) return current;
  const pick = (localVal: string, remoteVal?: string): string => {
    const cleanLocal = localVal.trim();
    const cleanRemote = (remoteVal ?? '').trim();
    if (!cleanRemote) return cleanLocal;
    if (preferSynced || !cleanLocal) return cleanRemote;
    return cleanLocal;
  };
  const nextAiKey = pick(current.aiApiKey || current.geminiApiKey, synced.aiApiKey);
  return {
    ...current,
    supabaseUrl: pick(current.supabaseUrl, synced.supabaseUrl),
    supabaseAnonKey: pick(current.supabaseAnonKey, synced.supabaseAnonKey),
    aiApiKey: nextAiKey,
    geminiApiKey: nextAiKey,
    aiApiBaseUrl: pick(current.aiApiBaseUrl, synced.aiApiBaseUrl),
    aiModel: pick(current.aiModel, synced.aiModel),
  };
}

function loadInitialState(): AppWorkspaceState {
  const defaultState: AppWorkspaceState = {
    ...INITIAL_WORKSPACE_STATE,
    cloud: hydrateCloudState(INITIAL_WORKSPACE_STATE.cloud),
  };
  try {
    const raw =
      window.localStorage.getItem(STORAGE_KEY) ||
      window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return defaultState;
    const parsed = JSON.parse(raw) as Partial<AppWorkspaceState>;
    if (!parsed || !Array.isArray(parsed.groups)) {
      return defaultState;
    }
    const cleanedGroups = pruneUntouchedLegacyDemoGroups(parsed.groups);
    return {
      groups: cleanedGroups,
      cloud: hydrateCloudState(parsed.cloud),
      darkMode: Boolean(parsed.darkMode),
      updatedAt: Number(parsed.updatedAt || Date.now()),
    };
  } catch {
    return defaultState;
  }
}

function persistLocalWorkspace(state: AppWorkspaceState) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota issues in restricted browsing modes
  }
}

export function useRealtimeSync() {
  const [workspace, setWorkspace] = useState<AppWorkspaceState>(loadInitialState);
  const [remoteCursors, setRemoteCursors] = useState<readonly RemoteCursor[]>([]);
  const [remoteLiveStrokes, setRemoteLiveStrokes] = useState<readonly RemoteLiveStroke[]>([]);
  const [onlineMembers, setOnlineMembers] = useState<readonly CollaboratorPresence[]>([]);
  const [autoConnectingRoomId, setAutoConnectingRoomId] = useState<string | null>(null);
  const [lastRemappedRoom, setLastRemappedRoom] = useState<{
    readonly fromId: string;
    readonly toId: string;
    readonly at: number;
  } | null>(null);

  const onlineMembersRef = useRef<readonly CollaboratorPresence[]>(onlineMembers);
  onlineMembersRef.current = onlineMembers;

  const workspaceRef = useRef<AppWorkspaceState>(workspace);
  workspaceRef.current = workspace;

  const tabIdRef = useRef<string>(`tab-${Math.random().toString(36).slice(2, 10)}`);
  const peerTabsRef = useRef<Set<string>>(new Set());
  const channelRef = useRef<BroadcastChannel | null>(null);
  const realtimeConnRef = useRef<RealtimeConnectionHandle | null>(null);
  const activeRoomRef = useRef<{
    groupId: string | null;
    subjectId: string | null;
    subjectName: string | null;
  }>({
    groupId: null,
    subjectId: null,
    subjectName: null,
  });
  const remoteCursorMapRef = useRef<Map<string, RemoteCursor>>(new Map());
  const remoteLiveStrokeMapRef = useRef<Map<string, RemoteLiveStroke>>(new Map());
  const localEditingNodeRef = useRef<{
    readonly groupId: string;
    readonly subjectId: string;
    readonly nodeId: string;
  } | null>(null);
  const tokenRefreshPromiseRef = useRef<Promise<string | null> | null>(null);
  const wsPatchTimersRef = useRef<Map<string, number>>(new Map());
  const restSaveTimersRef = useRef<Map<string, number>>(new Map());
  const restSaveInFlightRef = useRef<Set<string>>(new Set());
  const restSaveDirtyRef = useRef<Set<string>>(new Set());
  const restSaveFailuresRef = useRef<Map<string, number>>(new Map());
  const flushRestSaveRef = useRef<((key: string, delayMs?: number) => void) | null>(null);
  const ensuringRoomsRef = useRef<Set<string>>(new Set());
  const lastGroupPullAtRef = useRef<Map<string, number>>(new Map());
  const ensureRoomInCollabRef = useRef<
    ((groupId: string, subjectId: string | null, forcePull?: boolean) => Promise<void>) | null
  >(null);
  const islandPosTimersRef = useRef<Map<string, number>>(new Map());
  const driveSaveTimerRef = useRef<number | null>(null);
  const driveSaveInFlightRef = useRef<boolean>(false);
  const driveSaveDirtyRef = useRef<boolean>(false);
  const driveSaveFailuresRef = useRef<number>(0);
  const pullInFlightRef = useRef<boolean>(false);
  const pollBackoffSkipsRef = useRef<number>(0);
  const pendingMindMapsRef = useRef<
    Map<string, { readonly groupId: string; readonly subjectId: string; readonly mindMap: SubjectMindMap }>
  >(new Map());
  const lastLocalEditAtRef = useRef<Map<string, number>>(new Map());
  const lastSelfSavedUpdatedAtRef = useRef<Map<string, number>>(new Map());

  const pendingRedirectOAuthRef = useRef<ReturnType<typeof consumeSupabaseOAuthCallbackIfPresent>>(null);

  // Consume Google Drive / Supabase OAuth popup callbacks immediately on mount
  useEffect(() => {
    consumeOAuthPopupCallbackIfPresent();
    const consumed = consumeSupabaseOAuthCallbackIfPresent();
    if (consumed && !consumed.handledAsPopup) {
      pendingRedirectOAuthRef.current = consumed;
    }
  }, []);

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (workspace.darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [workspace.darkMode]);

  const patchWorkspace = useCallback(
    (updater: (prev: AppWorkspaceState) => AppWorkspaceState) => {
      const prev = workspaceRef.current;
      const next = updater(prev);
      if (next === prev) return;
      workspaceRef.current = next;
      setWorkspace(next);
    },
    [],
  );

  // Proactively refreshes Supabase JWT before expiry so long co-editing sessions never silently drop
  const getFreshSupabaseToken = useCallback(
    async (forceRefresh = false): Promise<string | null> => {
      const cloud = workspaceRef.current.cloud;
      if (cloud.mode !== 'supabase' || !cloud.user) return null;
      const currentToken = cloud.user.token;
      if (!forceRefresh && currentToken && !isJwtExpiringSoon(currentToken, 300)) {
        return currentToken;
      }
      if (!cloud.user.refreshToken) {
        return currentToken || null;
      }
      if (tokenRefreshPromiseRef.current) {
        return tokenRefreshPromiseRef.current;
      }
      const refreshTask = (async () => {
        const refreshed = await supabaseRefreshAccessToken(
          cloud.supabaseUrl,
          cloud.supabaseAnonKey,
          cloud.user!.refreshToken!,
        );
        if (!refreshed) return currentToken || null;
        patchWorkspace((prev) => {
          if (!prev.cloud.user || prev.cloud.user.id !== refreshed.id) return prev;
          const nextState: AppWorkspaceState = {
            ...prev,
            cloud: {
              ...prev.cloud,
              user: refreshed,
            },
          };
          persistLocalWorkspace(nextState);
          return nextState;
        });
        realtimeConnRef.current?.updateAuth?.(refreshed.token);
        return refreshed.token;
      })().finally(() => {
        tokenRefreshPromiseRef.current = null;
      });
      tokenRefreshPromiseRef.current = refreshTask;
      return refreshTask;
    },
    [patchWorkspace],
  );

  // Detect previously authorized local cloud folder handle in IndexedDB for 1-click reconnect
  useEffect(() => {
    let cancelled = false;
    void hasSavedLocalFolderHandle().then(({ exists, folderName }) => {
      if (cancelled || !exists) return;
      patchWorkspace((prev) => ({
        ...prev,
        cloud: {
          ...prev.cloud,
          personalDrive: {
            ...prev.cloud.personalDrive,
            hasSavedFolderHandle: true,
            folderName: prev.cloud.personalDrive.folderName || folderName,
          },
        },
      }));
    });
    return () => {
      cancelled = true;
    };
  }, [patchWorkspace]);

  const flushCursorsState = useCallback(() => {
    const now = Date.now();
    const room = activeRoomRef.current;
    const activePresenceList = onlineMembersRef.current;
    let changed = false;
    for (const [key, cursor] of remoteCursorMapRef.current.entries()) {
      const stillPresentHere = activePresenceList.some(
        (m) =>
          (cursor.clientId ? m.clientId === cursor.clientId : m.id === cursor.userId) &&
          (!m.activeSubjectId || m.activeSubjectId === cursor.subjectId),
      );
      // Touch/iPad peers do not emit mouse-hover pointermove events when reading;
      // keep their last cursor visible as long as Presence confirms they are still online here.
      const maxIdleMs = stillPresentHere ? 180000 : 20000;
      if (
        now - cursor.updatedAt > maxIdleMs ||
        (room.subjectId && cursor.subjectId !== room.subjectId)
      ) {
        remoteCursorMapRef.current.delete(key);
        changed = true;
      }
    }
    const nextList = Array.from(remoteCursorMapRef.current.values());
    setRemoteCursors((prev) => {
      if (!changed && prev.length === nextList.length) {
        const same = prev.every(
          (p, i) =>
            (p.clientId ?? p.userId) === (nextList[i].clientId ?? nextList[i].userId) &&
            p.x === nextList[i].x &&
            p.y === nextList[i].y &&
            p.subjectId === nextList[i].subjectId &&
            p.activeNodeId === nextList[i].activeNodeId &&
            p.action === nextList[i].action,
        );
        if (same) return prev;
      }
      return nextList;
    });
  }, []);

  const flushLiveStrokesState = useCallback(() => {
    const now = Date.now();
    const room = activeRoomRef.current;
    for (const [key, entry] of remoteLiveStrokeMapRef.current.entries()) {
      if (
        now - entry.updatedAt > 6000 ||
        (room.subjectId && entry.subjectId !== room.subjectId)
      ) {
        remoteLiveStrokeMapRef.current.delete(key);
      }
    }
    setRemoteLiveStrokes(Array.from(remoteLiveStrokeMapRef.current.values()));
  }, []);

  // Periodic stale cursor & live stroke cleanup
  useEffect(() => {
    const timer = window.setInterval(() => {
      flushCursorsState();
      flushLiveStrokesState();
    }, 3000);
    return () => window.clearInterval(timer);
  }, [flushCursorsState, flushLiveStrokesState]);

  const schedulePersonalDriveAutoSave = useCallback(
    (delayOverrideMs?: number) => {
      const cloud = workspaceRef.current.cloud;
      if (
        !cloud.personalDrive.connected ||
        getActiveDriveRuntimeProvider() === 'none'
      ) {
        return;
      }

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        driveSaveDirtyRef.current = true;
        return;
      }

      const isPrimaryDriveMode = cloud.mode === 'personal-drive';

      // If an upload is already in flight, mark dirty so exactly ONE coalesced upload runs right after
      if (driveSaveInFlightRef.current) {
        driveSaveDirtyRef.current = true;
        return;
      }

      if (driveSaveTimerRef.current !== null) {
        window.clearTimeout(driveSaveTimerRef.current);
      }

      if (isPrimaryDriveMode) {
        patchWorkspace((prev) =>
          prev.cloud.syncStatus === 'syncing'
            ? prev
            : {
                ...prev,
                cloud: { ...prev.cloud, syncStatus: 'syncing' },
              },
        );
      }

      const delayMs = delayOverrideMs ?? (isPrimaryDriveMode ? 1200 : 2200);
      driveSaveTimerRef.current = window.setTimeout(() => {
        driveSaveTimerRef.current = null;
        const snapshot = workspaceRef.current;
        if (
          !snapshot.cloud.personalDrive.connected ||
          getActiveDriveRuntimeProvider() === 'none'
        ) {
          return;
        }
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          driveSaveDirtyRef.current = true;
          return;
        }
        if (driveSaveInFlightRef.current) {
          driveSaveDirtyRef.current = true;
          return;
        }

        const primaryDrive = snapshot.cloud.mode === 'personal-drive';
        driveSaveInFlightRef.current = true;
        driveSaveDirtyRef.current = false;

        let succeeded = false;
        void saveWorkspaceToActiveDrive(snapshot)
          .then((res) => {
            if (res.ok) {
              succeeded = true;
              driveSaveFailuresRef.current = 0;
              const savedAt = res.savedAt ?? Date.now();
              patchWorkspace((prev) => ({
                ...prev,
                cloud: {
                  ...prev.cloud,
                  connected: primaryDrive ? true : prev.cloud.connected,
                  syncStatus: primaryDrive ? 'synced' : prev.cloud.syncStatus,
                  lastSyncedAt: primaryDrive ? savedAt : prev.cloud.lastSyncedAt,
                  personalDrive: {
                    ...prev.cloud.personalDrive,
                    lastSavedAt: savedAt,
                  },
                },
              }));
            } else {
              driveSaveFailuresRef.current += 1;
              if (primaryDrive) {
                patchWorkspace((prev) => ({
                  ...prev,
                  cloud: { ...prev.cloud, syncStatus: 'error' },
                }));
              }
            }
          })
          .catch(() => {
            driveSaveFailuresRef.current += 1;
            if (primaryDrive) {
              patchWorkspace((prev) => ({
                ...prev,
                cloud: { ...prev.cloud, syncStatus: 'error' },
              }));
            }
          })
          .finally(() => {
            driveSaveInFlightRef.current = false;
            const online = typeof navigator === 'undefined' || navigator.onLine !== false;
            if (!online) {
              if (!succeeded) driveSaveDirtyRef.current = true;
              return;
            }
            if (driveSaveDirtyRef.current) {
              if (succeeded) {
                driveSaveDirtyRef.current = false;
                schedulePersonalDriveAutoSave(1800);
              } else if (driveSaveFailuresRef.current <= 1) {
                driveSaveDirtyRef.current = false;
                schedulePersonalDriveAutoSave(6000);
              }
            }
          });
      }, delayMs);
    },
    [patchWorkspace],
  );

  const localPersistTimerRef = useRef<number | null>(null);
  const pendingLocalPersistRef = useRef<{
    readonly state: AppWorkspaceState;
    readonly notifyTabs: boolean;
  } | null>(null);

  const flushLocalPersistenceNow = useCallback(() => {
    if (localPersistTimerRef.current !== null) {
      window.clearTimeout(localPersistTimerRef.current);
      localPersistTimerRef.current = null;
    }
    const pending = pendingLocalPersistRef.current;
    if (!pending) return;
    pendingLocalPersistRef.current = null;
    persistLocalWorkspace(pending.state);
    if (
      pending.notifyTabs &&
      channelRef.current &&
      (pending.state.cloud.connected || !pending.state.cloud.user)
    ) {
      const msg: SyncEnvelope = {
        type: 'STATE_SYNC',
        senderId: tabIdRef.current,
        payload: pending.state,
        timestamp: Date.now(),
      };
      channelRef.current.postMessage(msg);
    }
  }, []);

  useEffect(() => {
    const handleFlush = () => flushLocalPersistenceNow();
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flushLocalPersistenceNow();
      }
    };
    window.addEventListener('pagehide', handleFlush);
    window.addEventListener('beforeunload', handleFlush);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      flushLocalPersistenceNow();
      window.removeEventListener('pagehide', handleFlush);
      window.removeEventListener('beforeunload', handleFlush);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [flushLocalPersistenceNow]);

  const broadcastLocalState = useCallback(
    (next: AppWorkspaceState, notifyTabs = true) => {
      const prevNotify = pendingLocalPersistRef.current?.notifyTabs ?? false;
      pendingLocalPersistRef.current = {
        state: next,
        notifyTabs: notifyTabs || prevNotify,
      };
      if (localPersistTimerRef.current !== null) {
        window.clearTimeout(localPersistTimerRef.current);
      }
      localPersistTimerRef.current = window.setTimeout(() => {
        flushLocalPersistenceNow();
      }, 350);
    },
    [flushLocalPersistenceNow],
  );

  const commitState = useCallback(
    (
      updater: (prev: AppWorkspaceState) => AppWorkspaceState,
      notifyTabs = true,
      skipDriveAutoSave = false,
    ) => {
      const prev = workspaceRef.current;
      const nextDraft = updater(prev);
      const now = Date.now();
      const next: AppWorkspaceState = {
        ...nextDraft,
        updatedAt: now,
      };
      workspaceRef.current = next;
      // Paint React UI immediately BEFORE scheduling JSON.stringify / localStorage serialization
      setWorkspace(next);
      broadcastLocalState(next, notifyTabs);
      if (!skipDriveAutoSave) {
        schedulePersonalDriveAutoSave();
      }
    },
    [broadcastLocalState, schedulePersonalDriveAutoSave],
  );

  // Check optional self-hosted backend health on mount and when serverUrl/mode changes
  useEffect(() => {
    let cancelled = false;
    const checkHealth = async () => {
      const status = await checkBackendHealth(workspaceRef.current.cloud.serverUrl);
      if (cancelled) return;
      patchWorkspace((prev) => ({
        ...prev,
        cloud: {
          ...prev.cloud,
          backendOnline: status.online,
          aiBackendConfigured: status.aiConfigured,
        },
      }));
    };
    void checkHealth();
    return () => {
      cancelled = true;
    };
  }, [workspace.cloud.serverUrl, workspace.cloud.mode, patchWorkspace]);

  // Restore real authenticated session on mount (ONLY in Supabase or Backend modes — never touches Supabase in Personal Drive mode!)
  useEffect(() => {
    const cloudAtMount = workspaceRef.current.cloud;
    const savedUser = cloudAtMount.user;
    if (
      !savedUser?.token ||
      cloudAtMount.mode === 'personal-drive' ||
      cloudAtMount.mode === 'local'
    ) {
      return undefined;
    }

    let cancelled = false;
    const restoreSession = async () => {
      const cloud = workspaceRef.current.cloud;
      const remoteOrigin: 'supabase' | 'backend' =
        cloud.mode === 'supabase' ? 'supabase' : 'backend';
      try {
        const sessionData =
          remoteOrigin === 'supabase'
            ? await supabaseGetMe(
                cloud.supabaseUrl,
                cloud.supabaseAnonKey,
                savedUser.token,
                savedUser.refreshToken,
              )
            : await backendGetMe(cloud.serverUrl, savedUser.token);
        if (cancelled) return;
        const remappedId = findRemappedGroupId(
          activeRoomRef.current.groupId,
          sessionData.groups,
          workspaceRef.current.groups,
        );
        commitState(
          (prev) => ({
            ...prev,
            groups: mergeRemoteAndLocalGroups(sessionData.groups, prev.groups, remoteOrigin),
            cloud: {
              ...prev.cloud,
              connected: true,
              mode: remoteOrigin,
              providerName: providerNameForMode(remoteOrigin),
              backendOnline: remoteOrigin === 'backend' ? true : prev.cloud.backendOnline,
              user: sessionData.user,
              accountEmail: sessionData.user.email,
              lastSyncedAt: Date.now(),
              syncStatus: 'synced',
            },
          }),
          false,
          true,
        );
        const activeRoom = activeRoomRef.current;
        if (remappedId && activeRoom.groupId) {
          setLastRemappedRoom({ fromId: activeRoom.groupId, toId: remappedId, at: Date.now() });
          void ensureRoomInCollabRef.current?.(remappedId, activeRoom.subjectId, true);
        } else if (activeRoom.groupId) {
          void ensureRoomInCollabRef.current?.(activeRoom.groupId, activeRoom.subjectId, true);
        }
      } catch (err) {
        if (cancelled) return;
        const status = (err as Error & { status?: number })?.status;
        if (status === 401) {
          commitState(
            (prev) => ({
              ...prev,
              cloud: {
                ...prev.cloud,
                connected: false,
                user: null,
                accountEmail: '',
                syncStatus: 'offline',
                onlinePeerCount: 0,
              },
            }),
            false,
            true,
          );
        } else {
          patchWorkspace((prev) => ({
            ...prev,
            cloud: {
              ...prev.cloud,
              backendOnline: false,
              syncStatus: 'offline',
            },
          }));
        }
      }
    };

    void restoreSession();
    return () => {
      cancelled = true;
    };
  }, [commitState, patchWorkspace]);

  const mergeIncomingMindMap = useCallback(
    (
      existingMap: SubjectMindMap,
      incomingMap: SubjectMindMap,
      groupId: string,
      subjectId: string,
    ): { readonly merged: SubjectMindMap; readonly needsImagePull: boolean } => {
      let needsImagePull = false;
      const existingImagesById = new Map((existingMap.images ?? []).map((img) => [img.id, img]));
      const mergedImages = (incomingMap.images ?? []).map((img) => {
        if (img.src !== SUPABASE_KEEP_LOCAL_IMAGE_SENTINEL) return img;
        const localImg = existingImagesById.get(img.id);
        if (localImg && localImg.src && localImg.src !== SUPABASE_KEEP_LOCAL_IMAGE_SENTINEL) {
          return { ...img, src: localImg.src };
        }
        needsImagePull = true;
        return img;
      });

      const localEdit = localEditingNodeRef.current;
      let mergedNodes = incomingMap.nodes;
      if (
        localEdit &&
        localEdit.groupId === groupId &&
        localEdit.subjectId === subjectId
      ) {
        const localNode = existingMap.nodes.find((n) => n.id === localEdit.nodeId);
        if (localNode) {
          mergedNodes = incomingMap.nodes.map((n) =>
            n.id === localNode.id ? { ...n, text: localNode.text } : n,
          );
        }
      }

      return {
        merged: {
          ...incomingMap,
          nodes: mergedNodes,
          images: mergedImages,
        },
        needsImagePull,
      };
    },
    [],
  );

  const pullSingleSubjectFromSupabase = useCallback(
    async (groupId: string, subjectId: string): Promise<boolean> => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
      if (pullInFlightRef.current) return false;
      const key = `${groupId}:${subjectId}`;
      if (pendingMindMapsRef.current.has(key)) return false;
      const cloud = workspaceRef.current.cloud;
      if (cloud.mode !== 'supabase' || !cloud.user) return false;

      pullInFlightRef.current = true;
      try {
        const token = (await getFreshSupabaseToken()) ?? cloud.user.token;
        if (!token) return false;

        const remoteSubj = await supabaseFetchSubject(
          cloud.supabaseUrl,
          cloud.supabaseAnonKey,
          token,
          subjectId,
        );
        if (!remoteSubj) return false;
        // Re-check after network round-trip so active local edits are never overwritten
        if (pendingMindMapsRef.current.has(key)) return false;

        commitState(
          (prev) => ({
            ...prev,
            cloud: {
              ...prev.cloud,
              syncStatus: 'synced',
              lastSyncedAt: Math.max(prev.cloud.lastSyncedAt, remoteSubj.updatedAt),
            },
            groups: prev.groups.map((g) => {
              if (g.id !== groupId) return g;
              const exists = g.subjects.some((s) => s.id === subjectId);
              if (!exists) {
                return { ...g, subjects: [...g.subjects, remoteSubj] };
              }
              return {
                ...g,
                subjects: g.subjects.map((subj) => {
                  if (subj.id !== subjectId) return subj;
                  const { merged } = mergeIncomingMindMap(
                    subj.mindMap,
                    remoteSubj.mindMap,
                    groupId,
                    subjectId,
                  );
                  return {
                    ...subj,
                    name: remoteSubj.name,
                    variantIndex: remoteSubj.variantIndex,
                    position: remoteSubj.position,
                    updatedAt: remoteSubj.updatedAt,
                    mindMap: merged,
                  };
                }),
              };
            }),
          }),
          false,
          true,
        );
        return true;
      } finally {
        pullInFlightRef.current = false;
      }
    },
    [commitState, getFreshSupabaseToken, mergeIncomingMindMap],
  );

  const pullGroupSubjectsFromSupabase = useCallback(
    async (groupId: string): Promise<boolean> => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
      if (pullInFlightRef.current) return false;
      const cloud = workspaceRef.current.cloud;
      if (cloud.mode !== 'supabase' || !cloud.user) return false;

      pullInFlightRef.current = true;
      try {
        const token = (await getFreshSupabaseToken()) ?? cloud.user.token;
        if (!token) return false;

        const remoteSubjects = await supabaseFetchGroupSubjects(
          cloud.supabaseUrl,
          cloud.supabaseAnonKey,
          token,
          groupId,
        );
        if (!remoteSubjects) return false;
        lastGroupPullAtRef.current.set(groupId, Date.now());

        commitState(
          (prev) => {
            const targetGroup = prev.groups.find((g) => g.id === groupId);
            if (!targetGroup) return prev;
            // Don't wipe brand-new rooms whose remote insert may still be settling
            if (remoteSubjects.length === 0 && targetGroup.subjects.length > 0 && Date.now() - targetGroup.createdAt < 6000) {
              return prev;
            }
            const localById = new Map(targetGroup.subjects.map((s) => [s.id, s]));
            const mergedSubjects: SubjectIsland[] = remoteSubjects.map((rs) => {
              const local = localById.get(rs.id);
              const pendingKey = `${groupId}:${rs.id}`;
              if (local && pendingMindMapsRef.current.has(pendingKey)) {
                return local;
              }
              if (!local) return rs;
              const { merged } = mergeIncomingMindMap(local.mindMap, rs.mindMap, groupId, rs.id);
              return {
                ...rs,
                blobColor: rs.blobColor ?? local.blobColor,
                blobSize: rs.blobSize ?? local.blobSize,
                scale: rs.scale ?? local.scale,
                mindMap: merged,
              };
            });
            // Keep any locally pending subjects that haven't hit Postgres yet
            const remoteIds = new Set(remoteSubjects.map((s) => s.id));
            for (const localSubj of targetGroup.subjects) {
              if (!remoteIds.has(localSubj.id) && pendingMindMapsRef.current.has(`${groupId}:${localSubj.id}`)) {
                mergedSubjects.push(localSubj);
              }
            }
            const newestRemoteTs = mergedSubjects.reduce(
              (acc, s) => Math.max(acc, s.updatedAt || 0),
              prev.cloud.lastSyncedAt,
            );
            return {
              ...prev,
              cloud: {
                ...prev.cloud,
                syncStatus: pendingMindMapsRef.current.size === 0 ? 'synced' : prev.cloud.syncStatus,
                lastSyncedAt: Math.max(prev.cloud.lastSyncedAt, newestRemoteTs),
              },
              groups: prev.groups.map((g) =>
                g.id === groupId
                  ? { ...g, syncOrigin: 'supabase' as const, subjects: mergedSubjects }
                  : g,
              ),
            };
          },
          false,
          true,
        );
        return true;
      } finally {
        pullInFlightRef.current = false;
      }
    },
    [commitState, getFreshSupabaseToken, mergeIncomingMindMap],
  );

  // Handle incoming real-time server/Supabase WebSocket events
  const handleRealtimeEvent = useCallback(
    (event: CollabRealtimeEvent) => {
      const selfId = workspaceRef.current.cloud.user?.id;
      const selfClientId = tabIdRef.current;

      if (event.type === 'CONNECTING') {
        patchWorkspace((prev) => ({
          ...prev,
          cloud: {
            ...prev.cloud,
            realtimeStatus: 'connecting',
          },
        }));
        return;
      }

      if (event.type === 'CONNECTED') {
        patchWorkspace((prev) => ({
          ...prev,
          cloud: {
            ...prev.cloud,
            connected: true,
            backendOnline: prev.cloud.mode === 'backend' ? true : prev.cloud.backendOnline,
            realtimeStatus: 'connected',
            syncStatus: 'synced',
            lastSyncedAt: Date.now(),
          },
        }));
        return;
      }

      if (event.type === 'ERROR') {
        patchWorkspace((prev) => ({
          ...prev,
          cloud: {
            ...prev.cloud,
            realtimeStatus: 'error',
          },
        }));
        return;
      }

      if (event.type === 'DISCONNECTED') {
        remoteCursorMapRef.current.clear();
        remoteLiveStrokeMapRef.current.clear();
        setRemoteCursors([]);
        setRemoteLiveStrokes([]);
        setOnlineMembers([]);
        patchWorkspace((prev) => ({
          ...prev,
          cloud: {
            ...prev.cloud,
            realtimeStatus: 'disconnected',
            syncStatus: prev.cloud.connected ? 'offline' : prev.cloud.syncStatus,
            onlinePeerCount: 0,
          },
        }));
        return;
      }

      if (event.type === 'ROOM_PRESENCE') {
        const peersOnly = event.members.filter((m) =>
          m.clientId ? m.clientId !== selfClientId : m.id !== selfId,
        );
        onlineMembersRef.current = event.members;
        setOnlineMembers(event.members);
        patchWorkspace((prev) => ({
          ...prev,
          cloud: {
            ...prev.cloud,
            onlinePeerCount: peersOnly.length,
          },
          groups: prev.groups.map((g) => {
            if (g.id !== event.groupId) return g;
            const onlineById = new Map<string, CollaboratorPresence>();
            for (const m of event.members) {
              onlineById.set(m.id, m);
            }
            const mergedMembers: CollaboratorPresence[] = g.members.map((m) => {
              const live = onlineById.get(m.id);
              return live
                ? {
                    ...m,
                    name: live.name || m.name,
                    sealChar: live.sealChar || m.sealChar,
                    avatarUrl: live.avatarUrl ?? m.avatarUrl,
                    isOnline: true,
                    activeSubjectId: live.activeSubjectId,
                    activeSubjectName: live.activeSubjectName,
                    activeNodeId: live.activeNodeId,
                    activeAction: live.activeAction,
                    lastSeen: live.lastSeen,
                  }
                : { ...m, isOnline: false };
            });
            for (const live of event.members) {
              if (!mergedMembers.some((m) => m.id === live.id)) {
                mergedMembers.push({ ...live, isOnline: true });
              }
            }
            return { ...g, members: mergedMembers };
          }),
        }));
        return;
      }

      if (event.type === 'REMOTE_CURSOR') {
        const cursorKey = event.cursor.clientId || event.cursor.userId;
        if (event.cursor.clientId ? event.cursor.clientId === selfClientId : event.cursor.userId === selfId) {
          return;
        }
        remoteCursorMapRef.current.set(cursorKey, event.cursor);
        flushCursorsState();
        return;
      }

      if (event.type === 'CURSOR_LEAVE') {
        let cursorChanged = false;
        let strokeChanged = false;
        for (const [key, cursor] of remoteCursorMapRef.current.entries()) {
          if (
            (event.clientId && (key === event.clientId || cursor.clientId === event.clientId)) ||
            (!event.clientId && cursor.userId === event.userId)
          ) {
            remoteCursorMapRef.current.delete(key);
            cursorChanged = true;
          }
        }
        for (const [key, stroke] of remoteLiveStrokeMapRef.current.entries()) {
          if (
            (event.clientId && (key === event.clientId || stroke.clientId === event.clientId)) ||
            (!event.clientId && stroke.userId === event.userId)
          ) {
            remoteLiveStrokeMapRef.current.delete(key);
            strokeChanged = true;
          }
        }
        if (cursorChanged) flushCursorsState();
        if (strokeChanged) flushLiveStrokesState();
        return;
      }

      if (event.type === 'MINDMAP_ACK') {
        patchWorkspace((prev) => ({
          ...prev,
          cloud: {
            ...prev.cloud,
            syncStatus: 'synced',
            lastSyncedAt: event.updatedAt,
          },
        }));
        return;
      }

      if (event.type === 'MINDMAP_DELTA') {
        if (event.senderClientId === selfClientId) return;
        const { delta } = event;
        if (delta.kind === 'stroke-live') {
          if (!delta.stroke) {
            if (remoteLiveStrokeMapRef.current.delete(event.senderClientId)) {
              flushLiveStrokesState();
            }
          } else {
            remoteLiveStrokeMapRef.current.set(event.senderClientId, {
              clientId: event.senderClientId,
              userId: event.senderUserId,
              name: event.senderName,
              accentToken: event.senderAccentToken,
              subjectId: event.subjectId,
              stroke: delta.stroke,
              updatedAt: event.updatedAt,
            });
            flushLiveStrokesState();
          }
          return;
        }

        patchWorkspace((prev) => ({
          ...prev,
          groups: prev.groups.map((g) => {
            if (g.id !== event.groupId) return g;
            return {
              ...g,
              subjects: g.subjects.map((subj) => {
                if (subj.id !== event.subjectId) return subj;
                if (delta.kind === 'node-move') {
                  const posById = new Map(delta.updates.map((u) => [u.id, u]));
                  return {
                    ...subj,
                    mindMap: {
                      ...subj.mindMap,
                      nodes: subj.mindMap.nodes.map((n) => {
                        const nextPos = posById.get(n.id);
                        return nextPos ? { ...n, x: nextPos.x, y: nextPos.y } : n;
                      }),
                    },
                  };
                }
                if (delta.kind === 'node-resize') {
                  return {
                    ...subj,
                    mindMap: {
                      ...subj.mindMap,
                      nodes: subj.mindMap.nodes.map((n) =>
                        n.id === delta.id
                          ? {
                              ...n,
                              x: delta.x,
                              y: delta.y,
                              width: delta.width,
                              height: delta.height,
                            }
                          : n,
                      ),
                    },
                  };
                }
                if (delta.kind === 'node-text') {
                  const localEdit = localEditingNodeRef.current;
                  if (
                    localEdit &&
                    localEdit.groupId === event.groupId &&
                    localEdit.subjectId === event.subjectId &&
                    localEdit.nodeId === delta.id
                  ) {
                    return subj;
                  }
                  return {
                    ...subj,
                    mindMap: {
                      ...subj.mindMap,
                      nodes: subj.mindMap.nodes.map((n) =>
                        n.id === delta.id ? { ...n, text: delta.text } : n,
                      ),
                    },
                  };
                }
                return subj;
              }),
            };
          }),
        }));
        return;
      }

      if (event.type === 'MINDMAP_SYNC_HINT') {
        if (event.senderClientId === selfClientId) return;
        void pullSingleSubjectFromSupabase(event.groupId, event.subjectId);
        return;
      }

      if (event.type === 'MINDMAP_UPDATED') {
        if (event.senderClientId && event.senderClientId === selfClientId) return;
        const subjectKey = `${event.groupId}:${event.subjectId}`;
        if (!event.senderClientId) {
          // postgres_changes DB echoes have no senderClientId — ignore if we have unsaved local
          // edits in flight, just edited locally, or the DB timestamp matches/precedes our own save.
          if (pendingMindMapsRef.current.has(subjectKey)) return;
          const lastSavedAt = lastSelfSavedUpdatedAtRef.current.get(subjectKey) ?? 0;
          if (event.updatedAt <= lastSavedAt) return;
          const lastLocalAt = lastLocalEditAtRef.current.get(subjectKey) ?? 0;
          if (Date.now() - lastLocalAt < 2500) return;
        }
        let shouldPullMissingImages = false;
        commitState(
          (prev) => ({
            ...prev,
            cloud: {
              ...prev.cloud,
              syncStatus: 'synced',
              lastSyncedAt: event.updatedAt,
            },
            groups: prev.groups.map((g) => {
              if (g.id !== event.groupId) return g;
              return {
                ...g,
                subjects: g.subjects.map((subj) => {
                  if (subj.id !== event.subjectId) return subj;
                  if (!event.senderClientId && event.updatedAt <= subj.updatedAt) {
                    return subj;
                  }
                  const { merged, needsImagePull } = mergeIncomingMindMap(
                    subj.mindMap,
                    event.mindMap,
                    event.groupId,
                    event.subjectId,
                  );
                  if (needsImagePull) shouldPullMissingImages = true;
                  return { ...subj, updatedAt: event.updatedAt, mindMap: merged };
                }),
              };
            }),
          }),
          false,
          true,
        );
        if (shouldPullMissingImages) {
          void pullSingleSubjectFromSupabase(event.groupId, event.subjectId);
        }
        return;
      }

      if (event.type === 'SUBJECT_ADDED') {
        commitState(
          (prev) => ({
            ...prev,
            cloud: {
              ...prev.cloud,
              syncStatus: 'synced',
              lastSyncedAt: Date.now(),
            },
            groups: prev.groups.map((g) => {
              if (g.id !== event.groupId) return g;
              const exists = g.subjects.some((s) => s.id === event.subject.id);
              const nextSubjects = exists
                ? g.subjects.map((s) =>
                    s.id === event.subject.id
                      ? {
                          ...event.subject,
                          blobColor: event.subject.blobColor ?? s.blobColor,
                          blobSize: event.subject.blobSize ?? s.blobSize,
                          scale: event.subject.scale ?? s.scale,
                        }
                      : s,
                  )
                : [...g.subjects, event.subject];
              return { ...g, subjects: nextSubjects };
            }),
          }),
          false,
          true,
        );
        return;
      }

      if (event.type === 'SUBJECT_DELETED') {
        commitState(
          (prev) => ({
            ...prev,
            groups: prev.groups.map((g) =>
              g.id === event.groupId
                ? { ...g, subjects: g.subjects.filter((s) => s.id !== event.subjectId) }
                : g,
            ),
          }),
          false,
          true,
        );
        return;
      }

      if (event.type === 'GROUP_UPDATED') {
        commitState(
          (prev) => {
            const exists = prev.groups.some((g) => g.id === event.group.id);
            const nextGroups = exists
              ? prev.groups.map((g) => (g.id === event.group.id ? event.group : g))
              : ensureTrailingEmptySlip([...prev.groups.filter((g) => !g.isEmpty), event.group]);
            return {
              ...prev,
              groups: nextGroups,
              cloud: {
                ...prev.cloud,
                syncStatus: 'synced',
                lastSyncedAt: Date.now(),
              },
            };
          },
          false,
          true,
        );
      }
    },
    [
      commitState,
      flushCursorsState,
      flushLiveStrokesState,
      mergeIncomingMindMap,
      patchWorkspace,
      pullSingleSubjectFromSupabase,
    ],
  );

  // Live WebSocket connection lifecycle (ONLY for Supabase or Backend modes)
  const authToken = workspace.cloud.user?.token ?? '';
  const authUserId = workspace.cloud.user?.id ?? '';
  useEffect(() => {
    const cloud = workspaceRef.current.cloud;
    if (
      !cloud.user ||
      !cloud.connected ||
      cloud.mode === 'local' ||
      cloud.mode === 'personal-drive'
    ) {
      if (realtimeConnRef.current) {
        realtimeConnRef.current.close();
        realtimeConnRef.current = null;
      }
      remoteCursorMapRef.current.clear();
      remoteLiveStrokeMapRef.current.clear();
      setRemoteCursors([]);
      setRemoteLiveStrokes([]);
      setOnlineMembers([]);
      return undefined;
    }

    let conn: RealtimeConnectionHandle | null = null;
    if (cloud.mode === 'supabase') {
      if (cloud.supabaseUrl.trim() && cloud.supabaseAnonKey.trim()) {
        conn = createSupabaseRealtimeConnection(
          cloud.supabaseUrl,
          cloud.supabaseAnonKey,
          cloud.user,
          tabIdRef.current,
          handleRealtimeEvent,
          () => getFreshSupabaseToken(false),
        );
      }
    } else if (cloud.mode === 'backend') {
      conn = createBackendRealtimeConnection(
        cloud.serverUrl,
        cloud.user.token,
        tabIdRef.current,
        handleRealtimeEvent,
      );
    }

    realtimeConnRef.current = conn;
    if (conn && activeRoomRef.current.groupId) {
      conn.joinRoom(
        activeRoomRef.current.groupId,
        activeRoomRef.current.subjectId,
        activeRoomRef.current.subjectName,
      );
    }

    return () => {
      conn?.close();
      if (realtimeConnRef.current === conn) {
        realtimeConnRef.current = null;
      }
    };
  }, [
    authUserId,
    workspace.cloud.connected,
    workspace.cloud.mode,
    workspace.cloud.serverUrl,
    workspace.cloud.supabaseUrl,
    workspace.cloud.supabaseAnonKey,
    getFreshSupabaseToken,
    handleRealtimeEvent,
  ]);

  // Push refreshed JWTs into the live Realtime socket seamlessly without reconnecting
  useEffect(() => {
    if (authToken) {
      realtimeConnRef.current?.updateAuth?.(authToken);
    }
  }, [authToken]);

  // Resilient fallback sync when WebSocket is degraded/blocked on restrictive Wi-Fi + proactive JWT refresh
  useEffect(() => {
    const pollTimer = window.setInterval(() => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      const cloud = workspaceRef.current.cloud;
      if (cloud.mode !== 'supabase' || !cloud.user) return;
      if (isJwtExpiringSoon(cloud.user.token, 300)) {
        void getFreshSupabaseToken(true);
      }
      if (pollBackoffSkipsRef.current > 0) {
        pollBackoffSkipsRef.current -= 1;
        return;
      }
      const room = activeRoomRef.current;
      if (
        room.groupId &&
        room.subjectId &&
        cloud.realtimeStatus !== 'connected' &&
        pendingMindMapsRef.current.size === 0 &&
        !pullInFlightRef.current
      ) {
        const group = workspaceRef.current.groups.find((g) => g.id === room.groupId);
        if (group?.syncOrigin === 'supabase') {
          void pullSingleSubjectFromSupabase(room.groupId, room.subjectId).then((ok) => {
            if (ok) {
              pollBackoffSkipsRef.current = 0;
            } else {
              // Back off up to 4 poll intervals (~30s) on flaky Wi-Fi so we don't hammer broken connections
              pollBackoffSkipsRef.current = Math.min(4, pollBackoffSkipsRef.current + 2);
            }
          });
        }
      }
    }, 6000);

    const handleOnlineRecovery = () => {
      pollBackoffSkipsRef.current = 0;
      driveSaveFailuresRef.current = 0;
      restSaveFailuresRef.current.clear();
      for (const key of pendingMindMapsRef.current.keys()) {
        flushRestSaveRef.current?.(key, 300);
      }
      if (driveSaveDirtyRef.current) {
        schedulePersonalDriveAutoSave(600);
      }
      const room = activeRoomRef.current;
      if (room.groupId) {
        void ensureRoomInCollabRef.current?.(room.groupId, room.subjectId, true);
      }
    };
    window.addEventListener('online', handleOnlineRecovery);

    return () => {
      window.clearInterval(pollTimer);
      window.removeEventListener('online', handleOnlineRecovery);
    };
  }, [getFreshSupabaseToken, pullSingleSubjectFromSupabase, schedulePersonalDriveAutoSave]);

  // Flush pending mind-map edits on page hide / unload (both Backend and Supabase!)
  useEffect(() => {
    const flushPendingSaves = () => {
      const cloud = workspaceRef.current.cloud;
      if (cloud.user && (cloud.mode === 'backend' || cloud.mode === 'supabase')) {
        for (const item of pendingMindMapsRef.current.values()) {
          if (cloud.mode === 'supabase') {
            void supabaseSaveMindMap(
              cloud.supabaseUrl,
              cloud.supabaseAnonKey,
              cloud.user.token,
              item.groupId,
              item.subjectId,
              item.mindMap,
              true,
            ).catch(() => undefined);
          } else {
            void backendSaveMindMap(
              cloud.serverUrl,
              cloud.user.token,
              tabIdRef.current,
              item.groupId,
              item.subjectId,
              item.mindMap,
              true,
            ).catch(() => undefined);
          }
        }
        pendingMindMapsRef.current.clear();
      }
    };
    window.addEventListener('beforeunload', flushPendingSaves);
    return () => {
      window.removeEventListener('beforeunload', flushPendingSaves);
      for (const t of wsPatchTimersRef.current.values()) window.clearTimeout(t);
      for (const t of restSaveTimersRef.current.values()) window.clearTimeout(t);
      for (const t of islandPosTimersRef.current.values()) window.clearTimeout(t);
      if (driveSaveTimerRef.current !== null) window.clearTimeout(driveSaveTimerRef.current);
    };
  }, []);

  // Same-browser BroadcastChannel + cross-tab localStorage listener
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return undefined;

    const channel = new BroadcastChannel(CHANNEL_NAME);
    channelRef.current = channel;

    const updateTabCount = () => {
      const count = 1 + peerTabsRef.current.size;
      patchWorkspace((prev) =>
        prev.cloud.activeTabCount === count
          ? prev
          : {
              ...prev,
              cloud: {
                ...prev.cloud,
                activeTabCount: count,
              },
            },
      );
    };

    channel.onmessage = (event: MessageEvent<SyncEnvelope>) => {
      const data = event.data;
      if (!data || data.senderId === tabIdRef.current) return;

      if (data.type === 'TAB_PING') {
        peerTabsRef.current.add(data.senderId);
        updateTabCount();
        channel.postMessage({
          type: 'TAB_PONG',
          senderId: tabIdRef.current,
          timestamp: Date.now(),
        } satisfies SyncEnvelope);
      } else if (data.type === 'TAB_PONG') {
        peerTabsRef.current.add(data.senderId);
        updateTabCount();
      } else if (data.type === 'STATE_SYNC' && data.payload) {
        patchWorkspace((prev) => {
          if (prev.cloud.user && data.payload?.cloud.user?.id !== prev.cloud.user.id) {
            return prev;
          }
          if (data.payload && data.payload.updatedAt > prev.updatedAt) {
            return {
              ...data.payload,
              cloud: {
                ...data.payload.cloud,
                backendOnline: prev.cloud.backendOnline,
                aiBackendConfigured: prev.cloud.aiBackendConfigured,
                onlinePeerCount: prev.cloud.onlinePeerCount,
                activeTabCount: 1 + peerTabsRef.current.size,
                personalDrive: {
                  ...data.payload.cloud.personalDrive,
                  connected: prev.cloud.personalDrive.connected,
                  hasSavedFolderHandle: prev.cloud.personalDrive.hasSavedFolderHandle,
                },
              },
            };
          }
          return prev;
        });
      }
    };

    channel.postMessage({
      type: 'TAB_PING',
      senderId: tabIdRef.current,
      timestamp: Date.now(),
    } satisfies SyncEnvelope);

    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY || !e.newValue) return;
      try {
        const incoming = JSON.parse(e.newValue) as AppWorkspaceState;
        patchWorkspace((prev) => {
          if (prev.cloud.user && incoming.cloud?.user?.id !== prev.cloud.user.id) return prev;
          if (incoming.updatedAt > prev.updatedAt) {
            return {
              ...incoming,
              cloud: {
                ...incoming.cloud,
                backendOnline: prev.cloud.backendOnline,
                aiBackendConfigured: prev.cloud.aiBackendConfigured,
                onlinePeerCount: prev.cloud.onlinePeerCount,
                activeTabCount: 1 + peerTabsRef.current.size,
                personalDrive: {
                  ...incoming.cloud.personalDrive,
                  connected: prev.cloud.personalDrive.connected,
                  hasSavedFolderHandle: prev.cloud.personalDrive.hasSavedFolderHandle,
                },
              },
            };
          }
          return prev;
        });
      } catch {
        // Ignore malformed storage payload
      }
    };

    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('storage', onStorage);
      channel.close();
      channelRef.current = null;
    };
  }, [patchWorkspace]);

  // ===========================================================================
  // PERSONAL CLOUD DRIVE BINDING & PLAN A ASSET VAULT ACTIONS
  // ===========================================================================

  const applyBindDriveOutcome = useCallback(
    async (outcome: BindDriveOutcome): Promise<BindDriveOutcome> => {
      if (!outcome.ok) return outcome;

      const currentCloud = workspaceRef.current.cloud;
      const hasSupabaseCreds = Boolean(
        (currentCloud.supabaseUrl.trim() || outcome.loadedWorkspace?.cloudSettings?.supabaseUrl?.trim()) &&
          (currentCloud.supabaseAnonKey.trim() || outcome.loadedWorkspace?.cloudSettings?.supabaseAnonKey?.trim()),
      );
      const currentlyLoggedInCollab = Boolean(
        currentCloud.user &&
          (currentCloud.mode === 'supabase' ||
            currentCloud.mode === 'backend' ||
            hasSupabaseCreds),
      );
      const nextMode: CloudBackendMode = currentlyLoggedInCollab
        ? currentCloud.mode === 'backend'
          ? 'backend'
          : 'supabase'
        : 'personal-drive';

      const now = Date.now();
      const loaded = outcome.loadedWorkspace;
      const taggedDriveGroups = loaded
        ? pruneUntouchedLegacyDemoGroups(loaded.groups).map((g) => ({
            ...g,
            syncOrigin: g.syncOrigin === 'supabase' ? ('supabase' as const) : ('drive' as const),
          }))
        : null;

      commitState(
        (prev) => {
          let nextGroups = prev.groups;
          if (taggedDriveGroups) {
            if (!currentlyLoggedInCollab) {
              nextGroups = ensureTrailingEmptySlip(taggedDriveGroups);
            } else {
              // When already signed into Supabase/Backend, live remote rooms always take priority;
              // only append truly distinct Drive-only rooms (matching neither ID nor room code).
              const existingNonEmpty = prev.groups.filter((g) => !g.isEmpty);
              const existingIds = new Set(existingNonEmpty.map((g) => g.id));
              const existingCodes = new Set(
                existingNonEmpty.map((g) => normalizeRoomCode(g.code)).filter(Boolean),
              );
              const extraDriveGroups = taggedDriveGroups.filter((g) => {
                if (existingIds.has(g.id)) return false;
                const code = normalizeRoomCode(g.code);
                if (code && existingCodes.has(code)) return false;
                return true;
              });
              if (extraDriveGroups.length > 0) {
                nextGroups = ensureTrailingEmptySlip([
                  ...existingNonEmpty,
                  ...extraDriveGroups,
                ]);
              }
            }
          }
          const mergedCloud = mergeSyncedCloudSettings(prev.cloud, loaded?.cloudSettings, false);
          return {
            ...prev,
            groups: nextGroups,
            darkMode:
              loaded && !currentlyLoggedInCollab ? loaded.darkMode : prev.darkMode,
            cloud: {
              ...mergedCloud,
              mode: nextMode,
              providerName: providerNameForMode(nextMode),
              connected: nextMode === 'personal-drive' ? true : mergedCloud.connected,
              syncStatus: 'synced',
              lastSyncedAt: now,
              personalDrive: {
                ...mergedCloud.personalDrive,
                provider: outcome.provider,
                connected: true,
                accountLabel: outcome.accountLabel,
                userName: outcome.userName ?? mergedCloud.personalDrive.userName ?? '',
                userEmail: outcome.userEmail ?? mergedCloud.personalDrive.userEmail ?? '',
                userAvatar: outcome.userAvatar ?? mergedCloud.personalDrive.userAvatar ?? '',
                tokenExpiresAt: outcome.tokenExpiresAt ?? null,
                folderName: outcome.folderName,
                folderId: outcome.folderId,
                lastSavedAt: loaded ? loaded.savedAt : now,
                hasSavedFolderHandle:
                  outcome.provider === 'local-folder'
                    ? true
                    : mergedCloud.personalDrive.hasSavedFolderHandle,
              },
            },
          };
        },
        true,
        true, // Skip debounced write; if no file existed yet or local settings need syncing we write below
      );

      // If Drive had no file yet, OR local device already has Supabase/AI settings that Drive backup didn't have yet, push them to Drive!
      const localCloud = workspaceRef.current.cloud;
      const localHasSettings = Boolean(
        localCloud.supabaseUrl.trim() ||
          localCloud.supabaseAnonKey.trim() ||
          localCloud.aiApiKey.trim() ||
          localCloud.aiApiBaseUrl.trim() ||
          localCloud.aiModel.trim(),
      );
      const driveMissingSettings =
        localHasSettings &&
        (!loaded?.cloudSettings?.supabaseUrl && localCloud.supabaseUrl.trim() ||
          !loaded?.cloudSettings?.supabaseAnonKey && localCloud.supabaseAnonKey.trim() ||
          !loaded?.cloudSettings?.aiApiKey && localCloud.aiApiKey.trim());

      if (!loaded || driveMissingSettings) {
        const writeRes = await saveWorkspaceToActiveDrive(workspaceRef.current);
        if (writeRes.ok && writeRes.savedAt) {
          patchWorkspace((prev) => ({
            ...prev,
            cloud: {
              ...prev.cloud,
              personalDrive: {
                ...prev.cloud.personalDrive,
                lastSavedAt: writeRes.savedAt ?? Date.now(),
              },
            },
          }));
        }
      }

      return outcome;
    },
    [commitState, patchWorkspace],
  );

  // Automatically restore unexpired Google session from sessionStorage across page reloads
  useEffect(() => {
    let cancelled = false;
    void tryRestoreGoogleDriveSession().then((restored) => {
      if (cancelled || !restored || !restored.ok) return;
      void applyBindDriveOutcome(restored);
    });
    return () => {
      cancelled = true;
    };
  }, [applyBindDriveOutcome]);

  const bindLocalCloudFolder = useCallback(async (): Promise<BindDriveOutcome> => {
    const outcome = await connectLocalCloudFolder();
    return applyBindDriveOutcome(outcome);
  }, [applyBindDriveOutcome]);

  const reconnectSavedLocalFolder = useCallback(async (): Promise<BindDriveOutcome> => {
    const outcome = await reconnectSavedLocalCloudFolder();
    return applyBindDriveOutcome(outcome);
  }, [applyBindDriveOutcome]);

  const bindGoogleDriveWithOAuth = useCallback(
    async (clientId: string, options?: GoogleOAuthOptions): Promise<BindDriveOutcome> => {
      const outcome = await connectGoogleDriveWithOAuthPopup(clientId, options);
      return applyBindDriveOutcome(outcome);
    },
    [applyBindDriveOutcome],
  );

  const bindGoogleDriveWithToken = useCallback(
    async (accessToken: string): Promise<BindDriveOutcome> => {
      const outcome = await connectGoogleDriveWithToken(accessToken);
      return applyBindDriveOutcome(outcome);
    },
    [applyBindDriveOutcome],
  );

  const unbindCloudDrive = useCallback(() => {
    if (driveSaveTimerRef.current !== null) {
      window.clearTimeout(driveSaveTimerRef.current);
      driveSaveTimerRef.current = null;
    }
    clearActiveDriveRuntime(true);
    commitState(
      (prev) => {
        const nextMode: CloudBackendMode =
          prev.cloud.mode === 'personal-drive'
            ? prev.cloud.supabaseUrl.trim() && prev.cloud.supabaseAnonKey.trim()
              ? 'supabase'
              : 'local'
            : prev.cloud.mode;
        return {
          ...prev,
          cloud: {
            ...prev.cloud,
            mode: nextMode,
            providerName: providerNameForMode(nextMode),
            connected: prev.cloud.mode === 'personal-drive' ? false : prev.cloud.connected,
            syncStatus: prev.cloud.mode === 'personal-drive' ? 'offline' : prev.cloud.syncStatus,
            personalDrive: {
              ...prev.cloud.personalDrive,
              provider: 'none',
              connected: false,
              accountLabel: '',
              userName: '',
              userEmail: '',
              userAvatar: '',
              tokenExpiresAt: null,
              folderName: '',
              folderId: '',
              hasSavedFolderHandle: false,
            },
          },
        };
      },
      true,
      true,
    );
  }, [commitState]);

  const saveNowToCloudDrive = useCallback(async (): Promise<{
    readonly ok: boolean;
    readonly error?: string;
  }> => {
    const res = await saveWorkspaceToActiveDrive(workspaceRef.current);
    if (res.ok) {
      const savedAt = res.savedAt ?? Date.now();
      patchWorkspace((prev) => ({
        ...prev,
        cloud: {
          ...prev.cloud,
          syncStatus: 'synced',
          lastSyncedAt: savedAt,
          personalDrive: {
            ...prev.cloud.personalDrive,
            lastSavedAt: savedAt,
          },
        },
      }));
      return { ok: true };
    }
    if (res.tokenExpired) {
      patchWorkspace((prev) => ({
        ...prev,
        cloud: {
          ...prev.cloud,
          connected: prev.cloud.mode === 'personal-drive' ? false : prev.cloud.connected,
          syncStatus: prev.cloud.mode === 'personal-drive' ? 'offline' : prev.cloud.syncStatus,
          personalDrive: {
            ...prev.cloud.personalDrive,
            connected: false,
            tokenExpiresAt: null,
          },
        },
      }));
    }
    return { ok: false, error: res.error };
  }, [patchWorkspace]);

  const reloadFromCloudDrive = useCallback(async (): Promise<{
    readonly ok: boolean;
    readonly error?: string;
  }> => {
    const res = await loadWorkspaceFromActiveDrive();
    if (!res.ok || !res.payload) {
      if (res.tokenExpired) {
        patchWorkspace((prev) => ({
          ...prev,
          cloud: {
            ...prev.cloud,
            connected: prev.cloud.mode === 'personal-drive' ? false : prev.cloud.connected,
            syncStatus: prev.cloud.mode === 'personal-drive' ? 'offline' : prev.cloud.syncStatus,
            personalDrive: {
              ...prev.cloud.personalDrive,
              connected: false,
              tokenExpiresAt: null,
            },
          },
        }));
      }
      return { ok: false, error: res.error };
    }
    const payload = res.payload;
    const driveGroups: StudyGroup[] = pruneUntouchedLegacyDemoGroups(payload.groups).map((g) => ({
      ...g,
      syncOrigin: g.syncOrigin === 'supabase' ? ('supabase' as const) : ('drive' as const),
    }));
    commitState(
      (prev) => {
        const isInCollabMode = Boolean(
          prev.cloud.user && (prev.cloud.mode === 'supabase' || prev.cloud.mode === 'backend'),
        );
        const mergedCloud = mergeSyncedCloudSettings(prev.cloud, payload.cloudSettings, true);
        let nextGroups: readonly StudyGroup[];
        if (isInCollabMode) {
          const liveRemoteGroups = prev.groups.filter(
            (g) => !g.isEmpty && g.syncOrigin === prev.cloud.mode,
          );
          const remoteIds = new Set(liveRemoteGroups.map((g) => g.id));
          const remoteCodes = new Set(
            liveRemoteGroups.map((g) => normalizeRoomCode(g.code)).filter(Boolean),
          );
          const distinctDriveGroups = driveGroups.filter((g) => {
            if (remoteIds.has(g.id)) return false;
            const code = normalizeRoomCode(g.code);
            if (code && remoteCodes.has(code)) return false;
            return true;
          });
          nextGroups = ensureTrailingEmptySlip([...liveRemoteGroups, ...distinctDriveGroups]);
        } else {
          nextGroups = ensureTrailingEmptySlip(driveGroups);
        }
        return {
          ...prev,
          groups: nextGroups,
          darkMode: payload.darkMode,
          cloud: {
            ...mergedCloud,
            syncStatus: 'synced',
            lastSyncedAt: Date.now(),
            personalDrive: {
              ...mergedCloud.personalDrive,
              lastSavedAt: payload.savedAt,
            },
          },
        };
      },
      true,
      true,
    );
    return { ok: true };
  }, [commitState, patchWorkspace]);

  const archiveAssetToCloudDrive = useCallback(
    async (
      subfolder: 'assets' | 'exports',
      filename: string,
      blobOrDataUrl: Blob | string,
    ): Promise<DriveAssetArchiveResult> => {
      const result = await archiveAssetToActiveDrive(subfolder, filename, blobOrDataUrl);
      if (result.ok) {
        patchWorkspace((prev) => ({
          ...prev,
          cloud: {
            ...prev.cloud,
            personalDrive: {
              ...prev.cloud.personalDrive,
              archivedAssetCount: prev.cloud.personalDrive.archivedAssetCount + 1,
              lastSavedAt: Date.now(),
            },
          },
        }));
      }
      return result;
    },
    [patchWorkspace],
  );

  // ===========================================================================
  // REAL SUPABASE / BACKEND AUTH & CONFIG ACTIONS
  // ===========================================================================

  const testSupabaseProject = useCallback(
    async (url: string, anonKey: string): Promise<SupabaseTestResult> => {
      return testSupabaseConnection(url, anonKey);
    },
    [],
  );

  const registerAccount = useCallback(
    async (
      email: string,
      password: string,
      displayName: string,
      sealChar: string,
    ): Promise<AuthActionResult> => {
      const cloud = workspaceRef.current.cloud;
      const targetMode: 'supabase' | 'backend' =
        cloud.mode === 'supabase' ||
        ((cloud.mode === 'personal-drive' || cloud.mode === 'local') &&
          Boolean(cloud.supabaseUrl.trim() && cloud.supabaseAnonKey.trim()))
          ? 'supabase'
          : 'backend';

      patchWorkspace((prev) => ({
        ...prev,
        cloud: { ...prev.cloud, syncStatus: 'syncing' },
      }));
      try {
        const payload = { email, password, displayName, sealChar };
        const session =
          targetMode === 'supabase'
            ? await supabaseRegister(cloud.supabaseUrl, cloud.supabaseAnonKey, payload)
            : await backendRegister(cloud.serverUrl, payload);

        commitState(
          (prev) => ({
            ...prev,
            groups: mergeRemoteAndLocalGroups(session.groups, prev.groups, targetMode),
            cloud: {
              ...prev.cloud,
              connected: true,
              mode: targetMode,
              providerName: providerNameForMode(targetMode),
              backendOnline: targetMode === 'backend' ? true : prev.cloud.backendOnline,
              user: session.user,
              accountEmail: session.user.email,
              lastSyncedAt: Date.now(),
              syncStatus: 'synced',
            },
          }),
          true,
          true,
        );
        return { ok: true };
      } catch (err) {
        const message = err instanceof Error ? err.message : '註冊失敗，請稍後再試。';
        patchWorkspace((prev) => ({
          ...prev,
          cloud: { ...prev.cloud, syncStatus: 'error' },
        }));
        return { ok: false, error: message };
      }
    },
    [commitState, patchWorkspace],
  );

  const loginAccount = useCallback(
    async (email: string, password: string): Promise<AuthActionResult> => {
      const cloud = workspaceRef.current.cloud;
      const targetMode: 'supabase' | 'backend' =
        cloud.mode === 'supabase' ||
        ((cloud.mode === 'personal-drive' || cloud.mode === 'local') &&
          Boolean(cloud.supabaseUrl.trim() && cloud.supabaseAnonKey.trim()))
          ? 'supabase'
          : 'backend';

      patchWorkspace((prev) => ({
        ...prev,
        cloud: { ...prev.cloud, syncStatus: 'syncing' },
      }));
      try {
        const payload = { email, password };
        const session =
          targetMode === 'supabase'
            ? await supabaseLogin(cloud.supabaseUrl, cloud.supabaseAnonKey, payload)
            : await backendLogin(cloud.serverUrl, payload);

        commitState(
          (prev) => ({
            ...prev,
            groups: mergeRemoteAndLocalGroups(session.groups, prev.groups, targetMode),
            cloud: {
              ...prev.cloud,
              connected: true,
              mode: targetMode,
              providerName: providerNameForMode(targetMode),
              backendOnline: targetMode === 'backend' ? true : prev.cloud.backendOnline,
              user: session.user,
              accountEmail: session.user.email,
              lastSyncedAt: Date.now(),
              syncStatus: 'synced',
            },
          }),
          true,
          true,
        );
        return { ok: true };
      } catch (err) {
        const message = err instanceof Error ? err.message : '登入失敗，請確認帳號與密碼。';
        patchWorkspace((prev) => ({
          ...prev,
          cloud: { ...prev.cloud, syncStatus: 'error' },
        }));
        return { ok: false, error: message };
      }
    },
    [commitState, patchWorkspace],
  );

  const completeSupabaseOAuthSession = useCallback(
    async (
      supabaseUrl: string,
      supabaseAnonKey: string,
      payload: SupabaseOAuthCallbackPayload,
      includeDriveScope: boolean,
    ): Promise<AuthActionResult> => {
      if (!payload.ok || !payload.accessToken) {
        return {
          ok: false,
          error: payload.error || 'Google 登入未完成，請確認 Supabase Google Provider 設定。',
        };
      }

      patchWorkspace((prev) => ({
        ...prev,
        cloud: { ...prev.cloud, syncStatus: 'syncing' },
      }));

      try {
        const session = await supabaseGetMe(
          supabaseUrl,
          supabaseAnonKey,
          payload.accessToken,
          payload.refreshToken,
        );

        let driveConnectedPatch: Partial<PersonalDriveState> | null = null;
        let loadedDriveGroups: StudyGroup[] = [];
        if (includeDriveScope && payload.providerToken) {
          try {
            const driveOutcome = await connectGoogleDriveWithToken(payload.providerToken);
            if (driveOutcome.ok) {
              driveConnectedPatch = {
                provider: 'google-drive',
                connected: true,
                accountLabel: driveOutcome.accountLabel,
                userName: driveOutcome.userName ?? session.user.displayName,
                userEmail: driveOutcome.userEmail ?? session.user.email,
                userAvatar: driveOutcome.userAvatar ?? session.user.avatarUrl ?? '',
                tokenExpiresAt: driveOutcome.tokenExpiresAt ?? null,
                folderName: driveOutcome.folderName,
                folderId: driveOutcome.folderId,
              };
              if (driveOutcome.loadedWorkspace?.groups) {
                loadedDriveGroups = driveOutcome.loadedWorkspace.groups
                  .filter((g) => !g.isEmpty)
                  .map((g) => ({
                    ...g,
                    syncOrigin: g.syncOrigin === 'supabase' ? ('supabase' as const) : ('drive' as const),
                  }));
              }
            }
          } catch {
            // Soft fallback: Google Drive scope is optional; Supabase co-editing still succeeds
          }
        }

        commitState(
          (prev) => {
            const existingNonEmpty = prev.groups.filter((g) => !g.isEmpty);
            const existingIds = new Set(existingNonEmpty.map((g) => g.id));
            const combinedLocalAndDrive = [
              ...existingNonEmpty,
              ...loadedDriveGroups.filter((g) => !existingIds.has(g.id)),
            ];
            return {
              ...prev,
              groups: mergeRemoteAndLocalGroups(session.groups, combinedLocalAndDrive, 'supabase'),
              cloud: {
                ...prev.cloud,
                connected: true,
                mode: 'supabase',
                providerName: providerNameForMode('supabase'),
                supabaseUrl,
                supabaseAnonKey,
                user: session.user,
                accountEmail: session.user.email,
                lastSyncedAt: Date.now(),
                syncStatus: 'synced',
                personalDrive: driveConnectedPatch
                  ? {
                      ...prev.cloud.personalDrive,
                      ...driveConnectedPatch,
                    }
                  : prev.cloud.personalDrive,
              },
            };
          },
          true,
          true,
        );

        return {
          ok: true,
          notice: driveConnectedPatch
            ? '已使用 Google 帳號登入 Supabase 共編，並同步連結 Google 雲端硬碟備份！'
            : '已使用 Google 帳號登入並開啟 Supabase 即時共編！',
        };
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Google 登入驗證失敗，請確認已執行建表 SQL 且 Supabase 設定正確。';
        patchWorkspace((prev) => ({
          ...prev,
          cloud: { ...prev.cloud, syncStatus: 'error' },
        }));
        return { ok: false, error: message };
      }
    },
    [commitState, patchWorkspace],
  );

  // Finish full-page redirect Supabase Google OAuth fallback (e.g. mobile / Safari when popups are blocked)
  useEffect(() => {
    const pending = pendingRedirectOAuthRef.current;
    if (!pending || pending.handledAsPopup || !pending.result) return;
    pendingRedirectOAuthRef.current = null;

    const cloud = workspaceRef.current.cloud;
    const targetUrl = (pending.supabaseUrl || cloud.supabaseUrl).trim();
    const targetKey = (pending.supabaseAnonKey || cloud.supabaseAnonKey).trim();
    if (!targetUrl || !targetKey || !pending.result.ok) return;

    void completeSupabaseOAuthSession(
      targetUrl,
      targetKey,
      pending.result,
      pending.includeDriveScope !== false,
    );
  }, [completeSupabaseOAuthSession]);

  const loginWithGoogleSupabase = useCallback(
    async (options?: {
      readonly supabaseUrl?: string;
      readonly supabaseAnonKey?: string;
      readonly includeDriveScope?: boolean;
    }): Promise<AuthActionResult> => {
      const cloud = workspaceRef.current.cloud;
      const targetUrl = (options?.supabaseUrl ?? cloud.supabaseUrl).trim();
      const targetKey = (options?.supabaseAnonKey ?? cloud.supabaseAnonKey).trim();
      if (!targetUrl || !targetKey) {
        return { ok: false, error: '請先填入 Supabase Project URL 與 Anon Key。' };
      }

      const includeDriveScope = options?.includeDriveScope !== false;
      const loginHint = cloud.personalDrive.userEmail || cloud.accountEmail || undefined;

      // Persist chosen Supabase coordinates before launching OAuth
      commitState(
        (prev) => ({
          ...prev,
          cloud: {
            ...prev.cloud,
            supabaseUrl: targetUrl,
            supabaseAnonKey: targetKey,
          },
        }),
        false,
        true,
      );

      const oauthResult = await startSupabaseGoogleOAuth(targetUrl, targetKey, {
        includeDriveScope,
        loginHint,
      });

      if (oauthResult.status === 'redirected') {
        return { ok: true, notice: '正在前往 Google 登入頁面⋯' };
      }
      if (oauthResult.status === 'error') {
        return { ok: false, error: oauthResult.error };
      }

      return completeSupabaseOAuthSession(
        targetUrl,
        targetKey,
        oauthResult.payload,
        includeDriveScope,
      );
    },
    [commitState, completeSupabaseOAuthSession],
  );

  const logoutAccount = useCallback(async (): Promise<void> => {
    const cloud = workspaceRef.current.cloud;
    realtimeConnRef.current?.close();
    realtimeConnRef.current = null;
    remoteCursorMapRef.current.clear();
    setRemoteCursors([]);

    if (cloud.user?.token) {
      if (cloud.mode === 'supabase') {
        await supabaseLogout(cloud.supabaseUrl, cloud.supabaseAnonKey, cloud.user.token);
      } else if (cloud.mode === 'backend') {
        await backendLogout(cloud.serverUrl, cloud.user.token);
      }
    }

    const fallbackToPersonalDrive = cloud.personalDrive.connected;
    const nextMode: CloudBackendMode = fallbackToPersonalDrive ? 'personal-drive' : cloud.mode;

    commitState(
      (prev) => ({
        ...prev,
        groups: INITIAL_GROUPS,
        cloud: {
          ...prev.cloud,
          mode: nextMode,
          providerName: providerNameForMode(nextMode),
          connected: fallbackToPersonalDrive,
          user: null,
          accountEmail: '',
          onlinePeerCount: 0,
          syncStatus: fallbackToPersonalDrive ? 'synced' : 'offline',
        },
      }),
      true,
      true,
    );
  }, [commitState]);

  const saveCloudConfig = useCallback(
    (patch: CloudConfigPatch) => {
      commitState(
        (prev) => {
          const nextSupabaseUrl =
            patch.supabaseUrl !== undefined ? patch.supabaseUrl.trim() : prev.cloud.supabaseUrl;
          const nextSupabaseAnonKey =
            patch.supabaseAnonKey !== undefined
              ? patch.supabaseAnonKey.trim()
              : prev.cloud.supabaseAnonKey;
          const hasSupabaseCreds = Boolean(nextSupabaseUrl && nextSupabaseAnonKey);
          const requestedMode = patch.mode ?? prev.cloud.mode;
          const nextMode: CloudBackendMode =
            prev.cloud.user && hasSupabaseCreds && requestedMode !== 'backend'
              ? 'supabase'
              : requestedMode;
          const nextConnected =
            nextMode === 'personal-drive'
              ? prev.cloud.personalDrive.connected
              : nextMode === 'supabase' && prev.cloud.user && hasSupabaseCreds
                ? true
                : prev.cloud.connected;
          const nextAiKey =
            patch.aiApiKey !== undefined
              ? patch.aiApiKey.trim()
              : patch.geminiApiKey !== undefined
                ? patch.geminiApiKey.trim()
                : prev.cloud.aiApiKey;
          return {
            ...prev,
            cloud: {
              ...prev.cloud,
              mode: nextMode,
              connected: nextConnected,
              providerName: providerNameForMode(nextMode),
              serverUrl:
                patch.serverUrl !== undefined ? patch.serverUrl.trim() : prev.cloud.serverUrl,
              supabaseUrl: nextSupabaseUrl,
              supabaseAnonKey: nextSupabaseAnonKey,
              geminiApiKey: nextAiKey,
              aiApiKey: nextAiKey,
              aiApiBaseUrl:
                patch.aiApiBaseUrl !== undefined
                  ? patch.aiApiBaseUrl.trim()
                  : prev.cloud.aiApiBaseUrl,
              aiModel:
                patch.aiModel !== undefined ? patch.aiModel.trim() : prev.cloud.aiModel,
              personalDrive: {
                ...prev.cloud.personalDrive,
                googleClientId:
                  patch.googleClientId !== undefined
                    ? patch.googleClientId.trim()
                    : prev.cloud.personalDrive.googleClientId,
                autoArchiveAssets:
                  patch.autoArchiveAssets !== undefined
                    ? patch.autoArchiveAssets
                    : prev.cloud.personalDrive.autoArchiveAssets,
              },
            },
          };
        },
        true,
        !(
          workspaceRef.current.cloud.personalDrive.connected &&
          (patch.supabaseUrl !== undefined ||
            patch.supabaseAnonKey !== undefined ||
            patch.aiApiKey !== undefined ||
            patch.geminiApiKey !== undefined ||
            patch.aiApiBaseUrl !== undefined ||
            patch.aiModel !== undefined)
        ),
      );
    },
    [commitState],
  );

  const setActiveRoom = useCallback(
    (groupId: string | null, subjectId: string | null, subjectName?: string | null) => {
      const resolvedName =
        subjectName !== undefined
          ? subjectName
          : groupId && subjectId
            ? workspaceRef.current.groups
                .find((g) => g.id === groupId)
                ?.subjects.find((s) => s.id === subjectId)?.name ?? null
            : null;
      const prev = activeRoomRef.current;
      if (
        prev.groupId === groupId &&
        prev.subjectId === subjectId &&
        prev.subjectName === resolvedName
      ) {
        return;
      }
      activeRoomRef.current = { groupId, subjectId, subjectName: resolvedName };
      realtimeConnRef.current?.joinRoom(groupId, subjectId, resolvedName);
      if (!subjectId || prev.subjectId !== subjectId) {
        remoteCursorMapRef.current.clear();
        remoteLiveStrokeMapRef.current.clear();
        setRemoteCursors([]);
        setRemoteLiveStrokes([]);
      }
      if (!groupId || prev.groupId !== groupId) {
        setOnlineMembers([]);
      }
      // Collab-first: immediately enter/link the live Supabase room & pull latest remote state
      // whenever the user opens any group or subject while signed into co-editing.
      if (groupId) {
        void ensureRoomInCollabRef.current?.(groupId, subjectId, false);
      }
    },
    [],
  );

  const broadcastCursor = useCallback(
    (
      subjectId: string,
      x: number,
      y: number,
      activity?: { readonly activeNodeId?: string | null; readonly action?: PeerActionKind },
    ) => {
      const conn = realtimeConnRef.current;
      if (!conn) return;
      let groupId = activeRoomRef.current.groupId;
      if (!groupId) {
        const ownerGroup = workspaceRef.current.groups.find((g) =>
          g.subjects.some((s) => s.id === subjectId),
        );
        groupId = ownerGroup?.id ?? null;
      }
      if (!groupId) return;
      conn.sendCursor(groupId, subjectId, x, y, activity);
    },
    [],
  );

  const updatePeerActivity = useCallback(
    (
      groupId: string,
      subjectId: string | null,
      activity: {
        readonly subjectName?: string | null;
        readonly activeNodeId?: string | null;
        readonly action?: PeerActionKind;
      },
    ) => {
      const conn = realtimeConnRef.current;
      if (!conn || !groupId) return;
      conn.sendPeerActivity(groupId, subjectId, activity);
    },
    [],
  );

  const broadcastLiveDelta = useCallback(
    (groupId: string, subjectId: string, delta: MindMapLiveDelta) => {
      const conn = realtimeConnRef.current;
      if (!conn) return;
      const cloud = workspaceRef.current.cloud;
      const group = workspaceRef.current.groups.find((g) => g.id === groupId);
      if (!group || group.isEmpty || !cloud.user) return;
      if (cloud.mode === 'supabase' && group.syncOrigin !== 'supabase') return;
      if (cloud.mode === 'backend' && group.syncOrigin !== 'backend') return;
      conn.sendLiveDelta(groupId, subjectId, delta);
    },
    [],
  );

  const setLocalEditingNode = useCallback(
    (groupId: string | null, subjectId: string | null, nodeId: string | null) => {
      if (!groupId || !subjectId || !nodeId) {
        localEditingNodeRef.current = null;
        return;
      }
      localEditingNodeRef.current = { groupId, subjectId, nodeId };
    },
    [],
  );

  // ===========================================================================
  // WORKSPACE CRUD (PERSONAL DRIVE AUTO-SAVE OR SUPABASE/SQLITE PERSISTENCE)
  // ===========================================================================

  const isRemoteCollabActive = (cloud: CloudSyncState): boolean =>
    Boolean(cloud.user && (cloud.mode === 'supabase' || cloud.mode === 'backend'));

  const isGroupRemoteSynced = (group: StudyGroup | undefined, cloud: CloudSyncState): boolean => {
    if (!group || group.isEmpty || !isRemoteCollabActive(cloud)) return false;
    return cloud.mode === 'supabase'
      ? group.syncOrigin === 'supabase'
      : group.syncOrigin === 'backend';
  };

  const addEmptyBambooSlip = useCallback((): string => {
    const blankSlip = createEmptySlip();
    commitState((prev) => ({
      ...prev,
      groups: [...prev.groups, blankSlip],
    }));
    return blankSlip.id;
  }, [commitState]);

  const createGroupOnSlip = useCallback(
    (slipId: string, name: string, sealText: string): StudyGroup => {
      const trimmedName = name.trim() || '新共讀書齋';
      const resolvedSeal = Array.from(sealText.trim() || trimmedName || '卷')[0] || '卷';
      const code = generateGroupCode();
      const newGroupId = `grp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const cloud = workspaceRef.current.cloud;
      const remoteActive = isRemoteCollabActive(cloud);
      const localFallbackOrigin: StudyGroup['syncOrigin'] = cloud.personalDrive.connected
        ? 'drive'
        : 'local';
      const initialOrigin: StudyGroup['syncOrigin'] = remoteActive
        ? cloud.mode === 'supabase'
          ? 'supabase'
          : 'backend'
        : localFallbackOrigin;
      const selfMember: CollaboratorPresence = cloud.user
        ? {
            id: cloud.user.id,
            name: cloud.user.displayName,
            sealChar: cloud.user.sealChar,
            accentToken: cloud.user.accentToken,
            lastSeen: Date.now(),
          }
        : DEFAULT_COLLABORATORS[0];

      const createdGroup: StudyGroup = {
        id: newGroupId,
        code,
        name: trimmedName,
        isEmpty: false,
        sealText: resolvedSeal,
        createdAt: Date.now(),
        members: [selfMember],
        subjects: [],
        syncOrigin: initialOrigin,
      };

      commitState((prev) => ({
        ...prev,
        groups: ensureTrailingEmptySlip(
          prev.groups.map((g) => (g.id === slipId ? createdGroup : g)),
        ),
        cloud: {
          ...prev.cloud,
          syncStatus: isRemoteCollabActive(prev.cloud) ? 'syncing' : prev.cloud.syncStatus,
        },
      }));

      // Persist ONLY when authenticated in Supabase or Backend mode (0% Supabase in Personal Drive mode!)
      if (remoteActive && cloud.user) {
        const remoteOrigin: 'supabase' | 'backend' =
          cloud.mode === 'supabase' ? 'supabase' : 'backend';
        const persistPromise =
          cloud.mode === 'supabase'
            ? supabaseCreateGroup(cloud.supabaseUrl, cloud.supabaseAnonKey, cloud.user, {
                id: newGroupId,
                code,
                name: trimmedName,
                sealText: resolvedSeal,
              })
            : backendCreateGroup(cloud.serverUrl, cloud.user.token, {
                id: newGroupId,
                code,
                name: trimmedName,
                sealText: resolvedSeal,
              });

        void persistPromise
          .then((serverGroup) => {
            commitState(
              (prev) => ({
                ...prev,
                groups: ensureTrailingEmptySlip(
                  prev.groups.map((g) =>
                    g.id === newGroupId ? { ...serverGroup, syncOrigin: remoteOrigin } : g,
                  ),
                ),
                cloud: {
                  ...prev.cloud,
                  syncStatus: 'synced',
                  lastSyncedAt: Date.now(),
                },
              }),
              false,
              true,
            );
          })
          .catch(() => {
            patchWorkspace((prev) => ({
              ...prev,
              groups: prev.groups.map((g) =>
                g.id === newGroupId ? { ...g, syncOrigin: localFallbackOrigin } : g,
              ),
              cloud: { ...prev.cloud, syncStatus: 'error' },
            }));
          });
      }

      return createdGroup;
    },
    [commitState, patchWorkspace],
  );

  const deleteGroup = useCallback(
    (groupId: string): void => {
      const target = workspaceRef.current.groups.find((g) => g.id === groupId);
      if (!target) return;
      const cloud = workspaceRef.current.cloud;
      const shouldDeleteRemote = isGroupRemoteSynced(target, cloud);

      commitState((prev) => ({
        ...prev,
        groups: ensureTrailingEmptySlip(prev.groups.filter((g) => g.id !== groupId)),
        cloud: {
          ...prev.cloud,
          syncStatus: shouldDeleteRemote ? 'syncing' : prev.cloud.syncStatus,
        },
      }));

      if (shouldDeleteRemote && cloud.user) {
        const persistPromise =
          cloud.mode === 'supabase'
            ? supabaseDeleteGroup(cloud.supabaseUrl, cloud.supabaseAnonKey, cloud.user, groupId)
            : backendDeleteGroup(cloud.serverUrl, cloud.user.token, groupId);

        void persistPromise
          .then(() => {
            patchWorkspace((prev) => ({
              ...prev,
              cloud: {
                ...prev.cloud,
                syncStatus: 'synced',
                lastSyncedAt: Date.now(),
              },
            }));
          })
          .catch(() => {
            patchWorkspace((prev) => ({
              ...prev,
              cloud: { ...prev.cloud, syncStatus: 'synced' },
            }));
          });
      }
    },
    [commitState, patchWorkspace],
  );

  const createGroupDirect = useCallback(
    (
      groupName: string,
      options?: {
        readonly code?: string;
        readonly themeColor?: string;
        readonly iconKey?: RoomIconKey;
      },
    ): StudyGroup => {
      const trimmedName = groupName.trim() || '未命名共編群組';
      const resolvedSeal = Array.from(trimmedName)[0] || 'N';
      const rawCode = options?.code?.trim().toUpperCase();
      const code = rawCode && rawCode.length >= 4 ? rawCode : generateGroupCode();
      const newGroupId = `grp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const cloud = workspaceRef.current.cloud;
      const remoteActive = isRemoteCollabActive(cloud);
      const localFallbackOrigin: StudyGroup['syncOrigin'] = cloud.personalDrive.connected
        ? 'drive'
        : 'local';
      const initialOrigin: StudyGroup['syncOrigin'] = remoteActive
        ? cloud.mode === 'supabase'
          ? 'supabase'
          : 'backend'
        : localFallbackOrigin;
      const selfMember: CollaboratorPresence = cloud.user
        ? {
            id: cloud.user.id,
            name: cloud.user.displayName,
            sealChar: cloud.user.sealChar,
            accentToken: cloud.user.accentToken,
            lastSeen: Date.now(),
          }
        : DEFAULT_COLLABORATORS[0];

      const createdGroup: StudyGroup = {
        id: newGroupId,
        code,
        name: trimmedName,
        isEmpty: false,
        sealText: resolvedSeal,
        themeColor: options?.themeColor || '#5E8E78',
        iconKey: options?.iconKey || 'nodes',
        createdAt: Date.now(),
        members: [selfMember],
        subjects: [],
        syncOrigin: initialOrigin,
      };

      commitState((prev) => ({
        ...prev,
        groups: [createdGroup, ...prev.groups.filter((g) => !g.isEmpty && g.id !== newGroupId)],
        cloud: {
          ...prev.cloud,
          syncStatus: isRemoteCollabActive(prev.cloud) ? 'syncing' : prev.cloud.syncStatus,
        },
      }));

      if (remoteActive && cloud.user) {
        const remoteOrigin: 'supabase' | 'backend' =
          cloud.mode === 'supabase' ? 'supabase' : 'backend';
        const persistPromise =
          cloud.mode === 'supabase'
            ? supabaseCreateGroup(cloud.supabaseUrl, cloud.supabaseAnonKey, cloud.user, {
                id: newGroupId,
                code,
                name: trimmedName,
                sealText: resolvedSeal,
              })
            : backendCreateGroup(cloud.serverUrl, cloud.user.token, {
                id: newGroupId,
                code,
                name: trimmedName,
                sealText: resolvedSeal,
              });

        void persistPromise
          .then((serverGroup) => {
            commitState(
              (prev) => ({
                ...prev,
                groups: prev.groups.map((g) =>
                  g.id === newGroupId
                    ? {
                        ...serverGroup,
                        themeColor: createdGroup.themeColor,
                        iconKey: createdGroup.iconKey,
                        syncOrigin: remoteOrigin,
                      }
                    : g,
                ),
                cloud: {
                  ...prev.cloud,
                  syncStatus: 'synced',
                  lastSyncedAt: Date.now(),
                },
              }),
              false,
              true,
            );
          })
          .catch(() => {
            patchWorkspace((prev) => ({
              ...prev,
              groups: prev.groups.map((g) =>
                g.id === newGroupId ? { ...g, syncOrigin: localFallbackOrigin } : g,
              ),
              cloud: { ...prev.cloud, syncStatus: 'error' },
            }));
          });
      }

      return createdGroup;
    },
    [commitState, patchWorkspace],
  );

  const updateGroupMeta = useCallback(
    (
      groupId: string,
      patch: {
        readonly name?: string;
        readonly iconKey?: RoomIconKey;
        readonly themeColor?: string;
      },
    ): void => {
      const target = workspaceRef.current.groups.find((g) => g.id === groupId);
      if (!target) return;
      const nextName = patch.name !== undefined ? patch.name.trim() || target.name : target.name;
      const nextSeal = Array.from(nextName)[0] || target.sealText || 'N';

      commitState((prev) => ({
        ...prev,
        groups: prev.groups.map((g) =>
          g.id === groupId
            ? {
                ...g,
                name: nextName,
                sealText: nextSeal,
                iconKey: patch.iconKey ?? g.iconKey,
                themeColor: patch.themeColor ?? g.themeColor,
              }
            : g,
        ),
      }));

      const cloud = workspaceRef.current.cloud;
      if (isGroupRemoteSynced(target, cloud) && cloud.mode === 'supabase' && cloud.user && patch.name !== undefined) {
        void supabaseUpdateGroup(cloud.supabaseUrl, cloud.supabaseAnonKey, cloud.user, groupId, {
          name: nextName,
          sealText: nextSeal,
        });
      }
    },
    [commitState],
  );

  const joinGroupByCode = useCallback(
    (slipId: string, rawCode: string): JoinGroupResult => {
      const normalized = rawCode.trim().replace(/^#/, '').toUpperCase();
      if (!normalized) {
        return { ok: false, error: '請輸入房間碼' };
      }

      const cloud = workspaceRef.current.cloud;
      const remoteActive = isRemoteCollabActive(cloud) && Boolean(cloud.user);

      // If a matching live remote collab room already exists locally, enter it directly.
      // (setActiveRoom will immediately join Realtime & pull latest changes in the background.)
      const existingRemote = workspaceRef.current.groups.find(
        (g) =>
          !g.isEmpty &&
          normalizeRoomCode(g.code) === normalized &&
          (!remoteActive || isGroupRemoteSynced(g, cloud)),
      );
      if (existingRemote) {
        return { ok: true, groupId: existingRemote.id };
      }

      const existingLocal = workspaceRef.current.groups.find(
        (g) => !g.isEmpty && normalizeRoomCode(g.code) === normalized,
      );
      const fallbackGroupId =
        slipId && !slipId.startsWith('grp-empty-')
          ? slipId
          : `grp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

      if (remoteActive && cloud.user) {
        const authUser = cloud.user;
        const remoteOrigin: 'supabase' | 'backend' =
          cloud.mode === 'supabase' ? 'supabase' : 'backend';
        const pending: Promise<JoinGroupResult> = (async () => {
          try {
            const freshToken =
              cloud.mode === 'supabase'
                ? (await getFreshSupabaseToken(false)) ?? authUser.token
                : authUser.token;
            const liveUser = { ...authUser, token: freshToken };
            const rawJoined =
              cloud.mode === 'supabase'
                ? await supabaseJoinGroup(
                    cloud.supabaseUrl,
                    cloud.supabaseAnonKey,
                    liveUser,
                    normalized,
                  )
                : await backendJoinGroup(cloud.serverUrl, liveUser.token, normalized);
            const joinedGroup: StudyGroup = {
              ...rawJoined,
              themeColor: rawJoined.themeColor ?? existingLocal?.themeColor,
              iconKey: rawJoined.iconKey ?? existingLocal?.iconKey,
              syncOrigin: remoteOrigin,
            };

            commitState(
              (prev) => {
                const withoutDuplicate = prev.groups.filter(
                  (g) =>
                    !g.isEmpty &&
                    g.id !== joinedGroup.id &&
                    normalizeRoomCode(g.code) !== normalized,
                );
                const replaced = withoutDuplicate.map((g) => (g.id === slipId ? joinedGroup : g));
                const hasJoined = replaced.some((g) => g.id === joinedGroup.id);
                const nextGroups = hasJoined ? replaced : [joinedGroup, ...replaced];
                return {
                  ...prev,
                  groups: nextGroups,
                  cloud: {
                    ...prev.cloud,
                    connected: true,
                    syncStatus: 'synced',
                    lastSyncedAt: Date.now(),
                  },
                };
              },
              true,
              false,
            );

            return { ok: true, groupId: joinedGroup.id };
          } catch (err) {
            // If Supabase doesn't have this code yet, fall back to entering the matching local room
            // (which ensureActiveRoomInCollab will automatically promote into Supabase).
            if (existingLocal) {
              return { ok: true, groupId: existingLocal.id };
            }
            const message =
              err instanceof Error
                ? err.message
                : `找不到代碼「${normalized}」的共編房間，請確認代碼是否正確。`;
            return { ok: false, error: message };
          }
        })();

        return { ok: true, groupId: fallbackGroupId, pending };
      }

      const localOrigin: StudyGroup['syncOrigin'] = cloud.personalDrive.connected ? 'drive' : 'local';
      const directoryTemplate = JOINABLE_DIRECTORY_GROUPS[normalized];
      if (directoryTemplate) {
        const joined: StudyGroup = {
          ...directoryTemplate,
          id: fallbackGroupId,
          createdAt: Date.now(),
          syncOrigin: localOrigin,
        };
        commitState((prev) => ({
          ...prev,
          groups: [joined, ...prev.groups.filter((g) => !g.isEmpty && g.id !== slipId)],
        }));
        return { ok: true, groupId: joined.id };
      }

      if (/^[A-Z0-9-]{4,14}$/.test(normalized)) {
        const customJoined: StudyGroup = {
          id: fallbackGroupId,
          code: normalized,
          name: `未命名共編空間 · ${normalized}`,
          isEmpty: false,
          sealText: 'N',
          themeColor: '#5E8E78',
          iconKey: 'nodes',
          createdAt: Date.now(),
          members: DEFAULT_COLLABORATORS.slice(0, 1),
          syncOrigin: localOrigin,
          subjects: [
            {
              id: `subj-welcome-${Date.now()}`,
              name: '共編導讀白板',
              variantIndex: 0,
              blobColor: 'sage',
              blobSize: 'medium',
              position: ISLAND_SLOTS[0],
              createdAt: Date.now(),
              updatedAt: Date.now(),
              mindMap: createBlankSubjectMindMap(),
            },
          ],
        };
        commitState((prev) => ({
          ...prev,
          groups: [customJoined, ...prev.groups.filter((g) => !g.isEmpty && g.id !== slipId)],
        }));
        return { ok: true, groupId: customJoined.id };
      }

      return {
        ok: false,
        error: '房間碼格式不正確，請輸入例如 NDS-8421 或 6 碼邀請碼。',
      };
    },
    [commitState, getFreshSupabaseToken],
  );

  const addSubjectIsland = useCallback(
    (
      groupId: string,
      subjectName: string,
      preferredVariant?: number,
      options?: {
        readonly blobColor?: SubjectBlobColorKey;
        readonly blobSize?: SubjectBlobSizeKey;
        readonly position?: { readonly x: number; readonly y: number };
      },
    ): SubjectIsland | null => {
      const targetGroup = workspaceRef.current.groups.find((g) => g.id === groupId);
      if (!targetGroup || targetGroup.subjects.length >= MAX_SUBJECT_ISLANDS) {
        return null;
      }

      const paletteCount = SUBJECT_BLOB_COLOR_ORDER.length;
      const colorFromOption =
        options?.blobColor && SUBJECT_BLOB_COLOR_ORDER.includes(options.blobColor)
          ? options.blobColor
          : undefined;

      let variantIndex =
        typeof preferredVariant === 'number' && preferredVariant >= 0
          ? preferredVariant % paletteCount
          : targetGroup.subjects.length % paletteCount;

      if (colorFromOption) {
        variantIndex = SUBJECT_BLOB_COLOR_ORDER.indexOf(colorFromOption);
      } else if (typeof preferredVariant !== 'number') {
        const usedVariants = new Set(targetGroup.subjects.map((s) => s.variantIndex % paletteCount));
        for (let i = 0; i < paletteCount; i += 1) {
          if (!usedVariants.has(i)) {
            variantIndex = i;
            break;
          }
        }
      }

      const resolvedColor = colorFromOption ?? SUBJECT_BLOB_COLOR_ORDER[variantIndex % paletteCount];
      const resolvedSize: SubjectBlobSizeKey = options?.blobSize ?? 'medium';
      const slotIndex = targetGroup.subjects.length % ISLAND_SLOTS.length;
      const position = options?.position
        ? {
            x: Math.max(6, Math.min(94, Number(options.position.x.toFixed(2)))),
            y: Math.max(12, Math.min(88, Number(options.position.y.toFixed(2)))),
          }
        : ISLAND_SLOTS[slotIndex];

      const now = Date.now();
      const trimmedName = subjectName.trim() || `新科目 ${targetGroup.subjects.length + 1}`;
      const newIsland: SubjectIsland = {
        id: `subj-${now}-${Math.random().toString(36).slice(2, 6)}`,
        name: trimmedName,
        variantIndex,
        blobColor: resolvedColor,
        blobSize: resolvedSize,
        position,
        createdAt: now,
        updatedAt: now,
        mindMap: createBlankSubjectMindMap(trimmedName),
      };

      const cloud = workspaceRef.current.cloud;
      const shouldSyncRemote = isGroupRemoteSynced(targetGroup, cloud);

      commitState((prev) => ({
        ...prev,
        groups: prev.groups.map((g) =>
          g.id === groupId ? { ...g, subjects: [...g.subjects, newIsland] } : g,
        ),
        cloud: {
          ...prev.cloud,
          syncStatus: shouldSyncRemote ? 'syncing' : prev.cloud.syncStatus,
        },
      }));

      if (shouldSyncRemote && cloud.user) {
        realtimeConnRef.current?.sendSubjectChange?.(groupId, 'upsert', { subject: newIsland });
        const persistPromise =
          cloud.mode === 'supabase'
            ? supabaseAddSubject(
                cloud.supabaseUrl,
                cloud.supabaseAnonKey,
                cloud.user.token,
                groupId,
                newIsland,
              )
            : backendAddSubject(cloud.serverUrl, cloud.user.token, groupId, {
                id: newIsland.id,
                name: newIsland.name,
                variantIndex: newIsland.variantIndex,
                position: newIsland.position,
                mindMap: newIsland.mindMap,
              });

        void persistPromise
          .then((serverSubject) => {
            commitState(
              (prev) => ({
                ...prev,
                groups: prev.groups.map((g) =>
                  g.id === groupId
                    ? {
                        ...g,
                        subjects: g.subjects.map((s) =>
                          s.id === newIsland.id
                            ? {
                                ...serverSubject,
                                blobColor: newIsland.blobColor,
                                blobSize: newIsland.blobSize,
                              }
                            : s,
                        ),
                      }
                    : g,
                ),
                cloud: {
                  ...prev.cloud,
                  syncStatus: 'synced',
                  lastSyncedAt: Date.now(),
                },
              }),
              false,
              true,
            );
          })
          .catch(() => {
            patchWorkspace((prev) => ({
              ...prev,
              cloud: { ...prev.cloud, syncStatus: 'error' },
            }));
          });
      }

      return newIsland;
    },
    [commitState, patchWorkspace],
  );

  const updateSubjectMeta = useCallback(
    (
      groupId: string,
      subjectId: string,
      patch: {
        readonly name?: string;
        readonly blobColor?: SubjectBlobColorKey;
        readonly blobSize?: SubjectBlobSizeKey;
      },
    ): void => {
      const targetGroup = workspaceRef.current.groups.find((g) => g.id === groupId);
      const targetSubject = targetGroup?.subjects.find((s) => s.id === subjectId);
      if (!targetSubject) return;

      const nextName =
        patch.name !== undefined ? patch.name.trim() || targetSubject.name : targetSubject.name;
      const nextColor = patch.blobColor ?? targetSubject.blobColor;
      const nextVariantIndex =
        nextColor && SUBJECT_BLOB_COLOR_ORDER.includes(nextColor)
          ? SUBJECT_BLOB_COLOR_ORDER.indexOf(nextColor)
          : targetSubject.variantIndex;

      commitState((prev) => ({
        ...prev,
        groups: prev.groups.map((g) => {
          if (g.id !== groupId) return g;
          return {
            ...g,
            subjects: g.subjects.map((subj) =>
              subj.id === subjectId
                ? {
                    ...subj,
                    name: nextName,
                    variantIndex: nextVariantIndex,
                    blobColor: nextColor,
                    blobSize: patch.blobSize ?? subj.blobSize,
                    updatedAt: Date.now(),
                  }
                : subj,
            ),
          };
        }),
      }));

      const cloud = workspaceRef.current.cloud;
      if (isGroupRemoteSynced(targetGroup, cloud) && cloud.mode === 'supabase' && cloud.user) {
        void supabaseUpdateSubjectMeta(cloud.supabaseUrl, cloud.supabaseAnonKey, cloud.user, subjectId, {
          name: nextName,
          variantIndex: nextVariantIndex,
        });
      }
    },
    [commitState],
  );

  const deleteSubjectIsland = useCallback(
    (groupId: string, subjectId: string): SubjectIsland | null => {
      const targetGroup = workspaceRef.current.groups.find((g) => g.id === groupId);
      const removed = targetGroup?.subjects.find((s) => s.id === subjectId) ?? null;
      if (!removed) return null;

      commitState((prev) => ({
        ...prev,
        groups: prev.groups.map((g) =>
          g.id === groupId
            ? { ...g, subjects: g.subjects.filter((s) => s.id !== subjectId) }
            : g,
        ),
      }));

      const cloud = workspaceRef.current.cloud;
      if (isGroupRemoteSynced(targetGroup, cloud) && cloud.mode === 'supabase' && cloud.user) {
        realtimeConnRef.current?.sendSubjectChange?.(groupId, 'delete', { subjectId });
        void supabaseDeleteSubject(cloud.supabaseUrl, cloud.supabaseAnonKey, cloud.user, subjectId);
      }

      return removed;
    },
    [commitState],
  );

  const restoreSubjectIsland = useCallback(
    (groupId: string, subject: SubjectIsland): void => {
      const targetGroup = workspaceRef.current.groups.find((g) => g.id === groupId);

      commitState((prev) => ({
        ...prev,
        groups: prev.groups.map((g) => {
          if (g.id !== groupId) return g;
          if (g.subjects.some((s) => s.id === subject.id)) return g;
          return { ...g, subjects: [...g.subjects, subject] };
        }),
      }));

      const cloud = workspaceRef.current.cloud;
      if (isGroupRemoteSynced(targetGroup, cloud) && cloud.mode === 'supabase' && cloud.user) {
        void supabaseAddSubject(
          cloud.supabaseUrl,
          cloud.supabaseAnonKey,
          cloud.user.token,
          groupId,
          subject,
        ).catch(() => undefined);
      }
    },
    [commitState],
  );

  const updateSubjectIslandLayout = useCallback(
    (
      groupId: string,
      subjectId: string,
      patch: {
        readonly position?: { readonly x: number; readonly y: number };
        readonly scale?: number;
      },
    ) => {
      const targetGroup = workspaceRef.current.groups.find((g) => g.id === groupId);
      const clampedPosition = patch.position
        ? {
            x: Math.max(6, Math.min(94, Number(patch.position.x.toFixed(2)))),
            y: Math.max(12, Math.min(88, Number(patch.position.y.toFixed(2)))),
          }
        : undefined;
      const clampedScale =
        typeof patch.scale === 'number'
          ? Math.max(0.65, Math.min(1.85, Number(patch.scale.toFixed(2))))
          : undefined;

      commitState((prev) => ({
        ...prev,
        groups: prev.groups.map((g) => {
          if (g.id !== groupId) return g;
          return {
            ...g,
            subjects: g.subjects.map((subj) => {
              if (subj.id !== subjectId) return subj;
              return {
                ...subj,
                position: clampedPosition ?? subj.position,
                scale: clampedScale ?? subj.scale,
                updatedAt: Date.now(),
              };
            }),
          };
        }),
      }));

      const cloud = workspaceRef.current.cloud;
      if (
        clampedPosition &&
        isGroupRemoteSynced(targetGroup, cloud) &&
        cloud.mode === 'supabase' &&
        cloud.user
      ) {
        const authUser = cloud.user;
        const supaUrl = cloud.supabaseUrl;
        const supaKey = cloud.supabaseAnonKey;
        const existingTimer = islandPosTimersRef.current.get(subjectId);
        if (existingTimer !== undefined) window.clearTimeout(existingTimer);
        islandPosTimersRef.current.set(
          subjectId,
          window.setTimeout(() => {
            islandPosTimersRef.current.delete(subjectId);
            void supabaseSaveSubjectPosition(supaUrl, supaKey, authUser, subjectId, clampedPosition);
          }, 420),
        );
      }
    },
    [commitState],
  );

  const resetGroupIslandsLayout = useCallback(
    (groupId: string) => {
      const targetGroup = workspaceRef.current.groups.find((g) => g.id === groupId);
      if (!targetGroup) return;

      const updatedPositions: { readonly id: string; readonly position: { readonly x: number; readonly y: number } }[] = [];

      commitState((prev) => ({
        ...prev,
        groups: prev.groups.map((g) => {
          if (g.id !== groupId) return g;
          return {
            ...g,
            subjects: g.subjects.map((subj, idx) => {
              const slot = ISLAND_SLOTS[idx % ISLAND_SLOTS.length];
              const nextPos = { x: slot.x, y: slot.y };
              updatedPositions.push({ id: subj.id, position: nextPos });
              return {
                ...subj,
                position: nextPos,
                scale: 1,
                updatedAt: Date.now(),
              };
            }),
          };
        }),
      }));

      const cloud = workspaceRef.current.cloud;
      if (isGroupRemoteSynced(targetGroup, cloud) && cloud.mode === 'supabase' && cloud.user) {
        const authUser = cloud.user;
        for (const item of updatedPositions) {
          void supabaseSaveSubjectPosition(
            cloud.supabaseUrl,
            cloud.supabaseAnonKey,
            authUser,
            item.id,
            item.position,
          );
        }
      }
    },
    [commitState],
  );

  const scheduleRestSaveForKey = useCallback(
    (key: string, delayMs = 900) => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        restSaveDirtyRef.current.add(key);
        patchWorkspace((prev) =>
          prev.cloud.syncStatus === 'error'
            ? prev
            : { ...prev, cloud: { ...prev.cloud, syncStatus: 'error' } },
        );
        return;
      }

      if (restSaveInFlightRef.current.has(key)) {
        restSaveDirtyRef.current.add(key);
        return;
      }

      const existingRestTimer = restSaveTimersRef.current.get(key);
      if (existingRestTimer !== undefined) window.clearTimeout(existingRestTimer);
      restSaveTimersRef.current.set(
        key,
        window.setTimeout(() => {
          restSaveTimersRef.current.delete(key);
          const latest = pendingMindMapsRef.current.get(key);
          const latestCloud = workspaceRef.current.cloud;
          const latestGroup = latest
            ? workspaceRef.current.groups.find((g) => g.id === latest.groupId)
            : undefined;
          if (!latest || !latestCloud.user || !isGroupRemoteSynced(latestGroup, latestCloud)) {
            return;
          }
          if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            restSaveDirtyRef.current.add(key);
            patchWorkspace((prev) =>
              prev.cloud.syncStatus === 'error'
                ? prev
                : { ...prev, cloud: { ...prev.cloud, syncStatus: 'error' } },
            );
            return;
          }
          if (restSaveInFlightRef.current.has(key)) {
            restSaveDirtyRef.current.add(key);
            return;
          }

          restSaveInFlightRef.current.add(key);
          restSaveDirtyRef.current.delete(key);

          const savePromise =
            latestCloud.mode === 'supabase'
              ? (async () => {
                  const freshToken =
                    (await getFreshSupabaseToken(false)) ?? latestCloud.user!.token;
                  const runSave = async (tok: string) => {
                    const res = await supabaseSaveMindMap(
                      latestCloud.supabaseUrl,
                      latestCloud.supabaseAnonKey,
                      tok,
                      latest.groupId,
                      latest.subjectId,
                      latest.mindMap,
                    );
                    if (res.matchedRows === 0) {
                      const liveGroup = workspaceRef.current.groups.find(
                        (g) => g.id === latest.groupId,
                      );
                      const liveSubject = liveGroup?.subjects.find(
                        (s) => s.id === latest.subjectId,
                      );
                      if (liveSubject) {
                        await supabaseAddSubject(
                          latestCloud.supabaseUrl,
                          latestCloud.supabaseAnonKey,
                          tok,
                          latest.groupId,
                          { ...liveSubject, mindMap: latest.mindMap },
                        );
                      }
                    }
                    return res;
                  };

                  let res: { readonly updatedAt: number; readonly matchedRows?: number };
                  try {
                    res = await runSave(freshToken);
                  } catch (err) {
                    const status = (err as { readonly status?: number })?.status;
                    // Only attempt a forced JWT refresh on auth failures — never double-hang on network timeouts
                    if (status !== 401 && status !== 403) {
                      throw err;
                    }
                    const retryToken = await getFreshSupabaseToken(true);
                    if (!retryToken || retryToken === freshToken) throw err;
                    res = await runSave(retryToken);
                  }

                  // Notify peers to pull if mind map contains heavy inline images that were stripped from WS broadcast
                  const hasHeavyImage = (latest.mindMap.images ?? []).some(
                    (img) => img.src && img.src.startsWith('data:image/') && img.src.length > 24000,
                  );
                  if (hasHeavyImage) {
                    realtimeConnRef.current?.sendMindMapSyncHint?.(
                      latest.groupId,
                      latest.subjectId,
                      res.updatedAt,
                    );
                  }
                  return { updatedAt: res.updatedAt };
                })()
              : backendSaveMindMap(
                  latestCloud.serverUrl,
                  latestCloud.user.token,
                  tabIdRef.current,
                  latest.groupId,
                  latest.subjectId,
                  latest.mindMap,
                );

          let succeeded = false;
          void savePromise
            .then(({ updatedAt }) => {
              succeeded = true;
              restSaveFailuresRef.current.delete(key);
              if (pendingMindMapsRef.current.get(key) === latest) {
                pendingMindMapsRef.current.delete(key);
              }
              const prevSaved = lastSelfSavedUpdatedAtRef.current.get(key) ?? 0;
              if (updatedAt > prevSaved) {
                lastSelfSavedUpdatedAtRef.current.set(key, updatedAt);
              }
              patchWorkspace((prev) => ({
                ...prev,
                cloud: {
                  ...prev.cloud,
                  syncStatus: pendingMindMapsRef.current.size === 0 ? 'synced' : 'syncing',
                  lastSyncedAt: updatedAt,
                },
              }));
            })
            .catch(() => {
              const prevFails = restSaveFailuresRef.current.get(key) ?? 0;
              restSaveFailuresRef.current.set(key, prevFails + 1);
              patchWorkspace((prev) => ({
                ...prev,
                cloud: { ...prev.cloud, syncStatus: 'error' },
              }));
            })
            .finally(() => {
              restSaveInFlightRef.current.delete(key);
              const online = typeof navigator === 'undefined' || navigator.onLine !== false;
              const hasPending = pendingMindMapsRef.current.has(key);
              if (!online || !hasPending) return;
              if (succeeded && restSaveDirtyRef.current.has(key)) {
                restSaveDirtyRef.current.delete(key);
                scheduleRestSaveForKey(key, 900);
              } else if (!succeeded) {
                const fails = restSaveFailuresRef.current.get(key) ?? 1;
                // Bound automatic retries on flaky Wi-Fi so we never spin in an infinite timeout loop
                if (fails <= 2) {
                  scheduleRestSaveForKey(key, 4500 * fails);
                }
              }
            });
        }, delayMs),
      );
    },
    [getFreshSupabaseToken, patchWorkspace],
  );

  flushRestSaveRef.current = scheduleRestSaveForKey;

  const updateSubjectMindMap = useCallback(
    (
      groupId: string,
      subjectId: string,
      updater: (prevMap: SubjectMindMap) => SubjectMindMap,
      options?: { readonly transient?: boolean },
    ) => {
      const targetGroup = workspaceRef.current.groups.find((g) => g.id === groupId);
      const targetSubject = targetGroup?.subjects.find((subj) => subj.id === subjectId);
      if (!targetSubject) return;

      const cloud = workspaceRef.current.cloud;
      const shouldSyncRemote = isGroupRemoteSynced(targetGroup, cloud);
      const nextMindMap = updater(targetSubject.mindMap);
      const updatedAtNow = Date.now();
      const isTransient = Boolean(options?.transient);

      const applyStateUpdate = (prev: AppWorkspaceState): AppWorkspaceState => ({
        ...prev,
        groups: prev.groups.map((g) => {
          if (g.id !== groupId) return g;
          return {
            ...g,
            subjects: g.subjects.map((subj) =>
              subj.id === subjectId
                ? {
                    ...subj,
                    updatedAt: updatedAtNow,
                    mindMap: nextMindMap,
                  }
                : subj,
            ),
          };
        }),
        cloud: {
          ...prev.cloud,
          syncStatus: shouldSyncRemote ? 'syncing' : prev.cloud.syncStatus,
        },
      });

      if (isTransient) {
        patchWorkspace(applyStateUpdate);
      } else {
        commitState(applyStateUpdate);
      }

      if (!shouldSyncRemote || !cloud.user) return;

      const key = `${groupId}:${subjectId}`;
      lastLocalEditAtRef.current.set(key, updatedAtNow);
      pendingMindMapsRef.current.set(key, { groupId, subjectId, mindMap: nextMindMap });
      restSaveFailuresRef.current.delete(key);

      // 1. Low-latency WebSocket structural broadcast (80ms coalesce) for non-transient commits.
      //    Transient frames (60 FPS drag/resize/live-typing) stream via tiny broadcastLiveDelta calls instead.
      if (!isTransient) {
        const existingWsTimer = wsPatchTimersRef.current.get(key);
        if (existingWsTimer !== undefined) window.clearTimeout(existingWsTimer);
        wsPatchTimersRef.current.set(
          key,
          window.setTimeout(() => {
            wsPatchTimersRef.current.delete(key);
            const latest = pendingMindMapsRef.current.get(key);
            if (latest && realtimeConnRef.current) {
              realtimeConnRef.current.sendMindMapPatch(
                latest.groupId,
                latest.subjectId,
                latest.mindMap,
              );
            }
          }, 80),
        );
      }

      // 2. Guaranteed single-flight REST persistence (900ms debounce) to Supabase Postgres / SQLite
      scheduleRestSaveForKey(key, 900);
    },
    [commitState, patchWorkspace, scheduleRestSaveForKey],
  );

  const syncActiveSubjectNow = useCallback(
    async (
      groupId: string,
      subjectId: string,
    ): Promise<{ readonly ok: boolean; readonly message: string }> => {
      const cloud = workspaceRef.current.cloud;
      if (cloud.mode === 'personal-drive' && cloud.personalDrive.connected) {
        const driveRes = await saveNowToCloudDrive();
        return driveRes.ok
          ? { ok: true, message: '已備份至個人 Google 雲端硬碟' }
          : { ok: false, message: driveRes.error || '個人雲端備份失敗' };
      }

      if (!cloud.user || (cloud.mode !== 'supabase' && cloud.mode !== 'backend')) {
        return { ok: false, message: '尚未登入共編帳號，目前僅存本機' };
      }

      const targetGroup = workspaceRef.current.groups.find((g) => g.id === groupId);
      if (!isGroupRemoteSynced(targetGroup, cloud)) {
        return {
          ok: false,
          message: '此房間尚未上傳至共編，請點「上傳至共編」開啟即時同步',
        };
      }

      patchWorkspace((prev) => ({
        ...prev,
        cloud: { ...prev.cloud, syncStatus: 'syncing' },
      }));

      try {
        // 1. Flush any pending local mind-map changes first so local edits aren't overwritten
        const key = `${groupId}:${subjectId}`;
        const pending = pendingMindMapsRef.current.get(key);
        const existingRestTimer = restSaveTimersRef.current.get(key);
        if (existingRestTimer !== undefined) {
          window.clearTimeout(existingRestTimer);
          restSaveTimersRef.current.delete(key);
        }

        if (cloud.mode === 'supabase') {
          const token = (await getFreshSupabaseToken(false)) ?? cloud.user.token;
          if (pending && token) {
            pendingMindMapsRef.current.delete(key);
            const saveRes = await supabaseSaveMindMap(
              cloud.supabaseUrl,
              cloud.supabaseAnonKey,
              token,
              pending.groupId,
              pending.subjectId,
              pending.mindMap,
            );
            if (saveRes.matchedRows === 0) {
              const liveSubject = targetGroup?.subjects.find((s) => s.id === subjectId);
              if (liveSubject) {
                await supabaseAddSubject(
                  cloud.supabaseUrl,
                  cloud.supabaseAnonKey,
                  token,
                  groupId,
                  { ...liveSubject, mindMap: pending.mindMap },
                );
              }
            }
            realtimeConnRef.current?.sendMindMapPatch(
              pending.groupId,
              pending.subjectId,
              pending.mindMap,
            );
          }

          // 2. Verify live Realtime socket & Presence health (or reconnect if degraded)
          if (cloud.realtimeStatus !== 'connected') {
            realtimeConnRef.current?.reconnect?.();
          } else {
            realtimeConnRef.current?.ensureConnected?.();
          }

          // 3. Pull the freshest subject & group state from Supabase
          const pulled = await pullSingleSubjectFromSupabase(groupId, subjectId);
          if (!pulled) {
            const me = await supabaseGetMe(
              cloud.supabaseUrl,
              cloud.supabaseAnonKey,
              cloud.user.token,
              cloud.user.refreshToken,
            );
            commitState(
              (prev) => ({
                ...prev,
                groups: mergeRemoteAndLocalGroups(me.groups, prev.groups, 'supabase'),
                cloud: {
                  ...prev.cloud,
                  connected: true,
                  user: me.user,
                  syncStatus: 'synced',
                  lastSyncedAt: Date.now(),
                },
              }),
              true,
              true,
            );
          }
          return { ok: true, message: '已與 Supabase 即時共編完成同步' };
        }

        // Backend sync
        if (pending) {
          pendingMindMapsRef.current.delete(key);
          await backendSaveMindMap(
            cloud.serverUrl,
            cloud.user.token,
            tabIdRef.current,
            pending.groupId,
            pending.subjectId,
            pending.mindMap,
          );
        }
        const me = await backendGetMe(cloud.serverUrl, cloud.user.token);
        commitState(
          (prev) => ({
            ...prev,
            groups: mergeRemoteAndLocalGroups(me.groups, prev.groups, 'backend'),
            cloud: {
              ...prev.cloud,
              connected: true,
              backendOnline: true,
              user: me.user,
              syncStatus: 'synced',
              lastSyncedAt: Date.now(),
            },
          }),
          true,
          true,
        );
        return { ok: true, message: '已與共編伺服器完成同步' };
      } catch (err) {
        patchWorkspace((prev) => ({
          ...prev,
          cloud: { ...prev.cloud, syncStatus: 'error' },
        }));
        return {
          ok: false,
          message: err instanceof Error ? err.message : '同步失敗，請檢查網路連線後重試',
        };
      }
    },
    [
      commitState,
      getFreshSupabaseToken,
      patchWorkspace,
      pullSingleSubjectFromSupabase,
      saveNowToCloudDrive,
    ],
  );

  const toggleCloudConnection = useCallback(() => {
    commitState(
      (prev) => {
        const nextConnected = !prev.cloud.connected;
        return {
          ...prev,
          cloud: {
            ...prev.cloud,
            connected: nextConnected,
            syncStatus: nextConnected ? (prev.cloud.user ? 'syncing' : 'synced') : 'offline',
            onlinePeerCount: nextConnected ? prev.cloud.onlinePeerCount : 0,
          },
        };
      },
      true,
      true,
    );
  }, [commitState]);

  const triggerCloudSync = useCallback(() => {
    const cloud = workspaceRef.current.cloud;
    patchWorkspace((prev) => ({
      ...prev,
      cloud: { ...prev.cloud, syncStatus: 'syncing' },
    }));

    if (cloud.mode === 'personal-drive' && cloud.personalDrive.connected) {
      void saveNowToCloudDrive();
      return;
    }

    if (isRemoteCollabActive(cloud) && cloud.user) {
      const token = cloud.user.token;
      const refreshToken = cloud.user.refreshToken;
      const remoteOrigin: 'supabase' | 'backend' =
        cloud.mode === 'supabase' ? 'supabase' : 'backend';
      const fetchPromise =
        cloud.mode === 'supabase'
          ? supabaseGetMe(cloud.supabaseUrl, cloud.supabaseAnonKey, token, refreshToken)
          : backendGetMe(cloud.serverUrl, token);

      void fetchPromise
        .then((res) => {
          commitState(
            (prev) => ({
              ...prev,
              groups: mergeRemoteAndLocalGroups(res.groups, prev.groups, remoteOrigin),
              cloud: {
                ...prev.cloud,
                connected: true,
                backendOnline: prev.cloud.mode === 'backend' ? true : prev.cloud.backendOnline,
                user: res.user,
                accountEmail: res.user.email,
                syncStatus: 'synced',
                lastSyncedAt: Date.now(),
              },
            }),
            true,
            true,
          );
        })
        .catch(() => {
          patchWorkspace((prev) => ({
            ...prev,
            cloud: { ...prev.cloud, syncStatus: 'error' },
          }));
        });
      return;
    }

    void checkBackendHealth(cloud.serverUrl).then((health) => {
      commitState(
        (prev) => ({
          ...prev,
          cloud: {
            ...prev.cloud,
            backendOnline: health.online,
            aiBackendConfigured: health.aiConfigured,
            syncStatus: health.online ? 'synced' : 'offline',
            lastSyncedAt: Date.now(),
          },
        }),
        true,
        true,
      );
    });
  }, [commitState, patchWorkspace, saveNowToCloudDrive]);

  /**
   * Uploads personal Google Drive or local rooms (with all subjects & mind maps)
   * straight into Supabase or Self-Hosted Co-Editing so collaborators can edit them live.
   */
  const uploadGroupsToCollab = useCallback(
    async (options?: CollabUploadOptions): Promise<CollabUploadResult> => {
      const cloud = workspaceRef.current.cloud;
      if (!cloud.user || (cloud.mode !== 'supabase' && cloud.mode !== 'backend')) {
        return {
          ok: false,
          uploadedGroups: 0,
          uploadedSubjects: 0,
          error: '請先登入「Supabase 共編」帳號，再將個人筆記上傳至共編書庫。',
        };
      }

      const remoteOrigin: 'supabase' | 'backend' =
        cloud.mode === 'supabase' ? 'supabase' : 'backend';

      patchWorkspace((prev) => ({
        ...prev,
        cloud: { ...prev.cloud, syncStatus: 'syncing' },
      }));

      try {
        let sourceGroups: StudyGroup[] = [];

        if (options?.fromGoogleDrive) {
          options.onProgress?.('正在從 Google 雲端硬碟讀取筆記備份⋯');
          const loaded = await loadWorkspaceFromActiveDrive();
          if (!loaded.ok || !loaded.payload) {
            patchWorkspace((prev) => ({
              ...prev,
              cloud: { ...prev.cloud, syncStatus: 'synced' },
            }));
            return {
              ok: false,
              uploadedGroups: 0,
              uploadedSubjects: 0,
              error: loaded.error || '無法讀取 Google 雲端硬碟備份，請先確認已連線 Google 帳號。',
            };
          }
          sourceGroups = loaded.payload.groups
            .filter((g) => !g.isEmpty)
            .map((g) => ({ ...g, syncOrigin: 'drive' as const }));
        } else {
          sourceGroups = workspaceRef.current.groups.filter((g) => !g.isEmpty);
        }

        let targetGroups: StudyGroup[];
        if (options?.groupIds && options.groupIds.length > 0) {
          const wanted = new Set(options.groupIds);
          targetGroups = sourceGroups.filter((g) => wanted.has(g.id));
        } else if (options?.fromGoogleDrive) {
          targetGroups = sourceGroups;
        } else {
          const unsynced = sourceGroups.filter((g) => g.syncOrigin !== remoteOrigin);
          targetGroups = unsynced.length > 0 ? unsynced : sourceGroups;
        }

        if (targetGroups.length === 0) {
          patchWorkspace((prev) => ({
            ...prev,
            cloud: { ...prev.cloud, syncStatus: 'synced' },
          }));
          return {
            ok: false,
            uploadedGroups: 0,
            uploadedSubjects: 0,
            error: options?.fromGoogleDrive
              ? '您的 Google 雲端硬碟備份內目前沒有可上傳的群組筆記。'
              : '目前沒有可上傳的群組筆記。',
          };
        }

        if (cloud.mode === 'supabase') {
          options?.onProgress?.('正在驗證 Supabase 登入階段並比對遠端共編房間⋯');
          const meRes = await supabaseGetMe(
            cloud.supabaseUrl,
            cloud.supabaseAnonKey,
            cloud.user.token,
            cloud.user.refreshToken,
          );
          const activeUser = meRes.user;
          let liveRemoteGroups: StudyGroup[] = [...meRes.groups];
          const uploadedByOriginalId = new Map<string, StudyGroup>();
          const summaries: CollabUploadedGroupSummary[] = [];
          let totalSubjects = 0;

          for (let i = 0; i < targetGroups.length; i += 1) {
            const localGroup = targetGroups[i];
            options?.onProgress?.(
              `正在上傳群組（${i + 1} / ${targetGroups.length}）：${localGroup.name}⋯`,
            );
            const outcome = await supabaseUpsertGroupWithSubjects(
              cloud.supabaseUrl,
              cloud.supabaseAnonKey,
              activeUser,
              localGroup,
              liveRemoteGroups,
              options?.onProgress,
            );

            const existsIdx = liveRemoteGroups.findIndex((rg) => rg.id === outcome.group.id);
            if (existsIdx >= 0) {
              liveRemoteGroups = liveRemoteGroups.map((rg, idx) =>
                idx === existsIdx ? outcome.group : rg,
              );
            } else {
              liveRemoteGroups = [outcome.group, ...liveRemoteGroups];
            }

            uploadedByOriginalId.set(localGroup.id, outcome.group);
            totalSubjects += outcome.uploadedSubjects;
            summaries.push({
              originalId: localGroup.id,
              id: outcome.group.id,
              name: outcome.group.name,
              code: outcome.group.code,
              action: outcome.action,
              codeChanged: outcome.codeChanged,
              subjectCount: outcome.uploadedSubjects,
            });
          }

          commitState(
            (prev) => {
              const remappedPrev = prev.groups.map((g) => uploadedByOriginalId.get(g.id) ?? g);
              return {
                ...prev,
                groups: mergeRemoteAndLocalGroups(liveRemoteGroups, remappedPrev, 'supabase'),
                cloud: {
                  ...prev.cloud,
                  connected: true,
                  user: activeUser,
                  accountEmail: activeUser.email,
                  syncStatus: 'synced',
                  lastSyncedAt: Date.now(),
                },
              };
            },
            true,
            true,
          );

          if (workspaceRef.current.cloud.personalDrive.connected) {
            schedulePersonalDriveAutoSave();
          }

          const anyCodeChanged = summaries.some((s) => s.codeChanged);
          let message: string;
          if (summaries.length === 1) {
            const only = summaries[0];
            message = only.codeChanged
              ? `已上傳「${only.name}」（共 ${only.subjectCount} 個科目）至 Supabase 共編！因原房間碼已存在，已自動配發新房間碼 #${only.code}。`
              : `已上傳「${only.name}」（#${only.code}，共 ${only.subjectCount} 個科目）至 Supabase 共編，夥伴可立即以房間碼加入！`;
          } else {
            message = anyCodeChanged
              ? `已成功上傳 ${summaries.length} 個群組（共 ${totalSubjects} 個科目）至 Supabase 共編！部分重複的房間碼已自動配發新代碼。`
              : `已成功上傳 ${summaries.length} 個群組（共 ${totalSubjects} 個科目）至 Supabase 共編！`;
          }

          return {
            ok: true,
            uploadedGroups: summaries.length,
            uploadedSubjects: totalSubjects,
            groups: summaries,
            message,
          };
        }

        // Self-hosted backend upload path
        options?.onProgress?.('正在連線共編伺服器並上傳筆記⋯');
        const backendMe = await backendGetMe(cloud.serverUrl, cloud.user.token);
        let liveRemoteGroups: StudyGroup[] = [...backendMe.groups];
        const uploadedByOriginalId = new Map<string, StudyGroup>();
        const summaries: CollabUploadedGroupSummary[] = [];
        let totalSubjects = 0;

        for (let i = 0; i < targetGroups.length; i += 1) {
          const localGroup = targetGroups[i];
          options?.onProgress?.(
            `正在上傳群組（${i + 1} / ${targetGroups.length}）：${localGroup.name}⋯`,
          );
          const matched = liveRemoteGroups.find(
            (rg) =>
              rg.id === localGroup.id ||
              (localGroup.code && rg.code.toUpperCase() === localGroup.code.toUpperCase()),
          );
          const targetRemoteGroup =
            matched ??
            (await backendCreateGroup(cloud.serverUrl, cloud.user.token, {
              id: localGroup.id,
              code: localGroup.code || generateGroupCode(),
              name: localGroup.name || '未命名共編空間',
              sealText: localGroup.sealText || 'N',
            }));

          const uploadedSubjects: SubjectIsland[] = [];
          for (const subj of localGroup.subjects) {
            const existingSubj = targetRemoteGroup.subjects.find(
              (rs) => rs.id === subj.id || rs.name.trim() === subj.name.trim(),
            );
            if (existingSubj) {
              const saved = await backendSaveMindMap(
                cloud.serverUrl,
                cloud.user.token,
                tabIdRef.current,
                targetRemoteGroup.id,
                existingSubj.id,
                subj.mindMap,
              );
              uploadedSubjects.push({ ...subj, id: existingSubj.id, updatedAt: saved.updatedAt });
            } else {
              const createdSubj = await backendAddSubject(
                cloud.serverUrl,
                cloud.user.token,
                targetRemoteGroup.id,
                {
                  id: subj.id,
                  name: subj.name,
                  variantIndex: subj.variantIndex,
                  position: subj.position,
                  mindMap: subj.mindMap,
                },
              );
              uploadedSubjects.push(createdSubj);
            }
          }

          const mergedGroup: StudyGroup = {
            ...targetRemoteGroup,
            themeColor: localGroup.themeColor ?? targetRemoteGroup.themeColor,
            iconKey: localGroup.iconKey ?? targetRemoteGroup.iconKey,
            syncOrigin: 'backend',
            subjects: uploadedSubjects,
          };

          const existsIdx = liveRemoteGroups.findIndex((rg) => rg.id === mergedGroup.id);
          if (existsIdx >= 0) {
            liveRemoteGroups = liveRemoteGroups.map((rg, idx) =>
              idx === existsIdx ? mergedGroup : rg,
            );
          } else {
            liveRemoteGroups = [mergedGroup, ...liveRemoteGroups];
          }

          uploadedByOriginalId.set(localGroup.id, mergedGroup);
          totalSubjects += uploadedSubjects.length;
          summaries.push({
            originalId: localGroup.id,
            id: mergedGroup.id,
            name: mergedGroup.name,
            code: mergedGroup.code,
            action: matched ? 'updated' : 'created',
            subjectCount: uploadedSubjects.length,
          });
        }

        commitState(
          (prev) => {
            const remappedPrev = prev.groups.map((g) => uploadedByOriginalId.get(g.id) ?? g);
            return {
              ...prev,
              groups: mergeRemoteAndLocalGroups(liveRemoteGroups, remappedPrev, 'backend'),
              cloud: {
                ...prev.cloud,
                connected: true,
                syncStatus: 'synced',
                lastSyncedAt: Date.now(),
              },
            };
          },
          true,
          true,
        );

        return {
          ok: true,
          uploadedGroups: summaries.length,
          uploadedSubjects: totalSubjects,
          groups: summaries,
          message: `已成功上傳 ${summaries.length} 個群組（共 ${totalSubjects} 個科目）至共編伺服器！`,
        };
      } catch (err) {
        patchWorkspace((prev) => ({
          ...prev,
          cloud: { ...prev.cloud, syncStatus: 'error' },
        }));
        return {
          ok: false,
          uploadedGroups: 0,
          uploadedSubjects: 0,
          error:
            err instanceof Error
              ? err.message
              : '上傳至共編失敗，請檢查網路與 Supabase 連線設定後再試。',
        };
      }
    },
    [commitState, patchWorkspace, schedulePersonalDriveAutoSave],
  );

  /**
   * Collab-First Room Entry:
   * Whenever the user has configured & logged into Supabase (or Backend) co-editing and enters
   * any group or subject, immediately ensure they are inside the live remote collab room:
   *  - Already synced room -> ensure Realtime WebSocket joined + pull freshest remote state silently.
   *  - Local/Drive room -> first try joining an existing remote room with the same #CODE (so we never
   *    duplicate or overwrite teammates' room), otherwise automatically promote it into Supabase.
   * All edits then go live to the collab room first, while localStorage & Google Drive mirror asynchronously.
   */
  const ensureActiveRoomInCollab = useCallback(
    async (groupId: string, subjectId: string | null, forcePull = false): Promise<void> => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const cloud = workspaceRef.current.cloud;
      if (!cloud.user || (cloud.mode !== 'supabase' && cloud.mode !== 'backend')) return;
      const group = workspaceRef.current.groups.find((g) => !g.isEmpty && g.id === groupId);
      if (!group) return;

      const remoteOrigin: 'supabase' | 'backend' =
        cloud.mode === 'supabase' ? 'supabase' : 'backend';

      if (group.syncOrigin === remoteOrigin) {
        const subjectName = subjectId
          ? group.subjects.find((s) => s.id === subjectId)?.name ?? null
          : null;
        realtimeConnRef.current?.ensureConnected?.();
        realtimeConnRef.current?.joinRoom(group.id, subjectId, subjectName);

        if (cloud.mode === 'supabase') {
          if (subjectId) {
            const key = `${group.id}:${subjectId}`;
            const lastEdit = lastLocalEditAtRef.current.get(key) ?? 0;
            if (!pendingMindMapsRef.current.has(key) && (forcePull || Date.now() - lastEdit > 1500)) {
              await pullSingleSubjectFromSupabase(group.id, subjectId);
            }
          } else {
            const lastPull = lastGroupPullAtRef.current.get(group.id) ?? 0;
            if (forcePull || Date.now() - lastPull > 4000) {
              await pullGroupSubjectsFromSupabase(group.id);
            }
          }
        }
        return;
      }

      // Room is currently local/Drive while user IS signed into co-editing -> auto-join or auto-promote!
      if (ensuringRoomsRef.current.has(groupId)) return;
      ensuringRoomsRef.current.add(groupId);
      setAutoConnectingRoomId(groupId);
      try {
        if (cloud.mode === 'supabase') {
          const freshToken = (await getFreshSupabaseToken(false)) ?? cloud.user.token;
          const liveUser = { ...cloud.user, token: freshToken };
          const normalizedCode = normalizeRoomCode(group.code);

          // Step 1: Check if a collab room with this #CODE ALREADY exists on Supabase so we enter it directly
          if (normalizedCode) {
            try {
              const joined = await supabaseJoinGroup(
                cloud.supabaseUrl,
                cloud.supabaseAnonKey,
                liveUser,
                normalizedCode,
              );
              const hydratedJoined: StudyGroup = {
                ...joined,
                themeColor: joined.themeColor ?? group.themeColor,
                iconKey: joined.iconKey ?? group.iconKey,
                syncOrigin: 'supabase',
              };
              commitState(
                (prev) => {
                  const filtered = prev.groups.filter(
                    (g) =>
                      !g.isEmpty &&
                      g.id !== groupId &&
                      g.id !== hydratedJoined.id &&
                      normalizeRoomCode(g.code) !== normalizedCode,
                  );
                  return {
                    ...prev,
                    groups: ensureTrailingEmptySlip([hydratedJoined, ...filtered]),
                    cloud: {
                      ...prev.cloud,
                      connected: true,
                      syncStatus: 'synced',
                      lastSyncedAt: Date.now(),
                    },
                  };
                },
                true,
                false, // Let localStorage + Google Drive mirror the live collab room gently in background
              );
              if (hydratedJoined.id !== groupId) {
                setLastRemappedRoom({ fromId: groupId, toId: hydratedJoined.id, at: Date.now() });
              }
              const nextSubjName = subjectId
                ? hydratedJoined.subjects.find((s) => s.id === subjectId)?.name ?? null
                : null;
              realtimeConnRef.current?.ensureConnected?.();
              realtimeConnRef.current?.joinRoom(hydratedJoined.id, subjectId, nextSubjName);
              return;
            } catch {
              // Code does not exist on Supabase yet — proceed to promote our room automatically
            }
          }
        }

        // Step 2: Room doesn't exist remotely yet -> upload/promote it into Supabase/Backend automatically
        const uploadRes = await uploadGroupsToCollab({ groupIds: [groupId] });
        if (uploadRes.ok && uploadRes.groups && uploadRes.groups.length > 0) {
          const finalId = uploadRes.groups[0].id;
          if (finalId !== groupId) {
            setLastRemappedRoom({ fromId: groupId, toId: finalId, at: Date.now() });
          }
          const latestGroup = workspaceRef.current.groups.find((g) => g.id === finalId);
          const nextSubjName = subjectId
            ? latestGroup?.subjects.find((s) => s.id === subjectId)?.name ?? null
            : null;
          realtimeConnRef.current?.ensureConnected?.();
          realtimeConnRef.current?.joinRoom(finalId, subjectId, nextSubjName);
        }
      } finally {
        ensuringRoomsRef.current.delete(groupId);
        setAutoConnectingRoomId((cur) => (cur === groupId ? null : cur));
      }
    },
    [
      commitState,
      getFreshSupabaseToken,
      pullGroupSubjectsFromSupabase,
      pullSingleSubjectFromSupabase,
      uploadGroupsToCollab,
    ],
  );

  ensureRoomInCollabRef.current = ensureActiveRoomInCollab;

  // If the user signs into Supabase/Backend while ALREADY inside a room, immediately connect that room live!
  useEffect(() => {
    if (
      !authUserId ||
      !workspace.cloud.connected ||
      (workspace.cloud.mode !== 'supabase' && workspace.cloud.mode !== 'backend')
    ) {
      return;
    }
    const room = activeRoomRef.current;
    if (room.groupId) {
      void ensureActiveRoomInCollab(room.groupId, room.subjectId, true);
    }
  }, [authUserId, workspace.cloud.connected, workspace.cloud.mode, ensureActiveRoomInCollab]);

  const toggleDarkMode = useCallback(() => {
    commitState((prev) => ({
      ...prev,
      darkMode: !prev.darkMode,
    }));
  }, [commitState]);

  const toggleDemoCollab = useCallback(() => {
    commitState(
      (prev) => ({
        ...prev,
        cloud: {
          ...prev.cloud,
          demoCollabEnabled: !prev.cloud.demoCollabEnabled,
        },
      }),
      true,
      true,
    );
  }, [commitState]);

  const exportWorkspaceBackup = useCallback(() => {
    const safeExport = {
      ...workspaceRef.current,
      cloud: {
        ...workspaceRef.current.cloud,
        geminiApiKey: '',
        aiApiKey: '',
        user: workspaceRef.current.cloud.user
          ? { ...workspaceRef.current.cloud.user, token: '', refreshToken: '' }
          : null,
      },
    };
    const blob = new Blob([JSON.stringify(safeExport, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Nodes_備份_${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }, []);

  return {
    workspace,
    addEmptyBambooSlip,
    createGroupOnSlip,
    createGroupDirect,
    updateGroupMeta,
    deleteGroup,
    joinGroupByCode,
    addSubjectIsland,
    updateSubjectMeta,
    deleteSubjectIsland,
    restoreSubjectIsland,
    updateSubjectIslandLayout,
    resetGroupIslandsLayout,
    updateSubjectMindMap,
    toggleCloudConnection,
    triggerCloudSync,
    uploadGroupsToCollab,
    toggleDarkMode,
    toggleDemoCollab,
    exportWorkspaceBackup,
    registerAccount,
    loginAccount,
    loginWithGoogleSupabase,
    logoutAccount,
    saveCloudConfig,
    testSupabaseProject,
    bindLocalCloudFolder,
    reconnectSavedLocalFolder,
    bindGoogleDriveWithOAuth,
    bindGoogleDriveWithToken,
    unbindCloudDrive,
    saveNowToCloudDrive,
    reloadFromCloudDrive,
    archiveAssetToCloudDrive,
    remoteCursors,
    remoteLiveStrokes,
    onlineMembers,
    autoConnectingRoomId,
    lastRemappedRoom,
    selfClientId: tabIdRef.current,
    broadcastCursor,
    broadcastLiveDelta,
    updatePeerActivity,
    setLocalEditingNode,
    syncActiveSubjectNow,
    setActiveRoom,
  };
}
