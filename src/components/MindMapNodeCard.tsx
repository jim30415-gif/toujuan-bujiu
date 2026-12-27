import React, { useEffect, useRef, useState } from 'react';
import { Check, CornerDownLeft, Link2, Plus, Trash2, Unlink2 } from 'lucide-react';
import { APP_COPY, INK_TEXT_COLORS } from '../data/mockData';
import { getOppositeDirection } from '../hooks/useMindMapLayout';
import type {
  BranchDirection,
  CollaboratorPresence,
  MindMapNode,
  MindMapTool,
  PeerActionKind,
  RemoteCursor,
} from '../types';
import {
  DARK_SURFACE_INK,
  DARK_SURFACE_PLACEHOLDER,
  deriveNodeBorderColor,
  isDarkHexColor,
  LIGHT_SURFACE_INK,
  LIGHT_SURFACE_PLACEHOLDER,
  normalizeHexColor,
} from '../utils/colorUtils';

function getRemotePeerAccent(token: CollaboratorPresence['accentToken']): {
  readonly ring: string;
  readonly badge: string;
} {
  switch (token) {
    case 'cinnabar':
      return {
        ring: 'ring-2 ring-cinnabar/85 ring-offset-2 ring-offset-paper dark:ring-offset-night-ink',
        badge: 'bg-cinnabar text-xuan-elevated',
      };
    case 'mineral-cyan':
      return {
        ring: 'ring-2 ring-mineral-cyan/85 ring-offset-2 ring-offset-paper dark:ring-offset-night-ink',
        badge: 'bg-mineral-cyan text-xuan-elevated',
      };
    case 'pine-jade':
      return {
        ring: 'ring-2 ring-pine-jade/85 ring-offset-2 ring-offset-paper dark:ring-offset-night-ink',
        badge: 'bg-pine-jade text-xuan-elevated',
      };
    case 'gold-radiant':
      return {
        ring: 'ring-2 ring-gold-deep/85 dark:ring-gold-radiant/90 ring-offset-2 ring-offset-paper dark:ring-offset-night-ink',
        badge: 'bg-gold-deep dark:bg-gold-radiant text-xuan-elevated dark:text-night-ink',
      };
  }
}

function formatPeerActionLabel(action?: PeerActionKind): string {
  switch (action) {
    case 'editing':
      return '編輯中';
    case 'dragging':
      return '拖曳中';
    case 'resizing':
      return '調整大小';
    case 'drawing':
      return '繪圖中';
    case 'selecting':
      return '已選取';
    default:
      return '檢視中';
  }
}

export interface MindMapNodeCardProps {
  readonly node: MindMapNode;
  readonly zoom: number;
  readonly isSelected: boolean;
  readonly isMultiSelected?: boolean;
  readonly canDelete?: boolean;
  readonly isEditing: boolean;
  readonly isConnectMode: boolean;
  readonly isConnectSource: boolean;
  readonly isDragging: boolean;
  readonly activeTool: MindMapTool;
  readonly remotePeers?: readonly RemoteCursor[];
  readonly onSelect: (nodeId: string, additive?: boolean) => void;
  readonly onStartEdit: (nodeId: string) => void;
  readonly onCommitText: (nodeId: string, nextText: string) => void;
  readonly onLiveTextChange?: (nodeId: string, nextText: string) => void;
  readonly onCancelEdit: () => void;
  readonly onTypingActivity?: (nodeId: string) => void;
  readonly onAddBranch: (nodeId: string, direction: BranchDirection) => void;
  readonly onInsertParent?: (nodeId: string) => void;
  readonly onDetachNode?: (nodeId: string) => void;
  readonly onDeleteNode: (nodeId: string) => void;
  readonly isReparentTarget?: boolean;
  readonly reparentDirection?: BranchDirection | null;
  readonly onDragStart: (nodeId: string, startClientX?: number, startClientY?: number) => void;
  readonly onDragMove: (
    nodeId: string,
    nextX: number,
    nextY: number,
    clientX?: number,
    clientY?: number,
  ) => void;
  readonly onDragEnd: (nodeId: string, moved: boolean) => void;
  readonly onResizeStart?: (nodeId: string) => void;
  readonly onResize?: (
    nodeId: string,
    nextX: number,
    nextY: number,
    nextWidth: number,
    nextHeight: number,
  ) => void;
  readonly onResizeEnd?: (nodeId: string, resized: boolean) => void;
  readonly onResetSize?: (nodeId: string) => void;
  readonly onCanvasPanStart: (startClientX: number, startClientY: number) => void;
  readonly onCanvasPanMove: (clientX: number, clientY: number) => void;
  readonly onCanvasPanEnd: () => void;
  readonly onConnectClick: (nodeId: string) => void;
}

type CardPointerMode = 'pending-select-or-pan' | 'panning-canvas' | 'selected-drag-or-edit';
type ResizeCorner = 'se' | 'sw' | 'nw' | 'ne';

const DEFAULT_INK_HEX = INK_TEXT_COLORS[0].hex;
const LEGACY_INK_HEX = '#1E1D1B';

const MIN_NODE_WIDTH = 96;
const MAX_NODE_WIDTH = 640;
const MIN_NODE_HEIGHT = 40;
const MAX_NODE_HEIGHT = 480;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

const DIRECTION_BUTTONS: readonly {
  readonly dir: BranchDirection;
  readonly label: string;
  readonly positionClass: string;
}[] = [
  {
    dir: 'top',
    label: '向上新增分支',
    positionClass: 'bottom-full mb-1 left-1/2 -translate-x-1/2 items-end justify-center pb-1',
  },
  {
    dir: 'right',
    label: '向右新增分支',
    positionClass: 'left-full ml-1.5 top-1/2 -translate-y-1/2 items-center justify-start pl-1',
  },
  {
    dir: 'bottom',
    label: '向下新增分支',
    positionClass: 'top-full mt-1 left-1/2 -translate-x-1/2 items-start justify-center pt-1',
  },
  {
    dir: 'left',
    label: '向左新增分支',
    positionClass: 'right-full mr-1.5 top-1/2 -translate-y-1/2 items-center justify-end pr-1',
  },
];

export const MindMapNodeCard: React.FC<MindMapNodeCardProps> = React.memo(({
  node,
  zoom,
  isSelected,
  isMultiSelected = false,
  canDelete,
  isEditing,
  isConnectMode,
  isConnectSource,
  isDragging,
  activeTool,
  remotePeers = [],
  onSelect,
  onStartEdit,
  onCommitText,
  onLiveTextChange,
  onCancelEdit,
  onTypingActivity,
  onAddBranch,
  onInsertParent,
  onDetachNode,
  onDeleteNode,
  isReparentTarget = false,
  reparentDirection = null,
  onDragStart,
  onDragMove,
  onDragEnd,
  onResizeStart,
  onResize,
  onResizeEnd,
  onResetSize,
  onCanvasPanStart,
  onCanvasPanMove,
  onCanvasPanEnd,
  onConnectClick,
}) => {
  const [draftText, setDraftText] = useState(node.text);
  const [isHovered, setIsHovered] = useState(false);
  const [isPanningFromNode, setIsPanningFromNode] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef<HTMLTextAreaElement | null>(null);
  const prevEditingRef = useRef(false);
  const draftTextRef = useRef(node.text);
  const committedRef = useRef(false);
  const canceledByEscapeRef = useRef(false);
  const isComposingRef = useRef(false);
  const liveTextTimerRef = useRef<number | null>(null);
  const lastNewlinePointerAtRef = useRef<number>(0);
  const lastAddPointerTsRef = useRef<number>(0);
  const addBtnPointerRef = useRef<{
    readonly dir: BranchDirection;
    readonly pointerId: number;
    readonly startX: number;
    readonly startY: number;
  } | null>(null);
  const onCommitTextRef = useRef(onCommitText);
  onCommitTextRef.current = onCommitText;
  const onLiveTextChangeRef = useRef(onLiveTextChange);
  onLiveTextChangeRef.current = onLiveTextChange;

  const pointerStateRef = useRef<{
    mode: CardPointerMode;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);

  const resizeStateRef = useRef<{
    corner: ResizeCorner;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
    originW: number;
    originH: number;
    resized: boolean;
  } | null>(null);

  const isPlaceholderText =
    node.text === APP_COPY.defaultRootNodeText || node.text === APP_COPY.defaultChildNodeText;
  const resolvedCanDelete = canDelete ?? !node.isRoot;
  const hasCustomWidth = typeof node.width === 'number' && node.width > 0;
  const hasCustomHeight = typeof node.height === 'number' && node.height > 0;
  const hasCustomSize = hasCustomWidth || hasCustomHeight;

  useEffect(() => {
    if (isEditing && !prevEditingRef.current) {
      const initial = isPlaceholderText ? '' : node.text;
      draftTextRef.current = initial;
      committedRef.current = false;
      canceledByEscapeRef.current = false;
      setDraftText(initial);
      prevEditingRef.current = true;
      const focusAtEnd = () => {
        const el = editorRef.current;
        if (!el) return;
        el.focus({ preventScroll: true });
        try {
          const end = initial.length;
          el.setSelectionRange(end, end);
        } catch {
          // Ignore selection errors on unsupported environments
        }
      };
      focusAtEnd();
      const frameId = window.requestAnimationFrame(() => {
        const el = editorRef.current;
        if (!el) return;
        if (document.activeElement !== el) {
          focusAtEnd();
        } else {
          // Ensure caret rests at the end after React commits updated initial value (never select-all)
          try {
            const end = el.value.length;
            if (el.selectionStart === 0 && el.selectionEnd === end && end > 0) {
              el.setSelectionRange(end, end);
            }
          } catch {
            // Ignore selection errors
          }
        }
      });
      return () => window.cancelAnimationFrame(frameId);
    }
    if (!isEditing && prevEditingRef.current) {
      prevEditingRef.current = false;
      // Belt-and-suspenders auto-save if editing exited via outside click/tap before blur finished
      if (!canceledByEscapeRef.current && !committedRef.current) {
        committedRef.current = true;
        const trimmed = draftTextRef.current.trim();
        onCommitTextRef.current(node.id, trimmed || APP_COPY.defaultRootNodeText);
      }
    }
  }, [isEditing, isPlaceholderText, node.id, node.text]);

  useEffect(() => {
    return () => {
      if (liveTextTimerRef.current !== null) {
        window.clearTimeout(liveTextTimerRef.current);
        liveTextTimerRef.current = null;
      }
      if (prevEditingRef.current && !canceledByEscapeRef.current && !committedRef.current) {
        committedRef.current = true;
        const trimmed = draftTextRef.current.trim();
        onCommitTextRef.current(node.id, trimmed || APP_COPY.defaultRootNodeText);
      }
    };
  }, [node.id]);

  const scheduleLiveTextBroadcast = (nextValue: string, immediate = false) => {
    if (!onLiveTextChangeRef.current) return;
    if (immediate) {
      if (liveTextTimerRef.current !== null) {
        window.clearTimeout(liveTextTimerRef.current);
        liveTextTimerRef.current = null;
      }
      onLiveTextChangeRef.current(node.id, nextValue);
      return;
    }
    if (liveTextTimerRef.current !== null) return;
    liveTextTimerRef.current = window.setTimeout(() => {
      liveTextTimerRef.current = null;
      onLiveTextChangeRef.current?.(node.id, draftTextRef.current);
    }, 75);
  };

  useEffect(() => {
    if (activeTool !== 'select' || isEditing) {
      setIsHovered(false);
    }
  }, [activeTool, isEditing]);

  const primaryRemotePeer = remotePeers.length > 0 ? remotePeers[0] : null;
  const remotePeerAccent = primaryRemotePeer
    ? getRemotePeerAccent(primaryRemotePeer.accentToken)
    : null;

  const isInteractive = activeTool === 'select' || activeTool === 'connect';
  const showDirectionButtons =
    activeTool === 'select' && !isEditing && !isDragging && !isResizing && !isMultiSelected;
  const showResizeHandles =
    Boolean(onResize) &&
    activeTool === 'select' &&
    isSelected &&
    !isMultiSelected &&
    !isEditing &&
    !isDragging;

  const normalizedColor = node.textColor.toUpperCase();
  const useThemeInk =
    normalizedColor === DEFAULT_INK_HEX.toUpperCase() || normalizedColor === LEGACY_INK_HEX;

  const commitEditing = () => {
    if (committedRef.current || canceledByEscapeRef.current) return;
    committedRef.current = true;
    const latestValue = editorRef.current?.value ?? draftTextRef.current;
    draftTextRef.current = latestValue;
    const trimmed = latestValue.trim();
    onCommitText(node.id, trimmed || APP_COPY.defaultRootNodeText);
  };

  const insertNewlineAtCaret = () => {
    const el = editorRef.current;
    const current = el?.value ?? draftTextRef.current;
    const start = el?.selectionStart ?? current.length;
    const end = el?.selectionEnd ?? start;
    const next = `${current.slice(0, start)}\n${current.slice(end)}`;
    draftTextRef.current = next;
    setDraftText(next);
    onTypingActivity?.(node.id);
    window.requestAnimationFrame(() => {
      const target = editorRef.current;
      if (!target) return;
      target.focus({ preventScroll: true });
      const nextCaret = start + 1;
      try {
        target.setSelectionRange(nextCaret, nextCaret);
      } catch {
        // Ignore selection errors
      }
    });
  };

  const handleCardPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isInteractive || isEditing) return;
    if (!e.isPrimary) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    e.stopPropagation();

    if (isConnectMode) {
      onConnectClick(node.id);
      return;
    }

    // Shift+Click or Ctrl/Cmd+Click toggles additive multi-selection immediately
    if (e.shiftKey || e.ctrlKey || e.metaKey) {
      onSelect(node.id, true);
      return;
    }

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Laptop trackpad tap-to-click can release within the same tick and throw NotFoundError;
      // never abort pointerStateRef setup so the click still selects/edits immediately!
    }
    pointerStateRef.current = {
      mode: isSelected ? 'selected-drag-or-edit' : 'pending-select-or-pan',
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: node.x,
      originY: node.y,
      moved: false,
    };
  };

  const handleCardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = pointerStateRef.current;
    if (!state || state.pointerId !== e.pointerId) return;

    const dx = e.clientX - state.startClientX;
    const dy = e.clientY - state.startClientY;
    const dist = Math.hypot(dx, dy);

    if (state.mode === 'pending-select-or-pan') {
      // Allow up to 9px of physical laptop clickpad press jitter before treating as canvas pan
      if (dist > 9) {
        state.mode = 'panning-canvas';
        state.moved = true;
        setIsPanningFromNode(true);
        onCanvasPanStart(state.startClientX, state.startClientY);
        onCanvasPanMove(e.clientX, e.clientY);
      }
      return;
    }

    if (state.mode === 'panning-canvas') {
      onCanvasPanMove(e.clientX, e.clientY);
      return;
    }

    if (!state.moved && dist > 7) {
      state.moved = true;
      onDragStart(node.id, state.startClientX, state.startClientY);
    }

    if (state.moved) {
      const nextX = Math.round(state.originX + dx / zoom);
      const nextY = Math.round(state.originY + dy / zoom);
      onDragMove(node.id, nextX, nextY, e.clientX, e.clientY);
    }
  };

  const handleCardPointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = pointerStateRef.current;
    if (!state || state.pointerId !== e.pointerId) return;

    pointerStateRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore synthetic / already-released pointer capture errors
    }

    const isCleanRelease = e.type === 'pointerup';

    if (state.mode === 'panning-canvas') {
      setIsPanningFromNode(false);
      onCanvasPanEnd();
      return;
    }

    if (state.mode === 'pending-select-or-pan') {
      if (isCleanRelease) {
        onSelect(node.id, false);
      }
      return;
    }

    if (state.moved) {
      onDragEnd(node.id, true);
    } else if (isCleanRelease) {
      if (isMultiSelected) {
        onSelect(node.id, false);
      } else {
        onStartEdit(node.id);
      }
    }
  };

  const handleResizePointerDown = (
    corner: ResizeCorner,
    e: React.PointerEvent<HTMLButtonElement>,
  ) => {
    if (!onResize || activeTool !== 'select' || isEditing) return;
    if (!e.isPrimary) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    e.stopPropagation();
    e.preventDefault();

    const cardEl = cardRef.current;
    const measuredW =
      node.width && node.width > 0
        ? node.width
        : cardEl
          ? Math.round(cardEl.offsetWidth || cardEl.getBoundingClientRect().width / Math.max(0.2, zoom))
          : node.isRoot
            ? 184
            : 156;
    const measuredH =
      node.height && node.height > 0
        ? node.height
        : cardEl
          ? Math.round(cardEl.offsetHeight || cardEl.getBoundingClientRect().height / Math.max(0.2, zoom))
          : 54;

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic event capture errors
    }

    resizeStateRef.current = {
      corner,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: node.x,
      originY: node.y,
      originW: clamp(measuredW, MIN_NODE_WIDTH, MAX_NODE_WIDTH),
      originH: clamp(measuredH, MIN_NODE_HEIGHT, MAX_NODE_HEIGHT),
      resized: false,
    };
  };

  const handleResizePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const res = resizeStateRef.current;
    if (!res || res.pointerId !== e.pointerId || !onResize) return;
    e.stopPropagation();

    const safeZoom = Math.max(0.2, zoom || 1);
    const dx = (e.clientX - res.startClientX) / safeZoom;
    const dy = (e.clientY - res.startClientY) / safeZoom;

    if (!res.resized && Math.hypot(dx, dy) > 2) {
      res.resized = true;
      setIsResizing(true);
      onResizeStart?.(node.id);
    }

    if (!res.resized) return;

    const signX = res.corner === 'se' || res.corner === 'ne' ? 1 : -1;
    const signY = res.corner === 'se' || res.corner === 'sw' ? 1 : -1;

    if (e.altKey) {
      // Hold Alt to scale symmetrically around the node center
      const nextW = clamp(Math.round(res.originW + signX * dx * 2), MIN_NODE_WIDTH, MAX_NODE_WIDTH);
      const nextH = clamp(
        Math.round(res.originH + signY * dy * 2),
        MIN_NODE_HEIGHT,
        MAX_NODE_HEIGHT,
      );
      onResize(node.id, res.originX, res.originY, nextW, nextH);
      return;
    }

    // Standard opposite-corner pinned resize so the anchored edge stays rock-solid
    const nextW = clamp(Math.round(res.originW + signX * dx), MIN_NODE_WIDTH, MAX_NODE_WIDTH);
    const nextH = clamp(Math.round(res.originH + signY * dy), MIN_NODE_HEIGHT, MAX_NODE_HEIGHT);
    const nextX = Math.round(res.originX + (signX * (nextW - res.originW)) / 2);
    const nextY = Math.round(res.originY + (signY * (nextH - res.originH)) / 2);
    onResize(node.id, nextX, nextY, nextW, nextH);
  };

  const handleResizePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const res = resizeStateRef.current;
    if (!res || res.pointerId !== e.pointerId) return;
    e.stopPropagation();

    resizeStateRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore synthetic event release errors
    }

    if (res.resized) {
      setIsResizing(false);
      onResizeEnd?.(node.id, true);
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (activeTool !== 'select') return;
    e.stopPropagation();
    onSelect(node.id, false);
    onStartEdit(node.id);
  };

  const customNodeBg = normalizeHexColor(node.nodeColor);
  const customBgIsDark = customNodeBg ? isDarkHexColor(customNodeBg) : false;
  const customNodeBorder =
    customNodeBg && !isConnectSource && !isSelected
      ? deriveNodeBorderColor(customNodeBg)
      : undefined;

  const resolvedInputTextColor = useThemeInk
    ? customNodeBg
      ? customBgIsDark
        ? DARK_SURFACE_INK
        : LIGHT_SURFACE_INK
      : undefined
    : node.textColor;

  const resolvedDisplayTextColor = useThemeInk
    ? customNodeBg
      ? isPlaceholderText
        ? customBgIsDark
          ? DARK_SURFACE_PLACEHOLDER
          : LIGHT_SURFACE_PLACEHOLDER
        : customBgIsDark
          ? DARK_SURFACE_INK
          : LIGHT_SURFACE_INK
      : undefined
    : node.textColor;

  const paddingClasses = hasCustomSize
    ? (node.height ?? 60) < 52
      ? 'px-3.5 py-1.5'
      : 'px-4 py-2.5'
    : node.isRoot
      ? 'px-6 py-3 min-w-[172px]'
      : 'px-5 py-2.5 min-w-[148px]';

  const cardSurfaceClasses = customNodeBg
    ? node.isRoot
      ? `border-[1.5px] shadow-nodes-card ${paddingClasses}`
      : `border-[1.5px] shadow-xuan-whisper ${paddingClasses}`
    : node.isRoot
      ? `bg-rootFill dark:bg-rootStroke/25 border-[1.5px] border-rootStroke shadow-nodes-card ${paddingClasses}`
      : `bg-surface dark:bg-night-slate border-[1.5px] border-line dark:border-night-border shadow-xuan-whisper ${paddingClasses}`;

  const selectionClasses = isConnectSource
    ? 'ring-4 ring-blueStroke/40 border-blueStroke dark:border-mineral-cyan-soft shadow-nodes-card'
    : isSelected || isResizing
      ? 'ring-2 ring-rootStroke/80 border-rootStroke shadow-nodes-card'
      : isConnectMode
        ? 'hover:border-blueStroke hover:ring-2 hover:ring-blueStroke/30'
        : 'hover:border-borderStrong dark:hover:border-ink-mist/60';

  const cursorClass = isConnectMode
    ? 'cursor-crosshair'
    : isDragging || isPanningFromNode
      ? 'cursor-grabbing'
      : isEditing
        ? 'cursor-text'
        : isSelected
          ? 'cursor-move'
          : 'cursor-pointer';

  const handlesVisible = isSelected || isHovered;

  const cardInlineStyle: React.CSSProperties | undefined =
    (isInteractive && !isEditing) || customNodeBg || hasCustomSize
      ? {
          ...(isInteractive && !isEditing ? { touchAction: 'none' as const } : {}),
          ...(customNodeBg ? { backgroundColor: customNodeBg } : {}),
          ...(customNodeBorder ? { borderColor: customNodeBorder } : {}),
          ...(hasCustomWidth ? { width: `${node.width}px` } : {}),
          ...(hasCustomHeight ? { height: `${node.height}px` } : {}),
        }
      : undefined;

  const secondaryCorners: readonly {
    readonly corner: ResizeCorner;
    readonly positionClass: string;
    readonly cursorClass: string;
    readonly label: string;
  }[] = [
    {
      corner: 'nw',
      positionClass: '-top-3 -left-3',
      cursorClass: 'cursor-nwse-resize',
      label: '拖曳左上角調整節點長寬（雙擊恢復自動大小）',
    },
    {
      corner: 'sw',
      positionClass: '-bottom-3 -left-3',
      cursorClass: 'cursor-nesw-resize',
      label: '拖曳左下角調整節點長寬（雙擊恢復自動大小）',
    },
    ...(!resolvedCanDelete
      ? [
          {
            corner: 'ne' as const,
            positionClass: '-top-3 -right-3',
            cursorClass: 'cursor-nesw-resize',
            label: '拖曳右上角調整節點長寬（雙擊恢復自動大小）',
          },
        ]
      : []),
  ];

  return (
    <div
      style={{
        transform: `translate3d(${node.x}px, ${node.y}px, 0) translate(-50%, -50%)`,
        transitionTimingFunction: isDragging || isResizing ? undefined : 'var(--ease-out)',
      }}
      onPointerEnter={() => {
        if (activeTool === 'select' && !isEditing) {
          setIsHovered(true);
        }
      }}
      onPointerLeave={() => {
        if (!isResizing) {
          setIsHovered(false);
        }
      }}
      className={`group absolute left-0 top-0 p-9 select-none pointer-events-none ${
        isDragging || isResizing
          ? 'z-[34]'
          : isEditing
            ? 'z-[32]'
            : isHovered
              ? 'z-[30]'
              : isSelected
                ? 'z-[26]'
                : 'z-[20]'
      } ${isDragging || isResizing ? '' : 'transition-transform duration-200'}`}
    >
      {/* Seamless invisible hover bridge covering the card and all 4 '+' handles */}
      {showDirectionButtons && (
        <div
          aria-hidden="true"
          className={`absolute inset-0 rounded-[28px] ${
            isHovered
              ? 'pointer-events-auto'
              : 'pointer-events-none group-hover:pointer-events-auto'
          }`}
        />
      )}

      <div className="relative z-10">
        {/* Remote Collaborator Live Activity Pill (matches Lobby demo presence) */}
        {primaryRemotePeer && remotePeerAccent && !isConnectSource && (
          <div
            data-node-remote-peer="true"
            data-remote-peer-user={primaryRemotePeer.userId}
            aria-hidden="true"
            className="pointer-events-none absolute -top-7 left-0 z-30 flex items-center gap-1"
          >
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium shadow-nodes-pill whitespace-nowrap ${remotePeerAccent.badge}`}
            >
              <span className="inline-flex items-center justify-center w-3.5 h-3.5 rounded-full bg-surface/25 text-[9.5px] font-semibold">
                {primaryRemotePeer.sealChar}
              </span>
              <span>{primaryRemotePeer.name}</span>
              <span className="opacity-85">· {formatPeerActionLabel(primaryRemotePeer.action)}</span>
            </span>
            {remotePeers.length > 1 && (
              <span className="px-1.5 py-0.5 rounded-full bg-ink text-surface text-[10px] font-semibold shadow-sm">
                +{remotePeers.length - 1}
              </span>
            )}
          </div>
        )}

        {/* Reparent Drop-Target Indicator Pill */}
        {isReparentTarget && (
          <div
            data-reparent-target-pill="true"
            aria-hidden="true"
            className="pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 z-40"
          >
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-rootStroke text-night-ink shadow-nodes-pill whitespace-nowrap">
              <Link2 className="w-3 h-3" />
              <span>鬆開接為子節點</span>
            </span>
          </div>
        )}

        {/* Reparent Side Dot showing which side the dropped node will attach to */}
        {isReparentTarget && reparentDirection && (
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute z-40 w-3 h-3 rounded-full bg-rootStroke ring-2 ring-surface dark:ring-night-ink shadow-sm ${
              reparentDirection === 'right'
                ? 'top-1/2 -right-2 -translate-y-1/2'
                : reparentDirection === 'left'
                  ? 'top-1/2 -left-2 -translate-y-1/2'
                  : reparentDirection === 'top'
                    ? '-top-2 left-1/2 -translate-x-1/2'
                    : '-bottom-2 left-1/2 -translate-x-1/2'
            }`}
          />
        )}

        {/* Main Nodes Mind-Map Card */}
        <div
          ref={cardRef}
          role="button"
          tabIndex={isInteractive ? 0 : -1}
          data-node-id={node.id}
          data-node-color={customNodeBg ?? ''}
          data-node-width={hasCustomWidth ? String(node.width) : ''}
          data-node-height={hasCustomHeight ? String(node.height) : ''}
          data-reparent-target={isReparentTarget ? 'true' : undefined}
          aria-label={`心智圖節點：${node.text}`}
          aria-selected={isSelected}
          style={cardInlineStyle}
          onPointerDown={handleCardPointerDown}
          onPointerMove={handleCardPointerMove}
          onPointerUp={handleCardPointerUpOrCancel}
          onPointerCancel={handleCardPointerUpOrCancel}
          onDoubleClick={handleDoubleClick}
          onKeyDown={(e) => {
            if (isEditing) return;
            if (e.key === 'Enter') {
              e.preventDefault();
              onStartEdit(node.id);
            }
          }}
          className={`relative rounded-node transition-[background-color,border-color,box-shadow,transform] duration-150 ${
            hasCustomWidth ? '' : 'w-max max-w-[280px]'
          } ${
            hasCustomHeight ? 'flex items-center justify-center overflow-hidden' : ''
          } ${cardSurfaceClasses} ${selectionClasses} ${
            isReparentTarget
              ? 'ring-2 ring-rootStroke ring-offset-2 ring-offset-paper dark:ring-offset-night-paper scale-[1.03]'
              : ''
          } ${
            !isSelected && !isReparentTarget && remotePeerAccent ? remotePeerAccent.ring : ''
          } ${cursorClass} ${
            isInteractive ? 'pointer-events-auto' : 'pointer-events-none'
          }`}
        >
          {isEditing ? (
            hasCustomHeight ? (
              <textarea
                ref={editorRef}
                data-node-editor="true"
                enterKeyHint="done"
                value={draftText}
                placeholder={APP_COPY.defaultRootNodeText}
                onPointerDown={(e) => e.stopPropagation()}
                onChange={(e) => {
                  const next = e.target.value;
                  draftTextRef.current = next;
                  setDraftText(next);
                  onTypingActivity?.(node.id);
                  if (!isComposingRef.current) {
                    scheduleLiveTextBroadcast(next);
                  }
                }}
                onCompositionStart={() => {
                  isComposingRef.current = true;
                }}
                onCompositionUpdate={(e) => {
                  draftTextRef.current = e.currentTarget.value;
                  onTypingActivity?.(node.id);
                }}
                onCompositionEnd={(e) => {
                  isComposingRef.current = false;
                  const next = e.currentTarget.value;
                  draftTextRef.current = next;
                  setDraftText(next);
                  onTypingActivity?.(node.id);
                  scheduleLiveTextBroadcast(next, true);
                }}
                onBlur={commitEditing}
                onKeyDown={(e) => {
                  const keyLower = e.key.toLowerCase();
                  if (
                    (e.metaKey || e.ctrlKey) &&
                    !e.altKey &&
                    !e.shiftKey &&
                    (keyLower === 'd' || keyLower === 's')
                  ) {
                    return;
                  }
                  e.stopPropagation();
                  if (e.key === 'Enter' && !e.shiftKey) {
                    if (isComposingRef.current || e.nativeEvent.isComposing || e.keyCode === 229) {
                      return;
                    }
                    e.preventDefault();
                    commitEditing();
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    canceledByEscapeRef.current = true;
                    committedRef.current = true;
                    onCancelEdit();
                  }
                }}
                style={{
                  fontSize: `${Math.max(16, node.fontSize)}px`,
                  color: resolvedInputTextColor,
                }}
                className={`bg-transparent outline-none resize-none overflow-y-auto text-center w-full h-full leading-snug tracking-tight ${
                  customBgIsDark
                    ? 'placeholder:text-ink-paper-light/60'
                    : 'placeholder:text-muted-soft'
                } ${node.isRoot ? 'font-bold' : 'font-medium'} ${
                  useThemeInk && !customNodeBg ? 'text-ink dark:text-ink-paper-light' : ''
                }`}
                aria-label="編輯節點文字（Enter 完成輸出，Shift+Enter 換行）"
              />
            ) : (
              <div className="grid w-full">
                {/* Invisible mirror keeps card width & height seamlessly aligned with multi-line text */}
                <span
                  aria-hidden="true"
                  style={{ fontSize: `${Math.max(16, node.fontSize)}px` }}
                  className={`invisible col-start-1 row-start-1 whitespace-pre-wrap break-words text-center leading-snug tracking-tight min-w-[110px] ${
                    node.isRoot ? 'font-bold' : 'font-medium'
                  }`}
                >
                  {(draftText || APP_COPY.defaultRootNodeText) +
                    (draftText.endsWith('\n') ? ' ' : '')}
                </span>
                <textarea
                  ref={editorRef}
                  data-node-editor="true"
                  enterKeyHint="done"
                  rows={1}
                  value={draftText}
                  placeholder={APP_COPY.defaultRootNodeText}
                  onPointerDown={(e) => e.stopPropagation()}
                  onChange={(e) => {
                    const next = e.target.value;
                    draftTextRef.current = next;
                    setDraftText(next);
                    onTypingActivity?.(node.id);
                    if (!isComposingRef.current) {
                      scheduleLiveTextBroadcast(next);
                    }
                  }}
                  onCompositionStart={() => {
                    isComposingRef.current = true;
                  }}
                  onCompositionUpdate={(e) => {
                    draftTextRef.current = e.currentTarget.value;
                    onTypingActivity?.(node.id);
                  }}
                  onCompositionEnd={(e) => {
                    isComposingRef.current = false;
                    const next = e.currentTarget.value;
                    draftTextRef.current = next;
                    setDraftText(next);
                    onTypingActivity?.(node.id);
                    scheduleLiveTextBroadcast(next, true);
                  }}
                  onBlur={commitEditing}
                  onKeyDown={(e) => {
                    const keyLower = e.key.toLowerCase();
                    if (
                      (e.metaKey || e.ctrlKey) &&
                      !e.altKey &&
                      !e.shiftKey &&
                      (keyLower === 'd' || keyLower === 's')
                    ) {
                      return;
                    }
                    e.stopPropagation();
                    if (e.key === 'Enter' && !e.shiftKey) {
                      if (isComposingRef.current || e.nativeEvent.isComposing || e.keyCode === 229) {
                        return;
                      }
                      e.preventDefault();
                      commitEditing();
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      canceledByEscapeRef.current = true;
                      committedRef.current = true;
                      onCancelEdit();
                    }
                  }}
                  style={{
                    fontSize: `${Math.max(16, node.fontSize)}px`,
                    color: resolvedInputTextColor,
                  }}
                  className={`col-start-1 row-start-1 bg-transparent outline-none resize-none overflow-hidden text-center w-full h-full leading-snug tracking-tight ${
                    customBgIsDark
                      ? 'placeholder:text-ink-paper-light/60'
                      : 'placeholder:text-muted-soft'
                  } ${node.isRoot ? 'font-bold' : 'font-medium'} ${
                    useThemeInk && !customNodeBg ? 'text-ink dark:text-ink-paper-light' : ''
                  }`}
                  aria-label="編輯節點文字（Enter 完成輸出，Shift+Enter 換行）"
                />
              </div>
            )
          ) : (
            <div
              data-node-text="true"
              style={{
                fontSize: `${node.fontSize}px`,
                color: resolvedDisplayTextColor,
              }}
              className={`text-center leading-snug tracking-tight ${
                hasCustomWidth
                  ? 'w-full break-words whitespace-pre-wrap'
                  : (node.text || APP_COPY.defaultRootNodeText).length <= 10 &&
                      !(node.text || '').includes('\n')
                    ? 'whitespace-nowrap'
                    : 'break-words whitespace-pre-wrap'
              } ${node.isRoot ? 'font-bold' : 'font-medium'} ${
                useThemeInk && !customNodeBg
                  ? isPlaceholderText
                    ? 'text-muted-soft dark:text-ink-mist'
                    : 'text-ink dark:text-ink-paper-light'
                  : ''
              }`}
            >
              {node.text || APP_COPY.defaultRootNodeText}
            </div>
          )}

          {/* Connect Source Indicator Badge */}
          {isConnectSource && (
            <span className="pointer-events-none absolute -top-3 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-blueStroke text-surface text-[11px] font-medium tracking-wide whitespace-nowrap shadow-sm">
              關聯起點
            </span>
          )}
        </div>

        {/* Floating Newline & Done Pill beneath active inline editor (touch + desktop friendly) */}
        {isEditing && (
          <div
            data-node-edit-actions="true"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
            }}
            onMouseDown={(e) => e.preventDefault()}
            className="pointer-events-auto absolute top-full mt-2 left-1/2 -translate-x-1/2 z-40 flex items-center gap-1 px-1.5 py-1 rounded-full bg-surface/95 dark:bg-night-elevated/95 backdrop-blur-md border border-line dark:border-night-border shadow-nodes-pill whitespace-nowrap"
          >
            <button
              type="button"
              data-node-newline-btn="true"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
                lastNewlinePointerAtRef.current = performance.now();
                insertNewlineAtCaret();
              }}
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.stopPropagation();
                if (performance.now() - lastNewlinePointerAtRef.current < 300) return;
                insertNewlineAtCaret();
              }}
              title="在游標處換行（Shift+Enter）"
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium text-ink dark:text-ink-paper-light hover:bg-paper dark:hover:bg-night-slate transition-colors duration-150 tactile-press"
            >
              <CornerDownLeft className="w-3 h-3" />
              <span>換行</span>
            </button>
            <span aria-hidden="true" className="w-px h-3.5 bg-line dark:bg-night-line" />
            <button
              type="button"
              data-node-commit-btn="true"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
                commitEditing();
              }}
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.stopPropagation();
                commitEditing();
              }}
              title="完成並儲存（Enter 或點擊空白處）"
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-ink text-surface dark:bg-rootStroke dark:text-night-ink hover:opacity-90 transition-opacity duration-150 tactile-press"
            >
              <Check className="w-3 h-3" />
              <span>完成</span>
            </button>
          </div>
        )}

        {/* Live Dimension Pill while actively resizing */}
        {isResizing && hasCustomWidth && hasCustomHeight && (
          <span
            data-node-size-badge="true"
            className="pointer-events-none absolute -bottom-8 left-1/2 -translate-x-1/2 z-40 px-2.5 py-0.5 rounded-full bg-ink/90 dark:bg-surface/95 text-surface dark:text-ink font-mono text-[11px] tabular-nums whitespace-nowrap shadow-nodes-pill"
          >
            {node.width} × {node.height}
          </span>
        )}

        {/* Discreet Detach Button diagonally top-left on child nodes to sever parent link cleanly */}
        {Boolean(node.parentId) &&
          onDetachNode &&
          isSelected &&
          !isMultiSelected &&
          !isEditing &&
          !isResizing &&
          activeTool === 'select' && (
          <button
            type="button"
            data-node-detach-btn="true"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onDetachNode(node.id);
            }}
            aria-label="斷開與父節點的連接"
            title="斷開與父節點的連接（拖曳至其他節點上可重新接續）"
            className="pointer-events-auto absolute -top-10 -left-8 w-8 h-8 flex items-center justify-center z-30 tactile-press"
          >
            <span className="w-7 h-7 rounded-full bg-surface dark:bg-night-elevated border border-rootStroke/60 text-ink dark:text-rootStroke shadow-nodes-pill hover:bg-rootStroke hover:text-night-ink hover:border-rootStroke flex items-center justify-center transition-colors duration-150">
              <Unlink2 className="w-3.5 h-3.5" />
            </span>
          </button>
        )}

        {/* Discreet Delete Button positioned diagonally outside to prevent misclicks near '+' add buttons */}
        {resolvedCanDelete &&
          isSelected &&
          !isMultiSelected &&
          !isEditing &&
          !isResizing &&
          activeTool === 'select' && (
          <button
            type="button"
            data-node-delete-btn="true"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onDeleteNode(node.id);
            }}
            aria-label={node.isRoot ? '刪除此核心節點與其分支' : '刪除此分支節點與子分支'}
            title={node.isRoot ? '刪除核心節點' : '刪除分支節點'}
            className="pointer-events-auto absolute -top-10 -right-8 w-8 h-8 flex items-center justify-center z-30 tactile-press"
          >
            <span className="w-7 h-7 rounded-full bg-surface dark:bg-night-elevated border border-danger/55 text-danger dark:text-danger-soft shadow-nodes-pill hover:bg-danger hover:text-surface hover:border-danger flex items-center justify-center transition-colors duration-150">
              <Trash2 className="w-3.5 h-3.5" />
            </span>
          </button>
        )}

        {/* Corner Resize Handles when singly selected (drag to resize freely, Alt for center scale, double-click to reset) */}
        {showResizeHandles && (
          <>
            {/* Primary Bottom-Right Corner Resize Grip */}
            <button
              type="button"
              data-node-resize-handle="se"
              style={{ touchAction: 'none' }}
              onPointerDown={(e) => handleResizePointerDown('se', e)}
              onPointerMove={handleResizePointerMove}
              onPointerUp={handleResizePointerUp}
              onPointerCancel={handleResizePointerUp}
              onDoubleClick={(e) => {
                e.stopPropagation();
                onResetSize?.(node.id);
              }}
              aria-label="拖曳調整節點長寬"
              title="拖曳調整長寬（按住 Alt 置中縮放 · 雙擊恢復自動大小）"
              className="pointer-events-auto absolute -bottom-3.5 -right-3.5 z-30 w-8 h-8 flex items-center justify-center cursor-nwse-resize"
            >
              <span
                className={`w-[22px] h-[22px] rounded-full border shadow-nodes-pill flex items-center justify-center transition-colors duration-150 ${
                  isResizing
                    ? 'bg-ink dark:bg-rootStroke border-ink dark:border-rootStroke text-surface dark:text-night-ink'
                    : 'bg-surface/95 dark:bg-night-elevated/95 border-rootStroke text-ink dark:text-ink-paper-light hover:bg-ink hover:text-surface hover:border-ink dark:hover:bg-rootStroke dark:hover:text-night-ink'
                }`}
              >
                <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className="w-3 h-3">
                  <path
                    d="M3.5 7.5V3.5H7.5M12.5 8.5V12.5H8.5M3.8 3.8L12.2 12.2"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
            </button>

            {/* Secondary Corner Anchors (NW, SW, and NE when node isn't deletable) */}
            {secondaryCorners.map(({ corner, positionClass, cursorClass: cornerCursor, label }) => (
              <button
                key={corner}
                type="button"
                data-node-resize-handle={corner}
                style={{ touchAction: 'none' }}
                onPointerDown={(e) => handleResizePointerDown(corner, e)}
                onPointerMove={handleResizePointerMove}
                onPointerUp={handleResizePointerUp}
                onPointerCancel={handleResizePointerUp}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  onResetSize?.(node.id);
                }}
                aria-label={label}
                title={label}
                className={`pointer-events-auto absolute ${positionClass} z-30 w-6 h-6 flex items-center justify-center ${cornerCursor}`}
              >
                <span className="w-3 h-3 rounded-full bg-surface dark:bg-night-elevated border-2 border-rootStroke shadow-sm hover:scale-125 transition-transform duration-150" />
              </button>
            ))}
          </>
        )}

        {/* 4-Directional Circular '+' Fan Expansion Buttons (parent-facing '+' inserts a new parent node in between) */}
        {showDirectionButtons &&
          DIRECTION_BUTTONS.map(({ dir, label, positionClass }) => {
            const isParentFacing = Boolean(
              node.parentId &&
                node.direction &&
                getOppositeDirection(node.direction) === dir &&
                onInsertParent,
            );
            const buttonLabel = isParentFacing ? '在中間插入新的父節點' : label;
            const triggerAdd = () => {
              if (isParentFacing && onInsertParent) {
                onInsertParent(node.id);
              } else {
                onAddBranch(node.id, dir);
              }
            };
            return (
              <button
                key={dir}
                type="button"
                aria-label={buttonLabel}
                title={buttonLabel}
                data-insert-parent={isParentFacing ? 'true' : undefined}
                onPointerDown={(e) => {
                  if (e.button !== 0 && e.pointerType === 'mouse') return;
                  e.stopPropagation();
                  // On mouse/trackpad, fire immediately on pointerDown so rapid clicks or
                  // clickpad jitter during the 200ms layout transition NEVER drop a click!
                  if (e.pointerType === 'mouse') {
                    e.preventDefault();
                    lastAddPointerTsRef.current = performance.now();
                    triggerAdd();
                    return;
                  }
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {
                    // ignore capture error
                  }
                  addBtnPointerRef.current = {
                    dir,
                    pointerId: e.pointerId,
                    startX: e.clientX,
                    startY: e.clientY,
                  };
                }}
                onPointerUp={(e) => {
                  const st = addBtnPointerRef.current;
                  if (!st || st.pointerId !== e.pointerId || st.dir !== dir) return;
                  addBtnPointerRef.current = null;
                  e.stopPropagation();
                  try {
                    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                      e.currentTarget.releasePointerCapture(e.pointerId);
                    }
                  } catch {
                    // ignore release error
                  }
                  if (Math.hypot(e.clientX - st.startX, e.clientY - st.startY) <= 18) {
                    lastAddPointerTsRef.current = performance.now();
                    triggerAdd();
                  }
                }}
                onPointerCancel={(e) => {
                  if (addBtnPointerRef.current?.pointerId === e.pointerId) {
                    addBtnPointerRef.current = null;
                  }
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  // Deduplicate pointerDown/pointerUp trigger; still handles keyboard Enter/Space & synthetic clicks
                  if (performance.now() - lastAddPointerTsRef.current < 320) return;
                  triggerAdd();
                }}
                className={`absolute ${positionClass} w-9 h-9 flex z-20 transition-opacity duration-150 tactile-press ${
                  handlesVisible
                    ? 'opacity-100 pointer-events-auto'
                    : 'opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto focus-visible:opacity-100 focus-visible:pointer-events-auto'
                }`}
              >
                <span className="w-[26px] h-[26px] rounded-full bg-surface/95 dark:bg-night-elevated/95 border border-borderStrong dark:border-night-border text-ink dark:text-ink-paper-light shadow-nodes-pill hover:bg-ink hover:text-surface hover:border-ink dark:hover:bg-rootStroke dark:hover:text-night-ink dark:hover:border-rootStroke flex items-center justify-center transition-colors duration-150">
                  <Plus className="w-3.5 h-3.5 stroke-[2.4]" />
                </span>
              </button>
            );
          })}
      </div>
    </div>
  );
});

MindMapNodeCard.displayName = 'MindMapNodeCard';

export default MindMapNodeCard;
