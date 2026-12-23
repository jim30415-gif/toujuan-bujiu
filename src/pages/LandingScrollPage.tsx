import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowRight, BookOpen, Pause, Play, Plus, RefreshCw, X } from 'lucide-react';
import CloudSyncWidget, { type CloudSyncWidgetProps } from '../components/CloudSyncWidget';
import { NodesLogoMark } from '../components/NodesIcons';
import UserGuideModal, { type GuideTabKey } from '../components/UserGuideModal';
import { GROUP_THEME_COLORS } from '../data/mockData';
import type { JoinGroupResult } from '../hooks/useRealtimeSync';
import type {
  AuthActionResult,
  CloudConfigPatch,
  CloudSyncState,
  RoomIconKey,
  StudyGroup,
} from '../types';

export interface LandingScrollPageProps {
  readonly groups: readonly StudyGroup[];
  readonly cloud: CloudSyncState;
  readonly darkMode: boolean;
  readonly isPortalActive?: boolean;
  readonly onAddEmptySlip?: () => string;
  readonly onCreateGroupOnSlip?: (slipId: string, name: string, sealText: string) => StudyGroup;
  readonly onCreateGroupDirect: (
    name: string,
    options?: {
      readonly code?: string;
      readonly themeColor?: string;
      readonly iconKey?: RoomIconKey;
    },
  ) => StudyGroup;
  readonly onDeleteGroup: (groupId: string) => void;
  readonly onJoinGroupByCode: (slipId: string, code: string) => JoinGroupResult;
  readonly onEnterGroup: (group: StudyGroup, clientX: number, clientY: number) => void;
  readonly onToggleCloud: () => void;
  readonly onTriggerCloudSync: () => void;
  readonly onToggleDemoCollab: () => void;
  readonly onExportBackup: () => void;
  readonly onToggleDarkMode: () => void;
  readonly onAuthRegister?: (
    email: string,
    password: string,
    displayName: string,
    sealChar: string,
  ) => Promise<AuthActionResult>;
  readonly onAuthLogin?: (email: string, password: string) => Promise<AuthActionResult>;
  readonly onAuthGoogleLogin?: CloudSyncWidgetProps['onAuthGoogleLogin'];
  readonly onAuthLogout?: () => Promise<void>;
  readonly onSaveCloudConfig?: (patch: CloudConfigPatch) => void;
  readonly onTestSupabase?: CloudSyncWidgetProps['onTestSupabase'];
  readonly onBindLocalFolder?: CloudSyncWidgetProps['onBindLocalFolder'];
  readonly onReconnectSavedLocalFolder?: CloudSyncWidgetProps['onReconnectSavedLocalFolder'];
  readonly onBindGoogleDriveOAuth?: CloudSyncWidgetProps['onBindGoogleDriveOAuth'];
  readonly onBindGoogleDriveToken?: CloudSyncWidgetProps['onBindGoogleDriveToken'];
  readonly onUnbindDrive?: CloudSyncWidgetProps['onUnbindDrive'];
  readonly onSaveNowToDrive?: CloudSyncWidgetProps['onSaveNowToDrive'];
  readonly onReloadFromDrive?: CloudSyncWidgetProps['onReloadFromDrive'];
  readonly onUploadToCollab?: CloudSyncWidgetProps['onUploadToCollab'];
  readonly onActiveGroupRemapped?: CloudSyncWidgetProps['onActiveGroupRemapped'];
}

const HIDDEN_RECENT_STORAGE_KEY = 'nodes_hidden_recent_rooms_v1';
const LAST_VISITED_STORAGE_KEY = 'nodes_room_last_visited_v1';
const CYCLE_DURATION = 16000;
const LOBBY_PREFIXES = ['NDS', 'MAP', 'UXB', 'DEV', 'MTG'] as const;

function generateNodesRoomCode(): string {
  const prefix = LOBBY_PREFIXES[Math.floor(Math.random() * LOBBY_PREFIXES.length)];
  const num = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${num}`;
}

function loadHiddenRecentIds(): readonly string[] {
  try {
    const raw = window.localStorage.getItem(HIDDEN_RECENT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

function saveHiddenRecentIds(ids: readonly string[]): void {
  try {
    window.localStorage.setItem(HIDDEN_RECENT_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage restrictions
  }
}

function loadLastVisitedMap(): Record<string, number> {
  try {
    const raw = window.localStorage.getItem(LAST_VISITED_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function saveLastVisitedMap(map: Record<string, number>): void {
  try {
    window.localStorage.setItem(LAST_VISITED_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage restrictions
  }
}

function formatRelativeTime(timestamp: number): string {
  const diffMs = Math.max(0, Date.now() - timestamp);
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return '剛剛';
  if (diffMin < 60) return `${diffMin} 分鐘前`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} 小時前`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay === 1) return '昨天';
  if (diffDay < 7) return `${diffDay} 天前`;
  return '上週';
}

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

function easeInOutQuad(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

const DEFAULT_DOT_COLORS = ['#5E8E78', '#5C81A8', '#C67B5D', '#7C72A8', '#D6A848'] as const;

export const LandingScrollPage: React.FC<LandingScrollPageProps> = ({
  groups,
  cloud,
  darkMode,
  onCreateGroupDirect,
  onJoinGroupByCode,
  onEnterGroup,
  onToggleCloud,
  onTriggerCloudSync,
  onToggleDemoCollab,
  onExportBackup,
  onToggleDarkMode,
  onAuthRegister,
  onAuthLogin,
  onAuthGoogleLogin,
  onAuthLogout,
  onSaveCloudConfig,
  onTestSupabase,
  onBindLocalFolder,
  onReconnectSavedLocalFolder,
  onBindGoogleDriveOAuth,
  onBindGoogleDriveToken,
  onUnbindDrive,
  onSaveNowToDrive,
  onReloadFromDrive,
  onUploadToCollab,
  onActiveGroupRemapped,
}) => {
  const reduceMotion = useReducedMotion();

  // Room input & recent dropdown state
  const [roomCode, setRoomCode] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [joiningRoom, setJoiningRoom] = useState(false);
  const [hiddenRecentIds, setHiddenRecentIds] = useState<readonly string[]>(loadHiddenRecentIds);
  const [lastVisitedMap, setLastVisitedMap] = useState<Record<string, number>>(loadLastVisitedMap);

  // Create new group modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [generatedCode, setGeneratedCode] = useState(generateNodesRoomCode);
  const [selectedColor, setSelectedColor] = useState<string>(GROUP_THEME_COLORS[0].hex);

  // User guide modal state
  const [guideOpen, setGuideOpen] = useState(false);
  const [guideTab, setGuideTab] = useState<GuideTabKey>('cloud');

  // Background demo stage zoom & play/pause state
  const [bgZoom, setBgZoom] = useState(100);
  const [isPlaying, setIsPlaying] = useState(!reduceMotion);
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;

  // Lightweight toast state
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const roomInputAreaRef = useRef<HTMLDivElement>(null);
  const roomInputRef = useRef<HTMLInputElement>(null);
  const createNameInputRef = useRef<HTMLInputElement>(null);
  const latestGroupsRef = useRef(groups);
  latestGroupsRef.current = groups;

  // Background 16-second demo stage refs (direct imperative updates for zero React re-render cost)
  const sceneContentRef = useRef<HTMLDivElement>(null);
  const edgeRefs = useRef<Record<string, SVGPathElement | null>>({});
  const nodeRefs = useRef<Record<string, HTMLElement | SVGElement | null>>({});
  const miniMapRefs = useRef<Record<string, SVGElement | null>>({});
  const cursorRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const insightTextRef = useRef<HTMLSpanElement>(null);
  const insightCaretRef = useRef<HTMLSpanElement>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
      toastTimerRef.current = null;
    }, 2400);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Build visible recent rooms list from real workspace groups (excluding legacy empty slips & locally hidden rows)
  const visibleRecentRooms = useMemo(() => {
    const hiddenSet = new Set(hiddenRecentIds);
    return groups
      .filter((g) => !g.isEmpty && !hiddenSet.has(g.id))
      .map((g, idx) => ({
        group: g,
        color: g.themeColor || DEFAULT_DOT_COLORS[idx % DEFAULT_DOT_COLORS.length],
        lastTime: lastVisitedMap[g.id] ?? g.createdAt,
      }))
      .sort((a, b) => b.lastTime - a.lastTime);
  }, [groups, hiddenRecentIds, lastVisitedMap]);

  const filteredRooms = useMemo(() => {
    const q = roomCode.trim().replace(/^#/, '').toLowerCase();
    if (!q) return visibleRecentRooms;
    return visibleRecentRooms.filter(
      (item) =>
        item.group.code.toLowerCase().includes(q) ||
        item.group.name.toLowerCase().includes(q),
    );
  }, [visibleRecentRooms, roomCode]);

  const markGroupVisited = useCallback((groupId: string) => {
    setHiddenRecentIds((prev) => {
      if (!prev.includes(groupId)) return prev;
      const next = prev.filter((id) => id !== groupId);
      saveHiddenRecentIds(next);
      return next;
    });
    setLastVisitedMap((prev) => {
      const next = { ...prev, [groupId]: Date.now() };
      saveLastVisitedMap(next);
      return next;
    });
  }, []);

  const handleHideRecentRow = useCallback(
    (groupId: string, event: React.MouseEvent) => {
      event.stopPropagation();
      setHiddenRecentIds((prev) => {
        if (prev.includes(groupId)) return prev;
        const next = [...prev, groupId];
        saveHiddenRecentIds(next);
        return next;
      });
      setActiveIndex(-1);
      showToast('已從近期紀錄移除（房間資料仍保留）');
    },
    [showToast],
  );

  const handleClearRecentHistory = useCallback(
    (event: React.MouseEvent) => {
      event.stopPropagation();
      const allRealIds = groups.filter((g) => !g.isEmpty).map((g) => g.id);
      setHiddenRecentIds(allRealIds);
      saveHiddenRecentIds(allRealIds);
      setActiveIndex(-1);
      showToast('已清除近期紀錄（未刪除任何雲端群組）');
    },
    [groups, showToast],
  );

  const enterExistingGroup = useCallback(
    (group: StudyGroup) => {
      markGroupVisited(group.id);
      setDropdownOpen(false);
      setActiveIndex(-1);
      onEnterGroup(group, window.innerWidth * 0.5, window.innerHeight * 0.5);
    },
    [markGroupVisited, onEnterGroup],
  );

  const handleEnterRoomByCode = useCallback(
    async (rawCode: string) => {
      const cleaned = rawCode.trim().replace(/^#/, '').toUpperCase();
      if (!cleaned || joiningRoom) return;

      // Direct match among existing real groups (even if hidden from recent list)
      const directMatch = latestGroupsRef.current.find(
        (g) => !g.isEmpty && g.code.toUpperCase() === cleaned,
      );
      if (directMatch) {
        enterExistingGroup(directMatch);
        return;
      }

      setJoiningRoom(true);
      try {
        const result = onJoinGroupByCode(`grp-${Date.now()}`, cleaned);
        const resolved = result.pending ? await result.pending : result;
        if (!resolved.ok) {
          showToast(resolved.error || `找不到房間碼 ${cleaned}`);
          return;
        }
        const targetId = resolved.groupId;
        window.setTimeout(() => {
          const found =
            latestGroupsRef.current.find((g) => g.id === targetId) ||
            latestGroupsRef.current.find((g) => !g.isEmpty && g.code.toUpperCase() === cleaned);
          if (found) {
            enterExistingGroup(found);
          }
        }, 20);
      } finally {
        setJoiningRoom(false);
      }
    },
    [joiningRoom, enterExistingGroup, onJoinGroupByCode, showToast],
  );

  const handleOpenCreateModal = useCallback(() => {
    setNewGroupName('');
    setGeneratedCode(generateNodesRoomCode());
    setSelectedColor(GROUP_THEME_COLORS[0].hex);
    setCreateOpen(true);
    setDropdownOpen(false);
    window.setTimeout(() => createNameInputRef.current?.focus(), 80);
  }, []);

  const handleCreateSubmit = useCallback(
    (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const trimmed = newGroupName.trim();
      if (!trimmed) return;
      const created = onCreateGroupDirect(trimmed, {
        code: generatedCode.trim().toUpperCase(),
        themeColor: selectedColor,
        iconKey: 'nodes',
      });
      setCreateOpen(false);
      enterExistingGroup(created);
    },
    [newGroupName, generatedCode, selectedColor, onCreateGroupDirect, enterExistingGroup],
  );

  // Close dropdown on outside click
  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        roomInputAreaRef.current &&
        !roomInputAreaRef.current.contains(event.target as Node)
      ) {
        setDropdownOpen(false);
        setActiveIndex(-1);
      }
    };
    document.addEventListener('click', handleOutsideClick);
    return () => document.removeEventListener('click', handleOutsideClick);
  }, []);

  // Close create modal on Escape
  useEffect(() => {
    if (!createOpen) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCreateOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [createOpen]);

  // 16-second looping background collaborative mind-map playback engine
  useEffect(() => {
    const edgeKeys = [
      'rootResearch',
      'rootDesign',
      'rootFeature',
      'rootTech',
      'researchInsight',
      'researchDiamond',
      'featureCollab',
      'featureCanvas',
      'designFlow',
      'techSync',
      'crossLink',
    ];

    // Measure SVG path lengths once
    for (const key of edgeKeys) {
      const path = edgeRefs.current[key];
      if (!path) continue;
      const len = path.getTotalLength();
      path.dataset.len = String(len);
      if (key === 'researchDiamond') {
        path.style.strokeDasharray = '4 4';
        path.style.opacity = '0';
      } else if (key === 'crossLink') {
        path.style.strokeDasharray = '5 5';
        path.style.opacity = '0';
      } else {
        path.style.strokeDasharray = `${len}`;
        path.style.strokeDashoffset = `${len}`;
      }
    }

    const setEdgeProgress = (key: string, p: number) => {
      const path = edgeRefs.current[key];
      if (!path) return;
      const clamped = Math.max(0, Math.min(1, p));
      if (key === 'researchDiamond' || key === 'crossLink') {
        path.style.opacity = `${clamped}`;
      } else {
        const len = parseFloat(path.dataset.len || '200');
        path.style.strokeDashoffset = `${len * (1 - clamped)}`;
      }
    };

    const setCursor = (key: string, x: number, y: number, visible: boolean) => {
      const el = cursorRefs.current[key];
      if (!el) return;
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      el.classList.toggle('visible', visible);
    };

    const setMiniOpacity = (key: string, val: string) => {
      const el = miniMapRefs.current[key];
      if (el) el.style.opacity = val;
    };

    const resetScene = () => {
      Object.entries(nodeRefs.current).forEach(([k, el]) => {
        if (!el) return;
        if (k === 'crossDiamond') {
          el.style.opacity = '0';
        } else {
          el.classList.remove('visible', 'selected');
        }
      });
      Object.values(miniMapRefs.current).forEach((el) => {
        if (el) el.style.opacity = '0';
      });
      edgeKeys.forEach((k) => setEdgeProgress(k, 0));
      Object.values(cursorRefs.current).forEach((el) => el?.classList.remove('visible'));
      if (insightTextRef.current) insightTextRef.current.textContent = '';
      if (insightCaretRef.current) insightCaretRef.current.classList.add('hidden');
      const canvasNode = nodeRefs.current.canvas;
      if (canvasNode) {
        canvasNode.style.left = '1126px';
        canvasNode.style.top = '276px';
      }
      edgeRefs.current.featureCanvas?.setAttribute(
        'd',
        'M 1002 220 C 1044 220, 1054 276, 1094 276',
      );
      if (sceneContentRef.current) sceneContentRef.current.style.opacity = '1';
    };

    const updateScene = (t: number) => {
      if (t < 120) resetScene();

      // Stage 1: 0s..2.4s Root node + 4 primary curved branches
      if (t >= 120) {
        nodeRefs.current.root?.classList.add('visible');
        setMiniOpacity('root', '1');
      }
      const pBranches = easeOutCubic((t - 500) / 1400);
      setEdgeProgress('rootResearch', pBranches);
      setEdgeProgress('rootDesign', pBranches);
      setEdgeProgress('rootFeature', pBranches);
      setEdgeProgress('rootTech', pBranches);
      if (pBranches > 0.25) {
        setMiniOpacity('e1', '0.8');
        setMiniOpacity('e2', '0.8');
        setMiniOpacity('e3', '0.8');
        setMiniOpacity('e4', '0.8');
      }
      if (t >= 1200) {
        nodeRefs.current.research?.classList.add('visible');
        nodeRefs.current.design?.classList.add('visible');
        nodeRefs.current.feature?.classList.add('visible');
        nodeRefs.current.tech?.classList.add('visible');
        setMiniOpacity('research', '1');
        setMiniOpacity('design', '1');
        setMiniOpacity('feature', '1');
        setMiniOpacity('tech', '1');
      }

      // Stage 2: 2.2s..6.2s Collaborator 1 (林小明) working on left sage branch
      if (t >= 2200 && t < 14600) {
        const move1 = easeInOutQuad((t - 2200) / 1100);
        let mx = lerp(420, 336, move1);
        let my = lerp(310, 236, move1);
        if (t > 3600 && t <= 4800) {
          const p = easeInOutQuad((t - 3600) / 1200);
          mx = lerp(336, 178, p);
          my = lerp(236, 184, p);
        } else if (t > 4800) {
          const p = easeInOutQuad((t - 4800) / 900);
          mx = lerp(178, 172, p) + Math.sin(t * 0.0018) * 6;
          my = lerp(184, 290, p) + Math.cos(t * 0.0015) * 4;
        }
        setCursor('ming', mx, my, true);
      }
      nodeRefs.current.research?.classList.toggle('selected', t >= 3300 && t <= 4300);
      setEdgeProgress('researchInsight', easeOutCubic((t - 3500) / 700));
      if (t >= 3700) {
        nodeRefs.current.insight?.classList.add('visible');
        setMiniOpacity('insight', '1');
        const fullStr = '訪談洞察';
        const charProgress = Math.floor(
          Math.max(0, Math.min(1, (t - 3800) / 900)) * fullStr.length,
        );
        if (insightTextRef.current) insightTextRef.current.textContent = fullStr.slice(0, charProgress);
        insightCaretRef.current?.classList.toggle('hidden', t >= 5100);
      }
      setEdgeProgress('researchDiamond', easeOutCubic((t - 4900) / 700));
      if (t >= 5200) {
        nodeRefs.current.priority?.classList.add('visible');
      }

      // Stage 3: 5.8s..10.2s Collaborator 2 (陳冠宇) working on right clay branch + live node drag
      if (t >= 5800 && t < 14600) {
        const move2 = easeInOutQuad((t - 5800) / 950);
        let cx = lerp(860, 962, move2);
        let cy = lerp(310, 228, move2);
        if (t > 6900 && t <= 8200) {
          const p = easeInOutQuad((t - 6900) / 1300);
          cx = lerp(962, 1132, p);
          cy = lerp(228, 282, p);
        } else if (t > 8200 && t <= 9200) {
          const dragP = easeInOutQuad((t - 8200) / 1000);
          const dx = lerp(0, 14, dragP);
          const dy = lerp(0, -8, dragP);
          cx = 1132 + dx;
          cy = 282 + dy;
          const canvasNode = nodeRefs.current.canvas;
          if (canvasNode) {
            canvasNode.style.left = `${1126 + dx}px`;
            canvasNode.style.top = `${276 + dy}px`;
          }
          edgeRefs.current.featureCanvas?.setAttribute(
            'd',
            `M 1002 220 C 1044 220, ${(1054 + dx * 0.6).toFixed(1)} ${(276 + dy).toFixed(1)}, ${(1094 + dx).toFixed(1)} ${(276 + dy).toFixed(1)}`,
          );
        } else if (t > 9200) {
          cx = 1146 + Math.cos(t * 0.0014) * 5;
          cy = 274 + Math.sin(t * 0.0017) * 5;
        }
        setCursor('chen', cx, cy, true);
      }
      nodeRefs.current.feature?.classList.toggle('selected', t >= 6600 && t <= 7400);
      setEdgeProgress('featureCollab', easeOutCubic((t - 6700) / 600));
      setEdgeProgress('featureCanvas', easeOutCubic((t - 7100) / 600));
      if (t >= 6900) {
        nodeRefs.current.collab?.classList.add('visible');
        setMiniOpacity('collab', '1');
      }
      if (t >= 7300) {
        nodeRefs.current.canvas?.classList.add('visible');
        setMiniOpacity('canvas', '1');
      }
      if (t >= 9000) nodeRefs.current.badgeProgress?.classList.add('visible');
      if (t >= 9500) nodeRefs.current.noteConfirm?.classList.add('visible');

      // Stage 4: 9.8s..13.5s Collaborator 3 (Sarah) lower branches + cross-link
      if (t >= 9800 && t < 14600) {
        let sx = 640;
        let sy = 520;
        if (t <= 10800) {
          const p = easeInOutQuad((t - 9800) / 1000);
          sx = lerp(640, 326, p);
          sy = lerp(520, 552, p);
        } else if (t <= 12200) {
          const p = easeInOutQuad((t - 10800) / 1400);
          sx = lerp(326, 954, p);
          sy = lerp(552, 554, p);
        } else {
          sx = 954 + Math.sin(t * 0.0016) * 8;
          sy = 554 + Math.cos(t * 0.0013) * 5;
        }
        setCursor('sarah', sx, sy, true);
      }
      setEdgeProgress('designFlow', easeOutCubic((t - 10300) / 600));
      if (t >= 10500) {
        nodeRefs.current.flow?.classList.add('visible');
        setMiniOpacity('flow', '1');
      }
      setEdgeProgress('techSync', easeOutCubic((t - 11300) / 600));
      if (t >= 11500) {
        nodeRefs.current.sync?.classList.add('visible');
        setMiniOpacity('sync', '1');
      }
      const crossP = easeOutCubic((t - 11200) / 1100);
      setEdgeProgress('crossLink', crossP);
      if (nodeRefs.current.crossDiamond) {
        nodeRefs.current.crossDiamond.style.opacity = crossP > 0.55 ? '1' : '0';
      }

      // Stage 5: 14.5s..16.0s Soft fade before looping cleanly
      if (sceneContentRef.current) {
        if (t >= 14500) {
          const fade = 1 - easeInOutQuad((t - 14500) / 1200);
          sceneContentRef.current.style.opacity = `${fade}`;
        } else {
          sceneContentRef.current.style.opacity = '1';
        }
      }
    };

    resetScene();
    if (reduceMotion) {
      updateScene(12600);
      return undefined;
    }

    let animElapsed = 120;
    let lastTs: number | null = null;
    let rafId = 0;

    const tick = (now: number) => {
      if (lastTs === null) lastTs = now;
      const dt = Math.min(80, now - lastTs);
      lastTs = now;
      if (isPlayingRef.current) {
        animElapsed = (animElapsed + dt) % CYCLE_DURATION;
        updateScene(animElapsed);
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [reduceMotion]);

  const hasRoomCodeInput = roomCode.trim().length > 0;

  return (
    <div className="relative w-full h-full overflow-hidden bg-paper dark:bg-night-ink text-ink dark:text-ink-paper-light select-none">
      {/* Layer 0: Warm Paper / Warm Charcoal Dot Grid */}
      <div className="fixed inset-0 bg-paper dark:bg-night-ink pointer-events-none" />
      <div className="fixed inset-0 nodes-dot-grid pointer-events-none" />

      {/* Layer 1: 16-Second Looping Live Collaborative Mind-Map Stage */}
      <div
        aria-hidden="true"
        style={{ transform: `scale(${bgZoom / 100})` }}
        className="fixed inset-0 overflow-hidden pointer-events-none z-0 origin-center transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
      >
        <div ref={sceneContentRef} className="nodes-lobby-scene">
          {/* Subtle decorative top canvas toolbar */}
          <div className="absolute left-1/2 -translate-x-1/2 top-[76px] flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-surface/75 dark:bg-night-slate/75 border border-line/80 dark:border-night-line/80 shadow-sm opacity-65">
            <div className="w-7 h-7 rounded-lg bg-paper dark:bg-night-elevated border border-line dark:border-night-border flex items-center justify-center text-ink dark:text-ink-paper-light">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 4l7.07 17 2.51-7.39L21 11.07z" />
              </svg>
            </div>
            <div className="w-7 h-7 rounded-lg flex items-center justify-center text-muted dark:text-ink-mist text-[13px] font-semibold">
              T
            </div>
            <div className="w-7 h-7 rounded-lg flex items-center justify-center text-muted dark:text-ink-mist">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
                <rect x="4" y="5" width="16" height="14" rx="3" />
              </svg>
            </div>
            <div className="w-7 h-7 rounded-lg flex items-center justify-center text-muted dark:text-ink-mist">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
                <path d="M5 17C9 17 9 7 19 7" />
                <circle cx="5" cy="17" r="2" />
                <circle cx="19" cy="7" r="2" />
              </svg>
            </div>
            <div className="w-7 h-7 rounded-lg flex items-center justify-center text-muted dark:text-ink-mist">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
                <path d="M5 5h14v9l-5 5H5z" />
                <path d="M14 14h5" />
              </svg>
            </div>
            <div className="w-7 h-7 rounded-lg flex items-center justify-center text-muted dark:text-ink-mist">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
                <path d="M12 3l9 9-9 9-9-9z" />
              </svg>
            </div>
          </div>

          {/* SVG Curved Branches & Cross-Link */}
          <svg className="absolute inset-0 w-full h-full overflow-visible" viewBox="0 0 1280 760">
            <path ref={(el) => { edgeRefs.current.rootResearch = el; }} className="nodes-mm-edge" stroke="#5E8E78" d="M 556 380 C 482 380, 456 226, 376 226" />
            <path ref={(el) => { edgeRefs.current.rootDesign = el; }} className="nodes-mm-edge" stroke="#5C81A8" d="M 556 380 C 478 380, 452 542, 376 542" />
            <path ref={(el) => { edgeRefs.current.rootFeature = el; }} className="nodes-mm-edge" stroke="#C67B5D" d="M 724 380 C 798 380, 824 220, 904 220" />
            <path ref={(el) => { edgeRefs.current.rootTech = el; }} className="nodes-mm-edge" stroke="#7C72A8" d="M 724 380 C 802 380, 828 544, 904 544" />

            <path ref={(el) => { edgeRefs.current.researchInsight = el; }} className="nodes-mm-edge" stroke="#5E8E78" d="M 278 226 C 232 226, 220 176, 176 176" />
            <path ref={(el) => { edgeRefs.current.researchDiamond = el; }} className="nodes-mm-edge" stroke="#5E8E78" d="M 278 226 C 236 226, 226 286, 180 286" />

            <path ref={(el) => { edgeRefs.current.featureCollab = el; }} className="nodes-mm-edge" stroke="#C67B5D" d="M 1002 220 C 1044 220, 1054 168, 1094 168" />
            <path ref={(el) => { edgeRefs.current.featureCanvas = el; }} className="nodes-mm-edge" stroke="#C67B5D" d="M 1002 220 C 1044 220, 1054 276, 1094 276" />

            <path ref={(el) => { edgeRefs.current.designFlow = el; }} className="nodes-mm-edge" stroke="#5C81A8" d="M 278 542 C 232 542, 218 594, 176 594" />
            <path ref={(el) => { edgeRefs.current.techSync = el; }} className="nodes-mm-edge" stroke="#7C72A8" d="M 1002 544 C 1046 544, 1058 594, 1096 594" />

            <path ref={(el) => { edgeRefs.current.crossLink = el; }} className="nodes-mm-edge" stroke="#7C72A8" d="M 376 566 C 535 660, 745 660, 904 566" />
            <g
              ref={(el) => { nodeRefs.current.crossDiamond = el; }}
              opacity={0}
              style={{ transition: 'opacity 0.35s ease' }}
              transform="translate(640, 636) rotate(45)"
            >
              <rect
                x="-7"
                y="-7"
                width="14"
                height="14"
                rx="2.5"
                className="fill-lavFill dark:fill-night-elevated stroke-lavStroke"
                strokeWidth="1.5"
              />
            </g>
          </svg>

          {/* Core Root Node */}
          <div
            ref={(el) => { nodeRefs.current.root = el; }}
            className="nodes-mm-node bg-rootFill dark:bg-rootStroke/25 border-rootStroke text-gold-deep dark:text-rootFill font-semibold px-5 py-2.5 text-[14px]"
            style={{ left: '640px', top: '380px' }}
          >
            <span className="inline-block w-2 h-2 rounded-full bg-rootStroke mr-2 align-middle" />
            年度產品策略
          </div>

          {/* Top-Left: Sage Branch */}
          <div
            ref={(el) => { nodeRefs.current.research = el; }}
            className="nodes-mm-node bg-sageFill dark:bg-sageStroke/20 border-sageStroke text-sageStroke dark:text-highlight-celadon"
            style={{ left: '326px', top: '226px' }}
          >
            <span className="inline-block w-2 h-2 rounded-full bg-sageStroke mr-1.5 align-middle" />
            用戶研究
          </div>
          <div
            ref={(el) => { nodeRefs.current.insight = el; }}
            className="nodes-mm-node bg-surface dark:bg-night-slate border-sageStroke text-sageStroke dark:text-highlight-celadon"
            style={{ left: '146px', top: '176px' }}
          >
            <span ref={insightTextRef} />
            <span ref={insightCaretRef} className="nodes-typing-caret hidden" />
          </div>
          <div
            ref={(el) => { nodeRefs.current.priority = el; }}
            className="nodes-mm-diamond-wrap"
            style={{ left: '144px', top: '286px' }}
          >
            <div className="nodes-mm-diamond bg-sageFill dark:bg-sageStroke/25 border-sageStroke flex items-center justify-center" />
            <span className="absolute inset-0 flex items-center justify-center text-[11px] font-semibold text-sageStroke dark:text-highlight-celadon leading-tight text-center">
              高優
              <br />
              先級
            </span>
          </div>

          {/* Bottom-Left: Blue Branch */}
          <div
            ref={(el) => { nodeRefs.current.design = el; }}
            className="nodes-mm-node bg-blueFill dark:bg-blueStroke/20 border-blueStroke text-blueStroke dark:text-highlight-sky"
            style={{ left: '326px', top: '542px' }}
          >
            <span className="inline-block w-2 h-2 rounded-full bg-blueStroke mr-1.5 align-middle" />
            設計與原型
          </div>
          <div
            ref={(el) => { nodeRefs.current.flow = el; }}
            className="nodes-mm-node bg-surface dark:bg-night-slate border-blueStroke text-blueStroke dark:text-highlight-sky"
            style={{ left: '142px', top: '594px' }}
          >
            互動流程
          </div>

          {/* Top-Right: Clay Branch */}
          <div
            ref={(el) => { nodeRefs.current.feature = el; }}
            className="nodes-mm-node bg-clayFill dark:bg-clayStroke/20 border-clayStroke text-clayStroke dark:text-highlight-peach"
            style={{ left: '954px', top: '220px' }}
          >
            <span className="inline-block w-2 h-2 rounded-full bg-clayStroke mr-1.5 align-middle" />
            功能規劃
          </div>
          <div
            ref={(el) => { nodeRefs.current.collab = el; }}
            className="nodes-mm-node bg-surface dark:bg-night-slate border-clayStroke text-clayStroke dark:text-highlight-peach"
            style={{ left: '1126px', top: '168px' }}
          >
            即時共編
          </div>
          <div
            ref={(el) => { nodeRefs.current.canvas = el; }}
            className="nodes-mm-node bg-surface dark:bg-night-slate border-clayStroke text-clayStroke dark:text-highlight-peach"
            style={{ left: '1126px', top: '276px' }}
          >
            無限畫布
          </div>
          <div
            ref={(el) => { nodeRefs.current.badgeProgress = el; }}
            className="nodes-mm-badge px-2 py-0.5 rounded-md bg-clayStroke text-surface text-[10px] font-medium tracking-wide shadow-sm"
            style={{ left: '954px', top: '186px' }}
          >
            進行中
          </div>
          <div
            ref={(el) => { nodeRefs.current.noteConfirm = el; }}
            className="nodes-mm-note px-2.5 py-1.5 rounded-lg bg-surface dark:bg-night-slate border border-dashed border-clayStroke text-[11px] text-clayStroke dark:text-highlight-peach shadow-sm whitespace-nowrap"
            style={{ left: '1138px', top: '328px' }}
          >
            這裡需要確認
          </div>

          {/* Bottom-Right: Lavender Branch */}
          <div
            ref={(el) => { nodeRefs.current.tech = el; }}
            className="nodes-mm-node bg-lavFill dark:bg-lavStroke/25 border-lavStroke text-lavStroke dark:text-ink-paper-light"
            style={{ left: '954px', top: '544px' }}
          >
            <span className="inline-block w-2 h-2 rounded-full bg-lavStroke mr-1.5 align-middle" />
            技術架構
          </div>
          <div
            ref={(el) => { nodeRefs.current.sync = el; }}
            className="nodes-mm-node bg-surface dark:bg-night-slate border-lavStroke text-lavStroke dark:text-ink-paper-light"
            style={{ left: '1128px', top: '594px' }}
          >
            即時同步
          </div>

          {/* 3 Live Animated Collaborator Cursors */}
          <div
            ref={(el) => { cursorRefs.current.ming = el; }}
            className="nodes-collab-cursor"
            style={{ transform: 'translate3d(360px, 310px, 0)' }}
          >
            <svg width="16" height="18" viewBox="0 0 16 18" fill="none">
              <path d="M1 1.5L14 9.5L7.5 11L4.5 16.5L1 1.5Z" fill="#5E8E78" stroke="#FFFDF9" strokeWidth="1.3" strokeLinejoin="round" />
            </svg>
            <div className="ml-3 -mt-1 px-2 py-0.5 rounded-full bg-sageStroke text-surface text-[10.5px] font-medium shadow-sm whitespace-nowrap">
              林小明
            </div>
          </div>

          <div
            ref={(el) => { cursorRefs.current.chen = el; }}
            className="nodes-collab-cursor"
            style={{ transform: 'translate3d(920px, 300px, 0)' }}
          >
            <svg width="16" height="18" viewBox="0 0 16 18" fill="none">
              <path d="M1 1.5L14 9.5L7.5 11L4.5 16.5L1 1.5Z" fill="#C67B5D" stroke="#FFFDF9" strokeWidth="1.3" strokeLinejoin="round" />
            </svg>
            <div className="ml-3 -mt-1 px-2 py-0.5 rounded-full bg-clayStroke text-surface text-[10.5px] font-medium shadow-sm whitespace-nowrap">
              陳冠宇
            </div>
          </div>

          <div
            ref={(el) => { cursorRefs.current.sarah = el; }}
            className="nodes-collab-cursor"
            style={{ transform: 'translate3d(640px, 500px, 0)' }}
          >
            <svg width="16" height="18" viewBox="0 0 16 18" fill="none">
              <path d="M1 1.5L14 9.5L7.5 11L4.5 16.5L1 1.5Z" fill="#7C72A8" stroke="#FFFDF9" strokeWidth="1.3" strokeLinejoin="round" />
            </svg>
            <div className="ml-3 -mt-1 px-2 py-0.5 rounded-full bg-lavStroke text-surface text-[10.5px] font-medium shadow-sm whitespace-nowrap">
              Sarah
            </div>
          </div>
        </div>
      </div>

      {/* Layer 2: Soft Center Paper Vignette to keep input crisp */}
      <div className="fixed inset-0 nodes-center-vignette pointer-events-none z-10" />

      {/* Layer 3: Top Minimal Header */}
      <header
        className="fixed top-0 left-0 right-0 h-16 px-5 sm:px-8 flex items-center justify-between z-30 pointer-events-none"
        style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
      >
        <div className="pointer-events-auto flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-surface/90 dark:bg-night-slate/90 border border-line dark:border-night-line flex items-center justify-center shadow-sm text-ink dark:text-ink-paper-light">
            <NodesLogoMark />
          </div>
          <span className="font-semibold tracking-tight text-[16px] text-ink dark:text-ink-paper-light">
            Nodes
          </span>
          <button
            type="button"
            data-lobby-guide-btn="true"
            onClick={() => {
              setGuideTab('cloud');
              setGuideOpen(true);
            }}
            className="ml-1 inline-flex items-center gap-1.5 h-8 px-3 rounded-full bg-surface/90 dark:bg-night-slate/90 backdrop-blur-md border border-line dark:border-night-line text-[12.5px] font-medium text-ink-soft dark:text-ink-paper-light hover:bg-paper dark:hover:bg-night-elevated hover:border-borderStrong dark:hover:border-night-border shadow-sm transition-all cursor-pointer tactile-press"
          >
            <BookOpen className="w-3.5 h-3.5 text-gold-deep dark:text-gold-radiant" />
            <span>使用說明</span>
          </button>
        </div>

        <div className="pointer-events-auto">
          <CloudSyncWidget
            cloud={cloud}
            groups={groups}
            darkMode={darkMode}
            onToggleDarkMode={onToggleDarkMode}
            onToggleCloud={onToggleCloud}
            onTriggerCloudSync={onTriggerCloudSync}
            onToggleDemoCollab={onToggleDemoCollab}
            onExportBackup={onExportBackup}
            onAuthRegister={onAuthRegister}
            onAuthLogin={onAuthLogin}
            onAuthGoogleLogin={onAuthGoogleLogin}
            onAuthLogout={onAuthLogout}
            onSaveCloudConfig={onSaveCloudConfig}
            onTestSupabase={onTestSupabase}
            onBindLocalFolder={onBindLocalFolder}
            onReconnectSavedLocalFolder={onReconnectSavedLocalFolder}
            onBindGoogleDriveOAuth={onBindGoogleDriveOAuth}
            onBindGoogleDriveToken={onBindGoogleDriveToken}
            onUnbindDrive={onUnbindDrive}
            onSaveNowToDrive={onSaveNowToDrive}
            onReloadFromDrive={onReloadFromDrive}
            onUploadToCollab={onUploadToCollab}
            onActiveGroupRemapped={onActiveGroupRemapped}
          />
        </div>
      </header>

      {/* Layer 4: Center Focal Control Bar — Room Code Input + Dropdown History + New Group Button */}
      <main className="fixed inset-0 flex items-center justify-center px-4 sm:px-6 z-20 pointer-events-none">
        <div className="pointer-events-auto w-full max-w-[600px]">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-3">
            {/* Room Code Input + Recent History Dropdown */}
            <div ref={roomInputAreaRef} className="relative flex-1">
              <div className="nodes-input-wrap flex items-center h-[52px] bg-surface/95 dark:bg-night-slate/95 backdrop-blur-md border border-borderStrong dark:border-night-border rounded-xl pl-3.5 pr-1.5 transition-all shadow-nodes-pill">
                <span className="text-muted dark:text-ink-mist font-mono text-[16px] font-medium mr-2.5 select-none">
                  #
                </span>
                <input
                  ref={roomInputRef}
                  data-lobby-room-input="true"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  value={roomCode}
                  onFocus={() => setDropdownOpen(true)}
                  onClick={() => setDropdownOpen(true)}
                  onChange={(e) => {
                    setRoomCode(e.target.value);
                    setActiveIndex(-1);
                    setDropdownOpen(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      setDropdownOpen(true);
                      if (filteredRooms.length > 0) {
                        setActiveIndex((prev) => (prev + 1) % filteredRooms.length);
                      }
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      if (filteredRooms.length > 0) {
                        setActiveIndex(
                          (prev) => (prev - 1 + filteredRooms.length) % filteredRooms.length,
                        );
                      }
                    } else if (e.key === 'Escape') {
                      setDropdownOpen(false);
                      setActiveIndex(-1);
                      roomInputRef.current?.blur();
                    } else if (e.key === 'Enter') {
                      e.preventDefault();
                      if (dropdownOpen && activeIndex >= 0 && filteredRooms[activeIndex]) {
                        enterExistingGroup(filteredRooms[activeIndex].group);
                      } else if (roomCode.trim()) {
                        void handleEnterRoomByCode(roomCode);
                      }
                    }
                  }}
                  placeholder="輸入房間碼（例如：LAW-2026）"
                  className="w-full h-full bg-transparent outline-none text-[14.5px] sm:text-[15px] text-ink dark:text-ink-paper-light placeholder:text-muted-soft dark:placeholder:text-ink-mist font-medium tracking-wide"
                />
                <button
                  type="button"
                  data-lobby-enter-btn="true"
                  disabled={!hasRoomCodeInput || joiningRoom}
                  onClick={() => void handleEnterRoomByCode(roomCode)}
                  className={`shrink-0 h-9 px-3.5 rounded-lg inline-flex items-center gap-1.5 text-[13px] font-medium transition-all ${
                    hasRoomCodeInput && !joiningRoom
                      ? 'bg-ink dark:bg-ink-paper-light text-surface dark:text-night-ink border border-ink dark:border-ink-paper-light hover:opacity-90 cursor-pointer tactile-press'
                      : 'bg-paper dark:bg-night-elevated text-muted-soft dark:text-ink-mist border border-line dark:border-night-line cursor-not-allowed'
                  }`}
                >
                  <span>{joiningRoom ? '連線中' : '進入'}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Recent Rooms Dropdown */}
              <AnimatePresence>
                {dropdownOpen && (
                  <motion.div
                    role="listbox"
                    data-lobby-history-dropdown="true"
                    initial={{ opacity: 0, y: -6, scale: 0.99 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -4, scale: 0.99 }}
                    transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                    className="absolute left-0 right-0 mt-2 bg-surface dark:bg-night-slate border border-line dark:border-night-line rounded-xl shadow-nodes-card overflow-hidden z-40"
                  >
                    <div className="max-h-[272px] overflow-y-auto nodes-custom-scroll py-1.5">
                      {filteredRooms.length === 0 ? (
                        <div className="px-4 py-6 text-center text-[13px] text-muted dark:text-ink-mist">
                          {visibleRecentRooms.length === 0
                            ? '尚無近期房間紀錄，可直接輸入房間碼或新增群組'
                            : '找不到相符的紀錄，按下「進入」即可加入該房間碼'}
                        </div>
                      ) : (
                        filteredRooms.map((item, idx) => {
                          const isActive = idx === activeIndex;
                          const memberCount = item.group.members.length;
                          return (
                            <div
                              key={item.group.id}
                              role="option"
                              aria-selected={isActive}
                              data-lobby-room-row={item.group.code}
                              onClick={() => enterExistingGroup(item.group)}
                              className={`group flex items-center justify-between gap-3 px-3.5 py-2.5 cursor-pointer transition-colors ${
                                isActive
                                  ? 'bg-paper dark:bg-night-elevated'
                                  : 'hover:bg-paper/80 dark:hover:bg-night-elevated/80'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0"
                                  style={{ backgroundColor: item.color }}
                                />
                                <span className="font-mono text-[13px] font-semibold text-ink dark:text-ink-paper-light shrink-0">
                                  {item.group.code}
                                </span>
                                <span className="text-[13px] text-muted dark:text-ink-mist truncate">
                                  {item.group.name}
                                </span>
                              </div>
                              <div className="flex items-center gap-2.5 shrink-0">
                                {memberCount > 0 && (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-mono tabular-nums text-sageStroke dark:text-highlight-celadon">
                                    <span className="w-1.5 h-1.5 rounded-full bg-sageStroke" />
                                    {memberCount}
                                  </span>
                                )}
                                <span className="text-[11.5px] text-muted-soft dark:text-ink-mist">
                                  {formatRelativeTime(item.lastTime)}
                                </span>
                                <button
                                  type="button"
                                  data-hide-recent-code={item.group.code}
                                  onClick={(e) => handleHideRecentRow(item.group.id, e)}
                                  title="從近期紀錄移除"
                                  aria-label={`從近期紀錄移除 ${item.group.name}`}
                                  className="w-5 h-5 rounded-md flex items-center justify-center text-muted-soft hover:text-danger hover:bg-danger-fill dark:hover:bg-danger/20 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-all"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>

                    <div className="flex items-center justify-between px-3.5 py-2 border-t border-line/80 dark:border-night-line bg-paper/70 dark:bg-night-elevated/70 text-[12px] text-muted dark:text-ink-mist">
                      <span className="tabular-nums">
                        近期紀錄 · 共 {visibleRecentRooms.length} 筆
                      </span>
                      {visibleRecentRooms.length > 0 && (
                        <button
                          type="button"
                          onClick={handleClearRecentHistory}
                          className="text-muted dark:text-ink-mist hover:text-ink dark:hover:text-ink-paper-light transition-colors underline-offset-2 hover:underline"
                        >
                          清除紀錄
                        </button>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Equal-Height Solid Charcoal New Group Button */}
            <button
              type="button"
              data-lobby-new-group="true"
              onClick={handleOpenCreateModal}
              className="nodes-primary-pill shrink-0 h-[52px] px-5 rounded-xl text-[14.5px] font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4 stroke-[2.2]" />
              <span>新增群組</span>
            </button>
          </div>

          {/* Quick-access User Guide Bar */}
          <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
            <button
              type="button"
              data-lobby-guide-quick="cloud"
              onClick={() => {
                setGuideTab('cloud');
                setGuideOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface/90 dark:bg-night-slate/90 backdrop-blur-md border border-line dark:border-night-line text-[12px] font-medium text-muted dark:text-ink-mist hover:text-ink dark:hover:text-ink-paper-light hover:border-borderStrong dark:hover:border-night-border shadow-sm transition-all cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5 text-gold-deep dark:text-gold-radiant" />
              <span>使用說明：登入雲端</span>
            </button>
            <button
              type="button"
              data-lobby-guide-quick="collab"
              onClick={() => {
                setGuideTab('collab');
                setGuideOpen(true);
              }}
              className="px-2.5 py-1.5 rounded-full bg-surface/85 dark:bg-night-slate/85 backdrop-blur-md border border-line dark:border-night-line text-[12px] font-medium text-muted dark:text-ink-mist hover:text-ink dark:hover:text-ink-paper-light hover:border-borderStrong dark:hover:border-night-border shadow-sm transition-all cursor-pointer"
            >
              Supabase 共編
            </button>
            <button
              type="button"
              data-lobby-guide-quick="ai"
              onClick={() => {
                setGuideTab('ai');
                setGuideOpen(true);
              }}
              className="px-2.5 py-1.5 rounded-full bg-surface/85 dark:bg-night-slate/85 backdrop-blur-md border border-line dark:border-night-line text-[12px] font-medium text-muted dark:text-ink-mist hover:text-ink dark:hover:text-ink-paper-light hover:border-borderStrong dark:hover:border-night-border shadow-sm transition-all cursor-pointer"
            >
              AI API 導入
            </button>
            <button
              type="button"
              data-lobby-guide-quick="basics"
              onClick={() => {
                setGuideTab('basics');
                setGuideOpen(true);
              }}
              className="px-2.5 py-1.5 rounded-full bg-surface/85 dark:bg-night-slate/85 backdrop-blur-md border border-line dark:border-night-line text-[12px] font-medium text-muted dark:text-ink-mist hover:text-ink dark:hover:text-ink-paper-light hover:border-borderStrong dark:hover:border-night-border shadow-sm transition-all cursor-pointer"
            >
              功能介紹
            </button>
          </div>
        </div>
      </main>

      {/* Layer 5: Bottom-Right Collaborator Avatars + Demo Zoom/Pause + Synced Mini-Map */}
      <aside className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-20 flex flex-col items-end gap-2.5">
        <div className="hidden sm:flex items-center pointer-events-none opacity-85">
          <div className="flex -space-x-2">
            <div className="w-7 h-7 rounded-full bg-sageStroke border-2 border-paper dark:border-night-ink text-surface text-[10.5px] font-semibold flex items-center justify-center">
              林
            </div>
            <div className="w-7 h-7 rounded-full bg-clayStroke border-2 border-paper dark:border-night-ink text-surface text-[10.5px] font-semibold flex items-center justify-center">
              陳
            </div>
            <div className="w-7 h-7 rounded-full bg-lavStroke border-2 border-paper dark:border-night-ink text-surface text-[10.5px] font-semibold flex items-center justify-center">
              S
            </div>
            <div className="w-7 h-7 rounded-full bg-paper dark:bg-night-elevated border border-borderStrong dark:border-night-border text-muted dark:text-ink-mist text-[10px] font-mono font-semibold flex items-center justify-center">
              +3
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 px-2 py-1 rounded-full bg-surface/90 dark:bg-night-slate/90 border border-line dark:border-night-line shadow-sm text-[12px] text-muted dark:text-ink-mist">
          <button
            type="button"
            title="縮小背景"
            aria-label="縮小背景"
            onClick={() => setBgZoom((z) => Math.max(70, z - 10))}
            className="w-6 h-6 rounded-full hover:bg-paper dark:hover:bg-night-elevated hover:text-ink dark:hover:text-ink-paper-light flex items-center justify-center transition-colors"
          >
            −
          </button>
          <span className="font-mono tabular-nums w-11 text-center text-[11.5px] text-ink dark:text-ink-paper-light select-none">
            {bgZoom}%
          </span>
          <button
            type="button"
            title="放大背景"
            aria-label="放大背景"
            onClick={() => setBgZoom((z) => Math.min(130, z + 10))}
            className="w-6 h-6 rounded-full hover:bg-paper dark:hover:bg-night-elevated hover:text-ink dark:hover:text-ink-paper-light flex items-center justify-center transition-colors"
          >
            +
          </button>
          <span className="w-px h-3.5 bg-line dark:bg-night-line mx-0.5" />
          <button
            type="button"
            title={isPlaying ? '暫停背景動畫' : '播放背景動畫'}
            aria-label={isPlaying ? '暫停背景動畫' : '播放背景動畫'}
            onClick={() => setIsPlaying((p) => !p)}
            className="w-6 h-6 rounded-full hover:bg-paper dark:hover:bg-night-elevated hover:text-ink dark:hover:text-ink-paper-light flex items-center justify-center transition-colors"
          >
            {isPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
          </button>
        </div>

        {/* Synced Mini-Map */}
        <div className="hidden sm:block w-[124px] h-[72px] rounded-xl bg-surface/85 dark:bg-night-slate/85 border border-line dark:border-night-line p-1.5 shadow-sm pointer-events-none opacity-90">
          <svg className="w-full h-full" viewBox="0 0 1280 760">
            <path ref={(el) => { miniMapRefs.current.e1 = el; }} d="M 556 380 C 482 380, 456 226, 376 226" stroke="#5E8E78" strokeWidth="10" fill="none" opacity="0" />
            <path ref={(el) => { miniMapRefs.current.e2 = el; }} d="M 556 380 C 478 380, 452 542, 376 542" stroke="#5C81A8" strokeWidth="10" fill="none" opacity="0" />
            <path ref={(el) => { miniMapRefs.current.e3 = el; }} d="M 724 380 C 798 380, 824 220, 904 220" stroke="#C67B5D" strokeWidth="10" fill="none" opacity="0" />
            <path ref={(el) => { miniMapRefs.current.e4 = el; }} d="M 724 380 C 802 380, 828 544, 904 544" stroke="#7C72A8" strokeWidth="10" fill="none" opacity="0" />
            <rect ref={(el) => { miniMapRefs.current.root = el; }} x="552" y="348" width="176" height="64" rx="18" fill="#FCF0CE" stroke="#D6A848" strokeWidth="10" opacity="0" />
            <rect ref={(el) => { miniMapRefs.current.research = el; }} x="266" y="196" width="120" height="58" rx="14" fill="#E6F2EC" stroke="#5E8E78" strokeWidth="10" opacity="0" />
            <rect ref={(el) => { miniMapRefs.current.design = el; }} x="266" y="512" width="120" height="58" rx="14" fill="#E7EEF6" stroke="#5C81A8" strokeWidth="10" opacity="0" />
            <rect ref={(el) => { miniMapRefs.current.feature = el; }} x="894" y="190" width="120" height="58" rx="14" fill="#F9EBE5" stroke="#C67B5D" strokeWidth="10" opacity="0" />
            <rect ref={(el) => { miniMapRefs.current.tech = el; }} x="894" y="514" width="120" height="58" rx="14" fill="#ECE9F6" stroke="#7C72A8" strokeWidth="10" opacity="0" />
            <rect ref={(el) => { miniMapRefs.current.insight = el; }} x="86" y="150" width="110" height="50" rx="12" fill="#FFFDF9" stroke="#5E8E78" strokeWidth="10" opacity="0" />
            <rect ref={(el) => { miniMapRefs.current.collab = el; }} x="1074" y="144" width="110" height="48" rx="12" fill="#FFFDF9" stroke="#C67B5D" strokeWidth="10" opacity="0" />
            <rect ref={(el) => { miniMapRefs.current.canvas = el; }} x="1074" y="252" width="110" height="48" rx="12" fill="#FFFDF9" stroke="#C67B5D" strokeWidth="10" opacity="0" />
            <rect ref={(el) => { miniMapRefs.current.flow = el; }} x="86" y="570" width="110" height="48" rx="12" fill="#FFFDF9" stroke="#5C81A8" strokeWidth="10" opacity="0" />
            <rect ref={(el) => { miniMapRefs.current.sync = el; }} x="1074" y="570" width="110" height="48" rx="12" fill="#FFFDF9" stroke="#7C72A8" strokeWidth="10" opacity="0" />
          </svg>
        </div>
      </aside>

      {/* Modal: Create New Study Group */}
      <AnimatePresence>
        {createOpen && (
          <motion.div
            key="create-group-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={(e) => {
              if (e.target === e.currentTarget) setCreateOpen(false);
            }}
            className="fixed inset-0 bg-ink/25 dark:bg-night-ink/70 backdrop-blur-[2px] flex items-center justify-center p-4 z-50"
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="create-group-modal-title"
              initial={{ opacity: 0, y: 10, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.97 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="w-full max-w-[400px] bg-surface dark:bg-night-slate border border-line dark:border-night-line rounded-2xl p-6 shadow-nodes-modal"
            >
              <div className="flex items-center justify-between mb-5">
                <h3
                  id="create-group-modal-title"
                  className="text-[17px] font-semibold text-ink dark:text-ink-paper-light"
                >
                  建立新群組
                </h3>
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  aria-label="關閉建立新群組"
                  className="w-8 h-8 rounded-lg hover:bg-paper dark:hover:bg-night-elevated flex items-center justify-center text-muted dark:text-ink-mist hover:text-ink dark:hover:text-ink-paper-light transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleCreateSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="nodes-new-group-name"
                    className="block text-[13px] font-medium text-ink dark:text-ink-paper-light mb-1.5"
                  >
                    群組名稱
                  </label>
                  <input
                    ref={createNameInputRef}
                    id="nodes-new-group-name"
                    type="text"
                    required
                    maxLength={24}
                    value={newGroupName}
                    onChange={(e) => setNewGroupName(e.target.value)}
                    placeholder="例如：Q4 品牌重塑討論"
                    className="w-full h-11 px-3.5 rounded-xl bg-paper/60 dark:bg-night-ink border border-borderStrong dark:border-night-border text-[14px] text-ink dark:text-ink-paper-light outline-none focus:border-ink dark:focus:border-rootStroke focus:bg-surface dark:focus:bg-night-elevated transition-colors"
                  />
                </div>

                <div>
                  <span className="block text-[13px] font-medium text-ink dark:text-ink-paper-light mb-2">
                    幾何主題色
                  </span>
                  <div className="flex items-center gap-3">
                    {GROUP_THEME_COLORS.slice(0, 4).map((swatch) => {
                      const active = selectedColor === swatch.hex;
                      return (
                        <button
                          key={swatch.hex}
                          type="button"
                          title={swatch.name}
                          aria-label={swatch.name}
                          onClick={() => setSelectedColor(swatch.hex)}
                          style={{ backgroundColor: swatch.hex }}
                          className={`w-8 h-8 rounded-full transition-all ${
                            active
                              ? 'ring-2 ring-offset-2 ring-ink dark:ring-ink-paper-light ring-offset-surface dark:ring-offset-night-slate scale-105'
                              : 'ring-2 ring-offset-2 ring-transparent ring-offset-surface dark:ring-offset-night-slate hover:scale-105'
                          }`}
                        />
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="nodes-generated-room-code"
                    className="block text-[13px] font-medium text-ink dark:text-ink-paper-light mb-1.5"
                  >
                    房間碼
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="nodes-generated-room-code"
                      type="text"
                      readOnly
                      value={generatedCode}
                      className="flex-1 h-11 px-3.5 rounded-xl bg-paper dark:bg-night-ink border border-line dark:border-night-line font-mono text-[14.5px] font-medium text-ink dark:text-ink-paper-light outline-none"
                    />
                    <button
                      type="button"
                      title="重新產生房間碼"
                      aria-label="重新產生房間碼"
                      onClick={() => setGeneratedCode(generateNodesRoomCode())}
                      className="w-11 h-11 rounded-xl bg-surface dark:bg-night-elevated border border-borderStrong dark:border-night-border hover:border-ink dark:hover:border-ink-paper-light text-ink dark:text-ink-paper-light flex items-center justify-center transition-colors tactile-press"
                    >
                      <RefreshCw className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="pt-2 flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setCreateOpen(false)}
                    className="flex-1 h-11 rounded-xl bg-paper dark:bg-night-elevated border border-borderStrong dark:border-night-border text-[14px] font-medium text-ink dark:text-ink-paper-light hover:opacity-90 transition-opacity"
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    className="nodes-primary-pill flex-1 h-11 rounded-xl text-[14px] font-medium"
                  >
                    建立並加入
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Lightweight Toast */}
      <AnimatePresence>
        {toastMsg && (
          <motion.div
            key="lobby-toast"
            role="status"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18 }}
            className="fixed top-20 left-1/2 -translate-x-1/2 px-4 py-2 rounded-full bg-ink dark:bg-ink-paper-light text-surface dark:text-night-ink text-[13px] font-medium shadow-lg z-50 whitespace-nowrap"
          >
            {toastMsg}
          </motion.div>
        )}
      </AnimatePresence>
      {/* User Guide Modal */}
      <UserGuideModal
        isOpen={guideOpen}
        initialTab={guideTab}
        onClose={() => setGuideOpen(false)}
      />
    </div>
  );
};

export default LandingScrollPage;
