import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Check,
  CheckCircle2,
  ChevronRight,
  Cloud,
  CloudUpload,
  Copy,
  Eye,
  EyeOff,
  HardDrive,
  KeyRound,
  Link2,
  LogIn,
  LogOut,
  Moon,
  RefreshCw,
  Save,
  Settings2,
  Sparkles,
  Sun,
  UserPlus,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { APP_COPY } from '../data/mockData';
import { NodesLogoMark } from './NodesIcons';
import {
  getBuildGoogleClientIdStatus,
  isValidGoogleClientId,
  resolveEffectiveGoogleClientId,
  type BindDriveOutcome,
  type GoogleOAuthOptions,
} from '../services/cloudDriveService';
import {
  getBuildInjectedSupabaseConfig,
  getSupabaseOAuthCallbackUrl,
} from '../services/collabClient';
import { SUPABASE_SCHEMA_SQL } from '../services/supabaseSchema';
import type {
  AuthActionResult,
  CloudConfigPatch,
  CloudSyncState,
  CollaboratorPresence,
  CollabUploadOptions,
  CollabUploadResult,
  StudyGroup,
  SupabaseTestResult,
} from '../types';

export interface CloudSyncWidgetProps {
  readonly cloud: CloudSyncState;
  readonly groups?: readonly StudyGroup[];
  readonly darkMode?: boolean;
  readonly onToggleDarkMode?: () => void;
  readonly onToggleCloud: () => void;
  readonly onTriggerCloudSync: () => void;
  readonly onToggleDemoCollab: () => void;
  readonly onExportBackup: () => void;
  readonly onAuthRegister?: (
    email: string,
    password: string,
    displayName: string,
    sealChar: string,
  ) => Promise<AuthActionResult>;
  readonly onAuthLogin?: (email: string, password: string) => Promise<AuthActionResult>;
  readonly onAuthGoogleLogin?: (options?: {
    readonly supabaseUrl?: string;
    readonly supabaseAnonKey?: string;
    readonly includeDriveScope?: boolean;
  }) => Promise<AuthActionResult>;
  readonly onAuthLogout?: () => Promise<void>;
  readonly onSaveCloudConfig?: (patch: CloudConfigPatch) => void;
  readonly onTestSupabase?: (url: string, anonKey: string) => Promise<SupabaseTestResult>;
  readonly onBindLocalFolder?: () => Promise<BindDriveOutcome>;
  readonly onReconnectSavedLocalFolder?: () => Promise<BindDriveOutcome>;
  readonly onBindGoogleDriveOAuth?: (
    clientId: string,
    options?: GoogleOAuthOptions,
  ) => Promise<BindDriveOutcome>;
  readonly onBindGoogleDriveToken?: (accessToken: string) => Promise<BindDriveOutcome>;
  readonly onUnbindDrive?: () => void;
  readonly onSaveNowToDrive?: () => Promise<{ readonly ok: boolean; readonly error?: string }>;
  readonly onReloadFromDrive?: () => Promise<{ readonly ok: boolean; readonly error?: string }>;
  readonly onUploadToCollab?: (options?: CollabUploadOptions) => Promise<CollabUploadResult>;
  readonly onActiveGroupRemapped?: (oldId: string, newId: string) => void;
  readonly className?: string;
}

type ModalTab = 'drive' | 'supabase' | 'ai';
type AuthFormMode = 'login' | 'register';

const SEAL_PRESETS: readonly string[] = ['卷', '墨', '硯', '書'];

function formatSyncTime(timestamp: number | null): string {
  if (!timestamp) return '尚未備份';
  try {
    return new Intl.DateTimeFormat('zh-Hant', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(new Date(timestamp));
  } catch {
    return '--:--:--';
  }
}

function getSealBadgeClass(token: CollaboratorPresence['accentToken']): string {
  switch (token) {
    case 'cinnabar':
      return 'bg-cinnabar dark:bg-cinnabar-soft text-xuan-elevated';
    case 'mineral-cyan':
      return 'bg-mineral-cyan dark:bg-mineral-cyan-soft text-xuan-elevated dark:text-night-ink';
    case 'pine-jade':
      return 'bg-pine-jade text-xuan-elevated';
    case 'gold-radiant':
      return 'bg-gold-deep dark:bg-gold-radiant text-xuan-elevated dark:text-night-ink';
  }
}

const GoogleBrandMark: React.FC = () => (
  <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45c-.28 1.49-1.12 2.75-2.38 3.6v2.99h3.85c2.25-2.07 3.57-5.13 3.57-8.62z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.85-2.99c-1.07.72-2.44 1.15-4.08 1.15-3.14 0-5.8-2.12-6.75-4.97H1.27v3.09C3.24 21.29 7.31 24 12 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.25 14.28A7.22 7.22 0 0 1 4.87 12c0-.79.14-1.56.38-2.28V6.63H1.27A11.98 11.98 0 0 0 0 12c0 1.94.46 3.77 1.27 5.37l3.98-3.09z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0 7.31 0 3.24 2.71 1.27 6.63l3.98 3.09c.95-2.85 3.61-4.97 6.75-4.97z"
    />
  </svg>
);

export const CloudSyncWidget: React.FC<CloudSyncWidgetProps> = ({
  cloud,
  groups = [],
  darkMode = false,
  onToggleDarkMode,
  onTriggerCloudSync,
  onAuthRegister,
  onAuthLogin,
  onAuthGoogleLogin,
  onAuthLogout,
  onSaveCloudConfig,
  onTestSupabase,
  onBindGoogleDriveOAuth,
  onUnbindDrive,
  onSaveNowToDrive,
  onReloadFromDrive,
  onUploadToCollab,
  onActiveGroupRemapped,
  className = '',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<ModalTab>('drive');
  const [authMode, setAuthMode] = useState<AuthFormMode>('login');

  // Tab 1: Google Account Cross-Device Cloud Save state
  const [driveBusy, setDriveBusy] = useState(false);
  const [driveNotice, setDriveNotice] = useState<string | null>(null);
  const [driveError, setDriveError] = useState<string | null>(null);
  const [googleClientIdDraft, setGoogleClientIdDraft] = useState(cloud.personalDrive.googleClientId);
  const [showApiConfigDetails, setShowApiConfigDetails] = useState(false);
  const [cidSavedToast, setCidSavedToast] = useState(false);

  // Tab 2: Supabase collab state
  const buildSupabase = getBuildInjectedSupabaseConfig();
  const [supabaseUrlDraft, setSupabaseUrlDraft] = useState(cloud.supabaseUrl);
  const [supabaseKeyDraft, setSupabaseKeyDraft] = useState(cloud.supabaseAnonKey);
  const [showSupabaseKey, setShowSupabaseKey] = useState(false);
  const [showSupabaseConfigDetails, setShowSupabaseConfigDetails] = useState(!buildSupabase.configured);
  const [showCallbackHelp, setShowCallbackHelp] = useState(false);
  const [copiedCallbackUrl, setCopiedCallbackUrl] = useState(false);
  const [testingSupabase, setTestingSupabase] = useState(false);
  const [supabaseTestResult, setSupabaseTestResult] = useState<SupabaseTestResult | null>(null);
  const [copiedSql, setCopiedSql] = useState(false);

  // Supabase Auth state (Google One-Click primary + collapsible email fallback)
  const [includeDriveWithSupabase, setIncludeDriveWithSupabase] = useState(true);
  const [showEmailAuthForm, setShowEmailAuthForm] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [sealChar, setSealChar] = useState('卷');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSuccess, setAuthSuccess] = useState<string | null>(null);

  // Upload Personal / Google Drive notes to Co-Editing state
  const [uploadingCollab, setUploadingCollab] = useState(false);
  const [uploadingRoomId, setUploadingRoomId] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Tab 3: Universal AI API state
  const [aiKeyDraft, setAiKeyDraft] = useState(cloud.aiApiKey || cloud.geminiApiKey);
  const [aiBaseUrlDraft, setAiBaseUrlDraft] = useState(cloud.aiApiBaseUrl);
  const [aiModelDraft, setAiModelDraft] = useState(cloud.aiModel);
  const [showAiKey, setShowAiKey] = useState(false);
  const [aiSaved, setAiSaved] = useState(false);

  const reduceMotion = useReducedMotion();
  const aiSavedTimerRef = useRef<number | null>(null);
  const sqlCopyTimerRef = useRef<number | null>(null);
  const cidSavedTimerRef = useRef<number | null>(null);
  const callbackCopyTimerRef = useRef<number | null>(null);

  const drive = cloud.personalDrive;
  const effectiveGoogle = resolveEffectiveGoogleClientId(googleClientIdDraft || drive.googleClientId);
  const googleApiReady = isValidGoogleClientId(effectiveGoogle.clientId);
  const buildCidStatus = getBuildGoogleClientIdStatus();
  const supabaseCallbackUrl = getSupabaseOAuthCallbackUrl(supabaseUrlDraft || cloud.supabaseUrl);
  const hasRememberedGoogleUser = Boolean(drive.userEmail || drive.userName);
  const isGoogleExpired = hasRememberedGoogleUser && !drive.connected;
  const isPersonalDriveActive = drive.connected;
  const isCollabLoggedIn = Boolean(cloud.user && (cloud.mode === 'supabase' || cloud.mode === 'backend'));
  const remoteOrigin: 'supabase' | 'backend' = cloud.mode === 'backend' ? 'backend' : 'supabase';
  const nonEmptyGroups = groups.filter((g) => !g.isEmpty);
  const unsyncedGroups = nonEmptyGroups.filter((g) => g.syncOrigin !== remoteOrigin);
  const isSyncing = cloud.syncStatus === 'syncing' || driveBusy || testingSupabase || uploadingCollab;
  const aiReady = Boolean(
    cloud.aiBackendConfigured || (cloud.aiApiKey || cloud.geminiApiKey).trim() || cloud.aiApiBaseUrl.trim(),
  );

  useEffect(() => {
    if (!isOpen) return;
    setGoogleClientIdDraft(cloud.personalDrive.googleClientId);
    setSupabaseUrlDraft(cloud.supabaseUrl);
    setSupabaseKeyDraft(cloud.supabaseAnonKey);
    setAiKeyDraft(cloud.aiApiKey || cloud.geminiApiKey);
    setAiBaseUrlDraft(cloud.aiApiBaseUrl);
    setAiModelDraft(cloud.aiModel);
    setActiveTab(cloud.mode === 'supabase' && !drive.connected ? 'supabase' : 'drive');
    setShowApiConfigDetails(false);
    setShowSupabaseConfigDetails(!buildSupabase.configured && !cloud.user);
    setShowEmailAuthForm(false);
    setAuthError(null);
    setAuthSuccess(null);
    setDriveError(null);
    setDriveNotice(null);
    setUploadProgress(null);
    setUploadSuccess(null);
    setUploadError(null);
    setSupabaseTestResult(null);
    setAiSaved(false);
    setCidSavedToast(false);
    setCopiedCallbackUrl(false);
    // Sync modal drafts on open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Also sync Supabase & AI input drafts immediately when Google Drive login/reload restores
  // cloudSettings while this modal is already open!
  useEffect(() => {
    if (cloud.supabaseUrl && !supabaseUrlDraft.trim()) {
      setSupabaseUrlDraft(cloud.supabaseUrl);
    }
    if (cloud.supabaseAnonKey && !supabaseKeyDraft.trim()) {
      setSupabaseKeyDraft(cloud.supabaseAnonKey);
    }
    const incomingAiKey = cloud.aiApiKey || cloud.geminiApiKey;
    if (incomingAiKey && !aiKeyDraft.trim()) {
      setAiKeyDraft(incomingAiKey);
    }
    if (cloud.aiApiBaseUrl && !aiBaseUrlDraft.trim()) {
      setAiBaseUrlDraft(cloud.aiApiBaseUrl);
    }
    if (cloud.aiModel && !aiModelDraft.trim()) {
      setAiModelDraft(cloud.aiModel);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    cloud.supabaseUrl,
    cloud.supabaseAnonKey,
    cloud.aiApiKey,
    cloud.geminiApiKey,
    cloud.aiApiBaseUrl,
    cloud.aiModel,
  ]);

  useEffect(() => {
    return () => {
      if (aiSavedTimerRef.current !== null) window.clearTimeout(aiSavedTimerRef.current);
      if (sqlCopyTimerRef.current !== null) window.clearTimeout(sqlCopyTimerRef.current);
      if (cidSavedTimerRef.current !== null) window.clearTimeout(cidSavedTimerRef.current);
      if (callbackCopyTimerRef.current !== null) window.clearTimeout(callbackCopyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !authLoading && !driveBusy && !uploadingCollab) {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, authLoading, driveBusy, uploadingCollab]);

  const statusBadgeText = isCollabLoggedIn
    ? 'Supabase 共編中'
    : isPersonalDriveActive
      ? 'Google 雲端同步中'
      : isGoogleExpired
        ? '授權逾時 · 需續連'
        : '本機暫存';

  const statusAriaLabel = `${APP_COPY.cloudModal.title}（${statusBadgeText}）`;

  const triggerDotClass =
    isPersonalDriveActive || isCollabLoggedIn
      ? isSyncing
        ? 'bg-gold-radiant opacity-95'
        : 'bg-pine-jade opacity-95'
      : isGoogleExpired
        ? 'bg-gold-radiant opacity-90'
        : Boolean(cloud.supabaseUrl.trim()) || aiReady
          ? 'bg-mineral-cyan dark:bg-mineral-cyan-soft opacity-90'
          : 'border border-ink-mist/70 bg-xuan-paper dark:bg-night-ink opacity-70';

  // ===========================================================================
  // Tab 1: Google Account Cloud Sync Handlers
  // ===========================================================================
  const handleGoogleConnect = async (switchAccount = false) => {
    if (!onBindGoogleDriveOAuth) return;
    const cid = effectiveGoogle.clientId;
    if (!isValidGoogleClientId(cid)) {
      setShowApiConfigDetails(true);
      if (buildCidStatus === 'looks_like_secret') {
        setDriveError(
          '偵測到 Vercel 的 GOOGLE_CLIENT_ID 填入了用戶端密鑰（GOCSPX- 開頭），請改成以 .apps.googleusercontent.com 結尾的「用戶端 ID」並重新部屬。',
        );
      } else if (buildCidStatus === 'invalid_format') {
        setDriveError(
          '偵測到 Vercel 的 GOOGLE_CLIENT_ID 格式不正確（應為完整「數字-英數.apps.googleusercontent.com」，不可含省略號 .. 或空白），請更新為 Config 類型後重新部屬。',
        );
      } else {
        setDriveError(
          '請先於下方展開填入 Google Client ID，或在 Vercel 專案環境變數中新增 GOOGLE_CLIENT_ID 後重新部屬。',
        );
      }
      return;
    }
    setDriveBusy(true);
    setDriveError(null);
    setDriveNotice(null);
    try {
      const outcome = await onBindGoogleDriveOAuth(cid, {
        switchAccount,
        loginHint: switchAccount ? undefined : drive.userEmail || undefined,
      });
      if (!outcome.ok) {
        setDriveError(outcome.error);
        return;
      }
      setDriveNotice(outcome.message);
    } finally {
      setDriveBusy(false);
    }
  };

  const handleSaveCustomClientId = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = googleClientIdDraft.trim();
    if (trimmed && !isValidGoogleClientId(trimmed)) {
      setDriveError('Client ID 格式不正確，應以 .apps.googleusercontent.com 結尾。');
      return;
    }
    setDriveError(null);
    onSaveCloudConfig?.({ googleClientId: trimmed });
    setCidSavedToast(true);
    if (cidSavedTimerRef.current !== null) window.clearTimeout(cidSavedTimerRef.current);
    cidSavedTimerRef.current = window.setTimeout(() => {
      setCidSavedToast(false);
      cidSavedTimerRef.current = null;
    }, 2000);
  };

  const handleSaveDriveNow = async () => {
    if (!onSaveNowToDrive) return;
    setDriveBusy(true);
    setDriveError(null);
    setDriveNotice(null);
    try {
      const res = await onSaveNowToDrive();
      if (res.ok) {
        setDriveNotice('已將最新筆記資料同步備份至您的 Google 雲端空間。');
      } else {
        setDriveError(res.error || '同步備份失敗，請重新連線 Google 帳號。');
      }
    } finally {
      setDriveBusy(false);
    }
  };

  const handleReloadDrive = async () => {
    if (!onReloadFromDrive) return;
    setDriveBusy(true);
    setDriveError(null);
    setDriveNotice(null);
    try {
      const res = await onReloadFromDrive();
      if (res.ok) {
        setDriveNotice('已從您的 Google 雲端還原最新筆記存檔。');
      } else {
        setDriveError(res.error || '讀取 Google 雲端備份失敗。');
      }
    } finally {
      setDriveBusy(false);
    }
  };

  // ===========================================================================
  // Tab 2: Supabase Collab Handlers
  // ===========================================================================
  const handleCopySupabaseSql = async () => {
    try {
      await navigator.clipboard.writeText(SUPABASE_SCHEMA_SQL);
      setCopiedSql(true);
      if (sqlCopyTimerRef.current !== null) window.clearTimeout(sqlCopyTimerRef.current);
      sqlCopyTimerRef.current = window.setTimeout(() => {
        setCopiedSql(false);
        sqlCopyTimerRef.current = null;
      }, 2200);
    } catch {
      setAuthError('無法自動複製，請查看專案內 server/supabase-schema.sql。');
    }
  };

  const handleSaveAndTestSupabase = async () => {
    const cleanUrl = supabaseUrlDraft.trim();
    const cleanKey = supabaseKeyDraft.trim();
    onSaveCloudConfig?.({
      mode: 'supabase',
      supabaseUrl: cleanUrl,
      supabaseAnonKey: cleanKey,
    });
    if (!onTestSupabase) return;
    setTestingSupabase(true);
    setSupabaseTestResult(null);
    setAuthError(null);
    try {
      const res = await onTestSupabase(cleanUrl, cleanKey);
      setSupabaseTestResult(res);
    } finally {
      setTestingSupabase(false);
    }
  };

  const handleCopyCallbackUrl = async () => {
    if (!supabaseCallbackUrl) return;
    try {
      await navigator.clipboard.writeText(supabaseCallbackUrl);
      setCopiedCallbackUrl(true);
      if (callbackCopyTimerRef.current !== null) window.clearTimeout(callbackCopyTimerRef.current);
      callbackCopyTimerRef.current = window.setTimeout(() => {
        setCopiedCallbackUrl(false);
        callbackCopyTimerRef.current = null;
      }, 2200);
    } catch {
      setAuthError('無法自動複製回呼網址，請手動選取複製。');
    }
  };

  const handleGoogleSupabaseLogin = async () => {
    setAuthError(null);
    setAuthSuccess(null);

    const cleanUrl = supabaseUrlDraft.trim();
    const cleanKey = supabaseKeyDraft.trim();
    if (!cleanUrl || !cleanKey) {
      setShowSupabaseConfigDetails(true);
      setAuthError('請先填入 Supabase Project URL 與 Anon Key。');
      return;
    }

    if (!onAuthGoogleLogin) {
      setAuthError('尚未連接 Google 共編驗證服務。');
      return;
    }

    setAuthLoading(true);
    try {
      const result = await onAuthGoogleLogin({
        supabaseUrl: cleanUrl,
        supabaseAnonKey: cleanKey,
        includeDriveScope: includeDriveWithSupabase,
      });
      if (!result.ok) {
        setAuthError(result.error || 'Google 一鍵登入共編失敗，請檢查 Supabase Google Provider 設定。');
        return;
      }
      setAuthSuccess(result.notice || '已使用 Google 帳號登入並開啟 Supabase 即時共編！');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleAuthSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAuthError(null);
    setAuthSuccess(null);

    if (!supabaseUrlDraft.trim() || !supabaseKeyDraft.trim()) {
      setAuthError('請先填入 Supabase Project URL 與 Anon Key。');
      return;
    }

    onSaveCloudConfig?.({
      mode: 'supabase',
      supabaseUrl: supabaseUrlDraft.trim(),
      supabaseAnonKey: supabaseKeyDraft.trim(),
    });

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setAuthError('請輸入電子信箱與密碼。');
      return;
    }

    if (authMode === 'register' && password.length < 6) {
      setAuthError('密碼長度至少需要 6 個字元。');
      return;
    }

    setAuthLoading(true);
    try {
      const result =
        authMode === 'register'
          ? await onAuthRegister?.(
              trimmedEmail,
              password,
              displayName.trim() || trimmedEmail.split('@')[0] || '書生',
              sealChar.trim() || '卷',
            )
          : await onAuthLogin?.(trimmedEmail, password);

      if (!result) {
        setAuthError('尚未連接驗證服務。');
        return;
      }
      if (!result.ok) {
        setAuthError(result.error || '登入失敗，請檢查帳號密碼與 Supabase 連線設定。');
        return;
      }
      setPassword('');
      setShowSupabaseConfigDetails(false);
      setAuthSuccess(
        authMode === 'register'
          ? '帳號已建立，已開啟 Supabase 即時共編。'
          : '已登入並載入 Supabase 共編書庫。',
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogoutClick = async () => {
    setAuthLoading(true);
    setAuthError(null);
    setAuthSuccess(null);
    try {
      await onAuthLogout?.();
    } finally {
      setAuthLoading(false);
    }
  };

  const handleUploadToCollab = async (options?: {
    readonly groupIds?: readonly string[];
    readonly fromGoogleDrive?: boolean;
  }) => {
    if (!onUploadToCollab) return;
    setUploadingCollab(true);
    setUploadingRoomId(options?.groupIds?.length === 1 ? options.groupIds[0] : null);
    setUploadProgress(
      options?.fromGoogleDrive
        ? '正在讀取 Google 雲端筆記並上傳至共編⋯'
        : '正在將筆記上傳至共編書庫⋯',
    );
    setUploadError(null);
    setUploadSuccess(null);
    try {
      const res = await onUploadToCollab({
        groupIds: options?.groupIds,
        fromGoogleDrive: options?.fromGoogleDrive,
        onProgress: (msg) => setUploadProgress(msg),
      });
      if (!res.ok) {
        setUploadError(res.error || '上傳至共編失敗，請檢查 Supabase 連線後再試。');
        return;
      }
      if (res.groups) {
        for (const summary of res.groups) {
          if (summary.originalId !== summary.id) {
            onActiveGroupRemapped?.(summary.originalId, summary.id);
          }
        }
      }
      setUploadSuccess(
        res.message || `已成功上傳 ${res.uploadedGroups} 個群組（共 ${res.uploadedSubjects} 個科目）至共編！`,
      );
    } finally {
      setUploadingCollab(false);
      setUploadingRoomId(null);
      setUploadProgress(null);
    }
  };

  // ===========================================================================
  // Tab 3: Universal AI API Handler
  // ===========================================================================
  const handleSaveAiSettings = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanKey = aiKeyDraft.trim();
    onSaveCloudConfig?.({
      aiApiKey: cleanKey,
      geminiApiKey: cleanKey,
      aiApiBaseUrl: aiBaseUrlDraft.trim(),
      aiModel: aiModelDraft.trim(),
    });
    setAiSaved(true);
    if (aiSavedTimerRef.current !== null) window.clearTimeout(aiSavedTimerRef.current);
    aiSavedTimerRef.current = window.setTimeout(() => {
      setAiSaved(false);
      aiSavedTimerRef.current = null;
    }, 2000);
  };

  const activeProfileName =
    cloud.user?.displayName || drive.userName || (drive.userEmail ? drive.userEmail.split('@')[0] : '');
  const activeProfileAvatar = cloud.user?.avatarUrl || drive.userAvatar || '';
  const isSignedInAny = Boolean(cloud.user || drive.connected || hasRememberedGoogleUser);
  const avatarInitial = (activeProfileName || drive.userEmail || 'U').charAt(0).toUpperCase();

  return (
    <>
      {/* Nodes Top-Right Capsule Trigger: Login pill when signed out, avatar + name pill when signed in */}
      <button
        type="button"
        data-cloud-trigger="true"
        onClick={() => setIsOpen(true)}
        aria-label={statusAriaLabel}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        className={`nodes-soft-pill inline-flex items-center justify-center gap-2 h-10 rounded-full border border-borderStrong/80 dark:border-night-border text-[13.5px] font-medium text-ink dark:text-ink-paper-light focus:outline-none focus-visible:ring-2 focus-visible:ring-rootStroke/70 cursor-pointer ${
          isSignedInAny ? 'pl-1.5 pr-3.5' : 'px-4'
        } ${className}`}
      >
        {isSignedInAny ? (
          <>
            {activeProfileAvatar ? (
              <img
                src={activeProfileAvatar}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                className="w-6 h-6 rounded-full object-cover border border-line dark:border-night-border shrink-0 bg-surface"
              />
            ) : (
              <span
                aria-hidden="true"
                className="w-6 h-6 rounded-full bg-sageStroke text-surface text-[11px] font-semibold flex items-center justify-center shrink-0"
              >
                {avatarInitial}
              </span>
            )}
            <span className="max-w-[96px] truncate">
              {activeProfileName || '帳號'}
            </span>
            <span
              aria-hidden="true"
              className={`w-2 h-2 rounded-full shrink-0 ${triggerDotClass}`}
            />
          </>
        ) : (
          <>
            <span>登入</span>
            {(Boolean(cloud.supabaseUrl.trim()) || aiReady) && (
              <span
                aria-hidden="true"
                className={`w-2 h-2 rounded-full shrink-0 ${triggerDotClass}`}
              />
            )}
          </>
        )}
      </button>

      {/* Nodes Unified 3-Tab Settings Modal: Google Cloud Backup | Supabase Collab | Universal AI API */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            key="cloud-sync-backdrop"
            className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-ink/25 dark:bg-night-ink/70 backdrop-blur-[3px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            onClick={(event) => {
              if (event.target === event.currentTarget && !authLoading && !driveBusy && !uploadingCollab) {
                setIsOpen(false);
              }
            }}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="cloud-sync-modal-title"
              className="relative w-full max-w-[500px] max-h-[88dvh] flex flex-col rounded-2xl bg-surface dark:bg-night-slate border border-line dark:border-night-line shadow-nodes-modal overflow-hidden"
              initial={{
                opacity: 0,
                scale: reduceMotion ? 1 : 0.96,
                y: reduceMotion ? 0 : 10,
              }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{
                opacity: 0,
                scale: reduceMotion ? 1 : 0.97,
                y: reduceMotion ? 0 : 6,
              }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            >
              {/* Subtle syncing shimmer bar */}
              <div className="h-1 w-full bg-paper dark:bg-night-elevated overflow-hidden shrink-0">
                {(isSyncing || authLoading) && (
                  <motion.div
                    className="h-full w-1/2 bg-gradient-to-r from-transparent via-rootStroke to-sageStroke"
                    initial={{ transform: 'translate3d(-100%, 0, 0)' }}
                    animate={
                      reduceMotion
                        ? { transform: 'translate3d(50%, 0, 0)' }
                        : {
                            transform: [
                              'translate3d(-100%, 0, 0)',
                              'translate3d(220%, 0, 0)',
                            ],
                          }
                    }
                    transition={
                      reduceMotion
                        ? { duration: 0.15 }
                        : { duration: 1.1, repeat: Infinity, ease: 'linear' }
                    }
                  />
                )}
              </div>

              <div className="p-5 space-y-4 overflow-y-auto overscroll-contain nodes-custom-scroll">
                {/* Clean Nodes Header + Integrated Dark Mode Toggle */}
                <div className="flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2 min-w-0 flex-wrap">
                    <span className="w-7 h-7 rounded-lg bg-paper dark:bg-night-elevated border border-line dark:border-night-border flex items-center justify-center text-ink dark:text-ink-paper-light shrink-0">
                      <NodesLogoMark className="w-4 h-4" />
                    </span>
                    <h2
                      id="cloud-sync-modal-title"
                      className="text-base sm:text-[17px] font-semibold tracking-tight text-ink dark:text-ink-paper-light"
                    >
                      Nodes 帳號與雲端
                    </h2>
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                        isPersonalDriveActive || isCollabLoggedIn
                          ? 'bg-sageFill dark:bg-sageStroke/20 text-sageStroke dark:text-highlight-celadon border-sageStroke/30'
                          : isGoogleExpired
                            ? 'bg-rootFill dark:bg-rootStroke/20 text-gold-deep dark:text-rootFill border-rootStroke/40'
                            : 'bg-paper dark:bg-night-elevated text-muted dark:text-ink-mist border-line dark:border-night-line'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          isPersonalDriveActive || isCollabLoggedIn
                            ? 'bg-sageStroke'
                            : isGoogleExpired
                              ? 'bg-rootStroke'
                              : 'bg-muted-soft'
                        }`}
                      />
                      {statusBadgeText}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {onToggleDarkMode && (
                      <button
                        type="button"
                        data-theme-toggle="true"
                        onClick={onToggleDarkMode}
                        title={darkMode ? '切換暖紙淺色模式' : '切換深炭夜讀模式'}
                        aria-label={darkMode ? '切換暖紙淺色模式' : '切換深炭夜讀模式'}
                        className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-paper dark:bg-night-elevated border border-line dark:border-night-border text-muted dark:text-ink-paper-light hover:text-ink dark:hover:text-surface transition-colors duration-150 tactile-press"
                      >
                        {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setIsOpen(false)}
                      disabled={authLoading || driveBusy || uploadingCollab}
                      aria-label="關閉視窗"
                      className="inline-flex items-center justify-center w-9 h-9 -mr-1 rounded-xl text-muted dark:text-ink-paper-light/70 hover:bg-paper dark:hover:bg-night-elevated hover:text-ink dark:hover:text-ink-paper-light transition-colors duration-150 tactile-press"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                </div>

                {/* 3 Direct Equal Tabs */}
                <div
                  role="tablist"
                  aria-label="書庫設定分頁"
                  className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-xuan-warm/80 dark:bg-night-elevated border border-ink-deep/10 dark:border-ink-paper-light/10"
                >
                  <button
                    type="button"
                    role="tab"
                    data-cloud-tab="drive"
                    aria-selected={activeTab === 'drive'}
                    onClick={() => setActiveTab('drive')}
                    className={`inline-flex items-center justify-center gap-1.5 min-h-[38px] px-2 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-colors duration-150 ${
                      activeTab === 'drive'
                        ? 'bg-xuan-elevated dark:bg-night-slate text-ink-deep dark:text-ink-paper-light shadow-xuan-whisper'
                        : 'text-ink-wash dark:text-ink-paper-light/65 hover:text-ink-deep dark:hover:text-ink-paper-light'
                    }`}
                  >
                    <HardDrive className="w-4 h-4 shrink-0" />
                    <span>雲端備份</span>
                  </button>

                  <button
                    type="button"
                    role="tab"
                    data-cloud-tab="supabase"
                    aria-selected={activeTab === 'supabase'}
                    onClick={() => setActiveTab('supabase')}
                    className={`inline-flex items-center justify-center gap-1.5 min-h-[38px] px-2 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-colors duration-150 ${
                      activeTab === 'supabase'
                        ? 'bg-xuan-elevated dark:bg-night-slate text-ink-deep dark:text-ink-paper-light shadow-xuan-whisper'
                        : 'text-ink-wash dark:text-ink-paper-light/65 hover:text-ink-deep dark:hover:text-ink-paper-light'
                    }`}
                  >
                    <Users className="w-4 h-4 shrink-0" />
                    <span>Supabase 共編</span>
                  </button>

                  <button
                    type="button"
                    role="tab"
                    data-cloud-tab="ai"
                    aria-selected={activeTab === 'ai'}
                    onClick={() => setActiveTab('ai')}
                    className={`inline-flex items-center justify-center gap-1.5 min-h-[38px] px-2 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-colors duration-150 ${
                      activeTab === 'ai'
                        ? 'bg-xuan-elevated dark:bg-night-slate text-ink-deep dark:text-ink-paper-light shadow-xuan-whisper'
                        : 'text-ink-wash dark:text-ink-paper-light/65 hover:text-ink-deep dark:hover:text-ink-paper-light'
                    }`}
                  >
                    <Sparkles className="w-4 h-4 shrink-0" />
                    <span>AI 設定</span>
                  </button>
                </div>

                {/* ========================================================= */}
                {/* TAB 1: Google 帳號跨裝置雲端存檔 (One-Click GIS Sign-In)   */}
                {/* ========================================================= */}
                {activeTab === 'drive' && (
                  <div className="space-y-3.5">
                    <div className="rounded-xl bg-xuan-warm/55 dark:bg-night-elevated/75 border border-ink-deep/10 dark:border-ink-paper-light/15 p-4 space-y-3.5">
                      {/* Card Header + Status Pill */}
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="inline-flex items-center gap-2 text-sm font-semibold text-ink-deep dark:text-ink-paper-light">
                          <Cloud className="w-4 h-4 text-mineral-cyan dark:text-mineral-cyan-soft shrink-0" />
                          <span>Google 帳號跨裝置雲端存檔</span>
                        </span>
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${
                            drive.connected
                              ? 'bg-pine-jade/15 text-pine-jade dark:text-highlight-celadon border-pine-jade/35'
                              : isGoogleExpired
                                ? 'bg-gold-radiant/15 text-gold-deep dark:text-gold-glow border-gold-radiant/45'
                                : 'bg-xuan-paper dark:bg-night-ink text-ink-wash dark:text-ink-mist border-ink-deep/10 dark:border-ink-paper-light/15'
                          }`}
                        >
                          <span
                            className={`w-2 h-2 rounded-full ${
                              drive.connected
                                ? 'bg-pine-jade'
                                : isGoogleExpired
                                  ? 'bg-gold-radiant'
                                  : 'bg-ink-mist'
                            }`}
                          />
                          <span>
                            {drive.connected
                              ? '已連線同步中'
                              : isGoogleExpired
                                ? '授權逾時 · 需續連'
                                : '尚未登入'}
                          </span>
                        </span>
                      </div>

                      {/* Signed-In or Remembered Google Account Profile Row */}
                      {(hasRememberedGoogleUser || drive.connected) && (
                        <div className="flex items-center justify-between gap-3 pt-0.5">
                          <div className="flex items-center gap-3 min-w-0">
                            {drive.userAvatar ? (
                              <img
                                src={drive.userAvatar}
                                alt={drive.userName || 'Google 頭像'}
                                referrerPolicy="no-referrer"
                                className="w-11 h-11 rounded-full object-cover border border-ink-deep/15 dark:border-ink-paper-light/20 shrink-0 bg-xuan-elevated"
                              />
                            ) : (
                              <span className="w-11 h-11 rounded-full bg-xuan-elevated dark:bg-night-slate border border-ink-deep/15 dark:border-ink-paper-light/20 flex items-center justify-center font-kaiti text-base font-semibold text-ink-deep dark:text-ink-paper-light shrink-0">
                                {avatarInitial}
                              </span>
                            )}
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-ink-deep dark:text-ink-paper-light truncate">
                                {drive.userName || drive.folderName || 'Google 帳號'}
                              </p>
                              <p className="text-xs font-mono text-ink-wash dark:text-ink-mist truncate">
                                {drive.userEmail || drive.accountLabel}
                              </p>
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={driveBusy}
                            onClick={() => {
                              onUnbindDrive?.();
                              setDriveNotice('已登出 Google 帳號（雲端存檔仍安全保留於您的雲端空間）。');
                            }}
                            className="shrink-0 px-3 py-1.5 rounded-xl border border-ink-deep/15 dark:border-ink-paper-light/15 bg-xuan-elevated/80 dark:bg-night-slate text-xs font-medium text-ink-wash dark:text-ink-paper-light/85 hover:text-cinnabar dark:hover:text-cinnabar-soft hover:border-cinnabar/40 transition-colors duration-150 tactile-press"
                          >
                            登出
                          </button>
                        </div>
                      )}

                      {/* Primary Action Buttons (Exact UX: Sign In / Reconnect + Switch Account / Live Sync Controls) */}
                      {!drive.connected ? (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={driveBusy}
                            onClick={() => void handleGoogleConnect(false)}
                            className="flex-1 inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-xuan-elevated text-ink-deep border border-ink-deep/15 shadow-xuan-whisper text-sm font-semibold hover:opacity-95 disabled:opacity-55 transition-opacity duration-150 tactile-press"
                          >
                            <GoogleBrandMark />
                            <span>
                              {driveBusy
                                ? '連線 Google 中⋯'
                                : isGoogleExpired
                                  ? '重新連線 Google 雲端同步'
                                  : '登入 Google 雲端同步'}
                            </span>
                          </button>

                          {isGoogleExpired && (
                            <button
                              type="button"
                              disabled={driveBusy}
                              onClick={() => void handleGoogleConnect(true)}
                              className="shrink-0 inline-flex items-center justify-center min-h-[44px] px-3.5 py-2.5 rounded-xl border border-ink-deep/15 dark:border-ink-paper-light/15 bg-xuan-paper/90 dark:bg-night-slate text-ink-deep dark:text-ink-paper-light text-xs sm:text-sm font-medium hover:bg-xuan-elevated dark:hover:bg-night-ink disabled:opacity-55 transition-colors duration-150 tactile-press"
                            >
                              切換帳號
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          <div className="grid grid-cols-2 gap-2 text-xs">
                            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-xuan-elevated/85 dark:bg-night-slate/90 border border-ink-deep/10 dark:border-ink-paper-light/10">
                              <span className="text-ink-wash dark:text-ink-mist">雲端存檔</span>
                              <span className="font-medium text-pine-jade dark:text-highlight-celadon">
                                已建立備份
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-xuan-elevated/85 dark:bg-night-slate/90 border border-ink-deep/10 dark:border-ink-paper-light/10">
                              <span className="text-ink-wash dark:text-ink-mist">最近同步</span>
                              <span className="font-mono tabular-nums font-medium text-pine-jade dark:text-highlight-celadon">
                                {formatSyncTime(drive.lastSavedAt)}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleSaveDriveNow()}
                              disabled={driveBusy}
                              className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3 py-2 rounded-xl bg-ink-deep dark:bg-gold-radiant text-xuan-elevated dark:text-night-ink text-xs sm:text-sm font-medium hover:opacity-90 disabled:opacity-55 transition-opacity duration-150 tactile-press"
                            >
                              <Save className="w-4 h-4" />
                              <span>{driveBusy ? '同步中⋯' : '立即備份'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => void handleReloadDrive()}
                              disabled={driveBusy}
                              className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3 py-2 rounded-xl border border-ink-deep/15 dark:border-ink-paper-light/15 bg-xuan-elevated dark:bg-night-slate text-ink-deep dark:text-ink-paper-light hover:bg-xuan-paper dark:hover:bg-night-ink text-xs sm:text-sm font-medium disabled:opacity-55 transition-colors duration-150 tactile-press"
                            >
                              <RefreshCw className="w-4 h-4" />
                              <span>從雲端還原</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => void handleGoogleConnect(true)}
                              disabled={driveBusy || uploadingCollab}
                              className="shrink-0 inline-flex items-center justify-center min-h-[42px] px-3 py-2 rounded-xl border border-ink-deep/15 dark:border-ink-paper-light/15 text-ink-wash dark:text-ink-paper-light/85 hover:bg-xuan-elevated dark:hover:bg-night-slate text-xs font-medium disabled:opacity-55 transition-colors duration-150 tactile-press"
                            >
                              切換帳號
                            </button>
                          </div>

                          {isCollabLoggedIn && onUploadToCollab ? (
                            <button
                              type="button"
                              data-tab1-drive-to-collab="true"
                              onClick={() => void handleUploadToCollab({ fromGoogleDrive: true })}
                              disabled={driveBusy || uploadingCollab}
                              className="w-full inline-flex items-center justify-center gap-2 min-h-[42px] px-3.5 py-2 rounded-xl bg-mineral-cyan/15 dark:bg-mineral-cyan/25 text-mineral-cyan dark:text-mineral-cyan-soft border border-mineral-cyan/35 hover:bg-mineral-cyan/20 text-xs sm:text-sm font-semibold disabled:opacity-55 transition-colors duration-150 tactile-press"
                            >
                              <CloudUpload className="w-4 h-4 shrink-0" />
                              <span>
                                {uploadingCollab
                                  ? '正在上傳雲端筆記至共編⋯'
                                  : '將 Google 雲端筆記上傳至 Supabase 共編'}
                              </span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              data-goto-supabase-upload="true"
                              onClick={() => setActiveTab('supabase')}
                              className="w-full inline-flex items-center justify-between gap-2 min-h-[38px] px-3 py-2 rounded-xl bg-xuan-elevated/80 dark:bg-night-slate/85 border border-ink-deep/10 dark:border-ink-paper-light/15 text-xs text-ink-wash dark:text-ink-paper-light/85 hover:text-ink-deep dark:hover:text-ink-paper-light transition-colors duration-150"
                            >
                              <span className="inline-flex items-center gap-1.5 min-w-0">
                                <CloudUpload className="w-3.5 h-3.5 text-mineral-cyan dark:text-mineral-cyan-soft shrink-0" />
                                <span className="truncate">
                                  要把個人雲端筆記放上共編？點此前往「Supabase 共編」登入上傳
                                </span>
                              </span>
                              <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                            </button>
                          )}
                        </div>
                      )}

                      {/* Collapsible Vercel Env / Google Cloud API Status Footer */}
                      <div className="pt-1 border-t border-ink-deep/10 dark:border-ink-paper-light/10">
                        <button
                          type="button"
                          onClick={() => setShowApiConfigDetails((prev) => !prev)}
                          className="w-full flex items-center gap-1.5 py-1 text-left text-xs text-ink-wash dark:text-ink-paper-light/75 hover:text-ink-deep dark:hover:text-ink-paper-light transition-colors duration-150"
                        >
                          <ChevronRight
                            className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
                              showApiConfigDetails ? 'rotate-90' : ''
                            }`}
                          />
                          {googleApiReady ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-pine-jade dark:text-highlight-celadon shrink-0" />
                          ) : (
                            <Settings2 className="w-3.5 h-3.5 text-gold-deep dark:text-gold-radiant shrink-0" />
                          )}
                          <span className="truncate">
                            {googleApiReady
                              ? effectiveGoogle.fromEnv
                                ? 'Google 雲端 API 已就緒（Vercel 環境變數）'
                                : 'Google 雲端 API 已就緒（自訂 Client ID）'
                              : buildCidStatus === 'looks_like_secret'
                                ? 'Vercel GOOGLE_CLIENT_ID 誤填成密鑰（GOCSPX-），請改填用戶端 ID'
                                : buildCidStatus === 'invalid_format'
                                  ? 'Vercel GOOGLE_CLIENT_ID 格式異常（請檢查是否截斷或含 ..）'
                                  : '尚未設定 Google 雲端 API（點此填入或設定 Vercel 環境變數）'}
                          </span>
                        </button>

                        {showApiConfigDetails && (
                          <form onSubmit={handleSaveCustomClientId} className="mt-2 space-y-2">
                            <div className="flex items-center gap-2">
                              <input
                                id="gdrive-client-id"
                                type="text"
                                value={googleClientIdDraft}
                                onChange={(e) => setGoogleClientIdDraft(e.target.value)}
                                placeholder="選填自訂 Client ID（xxxx.apps.googleusercontent.com）"
                                className="flex-1 min-h-[38px] px-3 py-1.5 rounded-lg bg-xuan-elevated dark:bg-night-slate text-xs font-mono text-ink-deep dark:text-ink-paper-light placeholder:text-ink-mist border border-ink-deep/15 dark:border-ink-paper-light/15 focus:border-gold-radiant focus:outline-none"
                              />
                              <button
                                type="submit"
                                className="shrink-0 inline-flex items-center gap-1 min-h-[38px] px-3 py-1.5 rounded-lg bg-ink-deep dark:bg-bamboo-mid text-xuan-elevated dark:text-night-ink text-xs font-medium hover:opacity-90 transition-opacity duration-150 tactile-press"
                              >
                                {cidSavedToast ? (
                                  <>
                                    <Check className="w-3.5 h-3.5" />
                                    <span>已套用</span>
                                  </>
                                ) : (
                                  <span>套用</span>
                                )}
                              </button>
                            </div>
                            <p className="text-[11px] text-ink-mist leading-relaxed">
                              部署至 Vercel 時，於專案 Settings → Environment Variables 新增{' '}
                              <code className="font-mono text-ink-deep dark:text-ink-paper-light">
                                GOOGLE_CLIENT_ID
                              </code>{' '}
                              並重新部屬即可自動就緒；存檔僅寫入個人 Google Drive 隱藏專屬空間（appDataFolder）。
                            </p>
                          </form>
                        )}
                      </div>
                    </div>

                    {uploadProgress && (
                      <p
                        role="status"
                        data-collab-upload-progress="true"
                        className="text-xs text-mineral-cyan dark:text-mineral-cyan-soft bg-mineral-cyan/10 border border-mineral-cyan/25 rounded-lg px-3 py-2 leading-relaxed"
                      >
                        {uploadProgress}
                      </p>
                    )}
                    {uploadSuccess && (
                      <p
                        role="status"
                        data-collab-upload-status="success"
                        className="text-xs text-pine-jade dark:text-highlight-celadon bg-pine-jade/10 border border-pine-jade/25 rounded-lg px-3 py-2 leading-relaxed"
                      >
                        {uploadSuccess}
                      </p>
                    )}
                    {uploadError && (
                      <p
                        role="alert"
                        data-collab-upload-status="error"
                        className="text-xs text-cinnabar dark:text-cinnabar-soft bg-cinnabar/10 border border-cinnabar/25 rounded-lg px-3 py-2 leading-relaxed"
                      >
                        {uploadError}
                      </p>
                    )}

                    {driveNotice && (
                      <p
                        role="status"
                        className="text-xs text-pine-jade dark:text-highlight-celadon bg-pine-jade/10 border border-pine-jade/25 rounded-lg px-3 py-2 leading-relaxed"
                      >
                        {driveNotice}
                      </p>
                    )}
                    {driveError && (
                      <p
                        role="alert"
                        className="text-xs text-cinnabar dark:text-cinnabar-soft bg-cinnabar/10 border border-cinnabar/25 rounded-lg px-3 py-2 leading-relaxed"
                      >
                        {driveError}
                      </p>
                    )}

                    <div className="flex items-center justify-end gap-3 text-[11px] text-ink-mist px-1">
                      <a
                        href="/privacy"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="hover:text-ink-deep dark:hover:text-ink-paper-light underline underline-offset-2 transition-colors duration-150"
                      >
                        隱私權政策
                      </a>
                      <span aria-hidden="true">·</span>
                      <a
                        href="/terms"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="hover:text-ink-deep dark:hover:text-ink-paper-light underline underline-offset-2 transition-colors duration-150"
                      >
                        服務條款
                      </a>
                    </div>
                  </div>
                )}

                {/* ========================================================= */}
                {/* TAB 2: Supabase 共編 (Google One-Click Primary + Clean UI) */}
                {/* ========================================================= */}
                {activeTab === 'supabase' && (
                  <div className="space-y-3.5">
                    {/* Supabase Connection Card (collapses neatly when Vercel env defaults are ready or signed in) */}
                    <div className="rounded-xl bg-xuan-warm/55 dark:bg-night-elevated/70 border border-ink-deep/10 dark:border-ink-paper-light/15 p-4 space-y-2.5">
                      {(buildSupabase.configured || Boolean(cloud.user)) &&
                      !showSupabaseConfigDetails ? (
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-pine-jade dark:text-highlight-celadon min-w-0">
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                            <span className="truncate">
                              {buildSupabase.configured
                                ? 'Supabase 共編書庫已就緒（Vercel 環境變數）'
                                : 'Supabase 共編書庫已連線'}
                            </span>
                          </span>
                          <button
                            type="button"
                            onClick={() => setShowSupabaseConfigDetails(true)}
                            className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs text-ink-wash dark:text-ink-paper-light/75 hover:bg-xuan-elevated dark:hover:bg-night-slate transition-colors duration-150"
                          >
                            <Settings2 className="w-3.5 h-3.5" />
                            <span>自訂</span>
                          </button>
                        </div>
                      ) : (
                        <>
                          {(buildSupabase.configured || Boolean(cloud.user)) && (
                            <div className="flex items-center justify-between gap-2 pb-1 border-b border-ink-deep/10 dark:border-ink-paper-light/10">
                              <span className="text-xs font-medium text-ink-deep dark:text-ink-paper-light">
                                Supabase 連線設定
                              </span>
                              <button
                                type="button"
                                onClick={() => setShowSupabaseConfigDetails(false)}
                                className="text-xs text-ink-wash hover:text-ink-deep dark:text-ink-mist dark:hover:text-ink-paper-light"
                              >
                                收起
                              </button>
                            </div>
                          )}

                          <div className="space-y-1">
                            <label
                              htmlFor="supabase-url"
                              className="block text-xs font-medium text-ink-deep dark:text-ink-paper-light/90"
                            >
                              Supabase Project URL
                            </label>
                            <input
                              id="supabase-url"
                              type="url"
                              value={supabaseUrlDraft}
                              onChange={(e) => setSupabaseUrlDraft(e.target.value)}
                              placeholder="https://xxxxx.supabase.co"
                              className="w-full min-h-[40px] px-3 py-1.5 rounded-xl bg-xuan-elevated dark:bg-night-slate text-xs font-mono text-ink-deep dark:text-ink-paper-light placeholder:text-ink-mist border border-ink-deep/15 dark:border-ink-paper-light/15 focus:border-gold-radiant focus:outline-none"
                            />
                          </div>

                          <div className="space-y-1">
                            <label
                              htmlFor="supabase-key"
                              className="block text-xs font-medium text-ink-deep dark:text-ink-paper-light/90"
                            >
                              Supabase Anon / Publishable Key
                            </label>
                            <div className="relative">
                              <input
                                id="supabase-key"
                                type={showSupabaseKey ? 'text' : 'password'}
                                value={supabaseKeyDraft}
                                onChange={(e) => setSupabaseKeyDraft(e.target.value)}
                                placeholder="sb_publishable_... 或 eyJhbGciOi..."
                                className="w-full min-h-[40px] pl-3 pr-10 py-1.5 rounded-xl bg-xuan-elevated dark:bg-night-slate text-xs font-mono text-ink-deep dark:text-ink-paper-light placeholder:text-ink-mist border border-ink-deep/15 dark:border-ink-paper-light/15 focus:border-gold-radiant focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => setShowSupabaseKey((prev) => !prev)}
                                aria-label={showSupabaseKey ? '隱藏 Key' : '顯示 Key'}
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-mist hover:text-ink-deep dark:hover:text-ink-paper-light p-1"
                              >
                                {showSupabaseKey ? (
                                  <EyeOff className="w-3.5 h-3.5" />
                                ) : (
                                  <Eye className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2 pt-0.5">
                            <button
                              type="button"
                              disabled={
                                testingSupabase ||
                                !supabaseUrlDraft.trim() ||
                                !supabaseKeyDraft.trim()
                              }
                              onClick={() => void handleSaveAndTestSupabase()}
                              className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl bg-mineral-cyan text-xuan-elevated text-xs font-medium hover:opacity-90 disabled:opacity-45 transition-opacity duration-150 tactile-press"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>{testingSupabase ? '檢測中⋯' : '連線並測試'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => void handleCopySupabaseSql()}
                              className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl border border-ink-deep/15 dark:border-ink-paper-light/20 bg-xuan-elevated dark:bg-night-slate text-ink-deep dark:text-ink-paper-light text-xs font-medium hover:border-gold-radiant transition-colors duration-150 tactile-press"
                            >
                              {copiedSql ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-pine-jade" />
                                  <span>已複製 SQL</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" />
                                  <span>複製建表 SQL</span>
                                </>
                              )}
                            </button>
                          </div>

                          {supabaseTestResult && (
                            <p
                              role="status"
                              className={`text-xs rounded-lg px-3 py-2 border leading-relaxed ${
                                supabaseTestResult.ok &&
                                supabaseTestResult.tablesReady &&
                                supabaseTestResult.googleOAuthEnabled !== false
                                  ? 'bg-pine-jade/10 border-pine-jade/30 text-pine-jade dark:text-highlight-celadon'
                                  : supabaseTestResult.ok
                                    ? 'bg-gold-radiant/15 border-gold-radiant/40 text-gold-deep dark:text-gold-radiant'
                                    : 'bg-cinnabar/10 border-cinnabar/25 text-cinnabar dark:text-cinnabar-soft'
                              }`}
                            >
                              {supabaseTestResult.message}
                            </p>
                          )}

                          {/* Collapsible Google OAuth Callback URL Helper */}
                          {supabaseCallbackUrl && (
                            <div className="pt-1 border-t border-ink-deep/10 dark:border-ink-paper-light/10">
                              <button
                                type="button"
                                onClick={() => setShowCallbackHelp((prev) => !prev)}
                                className="w-full flex items-center gap-1.5 py-0.5 text-left text-xs text-ink-wash dark:text-ink-paper-light/75 hover:text-ink-deep dark:hover:text-ink-paper-light transition-colors duration-150"
                              >
                                <ChevronRight
                                  className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
                                    showCallbackHelp ? 'rotate-90' : ''
                                  }`}
                                />
                                <span>Google 登入回呼網址（第一次設定用）</span>
                              </button>

                              {showCallbackHelp && (
                                <div className="mt-2 space-y-1.5">
                                  <div className="flex items-center gap-1.5">
                                    <code className="flex-1 min-w-0 truncate px-2.5 py-1.5 rounded-lg bg-xuan-elevated dark:bg-night-slate border border-ink-deep/15 dark:border-ink-paper-light/15 text-[11px] font-mono text-ink-deep dark:text-ink-paper-light select-all">
                                      {supabaseCallbackUrl}
                                    </code>
                                    <button
                                      type="button"
                                      onClick={() => void handleCopyCallbackUrl()}
                                      className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-ink-deep dark:bg-bamboo-mid text-xuan-elevated dark:text-night-ink text-xs font-medium hover:opacity-90 transition-opacity duration-150 tactile-press"
                                    >
                                      {copiedCallbackUrl ? (
                                        <>
                                          <Check className="w-3.5 h-3.5" />
                                          <span>已複製</span>
                                        </>
                                      ) : (
                                        <>
                                          <Copy className="w-3.5 h-3.5" />
                                          <span>複製</span>
                                        </>
                                      )}
                                    </button>
                                  </div>
                                  <p className="text-[11px] text-ink-mist leading-relaxed">
                                    將此網址新增至 Google Cloud Console 的「已授權重新導向 URI」，並在 Supabase → Authentication → Providers → Google 啟用即可。
                                  </p>
                                </div>
                              )}
                            </div>
                          )}
                        </>
                      )}
                    </div>

                    {/* Collaborator Account Section */}
                    {cloud.user ? (
                      <div className="space-y-3">
                        <div className="rounded-xl bg-xuan-warm/60 dark:bg-night-elevated/75 border border-ink-deep/10 dark:border-ink-paper-light/10 p-4 space-y-3">
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              {cloud.user.avatarUrl ? (
                                <img
                                  src={cloud.user.avatarUrl}
                                  alt={cloud.user.displayName}
                                  referrerPolicy="no-referrer"
                                  className="w-10 h-10 rounded-full object-cover border border-ink-deep/15 dark:border-ink-paper-light/20 shrink-0 bg-xuan-elevated"
                                />
                              ) : (
                                <span
                                  className={`inline-flex items-center justify-center w-10 h-10 rounded-[4px] font-kaiti text-lg shrink-0 ${getSealBadgeClass(
                                    cloud.user.accentToken,
                                  )}`}
                                >
                                  {cloud.user.sealChar}
                                </span>
                              )}
                              <div className="min-w-0">
                                <p className="font-kaiti text-base font-semibold text-ink-deep dark:text-ink-paper-light truncate">
                                  {cloud.user.displayName}
                                </p>
                                <p className="text-xs font-mono text-ink-wash dark:text-ink-mist truncate">
                                  {cloud.user.email}
                                </p>
                              </div>
                            </div>

                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-pine-jade dark:text-highlight-celadon shrink-0">
                              {cloud.connected ? (
                                <Wifi className="w-3.5 h-3.5" />
                              ) : (
                                <WifiOff className="w-3.5 h-3.5 text-ink-mist" />
                              )}
                              <span>{cloud.onlinePeerCount} 人在線</span>
                            </span>
                          </div>

                          {authSuccess && (
                            <p
                              role="status"
                              className="text-xs text-pine-jade dark:text-highlight-celadon bg-pine-jade/10 border border-pine-jade/25 rounded-lg px-3 py-2"
                            >
                              {authSuccess}
                            </p>
                          )}

                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={onTriggerCloudSync}
                              disabled={isSyncing}
                              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-2 rounded-xl bg-ink-deep dark:bg-bamboo-mid text-xuan-paper dark:text-night-ink text-xs sm:text-sm font-medium hover:opacity-90 disabled:opacity-55 transition-opacity duration-150 tactile-press"
                            >
                              <RefreshCw className="w-4 h-4" />
                              <span>{isSyncing ? '同步中⋯' : '立即同步'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => void handleLogoutClick()}
                              disabled={authLoading || uploadingCollab}
                              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-2 rounded-xl border border-ink-deep/15 dark:border-ink-paper-light/15 text-ink-wash dark:text-ink-paper-light/80 hover:bg-xuan-elevated dark:hover:bg-night-slate text-xs sm:text-sm font-medium transition-colors duration-150 tactile-press"
                            >
                              <LogOut className="w-4 h-4" />
                              <span>登出</span>
                            </button>
                          </div>
                        </div>

                        {/* Upload Personal / Google Drive Notes Straight Into Co-Editing */}
                        {onUploadToCollab && (
                          <div
                            data-collab-upload-panel="true"
                            className="rounded-xl bg-xuan-warm/55 dark:bg-night-elevated/70 border border-mineral-cyan/25 dark:border-mineral-cyan-soft/25 p-4 space-y-3"
                          >
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-ink-deep dark:text-ink-paper-light">
                                <CloudUpload className="w-4 h-4 text-mineral-cyan dark:text-mineral-cyan-soft shrink-0" />
                                <span>上傳個人／雲端筆記至共編</span>
                              </span>
                              <span
                                data-unsynced-count-badge="true"
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                                  unsyncedGroups.length > 0
                                    ? 'bg-gold-radiant/15 text-gold-deep dark:text-gold-glow border-gold-radiant/40'
                                    : 'bg-pine-jade/15 text-pine-jade dark:text-highlight-celadon border-pine-jade/30'
                                }`}
                              >
                                {unsyncedGroups.length > 0
                                  ? `${unsyncedGroups.length} 個尚未上傳`
                                  : '全部已共編'}
                              </span>
                            </div>

                            <div className="flex flex-col sm:flex-row gap-2">
                              <button
                                type="button"
                                data-upload-unsynced-collab="true"
                                disabled={uploadingCollab || nonEmptyGroups.length === 0}
                                onClick={() => void handleUploadToCollab()}
                                className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-2 rounded-xl bg-mineral-cyan text-xuan-elevated text-xs font-semibold hover:opacity-90 disabled:opacity-45 transition-opacity duration-150 tactile-press"
                              >
                                <CloudUpload className="w-3.5 h-3.5 shrink-0" />
                                <span>
                                  {uploadingCollab && !uploadingRoomId
                                    ? '上傳中⋯'
                                    : unsyncedGroups.length > 0
                                      ? `一鍵上傳未同步群組 (${unsyncedGroups.length})`
                                      : `全部重新同步至共編 (${nonEmptyGroups.length})`}
                                </span>
                              </button>

                              {drive.connected && (
                                <button
                                  type="button"
                                  data-upload-drive-to-collab="true"
                                  disabled={uploadingCollab}
                                  onClick={() => void handleUploadToCollab({ fromGoogleDrive: true })}
                                  className="shrink-0 inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-2 rounded-xl border border-mineral-cyan/35 bg-xuan-elevated dark:bg-night-slate text-mineral-cyan dark:text-mineral-cyan-soft text-xs font-medium hover:bg-mineral-cyan/10 disabled:opacity-45 transition-colors duration-150 tactile-press"
                                >
                                  <HardDrive className="w-3.5 h-3.5 shrink-0" />
                                  <span>從 Google 雲端匯入上傳</span>
                                </button>
                              )}
                            </div>

                            {nonEmptyGroups.length > 0 && (
                              <div className="max-h-44 overflow-y-auto nodes-custom-scroll space-y-1.5 pr-0.5">
                                {nonEmptyGroups.map((g) => {
                                  const isSynced = g.syncOrigin === remoteOrigin;
                                  const isThisUploading = uploadingCollab && uploadingRoomId === g.id;
                                  const originLabel = isSynced
                                    ? '已共編'
                                    : g.syncOrigin === 'drive'
                                      ? '雲端 · 未上傳'
                                      : '本機 · 未上傳';
                                  return (
                                    <div
                                      key={g.id}
                                      data-upload-room-row={g.id}
                                      data-room-sync-origin={g.syncOrigin ?? 'local'}
                                      className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-xuan-elevated/90 dark:bg-night-slate/90 border border-ink-deep/10 dark:border-ink-paper-light/10"
                                    >
                                      <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-1.5 min-w-0">
                                          <span className="text-xs font-semibold text-ink-deep dark:text-ink-paper-light truncate">
                                            {g.name}
                                          </span>
                                          <span
                                            className={`shrink-0 px-1.5 py-0.5 rounded-full text-[10px] font-medium border ${
                                              isSynced
                                                ? 'bg-pine-jade/10 text-pine-jade dark:text-highlight-celadon border-pine-jade/25'
                                                : 'bg-gold-radiant/15 text-gold-deep dark:text-gold-glow border-gold-radiant/35'
                                            }`}
                                          >
                                            {originLabel}
                                          </span>
                                        </div>
                                        <p className="text-[11px] font-mono text-ink-wash dark:text-ink-mist truncate mt-0.5">
                                          #{g.code} · {g.subjects.length} 個科目
                                        </p>
                                      </div>

                                      <button
                                        type="button"
                                        data-upload-room-btn={g.id}
                                        disabled={uploadingCollab}
                                        onClick={() => void handleUploadToCollab({ groupIds: [g.id] })}
                                        className={`shrink-0 inline-flex items-center gap-1 min-h-[30px] px-2.5 py-1 rounded-lg text-[11px] font-medium disabled:opacity-45 transition-colors duration-150 tactile-press ${
                                          isSynced
                                            ? 'border border-ink-deep/15 dark:border-ink-paper-light/15 text-ink-wash dark:text-ink-paper-light/80 hover:bg-xuan-warm dark:hover:bg-night-elevated'
                                            : 'bg-ink-deep dark:bg-gold-radiant text-xuan-elevated dark:text-night-ink hover:opacity-90'
                                        }`}
                                      >
                                        <CloudUpload className="w-3 h-3 shrink-0" />
                                        <span>
                                          {isThisUploading
                                            ? '上傳中⋯'
                                            : isSynced
                                              ? '覆蓋同步'
                                              : '上傳共編'}
                                        </span>
                                      </button>
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            {uploadProgress && (
                              <p
                                role="status"
                                data-collab-upload-progress="true"
                                className="text-xs text-mineral-cyan dark:text-mineral-cyan-soft bg-mineral-cyan/10 border border-mineral-cyan/25 rounded-lg px-3 py-2 leading-relaxed"
                              >
                                {uploadProgress}
                              </p>
                            )}
                            {uploadSuccess && (
                              <p
                                role="status"
                                data-collab-upload-status="success"
                                className="text-xs text-pine-jade dark:text-highlight-celadon bg-pine-jade/10 border border-pine-jade/25 rounded-lg px-3 py-2 leading-relaxed"
                              >
                                {uploadSuccess}
                              </p>
                            )}
                            {uploadError && (
                              <p
                                role="alert"
                                data-collab-upload-status="error"
                                className="text-xs text-cinnabar dark:text-cinnabar-soft bg-cinnabar/10 border border-cinnabar/25 rounded-lg px-3 py-2 leading-relaxed"
                              >
                                {uploadError}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {nonEmptyGroups.length > 0 && (
                          <div
                            data-prelogin-preserve-hint="true"
                            className="flex items-start gap-2 rounded-xl bg-mineral-cyan/10 border border-mineral-cyan/25 px-3 py-2.5 text-xs text-ink-deep dark:text-ink-paper-light leading-relaxed"
                          >
                            <CloudUpload className="w-4 h-4 text-mineral-cyan dark:text-mineral-cyan-soft shrink-0 mt-0.5" />
                            <span>
                              您目前有 <strong>{nonEmptyGroups.length}</strong> 個個人／雲端群組筆記；登入共編後不會遺失，並可於此直接一鍵上傳至 Supabase 共編。
                            </span>
                          </div>
                        )}

                        {/* Primary One-Click Google Sign-In for Supabase Co-Editing */}
                        <div className="space-y-2">
                          <button
                            type="button"
                            data-supabase-google-login="true"
                            disabled={authLoading}
                            onClick={() => void handleGoogleSupabaseLogin()}
                            className="w-full inline-flex items-center justify-center gap-2.5 min-h-[46px] px-4 py-2.5 rounded-xl bg-xuan-elevated text-ink-deep border border-ink-deep/15 shadow-xuan-whisper text-sm font-semibold hover:opacity-95 disabled:opacity-55 transition-opacity duration-150 tactile-press"
                          >
                            <GoogleBrandMark />
                            <span>
                              {authLoading ? '連線 Google 登入中⋯' : '使用 Google 一鍵登入共編'}
                            </span>
                          </button>

                          <label className="flex items-center gap-2 px-1 text-xs text-ink-wash dark:text-ink-paper-light/75 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={includeDriveWithSupabase}
                              onChange={(e) => setIncludeDriveWithSupabase(e.target.checked)}
                              className="w-3.5 h-3.5 rounded accent-mineral-cyan"
                            />
                            <span>同時連結 Google 雲端硬碟備份（一次登入兩邊同步）</span>
                          </label>
                        </div>

                        {authSuccess && (
                          <p
                            role="status"
                            className="text-xs text-pine-jade dark:text-highlight-celadon bg-pine-jade/10 border border-pine-jade/25 rounded-lg px-3 py-2 leading-relaxed"
                          >
                            {authSuccess}
                          </p>
                        )}

                        {authError && (
                          <p
                            role="alert"
                            className="text-xs text-cinnabar dark:text-cinnabar-soft bg-cinnabar/10 border border-cinnabar/25 rounded-lg px-3 py-2 leading-relaxed"
                          >
                            {authError}
                          </p>
                        )}

                        {/* Optional Collapsible Email/Password Fallback */}
                        <div className="pt-1 border-t border-ink-deep/10 dark:border-ink-paper-light/10">
                          <button
                            type="button"
                            onClick={() => {
                              setShowEmailAuthForm((prev) => !prev);
                              setAuthError(null);
                            }}
                            className="w-full flex items-center justify-center gap-1.5 py-1 text-xs text-ink-wash dark:text-ink-mist hover:text-ink-deep dark:hover:text-ink-paper-light transition-colors duration-150"
                          >
                            <ChevronRight
                              className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
                                showEmailAuthForm ? 'rotate-90' : ''
                              }`}
                            />
                            <span>改用電子信箱與密碼登入／註冊</span>
                          </button>

                          {showEmailAuthForm && (
                            <form
                              onSubmit={(e) => void handleAuthSubmit(e)}
                              className="mt-2.5 space-y-2.5"
                            >
                              <div className="grid grid-cols-2 gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAuthMode('login');
                                    setAuthError(null);
                                  }}
                                  className={`inline-flex items-center justify-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl text-xs sm:text-sm font-medium border transition-colors duration-150 ${
                                    authMode === 'login'
                                      ? 'bg-ink-deep text-xuan-elevated border-ink-deep dark:bg-bamboo-mid dark:text-night-ink dark:border-bamboo-mid'
                                      : 'bg-xuan-paper dark:bg-night-ink text-ink-wash dark:text-ink-paper-light/75 border-ink-deep/15 dark:border-ink-paper-light/15'
                                  }`}
                                >
                                  <LogIn className="w-3.5 h-3.5" />
                                  <span>登入帳號</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setAuthMode('register');
                                    setAuthError(null);
                                  }}
                                  className={`inline-flex items-center justify-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl text-xs sm:text-sm font-medium border transition-colors duration-150 ${
                                    authMode === 'register'
                                      ? 'bg-ink-deep text-xuan-elevated border-ink-deep dark:bg-bamboo-mid dark:text-night-ink dark:border-bamboo-mid'
                                      : 'bg-xuan-paper dark:bg-night-ink text-ink-wash dark:text-ink-paper-light/75 border-ink-deep/15 dark:border-ink-paper-light/15'
                                  }`}
                                >
                                  <UserPlus className="w-3.5 h-3.5" />
                                  <span>註冊帳號</span>
                                </button>
                              </div>

                              {authMode === 'register' && (
                                <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2">
                                  <input
                                    id="auth-display-name"
                                    type="text"
                                    value={displayName}
                                    onChange={(e) => setDisplayName(e.target.value)}
                                    placeholder="稱號（例：林墨涵）"
                                    maxLength={20}
                                    className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-xuan-paper dark:bg-night-ink text-sm font-kaiti text-ink-deep dark:text-ink-paper-light placeholder:text-ink-mist border border-ink-deep/15 dark:border-ink-paper-light/15 focus:border-gold-radiant focus:outline-none"
                                  />
                                  <div className="flex items-center gap-1">
                                    {SEAL_PRESETS.map((preset) => (
                                      <button
                                        key={preset}
                                        type="button"
                                        onClick={() => setSealChar(preset)}
                                        className={`w-9 h-10 rounded-xl font-kaiti text-sm border transition-colors duration-150 ${
                                          sealChar === preset
                                            ? 'bg-cinnabar/15 border-cinnabar/50 text-cinnabar dark:text-cinnabar-soft font-semibold'
                                            : 'bg-xuan-paper dark:bg-night-ink border-ink-deep/10 dark:border-ink-paper-light/15 text-ink-wash dark:text-ink-paper-light/70'
                                        }`}
                                      >
                                        {preset}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              )}

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <input
                                  id="auth-email"
                                  type="email"
                                  required
                                  autoComplete="email"
                                  value={email}
                                  onChange={(e) => setEmail(e.target.value)}
                                  placeholder="電子信箱"
                                  className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-xuan-paper dark:bg-night-ink text-sm text-ink-deep dark:text-ink-paper-light placeholder:text-ink-mist border border-ink-deep/15 dark:border-ink-paper-light/15 focus:border-gold-radiant focus:outline-none"
                                />
                                <input
                                  id="auth-password"
                                  type="password"
                                  required
                                  minLength={6}
                                  autoComplete={
                                    authMode === 'register' ? 'new-password' : 'current-password'
                                  }
                                  value={password}
                                  onChange={(e) => setPassword(e.target.value)}
                                  placeholder="密碼（至少 6 碼）"
                                  className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-xuan-paper dark:bg-night-ink text-sm text-ink-deep dark:text-ink-paper-light placeholder:text-ink-mist border border-ink-deep/15 dark:border-ink-paper-light/15 focus:border-gold-radiant focus:outline-none"
                                />
                              </div>

                              <button
                                type="submit"
                                disabled={authLoading}
                                className="w-full inline-flex items-center justify-center gap-2 min-h-[40px] px-4 py-2 rounded-xl bg-ink-deep dark:bg-gold-radiant text-xuan-elevated dark:text-night-ink text-sm font-medium hover:opacity-90 disabled:opacity-55 transition-opacity duration-150 tactile-press"
                              >
                                {authMode === 'register' ? (
                                  <UserPlus className="w-4 h-4" />
                                ) : (
                                  <LogIn className="w-4 h-4" />
                                )}
                                <span>
                                  {authLoading
                                    ? '驗證中⋯'
                                    : authMode === 'register'
                                      ? '註冊並開啟共編'
                                      : '登入並同步共編'}
                                </span>
                              </button>
                            </form>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* ========================================================= */}
                {/* TAB 3: AI 設定 (Single Provider-Agnostic AI API Window)   */}
                {/* ========================================================= */}
                {activeTab === 'ai' && (
                  <form onSubmit={handleSaveAiSettings} className="space-y-3.5">
                    <div className="rounded-xl bg-xuan-warm/55 dark:bg-night-elevated/70 border border-gold-radiant/30 p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-ink-deep dark:text-ink-paper-light">
                          <Sparkles className="w-4 h-4 text-gold-deep dark:text-gold-radiant" />
                          <span>自訂 AI API 串接</span>
                        </span>
                        <span
                          className={`text-[11px] font-medium ${
                            aiReady
                              ? 'text-pine-jade dark:text-highlight-celadon'
                              : 'text-ink-mist'
                          }`}
                        >
                          {aiReady ? '已設定' : '尚未設定'}
                        </span>
                      </div>

                      <div className="space-y-1">
                        <label
                          htmlFor="cfg-ai-key"
                          className="block text-xs font-medium text-ink-deep dark:text-ink-paper-light/90"
                        >
                          API Key
                        </label>
                        <div className="relative">
                          <KeyRound className="w-3.5 h-3.5 text-ink-mist absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            id="cfg-ai-key"
                            type={showAiKey ? 'text' : 'password'}
                            value={aiKeyDraft}
                            onChange={(e) => setAiKeyDraft(e.target.value)}
                            placeholder="填入任意 AI API Key（OpenAI / Gemini / Claude / OpenRouter⋯）"
                            className="w-full min-h-[40px] pl-8 pr-10 py-1.5 rounded-xl bg-xuan-elevated dark:bg-night-slate text-xs font-mono text-ink-deep dark:text-ink-paper-light placeholder:text-ink-mist border border-ink-deep/15 dark:border-ink-paper-light/15 focus:border-gold-radiant focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setShowAiKey((prev) => !prev)}
                            aria-label={showAiKey ? '隱藏 API Key' : '顯示 API Key'}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-mist hover:text-ink-deep dark:hover:text-ink-paper-light p-1"
                          >
                            {showAiKey ? (
                              <EyeOff className="w-3.5 h-3.5" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <label
                          htmlFor="cfg-ai-base-url"
                          className="block text-xs font-medium text-ink-deep dark:text-ink-paper-light/90"
                        >
                          API 網址（選填，留空依 Key 自動判斷）
                        </label>
                        <div className="relative">
                          <Link2 className="w-3.5 h-3.5 text-ink-mist absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            id="cfg-ai-base-url"
                            type="url"
                            value={aiBaseUrlDraft}
                            onChange={(e) => setAiBaseUrlDraft(e.target.value)}
                            placeholder="例：https://api.openai.com/v1 或自訂相容端點"
                            className="w-full min-h-[40px] pl-8 pr-3 py-1.5 rounded-xl bg-xuan-elevated dark:bg-night-slate text-xs font-mono text-ink-deep dark:text-ink-paper-light placeholder:text-ink-mist border border-ink-deep/15 dark:border-ink-paper-light/15 focus:border-gold-radiant focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="space-y-1">
                        <label
                          htmlFor="cfg-ai-model"
                          className="block text-xs font-medium text-ink-deep dark:text-ink-paper-light/90"
                        >
                          模型名稱（選填）
                        </label>
                        <input
                          id="cfg-ai-model"
                          type="text"
                          value={aiModelDraft}
                          onChange={(e) => setAiModelDraft(e.target.value)}
                          placeholder="留空用預設模型（例：gpt-4o-mini / gemini-2.5-flash / claude-sonnet-4-20250514）"
                          className="w-full min-h-[40px] px-3 py-1.5 rounded-xl bg-xuan-elevated dark:bg-night-slate text-xs font-mono text-ink-deep dark:text-ink-paper-light placeholder:text-ink-mist border border-ink-deep/15 dark:border-ink-paper-light/15 focus:border-gold-radiant focus:outline-none"
                        />
                      </div>

                      <p className="text-[11px] text-ink-mist leading-relaxed">
                        支援 OpenAI、Gemini、Claude、OpenRouter、DeepSeek 或任意 OpenAI 相容介面；金鑰僅保存在您的瀏覽器本機。
                      </p>
                    </div>

                    <button
                      type="submit"
                      className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-ink-deep dark:bg-gold-radiant text-xuan-elevated dark:text-night-ink text-sm font-medium hover:opacity-90 transition-opacity duration-150 tactile-press"
                    >
                      {aiSaved ? (
                        <>
                          <Check className="w-4 h-4" />
                          <span>已儲存 AI 設定</span>
                        </>
                      ) : (
                        <span>儲存 AI 設定</span>
                      )}
                    </button>
                  </form>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};

export default CloudSyncWidget;
