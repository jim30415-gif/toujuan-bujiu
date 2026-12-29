import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, MousePointer2 } from 'lucide-react';
import { CanvasImageFrame } from '../components/CanvasImageFrame';
import { CanvasNotebookCard, NOTEBOOK_PAPER_PRESETS } from '../components/CanvasNotebookCard';
import { FloatingPenOrb } from '../components/FloatingPenOrb';
import {
  doesStrokeIntersectPoint,
  FreehandInkLayer,
} from '../components/FreehandInkLayer';
import { InsertImageModal } from '../components/InsertImageModal';
import { MindMapNodeCard } from '../components/MindMapNodeCard';
import { MindMapToolbar } from '../components/MindMapToolbar';
import { PdfImportModal } from '../components/PdfImportModal';
import { RelationEdgeLayer } from '../components/RelationEdgeLayer';
import {
  APP_COPY,
  BRUSH_SIZE_OPTIONS,
  HIGHLIGHTER_COLORS,
  INK_TEXT_COLORS,
} from '../data/mockData';
import {
  addBalancedBranchNode,
  addCoreRootNode,
  appendImportedMindMap,
  collectDescendantIds,
  deleteNodeAndSubtree,
  deleteNodesAndSubtrees,
  detachNodeFromParent,
  estimateNodeBounds,
  insertParentNodeBefore,
  rearrangeAllMindMapNodes,
  rearrangeSelectedMindMapNodes,
  reparentNodesOntoTarget,
} from '../hooks/useMindMapLayout';
import { usePdfMindMap } from '../hooks/usePdfMindMap';
import { compressImageDataUrlForSupabase } from '../services/cloudDriveService';
import type {
  BranchDirection,
  CanvasImageItem,
  CanvasNoteBlock,
  CloudConfigPatch,
  CloudSyncState,
  CollaboratorPresence,
  DriveAssetArchiveResult,
  FloatingOrbSettings,
  FreehandStroke,
  MindMapLiveDelta,
  MindMapNode,
  MindMapRelation,
  MindMapTool,
  NotebookPaperStyle,
  PeerActionKind,
  PenSettings,
  RemoteCursor,
  RemoteLiveStroke,
  StrokePoint,
  StudyGroup,
  SubjectIsland,
  SubjectMindMap,
} from '../types';
import { hexToHighlighterRgba, normalizeHexColor } from '../utils/colorUtils';
import {
  detectScribbleEraseStroke,
  findAttachedNodeIdForStroke,
  loadPenSettings,
  savePenSettings,
  stabilizeStrokePoint,
  syncAttachedStrokesWithMovedNodes,
} from '../utils/penStrokeEngine';

export interface SubjectMindMapPageProps {
  readonly group: StudyGroup;
  readonly subject: SubjectIsland;
  readonly cloud: CloudSyncState;
  readonly onlineMembers?: readonly CollaboratorPresence[];
  readonly autoConnectingToCollab?: boolean;
  readonly remoteCursors?: readonly RemoteCursor[];
  readonly remoteLiveStrokes?: readonly RemoteLiveStroke[];
  readonly selfClientId?: string;
  readonly onCursorMove?: (
    subjectId: string,
    x: number,
    y: number,
    activity?: { readonly activeNodeId?: string | null; readonly action?: PeerActionKind },
  ) => void;
  readonly onLiveDelta?: (delta: MindMapLiveDelta) => void;
  readonly onPeerActivityChange?: (activity: {
    readonly activeNodeId?: string | null;
    readonly action?: PeerActionKind;
  }) => void;
  readonly onLocalEditingNodeChange?: (nodeId: string | null) => void;
  readonly onManualSync?: () => Promise<{ readonly ok: boolean; readonly message: string }>;
  readonly onPublishRoomToCollab?: () => Promise<{ readonly ok: boolean; readonly message: string }>;
  readonly onSaveCloudConfig?: (patch: CloudConfigPatch) => void;
  readonly onArchiveAssetToDrive?: (
    subfolder: 'assets' | 'exports',
    filename: string,
    blobOrDataUrl: Blob | string,
  ) => Promise<DriveAssetArchiveResult>;
  readonly onBackToGroup: () => void;
  readonly onUpdateMindMap: (
    updater: (prev: SubjectMindMap) => SubjectMindMap,
    options?: { readonly transient?: boolean },
  ) => void;
}

interface CameraState {
  readonly panX: number;
  readonly panY: number;
  readonly zoom: number;
}

interface CopiedMindMapPayload {
  readonly sourceSubjectId: string;
  readonly nodes: readonly MindMapNode[];
  readonly relations: readonly MindMapRelation[];
  readonly strokes?: readonly FreehandStroke[];
  readonly pasteCount: number;
}

interface MarqueeWorldRect {
  readonly startX: number;
  readonly startY: number;
  readonly currentX: number;
  readonly currentY: number;
}

const MAX_UNDO_HISTORY = 30;
const MIN_ZOOM = 0.35;
const MAX_ZOOM = 2.2;
const INITIAL_CAMERA: CameraState = { panX: 0, panY: 28, zoom: 1 };
const CURSOR_THROTTLE_MS = 45;
const LIVE_DELTA_THROTTLE_MS = 45;
const LIVE_STROKE_THROTTLE_MS = 55;
const CLIPBOARD_STORAGE_KEY = 'toujuan_mindmap_clipboard_v1';

let memoryMindMapClipboard: CopiedMindMapPayload | null = null;

function hasClipboardItems(payload: CopiedMindMapPayload | null | undefined): payload is CopiedMindMapPayload {
  if (!payload) return false;
  const hasNodes = Array.isArray(payload.nodes) && payload.nodes.length > 0;
  const hasStrokes = Array.isArray(payload.strokes) && payload.strokes.length > 0;
  return hasNodes || hasStrokes;
}

function readMindMapClipboard(): CopiedMindMapPayload | null {
  if (hasClipboardItems(memoryMindMapClipboard)) {
    return memoryMindMapClipboard;
  }
  try {
    const raw = window.sessionStorage.getItem(CLIPBOARD_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CopiedMindMapPayload;
    if (hasClipboardItems(parsed)) {
      memoryMindMapClipboard = parsed;
      return parsed;
    }
  } catch {
    // Ignore storage read failure
  }
  return null;
}

function writeMindMapClipboard(payload: CopiedMindMapPayload): void {
  memoryMindMapClipboard = payload;
  try {
    window.sessionStorage.setItem(CLIPBOARD_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota failure
  }
}

function clearMindMapClipboard(): void {
  memoryMindMapClipboard = null;
  try {
    window.sessionStorage.removeItem(CLIPBOARD_STORAGE_KEY);
  } catch {
    // Ignore storage removal failure
  }
}

function doesSegmentIntersectRect(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
): boolean {
  let t0 = 0;
  let t1 = 1;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const checks: readonly [number, number][] = [
    [-dx, x1 - minX],
    [dx, maxX - x1],
    [-dy, y1 - minY],
    [dy, maxY - y1],
  ];
  for (const [p, q] of checks) {
    if (Math.abs(p) < 1e-8) {
      if (q < 0) return false;
    } else {
      const r = q / p;
      if (p < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
    }
  }
  return t0 <= t1;
}

function doesStrokeIntersectRect(
  stroke: FreehandStroke,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
): boolean {
  if (!stroke.points || stroke.points.length === 0) return false;
  const pad = Math.max(4, stroke.size * 0.5);
  const rMinX = minX - pad;
  const rMaxX = maxX + pad;
  const rMinY = minY - pad;
  const rMaxY = maxY + pad;

  const first = stroke.points[0];
  if (first.x >= rMinX && first.x <= rMaxX && first.y >= rMinY && first.y <= rMaxY) {
    return true;
  }
  for (let i = 1; i < stroke.points.length; i += 1) {
    const a = stroke.points[i - 1];
    const b = stroke.points[i];
    if (b.x >= rMinX && b.x <= rMaxX && b.y >= rMinY && b.y <= rMaxY) {
      return true;
    }
    if (doesSegmentIntersectRect(a.x, a.y, b.x, b.y, rMinX, rMaxX, rMinY, rMaxY)) {
      return true;
    }
  }
  return false;
}

function clampZoom(val: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number(val.toFixed(3))));
}

function getCursorAccentClasses(token: CollaboratorPresence['accentToken']): {
  readonly icon: string;
  readonly pill: string;
} {
  switch (token) {
    case 'cinnabar':
      return { icon: 'text-cinnabar fill-cinnabar', pill: 'bg-cinnabar text-xuan-elevated' };
    case 'mineral-cyan':
      return {
        icon: 'text-mineral-cyan fill-mineral-cyan',
        pill: 'bg-mineral-cyan text-xuan-elevated',
      };
    case 'pine-jade':
      return { icon: 'text-pine-jade fill-pine-jade', pill: 'bg-pine-jade text-xuan-elevated' };
    case 'gold-radiant':
      return { icon: 'text-gold-deep fill-gold-deep', pill: 'bg-gold-deep text-xuan-elevated' };
  }
}

function formatCursorActionTag(action?: PeerActionKind): string | null {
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
      return '選取中';
    default:
      return null;
  }
}

export const SubjectMindMapPage: React.FC<SubjectMindMapPageProps> = ({
  group,
  subject,
  cloud,
  onlineMembers = [],
  autoConnectingToCollab = false,
  remoteCursors = [],
  remoteLiveStrokes = [],
  selfClientId,
  onCursorMove,
  onLiveDelta,
  onPeerActivityChange,
  onLocalEditingNodeChange,
  onManualSync,
  onPublishRoomToCollab,
  onSaveCloudConfig,
  onArchiveAssetToDrive,
  onBackToGroup,
  onUpdateMindMap,
}) => {
  const mindMap = subject.mindMap;

  const {
    isExporting,
    isImporting,
    importProgress,
    exportMindMapToPdf,
    importPdfFileToMindMap,
    importSampleTextToMindMap,
  } = usePdfMindMap();

  const [activeTool, setActiveTool] = useState<MindMapTool>('select');
  const [camera, setCamera] = useState<CameraState>(INITIAL_CAMERA);
  const [selectedNodeIds, setSelectedNodeIds] = useState<readonly string[]>([]);
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);
  const [draggingNodeId, setDraggingNodeId] = useState<string | null>(null);
  const [reparentTarget, setReparentTarget] = useState<{
    readonly targetId: string;
    readonly direction: BranchDirection;
  } | null>(null);
  const reparentTargetRef = useRef<{
    readonly targetId: string;
    readonly direction: BranchDirection;
  } | null>(null);
  const [resizingNodeId, setResizingNodeId] = useState<string | null>(null);
  const [selectedRelationId, setSelectedRelationId] = useState<string | null>(null);
  const [editingRelationId, setEditingRelationId] = useState<string | null>(null);
  const [selectedBranchEdgeNodeId, setSelectedBranchEdgeNodeId] = useState<string | null>(null);
  const [editingBranchEdgeNodeId, setEditingBranchEdgeNodeId] = useState<string | null>(null);
  const [selectedImageId, setSelectedImageId] = useState<string | null>(null);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [selectedStrokeIds, setSelectedStrokeIds] = useState<readonly string[]>([]);
  const [isDraggingStrokeSelection, setIsDraggingStrokeSelection] = useState(false);
  const [connectSourceId, setConnectSourceId] = useState<string | null>(null);
  const [marqueeRect, setMarqueeRect] = useState<MarqueeWorldRect | null>(null);
  const [hasClipboardNodes, setHasClipboardNodes] = useState<boolean>(() =>
    Boolean(readMindMapClipboard()),
  );

  const [defaultFontSize, setDefaultFontSize] = useState<number>(22);
  const [defaultTextColor, setDefaultTextColor] = useState<string>(INK_TEXT_COLORS[0].hex);
  const [defaultNodeColor, setDefaultNodeColor] = useState<string>('');
  const [brushColor, setBrushColor] = useState<string>(INK_TEXT_COLORS[0].hex);
  const [brushSize, setBrushSize] = useState<number>(BRUSH_SIZE_OPTIONS[1].size);
  const [highlighterColor, setHighlighterColor] = useState<string>(HIGHLIGHTER_COLORS[0].hex);

  const [activeStroke, setActiveStroke] = useState<FreehandStroke | null>(null);
  const [eraserPreview, setEraserPreview] = useState<{
    readonly x: number;
    readonly y: number;
    readonly radius: number;
  } | null>(null);

  const [isImageModalOpen, setIsImageModalOpen] = useState(false);
  const [isPdfModalOpen, setIsPdfModalOpen] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const [isAutoFocusingCamera, setIsAutoFocusingCamera] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [undoStack, setUndoStack] = useState<readonly SubjectMindMap[]>([]);

  const selectedNodeId =
    selectedNodeIds.length > 0 ? selectedNodeIds[selectedNodeIds.length - 1] : null;
  const selectedNodeSet = useMemo(() => new Set<string>(selectedNodeIds), [selectedNodeIds]);
  const selectedStrokeSet = useMemo(() => new Set<string>(selectedStrokeIds), [selectedStrokeIds]);
  const rootNodeCount = useMemo(
    () => mindMap.nodes.filter((n) => n.isRoot || n.parentId === null).length,
    [mindMap.nodes],
  );

  const selectedStrokesBounds = useMemo(() => {
    if (selectedStrokeIds.length === 0) return null;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let found = false;
    for (const stroke of mindMap.strokes) {
      if (!selectedStrokeSet.has(stroke.id)) continue;
      const pad = Math.max(6, stroke.size * 0.6);
      for (const pt of stroke.points) {
        found = true;
        if (pt.x - pad < minX) minX = pt.x - pad;
        if (pt.x + pad > maxX) maxX = pt.x + pad;
        if (pt.y - pad < minY) minY = pt.y - pad;
        if (pt.y + pad > maxY) maxY = pt.y + pad;
      }
    }
    if (!found) return null;
    const framePad = 10;
    return {
      minX: minX - framePad,
      maxX: maxX + framePad,
      minY: minY - framePad,
      maxY: maxY + framePad,
    };
  }, [mindMap.strokes, selectedStrokeIds.length, selectedStrokeSet]);

  const selectedStrokePrimaryColor = useMemo(() => {
    if (selectedStrokeIds.length === 0) return brushColor;
    for (const stroke of mindMap.strokes) {
      if (selectedStrokeSet.has(stroke.id)) {
        return stroke.color;
      }
    }
    return brushColor;
  }, [brushColor, mindMap.strokes, selectedStrokeIds.length, selectedStrokeSet]);

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const mindMapRef = useRef<SubjectMindMap>(mindMap);
  mindMapRef.current = mindMap;

  const selectedNodeIdsRef = useRef<readonly string[]>(selectedNodeIds);
  selectedNodeIdsRef.current = selectedNodeIds;

  const selectedStrokeIdsRef = useRef<readonly string[]>(selectedStrokeIds);
  selectedStrokeIdsRef.current = selectedStrokeIds;

  const cameraRef = useRef<CameraState>(camera);
  cameraRef.current = camera;

  const lastCursorEmitRef = useRef<number>(0);
  const lastDragDeltaRef = useRef<number>(0);
  const lastResizeDeltaRef = useRef<number>(0);
  const lastStrokeDeltaRef = useRef<number>(0);
  const editTextSnapshotRef = useRef<{
    readonly nodeId: string;
    readonly snapshot: SubjectMindMap;
    readonly initialText: string;
    readonly streamedLive: boolean;
  } | null>(null);
  const currentActivityRef = useRef<{
    readonly activeNodeId: string | null;
    readonly action: PeerActionKind;
  }>({ activeNodeId: null, action: 'viewing' });
  const [draggingNodeIds, setDraggingNodeIds] = useState<ReadonlySet<string>>(() => new Set());
  const dragSnapshotRef = useRef<SubjectMindMap | null>(null);
  const noteUndoSnapshotRef = useRef<SubjectMindMap | null>(null);
  const strokeDragRef = useRef<{
    readonly pointerId: number;
    readonly startClientX: number;
    readonly startClientY: number;
    readonly snapshot: SubjectMindMap;
    readonly originStrokes: ReadonlyMap<string, readonly StrokePoint[]>;
    readonly originNodes: ReadonlyMap<string, { readonly x: number; readonly y: number }>;
    moved: boolean;
  } | null>(null);
  const multiDragRef = useRef<{
    readonly anchorId: string;
    readonly anchorOriginX: number;
    readonly anchorOriginY: number;
    readonly originPanX: number;
    readonly originPanY: number;
    readonly startClientX: number | null;
    readonly startClientY: number | null;
    lastClientX: number | null;
    lastClientY: number | null;
    readonly directlyDraggedIds: ReadonlySet<string>;
    readonly origins: ReadonlyMap<string, { readonly x: number; readonly y: number }>;
  } | null>(null);
  const marqueeGestureRef = useRef<{
    readonly pointerId: number;
    readonly startWorldX: number;
    readonly startWorldY: number;
    lastClientX: number;
    lastClientY: number;
    readonly baseSelectedIds: readonly string[];
    readonly baseSelectedStrokeIds: readonly string[];
    readonly initiatedByTool: boolean;
  } | null>(null);
  const edgeAutoPanRafRef = useRef<number | null>(null);
  const edgeAutoPanModeRef = useRef<'marquee' | 'node-drag' | null>(null);
  const activeStrokeRef = useRef<FreehandStroke | null>(null);
  const isErasingRef = useRef(false);
  const erasedDuringGestureRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);
  const autoFocusTimerRef = useRef<number | null>(null);
  const colorUndoCoalesceRef = useRef<{
    readonly kind: 'text' | 'node' | 'stroke';
    readonly selectionKey: string;
    readonly timestamp: number;
  } | null>(null);

  const flushActiveInlineEditor = useCallback(() => {
    const activeEl = document.activeElement as HTMLElement | null;
    if (
      activeEl &&
      (activeEl.dataset.nodeEditor === 'true' ||
        activeEl.dataset.relationEditor === 'true' ||
        activeEl.dataset.branchLabelEditor === 'true' ||
        activeEl.dataset.captionEditor === 'true')
    ) {
      activeEl.blur();
    }
  }, []);

  const focusWorldPointIntoTypingZone = useCallback(
    (worldX: number, worldY: number, forceCenterWhenKeyboardOpen = false) => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      // Prevent mobile browsers from shifting document/canvas scroll offsets when virtual keyboard opens
      if (window.scrollY !== 0 || window.scrollX !== 0) {
        window.scrollTo(0, 0);
      }
      if (canvas.scrollTop !== 0 || canvas.scrollLeft !== 0) {
        canvas.scrollTop = 0;
        canvas.scrollLeft = 0;
      }

      const rect = canvas.getBoundingClientRect();
      const vv = window.visualViewport;
      const vvLeft = vv?.offsetLeft ?? 0;
      const vvTop = vv?.offsetTop ?? 0;
      const vvWidth = vv?.width ?? window.innerWidth;
      const vvHeight = vv?.height ?? window.innerHeight;
      const keyboardHeight = Math.max(0, window.innerHeight - vvHeight - vvTop);
      const isKeyboardLikelyOpen = keyboardHeight > 90;

      const toolbarEl = document.querySelector<HTMLElement>('[data-mindmap-toolbar-header="true"]');
      const toolbarBottom = toolbarEl ? toolbarEl.getBoundingClientRect().bottom : 64;

      const safeTop = Math.max(vvTop + 12, toolbarBottom + 14);
      const safeBottom = vvTop + vvHeight - 20;
      const safeLeft = vvLeft + 24;
      const safeRight = vvLeft + vvWidth - 24;

      if (safeBottom <= safeTop + 36) return;

      const cam = cameraRef.current;
      const canvasCenterX = rect.left + rect.width * 0.5;
      const canvasCenterY = rect.top + rect.height * 0.5;
      const screenX = canvasCenterX + cam.panX + worldX * cam.zoom;
      const screenY = canvasCenterY + cam.panY + worldY * cam.zoom;

      const marginY = Math.min(44, (safeBottom - safeTop) * 0.22);
      const marginX = Math.min(72, (safeRight - safeLeft) * 0.22);
      const isOutsideSafeZone =
        screenY < safeTop + marginY ||
        screenY > safeBottom - marginY ||
        screenX < safeLeft + marginX ||
        screenX > safeRight - marginX;

      if (!isOutsideSafeZone && !(forceCenterWhenKeyboardOpen && isKeyboardLikelyOpen)) {
        return;
      }

      const targetScreenX = vvLeft + vvWidth * 0.5;
      const targetScreenY = (safeTop + safeBottom) * 0.5;
      const nextPanX = Math.round(targetScreenX - canvasCenterX - worldX * cam.zoom);
      const nextPanY = Math.round(targetScreenY - canvasCenterY - worldY * cam.zoom);

      if (Math.abs(nextPanX - cam.panX) < 3 && Math.abs(nextPanY - cam.panY) < 3) {
        return;
      }

      if (autoFocusTimerRef.current !== null) {
        window.clearTimeout(autoFocusTimerRef.current);
      }
      setIsAutoFocusingCamera(true);
      setCamera((prev) => ({
        ...prev,
        panX: nextPanX,
        panY: nextPanY,
      }));
      autoFocusTimerRef.current = window.setTimeout(() => {
        setIsAutoFocusingCamera(false);
        autoFocusTimerRef.current = null;
      }, 260);
    },
    [],
  );

  const ensureNodeInTypingZone = useCallback(
    (nodeId: string, forceCenterWhenKeyboardOpen = false) => {
      const target = mindMapRef.current.nodes.find((n) => n.id === nodeId);
      if (!target) return;
      focusWorldPointIntoTypingZone(target.x, target.y, forceCenterWhenKeyboardOpen);
    },
    [focusWorldPointIntoTypingZone],
  );

  const ensureRelationInTypingZone = useCallback(
    (relationId: string, forceCenterWhenKeyboardOpen = false) => {
      const rel = mindMapRef.current.relations.find((r) => r.id === relationId);
      if (!rel) return;
      const findPos = (id: string): { readonly x: number; readonly y: number } | null => {
        const node = mindMapRef.current.nodes.find((n) => n.id === id);
        if (node) return { x: node.x, y: node.y };
        const img = mindMapRef.current.images.find((i) => i.id === id);
        if (img) return { x: img.x + (img.width + 24) * 0.5, y: img.y + (img.height + 52) * 0.5 };
        return null;
      };
      const a = findPos(rel.sourceId);
      const b = findPos(rel.targetId);
      if (!a || !b) return;
      const midX = (a.x + b.x) * 0.5 + (rel.labelOffsetX ?? 0);
      const midY = (a.y + b.y) * 0.5 + (rel.labelOffsetY ?? 0);
      focusWorldPointIntoTypingZone(midX, midY, forceCenterWhenKeyboardOpen);
    },
    [focusWorldPointIntoTypingZone],
  );

  useEffect(() => {
    return () => {
      if (autoFocusTimerRef.current !== null) {
        window.clearTimeout(autoFocusTimerRef.current);
      }
    };
  }, []);

  // Track mobile/tablet virtual keyboard open/resize and smoothly center the active editor into the typing zone
  useEffect(() => {
    if (!editingNodeId && !editingRelationId) return undefined;

    const recenter = (forceCenter: boolean) => {
      if (editingNodeId) {
        ensureNodeInTypingZone(editingNodeId, forceCenter);
      } else if (editingRelationId) {
        ensureRelationInTypingZone(editingRelationId, forceCenter);
      }
    };

    const rafId = window.requestAnimationFrame(() => recenter(true));
    const t1 = window.setTimeout(() => recenter(true), 140);
    const t2 = window.setTimeout(() => recenter(true), 340);

    const vv = window.visualViewport;
    const handleViewportChange = () => {
      recenter(true);
    };
    vv?.addEventListener('resize', handleViewportChange);
    vv?.addEventListener('scroll', handleViewportChange);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      vv?.removeEventListener('resize', handleViewportChange);
      vv?.removeEventListener('scroll', handleViewportChange);
    };
  }, [editingNodeId, editingRelationId, ensureNodeInTypingZone, ensureRelationInTypingZone]);

  const panGestureRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    originPanX: number;
    originPanY: number;
  } | null>(null);

  const delegatedPanRef = useRef<{
    startClientX: number;
    startClientY: number;
    originPanX: number;
    originPanY: number;
  } | null>(null);

  // GoodNotes-style pen settings (persisted in localStorage)
  const [penSettings, setPenSettings] = useState<PenSettings>(loadPenSettings);
  const handleUpdatePenSettings = useCallback((patch: Partial<PenSettings>) => {
    setPenSettings((prev) => {
      const next: PenSettings = { ...prev, ...patch };
      savePenSettings(next);
      return next;
    });
  }, []);

  // Floating Apple Pencil quick-switch orb settings (persisted in localStorage)
  const [orbSettings, setOrbSettings] = useState<FloatingOrbSettings>(() => {
    try {
      const raw = window.localStorage.getItem('nodes_floating_orb_v1');
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<FloatingOrbSettings>;
        return {
          visible: typeof parsed.visible === 'boolean' ? parsed.visible : true,
          mode: parsed.mode === 'expand' || parsed.mode === 'toggle' ? parsed.mode : 'toggle',
          pair:
            Array.isArray(parsed.pair) && parsed.pair.length === 2
              ? [parsed.pair[0], parsed.pair[1]]
              : ['brush', 'eraser'],
          x: typeof parsed.x === 'number' ? Math.max(0.05, Math.min(0.95, parsed.x)) : 0.93,
          y: typeof parsed.y === 'number' ? Math.max(0.14, Math.min(0.9, parsed.y)) : 0.78,
        };
      }
    } catch {
      // ignore storage errors
    }
    return {
      visible: true,
      mode: 'toggle',
      pair: ['brush', 'eraser'],
      x: 0.93,
      y: 0.78,
    };
  });
  const handleUpdateOrbSettings = useCallback((patch: Partial<FloatingOrbSettings>) => {
    setOrbSettings((prev) => {
      const next: FloatingOrbSettings = { ...prev, ...patch };
      try {
        window.localStorage.setItem('nodes_floating_orb_v1', JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  // Apple Pencil Hover preview & 1-click rearrange confirmation modal state
  const [hoverPreview, setHoverPreview] = useState<{
    readonly x: number;
    readonly y: number;
    readonly radius: number;
    readonly color: string;
    readonly isEraser?: boolean;
  } | null>(null);
  const [rearrangeConfirmOpen, setRearrangeConfirmOpen] = useState(false);

  // Hold-to-snap straight line refs
  const straightLineTimerRef = useRef<number | null>(null);
  const straightLineAnchorRef = useRef<{ readonly x: number; readonly y: number } | null>(null);
  const clearStraightLineTimer = useCallback(() => {
    if (straightLineTimerRef.current !== null) {
      window.clearTimeout(straightLineTimerRef.current);
      straightLineTimerRef.current = null;
    }
  }, []);
  useEffect(() => clearStraightLineTimer, [clearStraightLineTimer]);

  // Best-effort hardware stylus side-button / Apple Pencil double-tap toggle listener
  useEffect(() => {
    const handleStylusAux = (ev: MouseEvent) => {
      if (ev.button === 5 || ev.button === 2) {
        const ptr = ev as unknown as PointerEvent;
        if (ptr.pointerType !== 'pen') return;
        ev.preventDefault();
        setActiveTool((prev) => {
          const [toolA, toolB] = orbSettings.pair;
          return prev === toolA ? toolB : toolA;
        });
      }
    };
    window.addEventListener('auxclick', handleStylusAux);
    return () => window.removeEventListener('auxclick', handleStylusAux);
  }, [orbSettings.pair]);

  // Stylus-only drawing mode (default ON: prevents palm marks/breaks on iPad; desktop mouse still works; 1-tap toggle for finger drawing)
  const [stylusOnly, setStylusOnly] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('nodes_stylus_only_v1');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const handleToggleStylusOnly = useCallback(() => {
    setStylusOnly((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('nodes_stylus_only_v1', next ? '1' : '0');
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, []);

  // Two-finger pinch-to-zoom pointer tracker for touch devices (with palm rejection & stale pruning)
  const activePointersRef = useRef<
    Map<number, { x: number; y: number; pointerType: string; ts: number }>
  >(new Map());
  const activeStrokePointerIdRef = useRef<number | null>(null);
  const activeStrokeMetaRef = useRef<{ pointerType: string; startedAt: number } | null>(null);
  const activeEraserPointerIdRef = useRef<number | null>(null);
  const activeEraserMetaRef = useRef<string | null>(null);
  const lastPenActivityTsRef = useRef<number>(0);
  const pinchStateRef = useRef<{
    startDist: number;
    startZoom: number;
    startPanX: number;
    startPanY: number;
    startMidX: number;
    startMidY: number;
  } | null>(null);

  // Reset local interaction state when switching subjects (keep clipboard for cross-subject paste!)
  useEffect(() => {
    setCamera(INITIAL_CAMERA);
    setSelectedNodeIds([]);
    setEditingNodeId(null);
    setSelectedRelationId(null);
    setEditingRelationId(null);
    setSelectedImageId(null);
    setConnectSourceId(null);
    setMarqueeRect(null);
    setUndoStack([]);
    setActiveTool('select');
    setHasClipboardNodes(Boolean(readMindMapClipboard()));
  }, [subject.id]);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const pushUndoSnapshot = useCallback((snapshot: SubjectMindMap) => {
    setUndoStack((prev) => {
      const next = [...prev, snapshot];
      return next.length > MAX_UNDO_HISTORY ? next.slice(next.length - MAX_UNDO_HISTORY) : next;
    });
  }, []);

  const commitWithUndo = useCallback(
    (updater: (prev: SubjectMindMap) => SubjectMindMap) => {
      pushUndoSnapshot(mindMapRef.current);
      onUpdateMindMap(updater);
    },
    [onUpdateMindMap, pushUndoSnapshot],
  );

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const previousState = prev[prev.length - 1];
      onUpdateMindMap(() => previousState);
      return prev.slice(0, -1);
    });
    setEditingNodeId(null);
    setEditingRelationId(null);
  }, [onUpdateMindMap]);

  // Convert client screen coordinates into world coordinates centered at (0, 0)
  const clientToWorld = useCallback((clientX: number, clientY: number): StrokePoint => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    const cam = cameraRef.current;
    const x = (clientX - rect.left - rect.width / 2 - cam.panX) / cam.zoom;
    const y = (clientY - rect.top - rect.height / 2 - cam.panY) / cam.zoom;
    return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) };
  }, []);

  const stopEdgeAutoPan = useCallback(() => {
    if (edgeAutoPanRafRef.current !== null) {
      window.cancelAnimationFrame(edgeAutoPanRafRef.current);
      edgeAutoPanRafRef.current = null;
    }
    edgeAutoPanModeRef.current = null;
  }, []);

  useEffect(() => {
    window.addEventListener('blur', stopEdgeAutoPan);
    return () => {
      window.removeEventListener('blur', stopEdgeAutoPan);
      stopEdgeAutoPan();
    };
  }, [stopEdgeAutoPan]);

  const computeEdgeAutoPanVelocity = useCallback(
    (clientX: number, clientY: number): { readonly vx: number; readonly vy: number } => {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0 || rect.height <= 0) return { vx: 0, vy: 0 };

      const toolbarEl = document.querySelector<HTMLElement>('[data-mindmap-toolbar-header="true"]');
      const toolbarBottom = toolbarEl ? toolbarEl.getBoundingClientRect().bottom : rect.top + 60;

      const marginX = Math.min(68, rect.width * 0.14);
      const marginY = Math.min(68, rect.height * 0.14);
      const leftEdge = rect.left + marginX;
      const rightEdge = rect.right - marginX;
      const topEdge = Math.max(rect.top + marginY, toolbarBottom + 16);
      const bottomEdge = rect.bottom - marginY;

      const MIN_SPEED = 140;
      const MAX_SPEED = 980;
      const axisSpeed = (penetrationPx: number, margin: number): number => {
        if (penetrationPx <= 0 || margin <= 0) return 0;
        const ratio = Math.min(1.35, penetrationPx / margin);
        return MIN_SPEED + (MAX_SPEED - MIN_SPEED) * ratio * ratio;
      };

      let vx = 0;
      if (clientX < leftEdge) {
        vx = axisSpeed(leftEdge - clientX, marginX);
      } else if (clientX > rightEdge) {
        vx = -axisSpeed(clientX - rightEdge, marginX);
      }

      let vy = 0;
      if (clientY < topEdge) {
        vy = axisSpeed(topEdge - clientY, Math.max(40, topEdge - rect.top));
      } else if (clientY > bottomEdge) {
        vy = -axisSpeed(clientY - bottomEdge, marginY);
      }

      return { vx, vy };
    },
    [],
  );

  const updateMarqueeSelectionAtClient = useCallback(
    (clientX: number, clientY: number) => {
      const marquee = marqueeGestureRef.current;
      if (!marquee) return;
      const pt = clientToWorld(clientX, clientY);
      const minX = Math.min(marquee.startWorldX, pt.x);
      const maxX = Math.max(marquee.startWorldX, pt.x);
      const minY = Math.min(marquee.startWorldY, pt.y);
      const maxY = Math.max(marquee.startWorldY, pt.y);
      setMarqueeRect({
        startX: marquee.startWorldX,
        startY: marquee.startWorldY,
        currentX: pt.x,
        currentY: pt.y,
      });

      const hitIds = new Set<string>(marquee.baseSelectedIds);
      for (const node of mindMapRef.current.nodes) {
        const bounds = estimateNodeBounds(node);
        const halfW = bounds.width / 2;
        const halfH = bounds.height / 2;
        const intersects =
          node.x + halfW >= minX &&
          node.x - halfW <= maxX &&
          node.y + halfH >= minY &&
          node.y - halfH <= maxY;
        if (intersects) {
          hitIds.add(node.id);
        }
      }
      setSelectedNodeIds(Array.from(hitIds));

      const hitStrokeIds = new Set<string>(marquee.baseSelectedStrokeIds);
      for (const stroke of mindMapRef.current.strokes) {
        if (doesStrokeIntersectRect(stroke, minX, maxX, minY, maxY)) {
          hitStrokeIds.add(stroke.id);
        }
      }
      setSelectedStrokeIds(Array.from(hitStrokeIds));
    },
    [clientToWorld],
  );

  // Smooth zoom around viewport center or specific screen point
  const zoomAtPoint = useCallback((nextZoomRaw: number, clientX?: number, clientY?: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    setCamera((prev) => {
      const nextZoom = clampZoom(nextZoomRaw);
      if (nextZoom === prev.zoom) return prev;
      if (!rect || clientX === undefined || clientY === undefined) {
        const ratio = nextZoom / prev.zoom;
        return {
          panX: prev.panX * ratio,
          panY: prev.panY * ratio,
          zoom: nextZoom,
        };
      }
      const cx = clientX - rect.left - rect.width / 2;
      const cy = clientY - rect.top - rect.height / 2;
      const wx = (cx - prev.panX) / prev.zoom;
      const wy = (cy - prev.panY) / prev.zoom;
      return {
        panX: cx - wx * nextZoom,
        panY: cy - wy * nextZoom,
        zoom: nextZoom,
      };
    });
  }, []);

  // Non-passive wheel listener with rAF coalescing so 120Hz laptop trackpad inertia never starves clicks
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    let wheelRafId: number | null = null;
    let pendingPanX = 0;
    let pendingPanY = 0;
    let pendingZoomScale = 1;
    let lastZoomClientX = 0;
    let lastZoomClientY = 0;

    const flushWheel = () => {
      wheelRafId = null;
      if (pendingZoomScale !== 1) {
        const scale = pendingZoomScale;
        pendingZoomScale = 1;
        zoomAtPoint(cameraRef.current.zoom * scale, lastZoomClientX, lastZoomClientY);
      }
      if (pendingPanX !== 0 || pendingPanY !== 0) {
        const dx = pendingPanX;
        const dy = pendingPanY;
        pendingPanX = 0;
        pendingPanY = 0;
        setCamera((prev) => ({
          ...prev,
          panX: prev.panX - dx,
          panY: prev.panY - dy,
        }));
      }
    };

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        pendingZoomScale *= Math.exp(-e.deltaY * 0.0022);
        lastZoomClientX = e.clientX;
        lastZoomClientY = e.clientY;
      } else {
        pendingPanX += e.deltaX;
        pendingPanY += e.deltaY;
      }
      if (wheelRafId === null) {
        wheelRafId = window.requestAnimationFrame(flushWheel);
      }
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', handleWheel);
      if (wheelRafId !== null) window.cancelAnimationFrame(wheelRafId);
    };
  }, [zoomAtPoint]);

  const handleNodeTypingActivity = useCallback(
    (id: string) => {
      ensureNodeInTypingZone(id, false);
    },
    [ensureNodeInTypingZone],
  );

  const isRoomSyncedToCollab = useMemo(
    () =>
      Boolean(
        cloud.user &&
          ((cloud.mode === 'supabase' && group.syncOrigin === 'supabase') ||
            (cloud.mode === 'backend' && group.syncOrigin === 'backend')),
      ),
    [cloud.mode, cloud.user, group.syncOrigin],
  );

  const subjectRemoteCursors = useMemo(
    () =>
      remoteCursors.filter(
        (cursor) =>
          cursor.subjectId === subject.id &&
          (!selfClientId || cursor.clientId !== selfClientId),
      ),
    [remoteCursors, selfClientId, subject.id],
  );

  const subjectRemoteLiveStrokes = useMemo(
    () =>
      remoteLiveStrokes.filter(
        (item) =>
          item.subjectId === subject.id &&
          (!selfClientId || item.clientId !== selfClientId),
      ),
    [remoteLiveStrokes, selfClientId, subject.id],
  );

  // Merge remote peer cursors + Presence activeNodeId so even touch/iPad peers without hover cursors
  // display live focus rings & action pills above the node they are editing/dragging/selecting.
  const remotePeersByNodeId = useMemo(() => {
    const byNode = new Map<string, RemoteCursor[]>();
    const seenKeys = new Set<string>();

    for (const cursor of subjectRemoteCursors) {
      if (!cursor.activeNodeId) continue;
      const peerKey = `${cursor.activeNodeId}::${cursor.clientId || cursor.userId}`;
      if (seenKeys.has(peerKey)) continue;
      seenKeys.add(peerKey);
      const list = byNode.get(cursor.activeNodeId) ?? [];
      list.push(cursor);
      byNode.set(cursor.activeNodeId, list);
    }

    for (const member of onlineMembers) {
      if (!member.activeNodeId || member.activeSubjectId !== subject.id) continue;
      if (selfClientId && member.clientId === selfClientId) continue;
      const peerKey = `${member.activeNodeId}::${member.clientId || member.id}`;
      if (seenKeys.has(peerKey)) continue;
      seenKeys.add(peerKey);
      const list = byNode.get(member.activeNodeId) ?? [];
      list.push({
        clientId: member.clientId,
        userId: member.id,
        name: member.name,
        sealChar: member.sealChar,
        accentToken: member.accentToken,
        avatarUrl: member.avatarUrl,
        groupId: group.id,
        subjectId: subject.id,
        x: member.cursor?.x ?? 0,
        y: member.cursor?.y ?? 0,
        activeNodeId: member.activeNodeId,
        action: member.activeAction ?? 'selecting',
        updatedAt: member.lastSeen,
      });
      byNode.set(member.activeNodeId, list);
    }

    return byNode;
  }, [group.id, onlineMembers, selfClientId, subject.id, subjectRemoteCursors]);

  // Protect the locally-edited node from incoming remote patches overwriting active IME keystrokes
  useEffect(() => {
    onLocalEditingNodeChange?.(editingNodeId);
    return () => {
      onLocalEditingNodeChange?.(null);
    };
  }, [editingNodeId, onLocalEditingNodeChange]);

  // Broadcast live Presence activity (editing / dragging / resizing / drawing / selecting / viewing)
  const isDrawingLive = Boolean(activeStroke);
  useEffect(() => {
    let action: PeerActionKind = 'viewing';
    let activeNodeId: string | null = null;
    if (editingNodeId) {
      action = 'editing';
      activeNodeId = editingNodeId;
    } else if (draggingNodeId) {
      action = 'dragging';
      activeNodeId = draggingNodeId;
    } else if (resizingNodeId) {
      action = 'resizing';
      activeNodeId = resizingNodeId;
    } else if (isDrawingLive) {
      action = 'drawing';
      activeNodeId = null;
    } else if (selectedNodeId) {
      action = 'selecting';
      activeNodeId = selectedNodeId;
    }
    currentActivityRef.current = { activeNodeId, action };
    onPeerActivityChange?.({ activeNodeId, action });
  }, [
    draggingNodeId,
    editingNodeId,
    isDrawingLive,
    onPeerActivityChange,
    resizingNodeId,
    selectedNodeId,
  ]);

  // Smoothly pan whiteboard camera straight to a collaborator's live cursor or active node
  const handleFocusPeerCursor = useCallback(
    (cursor: RemoteCursor) => {
      const cam = cameraRef.current;
      let targetX = cursor.x;
      let targetY = cursor.y;
      if (cursor.activeNodeId) {
        const targetNode = mindMapRef.current.nodes.find((n) => n.id === cursor.activeNodeId);
        if (targetNode) {
          targetX = targetNode.x;
          targetY = targetNode.y;
        }
      }
      if (autoFocusTimerRef.current !== null) {
        window.clearTimeout(autoFocusTimerRef.current);
      }
      setIsAutoFocusingCamera(true);
      setCamera((prev) => ({
        ...prev,
        panX: Math.round(-targetX * cam.zoom),
        panY: Math.round(-targetY * cam.zoom),
      }));
      autoFocusTimerRef.current = window.setTimeout(() => {
        setIsAutoFocusingCamera(false);
        autoFocusTimerRef.current = null;
      }, 280);
      showToast(`已定位至 ${cursor.name} 目前位置`);
    },
    [showToast],
  );

  // Copy & Paste selected nodes and/or handwritten strokes (supports single/multi-select, subtree links & cross-subject paste)
  const handleCopySelectedNodes = useCallback((): boolean => {
    const nodeIds = selectedNodeIdsRef.current;
    const strokeIds = selectedStrokeIdsRef.current;
    if (nodeIds.length === 0 && strokeIds.length === 0) return false;
    const nodeIdSet = new Set(nodeIds);
    const strokeIdSet = new Set(strokeIds);
    const current = mindMapRef.current;
    const copiedNodes = current.nodes.filter((n) => nodeIdSet.has(n.id));
    const copiedStrokes = current.strokes.filter((s) => strokeIdSet.has(s.id));
    if (copiedNodes.length === 0 && copiedStrokes.length === 0) return false;
    const copiedRelations = current.relations.filter(
      (r) => nodeIdSet.has(r.sourceId) && nodeIdSet.has(r.targetId),
    );
    writeMindMapClipboard({
      sourceSubjectId: subject.id,
      nodes: copiedNodes.map((n) => ({ ...n })),
      relations: copiedRelations.map((r) => ({ ...r })),
      strokes: copiedStrokes.map((s) => ({
        ...s,
        points: s.points.map((pt) => ({ ...pt })),
      })),
      pasteCount: 0,
    });
    setHasClipboardNodes(true);
    const summaryParts: string[] = [];
    if (copiedNodes.length > 0) summaryParts.push(`${copiedNodes.length} 個節點`);
    if (copiedStrokes.length > 0) summaryParts.push(`${copiedStrokes.length} 筆手寫`);
    showToast(`已複製 ${summaryParts.join('、')}（點上方「貼上」或按 Ctrl+V）`);
    return true;
  }, [showToast, subject.id]);

  const handleClearClipboard = useCallback(() => {
    clearMindMapClipboard();
    setHasClipboardNodes(false);
  }, []);

  const handlePasteClipboardNodes = useCallback((): boolean => {
    const payload = readMindMapClipboard();
    if (!payload) return false;
    const sourceNodes = payload.nodes ?? [];
    const sourceStrokes = payload.strokes ?? [];
    if (sourceNodes.length === 0 && sourceStrokes.length === 0) return false;

    const nextPasteCount = payload.pasteCount + 1;
    writeMindMapClipboard({ ...payload, pasteCount: nextPasteCount });

    const cam = cameraRef.current;
    const now = Date.now();
    const idMap = new Map<string, string>();

    sourceNodes.forEach((n, idx) => {
      idMap.set(n.id, `node-paste-${now}-${idx}-${Math.random().toString(36).slice(2, 5)}`);
    });

    const isSameSubject = payload.sourceSubjectId === subject.id;
    let sumX = 0;
    let sumY = 0;
    let anchorCount = 0;
    for (const n of sourceNodes) {
      sumX += n.x;
      sumY += n.y;
      anchorCount += 1;
    }
    for (const s of sourceStrokes) {
      if (s.points.length === 0) continue;
      let sMinX = Infinity;
      let sMaxX = -Infinity;
      let sMinY = Infinity;
      let sMaxY = -Infinity;
      for (const pt of s.points) {
        if (pt.x < sMinX) sMinX = pt.x;
        if (pt.x > sMaxX) sMaxX = pt.x;
        if (pt.y < sMinY) sMinY = pt.y;
        if (pt.y > sMaxY) sMaxY = pt.y;
      }
      sumX += (sMinX + sMaxX) / 2;
      sumY += (sMinY + sMaxY) / 2;
      anchorCount += 1;
    }
    const avgX = anchorCount > 0 ? sumX / anchorCount : 0;
    const avgY = anchorCount > 0 ? sumY / anchorCount : 0;

    // Paste near source if still visible on screen; otherwise paste right at current viewport center
    const canvasRect = canvasRef.current?.getBoundingClientRect();
    let isSourceVisible = isSameSubject;
    if (isSameSubject && canvasRect) {
      const screenX = avgX * cam.zoom + cam.panX + canvasRect.width / 2;
      const screenY = avgY * cam.zoom + cam.panY + canvasRect.height / 2;
      isSourceVisible =
        screenX >= 40 &&
        screenX <= canvasRect.width - 40 &&
        screenY >= 64 &&
        screenY <= canvasRect.height - 40;
    }

    let deltaX = nextPasteCount * 48;
    let deltaY = nextPasteCount * 48;

    if (!isSourceVisible) {
      const worldCenterX = -cam.panX / cam.zoom;
      const worldCenterY = -cam.panY / cam.zoom;
      const stagger = (nextPasteCount - 1) * 44;
      deltaX = worldCenterX - avgX + stagger;
      deltaY = worldCenterY - avgY + stagger;
    }

    // Preserve internal parent-child links inside the copied selection,
    // while ALWAYS detaching top-level pasted nodes from their old uncopied parent!
    const pastedNodes: MindMapNode[] = sourceNodes.map((n) => {
      const newId = idMap.get(n.id)!;
      const nextParentId: string | null =
        n.parentId && idMap.has(n.parentId) ? idMap.get(n.parentId)! : null;
      const nextIsRoot = nextParentId === null ? Boolean(n.isRoot) : false;
      const { offsetX: _ox, offsetY: _oy, ...rest } = n;
      return {
        ...rest,
        id: newId,
        parentId: nextParentId,
        isRoot: nextIsRoot,
        direction: nextParentId ? n.direction : null,
        userPositioned: true,
        x: Math.round(n.x + deltaX),
        y: Math.round(n.y + deltaY),
      };
    });

    const pastedRelations: MindMapRelation[] = (payload.relations ?? [])
      .map((r, idx): MindMapRelation | null => {
        const nextSource = idMap.get(r.sourceId);
        const nextTarget = idMap.get(r.targetId);
        if (!nextSource || !nextTarget) return null;
        return {
          ...r,
          id: `rel-paste-${now}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
          sourceId: nextSource,
          targetId: nextTarget,
        };
      })
      .filter((r): r is MindMapRelation => r !== null);

    const pastedStrokes: FreehandStroke[] = sourceStrokes.map((s, idx) => {
      const { attachedNodeId, ...restStroke } = s;
      const mappedAttached =
        attachedNodeId && idMap.has(attachedNodeId) ? idMap.get(attachedNodeId) : undefined;
      return {
        ...restStroke,
        id: `stroke-paste-${now}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
        ...(mappedAttached ? { attachedNodeId: mappedAttached } : {}),
        points: s.points.map((pt) => ({
          ...pt,
          x: Number((pt.x + deltaX).toFixed(1)),
          y: Number((pt.y + deltaY).toFixed(1)),
        })),
      };
    });

    commitWithUndo((prev) => ({
      ...prev,
      nodes: [...prev.nodes, ...pastedNodes],
      relations: [...prev.relations, ...pastedRelations],
      strokes: [...prev.strokes, ...pastedStrokes],
    }));

    setSelectedNodeIds(pastedNodes.map((n) => n.id));
    setSelectedStrokeIds(pastedStrokes.map((s) => s.id));
    setEditingNodeId(null);
    setSelectedRelationId(null);
    setSelectedImageId(null);
    setSelectedNoteId(null);
    setActiveTool('select');

    const summaryParts: string[] = [];
    if (pastedNodes.length > 0) summaryParts.push(`${pastedNodes.length} 個節點`);
    if (pastedStrokes.length > 0) summaryParts.push(`${pastedStrokes.length} 筆手寫`);
    showToast(`已貼上 ${summaryParts.join('、')}（可直接拖曳移動）`);
    return true;
  }, [commitWithUndo, showToast, subject.id]);

  const handleDeleteSelectedNodes = useCallback(() => {
    const nodeIds = selectedNodeIdsRef.current;
    const strokeIds = selectedStrokeIdsRef.current;
    if (nodeIds.length === 0 && strokeIds.length === 0) return;

    const current = mindMapRef.current;
    let nextState = current;
    let deletedNodesCount = 0;

    if (nodeIds.length > 0) {
      const afterNodes = deleteNodesAndSubtrees(current, nodeIds);
      deletedNodesCount = current.nodes.length - afterNodes.nodes.length;
      if (deletedNodesCount === 0 && strokeIds.length === 0) {
        showToast('至少需保留一個核心節點');
        return;
      }
      if (deletedNodesCount > 0) {
        const aliveIds = new Set(afterNodes.nodes.map((n) => n.id));
        nextState = {
          ...afterNodes,
          strokes: afterNodes.strokes.filter(
            (s) => !s.attachedNodeId || aliveIds.has(s.attachedNodeId),
          ),
        };
      }
    }

    if (strokeIds.length > 0) {
      const strokeIdSet = new Set(strokeIds);
      nextState = {
        ...nextState,
        strokes: nextState.strokes.filter((s) => !strokeIdSet.has(s.id)),
      };
    }

    commitWithUndo(() => nextState);
    setSelectedNodeIds([]);
    setSelectedStrokeIds([]);
    setEditingNodeId(null);
  }, [commitWithUndo, showToast]);

  // Interactive drag of the Selected Strokes bounding frame (moves strokes + any co-selected nodes together!)
  const handleStrokeBoxPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 || activeTool !== 'select') return;
      const strokeIds = selectedStrokeIdsRef.current;
      if (strokeIds.length === 0) return;
      e.stopPropagation();
      flushActiveInlineEditor();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore pointer capture errors
      }
      const current = mindMapRef.current;
      const strokeIdSet = new Set(strokeIds);
      const originStrokes = new Map<string, readonly StrokePoint[]>();
      for (const s of current.strokes) {
        if (strokeIdSet.has(s.id)) {
          originStrokes.set(
            s.id,
            s.points.map((pt) => ({ ...pt })),
          );
        }
      }

      const originNodes = new Map<string, { readonly x: number; readonly y: number }>();
      const coSelectedNodeIds = selectedNodeIdsRef.current;
      if (coSelectedNodeIds.length > 0) {
        const movingNodeIds = new Set<string>(coSelectedNodeIds);
        for (const id of coSelectedNodeIds) {
          collectDescendantIds(current.nodes, id).forEach((d) => movingNodeIds.add(d));
        }
        for (const n of current.nodes) {
          if (movingNodeIds.has(n.id)) {
            originNodes.set(n.id, { x: n.x, y: n.y });
          }
        }
      }

      strokeDragRef.current = {
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        snapshot: current,
        originStrokes,
        originNodes,
        moved: false,
      };
      setIsDraggingStrokeSelection(true);
    },
    [activeTool, flushActiveInlineEditor],
  );

  const handleStrokeBoxPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const drag = strokeDragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      e.stopPropagation();
      const rawDx = e.clientX - drag.startClientX;
      const rawDy = e.clientY - drag.startClientY;
      if (!drag.moved && Math.hypot(rawDx, rawDy) < 2) return;
      drag.moved = true;

      const zoom = cameraRef.current.zoom || 1;
      const dx = rawDx / zoom;
      const dy = rawDy / zoom;

      onUpdateMindMap(
        (prev) => {
          const nextNodes =
            drag.originNodes.size > 0
              ? prev.nodes.map((n) => {
                  const orig = drag.originNodes.get(n.id);
                  if (!orig) return n;
                  return {
                    ...n,
                    x: Math.round(orig.x + dx),
                    y: Math.round(orig.y + dy),
                    userPositioned: true,
                  };
                })
              : prev.nodes;

          const nextStrokes = prev.strokes.map((s) => {
            const origPts = drag.originStrokes.get(s.id);
            if (!origPts) return s;
            const keepAttachment = s.attachedNodeId ? drag.originNodes.has(s.attachedNodeId) : false;
            const { attachedNodeId, ...restStroke } = s;
            return {
              ...restStroke,
              ...(keepAttachment && attachedNodeId ? { attachedNodeId } : {}),
              points: origPts.map((pt) => ({
                ...pt,
                x: Number((pt.x + dx).toFixed(1)),
                y: Number((pt.y + dy).toFixed(1)),
              })),
            };
          });

          return {
            ...prev,
            nodes: nextNodes,
            strokes: nextStrokes,
          };
        },
        { transient: true },
      );
    },
    [onUpdateMindMap],
  );

  const handleStrokeBoxPointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const drag = strokeDragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      e.stopPropagation();
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore pointer release errors
      }
      strokeDragRef.current = null;
      setIsDraggingStrokeSelection(false);
      if (drag.moved) {
        pushUndoSnapshot(drag.snapshot);
        onUpdateMindMap((prev) => prev);
      }
    },
    [onUpdateMindMap, pushUndoSnapshot],
  );

  // Add independent core/root node near current viewport center
  const handleAddCoreNode = useCallback(() => {
    const cam = cameraRef.current;
    const worldCenterX = -cam.panX / cam.zoom;
    const worldCenterY = -cam.panY / cam.zoom;
    const result = addCoreRootNode(
      mindMapRef.current.nodes,
      worldCenterX,
      worldCenterY,
      defaultTextColor,
      Math.max(24, defaultFontSize),
      defaultNodeColor || undefined,
    );
    commitWithUndo((prev) => ({
      ...prev,
      nodes: result.nextNodes,
    }));
    setActiveTool('select');
    setConnectSourceId(null);
    setSelectedNodeIds([result.newNodeId]);
    setSelectedStrokeIds([]);
    setEditingNodeId(null);
    setSelectedRelationId(null);
    setSelectedImageId(null);
    setSelectedNoteId(null);
    showToast('已新增獨立核心節點，雙擊可輸入文字');
  }, [commitWithUndo, defaultFontSize, defaultNodeColor, defaultTextColor, showToast]);

  // Keyboard shortcuts (Undo, Copy, Paste, Select All, Delete, Escape, Zoom reset)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTextInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);
      const keyLower = e.key.toLowerCase();
      const inDialog = Boolean(target?.closest?.('[role="dialog"]'));

      // Ctrl/Cmd + D: add a child node after the current node
      // Ctrl/Cmd + S: add a sibling child node on the current node's parent
      if (
        (e.metaKey || e.ctrlKey) &&
        !e.altKey &&
        !e.shiftKey &&
        (keyLower === 'd' || keyLower === 's') &&
        !inDialog &&
        (!isTextInput || Boolean(editingNodeId))
      ) {
        e.preventDefault();
        const nodes = mindMapRef.current.nodes;
        const anchorId =
          editingNodeId ??
          selectedNodeIdsRef.current[selectedNodeIdsRef.current.length - 1] ??
          nodes.find((n) => n.isRoot || n.parentId === null)?.id ??
          nodes[0]?.id ??
          null;
        const anchorNode = anchorId ? nodes.find((n) => n.id === anchorId) : null;
        if (!anchorNode) return;

        const dir: BranchDirection = anchorNode.direction ?? 'right';
        if (keyLower === 'd') {
          handleAddBranchRef.current(anchorNode.id, dir);
        } else if (anchorNode.parentId) {
          handleAddBranchRef.current(anchorNode.parentId, dir);
        } else {
          showToast('目前為核心節點，沒有前一層父節點；按 Ctrl+D 可在後方新增子節點');
        }
        return;
      }

      if (isTextInput) return;

      if ((e.metaKey || e.ctrlKey) && keyLower === 'z') {
        e.preventDefault();
        handleUndo();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && keyLower === 'c') {
        const nativeSelection = window.getSelection?.()?.toString();
        if (nativeSelection && nativeSelection.length > 0) return;
        if (selectedNodeIdsRef.current.length > 0 || selectedStrokeIdsRef.current.length > 0) {
          e.preventDefault();
          handleCopySelectedNodes();
        }
        return;
      }

      if ((e.metaKey || e.ctrlKey) && keyLower === 'v') {
        if (readMindMapClipboard()) {
          e.preventDefault();
          handlePasteClipboardNodes();
        }
        return;
      }

      if ((e.metaKey || e.ctrlKey) && keyLower === 'a') {
        if (mindMapRef.current.nodes.length > 0) {
          e.preventDefault();
          setSelectedNodeIds(mindMapRef.current.nodes.map((n) => n.id));
          setSelectedRelationId(null);
          setSelectedImageId(null);
          setSelectedNoteId(null);
        }
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key === '0') {
        e.preventDefault();
        setCamera(INITIAL_CAMERA);
        return;
      }

      if (e.key === 'Enter' && selectedNodeIdsRef.current.length === 1 && !editingNodeId) {
        e.preventDefault();
        setEditingNodeId(selectedNodeIdsRef.current[0]);
        return;
      }

      if (e.key === 'Escape') {
        stopEdgeAutoPan();
        marqueeGestureRef.current = null;
        setConnectSourceId(null);
        setEditingNodeId(null);
        setEditingRelationId(null);
        setEditingBranchEdgeNodeId(null);
        setSelectedNodeIds([]);
        setSelectedStrokeIds([]);
        setSelectedRelationId(null);
        setSelectedBranchEdgeNodeId(null);
        setSelectedImageId(null);
        setSelectedNoteId(null);
        setMarqueeRect(null);
        if (activeTool !== 'select') {
          setActiveTool('select');
        }
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedNodeIdsRef.current.length > 0 || selectedStrokeIdsRef.current.length > 0) {
          e.preventDefault();
          handleDeleteSelectedNodes();
        } else if (selectedRelationId) {
          e.preventDefault();
          commitWithUndo((prev) => ({
            ...prev,
            relations: prev.relations.filter((r) => r.id !== selectedRelationId),
          }));
          setSelectedRelationId(null);
        } else if (selectedBranchEdgeNodeId) {
          e.preventDefault();
          commitWithUndo((prev) => ({
            ...prev,
            nodes: prev.nodes.map((n) => {
              if (n.id !== selectedBranchEdgeNodeId) return n;
              const {
                branchLabel: _bl,
                branchLabelOffsetX: _bx,
                branchLabelOffsetY: _by,
                ...rest
              } = n;
              return rest;
            }),
          }));
          setSelectedBranchEdgeNodeId(null);
        } else if (selectedImageId) {
          e.preventDefault();
          commitWithUndo((prev) => ({
            ...prev,
            images: prev.images.filter((img) => img.id !== selectedImageId),
            relations: prev.relations.filter(
              (r) => r.sourceId !== selectedImageId && r.targetId !== selectedImageId,
            ),
          }));
          setSelectedImageId(null);
        } else if (selectedNoteId) {
          e.preventDefault();
          commitWithUndo((prev) => ({
            ...prev,
            notes: (prev.notes ?? []).filter((n) => n.id !== selectedNoteId),
          }));
          setSelectedNoteId(null);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    activeTool,
    commitWithUndo,
    editingNodeId,
    handleCopySelectedNodes,
    handleDeleteSelectedNodes,
    handlePasteClipboardNodes,
    handleUndo,
    selectedBranchEdgeNodeId,
    selectedImageId,
    selectedNoteId,
    selectedRelationId,
    showToast,
    stopEdgeAutoPan,
  ]);

  const selectedNode = useMemo(
    () => (selectedNodeId ? mindMap.nodes.find((n) => n.id === selectedNodeId) ?? null : null),
    [mindMap.nodes, selectedNodeId],
  );

  const selectedRelation = useMemo(
    () =>
      selectedRelationId
        ? mindMap.relations.find((r) => r.id === selectedRelationId) ?? null
        : null,
    [mindMap.relations, selectedRelationId],
  );

  const selectedBranchEdgeNode = useMemo(
    () =>
      selectedBranchEdgeNodeId
        ? mindMap.nodes.find((n) => n.id === selectedBranchEdgeNodeId) ?? null
        : null,
    [mindMap.nodes, selectedBranchEdgeNodeId],
  );

  const connectSourceLabel = useMemo(() => {
    if (!connectSourceId) return null;
    const node = mindMap.nodes.find((n) => n.id === connectSourceId);
    if (node) return node.text || APP_COPY.defaultRootNodeText;
    const img = mindMap.images.find((i) => i.id === connectSourceId);
    if (img) return `畫作：${img.caption || '無題墨畫'}`;
    return null;
  }, [mindMap.nodes, mindMap.images, connectSourceId]);

  const handleChangeTool = useCallback(
    (tool: MindMapTool) => {
      flushActiveInlineEditor();
      stopEdgeAutoPan();
      marqueeGestureRef.current = null;
      setActiveTool(tool);
      setConnectSourceId(null);
      setEditingNodeId(null);
      setEditingRelationId(null);
      setEditingBranchEdgeNodeId(null);
      setSelectedBranchEdgeNodeId(null);
      setMarqueeRect(null);
      if (tool !== 'eraser') {
        setEraserPreview(null);
      }
    },
    [flushActiveInlineEditor, stopEdgeAutoPan],
  );

  // Node callbacks (supports single select & Shift/Ctrl additive toggle multi-select)
  const handleSelectNode = useCallback(
    (nodeId: string, additive = false) => {
      if (editingNodeId && editingNodeId !== nodeId) {
        flushActiveInlineEditor();
        setEditingNodeId(null);
      }
      if (editingRelationId) {
        flushActiveInlineEditor();
        setEditingRelationId(null);
      }
      if (editingBranchEdgeNodeId) {
        flushActiveInlineEditor();
        setEditingBranchEdgeNodeId(null);
      }
      if (additive) {
        setSelectedNodeIds((prev) =>
          prev.includes(nodeId) ? prev.filter((id) => id !== nodeId) : [...prev, nodeId],
        );
        setEditingNodeId(null);
      } else {
        setSelectedNodeIds([nodeId]);
        setSelectedStrokeIds([]);
      }
      setSelectedRelationId(null);
      setSelectedBranchEdgeNodeId(null);
      setSelectedImageId(null);
      setSelectedNoteId(null);
      const selectedTarget = mindMapRef.current.nodes.find((n) => n.id === nodeId);
      if (selectedTarget && onCursorMove) {
        onCursorMove(subject.id, selectedTarget.x, selectedTarget.y, {
          activeNodeId: nodeId,
          action: 'selecting',
        });
      }
    },
    [
      editingBranchEdgeNodeId,
      editingNodeId,
      editingRelationId,
      flushActiveInlineEditor,
      onCursorMove,
      subject.id,
    ],
  );

  const handleStartEditNode = useCallback(
    (nodeId: string) => {
      if (editingNodeId && editingNodeId !== nodeId) flushActiveInlineEditor();
      if (editingRelationId) flushActiveInlineEditor();
      if (editingBranchEdgeNodeId) flushActiveInlineEditor();
      const target = mindMapRef.current.nodes.find((n) => n.id === nodeId);
      if (target) {
        editTextSnapshotRef.current = {
          nodeId,
          snapshot: mindMapRef.current,
          initialText: target.text,
          streamedLive: false,
        };
      }
      setEditingRelationId(null);
      setEditingBranchEdgeNodeId(null);
      setSelectedBranchEdgeNodeId(null);
      setSelectedNodeIds([nodeId]);
      setEditingNodeId(nodeId);
    },
    [editingBranchEdgeNodeId, editingNodeId, editingRelationId, flushActiveInlineEditor],
  );

  const handleLiveNodeTextChange = useCallback(
    (nodeId: string, nextText: string) => {
      const existing = mindMapRef.current.nodes.find((n) => n.id === nodeId);
      if (!existing) return;
      if (!editTextSnapshotRef.current || editTextSnapshotRef.current.nodeId !== nodeId) {
        editTextSnapshotRef.current = {
          nodeId,
          snapshot: mindMapRef.current,
          initialText: existing.text,
          streamedLive: true,
        };
      } else if (!editTextSnapshotRef.current.streamedLive) {
        editTextSnapshotRef.current = {
          ...editTextSnapshotRef.current,
          streamedLive: true,
        };
      }
      onUpdateMindMap(
        (prev) => ({
          ...prev,
          nodes: prev.nodes.map((n) => (n.id === nodeId ? { ...n, text: nextText } : n)),
        }),
        { transient: true },
      );
      onLiveDelta?.({ kind: 'node-text', id: nodeId, text: nextText });
      onPeerActivityChange?.({ activeNodeId: nodeId, action: 'editing' });
    },
    [onLiveDelta, onPeerActivityChange, onUpdateMindMap],
  );

  const handleCommitNodeText = useCallback(
    (nodeId: string, nextText: string) => {
      const existing = mindMapRef.current.nodes.find((n) => n.id === nodeId);
      const editSnap =
        editTextSnapshotRef.current?.nodeId === nodeId ? editTextSnapshotRef.current : null;
      if (editSnap) {
        editTextSnapshotRef.current = null;
      }
      setEditingNodeId((prev) => (prev === nodeId ? null : prev));
      if (!existing) return;

      const baselineText = editSnap ? editSnap.initialText : existing.text;
      if (baselineText === nextText && !editSnap?.streamedLive) return;

      if (baselineText !== nextText) {
        pushUndoSnapshot(editSnap ? editSnap.snapshot : mindMapRef.current);
      }
      onUpdateMindMap((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) => (n.id === nodeId ? { ...n, text: nextText } : n)),
      }));
    },
    [onUpdateMindMap, pushUndoSnapshot],
  );

  const handleCancelEditNode = useCallback(() => {
    const editSnap = editTextSnapshotRef.current;
    editTextSnapshotRef.current = null;
    setEditingNodeId(null);
    if (editSnap && editSnap.streamedLive) {
      onUpdateMindMap(
        (prev) => ({
          ...prev,
          nodes: prev.nodes.map((n) =>
            n.id === editSnap.nodeId ? { ...n, text: editSnap.initialText } : n,
          ),
        }),
        { transient: true },
      );
      onLiveDelta?.({ kind: 'node-text', id: editSnap.nodeId, text: editSnap.initialText });
    }
  }, [onLiveDelta, onUpdateMindMap]);

  const handleAddBranch = useCallback(
    (parentId: string, direction: BranchDirection) => {
      flushActiveInlineEditor();
      const result = addBalancedBranchNode(
        mindMapRef.current.nodes,
        parentId,
        direction,
        undefined,
        defaultTextColor,
        defaultNodeColor || undefined,
      );
      if (!result.newNodeId) return;
      commitWithUndo((prev) => ({
        ...prev,
        nodes: result.nextNodes,
        strokes: syncAttachedStrokesWithMovedNodes(prev.nodes, result.nextNodes, prev.strokes),
      }));
      setSelectedNodeIds([result.newNodeId]);
      setEditingNodeId(null);
      setSelectedRelationId(null);
      setSelectedImageId(null);
    },
    [commitWithUndo, defaultNodeColor, defaultTextColor, flushActiveInlineEditor],
  );
  const handleAddBranchRef = useRef(handleAddBranch);
  handleAddBranchRef.current = handleAddBranch;

  const handleInsertParent = useCallback(
    (nodeId: string) => {
      flushActiveInlineEditor();
      const result = insertParentNodeBefore(
        mindMapRef.current.nodes,
        nodeId,
        undefined,
        defaultTextColor,
        defaultNodeColor || undefined,
      );
      if (!result.newNodeId) {
        showToast('目前為核心節點，沒有前一層父節點');
        return;
      }
      commitWithUndo((prev) => ({
        ...prev,
        nodes: result.nextNodes,
        strokes: syncAttachedStrokesWithMovedNodes(prev.nodes, result.nextNodes, prev.strokes),
      }));
      setSelectedNodeIds([result.newNodeId]);
      setEditingNodeId(null);
      setSelectedRelationId(null);
      setSelectedImageId(null);
    },
    [commitWithUndo, defaultNodeColor, defaultTextColor, flushActiveInlineEditor, showToast],
  );

  const handleDetachNode = useCallback(
    (nodeId: string) => {
      flushActiveInlineEditor();
      const target = mindMapRef.current.nodes.find((n) => n.id === nodeId);
      if (!target || !target.parentId) return;
      commitWithUndo((prev) => ({
        ...prev,
        nodes: detachNodeFromParent(prev.nodes, nodeId),
      }));
      showToast('已斷開父節點連接，可直接拖曳到其他節點上接續');
    },
    [commitWithUndo, flushActiveInlineEditor, showToast],
  );

  const handleConfirmRearrange = useCallback(() => {
    flushActiveInlineEditor();
    setRearrangeConfirmOpen(false);
    const activeSelection = selectedNodeIdsRef.current;
    const isScoped = activeSelection.length > 0;
    commitWithUndo((prev) => {
      const nextNodes = isScoped
        ? rearrangeSelectedMindMapNodes(prev.nodes, activeSelection)
        : rearrangeAllMindMapNodes(prev.nodes);
      return {
        ...prev,
        nodes: nextNodes,
        strokes: syncAttachedStrokesWithMovedNodes(prev.nodes, nextNodes, prev.strokes),
      };
    });
    showToast(
      isScoped
        ? `已重新排列所選範圍（${activeSelection.length} 個節點，可按復原還原）`
        : '已重新排列整張心智圖（可按復原還原）',
    );
  }, [commitWithUndo, flushActiveInlineEditor, showToast]);

  const handleDeleteNode = useCallback(
    (nodeId: string) => {
      commitWithUndo((prev) => {
        const nextMap = deleteNodeAndSubtree(prev, nodeId);
        const aliveIds = new Set(nextMap.nodes.map((n) => n.id));
        return {
          ...nextMap,
          strokes: nextMap.strokes.filter(
            (s) => !s.attachedNodeId || aliveIds.has(s.attachedNodeId),
          ),
        };
      });
      setSelectedNodeIds((prev) => prev.filter((id) => id !== nodeId));
      setEditingNodeId(null);
    },
    [commitWithUndo],
  );

  const handleNodeDragStart = useCallback(
    (nodeId: string, startClientX?: number, startClientY?: number) => {
      const current = mindMapRef.current;
      dragSnapshotRef.current = current;
      setDraggingNodeId(nodeId);
      setIsAutoFocusingCamera(false);
      stopEdgeAutoPan();
      reparentTargetRef.current = null;
      setReparentTarget(null);

      const anchorNode = current.nodes.find((n) => n.id === nodeId);
      if (!anchorNode) {
        multiDragRef.current = null;
        setDraggingNodeIds(new Set());
        return;
      }

      const activeSelection = selectedNodeIdsRef.current.includes(nodeId)
        ? selectedNodeIdsRef.current
        : [nodeId];
      const directlyDraggedIds = new Set<string>(activeSelection);

      // Move ALL descendant nodes rigidly together whenever an ancestor node is dragged
      const movingIds = new Set<string>(activeSelection);
      for (const id of activeSelection) {
        const descendants = collectDescendantIds(current.nodes, id);
        descendants.forEach((descId) => movingIds.add(descId));
      }

      const origins = new Map<string, { readonly x: number; readonly y: number }>();
      for (const n of current.nodes) {
        if (movingIds.has(n.id)) {
          origins.set(n.id, { x: n.x, y: n.y });
        }
      }
      const cam = cameraRef.current;
      setDraggingNodeIds(movingIds);
      multiDragRef.current = {
        anchorId: nodeId,
        anchorOriginX: anchorNode.x,
        anchorOriginY: anchorNode.y,
        originPanX: cam.panX,
        originPanY: cam.panY,
        startClientX: typeof startClientX === 'number' ? startClientX : null,
        startClientY: typeof startClientY === 'number' ? startClientY : null,
        lastClientX: typeof startClientX === 'number' ? startClientX : null,
        lastClientY: typeof startClientY === 'number' ? startClientY : null,
        directlyDraggedIds,
        origins,
      };
    },
    [stopEdgeAutoPan],
  );

  const updateReparentTargetAtWorld = useCallback((worldX: number, worldY: number) => {
    const multi = multiDragRef.current;
    if (!multi) {
      if (reparentTargetRef.current !== null) {
        reparentTargetRef.current = null;
        setReparentTarget(null);
      }
      return;
    }

    const currentNodes = mindMapRef.current.nodes;
    const anchorNode = currentNodes.find((n) => n.id === multi.anchorId);
    const existingParentId =
      multi.directlyDraggedIds.size === 1 ? anchorNode?.parentId ?? null : null;

    let bestTarget: { readonly targetId: string; readonly direction: BranchDirection } | null = null;
    let bestDistSq = Infinity;

    for (const cand of currentNodes) {
      // Never reparent onto self, any dragged descendant, or its own existing parent
      if (multi.origins.has(cand.id)) continue;
      if (existingParentId && cand.id === existingParentId) continue;

      const b = estimateNodeBounds(cand);
      const halfW = b.width / 2;
      const halfH = b.height / 2;
      const dx = worldX - cand.x;
      const dy = worldY - cand.y;

      if (Math.abs(dx) <= halfW + 8 && Math.abs(dy) <= halfH + 8) {
        const distSq = dx * dx + dy * dy;
        if (distSq < bestDistSq) {
          bestDistSq = distSq;
          const nx = dx / Math.max(24, halfW);
          const ny = dy / Math.max(20, halfH);
          let dir: BranchDirection;
          if (Math.hypot(nx, ny) < 0.35) {
            dir = cand.direction ?? 'right';
          } else if (Math.abs(nx) >= Math.abs(ny)) {
            dir = nx >= 0 ? 'right' : 'left';
          } else {
            dir = ny >= 0 ? 'bottom' : 'top';
          }
          bestTarget = { targetId: cand.id, direction: dir };
        }
      }
    }

    const prev = reparentTargetRef.current;
    if (
      prev?.targetId !== bestTarget?.targetId ||
      prev?.direction !== bestTarget?.direction
    ) {
      reparentTargetRef.current = bestTarget;
      setReparentTarget(bestTarget);
    }
  }, []);

  const applyDraggedNodePosition = useCallback(
    (nodeId: string, nextX: number, nextY: number) => {
      const multi = multiDragRef.current;
      const now = performance.now();
      const shouldEmitLive = now - lastDragDeltaRef.current >= LIVE_DELTA_THROTTLE_MS;

      if (multi && multi.anchorId === nodeId && multi.origins.size > 1) {
        const dx = nextX - multi.anchorOriginX;
        const dy = nextY - multi.anchorOriginY;
        const updates: { readonly id: string; readonly x: number; readonly y: number }[] = [];
        multi.origins.forEach((origin, id) => {
          updates.push({
            id,
            x: Math.round(origin.x + dx),
            y: Math.round(origin.y + dy),
          });
        });
        onUpdateMindMap(
          (prev) => {
            const nextNodes = prev.nodes.map((n) => {
              const origin = multi.origins.get(n.id);
              if (!origin) return n;
              return { ...n, x: Math.round(origin.x + dx), y: Math.round(origin.y + dy) };
            });
            return {
              ...prev,
              nodes: nextNodes,
              strokes: syncAttachedStrokesWithMovedNodes(prev.nodes, nextNodes, prev.strokes),
            };
          },
          { transient: true },
        );
        if (shouldEmitLive) {
          lastDragDeltaRef.current = now;
          onLiveDelta?.({ kind: 'node-move', updates });
          onCursorMove?.(subject.id, nextX, nextY, { activeNodeId: nodeId, action: 'dragging' });
        }
        return;
      }

      onUpdateMindMap(
        (prev) => {
          const nextNodes = prev.nodes.map((n) =>
            n.id === nodeId ? { ...n, x: nextX, y: nextY } : n,
          );
          return {
            ...prev,
            nodes: nextNodes,
            strokes: syncAttachedStrokesWithMovedNodes(prev.nodes, nextNodes, prev.strokes),
          };
        },
        { transient: true },
      );
      if (shouldEmitLive) {
        lastDragDeltaRef.current = now;
        onLiveDelta?.({ kind: 'node-move', updates: [{ id: nodeId, x: nextX, y: nextY }] });
        onCursorMove?.(subject.id, nextX, nextY, { activeNodeId: nodeId, action: 'dragging' });
      }
    },
    [onCursorMove, onLiveDelta, onUpdateMindMap, subject.id],
  );

  const syncEdgeAutoPan = useCallback(
    (mode: 'marquee' | 'node-drag', clientX: number, clientY: number) => {
      const { vx, vy } = computeEdgeAutoPanVelocity(clientX, clientY);
      if (vx === 0 && vy === 0) {
        if (edgeAutoPanModeRef.current === mode) {
          stopEdgeAutoPan();
        }
        return;
      }
      if (edgeAutoPanModeRef.current === mode && edgeAutoPanRafRef.current !== null) {
        return;
      }

      stopEdgeAutoPan();
      edgeAutoPanModeRef.current = mode;
      setIsAutoFocusingCamera(false);
      let lastFrameTs = performance.now();

      const tick = (now: number) => {
        edgeAutoPanRafRef.current = null;
        const activeMode = edgeAutoPanModeRef.current;
        if (!activeMode) return;

        let curClientX: number | null = null;
        let curClientY: number | null = null;
        if (activeMode === 'marquee') {
          const m = marqueeGestureRef.current;
          if (!m) {
            edgeAutoPanModeRef.current = null;
            return;
          }
          curClientX = m.lastClientX;
          curClientY = m.lastClientY;
        } else {
          const d = multiDragRef.current;
          if (!d || d.lastClientX === null || d.lastClientY === null) {
            edgeAutoPanModeRef.current = null;
            return;
          }
          curClientX = d.lastClientX;
          curClientY = d.lastClientY;
        }

        const vel = computeEdgeAutoPanVelocity(curClientX, curClientY);
        if (vel.vx === 0 && vel.vy === 0) {
          edgeAutoPanModeRef.current = null;
          return;
        }

        const dt = Math.min(0.05, Math.max(0.004, (now - lastFrameTs) / 1000));
        lastFrameTs = now;

        const prevCam = cameraRef.current;
        const nextCam: CameraState = {
          ...prevCam,
          panX: prevCam.panX + vel.vx * dt,
          panY: prevCam.panY + vel.vy * dt,
        };
        cameraRef.current = nextCam;
        setCamera(nextCam);

        if (activeMode === 'marquee') {
          updateMarqueeSelectionAtClient(curClientX, curClientY);
        } else {
          const d = multiDragRef.current;
          if (d && d.startClientX !== null && d.startClientY !== null) {
            const panDeltaX = nextCam.panX - d.originPanX;
            const panDeltaY = nextCam.panY - d.originPanY;
            const resolvedX = Math.round(
              d.anchorOriginX + (curClientX - d.startClientX - panDeltaX) / nextCam.zoom,
            );
            const resolvedY = Math.round(
              d.anchorOriginY + (curClientY - d.startClientY - panDeltaY) / nextCam.zoom,
            );
            applyDraggedNodePosition(d.anchorId, resolvedX, resolvedY);
            const ptrWorld = clientToWorld(curClientX, curClientY);
            updateReparentTargetAtWorld(ptrWorld.x, ptrWorld.y);
          }
        }

        edgeAutoPanRafRef.current = window.requestAnimationFrame(tick);
      };

      edgeAutoPanRafRef.current = window.requestAnimationFrame(tick);
    },
    [
      applyDraggedNodePosition,
      clientToWorld,
      computeEdgeAutoPanVelocity,
      stopEdgeAutoPan,
      updateMarqueeSelectionAtClient,
      updateReparentTargetAtWorld,
    ],
  );

  const handleNodeDragMove = useCallback(
    (nodeId: string, nextX: number, nextY: number, clientX?: number, clientY?: number) => {
      const multi = multiDragRef.current;
      let resolvedX = nextX;
      let resolvedY = nextY;

      if (
        multi &&
        multi.anchorId === nodeId &&
        typeof clientX === 'number' &&
        typeof clientY === 'number'
      ) {
        multi.lastClientX = clientX;
        multi.lastClientY = clientY;
        if (multi.startClientX !== null && multi.startClientY !== null) {
          const cam = cameraRef.current;
          const panDeltaX = cam.panX - multi.originPanX;
          const panDeltaY = cam.panY - multi.originPanY;
          resolvedX = Math.round(
            multi.anchorOriginX + (clientX - multi.startClientX - panDeltaX) / cam.zoom,
          );
          resolvedY = Math.round(
            multi.anchorOriginY + (clientY - multi.startClientY - panDeltaY) / cam.zoom,
          );
        }
        syncEdgeAutoPan('node-drag', clientX, clientY);
        const ptrWorld = clientToWorld(clientX, clientY);
        updateReparentTargetAtWorld(ptrWorld.x, ptrWorld.y);
      } else {
        updateReparentTargetAtWorld(resolvedX, resolvedY);
      }

      applyDraggedNodePosition(nodeId, resolvedX, resolvedY);
    },
    [applyDraggedNodePosition, clientToWorld, syncEdgeAutoPan, updateReparentTargetAtWorld],
  );

  const handleNodeDragEnd = useCallback(
    (nodeId: string, moved: boolean) => {
      stopEdgeAutoPan();
      const multi = multiDragRef.current;
      const dropTarget = reparentTargetRef.current;
      reparentTargetRef.current = null;
      setReparentTarget(null);
      setDraggingNodeId(null);
      setDraggingNodeIds(new Set());
      multiDragRef.current = null;
      if (moved && dragSnapshotRef.current) {
        pushUndoSnapshot(dragSnapshotRef.current);
        const draggedRoots = multi?.directlyDraggedIds ?? new Set<string>([nodeId]);

        // If dropped directly onto another valid node, attach as child subtree cleanly
        if (dropTarget) {
          const currentNodes = mindMapRef.current.nodes;
          const result = reparentNodesOntoTarget(
            currentNodes,
            Array.from(draggedRoots),
            dropTarget.targetId,
            dropTarget.direction,
          );
          if (result.reparentedIds.length > 0) {
            const targetLabel =
              currentNodes.find((n) => n.id === dropTarget.targetId)?.text || '目標節點';
            onUpdateMindMap((prev) => ({
              ...prev,
              nodes: result.nextNodes,
              strokes: syncAttachedStrokesWithMovedNodes(prev.nodes, result.nextNodes, prev.strokes),
            }));
            showToast(
              result.reparentedIds.length === 1
                ? `已將節點接至「${targetLabel.slice(0, 14)}」`
                : `已將 ${result.reparentedIds.length} 個節點接至「${targetLabel.slice(0, 14)}」`,
            );
            dragSnapshotRef.current = null;
            return;
          }
        }

        // Broadcast exact final resting coordinates + accumulate relative (offsetX, offsetY) on directly dragged node(s)
        const currentNodes = mindMapRef.current.nodes;
        const finalUpdates: { readonly id: string; readonly x: number; readonly y: number }[] = [];
        if (multi && multi.anchorId === nodeId && multi.origins.size > 1) {
          multi.origins.forEach((_o, id) => {
            const found = currentNodes.find((n) => n.id === id);
            if (found) finalUpdates.push({ id: found.id, x: found.x, y: found.y });
          });
        } else {
          const found = currentNodes.find((n) => n.id === nodeId);
          if (found) finalUpdates.push({ id: found.id, x: found.x, y: found.y });
        }
        if (finalUpdates.length > 0) {
          onLiveDelta?.({ kind: 'node-move', updates: finalUpdates });
        }
        const snapNodesById = new Map(dragSnapshotRef.current.nodes.map((n) => [n.id, n]));
        onUpdateMindMap((prev) => ({
          ...prev,
          nodes: prev.nodes.map((n) => {
            if (!draggedRoots.has(n.id)) return n;
            const prevNode = snapNodesById.get(n.id);
            const deltaX = prevNode ? Math.round(n.x - prevNode.x) : 0;
            const deltaY = prevNode ? Math.round(n.y - prevNode.y) : 0;
            return {
              ...n,
              userPositioned: true,
              offsetX: Math.round((n.offsetX ?? 0) + deltaX),
              offsetY: Math.round((n.offsetY ?? 0) + deltaY),
            };
          }),
        }));
      }
      dragSnapshotRef.current = null;
    },
    [onLiveDelta, onUpdateMindMap, pushUndoSnapshot, showToast, stopEdgeAutoPan],
  );

  const handleNodeResizeStart = useCallback((nodeId: string) => {
    dragSnapshotRef.current = mindMapRef.current;
    setResizingNodeId(nodeId);
  }, []);

  const handleNodeResize = useCallback(
    (nodeId: string, nextX: number, nextY: number, nextWidth: number, nextHeight: number) => {
      onUpdateMindMap(
        (prev) => ({
          ...prev,
          nodes: prev.nodes.map((n) =>
            n.id === nodeId
              ? { ...n, x: nextX, y: nextY, width: nextWidth, height: nextHeight }
              : n,
          ),
        }),
        { transient: true },
      );
      const now = performance.now();
      if (now - lastResizeDeltaRef.current >= LIVE_DELTA_THROTTLE_MS) {
        lastResizeDeltaRef.current = now;
        onLiveDelta?.({
          kind: 'node-resize',
          id: nodeId,
          x: nextX,
          y: nextY,
          width: nextWidth,
          height: nextHeight,
        });
        onCursorMove?.(subject.id, nextX, nextY, { activeNodeId: nodeId, action: 'resizing' });
      }
    },
    [onCursorMove, onLiveDelta, onUpdateMindMap, subject.id],
  );

  const handleNodeResizeEnd = useCallback(
    (nodeId: string, resized: boolean) => {
      setResizingNodeId(null);
      if (resized && dragSnapshotRef.current) {
        pushUndoSnapshot(dragSnapshotRef.current);
        const found = mindMapRef.current.nodes.find((n) => n.id === nodeId);
        if (found && found.width !== undefined && found.height !== undefined) {
          onLiveDelta?.({
            kind: 'node-resize',
            id: found.id,
            x: found.x,
            y: found.y,
            width: found.width,
            height: found.height,
          });
        }
        onUpdateMindMap((prev) => prev);
      }
      dragSnapshotRef.current = null;
    },
    [onLiveDelta, onUpdateMindMap, pushUndoSnapshot],
  );

  const handleResetNodeSize = useCallback(
    (nodeId: string) => {
      const target = mindMapRef.current.nodes.find((n) => n.id === nodeId);
      if (!target || (target.width === undefined && target.height === undefined)) return;
      commitWithUndo((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) => {
          if (n.id !== nodeId) return n;
          const { width: _w, height: _h, ...rest } = n;
          return rest;
        }),
      }));
      showToast('已恢復節點自動大小');
    },
    [commitWithUndo, showToast],
  );

  // Delegated 1:1 canvas pan when dragging an unselected node or image frame
  const handleDelegatedPanStart = useCallback((startClientX: number, startClientY: number) => {
    delegatedPanRef.current = {
      startClientX,
      startClientY,
      originPanX: cameraRef.current.panX,
      originPanY: cameraRef.current.panY,
    };
    setIsPanning(true);
  }, []);

  const handleDelegatedPanMove = useCallback((clientX: number, clientY: number) => {
    const pan = delegatedPanRef.current;
    if (!pan) return;
    setCamera((prev) => ({
      ...prev,
      panX: pan.originPanX + (clientX - pan.startClientX),
      panY: pan.originPanY + (clientY - pan.startClientY),
    }));
  }, []);

  const handleDelegatedPanEnd = useCallback(() => {
    delegatedPanRef.current = null;
    setIsPanning(false);
  }, []);

  // Cross-branch & Image-to-Node relation creation in 'connect' mode
  const handleConnectClick = useCallback(
    (endpointId: string) => {
      if (!connectSourceId) {
        setConnectSourceId(endpointId);
        return;
      }
      if (connectSourceId === endpointId) {
        setConnectSourceId(null);
        return;
      }

      const existingBetween = mindMapRef.current.relations.filter(
        (r) =>
          (r.sourceId === connectSourceId && r.targetId === endpointId) ||
          (r.sourceId === endpointId && r.targetId === connectSourceId),
      ).length;
      const offsetMagnitude = 54 + existingBetween * 26;
      const curveOffset = existingBetween % 2 === 0 ? offsetMagnitude : -offsetMagnitude;
      const relationColor =
        defaultTextColor === INK_TEXT_COLORS[0].hex ? INK_TEXT_COLORS[1].hex : defaultTextColor;

      const newRelation: MindMapRelation = {
        id: `rel-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        sourceId: connectSourceId,
        targetId: endpointId,
        label: APP_COPY.defaultRelationLabel,
        curveOffset,
        color: relationColor,
      };

      commitWithUndo((prev) => ({
        ...prev,
        relations: [...prev.relations, newRelation],
      }));

      setConnectSourceId(null);
      setActiveTool('select');
      setSelectedNodeIds([]);
      setSelectedImageId(null);
      setSelectedRelationId(newRelation.id);
      setEditingRelationId(newRelation.id);
    },
    [commitWithUndo, connectSourceId, defaultTextColor],
  );

  const handleUpdateRelationLabel = useCallback(
    (relationId: string, nextLabel: string) => {
      const existing = mindMapRef.current.relations.find((r) => r.id === relationId);
      if (!existing || existing.label === nextLabel) return;
      commitWithUndo((prev) => ({
        ...prev,
        relations: prev.relations.map((r) =>
          r.id === relationId ? { ...r, label: nextLabel } : r,
        ),
      }));
    },
    [commitWithUndo],
  );

  const handleRelationTransformStart = useCallback(() => {
    dragSnapshotRef.current = mindMapRef.current;
  }, []);

  const handleUpdateRelationControl = useCallback(
    (relationId: string, controlOffsetX: number, controlOffsetY: number) => {
      onUpdateMindMap(
        (prev) => ({
          ...prev,
          relations: prev.relations.map((r) =>
            r.id === relationId ? { ...r, controlOffsetX, controlOffsetY } : r,
          ),
        }),
        { transient: true },
      );
    },
    [onUpdateMindMap],
  );

  const handleResetRelationControl = useCallback(
    (relationId: string) => {
      commitWithUndo((prev) => ({
        ...prev,
        relations: prev.relations.map((r) => {
          if (r.id !== relationId) return r;
          const {
            controlOffsetX: _cx,
            controlOffsetY: _cy,
            labelOffsetX: _lx,
            labelOffsetY: _ly,
            ...base
          } = r;
          return base;
        }),
      }));
    },
    [commitWithUndo],
  );

  const handleUpdateRelationLabelOffset = useCallback(
    (relationId: string, labelOffsetX: number, labelOffsetY: number) => {
      onUpdateMindMap(
        (prev) => ({
          ...prev,
          relations: prev.relations.map((r) =>
            r.id === relationId ? { ...r, labelOffsetX, labelOffsetY } : r,
          ),
        }),
        { transient: true },
      );
    },
    [onUpdateMindMap],
  );

  const handleRelationTransformEnd = useCallback(
    (changed: boolean) => {
      if (changed && dragSnapshotRef.current) {
        pushUndoSnapshot(dragSnapshotRef.current);
        onUpdateMindMap((prev) => prev);
      }
      dragSnapshotRef.current = null;
    },
    [onUpdateMindMap, pushUndoSnapshot],
  );

  const handleDeleteRelation = useCallback(
    (relationId: string) => {
      commitWithUndo((prev) => ({
        ...prev,
        relations: prev.relations.filter((r) => r.id !== relationId),
      }));
      if (selectedRelationId === relationId) setSelectedRelationId(null);
      if (editingRelationId === relationId) setEditingRelationId(null);
    },
    [commitWithUndo, editingRelationId, selectedRelationId],
  );

  const handleUpdateRelationColor = useCallback(
    (relationId: string, color: string) => {
      const normalized = normalizeHexColor(color) ?? color;
      commitWithUndo((prev) => ({
        ...prev,
        relations: prev.relations.map((r) =>
          r.id === relationId ? { ...r, color: normalized } : r,
        ),
      }));
    },
    [commitWithUndo],
  );

  const handleUpdateRelationFontSize = useCallback(
    (relationId: string, nextSize: number) => {
      const clamped = Math.max(11, Math.min(28, Math.round(nextSize)));
      commitWithUndo((prev) => ({
        ...prev,
        relations: prev.relations.map((r) =>
          r.id === relationId ? { ...r, fontSize: clamped } : r,
        ),
      }));
    },
    [commitWithUndo],
  );

  // Parent-child branch line note & style callbacks
  const handleUpdateBranchEdgeLabel = useCallback(
    (childNodeId: string, nextLabel: string) => {
      const trimmed = nextLabel.trim();
      const existing = mindMapRef.current.nodes.find((n) => n.id === childNodeId);
      if (!existing) return;
      const prevLabel = (existing.branchLabel ?? '').trim();
      if (prevLabel === trimmed) {
        if (!trimmed && selectedBranchEdgeNodeId === childNodeId) {
          setSelectedBranchEdgeNodeId(null);
        }
        return;
      }
      commitWithUndo((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) => {
          if (n.id !== childNodeId) return n;
          if (!trimmed) {
            const {
              branchLabel: _bl,
              branchLabelOffsetX: _bx,
              branchLabelOffsetY: _by,
              ...rest
            } = n;
            return rest;
          }
          return { ...n, branchLabel: trimmed };
        }),
      }));
      if (!trimmed && selectedBranchEdgeNodeId === childNodeId) {
        setSelectedBranchEdgeNodeId(null);
      }
    },
    [commitWithUndo, selectedBranchEdgeNodeId],
  );

  const handleClearBranchEdgeLabel = useCallback(
    (childNodeId: string) => {
      commitWithUndo((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) => {
          if (n.id !== childNodeId) return n;
          const {
            branchLabel: _bl,
            branchLabelOffsetX: _bx,
            branchLabelOffsetY: _by,
            ...rest
          } = n;
          return rest;
        }),
      }));
      if (selectedBranchEdgeNodeId === childNodeId) setSelectedBranchEdgeNodeId(null);
      if (editingBranchEdgeNodeId === childNodeId) setEditingBranchEdgeNodeId(null);
    },
    [commitWithUndo, editingBranchEdgeNodeId, selectedBranchEdgeNodeId],
  );

  const handleUpdateBranchEdgeLabelOffset = useCallback(
    (childNodeId: string, labelOffsetX: number, labelOffsetY: number) => {
      onUpdateMindMap(
        (prev) => ({
          ...prev,
          nodes: prev.nodes.map((n) =>
            n.id === childNodeId
              ? { ...n, branchLabelOffsetX: labelOffsetX, branchLabelOffsetY: labelOffsetY }
              : n,
          ),
        }),
        { transient: true },
      );
    },
    [onUpdateMindMap],
  );

  const handleUpdateBranchEdgeColor = useCallback(
    (childNodeId: string, color: string) => {
      const normalized = normalizeHexColor(color) ?? color;
      commitWithUndo((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) =>
          n.id === childNodeId ? { ...n, branchColor: normalized } : n,
        ),
      }));
    },
    [commitWithUndo],
  );

  const handleUpdateBranchEdgeFontSize = useCallback(
    (childNodeId: string, nextSize: number) => {
      const clamped = Math.max(11, Math.min(28, Math.round(nextSize)));
      commitWithUndo((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) =>
          n.id === childNodeId ? { ...n, branchFontSize: clamped } : n,
        ),
      }));
    },
    [commitWithUndo],
  );

  // Typography & node card color callbacks (apply across ALL multi-selected nodes with coalesced undo!)
  const applyCoalescedNodeStyle = useCallback(
    (kind: 'text' | 'node', updater: (prev: SubjectMindMap) => SubjectMindMap) => {
      const ids = selectedNodeIdsRef.current;
      if (ids.length === 0) return;
      const selectionKey = ids.join(',');
      const now = Date.now();
      const prevCoalesce = colorUndoCoalesceRef.current;
      const shouldCoalesce =
        prevCoalesce !== null &&
        prevCoalesce.kind === kind &&
        prevCoalesce.selectionKey === selectionKey &&
        now - prevCoalesce.timestamp < 750;

      colorUndoCoalesceRef.current = { kind, selectionKey, timestamp: now };
      if (shouldCoalesce) {
        onUpdateMindMap(updater);
      } else {
        commitWithUndo(updater);
      }
    },
    [commitWithUndo, onUpdateMindMap],
  );

  const handleChangeFontSize = useCallback(
    (nextSize: number) => {
      if (selectedNodeIdsRef.current.length === 0) {
        const activeRelId = selectedRelationId ?? editingRelationId;
        if (activeRelId) {
          handleUpdateRelationFontSize(activeRelId, nextSize);
          return;
        }
        const activeBranchId = selectedBranchEdgeNodeId ?? editingBranchEdgeNodeId;
        if (activeBranchId) {
          handleUpdateBranchEdgeFontSize(activeBranchId, nextSize);
          return;
        }
      }
      setDefaultFontSize(nextSize);
      const ids = selectedNodeIdsRef.current;
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      commitWithUndo((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) => (idSet.has(n.id) ? { ...n, fontSize: nextSize } : n)),
      }));
    },
    [
      commitWithUndo,
      editingBranchEdgeNodeId,
      editingRelationId,
      handleUpdateBranchEdgeFontSize,
      handleUpdateRelationFontSize,
      selectedBranchEdgeNodeId,
      selectedRelationId,
    ],
  );

  const handleRecolorSelectedStrokes = useCallback(
    (hex: string) => {
      const normalized = normalizeHexColor(hex) ?? hex;
      const strokeIds = selectedStrokeIdsRef.current;
      if (strokeIds.length === 0) return;
      const strokeIdSet = new Set(strokeIds);
      const selectionKey = strokeIds.join(',');
      const now = Date.now();
      const prevCoalesce = colorUndoCoalesceRef.current;
      const shouldCoalesce =
        prevCoalesce !== null &&
        prevCoalesce.kind === 'stroke' &&
        prevCoalesce.selectionKey === selectionKey &&
        now - prevCoalesce.timestamp < 750;

      colorUndoCoalesceRef.current = { kind: 'stroke', selectionKey, timestamp: now };
      const updater = (prev: SubjectMindMap): SubjectMindMap => ({
        ...prev,
        strokes: prev.strokes.map((s) => {
          if (!strokeIdSet.has(s.id)) return s;
          return {
            ...s,
            color: s.tool === 'highlighter' ? hexToHighlighterRgba(normalized, 0.36) : normalized,
          };
        }),
      });
      if (shouldCoalesce) {
        onUpdateMindMap(updater);
      } else {
        commitWithUndo(updater);
      }
    },
    [commitWithUndo, onUpdateMindMap],
  );

  const handleChangeTextColor = useCallback(
    (hex: string) => {
      const normalized = normalizeHexColor(hex) ?? hex;
      if (selectedNodeIdsRef.current.length === 0) {
        if (selectedStrokeIdsRef.current.length > 0) {
          handleRecolorSelectedStrokes(normalized);
          return;
        }
        const activeRelId = selectedRelationId ?? editingRelationId;
        if (activeRelId) {
          handleUpdateRelationColor(activeRelId, normalized);
          return;
        }
        const activeBranchId = selectedBranchEdgeNodeId ?? editingBranchEdgeNodeId;
        if (activeBranchId) {
          handleUpdateBranchEdgeColor(activeBranchId, normalized);
          return;
        }
      }
      setDefaultTextColor(normalized);
      const ids = selectedNodeIdsRef.current;
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      applyCoalescedNodeStyle('text', (prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) => (idSet.has(n.id) ? { ...n, textColor: normalized } : n)),
      }));
    },
    [
      applyCoalescedNodeStyle,
      editingBranchEdgeNodeId,
      editingRelationId,
      handleRecolorSelectedStrokes,
      handleUpdateBranchEdgeColor,
      handleUpdateRelationColor,
      selectedBranchEdgeNodeId,
      selectedRelationId,
    ],
  );

  const handleChangeNodeColor = useCallback(
    (hex: string) => {
      const normalized = normalizeHexColor(hex) ?? '';
      setDefaultNodeColor(normalized);
      const ids = selectedNodeIdsRef.current;
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      applyCoalescedNodeStyle('node', (prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) => {
          if (!idSet.has(n.id)) return n;
          if (!normalized) {
            const { nodeColor: _removed, ...rest } = n;
            return rest;
          }
          return { ...n, nodeColor: normalized };
        }),
      }));
    },
    [applyCoalescedNodeStyle],
  );

  // Mounted canvas image callbacks
  const handleInsertImage = useCallback(
    (payload: {
      readonly src: string;
      readonly caption: string;
      readonly width: number;
      readonly height: number;
    }) => {
      const cam = cameraRef.current;
      const stagger = (mindMapRef.current.images.length % 5) * 28;
      const worldCenterX = -cam.panX / cam.zoom;
      const worldCenterY = -cam.panY / cam.zoom;
      const imageId = `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const driveActive =
        cloud.personalDrive.connected &&
        cloud.personalDrive.autoArchiveAssets &&
        Boolean(onArchiveAssetToDrive);
      const isUploadedDataUrl = payload.src.startsWith('data:image/');

      void (async () => {
        let finalSrc = payload.src;
        let driveFileId: string | undefined;
        let driveAssetName: string | undefined;
        let driveProvider: CanvasImageItem['driveProvider'];
        let archivedToDrive = false;

        if (isUploadedDataUrl && driveActive && onArchiveAssetToDrive) {
          const baseName = `${subject.name}_${payload.caption || imageId}`;
          const archiveRes = await onArchiveAssetToDrive('assets', baseName, payload.src);
          if (archiveRes.ok) {
            archivedToDrive = true;
            driveFileId = archiveRes.fileId;
            driveAssetName = archiveRes.fileName;
            driveProvider = archiveRes.provider;
          }
        }

        // In Plan A (Supabase collaborative mode), compress large data URLs so Postgres stays lean
        // while the user's bound Personal Cloud Drive holds the lossless master copy.
        if (isUploadedDataUrl && cloud.mode === 'supabase') {
          finalSrc = await compressImageDataUrlForSupabase(payload.src);
        }

        const newImage: CanvasImageItem = {
          id: imageId,
          src: finalSrc,
          caption: payload.caption,
          x: Math.round(worldCenterX - payload.width / 2 + stagger),
          y: Math.round(worldCenterY - payload.height / 2 + stagger),
          width: payload.width,
          height: payload.height,
          ...(driveFileId ? { driveFileId } : {}),
          ...(driveAssetName ? { driveAssetName } : {}),
          ...(driveProvider ? { driveProvider } : {}),
        };
        commitWithUndo((prev) => ({
          ...prev,
          images: [...prev.images, newImage],
        }));
        setSelectedImageId(newImage.id);
        setSelectedNodeIds([]);
        setSelectedRelationId(null);
        showToast(
          archivedToDrive
            ? '已將圖片加入白板，並自動歸檔原圖至個人雲端硬碟（assets/）'
            : '已將圖片加入白板',
        );
      })();
    },
    [
      cloud.mode,
      cloud.personalDrive.autoArchiveAssets,
      cloud.personalDrive.connected,
      commitWithUndo,
      onArchiveAssetToDrive,
      showToast,
      subject.name,
    ],
  );

  const handleImageTransformStart = useCallback(() => {
    dragSnapshotRef.current = mindMapRef.current;
  }, []);

  const handleImageMove = useCallback(
    (id: string, nextX: number, nextY: number) => {
      onUpdateMindMap(
        (prev) => ({
          ...prev,
          images: prev.images.map((img) =>
            img.id === id ? { ...img, x: nextX, y: nextY } : img,
          ),
        }),
        { transient: true },
      );
    },
    [onUpdateMindMap],
  );

  const handleImageResize = useCallback(
    (id: string, nextWidth: number, nextHeight: number) => {
      onUpdateMindMap(
        (prev) => ({
          ...prev,
          images: prev.images.map((img) =>
            img.id === id ? { ...img, width: nextWidth, height: nextHeight } : img,
          ),
        }),
        { transient: true },
      );
    },
    [onUpdateMindMap],
  );

  const handleImageTransformEnd = useCallback(
    (changed: boolean) => {
      if (changed && dragSnapshotRef.current) {
        pushUndoSnapshot(dragSnapshotRef.current);
        onUpdateMindMap((prev) => prev);
      }
      dragSnapshotRef.current = null;
    },
    [onUpdateMindMap, pushUndoSnapshot],
  );

  const handleUpdateImageCaption = useCallback(
    (id: string, nextCaption: string) => {
      const existing = mindMapRef.current.images.find((img) => img.id === id);
      if (!existing || existing.caption === nextCaption) return;
      commitWithUndo((prev) => ({
        ...prev,
        images: prev.images.map((img) =>
          img.id === id ? { ...img, caption: nextCaption } : img,
        ),
      }));
    },
    [commitWithUndo],
  );

  const handleDeleteImage = useCallback(
    (id: string) => {
      commitWithUndo((prev) => ({
        ...prev,
        images: prev.images.filter((img) => img.id !== id),
        relations: prev.relations.filter((r) => r.sourceId !== id && r.targetId !== id),
      }));
      if (selectedImageId === id) setSelectedImageId(null);
      if (connectSourceId === id) setConnectSourceId(null);
    },
    [commitWithUndo, connectSourceId, selectedImageId],
  );

  // Free-typing Notebook Template Sheet callbacks (no mind-map node constraints)
  const handleAddNotebook = useCallback(
    (paperStyle: NotebookPaperStyle) => {
      flushActiveInlineEditor();
      const preset =
        NOTEBOOK_PAPER_PRESETS.find((p) => p.id === paperStyle) ?? NOTEBOOK_PAPER_PRESETS[0];
      const existingCount = mindMapRef.current.notes?.length ?? 0;
      const stagger = (existingCount % 5) * 28;
      const cam = cameraRef.current;
      const worldCenterX = -cam.panX / cam.zoom;
      const worldCenterY = -cam.panY / cam.zoom;
      const defaultWidth = paperStyle === 'cornell' ? 520 : 460;
      const defaultHeight = paperStyle === 'cornell' ? 560 : 500;
      const newNote: CanvasNoteBlock = {
        id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: preset.label,
        content: '',
        cueContent: '',
        summaryContent: '',
        paperStyle,
        x: Math.round(worldCenterX - defaultWidth / 2 + stagger),
        y: Math.round(worldCenterY - defaultHeight / 2 + stagger),
        width: defaultWidth,
        height: defaultHeight,
        fontSize: 17,
        paperColor: '#FBF8F1',
      };
      commitWithUndo((prev) => ({
        ...prev,
        notes: [...(prev.notes ?? []), newNote],
      }));
      setActiveTool('select');
      setConnectSourceId(null);
      setSelectedNoteId(newNote.id);
      setSelectedNodeIds([]);
      setSelectedStrokeIds([]);
      setSelectedImageId(null);
      setSelectedRelationId(null);
      setSelectedBranchEdgeNodeId(null);
      setEditingNodeId(null);
      showToast(`已新增「${preset.label}」，點擊即可自由打字`);
    },
    [commitWithUndo, flushActiveInlineEditor, showToast],
  );

  const handleNotebookTransformStart = useCallback(() => {
    noteUndoSnapshotRef.current = mindMapRef.current;
  }, []);

  const handleNotebookMove = useCallback(
    (id: string, nextX: number, nextY: number) => {
      onUpdateMindMap(
        (prev) => ({
          ...prev,
          notes: (prev.notes ?? []).map((note) =>
            note.id === id ? { ...note, x: nextX, y: nextY } : note,
          ),
        }),
        { transient: true },
      );
    },
    [onUpdateMindMap],
  );

  const handleNotebookResize = useCallback(
    (id: string, nextWidth: number, nextHeight: number) => {
      onUpdateMindMap(
        (prev) => ({
          ...prev,
          notes: (prev.notes ?? []).map((note) =>
            note.id === id ? { ...note, width: nextWidth, height: nextHeight } : note,
          ),
        }),
        { transient: true },
      );
    },
    [onUpdateMindMap],
  );

  const handleNotebookTransformEnd = useCallback(
    (changed: boolean) => {
      if (changed && noteUndoSnapshotRef.current) {
        pushUndoSnapshot(noteUndoSnapshotRef.current);
        onUpdateMindMap((prev) => prev);
      }
      noteUndoSnapshotRef.current = null;
    },
    [onUpdateMindMap, pushUndoSnapshot],
  );

  const handleUpdateNotebook = useCallback(
    (
      id: string,
      patch: Partial<
        Pick<
          CanvasNoteBlock,
          'title' | 'content' | 'cueContent' | 'summaryContent' | 'paperStyle' | 'fontSize' | 'paperColor'
        >
      >,
      transient = false,
    ) => {
      if (transient) {
        onUpdateMindMap(
          (prev) => ({
            ...prev,
            notes: (prev.notes ?? []).map((note) =>
              note.id === id ? { ...note, ...patch } : note,
            ),
          }),
          { transient: true },
        );
      } else {
        commitWithUndo((prev) => ({
          ...prev,
          notes: (prev.notes ?? []).map((note) =>
            note.id === id ? { ...note, ...patch } : note,
          ),
        }));
      }
    },
    [commitWithUndo, onUpdateMindMap],
  );

  const handleDeleteNotebook = useCallback(
    (id: string) => {
      commitWithUndo((prev) => ({
        ...prev,
        notes: (prev.notes ?? []).filter((note) => note.id !== id),
      }));
      if (selectedNoteId === id) setSelectedNoteId(null);
    },
    [commitWithUndo, selectedNoteId],
  );

  // Freehand ink erase helper
  const eraseAtWorldPoint = useCallback(
    (wx: number, wy: number) => {
      const radius = 18 / cameraRef.current.zoom;
      const currentStrokes = mindMapRef.current.strokes;
      const remaining = currentStrokes.filter(
        (stroke) => !doesStrokeIntersectPoint(stroke, wx, wy, radius),
      );
      if (remaining.length !== currentStrokes.length) {
        erasedDuringGestureRef.current = true;
        onUpdateMindMap((prev) => ({
          ...prev,
          strokes: prev.strokes.filter(
            (stroke) => !doesStrokeIntersectPoint(stroke, wx, wy, radius),
          ),
        }));
      }
    },
    [onUpdateMindMap],
  );

  const handleClearStrokes = useCallback(() => {
    if (mindMapRef.current.strokes.length === 0) return;
    commitWithUndo((prev) => ({
      ...prev,
      strokes: [],
    }));
    setSelectedStrokeIds([]);
    showToast('已清除畫布上的毛筆與螢光筆跡');
  }, [commitWithUndo, showToast]);

  // PDF Export & AI Import callbacks
  const handleExportPdf = useCallback(async () => {
    const result = await exportMindMapToPdf(subject.name, group.name, mindMapRef.current);
    if (!result.ok) return;

    if (
      result.blob &&
      result.filename &&
      cloud.personalDrive.connected &&
      cloud.personalDrive.autoArchiveAssets &&
      onArchiveAssetToDrive
    ) {
      const archived = await onArchiveAssetToDrive('exports', result.filename, result.blob);
      if (archived.ok) {
        showToast('已匯出高解析心智圖 PDF，並同步備份至個人雲端硬碟（exports/）');
        return;
      }
    }
    showToast(APP_COPY.mindMapScene.exportSuccessToast);
  }, [
    cloud.personalDrive.autoArchiveAssets,
    cloud.personalDrive.connected,
    exportMindMapToPdf,
    group.name,
    onArchiveAssetToDrive,
    showToast,
    subject.name,
  ]);

  const handleApplyPdfMindMap = useCallback(
    (generated: SubjectMindMap, sourceTitle: string) => {
      const result = appendImportedMindMap(mindMapRef.current, generated);
      commitWithUndo(() => result.nextMindMap);
      if (result.replacedEmptyCanvas) {
        setCamera(INITIAL_CAMERA);
      } else {
        const cam = cameraRef.current;
        if (autoFocusTimerRef.current !== null) {
          window.clearTimeout(autoFocusTimerRef.current);
        }
        setIsAutoFocusingCamera(true);
        setCamera((prev) => ({
          ...prev,
          panX: Math.round(-result.focusCenter.x * cam.zoom),
          panY: Math.round(-result.focusCenter.y * cam.zoom),
        }));
        autoFocusTimerRef.current = window.setTimeout(() => {
          setIsAutoFocusingCamera(false);
          autoFocusTimerRef.current = null;
        }, 280);
      }
      setSelectedNodeIds(result.importedRootIds.length > 0 ? [...result.importedRootIds] : []);
      setSelectedRelationId(null);
      setSelectedImageId(null);
      setActiveTool('select');
      const shortTitle = sourceTitle.slice(0, 14);
      showToast(
        result.replacedEmptyCanvas
          ? `已匯入「${shortTitle}」：${generated.nodes.length} 節點、${generated.relations.length} 條關聯線`
          : `已新增獨立心智圖「${shortTitle}」：+${generated.nodes.length} 節點、+${generated.relations.length} 條關聯線`,
      );
    },
    [commitWithUndo, showToast],
  );

  const handleImportPdfFile = useCallback(
    (file: File) =>
      importPdfFileToMindMap(file, {
        serverUrl: cloud.serverUrl,
        backendOnline: cloud.backendOnline,
        aiBackendConfigured: cloud.aiBackendConfigured,
        geminiApiKey: cloud.geminiApiKey,
        aiApiKey: cloud.aiApiKey,
        aiApiBaseUrl: cloud.aiApiBaseUrl,
        aiModel: cloud.aiModel,
      }),
    [
      cloud.aiApiBaseUrl,
      cloud.aiApiKey,
      cloud.aiBackendConfigured,
      cloud.aiModel,
      cloud.backendOnline,
      cloud.geminiApiKey,
      cloud.serverUrl,
      importPdfFileToMindMap,
    ],
  );

  // Batch live stroke React state renders to 1 per animation frame so 120Hz Apple Pencil never stalls Safari
  const activeStrokeRafRef = useRef<number | null>(null);
  const scheduleActiveStrokeRender = useCallback(() => {
    if (activeStrokeRafRef.current !== null) return;
    activeStrokeRafRef.current = window.requestAnimationFrame(() => {
      activeStrokeRafRef.current = null;
      setActiveStroke(activeStrokeRef.current);
    });
  }, []);

  useEffect(() => {
    return () => {
      if (activeStrokeRafRef.current !== null) {
        window.cancelAnimationFrame(activeStrokeRafRef.current);
      }
    };
  }, []);

  // Native non-passive touchstart/touchmove guard on iPadOS Safari:
  // `touch-action: none` alone does NOT stop WebKit Scribble / gesture recognizers from firing
  // `pointercancel` or dropping rapid Apple Pencil `pointerdown` events mid-character.
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const isDrawingTool =
      activeTool === 'brush' || activeTool === 'highlighter' || activeTool === 'eraser';
    if (!isDrawingTool) return;

    const blockSafariGesture = (ev: TouchEvent) => {
      const target = ev.target as HTMLElement | null;
      if (target?.closest?.('button, input, textarea, select, a, [role="dialog"]')) {
        return;
      }
      if (ev.cancelable) {
        ev.preventDefault();
      }
    };

    el.addEventListener('touchstart', blockSafariGesture, { passive: false });
    el.addEventListener('touchmove', blockSafariGesture, { passive: false });
    return () => {
      el.removeEventListener('touchstart', blockSafariGesture);
      el.removeEventListener('touchmove', blockSafariGesture);
    };
  }, [activeTool]);

  const startDrawingStroke = (
    e: React.PointerEvent<HTMLDivElement>,
    tool: 'brush' | 'highlighter',
    nowPerf: number,
  ) => {
    clearStraightLineTimer();
    straightLineAnchorRef.current = null;
    setHoverPreview(null);
    if (e.pointerType === 'pen') {
      e.preventDefault();
      panGestureRef.current = null;
      pinchStateRef.current = null;
      setIsPanning(false);
    }
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Safari/iPadOS can throw on rapid pen taps; keep drawing cleanly without aborting
    }
    const rawWorld = clientToWorld(e.clientX, e.clientY);
    const pt: StrokePoint = {
      x: rawWorld.x,
      y: rawWorld.y,
      pressure: e.pressure,
      tiltX: e.tiltX,
      tiltY: e.tiltY,
      t: nowPerf,
    };
    const isHl = tool === 'highlighter';
    const stroke: FreehandStroke = {
      id: `stroke-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tool,
      color: isHl ? highlighterColor : brushColor,
      size: isHl ? penSettings.highlighterSize : penSettings.size,
      penStyle: isHl ? undefined : penSettings.style,
      opacity: isHl ? penSettings.highlighterOpacity : penSettings.opacity,
      tipSharpness: isHl ? undefined : penSettings.tipSharpness,
      pressureSensitivity: isHl ? undefined : penSettings.pressureSensitivity,
      points: [pt],
    };
    activeStrokeRef.current = stroke;
    activeStrokePointerIdRef.current = e.pointerId;
    activeStrokeMetaRef.current = { pointerType: e.pointerType, startedAt: nowPerf };
    lastStrokeDeltaRef.current = nowPerf;
    scheduleActiveStrokeRender();
    onLiveDelta?.({ kind: 'stroke-live', stroke });
    onCursorMove?.(subject.id, pt.x, pt.y, { activeNodeId: null, action: 'drawing' });
  };

  // Canvas-level pointer handlers (Pan, Marquee Box Select, Pinch-to-Zoom, Brush, Highlighter, Eraser)
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const nowPerf = performance.now();
    const isDrawingTool =
      activeTool === 'brush' || activeTool === 'highlighter' || activeTool === 'eraser';

    if (e.pointerType === 'pen') {
      lastPenActivityTsRef.current = nowPerf;
      setHoverPreview(null);
      // Hardware stylus eraser-end / barrel button (Web Pointer button === 5 or buttons & 32):
      // immediately erase while held down!
      if (e.button === 5 || (e.buttons & 32) !== 0) {
        e.preventDefault();
        panGestureRef.current = null;
        pinchStateRef.current = null;
        setIsPanning(false);
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        dragSnapshotRef.current = mindMapRef.current;
        isErasingRef.current = true;
        activeEraserPointerIdRef.current = e.pointerId;
        activeEraserMetaRef.current = 'pen';
        erasedDuringGestureRef.current = false;
        const pt = clientToWorld(e.clientX, e.clientY);
        const radius = 18 / cameraRef.current.zoom;
        setEraserPreview({ x: pt.x, y: pt.y, radius });
        eraseAtWorldPoint(pt.x, pt.y);
        return;
      }
    }

    // Hard palm rejection: ignore ALL touch contacts while Apple Pencil / stylus is actively drawing or erasing
    if (
      e.pointerType === 'touch' &&
      ((activeStrokeRef.current && activeStrokeMetaRef.current?.pointerType === 'pen') ||
        (isErasingRef.current && activeEraserMetaRef.current === 'pen'))
    ) {
      return;
    }

    // In stylus-only drawing mode, ignore accidental resting-palm touches right after pen activity (< 420ms)
    if (
      isDrawingTool &&
      stylusOnly &&
      e.pointerType === 'touch' &&
      nowPerf - lastPenActivityTsRef.current < 420
    ) {
      return;
    }

    // Prune ghost pointers whose pointerup was lost off-screen or interrupted by OS gestures
    if (e.pointerType === 'mouse') {
      activePointersRef.current.clear();
    } else {
      for (const [pid, info] of activePointersRef.current.entries()) {
        if (nowPerf - info.ts > 8000) {
          activePointersRef.current.delete(pid);
        }
      }
    }

    // Never register pen pointers in touch pinch tracker; only track touch/mouse
    if (e.pointerType !== 'pen') {
      activePointersRef.current.set(e.pointerId, {
        x: e.clientX,
        y: e.clientY,
        pointerType: e.pointerType,
        ts: nowPerf,
      });
    }

    // Start 2-finger touch pinch-zoom ONLY when 2 touch pointers are active and NO pen stroke is active
    const touchPointers = Array.from(activePointersRef.current.values()).filter(
      (p) => p.pointerType === 'touch',
    );
    if (touchPointers.length === 2) {
      const dist =
        Math.hypot(
          touchPointers[1].x - touchPointers[0].x,
          touchPointers[1].y - touchPointers[0].y,
        ) || 1;
      const midX = (touchPointers[0].x + touchPointers[1].x) / 2;
      const midY = (touchPointers[0].y + touchPointers[1].y) / 2;
      panGestureRef.current = null;
      stopEdgeAutoPan();
      marqueeGestureRef.current = null;
      setMarqueeRect(null);
      setIsPanning(false);
      if (activeStrokeRef.current && activeStrokeMetaRef.current?.pointerType !== 'pen') {
        const inProgress = activeStrokeRef.current;
        const meta = activeStrokeMetaRef.current;
        activeStrokeRef.current = null;
        activeStrokePointerIdRef.current = null;
        activeStrokeMetaRef.current = null;
        setActiveStroke(null);
        onLiveDelta?.({ kind: 'stroke-live', stroke: null });
        // Only discard tiny instant pinch taps (<5 pts and <140ms); preserve real strokes!
        const isRealStroke =
          inProgress.points.length >= 5 || (meta !== null && nowPerf - meta.startedAt >= 140);
        if (isRealStroke) {
          commitWithUndo((prev) => ({
            ...prev,
            strokes: [...prev.strokes, inProgress],
          }));
        }
      }
      pinchStateRef.current = {
        startDist: dist,
        startZoom: cameraRef.current.zoom,
        startPanX: cameraRef.current.panX,
        startPanY: cameraRef.current.panY,
        startMidX: midX,
        startMidY: midY,
      };
      return;
    }

    if (e.button !== 0 && e.button !== 1 && e.pointerType === 'mouse') return;

    const canUseDrawingTool = !stylusOnly || e.pointerType !== 'touch';

    // Drawing modes: brush / highlighter (when stylusOnly is ON, touch falls through to smooth canvas pan!)
    if ((activeTool === 'brush' || activeTool === 'highlighter') && canUseDrawingTool) {
      if (e.pointerType === 'pen') {
        // If a previous stroke from a different pointer wasn't closed (e.g., missed pointerup on iPadOS),
        // commit it cleanly if it was a real pen stroke, or discard if it was a tiny accidental palm touch.
        if (
          activeStrokeRef.current &&
          activeStrokePointerIdRef.current !== null &&
          activeStrokePointerIdRef.current !== e.pointerId
        ) {
          const prevStroke = activeStrokeRef.current;
          const prevMeta = activeStrokeMetaRef.current;
          activeStrokeRef.current = null;
          activeStrokePointerIdRef.current = null;
          activeStrokeMetaRef.current = null;
          const isAccidentalPalm =
            prevMeta?.pointerType === 'touch' && nowPerf - prevMeta.startedAt < 240;
          if (!isAccidentalPalm && prevStroke.points.length >= 1) {
            commitWithUndo((prev) => ({
              ...prev,
              strokes: [...prev.strokes, prevStroke],
            }));
          }
        }
      } else if (
        activeStrokeRef.current &&
        activeStrokePointerIdRef.current !== null &&
        activeStrokePointerIdRef.current !== e.pointerId
      ) {
        // Ignore secondary non-pen noise while a stroke is already active
        return;
      }

      startDrawingStroke(e, activeTool, nowPerf);
      return;
    }

    // Eraser mode (respects stylusOnly so fingers pan smoothly while Apple Pencil erases)
    if (activeTool === 'eraser' && canUseDrawingTool) {
      if (e.pointerType === 'pen') {
        e.preventDefault();
        panGestureRef.current = null;
        pinchStateRef.current = null;
        setIsPanning(false);
      }
      if (
        isErasingRef.current &&
        activeEraserPointerIdRef.current !== null &&
        activeEraserPointerIdRef.current !== e.pointerId
      ) {
        return;
      }
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore pointer capture failure
      }
      dragSnapshotRef.current = mindMapRef.current;
      isErasingRef.current = true;
      activeEraserPointerIdRef.current = e.pointerId;
      activeEraserMetaRef.current = e.pointerType;
      erasedDuringGestureRef.current = false;
      const pt = clientToWorld(e.clientX, e.clientY);
      const radius = 18 / cameraRef.current.zoom;
      setEraserPreview({ x: pt.x, y: pt.y, radius });
      eraseAtWorldPoint(pt.x, pt.y);
      return;
    }

    // Marquee box selection: dedicated 'marquee' tool OR Shift+Drag in 'select' mode
    if (activeTool === 'marquee' || (activeTool === 'select' && e.shiftKey)) {
      flushActiveInlineEditor();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore pointer capture failure
      }
      const worldPt = clientToWorld(e.clientX, e.clientY);
      const baseIds = e.shiftKey ? selectedNodeIdsRef.current : [];
      const baseStrokeIds = e.shiftKey ? selectedStrokeIdsRef.current : [];
      setIsAutoFocusingCamera(false);
      stopEdgeAutoPan();
      marqueeGestureRef.current = {
        pointerId: e.pointerId,
        startWorldX: worldPt.x,
        startWorldY: worldPt.y,
        lastClientX: e.clientX,
        lastClientY: e.clientY,
        baseSelectedIds: baseIds,
        baseSelectedStrokeIds: baseStrokeIds,
        initiatedByTool: activeTool === 'marquee',
      };
      setMarqueeRect({
        startX: worldPt.x,
        startY: worldPt.y,
        currentX: worldPt.x,
        currentY: worldPt.y,
      });
      setEditingNodeId(null);
      setSelectedRelationId(null);
      setEditingRelationId(null);
      setSelectedBranchEdgeNodeId(null);
      setEditingBranchEdgeNodeId(null);
      setSelectedImageId(null);
      setSelectedNoteId(null);
      if (!e.shiftKey) {
        setSelectedNodeIds([]);
        setSelectedStrokeIds([]);
      }
      return;
    }

    // Empty canvas click/drag (including 1-finger touch pan when stylusOnly is ON in drawing mode!)
    flushActiveInlineEditor();
    setSelectedNodeIds([]);
    setSelectedStrokeIds([]);
    setEditingNodeId(null);
    setSelectedRelationId(null);
    setEditingRelationId(null);
    setSelectedBranchEdgeNodeId(null);
    setEditingBranchEdgeNodeId(null);
    setSelectedImageId(null);
    setSelectedNoteId(null);
    setIsAutoFocusingCamera(false);

    if (onCursorMove) {
      const tapPt = clientToWorld(e.clientX, e.clientY);
      lastCursorEmitRef.current = nowPerf;
      onCursorMove(subject.id, tapPt.x, tapPt.y, { activeNodeId: null, action: 'viewing' });
    }

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore pointer capture failure
    }
    setIsPanning(true);
    panGestureRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originPanX: cameraRef.current.panX,
      originPanY: cameraRef.current.panY,
    };
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const nowPerf = performance.now();
    if (e.pointerType === 'pen') {
      lastPenActivityTsRef.current = nowPerf;
    }

    // Ignore palm movement events while Apple Pencil is actively drawing/erasing
    if (
      e.pointerType === 'touch' &&
      ((activeStrokeRef.current && activeStrokeMetaRef.current?.pointerType === 'pen') ||
        (isErasingRef.current && activeEraserMetaRef.current === 'pen'))
    ) {
      return;
    }

    // Apple Pencil Hover (pen tip hovering near screen without pressing down):
    // show local hover preview ring AND broadcast cursor so co-editing peers see where your Pencil is!
    const isPenHovering =
      e.pointerType === 'pen' &&
      e.buttons === 0 &&
      e.pressure === 0 &&
      !activeStrokeRef.current &&
      !isErasingRef.current;

    if (isPenHovering) {
      const hoverPt = clientToWorld(e.clientX, e.clientY);
      const isEraserMode = activeTool === 'eraser';
      const hoverRadius =
        isEraserMode
          ? 18 / cameraRef.current.zoom
          : activeTool === 'highlighter'
            ? penSettings.highlighterSize * 0.5
            : Math.max(2.5, penSettings.size * 0.55);
      setHoverPreview({
        x: hoverPt.x,
        y: hoverPt.y,
        radius: hoverRadius,
        color: activeTool === 'highlighter' ? highlighterColor : brushColor,
        isEraser: isEraserMode,
      });
      if (onCursorMove && nowPerf - lastCursorEmitRef.current >= CURSOR_THROTTLE_MS) {
        lastCursorEmitRef.current = nowPerf;
        onCursorMove(subject.id, hoverPt.x, hoverPt.y, { activeNodeId: null, action: 'viewing' });
      }
      return;
    }

    if (hoverPreview !== null && (activeStrokeRef.current || isErasingRef.current || e.pointerType !== 'pen')) {
      setHoverPreview(null);
    }

    // iPadOS Safari recovery: if Safari swallowed a rapid Apple Pencil `pointerdown`
    // and delivered `pointermove` while pen tip is pressed (`buttons & 1` or `pressure > 0`),
    // start the stroke immediately instead of dropping the entire stroke!
    if (
      (activeTool === 'brush' || activeTool === 'highlighter') &&
      !activeStrokeRef.current &&
      e.pointerType === 'pen' &&
      ((e.buttons & 1) === 1 || e.pressure > 0)
    ) {
      startDrawingStroke(e, activeTool, nowPerf);
    }

    if (onCursorMove) {
      if (nowPerf - lastCursorEmitRef.current >= CURSOR_THROTTLE_MS) {
        lastCursorEmitRef.current = nowPerf;
        const worldPt = clientToWorld(e.clientX, e.clientY);
        const activity = activeStrokeRef.current
          ? { activeNodeId: null, action: 'drawing' as const }
          : currentActivityRef.current;
        onCursorMove(subject.id, worldPt.x, worldPt.y, activity);
      }
    }

    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, {
        x: e.clientX,
        y: e.clientY,
        pointerType: e.pointerType,
        ts: nowPerf,
      });
    }

    // Two-finger touch pinch & pan
    const touchPointers = Array.from(activePointersRef.current.values()).filter(
      (p) => p.pointerType === 'touch',
    );
    if (pinchStateRef.current && touchPointers.length === 2) {
      const dist =
        Math.hypot(
          touchPointers[1].x - touchPointers[0].x,
          touchPointers[1].y - touchPointers[0].y,
        ) || 1;
      const midX = (touchPointers[0].x + touchPointers[1].x) / 2;
      const midY = (touchPointers[0].y + touchPointers[1].y) / 2;
      const pinch = pinchStateRef.current;
      const nextZoom = clampZoom(pinch.startZoom * (dist / pinch.startDist));
      const rect = canvasRef.current?.getBoundingClientRect();
      if (rect) {
        const startRelX = pinch.startMidX - rect.left - rect.width / 2;
        const startRelY = pinch.startMidY - rect.top - rect.height / 2;
        const currRelX = midX - rect.left - rect.width / 2;
        const currRelY = midY - rect.top - rect.height / 2;
        const worldMidX = (startRelX - pinch.startPanX) / pinch.startZoom;
        const worldMidY = (startRelY - pinch.startPanY) / pinch.startZoom;
        setCamera({
          zoom: nextZoom,
          panX: currRelX - worldMidX * nextZoom,
          panY: currRelY - worldMidY * nextZoom,
        });
      }
      return;
    }

    // Live Marquee Box Selection (with automatic viewport edge-panning)
    const marquee = marqueeGestureRef.current;
    if (marquee && marquee.pointerId === e.pointerId) {
      marquee.lastClientX = e.clientX;
      marquee.lastClientY = e.clientY;
      updateMarqueeSelectionAtClient(e.clientX, e.clientY);
      syncEdgeAutoPan('marquee', e.clientX, e.clientY);
      return;
    }

    // Brush / Highlighter live stroke tracking with high-frequency getCoalescedEvents,
    // pressure/tilt capture, stabilization, hold-to-snap straight line, and rAF render batching
    if (
      activeStrokeRef.current &&
      (activeStrokePointerIdRef.current === null ||
        activeStrokePointerIdRef.current === e.pointerId)
    ) {
      const currentStroke = activeStrokeRef.current;
      const nativeEv = e.nativeEvent as PointerEvent;

      // If already snapped into a GoodNotes straight line, dynamically rubber-band the end point!
      if (currentStroke.isStraightLine && currentStroke.points.length >= 2) {
        const rawEnd = clientToWorld(e.clientX, e.clientY);
        const startPt = currentStroke.points[0];
        let endX = rawEnd.x;
        let endY = rawEnd.y;
        // Gentle horizontal/vertical angle snap within 5 degrees for crisp highlights & underlines
        const angle = Math.abs(Math.atan2(endY - startPt.y, endX - startPt.x));
        if (angle < 0.085 || Math.abs(angle - Math.PI) < 0.085) {
          endY = startPt.y;
        } else if (Math.abs(angle - Math.PI / 2) < 0.085) {
          endX = startPt.x;
        }
        const nextStroke: FreehandStroke = {
          ...currentStroke,
          points: [startPt, { x: endX, y: endY, pressure: e.pressure, t: nowPerf }],
        };
        activeStrokeRef.current = nextStroke;
        scheduleActiveStrokeRender();
        if (nowPerf - lastStrokeDeltaRef.current >= LIVE_STROKE_THROTTLE_MS) {
          lastStrokeDeltaRef.current = nowPerf;
          onLiveDelta?.({ kind: 'stroke-live', stroke: nextStroke });
        }
        return;
      }

      const coalesced =
        typeof nativeEv.getCoalescedEvents === 'function'
          ? nativeEv.getCoalescedEvents()
          : null;
      const samples = coalesced && coalesced.length > 0 ? coalesced : [nativeEv];
      const minStep = 0.85 / cameraRef.current.zoom;
      const currentPts = currentStroke.points;
      let appended: StrokePoint[] | null = null;
      let last = currentPts[currentPts.length - 1];
      const stab = currentStroke.tool === 'brush' ? penSettings.stabilization : 0.25;

      for (const sample of samples) {
        const world = clientToWorld(sample.clientX, sample.clientY);
        const rawPt: StrokePoint = {
          x: world.x,
          y: world.y,
          pressure: sample.pressure,
          tiltX: sample.tiltX,
          tiltY: sample.tiltY,
          t: nowPerf,
        };
        const pt = stabilizeStrokePoint(last, rawPt, stab);
        if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= minStep) {
          if (!appended) appended = [...currentPts];
          appended.push(pt);
          last = pt;
        }
      }

      if (appended) {
        const nextStroke: FreehandStroke = {
          ...currentStroke,
          points: appended,
        };
        activeStrokeRef.current = nextStroke;
        scheduleActiveStrokeRender();

        // GoodNotes Hold-to-Snap Straight Line timer (resets if pen keeps moving > 5px)
        const allowAutoStraight =
          currentStroke.tool === 'highlighter'
            ? penSettings.highlighterAutoStraight
            : penSettings.autoStraightLine;
        if (allowAutoStraight && last) {
          const anchor = straightLineAnchorRef.current;
          if (!anchor || Math.hypot(last.x - anchor.x, last.y - anchor.y) > 5) {
            straightLineAnchorRef.current = { x: last.x, y: last.y };
            clearStraightLineTimer();
            straightLineTimerRef.current = window.setTimeout(() => {
              straightLineTimerRef.current = null;
              const live = activeStrokeRef.current;
              if (!live || live.isStraightLine || live.points.length < 4) return;
              const p0 = live.points[0];
              const pEnd = live.points[live.points.length - 1];
              const span = Math.hypot(pEnd.x - p0.x, pEnd.y - p0.y);
              if (span < 26) return;
              // Ensure the stroke was reasonably straight (not a full circle or complex Chinese character)
              let pathLen = 0;
              for (let i = 1; i < live.points.length; i += 1) {
                pathLen += Math.hypot(
                  live.points[i].x - live.points[i - 1].x,
                  live.points[i].y - live.points[i - 1].y,
                );
              }
              if (pathLen > span * 1.45) return;

              let endX = pEnd.x;
              let endY = pEnd.y;
              const angle = Math.abs(Math.atan2(endY - p0.y, endX - p0.x));
              if (angle < 0.1 || Math.abs(angle - Math.PI) < 0.1) {
                endY = p0.y;
              } else if (Math.abs(angle - Math.PI / 2) < 0.1) {
                endX = p0.x;
              }
              const snapped: FreehandStroke = {
                ...live,
                isStraightLine: true,
                points: [p0, { ...pEnd, x: endX, y: endY }],
              };
              activeStrokeRef.current = snapped;
              scheduleActiveStrokeRender();
              onLiveDelta?.({ kind: 'stroke-live', stroke: snapped });
            }, 440);
          }
        }

        if (nowPerf - lastStrokeDeltaRef.current >= LIVE_STROKE_THROTTLE_MS) {
          lastStrokeDeltaRef.current = nowPerf;
          onLiveDelta?.({ kind: 'stroke-live', stroke: nextStroke });
        }
      }
      return;
    }

    // Eraser hover & active sweeping (isolated to eraser pointerId and respecting stylusOnly)
    if (activeTool === 'eraser' && (!stylusOnly || e.pointerType !== 'touch')) {
      const pt = clientToWorld(e.clientX, e.clientY);
      const radius = 18 / cameraRef.current.zoom;
      setEraserPreview({ x: pt.x, y: pt.y, radius });
      if (
        isErasingRef.current &&
        (activeEraserPointerIdRef.current === null ||
          activeEraserPointerIdRef.current === e.pointerId)
      ) {
        eraseAtWorldPoint(pt.x, pt.y);
      }
      return;
    }

    // Canvas panning 1:1
    const pan = panGestureRef.current;
    if (pan && pan.pointerId === e.pointerId) {
      setCamera((prev) => ({
        ...prev,
        panX: pan.originPanX + (e.clientX - pan.startClientX),
        panY: pan.originPanY + (e.clientY - pan.startClientY),
      }));
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'pen') {
      lastPenActivityTsRef.current = performance.now();
    }
    activePointersRef.current.delete(e.pointerId);
    const remainingTouches = Array.from(activePointersRef.current.values()).filter(
      (p) => p.pointerType === 'touch',
    );
    if (remainingTouches.length < 2) {
      pinchStateRef.current = null;
    }

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore releasePointerCapture errors
    }

    // Finalize marquee box selection
    if (marqueeGestureRef.current?.pointerId === e.pointerId) {
      stopEdgeAutoPan();
      const wasTool = marqueeGestureRef.current.initiatedByTool;
      marqueeGestureRef.current = null;
      setMarqueeRect(null);
      if (wasTool && (selectedNodeIdsRef.current.length > 0 || selectedStrokeIdsRef.current.length > 0)) {
        setActiveTool('select');
      }
      return;
    }

    // Commit drawn ink stroke ONLY when the stroke's own pointer finishes (palm lift won't cut off pen!)
    if (
      activeStrokeRef.current &&
      (activeStrokePointerIdRef.current === null ||
        activeStrokePointerIdRef.current === e.pointerId)
    ) {
      clearStraightLineTimer();
      let finished = activeStrokeRef.current;
      // Append final lift-off coordinate so rapid short strokes / Chinese dots are never truncated
      if (e.type !== 'pointercancel' && !finished.isStraightLine) {
        const rawEnd = clientToWorld(e.clientX, e.clientY);
        const endPt: StrokePoint = {
          x: rawEnd.x,
          y: rawEnd.y,
          pressure: e.pressure,
          tiltX: e.tiltX,
          tiltY: e.tiltY,
          t: performance.now(),
        };
        const last = finished.points[finished.points.length - 1];
        if (!last || Math.hypot(endPt.x - last.x, endPt.y - last.y) >= 0.4 / cameraRef.current.zoom) {
          finished = {
            ...finished,
            points: [...finished.points, endPt],
          };
        }
      }
      if (activeStrokeRafRef.current !== null) {
        window.cancelAnimationFrame(activeStrokeRafRef.current);
        activeStrokeRafRef.current = null;
      }
      activeStrokeRef.current = null;
      activeStrokePointerIdRef.current = null;
      activeStrokeMetaRef.current = null;
      setActiveStroke(null);
      onLiveDelta?.({ kind: 'stroke-live', stroke: null });

      // GoodNotes Scribble-to-Erase: rapid back-and-forth scribble over existing ink erases it
      if (penSettings.scribbleToErase && finished.tool === 'brush') {
        const scribbleHit = detectScribbleEraseStroke(finished, mindMapRef.current.strokes);
        if (scribbleHit && scribbleHit.hitIds.length > 0) {
          const hitSet = new Set(scribbleHit.hitIds);
          commitWithUndo((prev) => ({
            ...prev,
            strokes: prev.strokes.filter((s) => !hitSet.has(s.id)),
          }));
          showToast(`已塗抹擦除 ${scribbleHit.hitIds.length} 筆筆跡`);
          return;
        }
      }

      // Auto-bind stroke to a node if drawn over that node so it moves with the node
      const attachedNodeId = findAttachedNodeIdForStroke(finished, mindMapRef.current.nodes);
      const finalStroke: FreehandStroke = attachedNodeId
        ? { ...finished, attachedNodeId }
        : finished;

      commitWithUndo((prev) => ({
        ...prev,
        strokes: [...prev.strokes, finalStroke],
      }));
      return;
    }

    // Commit eraser undo snapshot ONLY when the eraser's own pointer finishes
    if (
      isErasingRef.current &&
      (activeEraserPointerIdRef.current === null ||
        activeEraserPointerIdRef.current === e.pointerId)
    ) {
      isErasingRef.current = false;
      activeEraserPointerIdRef.current = null;
      activeEraserMetaRef.current = null;
      if (erasedDuringGestureRef.current && dragSnapshotRef.current) {
        pushUndoSnapshot(dragSnapshotRef.current);
      }
      erasedDuringGestureRef.current = false;
      dragSnapshotRef.current = null;
      return;
    }

    if (panGestureRef.current?.pointerId === e.pointerId) {
      panGestureRef.current = null;
      setIsPanning(false);
    }
  };

  const canvasCursorClass =
    activeTool === 'brush' ||
    activeTool === 'highlighter' ||
    activeTool === 'marquee' ||
    activeTool === 'connect'
      ? 'cursor-crosshair'
      : activeTool === 'eraser'
        ? 'cursor-none'
        : isPanning
          ? 'cursor-grabbing'
          : 'cursor-grab';

  const gridSpacing = Math.max(16, Math.round(32 * camera.zoom));
  const isMultiSelected = selectedNodeIds.length > 1;

  return (
    <div className="relative w-full h-full overflow-hidden select-none">
      {/* Top Floating Nodes Toolbar */}
      <MindMapToolbar
        subjectName={subject.name}
        currentSubjectId={subject.id}
        groupName={group.name}
        groupCode={group.code}
        isRoomSyncedToCollab={isRoomSyncedToCollab}
        autoConnectingToCollab={autoConnectingToCollab}
        selfClientId={selfClientId}
        cloud={cloud}
        members={group.members}
        onlineMembers={onlineMembers}
        remoteCursors={remoteCursors}
        activeTool={activeTool}
        selectedNode={selectedNode}
        selectedCount={selectedNodeIds.length}
        selectedStrokeCount={selectedStrokeIds.length}
        selectedStrokeColor={selectedStrokePrimaryColor}
        canPaste={hasClipboardNodes}
        defaultFontSize={
          selectedRelation
            ? (selectedRelation.fontSize ?? 13)
            : selectedBranchEdgeNode
              ? (selectedBranchEdgeNode.branchFontSize ?? 13)
              : defaultFontSize
        }
        defaultTextColor={
          selectedRelation
            ? selectedRelation.color
            : selectedBranchEdgeNode?.branchColor || defaultTextColor
        }
        defaultNodeColor={defaultNodeColor}
        brushColor={brushColor}
        brushSize={brushSize}
        highlighterColor={highlighterColor}
        penSettings={penSettings}
        orbVisible={orbSettings.visible}
        strokeCount={mindMap.strokes.length}
        canUndo={undoStack.length > 0}
        zoom={camera.zoom}
        isExportingPdf={isExporting}
        connectStatusText={
          activeTool === 'connect'
            ? connectSourceLabel
              ? `起點「${connectSourceLabel}」— 請點選目標節點或圖片建立關聯線`
              : '請點選起點（心智圖節點或圖片）以建立關聯線'
            : null
        }
        onBackToGroup={onBackToGroup}
        onChangeTool={handleChangeTool}
        onAddCoreNode={handleAddCoreNode}
        onAddNotebook={handleAddNotebook}
        onRequestRearrange={() => setRearrangeConfirmOpen(true)}
        onCopySelected={handleCopySelectedNodes}
        onPasteClipboard={handlePasteClipboardNodes}
        onDeleteSelected={handleDeleteSelectedNodes}
        onClearSelection={() => {
          setSelectedNodeIds([]);
          setSelectedStrokeIds([]);
        }}
        onClearClipboard={handleClearClipboard}
        onRecolorSelectedStrokes={handleRecolorSelectedStrokes}
        onChangeFontSize={handleChangeFontSize}
        onChangeTextColor={handleChangeTextColor}
        onChangeNodeColor={handleChangeNodeColor}
        onChangeBrushColor={setBrushColor}
        onChangeBrushSize={(sz) => {
          setBrushSize(sz);
          handleUpdatePenSettings({ size: sz });
        }}
        onChangeHighlighterColor={setHighlighterColor}
        onUpdatePenSettings={handleUpdatePenSettings}
        stylusOnly={stylusOnly}
        onToggleStylusOnly={handleToggleStylusOnly}
        onToggleOrbVisible={() => handleUpdateOrbSettings({ visible: !orbSettings.visible })}
        onClearStrokes={handleClearStrokes}
        onOpenInsertImage={() => setIsImageModalOpen(true)}
        onExportPdf={() => void handleExportPdf()}
        onOpenPdfImport={() => setIsPdfModalOpen(true)}
        onUndo={handleUndo}
        onZoomIn={() => zoomAtPoint(camera.zoom + 0.15)}
        onZoomOut={() => zoomAtPoint(camera.zoom - 0.15)}
        onResetView={() => setCamera(INITIAL_CAMERA)}
        onCancelConnect={() => handleChangeTool('select')}
        onManualSync={onManualSync}
        onPublishRoomToCollab={onPublishRoomToCollab}
        onFocusPeerCursor={handleFocusPeerCursor}
      />

      {/* Infinite Nodes Warm-Paper Dot-Grid Whiteboard Surface */}
      <div
        ref={canvasRef}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerUp}
        onPointerCancel={handleCanvasPointerUp}
        onPointerLeave={() => {
          if (!isErasingRef.current) setEraserPreview(null);
          setHoverPreview(null);
        }}
        style={{
          touchAction: 'none',
          WebkitUserSelect: 'none',
          WebkitTouchCallout: 'none',
          backgroundImage:
            'radial-gradient(circle, var(--nodes-border-strong) 1.15px, transparent 1.15px)',
          backgroundSize: `${gridSpacing}px ${gridSpacing}px`,
          backgroundPosition: `calc(50% + ${Math.round(camera.panX)}px) calc(50% + ${Math.round(
            camera.panY,
          )}px)`,
        }}
        className={`relative z-10 w-full h-full overflow-hidden bg-paper dark:bg-night-ink ${canvasCursorClass}`}
      >
        {/* World Transform Origin Layer */}
        <div
          style={{
            left: '50%',
            top: '50%',
            transform: `translate3d(${camera.panX}px, ${camera.panY}px, 0) scale(${camera.zoom})`,
            transformOrigin: '0 0',
          }}
          className={`absolute w-0 h-0 ${
            isAutoFocusingCamera ? 'transition-transform duration-200 ease-out' : ''
          }`}
        >
          {/* 1. Canvas Image Cards (supports node <-> image relation linking!) */}
          {mindMap.images.map((item) => (
            <CanvasImageFrame
              key={item.id}
              item={item}
              zoom={camera.zoom}
              isSelected={selectedImageId === item.id}
              interactive={activeTool === 'select' || activeTool === 'connect'}
              isConnectMode={activeTool === 'connect'}
              isConnectSource={connectSourceId === item.id}
              onSelect={(id) => {
                flushActiveInlineEditor();
                setSelectedImageId(id);
                setSelectedNodeIds([]);
                setSelectedStrokeIds([]);
                setSelectedNoteId(null);
                setSelectedRelationId(null);
                setEditingNodeId(null);
                setEditingRelationId(null);
              }}
              onConnectClick={handleConnectClick}
              onMoveStart={handleImageTransformStart}
              onMove={handleImageMove}
              onMoveEnd={handleImageTransformEnd}
              onResizeStart={handleImageTransformStart}
              onResize={handleImageResize}
              onResizeEnd={handleImageTransformEnd}
              onCanvasPanStart={handleDelegatedPanStart}
              onCanvasPanMove={handleDelegatedPanMove}
              onCanvasPanEnd={handleDelegatedPanEnd}
              onUpdateCaption={handleUpdateImageCaption}
              onDelete={handleDeleteImage}
            />
          ))}

          {/* 1b. Free-Typing Notebook Template Sheets (under FreehandInkLayer so users can write/highlight on top) */}
          {(mindMap.notes ?? []).map((note) => (
            <CanvasNotebookCard
              key={note.id}
              note={note}
              zoom={camera.zoom}
              isSelected={selectedNoteId === note.id}
              interactive={activeTool === 'select'}
              onSelect={(id) => {
                flushActiveInlineEditor();
                setSelectedNoteId(id);
                setSelectedNodeIds([]);
                setSelectedStrokeIds([]);
                setSelectedImageId(null);
                setSelectedRelationId(null);
                setSelectedBranchEdgeNodeId(null);
                setEditingNodeId(null);
                setEditingRelationId(null);
                setEditingBranchEdgeNodeId(null);
              }}
              onMoveStart={handleNotebookTransformStart}
              onMove={handleNotebookMove}
              onMoveEnd={handleNotebookTransformEnd}
              onResizeStart={handleNotebookTransformStart}
              onResize={handleNotebookResize}
              onResizeEnd={handleNotebookTransformEnd}
              onUpdate={handleUpdateNotebook}
              onDelete={handleDeleteNotebook}
            />
          ))}

          {/* 2. Parent-Child Branch Curves & Cross-Branch / Image-to-Node Relation Curves + Labels */}
          <RelationEdgeLayer
            nodes={mindMap.nodes}
            images={mindMap.images}
            relations={mindMap.relations}
            zoom={camera.zoom}
            selectedNodeId={selectedNodeId}
            selectedNodeIds={selectedNodeIds}
            selectedRelationId={selectedRelationId}
            editingRelationId={editingRelationId}
            selectedBranchEdgeNodeId={selectedBranchEdgeNodeId}
            editingBranchEdgeNodeId={editingBranchEdgeNodeId}
            interactive={activeTool === 'select' || activeTool === 'connect'}
            onCanvasPanStart={handleDelegatedPanStart}
            onCanvasPanMove={handleDelegatedPanMove}
            onCanvasPanEnd={handleDelegatedPanEnd}
            onSelectRelation={(id) => {
              if (
                editingNodeId ||
                editingBranchEdgeNodeId ||
                (editingRelationId && editingRelationId !== id)
              ) {
                flushActiveInlineEditor();
              }
              setSelectedRelationId(id);
              setSelectedBranchEdgeNodeId(null);
              setEditingBranchEdgeNodeId(null);
              setSelectedNodeIds([]);
              setSelectedStrokeIds([]);
              setSelectedImageId(null);
              setSelectedNoteId(null);
              setEditingNodeId(null);
            }}
            onStartEditRelation={(id) => {
              if (editingNodeId || editingBranchEdgeNodeId) flushActiveInlineEditor();
              setEditingNodeId(null);
              setEditingBranchEdgeNodeId(null);
              setSelectedBranchEdgeNodeId(null);
              setEditingRelationId(id);
            }}
            onUpdateRelationLabel={handleUpdateRelationLabel}
            onUpdateRelationColor={handleUpdateRelationColor}
            onUpdateRelationFontSize={handleUpdateRelationFontSize}
            onFinishEditRelation={() => setEditingRelationId(null)}
            onTypingRelationActivity={(id) => ensureRelationInTypingZone(id, false)}
            onDeleteRelation={handleDeleteRelation}
            onRelationTransformStart={handleRelationTransformStart}
            onUpdateRelationControl={handleUpdateRelationControl}
            onResetRelationControl={handleResetRelationControl}
            onUpdateRelationLabelOffset={handleUpdateRelationLabelOffset}
            onRelationTransformEnd={handleRelationTransformEnd}
            onSelectBranchEdge={(childId) => {
              if (
                editingNodeId ||
                editingRelationId ||
                (editingBranchEdgeNodeId && editingBranchEdgeNodeId !== childId)
              ) {
                flushActiveInlineEditor();
              }
              setSelectedBranchEdgeNodeId(childId);
              setSelectedRelationId(null);
              setEditingRelationId(null);
              setSelectedNodeIds([]);
              setSelectedStrokeIds([]);
              setSelectedImageId(null);
              setSelectedNoteId(null);
              setEditingNodeId(null);
            }}
            onStartEditBranchEdge={(childId) => {
              if (editingNodeId || editingRelationId) flushActiveInlineEditor();
              setEditingNodeId(null);
              setEditingRelationId(null);
              setSelectedRelationId(null);
              setSelectedBranchEdgeNodeId(childId);
              setEditingBranchEdgeNodeId(childId);
            }}
            onUpdateBranchEdgeLabel={handleUpdateBranchEdgeLabel}
            onFinishEditBranchEdge={() => setEditingBranchEdgeNodeId(null)}
            onClearBranchEdgeLabel={handleClearBranchEdgeLabel}
            onUpdateBranchEdgeLabelOffset={handleUpdateBranchEdgeLabelOffset}
            onUpdateBranchEdgeColor={handleUpdateBranchEdgeColor}
            onUpdateBranchEdgeFontSize={handleUpdateBranchEdgeFontSize}
          />

          {/* 3. Nodes Mind-Map Cards with 4-Directional '+' Expansion, Multi-Select & Live Peer Focus */}
          {mindMap.nodes.map((node) => {
            const nodeIsSelected = selectedNodeSet.has(node.id);
            const nodeIsDragging =
              draggingNodeId !== null &&
              (draggingNodeId === node.id ||
                draggingNodeIds.has(node.id) ||
                (selectedNodeSet.has(draggingNodeId) && nodeIsSelected));
            const canDeleteNode = !(node.isRoot || node.parentId === null) || rootNodeCount > 1;
            const nodeRemotePeers = remotePeersByNodeId.get(node.id);
            return (
              <MindMapNodeCard
                key={node.id}
                node={node}
                zoom={camera.zoom}
                isSelected={nodeIsSelected}
                isMultiSelected={isMultiSelected && nodeIsSelected}
                canDelete={canDeleteNode}
                isEditing={editingNodeId === node.id}
                isConnectMode={activeTool === 'connect'}
                isConnectSource={connectSourceId === node.id}
                isDragging={nodeIsDragging}
                activeTool={activeTool}
                remotePeers={nodeRemotePeers}
                onSelect={handleSelectNode}
                onStartEdit={handleStartEditNode}
                onCommitText={handleCommitNodeText}
                onLiveTextChange={handleLiveNodeTextChange}
                onCancelEdit={handleCancelEditNode}
                onTypingActivity={handleNodeTypingActivity}
                onAddBranch={handleAddBranch}
                onInsertParent={handleInsertParent}
                onDetachNode={handleDetachNode}
                onDeleteNode={handleDeleteNode}
                isReparentTarget={reparentTarget?.targetId === node.id}
                reparentDirection={
                  reparentTarget?.targetId === node.id ? reparentTarget.direction : null
                }
                onDragStart={handleNodeDragStart}
                onDragMove={handleNodeDragMove}
                onDragEnd={handleNodeDragEnd}
                onResizeStart={handleNodeResizeStart}
                onResize={handleNodeResize}
                onResizeEnd={handleNodeResizeEnd}
                onResetSize={handleResetNodeSize}
                onCanvasPanStart={handleDelegatedPanStart}
                onCanvasPanMove={handleDelegatedPanMove}
                onCanvasPanEnd={handleDelegatedPanEnd}
                onConnectClick={handleConnectClick}
              />
            );
          })}

          {/* 4. Highlighter strokes ABOVE nodes with blend mode so users can highlight text inside nodes */}
          <FreehandInkLayer
            strokes={mindMap.strokes}
            activeStroke={activeStroke}
            remoteLiveStrokes={subjectRemoteLiveStrokes}
            layer="highlighter"
          />

          {/* 4b. Live Marquee Selection Rectangle */}
          {marqueeRect && (
            <div
              aria-hidden="true"
              style={{
                left: Math.min(marqueeRect.startX, marqueeRect.currentX),
                top: Math.min(marqueeRect.startY, marqueeRect.currentY),
                width: Math.abs(marqueeRect.currentX - marqueeRect.startX),
                height: Math.abs(marqueeRect.currentY - marqueeRect.startY),
              }}
              className="pointer-events-none absolute z-[36] rounded-xl border-2 border-dashed border-rootStroke bg-rootFill/40 dark:bg-rootStroke/20"
            />
          )}

          {/* 5. Brush annotations ABOVE nodes (including peers' live strokes) + Eraser & Apple Pencil Hover ring */}
          <FreehandInkLayer
            strokes={mindMap.strokes}
            activeStroke={activeStroke}
            remoteLiveStrokes={subjectRemoteLiveStrokes}
            layer="brush"
            eraserPreview={activeTool === 'eraser' ? eraserPreview : null}
            hoverPreview={hoverPreview}
          />

          {/* 5b. Interactive Selected Handwritten Strokes Bounding Frame (drag to move strokes + co-selected nodes) */}
          {selectedStrokesBounds && activeTool === 'select' && (
            <div
              data-stroke-selection-box="true"
              onPointerDown={handleStrokeBoxPointerDown}
              onPointerMove={handleStrokeBoxPointerMove}
              onPointerUp={handleStrokeBoxPointerUp}
              onPointerCancel={handleStrokeBoxPointerUp}
              style={{
                left: selectedStrokesBounds.minX,
                top: selectedStrokesBounds.minY,
                width: Math.max(28, selectedStrokesBounds.maxX - selectedStrokesBounds.minX),
                height: Math.max(28, selectedStrokesBounds.maxY - selectedStrokesBounds.minY),
                touchAction: 'none',
              }}
              className={`absolute z-[37] rounded-xl border-2 border-dashed border-rootStroke bg-rootFill/20 dark:bg-rootStroke/15 transition-shadow ${
                isDraggingStrokeSelection
                  ? 'cursor-grabbing ring-4 ring-rootStroke/25'
                  : 'cursor-grab hover:bg-rootFill/30'
              }`}
              title="按住拖曳即可移動框選的手寫筆跡"
            >
              <span className="pointer-events-none absolute -top-6 left-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-ink text-surface dark:bg-surface dark:text-ink text-[10px] font-medium whitespace-nowrap shadow-nodes-pill">
                已選 {selectedStrokeIds.length} 筆手寫 · 按住拖曳移動
              </span>
            </div>
          )}

          {/* 6. Real Multiplayer Remote Peer Cursors (Supabase Realtime / WebSocket) */}
          {subjectRemoteCursors.map((cursor) => {
            const accent = getCursorAccentClasses(cursor.accentToken);
            const actionTag = formatCursorActionTag(cursor.action);
            const peerKey = cursor.clientId || cursor.userId;
            return (
              <div
                key={peerKey}
                data-remote-cursor={cursor.userId}
                data-remote-cursor-client={peerKey}
                aria-hidden="true"
                style={{
                  transform: `translate3d(${cursor.x.toFixed(1)}px, ${cursor.y.toFixed(1)}px, 0)`,
                }}
                className="pointer-events-none absolute left-0 top-0 z-[38] flex items-start gap-0.5 transition-transform duration-75 ease-out will-change-transform"
              >
                <MousePointer2
                  className={`w-4 h-4 -rotate-12 drop-shadow-sm shrink-0 ${accent.icon}`}
                />
                <span
                  className={`mt-2.5 inline-flex items-center gap-1.5 pl-1 pr-2.5 py-0.5 rounded-full text-[11px] font-semibold shadow-nodes-pill whitespace-nowrap ring-1 ring-surface/40 ${accent.pill}`}
                >
                  <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-surface/25 text-[10px] font-bold">
                    {cursor.sealChar}
                  </span>
                  <span>{cursor.name}</span>
                  {actionTag && (
                    <span className="opacity-85 text-[10px] font-medium">· {actionTag}</span>
                  )}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Subtle Bottom-Left Interaction Guide on Desktop */}
      <div
        style={{ bottom: 'calc(0.875rem + env(safe-area-inset-bottom, 0px))' }}
        className="pointer-events-none fixed left-4 z-20 hidden lg:flex items-center gap-2 px-3 py-1.5 rounded-full bg-surface/90 dark:bg-night-slate/90 backdrop-blur-sm border border-line dark:border-night-line text-[11px] text-muted dark:text-ink-mist shadow-nodes-pill"
      >
        <span>懸停「＋」新增分支 · 拖曳邊角調長寬</span>
        <span aria-hidden="true">·</span>
        <span>Shift+點擊或拉框複選</span>
        <span aria-hidden="true">·</span>
        <span>Ctrl+C/V 複製貼上</span>
      </div>

      {/* Subtle Bottom-Right Node/Relation Counter Pill */}
      <div
        style={{ bottom: 'calc(0.875rem + env(safe-area-inset-bottom, 0px))' }}
        className="pointer-events-none fixed right-4 z-20 flex items-center gap-2 px-3 py-1.5 rounded-full bg-surface/90 dark:bg-night-slate/90 backdrop-blur-sm border border-line dark:border-night-line text-[11px] font-mono tabular-nums text-muted dark:text-ink-mist shadow-nodes-pill"
      >
        <span>{mindMap.nodes.length} 節點</span>
        {mindMap.relations.length > 0 && (
          <>
            <span aria-hidden="true">·</span>
            <span>{mindMap.relations.length} 關聯</span>
          </>
        )}
        {mindMap.images.length > 0 && (
          <>
            <span aria-hidden="true">·</span>
            <span>{mindMap.images.length} 圖片</span>
          </>
        )}
      </div>

      {/* Floating Nodes Toast Notification */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            key="mindmap-toast"
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, transform: 'translate3d(-50%, 12px, 0) scale(0.96)' }}
            animate={{ opacity: 1, transform: 'translate3d(-50%, 0, 0) scale(1)' }}
            exit={{ opacity: 0, transform: 'translate3d(-50%, 8px, 0) scale(0.96)' }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            style={{ bottom: 'calc(1.25rem + env(safe-area-inset-bottom, 0px))' }}
            className="fixed left-1/2 z-50 flex items-center gap-2 px-4 py-2.5 rounded-full bg-ink/95 dark:bg-surface/95 text-surface dark:text-ink shadow-nodes-primary text-sm font-medium max-w-[90vw]"
          >
            <CheckCircle2 className="w-4 h-4 text-rootStroke shrink-0" />
            <span className="truncate">{toastMessage}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modals */}
      <InsertImageModal
        isOpen={isImageModalOpen}
        onClose={() => setIsImageModalOpen(false)}
        onInsertImage={handleInsertImage}
      />

      <PdfImportModal
        isOpen={isPdfModalOpen}
        isImporting={isImporting}
        importProgress={importProgress}
        cloud={cloud}
        onSaveAiConfig={
          onSaveCloudConfig
            ? (patch) =>
                onSaveCloudConfig({
                  aiApiKey: patch.aiApiKey,
                  geminiApiKey: patch.aiApiKey,
                  aiApiBaseUrl: patch.aiApiBaseUrl,
                  aiModel: patch.aiModel,
                })
            : undefined
        }
        onClose={() => setIsPdfModalOpen(false)}
        onImportFile={handleImportPdfFile}
        onImportSample={importSampleTextToMindMap}
        onApplyMindMap={handleApplyPdfMindMap}
      />

      {/* Draggable Floating Apple Pencil Quick-Switch Orb */}
      <FloatingPenOrb
        activeTool={activeTool}
        settings={orbSettings}
        onChangeTool={handleChangeTool}
        onUpdateSettings={handleUpdateOrbSettings}
      />

      {/* 1-Click Rearrange Confirmation Modal */}
      <AnimatePresence>
        {rearrangeConfirmOpen && (
          <motion.div
            key="rearrange-confirm-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="確認一鍵重新排列"
            data-rearrange-confirm-modal="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={() => setRearrangeConfirmOpen(false)}
            className="fixed inset-0 z-50 bg-ink/40 dark:bg-night-ink/70 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 6 }}
              transition={{ duration: 0.18 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-2xl bg-surface dark:bg-night-slate border border-line dark:border-night-line shadow-nodes-modal p-5 space-y-4 text-ink dark:text-ink-paper-light"
            >
              <div className="space-y-1.5">
                <h3 className="text-base font-bold">
                  {selectedNodeIds.length > 0
                    ? `確定要重新排列已選取的 ${selectedNodeIds.length} 個節點嗎？`
                    : '確定要一鍵重新排列整張心智圖嗎？'}
                </h3>
                <p className="text-xs text-muted dark:text-ink-mist leading-relaxed">
                  {selectedNodeIds.length > 0
                    ? '只會重新均勻排列目前框選／選取範圍內的節點，範圍外的其他節點保持原位不動（節點內的螢光筆與畫筆標記會自動跟著移動）。執行後仍可按「復原」還原。'
                    : '這會清除所有節點的手動位置微調，並將整張心智圖重新均勻展開（節點內的螢光筆與畫筆標記會自動跟著節點一起移動）。執行後仍可按「復原」還原。'}
                </p>
              </div>
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setRearrangeConfirmOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold border border-line dark:border-night-border bg-paper dark:bg-night-elevated text-ink dark:text-ink-paper-light hover:opacity-90"
                >
                  取消
                </button>
                <button
                  type="button"
                  data-rearrange-confirm-btn="true"
                  onClick={handleConfirmRearrange}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-ink dark:bg-rootStroke text-surface dark:text-night-ink hover:opacity-90"
                >
                  {selectedNodeIds.length > 0 ? '確認重排所選範圍' : '確認重新排列'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default SubjectMindMapPage;
