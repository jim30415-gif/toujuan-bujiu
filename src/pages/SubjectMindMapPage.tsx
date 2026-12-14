import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, MousePointer2 } from 'lucide-react';
import { CanvasImageFrame } from '../components/CanvasImageFrame';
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
import { addBalancedBranchNode, deleteNodeAndSubtree } from '../hooks/useMindMapLayout';
import { usePdfMindMap } from '../hooks/usePdfMindMap';
import { compressImageDataUrlForSupabase } from '../services/cloudDriveService';
import type {
  BranchDirection,
  CanvasImageItem,
  CloudConfigPatch,
  CloudSyncState,
  CollaboratorPresence,
  DriveAssetArchiveResult,
  FreehandStroke,
  MindMapRelation,
  MindMapTool,
  RemoteCursor,
  StrokePoint,
  StudyGroup,
  SubjectIsland,
  SubjectMindMap,
} from '../types';

export interface SubjectMindMapPageProps {
  readonly group: StudyGroup;
  readonly subject: SubjectIsland;
  readonly cloud: CloudSyncState;
  readonly remoteCursors?: readonly RemoteCursor[];
  readonly onCursorMove?: (subjectId: string, x: number, y: number) => void;
  readonly onSaveCloudConfig?: (patch: CloudConfigPatch) => void;
  readonly onArchiveAssetToDrive?: (
    subfolder: 'assets' | 'exports',
    filename: string,
    blobOrDataUrl: Blob | string,
  ) => Promise<DriveAssetArchiveResult>;
  readonly onBackToGroup: () => void;
  readonly onUpdateMindMap: (updater: (prev: SubjectMindMap) => SubjectMindMap) => void;
}

interface CameraState {
  readonly panX: number;
  readonly panY: number;
  readonly zoom: number;
}

const MAX_UNDO_HISTORY = 30;
const MIN_ZOOM = 0.35;
const MAX_ZOOM = 2.2;
const INITIAL_CAMERA: CameraState = { panX: 0, panY: 28, zoom: 1 };
const CURSOR_THROTTLE_MS = 60;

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

export const SubjectMindMapPage: React.FC<SubjectMindMapPageProps> = ({
  group,
  subject,
  cloud,
  remoteCursors = [],
  onCursorMove,
  onSaveCloudConfig,
  onArchiveAssetToDrive,
  onBackToGroup,
  onUpdateMindMap,
}) => {
  const mindMap = subject.mindMap;

  const {
    isExporting,
    isImporting,
    exportMindMapToPdf,
    importPdfFileToMindMap,
    importSampleTextToMindMap,
  } = usePdfMindMap();

  const [activeTool, setActiveTool] = useState<MindMapTool>('select');
  const [camera, setCamera] = useState<CameraState>(INITIAL_CAMERA);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);
  const [draggingNodeId, setDraggingNodeId] = useState<string | null>(null);
  const [selectedRelationId, setSelectedRelationId] = useState<string | null>(null);
  const [editingRelationId, setEditingRelationId] = useState<string | null>(null);
  const [selectedImageId, setSelectedImageId] = useState<string | null>(null);
  const [connectSourceId, setConnectSourceId] = useState<string | null>(null);

  const [defaultFontSize, setDefaultFontSize] = useState<number>(18);
  const [defaultTextColor, setDefaultTextColor] = useState<string>(INK_TEXT_COLORS[0].hex);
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
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [undoStack, setUndoStack] = useState<readonly SubjectMindMap[]>([]);

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const mindMapRef = useRef<SubjectMindMap>(mindMap);
  mindMapRef.current = mindMap;

  const cameraRef = useRef<CameraState>(camera);
  cameraRef.current = camera;

  const lastCursorEmitRef = useRef<number>(0);
  const dragSnapshotRef = useRef<SubjectMindMap | null>(null);
  const activeStrokeRef = useRef<FreehandStroke | null>(null);
  const isErasingRef = useRef(false);
  const erasedDuringGestureRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);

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

  // Two-finger pinch-to-zoom pointer tracker for touch devices
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStateRef = useRef<{
    startDist: number;
    startZoom: number;
    startPanX: number;
    startPanY: number;
    startMidX: number;
    startMidY: number;
  } | null>(null);

  // Reset local interaction state when switching subjects
  useEffect(() => {
    setCamera(INITIAL_CAMERA);
    setSelectedNodeId(null);
    setEditingNodeId(null);
    setSelectedRelationId(null);
    setEditingRelationId(null);
    setSelectedImageId(null);
    setConnectSourceId(null);
    setUndoStack([]);
    setActiveTool('select');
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

  // Non-passive wheel listener for smooth Ctrl/Meta+wheel zoom and trackpad pan
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const factor = Math.exp(-e.deltaY * 0.0022);
        zoomAtPoint(cameraRef.current.zoom * factor, e.clientX, e.clientY);
      } else {
        e.preventDefault();
        setCamera((prev) => ({
          ...prev,
          panX: prev.panX - e.deltaX,
          panY: prev.panY - e.deltaY,
        }));
      }
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [zoomAtPoint]);

  const subjectRemoteCursors = useMemo(
    () => remoteCursors.filter((cursor) => cursor.subjectId === subject.id),
    [remoteCursors, subject.id],
  );

  // Keyboard shortcuts (Undo, Delete selected element, Escape, Zoom reset)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTextInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);
      if (isTextInput) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndo();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key === '0') {
        e.preventDefault();
        setCamera(INITIAL_CAMERA);
        return;
      }

      if (e.key === 'Enter' && selectedNodeId && !editingNodeId) {
        e.preventDefault();
        setEditingNodeId(selectedNodeId);
        return;
      }

      if (e.key === 'Escape') {
        setConnectSourceId(null);
        setEditingNodeId(null);
        setEditingRelationId(null);
        setSelectedNodeId(null);
        setSelectedRelationId(null);
        setSelectedImageId(null);
        if (activeTool !== 'select') {
          setActiveTool('select');
        }
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedNodeId) {
          const targetNode = mindMapRef.current.nodes.find((n) => n.id === selectedNodeId);
          if (targetNode && !targetNode.isRoot) {
            e.preventDefault();
            commitWithUndo((prev) => deleteNodeAndSubtree(prev, selectedNodeId));
            setSelectedNodeId(null);
          }
        } else if (selectedRelationId) {
          e.preventDefault();
          commitWithUndo((prev) => ({
            ...prev,
            relations: prev.relations.filter((r) => r.id !== selectedRelationId),
          }));
          setSelectedRelationId(null);
        } else if (selectedImageId) {
          e.preventDefault();
          commitWithUndo((prev) => ({
            ...prev,
            images: prev.images.filter((img) => img.id !== selectedImageId),
          }));
          setSelectedImageId(null);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    activeTool,
    commitWithUndo,
    editingNodeId,
    handleUndo,
    selectedImageId,
    selectedNodeId,
    selectedRelationId,
  ]);

  const selectedNode = useMemo(
    () => mindMap.nodes.find((n) => n.id === selectedNodeId) ?? null,
    [mindMap.nodes, selectedNodeId],
  );

  const connectSourceNode = useMemo(
    () => (connectSourceId ? mindMap.nodes.find((n) => n.id === connectSourceId) ?? null : null),
    [mindMap.nodes, connectSourceId],
  );

  const handleChangeTool = useCallback((tool: MindMapTool) => {
    setActiveTool(tool);
    setConnectSourceId(null);
    setEditingNodeId(null);
    setEditingRelationId(null);
    if (tool !== 'eraser') {
      setEraserPreview(null);
    }
  }, []);

  // Node callbacks
  const handleSelectNode = useCallback((nodeId: string) => {
    setSelectedNodeId(nodeId);
    setSelectedRelationId(null);
    setSelectedImageId(null);
    setEditingRelationId(null);
  }, []);

  const handleCommitNodeText = useCallback(
    (nodeId: string, nextText: string) => {
      const existing = mindMapRef.current.nodes.find((n) => n.id === nodeId);
      setEditingNodeId(null);
      if (!existing || existing.text === nextText) return;
      commitWithUndo((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) => (n.id === nodeId ? { ...n, text: nextText } : n)),
      }));
    },
    [commitWithUndo],
  );

  const handleAddBranch = useCallback(
    (parentId: string, direction: BranchDirection) => {
      const result = addBalancedBranchNode(
        mindMapRef.current.nodes,
        parentId,
        direction,
        undefined,
        defaultTextColor,
      );
      if (!result.newNodeId) return;
      commitWithUndo((prev) => ({
        ...prev,
        nodes: result.nextNodes,
      }));
      setSelectedNodeId(result.newNodeId);
      setEditingNodeId(null);
      setSelectedRelationId(null);
      setSelectedImageId(null);
    },
    [commitWithUndo, defaultTextColor],
  );

  const handleDeleteNode = useCallback(
    (nodeId: string) => {
      commitWithUndo((prev) => deleteNodeAndSubtree(prev, nodeId));
      setSelectedNodeId(null);
      setEditingNodeId(null);
    },
    [commitWithUndo],
  );

  const handleNodeDragStart = useCallback((nodeId: string) => {
    dragSnapshotRef.current = mindMapRef.current;
    setDraggingNodeId(nodeId);
  }, []);

  const handleNodeDragMove = useCallback(
    (nodeId: string, nextX: number, nextY: number) => {
      onUpdateMindMap((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) => (n.id === nodeId ? { ...n, x: nextX, y: nextY } : n)),
      }));
    },
    [onUpdateMindMap],
  );

  const handleNodeDragEnd = useCallback(
    (_nodeId: string, moved: boolean) => {
      setDraggingNodeId(null);
      if (moved && dragSnapshotRef.current) {
        pushUndoSnapshot(dragSnapshotRef.current);
      }
      dragSnapshotRef.current = null;
    },
    [pushUndoSnapshot],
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

  // Cross-branch relation creation in 'connect' mode
  const handleConnectClick = useCallback(
    (nodeId: string) => {
      if (!connectSourceId) {
        setConnectSourceId(nodeId);
        return;
      }
      if (connectSourceId === nodeId) {
        setConnectSourceId(null);
        return;
      }

      const existingBetween = mindMapRef.current.relations.filter(
        (r) =>
          (r.sourceId === connectSourceId && r.targetId === nodeId) ||
          (r.sourceId === nodeId && r.targetId === connectSourceId),
      ).length;
      const offsetMagnitude = 54 + existingBetween * 26;
      const curveOffset = existingBetween % 2 === 0 ? offsetMagnitude : -offsetMagnitude;
      const relationColor =
        defaultTextColor === INK_TEXT_COLORS[0].hex ? INK_TEXT_COLORS[1].hex : defaultTextColor;

      const newRelation: MindMapRelation = {
        id: `rel-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        sourceId: connectSourceId,
        targetId: nodeId,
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
      setSelectedNodeId(null);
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
      onUpdateMindMap((prev) => ({
        ...prev,
        relations: prev.relations.map((r) =>
          r.id === relationId ? { ...r, controlOffsetX, controlOffsetY } : r,
        ),
      }));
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
      onUpdateMindMap((prev) => ({
        ...prev,
        relations: prev.relations.map((r) =>
          r.id === relationId ? { ...r, labelOffsetX, labelOffsetY } : r,
        ),
      }));
    },
    [onUpdateMindMap],
  );

  const handleRelationTransformEnd = useCallback(
    (changed: boolean) => {
      if (changed && dragSnapshotRef.current) {
        pushUndoSnapshot(dragSnapshotRef.current);
      }
      dragSnapshotRef.current = null;
    },
    [pushUndoSnapshot],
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

  // Typography callbacks
  const handleChangeFontSize = useCallback(
    (nextSize: number) => {
      setDefaultFontSize(nextSize);
      if (!selectedNodeId) return;
      commitWithUndo((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) =>
          n.id === selectedNodeId ? { ...n, fontSize: nextSize } : n,
        ),
      }));
    },
    [commitWithUndo, selectedNodeId],
  );

  const handleChangeTextColor = useCallback(
    (hex: string) => {
      setDefaultTextColor(hex);
      if (!selectedNodeId) return;
      commitWithUndo((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) =>
          n.id === selectedNodeId ? { ...n, textColor: hex } : n,
        ),
      }));
    },
    [commitWithUndo, selectedNodeId],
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
        setSelectedNodeId(null);
        setSelectedRelationId(null);
        showToast(
          archivedToDrive
            ? '已將畫作裱裝入卷，並自動歸檔原圖至個人雲端硬碟（assets/）'
            : '已將畫作裱裝入卷',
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
      onUpdateMindMap((prev) => ({
        ...prev,
        images: prev.images.map((img) =>
          img.id === id ? { ...img, x: nextX, y: nextY } : img,
        ),
      }));
    },
    [onUpdateMindMap],
  );

  const handleImageResize = useCallback(
    (id: string, nextWidth: number, nextHeight: number) => {
      onUpdateMindMap((prev) => ({
        ...prev,
        images: prev.images.map((img) =>
          img.id === id ? { ...img, width: nextWidth, height: nextHeight } : img,
        ),
      }));
    },
    [onUpdateMindMap],
  );

  const handleImageTransformEnd = useCallback(
    (changed: boolean) => {
      if (changed && dragSnapshotRef.current) {
        pushUndoSnapshot(dragSnapshotRef.current);
      }
      dragSnapshotRef.current = null;
    },
    [pushUndoSnapshot],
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
      }));
      if (selectedImageId === id) setSelectedImageId(null);
    },
    [commitWithUndo, selectedImageId],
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
      commitWithUndo(() => generated);
      setCamera(INITIAL_CAMERA);
      setSelectedNodeId(null);
      setSelectedRelationId(null);
      setSelectedImageId(null);
      setActiveTool('select');
      showToast(
        `已套用「${sourceTitle.slice(0, 14)}」：${generated.nodes.length} 節點、${generated.relations.length} 條關聯線`,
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

  // Canvas-level pointer handlers (Pan, Pinch-to-Zoom, Brush, Highlighter, Eraser)
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // Start 2-finger touch pinch-zoom if 2 pointers are active
    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      panGestureRef.current = null;
      setIsPanning(false);
      activeStrokeRef.current = null;
      setActiveStroke(null);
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

    // Drawing modes: brush / highlighter
    if (activeTool === 'brush' || activeTool === 'highlighter') {
      e.currentTarget.setPointerCapture(e.pointerId);
      const pt = clientToWorld(e.clientX, e.clientY);
      const stroke: FreehandStroke = {
        id: `stroke-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        tool: activeTool,
        color: activeTool === 'brush' ? brushColor : highlighterColor,
        size: activeTool === 'brush' ? brushSize : 24,
        points: [pt],
      };
      activeStrokeRef.current = stroke;
      setActiveStroke(stroke);
      return;
    }

    // Eraser mode
    if (activeTool === 'eraser') {
      e.currentTarget.setPointerCapture(e.pointerId);
      dragSnapshotRef.current = mindMapRef.current;
      isErasingRef.current = true;
      erasedDuringGestureRef.current = false;
      const pt = clientToWorld(e.clientX, e.clientY);
      const radius = 18 / cameraRef.current.zoom;
      setEraserPreview({ x: pt.x, y: pt.y, radius });
      eraseAtWorldPoint(pt.x, pt.y);
      return;
    }

    // Empty canvas click/drag in select or connect mode: deselect & pan
    setSelectedNodeId(null);
    setEditingNodeId(null);
    setSelectedRelationId(null);
    setEditingRelationId(null);
    setSelectedImageId(null);

    e.currentTarget.setPointerCapture(e.pointerId);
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
    if (onCursorMove) {
      const now = performance.now();
      if (now - lastCursorEmitRef.current >= CURSOR_THROTTLE_MS) {
        lastCursorEmitRef.current = now;
        const worldPt = clientToWorld(e.clientX, e.clientY);
        onCursorMove(subject.id, worldPt.x, worldPt.y);
      }
    }

    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    // Two-finger touch pinch & pan
    if (pinchStateRef.current && activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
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

    // Brush / Highlighter live stroke tracking
    if (activeStrokeRef.current) {
      const pt = clientToWorld(e.clientX, e.clientY);
      const prevPts = activeStrokeRef.current.points;
      const last = prevPts[prevPts.length - 1];
      const minStep = 2 / cameraRef.current.zoom;
      if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= minStep) {
        const nextStroke: FreehandStroke = {
          ...activeStrokeRef.current,
          points: [...prevPts, pt],
        };
        activeStrokeRef.current = nextStroke;
        setActiveStroke(nextStroke);
      }
      return;
    }

    // Eraser hover & active sweeping
    if (activeTool === 'eraser') {
      const pt = clientToWorld(e.clientX, e.clientY);
      const radius = 18 / cameraRef.current.zoom;
      setEraserPreview({ x: pt.x, y: pt.y, radius });
      if (isErasingRef.current) {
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
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchStateRef.current = null;
    }

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    // Commit drawn ink stroke
    if (activeStrokeRef.current) {
      const finished = activeStrokeRef.current;
      activeStrokeRef.current = null;
      setActiveStroke(null);
      commitWithUndo((prev) => ({
        ...prev,
        strokes: [...prev.strokes, finished],
      }));
      return;
    }

    // Commit eraser undo snapshot if strokes were removed
    if (isErasingRef.current) {
      isErasingRef.current = false;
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
    activeTool === 'brush' || activeTool === 'highlighter'
      ? 'cursor-crosshair'
      : activeTool === 'eraser'
        ? 'cursor-none'
        : activeTool === 'connect'
          ? 'cursor-crosshair'
          : isPanning
            ? 'cursor-grabbing'
            : 'cursor-grab';

  const gridSpacing = Math.max(16, Math.round(32 * camera.zoom));

  return (
    <div className="relative w-full h-full overflow-hidden select-none">
      {/* Top Floating Calligraphy Toolbar */}
      <MindMapToolbar
        subjectName={subject.name}
        groupName={group.name}
        cloud={cloud}
        members={group.members}
        activeTool={activeTool}
        selectedNode={selectedNode}
        defaultFontSize={defaultFontSize}
        defaultTextColor={defaultTextColor}
        brushColor={brushColor}
        brushSize={brushSize}
        highlighterColor={highlighterColor}
        strokeCount={mindMap.strokes.length}
        canUndo={undoStack.length > 0}
        zoom={camera.zoom}
        isExportingPdf={isExporting}
        connectStatusText={
          activeTool === 'connect'
            ? connectSourceNode
              ? `起點「${connectSourceNode.text}」— ${APP_COPY.mindMapScene.connectHintTarget}`
              : APP_COPY.mindMapScene.connectHintSource
            : null
        }
        onBackToGroup={onBackToGroup}
        onChangeTool={handleChangeTool}
        onChangeFontSize={handleChangeFontSize}
        onChangeTextColor={handleChangeTextColor}
        onChangeBrushColor={setBrushColor}
        onChangeBrushSize={setBrushSize}
        onChangeHighlighterColor={setHighlighterColor}
        onClearStrokes={handleClearStrokes}
        onOpenInsertImage={() => setIsImageModalOpen(true)}
        onExportPdf={() => void handleExportPdf()}
        onOpenPdfImport={() => setIsPdfModalOpen(true)}
        onUndo={handleUndo}
        onZoomIn={() => zoomAtPoint(camera.zoom + 0.15)}
        onZoomOut={() => zoomAtPoint(camera.zoom - 0.15)}
        onResetView={() => setCamera(INITIAL_CAMERA)}
        onCancelConnect={() => handleChangeTool('select')}
      />

      {/* Infinite Xuan-Paper Whiteboard Surface */}
      <div
        ref={canvasRef}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerUp}
        onPointerCancel={handleCanvasPointerUp}
        onPointerLeave={() => {
          if (!isErasingRef.current) setEraserPreview(null);
        }}
        style={{
          touchAction: 'none',
          backgroundImage:
            'radial-gradient(circle, rgba(142, 115, 66, 0.22) 1px, transparent 1px)',
          backgroundSize: `${gridSpacing}px ${gridSpacing}px`,
          backgroundPosition: `calc(50% + ${Math.round(camera.panX)}px) calc(50% + ${Math.round(
            camera.panY,
          )}px)`,
        }}
        className={`relative z-10 w-full h-full overflow-hidden ${canvasCursorClass}`}
      >
        {/* World Transform Origin Layer */}
        <div
          style={{
            left: '50%',
            top: '50%',
            transform: `translate3d(${camera.panX}px, ${camera.panY}px, 0) scale(${camera.zoom})`,
            transformOrigin: '0 0',
          }}
          className="absolute w-0 h-0"
        >
          {/* 1. Highlighter strokes BELOW nodes & frames */}
          <FreehandInkLayer
            strokes={mindMap.strokes}
            activeStroke={activeStroke}
            layer="highlighter"
          />

          {/* 2. Mounted Painting Canvas Image Frames */}
          {mindMap.images.map((item) => (
            <CanvasImageFrame
              key={item.id}
              item={item}
              zoom={camera.zoom}
              isSelected={selectedImageId === item.id}
              interactive={activeTool === 'select'}
              onSelect={(id) => {
                setSelectedImageId(id);
                setSelectedNodeId(null);
                setSelectedRelationId(null);
                setEditingNodeId(null);
                setEditingRelationId(null);
              }}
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

          {/* 3. Parent-Child Branch Curves & Cross-Branch Relation Curves + Labels */}
          <RelationEdgeLayer
            nodes={mindMap.nodes}
            relations={mindMap.relations}
            zoom={camera.zoom}
            selectedNodeId={selectedNodeId}
            selectedRelationId={selectedRelationId}
            editingRelationId={editingRelationId}
            interactive={activeTool === 'select' || activeTool === 'connect'}
            onSelectRelation={(id) => {
              setSelectedRelationId(id);
              setSelectedNodeId(null);
              setSelectedImageId(null);
              setEditingNodeId(null);
            }}
            onStartEditRelation={(id) => setEditingRelationId(id)}
            onUpdateRelationLabel={handleUpdateRelationLabel}
            onFinishEditRelation={() => setEditingRelationId(null)}
            onDeleteRelation={handleDeleteRelation}
            onRelationTransformStart={handleRelationTransformStart}
            onUpdateRelationControl={handleUpdateRelationControl}
            onResetRelationControl={handleResetRelationControl}
            onUpdateRelationLabelOffset={handleUpdateRelationLabelOffset}
            onRelationTransformEnd={handleRelationTransformEnd}
          />

          {/* 4. Calligraphy Mind Map Nodes with 4-Directional '+' Expansion */}
          {mindMap.nodes.map((node) => (
            <MindMapNodeCard
              key={node.id}
              node={node}
              zoom={camera.zoom}
              isSelected={selectedNodeId === node.id}
              isEditing={editingNodeId === node.id}
              isConnectMode={activeTool === 'connect'}
              isConnectSource={connectSourceId === node.id}
              isDragging={draggingNodeId === node.id}
              activeTool={activeTool}
              onSelect={handleSelectNode}
              onStartEdit={(id) => {
                setSelectedNodeId(id);
                setEditingNodeId(id);
              }}
              onCommitText={handleCommitNodeText}
              onCancelEdit={() => setEditingNodeId(null)}
              onAddBranch={handleAddBranch}
              onDeleteNode={handleDeleteNode}
              onDragStart={handleNodeDragStart}
              onDragMove={handleNodeDragMove}
              onDragEnd={handleNodeDragEnd}
              onCanvasPanStart={handleDelegatedPanStart}
              onCanvasPanMove={handleDelegatedPanMove}
              onCanvasPanEnd={handleDelegatedPanEnd}
              onConnectClick={handleConnectClick}
            />
          ))}

          {/* 5. Brush ink annotations ABOVE nodes + Eraser ring */}
          <FreehandInkLayer
            strokes={mindMap.strokes}
            activeStroke={activeStroke}
            layer="brush"
            eraserPreview={activeTool === 'eraser' ? eraserPreview : null}
          />

          {/* 6. Real Multiplayer Remote Peer Cursors (WebSocket / Supabase Realtime) */}
          {subjectRemoteCursors.map((cursor) => {
            const accent = getCursorAccentClasses(cursor.accentToken);
            return (
              <div
                key={cursor.userId}
                aria-hidden="true"
                style={{
                  transform: `translate3d(${cursor.x.toFixed(1)}px, ${cursor.y.toFixed(1)}px, 0)`,
                }}
                className="pointer-events-none absolute left-0 top-0 z-[38] flex items-start gap-1 transition-transform duration-100 ease-out will-change-transform"
              >
                <MousePointer2 className={`w-4 h-4 drop-shadow-sm -rotate-12 ${accent.icon}`} />
                <span
                  className={`mt-2.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-kaiti text-xs tracking-wide shadow-xuan-whisper whitespace-nowrap ${accent.pill}`}
                >
                  <span className="inline-flex items-center justify-center w-4 h-4 rounded-[2px] bg-xuan-elevated/20 text-[10px] font-semibold">
                    {cursor.sealChar}
                  </span>
                  <span>{cursor.name}</span>
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Subtle Bottom-Left Interaction Guide on Desktop */}
      <div
        style={{ bottom: 'calc(0.875rem + env(safe-area-inset-bottom, 0px))' }}
        className="pointer-events-none fixed left-4 z-20 hidden lg:flex items-center gap-2 px-3 py-1.5 rounded-full bg-xuan-elevated/85 dark:bg-night-slate/85 backdrop-blur-sm border border-bamboo-deep/15 dark:border-bamboo-mid/20 text-[11px] text-ink-wash dark:text-ink-mist shadow-xuan-whisper"
      >
        <span>懸停節點點擊「＋」即刻展枝</span>
        <span aria-hidden="true">·</span>
        <span>單擊選取拖曳 / 雙擊編輯正楷</span>
        <span aria-hidden="true">·</span>
        <span>拖曳平移畫布 / Ctrl+滾輪縮放</span>
      </div>

      {/* Subtle Bottom-Right Node/Relation Counter Pill */}
      <div
        style={{ bottom: 'calc(0.875rem + env(safe-area-inset-bottom, 0px))' }}
        className="pointer-events-none fixed right-4 z-20 flex items-center gap-2 px-3 py-1.5 rounded-full bg-xuan-elevated/85 dark:bg-night-slate/85 backdrop-blur-sm border border-bamboo-deep/15 dark:border-bamboo-mid/20 text-[11px] font-mono tabular-nums text-ink-wash dark:text-ink-mist shadow-xuan-whisper"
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
            <span>{mindMap.images.length} 畫框</span>
          </>
        )}
      </div>

      {/* Floating Xuan Toast Notification */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            key="mindmap-toast"
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, transform: 'translate3d(-50%, 12px, 0) scale(0.96)' }}
            animate={{ opacity: 1, transform: 'translate3d(-50%, 0, 0) scale(1)' }}
            exit={{ opacity: 0, transform: 'translate3d(-50%, 8px, 0) scale(0.96)' }}
            transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
            style={{ bottom: 'calc(1.25rem + env(safe-area-inset-bottom, 0px))' }}
            className="fixed left-1/2 z-50 flex items-center gap-2 px-4 py-2.5 rounded-full bg-ink-deep/95 dark:bg-xuan-elevated/95 text-xuan-elevated dark:text-ink-deep shadow-xuan-float text-sm font-kaiti tracking-wide max-w-[90vw]"
          >
            <CheckCircle2 className="w-4 h-4 text-gold-radiant shrink-0" />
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
    </div>
  );
};

export default SubjectMindMapPage;
