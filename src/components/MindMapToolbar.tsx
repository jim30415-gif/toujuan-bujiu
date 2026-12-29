import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BoxSelect,
  Brush,
  Check,
  CircleDot,
  ClipboardPaste,
  CloudUpload,
  Copy,
  Crosshair,
  Eraser,
  FileDown,
  Highlighter,
  ImagePlus,
  LayoutList,
  Link2,
  Loader2,
  LocateFixed,
  MousePointer2,
  NotebookPen,
  PaintBucket,
  PenTool,
  PlusCircle,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Undo2,
  Users,
  Wifi,
  WifiOff,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  APP_COPY,
  BRUSH_SIZE_OPTIONS,
  FONT_SIZE_OPTIONS,
  HIGHLIGHTER_COLORS,
  INK_TEXT_COLORS,
  NODE_CARD_COLORS,
} from '../data/mockData';
import type {
  CloudSyncState,
  CollaboratorPresence,
  MindMapNode,
  MindMapTool,
  NotebookPaperStyle,
  PeerActionKind,
  PenSettings,
  RemoteCursor,
} from '../types';
import {
  COLOR_WHEEL_GRADIENT,
  colorsMatch,
  colorStringToHexInput,
  hexToHighlighterRgba,
  normalizeHexColor,
} from '../utils/colorUtils';
import { NOTEBOOK_PAPER_PRESETS } from './CanvasNotebookCard';

export interface MindMapToolbarProps {
  readonly subjectName: string;
  readonly currentSubjectId?: string;
  readonly groupName: string;
  readonly groupCode?: string;
  readonly isRoomSyncedToCollab?: boolean;
  readonly autoConnectingToCollab?: boolean;
  readonly selfClientId?: string;
  readonly cloud: CloudSyncState;
  readonly members: readonly CollaboratorPresence[];
  readonly onlineMembers?: readonly CollaboratorPresence[];
  readonly remoteCursors?: readonly RemoteCursor[];
  readonly activeTool: MindMapTool;
  readonly selectedNode: MindMapNode | null;
  readonly selectedCount?: number;
  readonly selectedStrokeCount?: number;
  readonly selectedStrokeColor?: string;
  readonly canPaste?: boolean;
  readonly defaultFontSize: number;
  readonly defaultTextColor: string;
  readonly defaultNodeColor: string;
  readonly brushColor: string;
  readonly brushSize: number;
  readonly highlighterColor: string;
  readonly penSettings?: PenSettings;
  readonly stylusOnly?: boolean;
  readonly orbVisible?: boolean;
  readonly strokeCount: number;
  readonly canUndo: boolean;
  readonly zoom: number;
  readonly isExportingPdf: boolean;
  readonly connectStatusText?: string | null;
  readonly onBackToGroup: () => void;
  readonly onChangeTool: (tool: MindMapTool) => void;
  readonly onAddCoreNode?: () => void;
  readonly onAddNotebook?: (paperStyle: NotebookPaperStyle) => void;
  readonly onRequestRearrange?: () => void;
  readonly onCopySelected?: () => void;
  readonly onPasteClipboard?: () => void;
  readonly onDeleteSelected?: () => void;
  readonly onClearSelection?: () => void;
  readonly onClearClipboard?: () => void;
  readonly onRecolorSelectedStrokes?: (hex: string) => void;
  readonly onChangeFontSize: (nextSize: number) => void;
  readonly onChangeTextColor: (hex: string) => void;
  readonly onChangeNodeColor: (hex: string) => void;
  readonly onChangeBrushColor: (hex: string) => void;
  readonly onChangeBrushSize: (size: number) => void;
  readonly onChangeHighlighterColor: (hex: string) => void;
  readonly onUpdatePenSettings?: (patch: Partial<PenSettings>) => void;
  readonly onToggleStylusOnly?: () => void;
  readonly onToggleOrbVisible?: () => void;
  readonly onClearStrokes: () => void;
  readonly onOpenInsertImage: () => void;
  readonly onExportPdf: () => void;
  readonly onOpenPdfImport: () => void;
  readonly onUndo: () => void;
  readonly onZoomIn: () => void;
  readonly onZoomOut: () => void;
  readonly onResetView: () => void;
  readonly onCancelConnect?: () => void;
  readonly onManualSync?: () => Promise<{ readonly ok: boolean; readonly message: string }>;
  readonly onPublishRoomToCollab?: () => Promise<{ readonly ok: boolean; readonly message: string }>;
  readonly onFocusPeerCursor?: (cursor: RemoteCursor) => void;
}

interface ColorWheelPickerPillProps {
  readonly value: string;
  readonly isCustomActive: boolean;
  readonly displayHex?: string;
  readonly title: string;
  readonly ariaLabel: string;
  readonly pickerTestKey: 'text' | 'node' | 'brush' | 'highlighter';
  readonly onChange: (hex: string) => void;
}

const ColorWheelPickerPill: React.FC<ColorWheelPickerPillProps> = ({
  value,
  isCustomActive,
  displayHex,
  title,
  ariaLabel,
  pickerTestKey,
  onChange,
}) => {
  const swatchHex = displayHex ?? value;
  const dataAttrs =
    pickerTestKey === 'text'
      ? { 'data-text-color-picker': 'true' }
      : pickerTestKey === 'node'
        ? { 'data-node-color-picker': 'true' }
        : pickerTestKey === 'brush'
          ? { 'data-brush-color-picker': 'true' }
          : { 'data-highlighter-color-picker': 'true' };

  return (
    <label
      title={title}
      className={`relative inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs border cursor-pointer shrink-0 transition-colors duration-150 ${
        isCustomActive
          ? 'border-rootStroke bg-rootFill/60 dark:bg-night-elevated text-ink dark:text-ink-paper-light font-medium'
          : 'border-line dark:border-night-border text-muted dark:text-ink-mist hover:border-borderStrong hover:text-ink dark:hover:text-ink-paper-light'
      }`}
    >
      <span
        aria-hidden="true"
        style={{ background: COLOR_WHEEL_GRADIENT }}
        className="w-4 h-4 rounded-full p-[2px] shrink-0 flex items-center justify-center shadow-sm"
      >
        <span
          style={isCustomActive ? { backgroundColor: swatchHex } : undefined}
          className={`w-full h-full rounded-full ${
            isCustomActive ? '' : 'bg-surface dark:bg-night-slate'
          }`}
        />
      </span>
      <span>調色盤</span>
      {isCustomActive && (
        <span className="hidden sm:inline font-mono text-[10px] uppercase opacity-75">
          {swatchHex}
        </span>
      )}
      <input
        type="color"
        value={value}
        aria-label={ariaLabel}
        onChange={(e) => onChange(e.target.value.toUpperCase())}
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
        {...dataAttrs}
      />
    </label>
  );
};

function getSealAccentClass(token: CollaboratorPresence['accentToken']): string {
  switch (token) {
    case 'cinnabar':
      return 'bg-cinnabar text-xuan-elevated';
    case 'mineral-cyan':
      return 'bg-mineral-cyan text-xuan-elevated';
    case 'pine-jade':
      return 'bg-pine-jade text-xuan-elevated';
    case 'gold-radiant':
      return 'bg-gold-deep text-xuan-elevated';
  }
}

function formatPeerActionText(action?: PeerActionKind): string {
  switch (action) {
    case 'editing':
      return '編輯文字中';
    case 'dragging':
      return '拖曳節點中';
    case 'resizing':
      return '調整大小中';
    case 'drawing':
      return '手繪標記中';
    case 'selecting':
      return '已選取節點';
    default:
      return '瀏覽中';
  }
}

function formatSyncClock(timestamp: number): string {
  if (!timestamp) return '尚未同步';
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

export const MindMapToolbar: React.FC<MindMapToolbarProps> = ({
  subjectName,
  currentSubjectId,
  groupName,
  groupCode,
  isRoomSyncedToCollab = false,
  autoConnectingToCollab = false,
  selfClientId,
  cloud,
  members,
  onlineMembers = [],
  remoteCursors = [],
  activeTool,
  selectedNode,
  selectedCount = 0,
  selectedStrokeCount = 0,
  selectedStrokeColor,
  canPaste = false,
  defaultFontSize,
  defaultTextColor,
  defaultNodeColor,
  brushColor,
  brushSize,
  highlighterColor,
  penSettings,
  stylusOnly = true,
  orbVisible = true,
  strokeCount,
  canUndo,
  zoom,
  isExportingPdf,
  connectStatusText = null,
  onBackToGroup,
  onChangeTool,
  onAddCoreNode,
  onAddNotebook,
  onRequestRearrange,
  onCopySelected,
  onPasteClipboard,
  onDeleteSelected,
  onClearSelection,
  onClearClipboard,
  onRecolorSelectedStrokes,
  onChangeFontSize,
  onChangeTextColor,
  onChangeNodeColor,
  onChangeBrushColor,
  onChangeBrushSize,
  onChangeHighlighterColor,
  onUpdatePenSettings,
  onToggleStylusOnly,
  onToggleOrbVisible,
  onClearStrokes,
  onOpenInsertImage,
  onExportPdf,
  onOpenPdfImport,
  onUndo,
  onZoomIn,
  onZoomOut,
  onResetView,
  onCancelConnect,
  onManualSync,
  onPublishRoomToCollab,
  onFocusPeerCursor,
}) => {
  const [activeColorTray, setActiveColorTray] = useState<'none' | 'text' | 'node'>('none');
  const [showPenTuning, setShowPenTuning] = useState(false);
  const [showNotebookMenu, setShowNotebookMenu] = useState(false);
  const [showCollabPopover, setShowCollabPopover] = useState(false);
  const [manualSyncing, setManualSyncing] = useState(false);
  const [publishingRoom, setPublishingRoom] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<{
    readonly ok: boolean;
    readonly text: string;
  } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const collabTriggerRef = useRef<HTMLButtonElement | null>(null);
  const collabPopoverRef = useRef<HTMLDivElement | null>(null);
  const notebookTriggerRef = useRef<HTMLButtonElement | null>(null);
  const notebookPopoverRef = useRef<HTMLDivElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (activeTool !== 'brush' && activeTool !== 'highlighter') {
      setShowPenTuning(false);
    }
  }, [activeTool]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!showNotebookMenu) return undefined;
    const handleOutside = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (
        notebookPopoverRef.current?.contains(target) ||
        notebookTriggerRef.current?.contains(target)
      ) {
        return;
      }
      setShowNotebookMenu(false);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowNotebookMenu(false);
    };
    window.addEventListener('pointerdown', handleOutside, true);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('pointerdown', handleOutside, true);
      window.removeEventListener('keydown', handleKey);
    };
  }, [showNotebookMenu]);

  useEffect(() => {
    if (!showCollabPopover) return undefined;
    const handleOutsidePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (
        collabPopoverRef.current?.contains(target) ||
        collabTriggerRef.current?.contains(target)
      ) {
        return;
      }
      setShowCollabPopover(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowCollabPopover(false);
      }
    };
    window.addEventListener('pointerdown', handleOutsidePointerDown, true);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handleOutsidePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [showCollabPopover]);

  const activeFontSize = selectedNode?.fontSize ?? defaultFontSize;
  const activeTextColor = selectedNode?.textColor ?? defaultTextColor;
  const activeNodeColor = selectedNode
    ? normalizeHexColor(selectedNode.nodeColor) ?? ''
    : normalizeHexColor(defaultNodeColor) ?? '';

  const activeTextPreset = useMemo(
    () => INK_TEXT_COLORS.find((item) => colorsMatch(item.hex, activeTextColor)) ?? null,
    [activeTextColor],
  );
  const activeNodePreset = useMemo(
    () => NODE_CARD_COLORS.find((item) => colorsMatch(item.hex, activeNodeColor)) ?? null,
    [activeNodeColor],
  );
  const isCustomTextColor = !activeTextPreset;
  const isCustomNodeColor = Boolean(activeNodeColor) && !activeNodePreset;
  const isCustomBrushColor = !INK_TEXT_COLORS.some((item) => colorsMatch(item.hex, brushColor));
  const isCustomHighlighterColor = !HIGHLIGHTER_COLORS.some((item) =>
    colorsMatch(item.hex, highlighterColor),
  );

  const currentFontIdx = useMemo(() => {
    const exact = FONT_SIZE_OPTIONS.indexOf(activeFontSize);
    if (exact >= 0) return exact;
    let closestIdx = 0;
    let minDiff = Infinity;
    FONT_SIZE_OPTIONS.forEach((size, idx) => {
      const diff = Math.abs(size - activeFontSize);
      if (diff < minDiff) {
        minDiff = diff;
        closestIdx = idx;
      }
    });
    return closestIdx;
  }, [activeFontSize]);

  const canDecreaseFont = currentFontIdx > 0;
  const canIncreaseFont = currentFontIdx < FONT_SIZE_OPTIONS.length - 1;

  const handleDecreaseFont = () => {
    if (!canDecreaseFont) return;
    onChangeFontSize(FONT_SIZE_OPTIONS[currentFontIdx - 1]);
  };

  const handleIncreaseFont = () => {
    if (!canIncreaseFont) return;
    onChangeFontSize(FONT_SIZE_OPTIONS[currentFontIdx + 1]);
  };

  const handleToolSelect = (tool: MindMapTool) => {
    setActiveColorTray('none');
    onChangeTool(tool);
  };

  const handleToggleColorTray = (tray: 'text' | 'node') => {
    if (activeTool === 'brush' || activeTool === 'highlighter' || activeTool === 'eraser') {
      onChangeTool('select');
      setActiveColorTray(tray);
      return;
    }
    setActiveColorTray((prev) => (prev === tray ? 'none' : tray));
  };

  const toolsCopy = APP_COPY.mindMapScene.tools;

  const modeItems: readonly {
    readonly id: MindMapTool;
    readonly label: string;
    readonly icon: React.ReactNode;
  }[] = [
    { id: 'select', label: toolsCopy.select, icon: <MousePointer2 className="w-4 h-4" /> },
    { id: 'marquee', label: '框選複選', icon: <BoxSelect className="w-4 h-4" /> },
    { id: 'brush', label: toolsCopy.brush, icon: <Brush className="w-4 h-4" /> },
    { id: 'highlighter', label: toolsCopy.highlighter, icon: <Highlighter className="w-4 h-4" /> },
    { id: 'eraser', label: toolsCopy.eraser, icon: <Eraser className="w-4 h-4" /> },
    { id: 'connect', label: toolsCopy.connect, icon: <Link2 className="w-4 h-4" /> },
  ];

  const showDrawingSubBar =
    activeTool === 'brush' || activeTool === 'highlighter' || activeTool === 'eraser';
  const showTextColorSubBar = !showDrawingSubBar && activeColorTray === 'text';
  const showNodeColorSubBar = !showDrawingSubBar && activeColorTray === 'node';
  const hasAnySelection = selectedCount >= 1 || selectedStrokeCount >= 1;
  // Keep visible on iPad/tablet after selecting (1+ nodes or 1+ strokes) AND after copying
  // so touch users can always tap Copy / Paste / Recolor / Delete without a hardware keyboard.
  const showMultiSelectSubBar =
    !showDrawingSubBar && !connectStatusText && (hasAnySelection || canPaste);

  const isCollabSignedIn = Boolean(
    cloud.user && (cloud.mode === 'supabase' || cloud.mode === 'backend'),
  );
  const realtimeLive = isCollabSignedIn && isRoomSyncedToCollab && cloud.realtimeStatus === 'connected';
  const realtimeConnecting =
    isCollabSignedIn && isRoomSyncedToCollab && cloud.realtimeStatus === 'connecting';

  // Build deduplicated live online roster (self + remote online peers) and offline roster
  const { resolvedOnlineMembers, offlineMembers, avatarStackMembers } = useMemo(() => {
    const liveList: CollaboratorPresence[] = [];
    const seenOnlineKeys = new Set<string>();
    const onlineUserIds = new Set<string>();

    for (const m of onlineMembers) {
      const key = m.clientId || m.id;
      if (seenOnlineKeys.has(key)) continue;
      seenOnlineKeys.add(key);
      onlineUserIds.add(m.id);
      liveList.push({ ...m, isOnline: true });
    }

    // Ensure current signed-in user appears in online list even before first Presence sync frame
    if (cloud.user && !onlineUserIds.has(cloud.user.id)) {
      onlineUserIds.add(cloud.user.id);
      liveList.unshift({
        id: cloud.user.id,
        clientId: selfClientId,
        name: cloud.user.displayName,
        sealChar: cloud.user.sealChar,
        accentToken: cloud.user.accentToken,
        avatarUrl: cloud.user.avatarUrl,
        isOnline: true,
        activeSubjectId: currentSubjectId,
        activeSubjectName: subjectName,
        activeAction: 'viewing',
        lastSeen: Date.now(),
      });
    }

    // Sort: current user first, then peers in this subject, then peers in other subjects
    liveList.sort((a, b) => {
      const aIsSelf = selfClientId ? a.clientId === selfClientId : a.id === cloud.user?.id;
      const bIsSelf = selfClientId ? b.clientId === selfClientId : b.id === cloud.user?.id;
      if (aIsSelf !== bIsSelf) return aIsSelf ? -1 : 1;
      const aHere = a.activeSubjectId === currentSubjectId ? 1 : 0;
      const bHere = b.activeSubjectId === currentSubjectId ? 1 : 0;
      return bHere - aHere;
    });

    const offline = members.filter((m) => !onlineUserIds.has(m.id));
    const stackSource = liveList.length > 0 ? liveList : members;
    const dedupedStack: CollaboratorPresence[] = [];
    const seenStackUsers = new Set<string>();
    for (const m of stackSource) {
      if (seenStackUsers.has(m.id)) continue;
      seenStackUsers.add(m.id);
      dedupedStack.push(m);
      if (dedupedStack.length >= 3) break;
    }

    return {
      resolvedOnlineMembers: liveList,
      offlineMembers: offline,
      avatarStackMembers: dedupedStack,
    };
  }, [cloud.user, currentSubjectId, members, onlineMembers, selfClientId, subjectName]);

  const handleManualSyncClick = async () => {
    if (!onManualSync || manualSyncing) return;
    setManualSyncing(true);
    setSyncFeedback(null);
    try {
      const res = await onManualSync();
      setSyncFeedback({ ok: res.ok, text: res.message });
    } finally {
      setManualSyncing(false);
    }
  };

  const handlePublishRoomClick = async () => {
    if (!onPublishRoomToCollab || publishingRoom) return;
    setPublishingRoom(true);
    setSyncFeedback(null);
    try {
      const res = await onPublishRoomToCollab();
      setSyncFeedback({ ok: res.ok, text: res.message });
    } finally {
      setPublishingRoom(false);
    }
  };

  const handleCopyGroupCode = async () => {
    if (!groupCode) return;
    try {
      await navigator.clipboard.writeText(groupCode);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = groupCode;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedCode(true);
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedCode(false);
      copyTimerRef.current = null;
    }, 1800);
  };

  const syncDotClass =
    manualSyncing || autoConnectingToCollab || cloud.syncStatus === 'syncing' || realtimeConnecting
      ? 'bg-gold-radiant animate-pulse'
      : realtimeLive || (cloud.mode === 'personal-drive' && cloud.personalDrive.connected)
        ? 'bg-pine-jade'
        : isCollabSignedIn && !isRoomSyncedToCollab
          ? 'bg-gold-deep dark:bg-gold-radiant'
          : cloud.syncStatus === 'error' || cloud.realtimeStatus === 'error'
            ? 'bg-cinnabar'
            : 'bg-ink-mist';

  const shortStatusLabel =
    autoConnectingToCollab
      ? '進入共編中⋯'
      : isCollabSignedIn && !isRoomSyncedToCollab
        ? '同步共編中'
        : realtimeLive
          ? `共編 · ${resolvedOnlineMembers.length} 人`
          : realtimeConnecting
            ? '連線共編⋯'
            : cloud.mode === 'personal-drive' && cloud.personalDrive.connected
              ? '個人雲端'
              : isCollabSignedIn
                ? '重連中'
                : '本機模式';

  return (
    <header
      style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
      className="fixed top-2.5 inset-x-2.5 sm:inset-x-4 z-40 pointer-events-none flex flex-col items-center gap-2"
    >
      {/* Main Floating Nodes Glass Toolbar */}
      <div
        data-mindmap-toolbar-header="true"
        className="pointer-events-auto max-w-full bg-surface/95 dark:bg-night-slate/95 backdrop-blur-md border border-line dark:border-night-line shadow-nodes-pill rounded-2xl px-2 py-1.5"
      >
        <div
          data-mindmap-toolbar-inner="true"
          className="flex flex-nowrap overflow-x-auto no-scrollbar sm:flex-wrap sm:overflow-visible items-center justify-start sm:justify-center gap-x-1 lg:gap-x-1.5 gap-y-1.5"
        >
          {/* 1. Back button + Subject Title */}
          <div className="flex items-center gap-1 lg:gap-1.5 shrink-0 pr-0.5">
            <button
              type="button"
              onClick={onBackToGroup}
              title={`${APP_COPY.mindMapScene.backToIslands}（${groupName}）`}
              aria-label={APP_COPY.mindMapScene.backToIslands}
              className="inline-flex items-center gap-1 lg:gap-1.5 px-2 lg:px-2.5 py-1.5 rounded-xl text-xs sm:text-sm font-medium text-ink dark:text-ink-paper-light bg-paper dark:bg-night-elevated hover:bg-xuan-warm dark:hover:bg-night-border border border-line dark:border-night-border transition-colors duration-150 tactile-press shrink-0"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span className="hidden lg:inline">
                {APP_COPY.mindMapScene.backToIslands}
              </span>
            </button>

            <div className="flex flex-col justify-center px-1 lg:px-1.5 max-w-[84px] sm:max-w-[104px] lg:max-w-[152px]">
              <span className="text-sm sm:text-base font-bold tracking-tight text-ink dark:text-ink-paper-light truncate leading-tight">
                {subjectName}
              </span>
              <span className="text-[10px] text-muted dark:text-ink-mist truncate leading-tight hidden lg:block">
                {groupName}
              </span>
            </div>
          </div>

          <span
            aria-hidden="true"
            className="hidden lg:block w-px h-6 bg-line dark:bg-night-line shrink-0"
          />

          {/* 2. Mode Selector (select, marquee, brush, highlighter, eraser, connect) */}
          <div
            role="toolbar"
            aria-label="繪圖與節點工具列"
            className="flex items-center gap-0.5 bg-paper dark:bg-night-elevated/90 p-0.5 rounded-xl border border-line dark:border-night-line shrink-0"
          >
            {modeItems.map((item) => {
              const isActive = activeTool === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={isActive}
                  title={item.label}
                  onClick={() => handleToolSelect(item.id)}
                  className={`inline-flex items-center gap-1 px-1.5 lg:px-2 py-1.5 rounded-lg text-xs font-medium shrink-0 transition-colors duration-150 ${
                    isActive
                      ? item.id === 'connect'
                        ? 'bg-blueStroke text-surface shadow-sm'
                        : 'bg-ink text-surface dark:bg-rootStroke dark:text-night-ink shadow-sm'
                      : 'text-muted dark:text-ink-paper-light/80 hover:bg-surface dark:hover:bg-night-slate'
                  }`}
                >
                  {item.icon}
                  <span className="hidden 2xl:inline">{item.label}</span>
                </button>
              );
            })}
          </div>

          <span
            aria-hidden="true"
            className="hidden lg:block w-px h-6 bg-line dark:bg-night-line shrink-0"
          />

          {/* 3. Typography Controls: Font Size (A- / px / A+) + Text Color Swatch Toggle */}
          <div className="flex items-center gap-1 shrink-0">
            <div className="flex items-center rounded-xl bg-paper dark:bg-night-elevated/90 border border-line dark:border-night-line p-0.5">
              <button
                type="button"
                disabled={!canDecreaseFont}
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleDecreaseFont}
                title="縮小字級"
                aria-label="縮小字級"
                className="px-1.5 py-1 rounded-lg text-xs font-semibold text-ink dark:text-ink-paper-light hover:bg-surface dark:hover:bg-night-slate disabled:opacity-35"
              >
                A-
              </button>
              <span
                title={selectedNode ? '目前選取節點字級' : '新節點預設字級'}
                className="px-0.5 lg:px-1 text-[11px] font-mono tabular-nums text-muted dark:text-ink-mist min-w-[24px] lg:min-w-[28px] text-center"
              >
                {activeFontSize}
              </span>
              <button
                type="button"
                disabled={!canIncreaseFont}
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleIncreaseFont}
                title="放大字級"
                aria-label="放大字級"
                className="px-1.5 py-1 rounded-lg text-xs font-semibold text-ink dark:text-ink-paper-light hover:bg-surface dark:hover:bg-night-slate disabled:opacity-35"
              >
                A+
              </button>
            </div>

            <button
              type="button"
              data-text-color-trigger="true"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleToggleColorTray('text')}
              aria-expanded={showTextColorSubBar}
              aria-label="文字顏色與調色盤"
              title={`文字顏色：${activeTextPreset ? activeTextPreset.name : activeTextColor.toUpperCase()}`}
              className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-xl border text-xs shrink-0 transition-colors duration-150 ${
                showTextColorSubBar
                  ? 'border-rootStroke bg-rootFill/60 dark:bg-night-elevated text-ink dark:text-ink-paper-light'
                  : 'border-line dark:border-night-border bg-paper dark:bg-night-elevated/90 text-ink dark:text-ink-paper-light hover:border-borderStrong'
              }`}
            >
              <span className="flex flex-col items-center justify-center leading-none">
                <span className="text-[12px] font-bold tracking-tight">A</span>
                <span
                  style={{ backgroundColor: activeTextColor }}
                  className="w-4 h-[3px] rounded-full mt-0.5 border border-ink/15 dark:border-surface/30"
                />
              </span>
              <span className="hidden 2xl:inline">
                {activeTextPreset ? activeTextPreset.name : '自訂字色'}
              </span>
            </button>

            <button
              type="button"
              data-node-color-trigger="true"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleToggleColorTray('node')}
              aria-expanded={showNodeColorSubBar}
              aria-label="節點底色與調色盤"
              title={`節點底色：${activeNodeColor ? (activeNodePreset?.name ?? activeNodeColor) : '預設'}`}
              className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-xl border text-xs shrink-0 transition-colors duration-150 ${
                showNodeColorSubBar
                  ? 'border-rootStroke bg-rootFill/60 dark:bg-night-elevated text-ink dark:text-ink-paper-light'
                  : 'border-line dark:border-night-border bg-paper dark:bg-night-elevated/90 text-ink dark:text-ink-paper-light hover:border-borderStrong'
              }`}
            >
              <span className="flex flex-col items-center justify-center leading-none">
                <PaintBucket className="w-3.5 h-3.5 shrink-0" />
                <span
                  style={activeNodeColor ? { backgroundColor: activeNodeColor } : undefined}
                  className={`w-4 h-[3px] rounded-full mt-0.5 ${
                    activeNodeColor
                      ? 'border border-ink/15 dark:border-surface/30'
                      : 'bg-rootFill border border-rootStroke/70'
                  }`}
                />
              </span>
              <span className="hidden 2xl:inline">
                {activeNodeColor ? (activeNodePreset?.name ?? '自訂底色') : '節點底色'}
              </span>
            </button>
          </div>

          <span
            aria-hidden="true"
            className="hidden lg:block w-px h-6 bg-line dark:bg-night-line shrink-0"
          />

          {/* 4. Add Core Root Node + Insert Image + AI PDF Import + Export PDF */}
          <div className="flex items-center gap-1 shrink-0">
            {onAddCoreNode && (
              <button
                type="button"
                onClick={onAddCoreNode}
                title="新增核心點（獨立初始節點）"
                aria-label="新增核心點"
                className="inline-flex items-center gap-1 px-1.5 lg:px-2 py-1.5 rounded-xl text-xs font-medium text-ink dark:text-ink-paper-light bg-rootFill/75 dark:bg-night-elevated hover:bg-rootFill dark:hover:bg-night-border border border-rootStroke/60 transition-colors duration-150 tactile-press shrink-0"
              >
                <PlusCircle className="w-4 h-4 text-gold-deep dark:text-rootStroke shrink-0" />
                <span className="hidden xl:inline">核心點</span>
              </button>
            )}

            {onAddNotebook && (
              <button
                ref={notebookTriggerRef}
                type="button"
                data-add-notebook-btn="true"
                aria-expanded={showNotebookMenu}
                onClick={() => setShowNotebookMenu((prev) => !prev)}
                title="新增筆記本模板（自由打字，不受心智圖節點拘束）"
                aria-label="新增筆記本模板"
                className={`inline-flex items-center gap-1 px-1.5 lg:px-2 py-1.5 rounded-xl text-xs font-medium border transition-colors duration-150 tactile-press shrink-0 ${
                  showNotebookMenu
                    ? 'bg-sageFill/90 dark:bg-sageStroke/25 border-sageStroke/60 text-sageStroke dark:text-highlight-celadon'
                    : 'text-ink dark:text-ink-paper-light bg-paper/75 dark:bg-night-elevated hover:bg-paper dark:hover:bg-night-border border-line dark:border-night-border'
                }`}
              >
                <NotebookPen className="w-4 h-4 text-sageStroke dark:text-highlight-celadon shrink-0" />
                <span className="hidden xl:inline">筆記本</span>
              </button>
            )}

            {onRequestRearrange && (
              <button
                type="button"
                data-rearrange-btn="true"
                onClick={onRequestRearrange}
                title={
                  selectedCount > 0
                    ? `重新排列已選取的 ${selectedCount} 個節點範圍（點擊後會再次確認）`
                    : '一鍵重新排列整張心智圖（若有框選節點則只重排範圍內）'
                }
                aria-label={selectedCount > 0 ? '重排已選取範圍' : '一鍵重新排列'}
                className={`inline-flex items-center gap-1 px-1.5 lg:px-2 py-1.5 rounded-xl text-xs font-medium border transition-colors duration-150 tactile-press shrink-0 ${
                  selectedCount > 0
                    ? 'bg-rootFill/75 dark:bg-rootStroke/20 border-rootStroke/60 text-gold-deep dark:text-gold-glow'
                    : 'text-ink dark:text-ink-paper-light hover:bg-paper dark:hover:bg-night-elevated border-transparent hover:border-line dark:hover:border-night-border'
                }`}
              >
                <LayoutList className="w-4 h-4 shrink-0" />
                <span className="hidden 2xl:inline">
                  {selectedCount > 0 ? '重排範圍' : '重排'}
                </span>
              </button>
            )}

            {onToggleOrbVisible && (
              <button
                type="button"
                data-orb-visibility-btn="true"
                aria-pressed={orbVisible}
                onClick={onToggleOrbVisible}
                title={orbVisible ? '隱藏觸控筆快捷切換球' : '顯示觸控筆快捷切換球'}
                aria-label="切換快捷球顯示"
                className={`inline-flex items-center gap-1 px-1.5 lg:px-2 py-1.5 rounded-xl text-xs font-medium border transition-colors duration-150 tactile-press shrink-0 ${
                  orbVisible
                    ? 'bg-sageFill/80 dark:bg-sageStroke/20 border-sageStroke/50 text-sageStroke dark:text-highlight-celadon'
                    : 'text-muted dark:text-ink-mist border-transparent hover:bg-paper dark:hover:bg-night-elevated hover:border-line dark:hover:border-night-border'
                }`}
              >
                <CircleDot className="w-4 h-4 shrink-0" />
                <span className="hidden 2xl:inline">快捷球</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenInsertImage}
              title={toolsCopy.addImage}
              className="inline-flex items-center gap-1 px-1.5 lg:px-2 py-1.5 rounded-xl text-xs font-medium text-ink dark:text-ink-paper-light hover:bg-paper dark:hover:bg-night-elevated border border-transparent hover:border-line dark:hover:border-night-border transition-colors duration-150 tactile-press shrink-0"
            >
              <ImagePlus className="w-4 h-4 text-muted dark:text-ink-mist shrink-0" />
              <span className="hidden xl:inline">{toolsCopy.addImage}</span>
            </button>

            <button
              type="button"
              onClick={onOpenPdfImport}
              title={toolsCopy.importPdf}
              className="inline-flex items-center gap-1 px-1.5 lg:px-2 py-1.5 rounded-xl text-xs font-medium text-gold-deep dark:text-gold-glow bg-rootFill/70 dark:bg-rootStroke/20 hover:bg-rootFill dark:hover:bg-rootStroke/30 border border-rootStroke/50 transition-colors duration-150 tactile-press shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden md:inline lg:hidden">AI</span>
              <span className="hidden lg:inline 2xl:hidden">AI PDF</span>
              <span className="hidden 2xl:inline">{toolsCopy.importPdf}</span>
            </button>

            <button
              type="button"
              disabled={isExportingPdf}
              onClick={onExportPdf}
              title={toolsCopy.exportPdf}
              className="inline-flex items-center gap-1 px-1.5 lg:px-2 py-1.5 rounded-xl text-xs font-medium text-ink dark:text-ink-paper-light hover:bg-paper dark:hover:bg-night-elevated border border-line dark:border-night-border disabled:opacity-55 transition-colors duration-150 tactile-press shrink-0"
            >
              {isExportingPdf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-gold-deep dark:text-rootStroke shrink-0" />
              ) : (
                <FileDown className="w-3.5 h-3.5 text-danger dark:text-danger-soft shrink-0" />
              )}
              <span className="hidden xl:inline 2xl:hidden">匯出</span>
              <span className="hidden 2xl:inline">{toolsCopy.exportPdf}</span>
            </button>
          </div>

          <span
            aria-hidden="true"
            className="hidden lg:block w-px h-6 bg-line dark:bg-night-line shrink-0"
          />

          {/* 5. Undo & Zoom Controls */}
          <div className="flex items-center gap-0.5 lg:gap-1 shrink-0">
            <button
              type="button"
              disabled={!canUndo}
              onClick={onUndo}
              title={`${toolsCopy.undo} (Ctrl+Z)`}
              aria-label={toolsCopy.undo}
              className="p-1.5 rounded-xl text-ink dark:text-ink-paper-light hover:bg-paper dark:hover:bg-night-elevated disabled:opacity-35"
            >
              <Undo2 className="w-4 h-4" />
            </button>

            <div className="flex items-center rounded-xl bg-paper dark:bg-night-elevated/90 border border-line dark:border-night-line p-0.5">
              <button
                type="button"
                onClick={onZoomOut}
                title="縮小畫布"
                aria-label="縮小畫布"
                className="p-1 rounded-lg text-muted dark:text-ink-paper-light hover:bg-surface dark:hover:bg-night-slate"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onResetView}
                title="重設為 100% 並置中"
                className="px-0.5 lg:px-1 py-0.5 text-[11px] font-mono tabular-nums text-ink dark:text-ink-paper-light hover:text-gold-deep dark:hover:text-rootStroke min-w-[36px] lg:min-w-[40px]"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={onZoomIn}
                title="放大畫布"
                aria-label="放大畫布"
                className="p-1 rounded-lg text-muted dark:text-ink-paper-light hover:bg-surface dark:hover:bg-night-slate"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={onResetView}
              title={toolsCopy.recenter}
              aria-label={toolsCopy.recenter}
              className="p-1.5 rounded-xl text-muted dark:text-ink-mist hover:text-ink dark:hover:text-ink-paper-light hover:bg-paper dark:hover:bg-night-elevated"
            >
              <LocateFixed className="w-4 h-4" />
            </button>
          </div>

          <span
            aria-hidden="true"
            className="hidden sm:block w-px h-6 bg-line dark:bg-night-line shrink-0"
          />

          {/* 6. Interactive Live Collaborators & Sync Status Trigger Button */}
          <button
            ref={collabTriggerRef}
            type="button"
            data-toolbar-collaborators="true"
            aria-haspopup="dialog"
            aria-expanded={showCollabPopover}
            aria-label={`檢視在線協作者與同步狀態（${shortStatusLabel}）`}
            title="點擊查看在線成員、活動位置與手動同步"
            onClick={() => {
              setSyncFeedback(null);
              setShowCollabPopover((prev) => !prev);
            }}
            className={`flex items-center gap-1.5 px-2 py-1 rounded-full border shrink-0 transition-colors duration-150 cursor-pointer tactile-press ${
              showCollabPopover
                ? 'bg-rootFill/75 dark:bg-night-border border-rootStroke text-ink dark:text-ink-paper-light'
                : 'bg-paper dark:bg-night-elevated/90 border-line dark:border-night-border hover:border-borderStrong text-ink dark:text-ink-paper-light'
            }`}
          >
            <div className="flex items-center -space-x-1.5">
              {avatarStackMembers.length > 0 ? (
                avatarStackMembers.map((member) => (
                  <span
                    key={member.clientId || member.id}
                    className={`w-5 h-5 rounded-full text-[10px] font-semibold flex items-center justify-center overflow-hidden ring-2 ${
                      member.isOnline
                        ? 'ring-pine-jade/85 dark:ring-highlight-celadon/80'
                        : 'ring-surface dark:ring-night-slate opacity-75'
                    } ${getSealAccentClass(member.accentToken)}`}
                  >
                    {member.avatarUrl ? (
                      <img
                        src={member.avatarUrl}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      member.sealChar
                    )}
                  </span>
                ))
              ) : (
                <span className="w-5 h-5 rounded-full bg-surface dark:bg-night-slate border border-line dark:border-night-border flex items-center justify-center text-muted dark:text-ink-mist">
                  <Users className="w-3 h-3" />
                </span>
              )}
            </div>
            <div className="flex items-center gap-1 text-[11px] font-medium text-muted dark:text-ink-mist whitespace-nowrap">
              <span className={`w-2 h-2 rounded-full shrink-0 ${syncDotClass}`} />
              {resolvedOnlineMembers.length > 0 && realtimeLive && (
                <span className="font-mono tabular-nums text-ink dark:text-ink-paper-light 2xl:hidden">
                  {resolvedOnlineMembers.length}
                </span>
              )}
              <span className="hidden 2xl:inline text-ink dark:text-ink-paper-light">
                {shortStatusLabel}
              </span>
            </div>
          </button>
        </div>
      </div>

      {/* Contextual Sub-Bar: Brush / Highlighter / Eraser OR Text / Node Color Swatches & Color Wheel */}
      {showDrawingSubBar && (
        <div className="pointer-events-auto flex flex-col items-center gap-1.5 max-w-full">
          <div
            key={`subbar-${activeTool}`}
            data-drawing-subbar={activeTool}
            className="max-w-full flex flex-wrap items-center justify-center gap-2 px-3.5 py-1.5 rounded-2xl sm:rounded-full bg-surface/95 dark:bg-night-slate/95 backdrop-blur-md border border-line dark:border-night-line shadow-nodes-pill"
          >
            {activeTool === 'brush' && (
              <>
                {/* GoodNotes Pen Style Selector */}
                {penSettings && onUpdatePenSettings && (
                  <>
                    <div className="flex items-center gap-0.5 p-0.5 rounded-full bg-paper dark:bg-night-elevated border border-line dark:border-night-border">
                      {(
                        [
                          { id: 'fountain', label: '鋼筆' },
                          { id: 'ball', label: '原子筆' },
                          { id: 'brush', label: '畫筆' },
                        ] as const
                      ).map((opt) => {
                        const active = penSettings.style === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            data-pen-style={opt.id}
                            onClick={() => onUpdatePenSettings({ style: opt.id })}
                            className={`px-2 py-0.5 rounded-full text-[11.5px] font-medium transition-colors ${
                              active
                                ? 'bg-ink text-surface dark:bg-rootStroke dark:text-night-ink'
                                : 'text-muted dark:text-ink-mist hover:text-ink dark:hover:text-ink-paper-light'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                    <span
                      aria-hidden="true"
                      className="hidden sm:block w-px h-4 bg-line dark:bg-night-line"
                    />
                  </>
                )}

                <div className="flex flex-wrap items-center justify-center gap-1.5">
                  {INK_TEXT_COLORS.map((color) => {
                    const isPicked = colorsMatch(brushColor, color.hex);
                    return (
                      <button
                        key={color.id}
                        type="button"
                        onClick={() => onChangeBrushColor(color.hex)}
                        title={color.name}
                        aria-label={`畫筆顏色：${color.name}`}
                        style={{ backgroundColor: color.hex }}
                        className={`w-5 h-5 rounded-full transition-transform duration-150 ${
                          isPicked
                            ? 'ring-2 ring-offset-2 ring-rootStroke ring-offset-surface dark:ring-offset-night-slate scale-105'
                            : 'border border-borderStrong hover:opacity-85'
                        }`}
                      />
                    );
                  })}
                  <ColorWheelPickerPill
                    value={colorStringToHexInput(brushColor, '#221F1D')}
                    isCustomActive={isCustomBrushColor}
                    displayHex={brushColor.toUpperCase()}
                    title="開啟畫筆自訂調色盤"
                    ariaLabel="自訂畫筆顏色調色盤"
                    pickerTestKey="brush"
                    onChange={onChangeBrushColor}
                  />
                </div>

                <span
                  aria-hidden="true"
                  className="hidden sm:block w-px h-4 bg-line dark:bg-night-line"
                />

                {/* 3 Quick Thickness Presets + Current Size */}
                <div className="flex items-center gap-1">
                  {(penSettings?.presets ?? BRUSH_SIZE_OPTIONS.map((o) => o.size)).map((sz, idx) => {
                    const isPicked = Math.abs(brushSize - sz) < 0.25;
                    return (
                      <button
                        key={`preset-${idx}`}
                        type="button"
                        onClick={() => {
                          onChangeBrushSize(sz);
                          onUpdatePenSettings?.({ size: sz });
                        }}
                        title={`快速筆寬 ${sz}px`}
                        className={`min-w-[30px] px-2 py-0.5 rounded-full text-[11px] font-mono tabular-nums font-medium transition-colors ${
                          isPicked
                            ? 'bg-ink text-surface dark:bg-rootStroke dark:text-night-ink'
                            : 'text-muted dark:text-ink-paper-light hover:bg-paper dark:hover:bg-night-elevated'
                        }`}
                      >
                        {sz}
                      </button>
                    );
                  })}
                </div>

                {penSettings && onUpdatePenSettings && (
                  <button
                    type="button"
                    data-pen-tuning-toggle="true"
                    aria-expanded={showPenTuning}
                    onClick={() => setShowPenTuning((prev) => !prev)}
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs border transition-colors tactile-press ${
                      showPenTuning
                        ? 'bg-rootFill/80 dark:bg-rootStroke/25 border-rootStroke text-ink dark:text-ink-paper-light font-semibold'
                        : 'bg-paper dark:bg-night-elevated border-line dark:border-night-border text-muted dark:text-ink-mist hover:text-ink dark:hover:text-ink-paper-light'
                    }`}
                  >
                    <SlidersHorizontal className="w-3 h-3" />
                    <span>微調</span>
                  </button>
                )}
              </>
            )}

            {activeTool === 'highlighter' && (
              <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
                <span className="text-[11px] text-muted dark:text-ink-mist">螢光</span>
                {HIGHLIGHTER_COLORS.map((color) => {
                  const isPicked = colorsMatch(highlighterColor, color.hex);
                  return (
                    <button
                      key={color.id}
                      type="button"
                      onClick={() => onChangeHighlighterColor(color.hex)}
                      title={color.name}
                      aria-label={color.name}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs border ${
                        isPicked
                          ? 'border-rootStroke bg-rootFill/60 dark:bg-night-elevated text-ink dark:text-ink-paper-light font-medium'
                          : 'border-line dark:border-night-border text-muted dark:text-ink-mist hover:border-borderStrong'
                      }`}
                    >
                      <span
                        className={`w-3.5 h-3.5 rounded-full ${color.swatchClass} border border-borderStrong`}
                      />
                      <span className="hidden sm:inline">{color.name}</span>
                    </button>
                  );
                })}
                <ColorWheelPickerPill
                  value={colorStringToHexInput(highlighterColor, '#F7E38C')}
                  isCustomActive={isCustomHighlighterColor}
                  displayHex={colorStringToHexInput(highlighterColor, '#F7E38C').toUpperCase()}
                  title="開啟螢光筆自訂調色盤"
                  ariaLabel="自訂螢光筆顏色調色盤"
                  pickerTestKey="highlighter"
                  onChange={(hex) => onChangeHighlighterColor(hexToHighlighterRgba(hex, 0.52))}
                />
                {penSettings && onUpdatePenSettings && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdatePenSettings({
                          highlighterAutoStraight: !penSettings.highlighterAutoStraight,
                        })
                      }
                      className={`px-2.5 py-0.5 rounded-full text-xs border transition-colors tactile-press ${
                        penSettings.highlighterAutoStraight
                          ? 'bg-sageFill dark:bg-sageStroke/25 border-sageStroke/60 text-sageStroke dark:text-highlight-celadon font-semibold'
                          : 'bg-paper dark:bg-night-elevated border-line dark:border-night-border text-muted dark:text-ink-mist'
                      }`}
                      title="開啟後畫螢光筆停頓一下會自動拉成水平／斜直線"
                    >
                      自動拉直
                    </button>
                    <button
                      type="button"
                      data-pen-tuning-toggle="true"
                      aria-expanded={showPenTuning}
                      onClick={() => setShowPenTuning((prev) => !prev)}
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs border transition-colors tactile-press ${
                        showPenTuning
                          ? 'bg-rootFill/80 dark:bg-rootStroke/25 border-rootStroke text-ink dark:text-ink-paper-light font-semibold'
                          : 'bg-paper dark:bg-night-elevated border-line dark:border-night-border text-muted dark:text-ink-mist hover:text-ink dark:hover:text-ink-paper-light'
                      }`}
                    >
                      <SlidersHorizontal className="w-3 h-3" />
                      <span>微調</span>
                    </button>
                  </>
                )}
              </div>
            )}

            {activeTool === 'eraser' && (
              <span className="text-xs text-muted dark:text-ink-mist px-1">
                按住並滑過畫筆或螢光筆跡即可局部擦除
              </span>
            )}

            {onToggleStylusOnly && (
              <>
                <span
                  aria-hidden="true"
                  className="w-px h-4 bg-line dark:bg-night-line"
                />
                <button
                  type="button"
                  data-stylus-only-toggle="true"
                  aria-pressed={stylusOnly}
                  onClick={onToggleStylusOnly}
                  title={
                    stylusOnly
                      ? '目前僅限觸控筆書寫（防手掌誤觸，手指可滑動畫布；電腦滑鼠照常）。點擊可改為允許手指書寫'
                      : '目前允許手指與觸控筆書寫。點擊開啟「僅觸控筆」徹底防止手掌誤觸'
                  }
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs border transition-colors duration-150 tactile-press ${
                    stylusOnly
                      ? 'bg-sageFill dark:bg-sageStroke/25 border-sageStroke/60 text-sageStroke dark:text-highlight-celadon font-semibold'
                      : 'bg-paper dark:bg-night-elevated border-line dark:border-night-border text-muted dark:text-ink-mist hover:text-ink dark:hover:text-ink-paper-light'
                  }`}
                >
                  <PenTool className="w-3 h-3" />
                  <span>{stylusOnly ? '僅觸控筆' : '手指可畫'}</span>
                </button>
              </>
            )}

            {strokeCount > 0 && (
              <>
                <span
                  aria-hidden="true"
                  className="w-px h-4 bg-line dark:bg-night-line"
                />
                <button
                  type="button"
                  onClick={onClearStrokes}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs text-danger dark:text-danger-soft hover:bg-danger/10 transition-colors duration-150 tactile-press"
                >
                  <Trash2 className="w-3 h-3" />
                  {toolsCopy.clearInk}
                </button>
              </>
            )}
          </div>

          {/* GoodNotes Fine-Tuning Panel (Brush / Highlighter) */}
          {showPenTuning && penSettings && onUpdatePenSettings && (activeTool === 'brush' || activeTool === 'highlighter') && (
            <div
              data-pen-tuning-panel="true"
              className="w-[320px] sm:w-[440px] max-w-[94vw] rounded-2xl p-3.5 bg-surface/95 dark:bg-night-slate/95 backdrop-blur-md border border-line dark:border-night-line shadow-nodes-card text-xs text-ink dark:text-ink-paper-light space-y-2.5"
            >
              {activeTool === 'brush' ? (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
                    <label className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-muted dark:text-ink-mist">筆寬</span>
                        <span className="font-mono tabular-nums font-semibold">{penSettings.size.toFixed(1)} px</span>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={24}
                        step={0.5}
                        value={penSettings.size}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          onChangeBrushSize(val);
                          onUpdatePenSettings({ size: val });
                        }}
                        className="w-full accent-ink dark:accent-rootStroke"
                      />
                    </label>

                    <label className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-muted dark:text-ink-mist">不透明度</span>
                        <span className="font-mono tabular-nums font-semibold">{Math.round(penSettings.opacity * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={15}
                        max={100}
                        step={5}
                        value={Math.round(penSettings.opacity * 100)}
                        onChange={(e) =>
                          onUpdatePenSettings({ opacity: Number(e.target.value) / 100 })
                        }
                        className="w-full accent-ink dark:accent-rootStroke"
                      />
                    </label>

                    <label className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-muted dark:text-ink-mist">筆尖尖度（筆鋒）</span>
                        <span className="font-mono tabular-nums font-semibold">{Math.round(penSettings.tipSharpness * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        value={Math.round(penSettings.tipSharpness * 100)}
                        onChange={(e) =>
                          onUpdatePenSettings({ tipSharpness: Number(e.target.value) / 100 })
                        }
                        className="w-full accent-ink dark:accent-rootStroke"
                      />
                    </label>

                    <label className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-muted dark:text-ink-mist">壓力靈敏度</span>
                        <span className="font-mono tabular-nums font-semibold">{Math.round(penSettings.pressureSensitivity * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        value={Math.round(penSettings.pressureSensitivity * 100)}
                        onChange={(e) =>
                          onUpdatePenSettings({
                            pressureSensitivity: Number(e.target.value) / 100,
                          })
                        }
                        className="w-full accent-ink dark:accent-rootStroke"
                      />
                    </label>

                    <label className="space-y-1 sm:col-span-2">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-muted dark:text-ink-mist">線條防抖平滑度</span>
                        <span className="font-mono tabular-nums font-semibold">{Math.round(penSettings.stabilization * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        value={Math.round(penSettings.stabilization * 100)}
                        onChange={(e) =>
                          onUpdatePenSettings({ stabilization: Number(e.target.value) / 100 })
                        }
                        className="w-full accent-ink dark:accent-rootStroke"
                      />
                    </label>
                  </div>

                  {/* GoodNotes Gesture Switches */}
                  <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-line/70 dark:border-night-line">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdatePenSettings({ autoStraightLine: !penSettings.autoStraightLine })
                      }
                      className={`px-2.5 py-1 rounded-full text-[11.5px] border transition-colors ${
                        penSettings.autoStraightLine
                          ? 'bg-sageFill dark:bg-sageStroke/25 border-sageStroke/60 text-sageStroke dark:text-highlight-celadon font-semibold'
                          : 'bg-paper dark:bg-night-elevated border-line dark:border-night-border text-muted dark:text-ink-mist'
                      }`}
                    >
                      停頓自動拉直線：{penSettings.autoStraightLine ? '開' : '關'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdatePenSettings({ scribbleToErase: !penSettings.scribbleToErase })
                      }
                      className={`px-2.5 py-1 rounded-full text-[11.5px] border transition-colors ${
                        penSettings.scribbleToErase
                          ? 'bg-sageFill dark:bg-sageStroke/25 border-sageStroke/60 text-sageStroke dark:text-highlight-celadon font-semibold'
                          : 'bg-paper dark:bg-night-elevated border-line dark:border-night-border text-muted dark:text-ink-mist'
                      }`}
                    >
                      來回塗抹擦除：{penSettings.scribbleToErase ? '開' : '關'}
                    </button>
                  </div>
                </>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
                  <label className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-muted dark:text-ink-mist">螢光筆寬度</span>
                      <span className="font-mono tabular-nums font-semibold">{penSettings.highlighterSize} px</span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={44}
                      step={2}
                      value={penSettings.highlighterSize}
                      onChange={(e) =>
                        onUpdatePenSettings({ highlighterSize: Number(e.target.value) })
                      }
                      className="w-full accent-ink dark:accent-rootStroke"
                    />
                  </label>
                  <label className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-muted dark:text-ink-mist">螢光透明度</span>
                      <span className="font-mono tabular-nums font-semibold">{Math.round(penSettings.highlighterOpacity * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={15}
                      max={85}
                      step={5}
                      value={Math.round(penSettings.highlighterOpacity * 100)}
                      onChange={(e) =>
                        onUpdatePenSettings({
                          highlighterOpacity: Number(e.target.value) / 100,
                        })
                      }
                      className="w-full accent-ink dark:accent-rootStroke"
                    />
                  </label>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {showTextColorSubBar && (
        <div
          key="subbar-text-color"
          data-text-color-subbar="true"
          className="pointer-events-auto max-w-full flex flex-wrap items-center justify-center gap-1.5 sm:gap-2 px-3.5 py-1.5 rounded-2xl sm:rounded-full bg-surface/95 dark:bg-night-slate/95 backdrop-blur-md border border-line dark:border-night-line shadow-nodes-pill"
        >
          <span className="text-[11px] text-muted dark:text-ink-mist">
            {selectedCount > 1
              ? `批次調整 ${selectedCount} 個節點字色`
              : selectedNode
                ? '節點文字色'
                : '預設文字色'}
          </span>
          {INK_TEXT_COLORS.map((color) => {
            const isPicked = colorsMatch(activeTextColor, color.hex);
            return (
              <button
                key={color.id}
                type="button"
                data-text-color-swatch={color.id}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onChangeTextColor(color.hex)}
                title={color.name}
                aria-label={`文字顏色：${color.name}`}
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs border transition-colors duration-150 ${
                  isPicked
                    ? 'border-rootStroke bg-rootFill/60 dark:bg-night-elevated text-ink dark:text-ink-paper-light font-medium'
                    : 'border-transparent hover:bg-paper dark:hover:bg-night-elevated text-muted dark:text-ink-mist'
                }`}
              >
                <span
                  style={{ backgroundColor: color.hex }}
                  className="w-3.5 h-3.5 rounded-full border border-borderStrong shrink-0"
                />
                <span className="hidden lg:inline">{color.name}</span>
              </button>
            );
          })}
          <span aria-hidden="true" className="hidden sm:block w-px h-4 bg-line dark:bg-night-line" />
          <ColorWheelPickerPill
            value={colorStringToHexInput(activeTextColor, '#221F1D')}
            isCustomActive={isCustomTextColor}
            displayHex={activeTextColor.toUpperCase()}
            title="開啟文字自訂調色盤"
            ariaLabel="自訂文字顏色調色盤"
            pickerTestKey="text"
            onChange={onChangeTextColor}
          />
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setActiveColorTray('none')}
            aria-label="關閉文字色盤"
            title="關閉"
            className="w-6 h-6 rounded-full inline-flex items-center justify-center text-muted hover:text-ink dark:hover:text-ink-paper-light hover:bg-paper dark:hover:bg-night-elevated transition-colors duration-150"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {showNodeColorSubBar && (
        <div
          key="subbar-node-color"
          data-node-color-subbar="true"
          className="pointer-events-auto max-w-full flex flex-wrap items-center justify-center gap-1.5 sm:gap-2 px-3.5 py-1.5 rounded-2xl sm:rounded-full bg-surface/95 dark:bg-night-slate/95 backdrop-blur-md border border-line dark:border-night-line shadow-nodes-pill"
        >
          <span className="text-[11px] text-muted dark:text-ink-mist">
            {selectedCount > 1
              ? `批次調整 ${selectedCount} 個節點底色`
              : selectedNode
                ? '節點底色'
                : '預設節點底色'}
          </span>
          {NODE_CARD_COLORS.map((color) => {
            const isDefault = color.hex === '';
            const isPicked = isDefault
              ? !activeNodeColor
              : colorsMatch(activeNodeColor, color.hex);

            if (isDefault) {
              return (
                <button
                  key={color.id}
                  type="button"
                  data-node-color-swatch={color.id}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => onChangeNodeColor('')}
                  title="恢復預設節點底色"
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs border transition-colors duration-150 ${
                    isPicked
                      ? 'border-rootStroke bg-rootFill/60 dark:bg-night-elevated text-ink dark:text-ink-paper-light font-medium'
                      : 'border-line dark:border-night-border hover:bg-paper dark:hover:bg-night-elevated text-muted dark:text-ink-mist'
                  }`}
                >
                  <span className="w-3.5 h-3.5 rounded-full bg-surface dark:bg-night-slate border border-rootStroke/80 shrink-0" />
                  <span>{color.name}</span>
                </button>
              );
            }

            return (
              <button
                key={color.id}
                type="button"
                data-node-color-swatch={color.id}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onChangeNodeColor(color.hex)}
                title={`節點底色：${color.name}`}
                aria-label={`節點底色：${color.name}`}
                style={{ backgroundColor: color.hex }}
                className={`w-5 h-5 rounded-full transition-transform duration-150 shrink-0 ${
                  isPicked
                    ? 'ring-2 ring-offset-2 ring-rootStroke ring-offset-surface dark:ring-offset-night-slate scale-105'
                    : 'border border-borderStrong hover:opacity-85'
                }`}
              />
            );
          })}
          <span aria-hidden="true" className="hidden sm:block w-px h-4 bg-line dark:bg-night-line" />
          <ColorWheelPickerPill
            value={colorStringToHexInput(
              activeNodeColor || (selectedNode?.isRoot ? '#FCF0CE' : '#FFFFFF'),
              '#FCF0CE',
            )}
            isCustomActive={isCustomNodeColor}
            displayHex={activeNodeColor || undefined}
            title="開啟節點底色自訂調色盤"
            ariaLabel="自訂節點底色調色盤"
            pickerTestKey="node"
            onChange={onChangeNodeColor}
          />
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setActiveColorTray('none')}
            aria-label="關閉節點色盤"
            title="關閉"
            className="w-6 h-6 rounded-full inline-flex items-center justify-center text-muted hover:text-ink dark:hover:text-ink-paper-light hover:bg-paper dark:hover:bg-night-elevated transition-colors duration-150"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Notebook Template Picker Popover */}
      {showNotebookMenu && onAddNotebook && (
        <div
          ref={notebookPopoverRef}
          role="dialog"
          aria-label="選擇筆記本模板"
          data-notebook-template-menu="true"
          onPointerDown={(e) => e.stopPropagation()}
          className="pointer-events-auto max-w-[94vw] w-[320px] rounded-2xl bg-surface/95 dark:bg-night-slate/95 backdrop-blur-md border border-line dark:border-night-line shadow-nodes-modal p-2.5 space-y-1.5 text-left"
        >
          <div className="flex items-center justify-between px-1.5 py-0.5">
            <span className="text-xs font-semibold text-ink dark:text-ink-paper-light">
              新增自由筆記本模板
            </span>
            <button
              type="button"
              onClick={() => setShowNotebookMenu(false)}
              aria-label="關閉筆記本選單"
              className="w-6 h-6 rounded-lg inline-flex items-center justify-center text-muted hover:text-ink dark:text-ink-mist dark:hover:text-ink-paper-light hover:bg-paper dark:hover:bg-night-elevated"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="space-y-1">
            {NOTEBOOK_PAPER_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                data-notebook-preset={preset.id}
                onClick={() => {
                  onAddNotebook(preset.id);
                  setShowNotebookMenu(false);
                }}
                className="w-full text-left flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl hover:bg-paper dark:hover:bg-night-elevated border border-transparent hover:border-line dark:hover:border-night-border transition-colors tactile-press"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-ink dark:text-ink-paper-light">
                    {preset.label}
                  </p>
                  <p className="text-[11px] text-muted dark:text-ink-mist truncate">
                    {preset.desc}
                  </p>
                </div>
                <span className="shrink-0 text-[11px] font-medium text-sageStroke dark:text-highlight-celadon bg-sageFill/70 dark:bg-sageStroke/20 px-2 py-0.5 rounded-full">
                  新增
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Marquee Selection Hint Banner */}
      {activeTool === 'marquee' && !connectStatusText && (
        <div
          key="marquee-status-banner"
          className="pointer-events-auto max-w-[92vw] flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-surface/95 dark:bg-night-slate/95 border border-rootStroke/60 shadow-nodes-pill text-xs text-ink dark:text-ink-paper-light"
        >
          <BoxSelect className="w-3.5 h-3.5 text-gold-deep dark:text-rootStroke shrink-0" />
          <span>
            於畫布拖曳拉框即可框選節點與手寫筆跡，直接移動、改色、複製貼上
          </span>
        </div>
      )}

      {/* Persistent Selection, Ink & Clipboard Action Bar (stays visible after box-select & copy for iPad/tablet) */}
      {showMultiSelectSubBar && (
        <div
          key="subbar-multi-select"
          data-multiselect-bar="true"
          onPointerDown={(e) => e.stopPropagation()}
          className="pointer-events-auto max-w-[96vw] flex flex-wrap items-center justify-center gap-1.5 px-3 py-1.5 rounded-2xl sm:rounded-full bg-surface/95 dark:bg-night-slate/95 backdrop-blur-md border border-rootStroke/60 shadow-nodes-card text-xs"
        >
          <span className="font-medium text-ink dark:text-ink-paper-light px-1 tabular-nums">
            {selectedCount > 0 && selectedStrokeCount > 0 ? (
              <>
                已選 <span className="font-mono text-gold-deep dark:text-rootStroke">{selectedCount}</span> 節點 ·{' '}
                <span className="font-mono text-gold-deep dark:text-rootStroke">{selectedStrokeCount}</span> 筆跡
              </>
            ) : selectedStrokeCount > 0 ? (
              <>
                已框選 <span className="font-mono text-gold-deep dark:text-rootStroke">{selectedStrokeCount}</span> 筆手寫
              </>
            ) : selectedCount > 0 ? (
              <>
                已選 <span className="font-mono text-gold-deep dark:text-rootStroke">{selectedCount}</span> 個節點
              </>
            ) : (
              <span className="text-sageStroke dark:text-highlight-celadon">剪貼簿已複製</span>
            )}
          </span>

          {/* Inline 1-tap Stroke Recolor Palette whenever handwritten strokes are selected */}
          {selectedStrokeCount > 0 && onRecolorSelectedStrokes && (
            <>
              <span aria-hidden="true" className="w-px h-4 bg-line dark:bg-night-line" />
              <div className="flex items-center gap-1">
                <span className="hidden sm:inline text-[11px] text-muted dark:text-ink-mist mr-0.5">
                  筆跡改色
                </span>
                {INK_TEXT_COLORS.map((swatch) => {
                  const active = selectedStrokeColor ? colorsMatch(swatch.hex, selectedStrokeColor) : false;
                  return (
                    <button
                      key={`stroke-recolor-${swatch.id}`}
                      type="button"
                      title={`筆跡改為${swatch.name}`}
                      aria-label={`筆跡改為${swatch.name}`}
                      onClick={() => onRecolorSelectedStrokes(swatch.hex)}
                      style={{ backgroundColor: swatch.hex }}
                      className={`w-5 h-5 rounded-full border transition-transform tactile-press ${
                        active
                          ? 'border-rootStroke scale-110 ring-2 ring-rootStroke/40'
                          : 'border-line dark:border-night-border hover:scale-110'
                      }`}
                    />
                  );
                })}
                <ColorWheelPickerPill
                  value={selectedStrokeColor || brushColor}
                  isCustomActive={false}
                  title="自訂已選筆跡顏色"
                  ariaLabel="自訂已選筆跡顏色"
                  pickerTestKey="brush"
                  onChange={onRecolorSelectedStrokes}
                />
              </div>
            </>
          )}

          <span aria-hidden="true" className="w-px h-4 bg-line dark:bg-night-line" />

          {hasAnySelection && onCopySelected && (
            <button
              type="button"
              data-actionbar-copy="true"
              onClick={onCopySelected}
              title="複製選取項目 (Ctrl+C)"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-ink dark:text-ink-paper-light bg-paper/80 dark:bg-night-elevated hover:bg-xuan-warm dark:hover:bg-night-border border border-line/80 dark:border-night-border transition-colors duration-150 tactile-press"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>複製</span>
            </button>
          )}
          {onPasteClipboard && canPaste && (
            <button
              type="button"
              data-actionbar-paste="true"
              onClick={onPasteClipboard}
              title="貼上已複製內容 (Ctrl+V)"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-medium text-surface dark:text-night-ink bg-ink dark:bg-rootStroke hover:opacity-90 transition-opacity duration-150 tactile-press"
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
              <span>貼上</span>
            </button>
          )}
          {hasAnySelection && onDeleteSelected && (
            <button
              type="button"
              data-actionbar-delete="true"
              onClick={onDeleteSelected}
              title="刪除選取項目 (Delete)"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-danger dark:text-danger-soft hover:bg-danger/10 transition-colors duration-150 tactile-press"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>刪除</span>
            </button>
          )}
          {(hasAnySelection ? onClearSelection : onClearClipboard) && (
            <button
              type="button"
              onClick={hasAnySelection ? onClearSelection : onClearClipboard}
              aria-label={hasAnySelection ? '取消選取' : '關閉剪貼簿提示'}
              title={hasAnySelection ? '取消選取 (Esc)' : '清除剪貼簿並關閉'}
              className="w-6 h-6 rounded-full inline-flex items-center justify-center text-muted hover:text-ink dark:hover:text-ink-paper-light hover:bg-paper dark:hover:bg-night-elevated transition-colors duration-150"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Connect Mode Status Banner stacked cleanly beneath toolbar/sub-bar */}
      {connectStatusText && (
        <div
          key="connect-status-banner"
          className="pointer-events-auto max-w-[92vw] flex items-center gap-2.5 px-4 py-1.5 rounded-full bg-blueStroke text-surface shadow-nodes-card text-xs sm:text-sm"
        >
          <Link2 className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate font-medium">{connectStatusText}</span>
          {onCancelConnect && (
            <button
              type="button"
              onClick={onCancelConnect}
              aria-label="結束關聯線模式"
              className="ml-0.5 w-5 h-5 rounded-full bg-surface/20 hover:bg-surface/35 flex items-center justify-center transition-colors duration-150 tactile-press shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Interactive Online Collaborators & Live Sync Popover (unclipped, works on desktop & iPad) */}
      {showCollabPopover && (
        <div
          ref={collabPopoverRef}
          role="dialog"
          aria-label="在線協作者與即時同步"
          data-collab-popover="true"
          className="pointer-events-auto fixed top-[68px] right-3 sm:right-5 z-50 w-[312px] max-w-[calc(100vw-24px)] rounded-2xl bg-surface/95 dark:bg-night-slate/95 backdrop-blur-md border border-line dark:border-night-line shadow-nodes-modal p-3.5 space-y-3 text-left"
          style={{ top: 'calc(4.15rem + env(safe-area-inset-top, 0px))' }}
        >
          {/* Connection Status Header */}
          <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-line dark:border-night-line">
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-1.5">
                {realtimeLive ? (
                  <Wifi className="w-3.5 h-3.5 text-pine-jade dark:text-highlight-celadon shrink-0" />
                ) : (
                  <WifiOff className="w-3.5 h-3.5 text-muted dark:text-ink-mist shrink-0" />
                )}
                <span
                  data-popover-realtime-status="true"
                  className="text-xs font-semibold text-ink dark:text-ink-paper-light truncate"
                >
                  {autoConnectingToCollab
                    ? '正在自動進入共編房間⋯'
                    : isCollabSignedIn && !isRoomSyncedToCollab
                      ? '正在同步房間至即時共編'
                      : realtimeLive
                        ? '已在即時共編房內'
                        : realtimeConnecting
                          ? '正在建立即時連線⋯'
                          : isCollabSignedIn
                            ? '即時連線中斷 · 自動重連中'
                            : cloud.mode === 'personal-drive' && cloud.personalDrive.connected
                              ? '個人 Google 雲端硬碟備份'
                              : '本機單人模式'}
                </span>
              </div>
              <p className="text-[11px] text-muted dark:text-ink-mist font-mono tabular-nums">
                最近同步：{formatSyncClock(cloud.lastSyncedAt)}
              </p>
              {realtimeLive && (
                <p className="text-[10.5px] text-pine-jade dark:text-highlight-celadon leading-snug">
                  編輯即時同步至共編房，並背景備份至本機
                  {cloud.personalDrive.connected ? '與雲端硬碟' : ''}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowCollabPopover(false)}
              aria-label="關閉在線面板"
              className="w-7 h-7 rounded-lg inline-flex items-center justify-center text-muted hover:text-ink dark:text-ink-mist dark:hover:text-ink-paper-light hover:bg-paper dark:hover:bg-night-elevated shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Unsynced Room Fallback Retry Banner (only if auto-connect did not finish yet) */}
          {isCollabSignedIn && !isRoomSyncedToCollab && !autoConnectingToCollab && onPublishRoomToCollab && (
            <div className="rounded-xl bg-rootFill/60 dark:bg-rootStroke/15 border border-rootStroke/45 p-2.5 space-y-2">
              <p className="text-[11px] text-ink dark:text-ink-paper-light leading-relaxed">
                自動連線至共編房尚未完成，您可點此立即重試將此空間連上即時共編。
              </p>
              <button
                type="button"
                data-popover-publish-room="true"
                disabled={publishingRoom}
                onClick={() => void handlePublishRoomClick()}
                className="w-full inline-flex items-center justify-center gap-1.5 min-h-[34px] px-3 py-1.5 rounded-lg bg-mineral-cyan text-xuan-elevated text-xs font-semibold hover:opacity-90 disabled:opacity-55 transition-opacity tactile-press"
              >
                <CloudUpload className="w-3.5 h-3.5 shrink-0" />
                <span>{publishingRoom ? '連線共編中⋯' : '重試連線至即時共編'}</span>
              </button>
            </div>
          )}

          {/* Live Online Collaborators List */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-medium text-muted dark:text-ink-mist">
              <span data-popover-online-count="true">
                目前在線（{resolvedOnlineMembers.length}）
              </span>
              {remoteCursors.length > 0 && (
                <span className="text-pine-jade dark:text-highlight-celadon">
                  {remoteCursors.length} 位在此白板活動
                </span>
              )}
            </div>

            {resolvedOnlineMembers.length === 0 ? (
              <p className="text-xs text-muted dark:text-ink-mist bg-paper dark:bg-night-elevated/70 rounded-xl px-3 py-2.5">
                目前尚無線上協作者（登入 Supabase 共編並開啟同一房間即可即時互動）。
              </p>
            ) : (
              <div className="max-h-44 overflow-y-auto nodes-custom-scroll space-y-1 pr-0.5">
                {resolvedOnlineMembers.map((member) => {
                  const isSelf = selfClientId
                    ? member.clientId === selfClientId
                    : member.id === cloud.user?.id;
                  const matchingCursor = !isSelf
                    ? remoteCursors.find(
                        (c) =>
                          (member.clientId && c.clientId === member.clientId) ||
                          c.userId === member.id,
                      )
                    : undefined;
                  const inSameSubject =
                    !member.activeSubjectId || member.activeSubjectId === currentSubjectId;
                  const activityText = isSelf
                    ? '正在此白板（你）'
                    : inSameSubject
                      ? `此白板 · ${formatPeerActionText(matchingCursor?.action ?? member.activeAction)}`
                      : `在「${member.activeSubjectName || '其他科目'}」`;

                  return (
                    <div
                      key={member.clientId || member.id}
                      data-online-member-row={member.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-paper/85 dark:bg-night-elevated/75 border border-line/80 dark:border-night-border"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="relative shrink-0">
                          <span
                            className={`w-7 h-7 rounded-full text-xs font-semibold flex items-center justify-center overflow-hidden ${getSealAccentClass(
                              member.accentToken,
                            )}`}
                          >
                            {member.avatarUrl ? (
                              <img
                                src={member.avatarUrl}
                                alt=""
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              member.sealChar
                            )}
                          </span>
                          <span
                            aria-hidden="true"
                            className="absolute -right-0.5 -bottom-0.5 w-2.5 h-2.5 rounded-full bg-pine-jade ring-2 ring-paper dark:ring-night-elevated"
                          />
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-ink dark:text-ink-paper-light truncate">
                            {member.name}
                          </p>
                          <p className="text-[11px] text-muted dark:text-ink-mist truncate">
                            {activityText}
                          </p>
                        </div>
                      </div>

                      {matchingCursor && onFocusPeerCursor && (
                        <button
                          type="button"
                          data-focus-peer-btn={member.id}
                          onClick={() => {
                            onFocusPeerCursor(matchingCursor);
                            setShowCollabPopover(false);
                          }}
                          title={`跳至 ${member.name} 目前位置`}
                          className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-surface dark:bg-night-slate border border-line dark:border-night-border text-[11px] font-medium text-ink dark:text-ink-paper-light hover:border-rootStroke transition-colors tactile-press"
                        >
                          <Crosshair className="w-3 h-3 text-mineral-cyan dark:text-mineral-cyan-soft" />
                          <span>定位</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Offline Room Members (if any) */}
          {offlineMembers.length > 0 && (
            <div className="space-y-1 pt-1 border-t border-line/70 dark:border-night-line/70">
              <p className="text-[11px] font-medium text-muted dark:text-ink-mist">
                其他房間成員（{offlineMembers.length}）
              </p>
              <div className="flex flex-wrap gap-1.5">
                {offlineMembers.slice(0, 8).map((member) => (
                  <span
                    key={member.id}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-paper dark:bg-night-elevated text-[11px] text-muted dark:text-ink-mist border border-line/70 dark:border-night-border"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-ink-mist/60" />
                    <span className="max-w-[92px] truncate">{member.name}</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Sync Feedback Banner */}
          {syncFeedback && (
            <p
              role="status"
              data-popover-sync-feedback="true"
              className={`text-[11px] rounded-lg px-2.5 py-1.5 border leading-relaxed ${
                syncFeedback.ok
                  ? 'bg-pine-jade/10 border-pine-jade/25 text-pine-jade dark:text-highlight-celadon'
                  : 'bg-cinnabar/10 border-cinnabar/25 text-cinnabar dark:text-cinnabar-soft'
              }`}
            >
              {syncFeedback.text}
            </p>
          )}

          {/* Manual Sync & Room Code Footer Buttons */}
          <div className="flex items-center gap-2 pt-1 border-t border-line dark:border-night-line">
            {onManualSync && (
              <button
                type="button"
                data-popover-sync-btn="true"
                disabled={manualSyncing}
                onClick={() => void handleManualSyncClick()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl bg-ink dark:bg-rootStroke text-surface dark:text-night-ink text-xs font-semibold hover:opacity-90 disabled:opacity-55 transition-opacity tactile-press"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${manualSyncing ? 'animate-spin' : ''}`} />
                <span>{manualSyncing ? '同步中⋯' : '立即同步'}</span>
              </button>
            )}

            {groupCode && (
              <button
                type="button"
                data-popover-copy-code="true"
                onClick={() => void handleCopyGroupCode()}
                title="複製房間碼邀請夥伴即時共編"
                className="shrink-0 inline-flex items-center justify-center gap-1 min-h-[36px] px-2.5 py-1.5 rounded-xl border border-line dark:border-night-border bg-paper dark:bg-night-elevated text-xs font-mono font-medium text-ink dark:text-ink-paper-light hover:border-borderStrong transition-colors tactile-press"
              >
                {copiedCode ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-pine-jade" />
                    <span>已複製</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-muted dark:text-ink-mist" />
                    <span>#{groupCode}</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
};

export default MindMapToolbar;
