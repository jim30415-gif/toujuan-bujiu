import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  Check,
  Copy,
  LocateFixed,
  Minus,
  Move,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { CreateSubjectModal } from '../components/CreateSubjectModal';
import { FlyingSkiffsLayer } from '../components/FlyingSkiffsLayer';
import { InkBrushFab } from '../components/InkBrushFab';
import { InkIslandArtwork } from '../components/InkIslandArtwork';
import { APP_COPY, ISLAND_VARIANTS, MAX_SUBJECT_ISLANDS } from '../data/mockData';
import type {
  CloudSyncState,
  CollaboratorPresence,
  StudyGroup,
  SubjectIsland,
} from '../types';

export interface GroupIslandsPageProps {
  readonly group: StudyGroup;
  readonly cloud: CloudSyncState;
  readonly onBackToLanding: () => void;
  readonly onAddSubject: (
    groupId: string,
    name: string,
    preferredVariant?: number,
  ) => SubjectIsland | null;
  readonly onUpdateIslandLayout?: (
    groupId: string,
    subjectId: string,
    patch: {
      readonly position?: { readonly x: number; readonly y: number };
      readonly scale?: number;
    },
  ) => void;
  readonly onResetIslandsLayout?: (groupId: string) => void;
  readonly onEnterSubject: (
    subject: SubjectIsland,
    clientX: number,
    clientY: number,
  ) => void;
}

interface SkyCamera {
  readonly zoom: number;
  readonly panX: number;
  readonly panY: number;
}

const INITIAL_SKY_CAMERA: SkyCamera = { zoom: 1, panX: 0, panY: 0 };
const SKY_MIN_ZOOM = 0.55;
const SKY_MAX_ZOOM = 2.2;
const ISLAND_MIN_SCALE = 0.65;
const ISLAND_MAX_SCALE = 1.85;

function clampSkyZoom(val: number): number {
  return Math.max(SKY_MIN_ZOOM, Math.min(SKY_MAX_ZOOM, Number(val.toFixed(3))));
}

function clampIslandScale(val: number): number {
  return Math.max(ISLAND_MIN_SCALE, Math.min(ISLAND_MAX_SCALE, Number(val.toFixed(2))));
}

const ACCENT_SEAL_CLASSES: Record<CollaboratorPresence['accentToken'], string> = {
  cinnabar: 'bg-cinnabar/15 text-cinnabar border-cinnabar/45 dark:bg-cinnabar/25 dark:text-cinnabar-soft',
  'mineral-cyan':
    'bg-mineral-cyan/15 text-mineral-cyan border-mineral-cyan/45 dark:bg-mineral-cyan/25 dark:text-mineral-cyan-soft',
  'pine-jade':
    'bg-pine-jade/15 text-pine-jade border-pine-jade/45 dark:bg-pine-jade/25 dark:text-highlight-celadon',
  'gold-radiant':
    'bg-ochre-warm/15 text-ochre-warm border-ochre-warm/45 dark:bg-ochre-warm/25 dark:text-bamboo-light',
};

function getBaseIslandWidthPx(totalCount: number, viewportWidth: number): number {
  if (viewportWidth < 640) {
    if (totalCount <= 5) return 138;
    if (totalCount <= 10) return 120;
    return 106;
  }
  if (viewportWidth < 1024) {
    if (totalCount <= 5) return 206;
    if (totalCount <= 10) return 178;
    return 154;
  }
  if (totalCount <= 5) return 236;
  if (totalCount <= 10) return 202;
  return 174;
}

export const GroupIslandsPage: React.FC<GroupIslandsPageProps> = ({
  group,
  cloud,
  onBackToLanding,
  onAddSubject,
  onUpdateIslandLayout,
  onResetIslandsLayout,
  onEnterSubject,
}) => {
  const uid = useId().replace(/:/g, '');
  const reduceMotion = useReducedMotion();
  const [modalOpen, setModalOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [armedSubjectId, setArmedSubjectId] = useState<string | null>(null);
  const [enteringSubjectId, setEnteringSubjectId] = useState<string | null>(null);
  const [newlyCreatedId, setNewlyCreatedId] = useState<string | null>(null);
  const [limitNoticeVisible, setLimitNoticeVisible] = useState(false);

  // Sky viewport camera (zoom in/out + pan to inspect islands up close or overview)
  const [camera, setCamera] = useState<SkyCamera>(INITIAL_SKY_CAMERA);
  const [isPanningSky, setIsPanningSky] = useState(false);
  // Layout arrangement mode (drag island positions + scale individual islands)
  const [isLayoutEditMode, setIsLayoutEditMode] = useState(false);
  const [editingIslandId, setEditingIslandId] = useState<string | null>(null);
  const [activeDragIslandId, setActiveDragIslandId] = useState<string | null>(null);
  const [activeResizeIslandId, setActiveResizeIslandId] = useState<string | null>(null);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280,
  );

  const skyViewportRef = useRef<HTMLDivElement | null>(null);
  const skyStageRef = useRef<HTMLDivElement | null>(null);
  const cameraRef = useRef<SkyCamera>(camera);
  cameraRef.current = camera;

  const lastPointerTypeRef = useRef<string>('mouse');
  const copyTimerRef = useRef<number | null>(null);
  const limitTimerRef = useRef<number | null>(null);
  const createdTimerRef = useRef<number | null>(null);
  const enterResetTimerRef = useRef<number | null>(null);

  const skyPanRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    originPanX: number;
    originPanY: number;
  } | null>(null);

  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStateRef = useRef<{
    startDist: number;
    startZoom: number;
    startPanX: number;
    startPanY: number;
    startMidX: number;
    startMidY: number;
  } | null>(null);

  const islandDragRef = useRef<{
    subjectId: string;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
    stageWidth: number;
    stageHeight: number;
    moved: boolean;
  } | null>(null);

  const islandResizeRef = useRef<{
    subjectId: string;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    originScale: number;
    baseWidthPx: number;
  } | null>(null);

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      if (limitTimerRef.current !== null) window.clearTimeout(limitTimerRef.current);
      if (createdTimerRef.current !== null) window.clearTimeout(createdTimerRef.current);
      if (enterResetTimerRef.current !== null) window.clearTimeout(enterResetTimerRef.current);
    };
  }, []);

  // Reset transient states when switching study groups
  useEffect(() => {
    setArmedSubjectId(null);
    setEnteringSubjectId(null);
    setNewlyCreatedId(null);
    setCamera(INITIAL_SKY_CAMERA);
    setIsLayoutEditMode(false);
    setEditingIslandId(null);
  }, [group.id]);

  // Smooth zoom around viewport center or cursor point
  const zoomSkyAtPoint = useCallback((nextZoomRaw: number, clientX?: number, clientY?: number) => {
    const rect = skyViewportRef.current?.getBoundingClientRect();
    setCamera((prev) => {
      const nextZoom = clampSkyZoom(nextZoomRaw);
      if (nextZoom === prev.zoom) return prev;
      if (!rect || clientX === undefined || clientY === undefined) {
        const ratio = nextZoom / prev.zoom;
        return {
          zoom: nextZoom,
          panX: prev.panX * ratio,
          panY: prev.panY * ratio,
        };
      }
      const cx = clientX - rect.left - rect.width / 2;
      const cy = clientY - rect.top - rect.height / 2;
      const wx = (cx - prev.panX) / prev.zoom;
      const wy = (cy - prev.panY) / prev.zoom;
      return {
        zoom: nextZoom,
        panX: cx - wx * nextZoom,
        panY: cy - wy * nextZoom,
      };
    });
  }, []);

  // Non-passive wheel listener on the open sky stage for effortless zoom in/out
  useEffect(() => {
    const el = skyViewportRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = Math.exp(-e.deltaY * 0.002);
      zoomSkyAtPoint(cameraRef.current.zoom * factor, e.clientX, e.clientY);
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [zoomSkyAtPoint, group.subjects.length]);

  // Escape exits layout edit mode cleanly
  useEffect(() => {
    if (!isLayoutEditMode) return undefined;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsLayoutEditMode(false);
        setEditingIslandId(null);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isLayoutEditMode]);

  const handleCopyCode = useCallback(async () => {
    if (!group.code) return;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(group.code);
      } else {
        const helper = document.createElement('textarea');
        helper.value = group.code;
        helper.setAttribute('readonly', '');
        helper.style.position = 'fixed';
        helper.style.opacity = '0';
        document.body.appendChild(helper);
        helper.select();
        document.execCommand('copy');
        document.body.removeChild(helper);
      }
      setCopiedCode(true);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      setCopiedCode(true);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopiedCode(false), 2000);
    }
  }, [group.code]);

  const handleOpenCreate = useCallback(() => {
    if (group.subjects.length >= MAX_SUBJECT_ISLANDS) {
      setLimitNoticeVisible(true);
      if (limitTimerRef.current !== null) window.clearTimeout(limitTimerRef.current);
      limitTimerRef.current = window.setTimeout(() => setLimitNoticeVisible(false), 3200);
      return;
    }
    setArmedSubjectId(null);
    setModalOpen(true);
  }, [group.subjects.length]);

  const handleCreateSubject = useCallback(
    (name: string, preferredVariant?: number) => {
      const created = onAddSubject(group.id, name, preferredVariant);
      if (created) {
        setNewlyCreatedId(created.id);
        if (createdTimerRef.current !== null) window.clearTimeout(createdTimerRef.current);
        createdTimerRef.current = window.setTimeout(() => {
          setNewlyCreatedId((prev) => (prev === created.id ? null : prev));
        }, 1800);
      }
    },
    [group.id, onAddSubject],
  );

  const handleIslandClick = useCallback(
    (subject: SubjectIsland, event: React.MouseEvent<HTMLButtonElement>) => {
      event.stopPropagation();
      if (isLayoutEditMode) {
        setEditingIslandId(subject.id);
        return;
      }

      const pointerType = lastPointerTypeRef.current;

      // Touch devices: first tap elevates/zooms; second tap soars through mountain clouds
      if (pointerType === 'touch' && armedSubjectId !== subject.id) {
        setArmedSubjectId(subject.id);
        return;
      }

      // Lock cloud-piercing flight straight into the misty mountain heart of the clicked island
      const rect = event.currentTarget.getBoundingClientRect();
      const originX = rect.left + rect.width / 2;
      const originY = rect.top + rect.height * 0.44;

      setArmedSubjectId(subject.id);
      setEnteringSubjectId(subject.id);
      onEnterSubject(subject, originX, originY);

      if (enterResetTimerRef.current !== null) window.clearTimeout(enterResetTimerRef.current);
      enterResetTimerRef.current = window.setTimeout(() => {
        setEnteringSubjectId(null);
      }, 1580);
    },
    [armedSubjectId, isLayoutEditMode, onEnterSubject],
  );

  // Sky viewport pointer handlers (Pan + 2-finger touch pinch-to-zoom)
  const handleSkyPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      skyPanRef.current = null;
      setIsPanningSky(false);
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
    const targetEl = e.target as HTMLElement | null;
    if (targetEl?.closest('[data-island-card="true"], [data-sky-control="true"]')) return;

    setArmedSubjectId(null);
    setEditingIslandId(null);
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsPanningSky(true);
    skyPanRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originPanX: cameraRef.current.panX,
      originPanY: cameraRef.current.panY,
    };
  }, []);

  const handleSkyPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (pinchStateRef.current && activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const pinch = pinchStateRef.current;
      const nextZoom = clampSkyZoom(pinch.startZoom * (dist / pinch.startDist));
      const rect = skyViewportRef.current?.getBoundingClientRect();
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

    const pan = skyPanRef.current;
    if (pan && pan.pointerId === e.pointerId) {
      setCamera((prev) => ({
        ...prev,
        panX: pan.originPanX + (e.clientX - pan.startClientX),
        panY: pan.originPanY + (e.clientY - pan.startClientY),
      }));
    }
  }, []);

  const handleSkyPointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchStateRef.current = null;
    }
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (skyPanRef.current?.pointerId === e.pointerId) {
      skyPanRef.current = null;
      setIsPanningSky(false);
    }
  }, []);

  // Layout Edit Mode: Drag island freely across the archipelago
  const handleIslandDragPointerDown = useCallback(
    (subject: SubjectIsland, e: React.PointerEvent<HTMLDivElement>) => {
      lastPointerTypeRef.current = e.pointerType || 'mouse';
      if (!isLayoutEditMode || !onUpdateIslandLayout) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const targetEl = e.target as HTMLElement | null;
      if (targetEl?.closest('[data-island-resize="true"]')) return;

      e.stopPropagation();
      setEditingIslandId(subject.id);
      const stageRect = skyStageRef.current?.getBoundingClientRect();
      const safeZoom = Math.max(0.3, cameraRef.current.zoom);
      const unscaledW = stageRect ? stageRect.width / safeZoom : window.innerWidth;
      const unscaledH = stageRect ? stageRect.height / safeZoom : window.innerHeight;

      e.currentTarget.setPointerCapture(e.pointerId);
      islandDragRef.current = {
        subjectId: subject.id,
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        originX: subject.position.x,
        originY: subject.position.y,
        stageWidth: Math.max(240, unscaledW),
        stageHeight: Math.max(240, unscaledH),
        moved: false,
      };
    },
    [isLayoutEditMode, onUpdateIslandLayout],
  );

  const handleIslandDragPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const drag = islandDragRef.current;
      if (!drag || drag.pointerId !== e.pointerId || !onUpdateIslandLayout) return;
      e.stopPropagation();

      const dxScreen = e.clientX - drag.startClientX;
      const dyScreen = e.clientY - drag.startClientY;
      if (!drag.moved && Math.hypot(dxScreen, dyScreen) > 3) {
        drag.moved = true;
        setActiveDragIslandId(drag.subjectId);
      }

      if (drag.moved) {
        const safeZoom = Math.max(0.3, cameraRef.current.zoom);
        const dxPct = (dxScreen / safeZoom / drag.stageWidth) * 100;
        const dyPct = (dyScreen / safeZoom / drag.stageHeight) * 100;
        const nextX = Math.max(6, Math.min(94, drag.originX + dxPct));
        const nextY = Math.max(12, Math.min(88, drag.originY + dyPct));
        onUpdateIslandLayout(group.id, drag.subjectId, {
          position: { x: nextX, y: nextY },
        });
      }
    },
    [group.id, onUpdateIslandLayout],
  );

  const handleIslandDragPointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const drag = islandDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();
    islandDragRef.current = null;
    setActiveDragIslandId(null);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  }, []);

  // Layout Edit Mode: Corner drag resize grip for individual island scale
  const handleIslandResizePointerDown = useCallback(
    (subject: SubjectIsland, baseWidthPx: number, e: React.PointerEvent<HTMLButtonElement>) => {
      if (!isLayoutEditMode || !onUpdateIslandLayout) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.stopPropagation();
      e.preventDefault();
      setEditingIslandId(subject.id);
      setActiveResizeIslandId(subject.id);
      e.currentTarget.setPointerCapture(e.pointerId);
      islandResizeRef.current = {
        subjectId: subject.id,
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        originScale: subject.scale ?? 1,
        baseWidthPx,
      };
    },
    [isLayoutEditMode, onUpdateIslandLayout],
  );

  const handleIslandResizePointerMove = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      const res = islandResizeRef.current;
      if (!res || res.pointerId !== e.pointerId || !onUpdateIslandLayout) return;
      e.stopPropagation();
      const safeZoom = Math.max(0.3, cameraRef.current.zoom);
      const dx = (e.clientX - res.startClientX) / safeZoom;
      const dy = (e.clientY - res.startClientY) / safeZoom;
      const diagDelta = (dx + dy) * 0.72;
      const nextScale = clampIslandScale(res.originScale + diagDelta / Math.max(120, res.baseWidthPx));
      onUpdateIslandLayout(group.id, res.subjectId, { scale: nextScale });
    },
    [group.id, onUpdateIslandLayout],
  );

  const handleIslandResizePointerUp = useCallback((e: React.PointerEvent<HTMLButtonElement>) => {
    const res = islandResizeRef.current;
    if (!res || res.pointerId !== e.pointerId) return;
    e.stopPropagation();
    islandResizeRef.current = null;
    setActiveResizeIslandId(null);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  }, []);

  const handleStepIslandScale = useCallback(
    (subject: SubjectIsland, delta: number) => {
      if (!onUpdateIslandLayout) return;
      const nextScale = clampIslandScale((subject.scale ?? 1) + delta);
      setEditingIslandId(subject.id);
      onUpdateIslandLayout(group.id, subject.id, { scale: nextScale });
    },
    [group.id, onUpdateIslandLayout],
  );

  const subjectCount = group.subjects.length;
  const baseIslandWidth = getBaseIslandWidthPx(subjectCount, viewportWidth);
  const isCustomCamera =
    Math.abs(camera.zoom - 1) > 0.01 || Math.abs(camera.panX) > 2 || Math.abs(camera.panY) > 2;

  const renderIslandNode = (subject: SubjectIsland, index: number) => {
    const isArmed = armedSubjectId === subject.id;
    const isEntering = enteringSubjectId === subject.id;
    const isNewlyAdded = newlyCreatedId === subject.id;
    const isBeingEdited = editingIslandId === subject.id;
    const isBeingDragged = activeDragIslandId === subject.id;
    const isBeingResized = activeResizeIslandId === subject.id;
    const islandScale = clampIslandScale(subject.scale ?? 1);
    const computedWidthPx = Math.round(baseIslandWidth * islandScale);
    const nodeCount = subject.mindMap.nodes.length;
    const variantMeta = ISLAND_VARIANTS[subject.variantIndex % ISLAND_VARIANTS.length];
    const floatDelay = `${-((index * 1.13) % 5.6).toFixed(2)}s`;
    const floatDuration = `${(5.2 + (index % 4) * 0.45).toFixed(2)}s`;

    return (
      /* Layer 1: Staggered entrance animation ONLY */
      <motion.div
        key={subject.id}
        data-island-card="true"
        data-island-id={subject.id}
        style={{ width: `${computedWidthPx}px` }}
        onPointerDown={(e) => handleIslandDragPointerDown(subject, e)}
        onPointerMove={handleIslandDragPointerMove}
        onPointerUp={handleIslandDragPointerUp}
        onPointerCancel={handleIslandDragPointerUp}
        initial={{
          opacity: 0,
          transform: reduceMotion ? 'translate3d(0, 0, 0) scale(1)' : 'translate3d(0, 34px, 0) scale(0.92)',
        }}
        animate={{
          opacity: 1,
          transform: 'translate3d(0, 0, 0) scale(1)',
        }}
        transition={
          reduceMotion
            ? { duration: 0.18, ease: 'easeOut' }
            : {
                type: 'spring',
                stiffness: 125,
                damping: 19,
                delay: isNewlyAdded ? 0 : Math.min(index * 0.03, 0.24),
              }
        }
        className="relative"
      >
        {/* Layer 2: Continuous idle bobbing float (paused softly while dragging/resizing in layout mode) */}
        <div
          className={isBeingDragged || isBeingResized ? '' : 'animate-island-float'}
          style={
            isBeingDragged || isBeingResized
              ? undefined
              : {
                  animationDelay: floatDelay,
                  animationDuration: floatDuration,
                }
          }
        >
          {/* Floating Per-Island Size Controls in Layout Edit Mode */}
          {isLayoutEditMode && onUpdateIslandLayout && (
            <div
              data-island-resize="true"
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute -top-8 left-1/2 -translate-x-1/2 z-30 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-xuan-elevated/95 dark:bg-night-slate/95 border border-mineral-cyan/45 shadow-xuan-float backdrop-blur-sm"
            >
              <button
                type="button"
                disabled={islandScale <= ISLAND_MIN_SCALE + 0.01}
                onClick={(e) => {
                  e.stopPropagation();
                  handleStepIslandScale(subject, -0.15);
                }}
                aria-label={`縮小「${subject.name}」空島`}
                title="縮小此島"
                className="w-6 h-6 rounded-full inline-flex items-center justify-center text-ink-deep dark:text-ink-paper-light hover:bg-xuan-warm dark:hover:bg-night-elevated disabled:opacity-35 transition-colors duration-150"
              >
                <Minus className="w-3 h-3 stroke-[2.2]" />
              </button>
              <span className="px-1 text-[11px] font-mono tabular-nums text-mineral-cyan dark:text-mineral-cyan-soft min-w-[36px] text-center">
                {Math.round(islandScale * 100)}%
              </span>
              <button
                type="button"
                disabled={islandScale >= ISLAND_MAX_SCALE - 0.01}
                onClick={(e) => {
                  e.stopPropagation();
                  handleStepIslandScale(subject, 0.15);
                }}
                aria-label={`放大「${subject.name}」空島`}
                title="放大此島"
                className="w-6 h-6 rounded-full inline-flex items-center justify-center text-ink-deep dark:text-ink-paper-light hover:bg-xuan-warm dark:hover:bg-night-elevated disabled:opacity-35 transition-colors duration-150"
              >
                <Plus className="w-3 h-3 stroke-[2.2]" />
              </button>
            </div>
          )}

          {/* Layer 3: Interactive Island Button (Enter mind-map normally; Drag & Resize in Layout Edit Mode) */}
          <button
            type="button"
            style={isLayoutEditMode ? { touchAction: 'none' } : undefined}
            onPointerDown={(e) => {
              lastPointerTypeRef.current = e.pointerType || 'mouse';
            }}
            onClick={(e) => handleIslandClick(subject, e)}
            aria-label={
              isLayoutEditMode
                ? `調整空島「${subject.name}」位置與大小（目前 ${Math.round(islandScale * 100)}%）`
                : `進入科目「${subject.name}」（${nodeCount} ${APP_COPY.islandScene.nodesUnit}）`
            }
            className={[
              'group relative w-full flex flex-col items-center text-center select-none',
              'rounded-island px-1.5 pt-1 pb-2',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mineral-cyan/75 focus-visible:ring-offset-2 focus-visible:ring-offset-xuan-paper dark:focus-visible:ring-offset-night-ink',
              isLayoutEditMode
                ? isBeingDragged
                  ? 'cursor-grabbing ring-2 ring-mineral-cyan bg-mineral-cyan/5 dark:bg-mineral-cyan/10'
                  : isBeingEdited || isBeingResized
                    ? 'cursor-grab ring-2 ring-dashed ring-mineral-cyan/80 bg-mineral-cyan/5 dark:bg-mineral-cyan/10'
                    : 'cursor-grab border border-dashed border-mineral-cyan/50 hover:border-mineral-cyan hover:bg-mineral-cyan/5'
                : 'cursor-pointer island-hover-zoom',
              !isLayoutEditMode && (isArmed || isEntering)
                ? 'motion-safe:scale-[1.08] motion-safe:-translate-y-1.5 drop-shadow-[0_20px_28px_rgba(30,29,27,0.18)]'
                : '',
            ].join(' ')}
          >
            {/* Hand-Painted Image-1 Style Shuimo Floating Island Artwork */}
            <div className="relative w-full">
              <InkIslandArtwork
                variantIndex={subject.variantIndex}
                highlighted={isArmed || isEntering || isNewlyAdded || isBeingEdited}
              />
            </div>

            {/* Subject Regular Script Title + Carved Cinnabar Dot (pure Shuimo ink, ZERO gold) */}
            <div className="-mt-2 relative z-10 flex flex-col items-center max-w-full">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-xuan-paper/95 dark:bg-night-ink/90 border border-ink-wash/15 dark:border-ink-mist/25">
                {isLayoutEditMode ? (
                  <Move className="w-3 h-3 text-mineral-cyan dark:text-mineral-cyan-soft shrink-0" />
                ) : (
                  <span
                    aria-hidden="true"
                    className={[
                      'w-1.5 h-1.5 rounded-full shrink-0 transition-colors duration-150',
                      isEntering || isArmed
                        ? 'bg-mineral-cyan dark:bg-mineral-cyan-soft'
                        : 'bg-cinnabar/85 group-hover:bg-mineral-cyan dark:group-hover:bg-mineral-cyan-soft',
                    ].join(' ')}
                  />
                )}
                <span
                  className={[
                    'font-kaiti font-medium tracking-wider leading-snug truncate max-w-[144px] sm:max-w-[184px] text-sm sm:text-base md:text-[17px] transition-colors duration-150',
                    isEntering || isArmed || isBeingEdited
                      ? 'text-mineral-cyan dark:text-ink-paper-light'
                      : 'text-ink-deep dark:text-ink-paper-light group-hover:text-mineral-cyan dark:group-hover:text-ink-paper-light',
                  ].join(' ')}
                >
                  {subject.name}
                </span>
              </div>

              {/* Subtle node count & touch-armed enter cue (hidden during layout edit for clean preview) */}
              {!isLayoutEditMode && (
                <div
                  className={[
                    'mt-1 flex items-center gap-1.5 text-[11px] font-sans transition-opacity duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]',
                    isArmed || isEntering
                      ? 'opacity-100'
                      : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100',
                  ].join(' ')}
                >
                  <span className="px-2 py-0.5 rounded-full bg-xuan-elevated/90 dark:bg-night-slate/90 border border-ink-wash/15 dark:border-ink-mist/25 text-ink-wash dark:text-ink-paper-light/80 font-mono tabular-nums shadow-xuan-whisper">
                    {nodeCount} {APP_COPY.islandScene.nodesUnit}
                  </span>
                  {isArmed && !isEntering && (
                    <span className="px-2 py-0.5 rounded-full bg-mineral-cyan/15 border border-mineral-cyan/45 text-mineral-cyan dark:text-mineral-cyan-soft font-kaiti">
                      穿雲入界
                    </span>
                  )}
                </div>
              )}

              {variantMeta && (
                <span className="sr-only">
                  {variantMeta.poemName}（{variantMeta.motif}）
                </span>
              )}
            </div>
          </button>

          {/* Bottom-Right Corner Drag Resize Handle in Layout Edit Mode */}
          {isLayoutEditMode && onUpdateIslandLayout && (
            <button
              type="button"
              data-island-resize="true"
              style={{ touchAction: 'none' }}
              onPointerDown={(e) => handleIslandResizePointerDown(subject, baseIslandWidth, e)}
              onPointerMove={handleIslandResizePointerMove}
              onPointerUp={handleIslandResizePointerUp}
              onPointerCancel={handleIslandResizePointerUp}
              aria-label={`拖曳縮放「${subject.name}」空島大小`}
              title="拖曳調整空島大小"
              className="absolute -bottom-2 -right-2 z-30 w-7 h-7 flex items-center justify-center cursor-nwse-resize"
            >
              <span
                className={`w-6 h-6 rounded-full border shadow-xuan-float flex items-center justify-center transition-colors duration-150 ${
                  isBeingResized
                    ? 'bg-mineral-cyan border-mineral-cyan text-xuan-elevated'
                    : 'bg-xuan-elevated/95 dark:bg-night-slate/95 border-mineral-cyan/60 text-mineral-cyan dark:text-mineral-cyan-soft hover:bg-mineral-cyan hover:text-xuan-elevated'
                }`}
              >
                <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className="w-3 h-3">
                  <path
                    d="M3.5 7.5V3.5H7.5M12.5 8.5V12.5H8.5M3.8 3.8L12.2 12.2"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
            </button>
          )}
        </div>
      </motion.div>
    );
  };

  return (
    <div
      onClick={() => {
        if (armedSubjectId !== null) setArmedSubjectId(null);
      }}
      className="relative w-full h-full min-h-[100dvh] flex flex-col overflow-hidden text-ink-deep dark:text-ink-paper-light"
    >
      {/* Distant Shuimo Ink-Wash Horizon Mountain Silhouettes & Ambient Cloud Mist */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 bottom-0 h-[38dvh] min-h-[210px] z-0 overflow-hidden"
      >
        <svg
          viewBox="0 0 1440 340"
          preserveAspectRatio="none"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-full h-full"
        >
          <defs>
            <linearGradient id={`${uid}-far-mt`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" style={{ stopColor: 'var(--ink-mist)' }} stopOpacity="0.16" />
              <stop offset="72%" style={{ stopColor: 'var(--ink-mist)' }} stopOpacity="0.06" />
              <stop offset="100%" style={{ stopColor: 'var(--xuan-paper)' }} stopOpacity="0" />
            </linearGradient>
            <linearGradient id={`${uid}-mid-mt`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" style={{ stopColor: 'var(--mineral-cyan)' }} stopOpacity="0.13" />
              <stop offset="68%" style={{ stopColor: 'var(--ink-wash)' }} stopOpacity="0.07" />
              <stop offset="100%" style={{ stopColor: 'var(--xuan-paper)' }} stopOpacity="0" />
            </linearGradient>
            <linearGradient id={`${uid}-near-mt`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" style={{ stopColor: 'var(--ink-wash)' }} stopOpacity="0.16" />
              <stop offset="75%" style={{ stopColor: 'var(--ink-mist)' }} stopOpacity="0.06" />
              <stop offset="100%" style={{ stopColor: 'var(--xuan-paper)' }} stopOpacity="0" />
            </linearGradient>
          </defs>

          <path
            d="M0 245 Q130 145 265 190 T545 140 T830 185 T1120 130 T1440 198 L1440 340 L0 340 Z"
            fill={`url(#${uid}-far-mt)`}
          />
          <path
            d="M0 278 Q180 188 355 232 T710 176 T1045 224 T1320 168 L1440 218 L1440 340 L0 340 Z"
            fill={`url(#${uid}-mid-mt)`}
          />
          <path
            d="M0 302 Q220 236 450 272 T920 244 T1290 276 L1440 256 L1440 340 L0 340 Z"
            fill={`url(#${uid}-near-mt)`}
          />
        </svg>

        <div
          className="absolute inset-x-0 bottom-8 h-20 opacity-45"
          style={{
            background:
              'radial-gradient(ellipse 46% 65% at 24% 60%, var(--xuan-elevated), transparent 72%), radial-gradient(ellipse 42% 60% at 78% 55%, var(--xuan-elevated), transparent 70%)',
          }}
        />
      </div>

      {/* Minimal, Refined Top Navigation Cluster & Study-Buddy Presence Bar */}
      <header
        className="relative z-20 shrink-0 px-4 sm:px-6 pb-2 flex flex-wrap items-center justify-between gap-2.5"
        style={{
          paddingTop: 'max(0.875rem, env(safe-area-inset-top, 0px))',
        }}
      >
        {/* Top-Left Navigation Pill: Back, Seal, Group Name, One-Click Copy Code */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="inline-flex items-center gap-2 sm:gap-2.5 max-w-full px-2 py-1.5 rounded-2xl bg-xuan-elevated/90 dark:bg-night-slate/90 backdrop-blur-md border border-bamboo-deep/20 dark:border-bamboo-mid/20 shadow-xuan-whisper"
        >
          <button
            type="button"
            onClick={onBackToLanding}
            aria-label={APP_COPY.islandScene.backToScroll}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[40px] rounded-xl text-sm font-sans text-ink-wash hover:text-ink-deep dark:text-ink-paper-light/80 dark:hover:text-ink-paper-light hover:bg-xuan-warm/80 dark:hover:bg-night-elevated transition-[background-color,color,transform] duration-150 tactile-press shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="sm:hidden">返案</span>
            <span className="hidden sm:inline">{APP_COPY.islandScene.backToScroll}</span>
          </button>

          <span
            aria-hidden="true"
            className="w-px h-5 bg-bamboo-deep/20 dark:bg-bamboo-mid/20 shrink-0"
          />

          {group.sealText && (
            <span
              aria-hidden="true"
              className="w-7 h-7 rounded-[4px] border border-cinnabar/70 bg-cinnabar/10 text-cinnabar dark:text-cinnabar-soft font-kaiti text-sm leading-none flex items-center justify-center shrink-0"
            >
              {group.sealText}
            </span>
          )}

          <h1 className="font-kaiti text-base sm:text-lg font-medium tracking-wider text-ink-deep dark:text-ink-paper-light truncate max-w-[132px] sm:max-w-[240px]">
            {group.name}
          </h1>

          {group.code && (
            <button
              type="button"
              onClick={handleCopyCode}
              title={APP_COPY.islandScene.copyCode}
              aria-label={`${APP_COPY.islandScene.copyCode} ${group.code}`}
              className={[
                'inline-flex items-center gap-1.5 px-2.5 py-1 min-h-[34px] rounded-xl border text-xs font-mono tabular-nums tracking-wider transition-[background-color,border-color,color,transform] duration-150 tactile-press shrink-0',
                copiedCode
                  ? 'bg-pine-jade/15 border-pine-jade/50 text-pine-jade dark:text-highlight-celadon'
                  : 'bg-xuan-paper/90 dark:bg-night-ink/80 border-bamboo-deep/20 dark:border-bamboo-mid/20 text-ink-wash dark:text-ink-paper-light/80 hover:border-mineral-cyan/60 hover:text-ink-deep dark:hover:text-ink-paper-light',
              ].join(' ')}
            >
              {copiedCode ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span className="font-sans tracking-normal">
                    {APP_COPY.islandScene.copiedCode}
                  </span>
                </>
              ) : (
                <>
                  <span>{group.code}</span>
                  <Copy className="w-3 h-3 opacity-70" />
                </>
              )}
            </button>
          )}
        </div>

        {/* Online Study-Buddies Presence Pill & Capacity Indicator */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="inline-flex items-center gap-2.5 px-3 py-1.5 min-h-[42px] rounded-2xl bg-xuan-elevated/90 dark:bg-night-slate/90 backdrop-blur-md border border-bamboo-deep/20 dark:border-bamboo-mid/20 shadow-xuan-whisper"
        >
          <div className="flex items-center -space-x-1.5" aria-label="線上共讀書友">
            {group.members.slice(0, 4).map((member) => (
              <span
                key={member.id}
                title={member.name}
                className={[
                  'w-7 h-7 rounded-full border font-kaiti text-xs flex items-center justify-center shadow-xuan-whisper ring-2 ring-xuan-elevated dark:ring-night-slate',
                  ACCENT_SEAL_CLASSES[member.accentToken],
                ].join(' ')}
              >
                {member.sealChar}
              </span>
            ))}
          </div>

          <div className="flex items-center gap-1.5 text-xs font-sans text-ink-wash dark:text-ink-paper-light/80">
            <span
              aria-hidden="true"
              className={[
                'w-2 h-2 rounded-full',
                cloud.connected ? 'bg-mineral-cyan dark:bg-mineral-cyan-soft' : 'bg-ink-mist',
              ].join(' ')}
            />
            <span className="tabular-nums">
              {group.members.length} 位書友
              {cloud.connected ? '共讀中' : '離線暫存'}
            </span>
          </div>

          <span
            aria-hidden="true"
            className="hidden md:inline-block w-px h-4 bg-bamboo-deep/20 dark:bg-bamboo-mid/20"
          />

          <span className="hidden md:inline-flex items-center gap-1 text-xs font-mono tabular-nums text-ink-wash dark:text-ink-paper-light/75">
            <span>
              {subjectCount}/{MAX_SUBJECT_ISLANDS}
            </span>
            <span className="font-sans">{APP_COPY.islandScene.islandsCountLabel}</span>
          </span>
        </div>
      </header>

      {/* Active Layout Edit Mode Banner */}
      <AnimatePresence>
        {isLayoutEditMode && subjectCount > 0 && (
          <motion.div
            key="island-layout-banner"
            initial={{ opacity: 0, transform: 'translate3d(-50%, -8px, 0)' }}
            animate={{ opacity: 1, transform: 'translate3d(-50%, 0, 0)' }}
            exit={{ opacity: 0, transform: 'translate3d(-50%, -8px, 0)' }}
            transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
            className="fixed top-[4.5rem] sm:top-20 left-1/2 z-30 max-w-[94vw] flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-mineral-cyan text-xuan-elevated shadow-xuan-float text-xs sm:text-sm"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
            <span className="font-kaiti tracking-wide truncate">
              拖曳空島調整格局 · 點擊「−／＋」或拖曳右下角縮放各島大小
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsLayoutEditMode(false);
                setEditingIslandId(null);
              }}
              className="ml-1 px-2.5 py-0.5 rounded-full bg-xuan-elevated/20 hover:bg-xuan-elevated/35 text-xs font-sans font-medium transition-colors duration-150 shrink-0"
            >
              完成
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Zoomable & Pannable Floating Islands Sky Stage */}
      <main className="relative z-10 flex-1 min-h-0 flex flex-col">
        {subjectCount === 0 ? (
          /* Composed Shuimo Empty State */
          <div className="flex-1 flex flex-col items-center justify-center px-6 pb-20 text-center">
            <motion.div
              initial={{ opacity: 0, transform: reduceMotion ? 'scale(1)' : 'translate3d(0, 20px, 0) scale(0.94)' }}
              animate={{ opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' }}
              transition={{ type: 'spring', stiffness: 120, damping: 18 }}
              className="flex flex-col items-center max-w-md"
            >
              <div className="w-52 sm:w-60 opacity-70 animate-island-float">
                <InkIslandArtwork variantIndex={0} />
              </div>
              <p className="mt-2 font-kaiti text-lg sm:text-xl text-ink-deep dark:text-ink-paper-light tracking-wide leading-relaxed">
                {APP_COPY.islandScene.emptyIslandsPrompt}
              </p>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleOpenCreate();
                }}
                className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl font-sans text-sm font-medium bg-ink-deep text-xuan-paper dark:bg-xuan-paper dark:text-night-ink shadow-xuan-whisper hover:opacity-90 transition-[opacity,transform] duration-150 tactile-press"
              >
                <Plus className="w-4 h-4" />
                <span>{APP_COPY.islandScene.createSubjectSubmit}</span>
              </button>
            </motion.div>
          </div>
        ) : (
          /* Unified Zoomable, Pannable, Arrangeable Open-Sky Archipelago (Desktop, iPad & Mobile) */
          <div
            ref={skyViewportRef}
            onPointerDown={handleSkyPointerDown}
            onPointerMove={handleSkyPointerMove}
            onPointerUp={handleSkyPointerUp}
            onPointerCancel={handleSkyPointerUp}
            style={{ touchAction: 'none' }}
            className={`relative flex-1 w-full overflow-hidden ${
              isPanningSky ? 'cursor-grabbing' : 'cursor-grab'
            }`}
          >
            <div
              ref={skyStageRef}
              style={{
                transform: `translate3d(${camera.panX.toFixed(1)}px, ${camera.panY.toFixed(1)}px, 0) scale(${camera.zoom})`,
                transformOrigin: '50% 50%',
              }}
              className="relative w-full h-full max-w-[1600px] mx-auto will-change-transform"
            >
              {/* Animated Flying Skiffs gliding dynamically between islands as they move */}
              <FlyingSkiffsLayer subjects={group.subjects} className="z-0" />

              {/* Floating Shuimo Subject Islands positioned across customizable cloud strata */}
              <div className="relative z-10 w-full h-full">
                {group.subjects.map((subject, index) => {
                  const isElevated =
                    armedSubjectId === subject.id ||
                    enteringSubjectId === subject.id ||
                    editingIslandId === subject.id ||
                    activeDragIslandId === subject.id ||
                    activeResizeIslandId === subject.id;
                  return (
                    <div
                      key={subject.id}
                      style={{
                        left: `${subject.position.x}%`,
                        top: `${subject.position.y}%`,
                      }}
                      className={[
                        'absolute -translate-x-1/2 -translate-y-1/2',
                        isElevated ? 'z-30' : 'z-10 hover:z-30 focus-within:z-30',
                      ].join(' ')}
                    >
                      {renderIslandNode(subject, index)}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Bottom-Left Sky Camera Zoom & Archipelago Layout Control Pill */}
      {subjectCount > 0 && (
        <div
          data-sky-control="true"
          onClick={(e) => e.stopPropagation()}
          style={{
            bottom: 'max(1.25rem, env(safe-area-inset-bottom, 1.25rem))',
            left: 'max(1rem, env(safe-area-inset-left, 1rem))',
          }}
          className="fixed z-30 inline-flex items-center gap-1.5 px-2 py-1.5 rounded-2xl bg-xuan-elevated/95 dark:bg-night-slate/95 backdrop-blur-md border border-bamboo-deep/20 dark:border-bamboo-mid/25 shadow-xuan-whisper"
        >
          {/* Zoom Out / Percentage / Zoom In */}
          <div className="inline-flex items-center rounded-xl bg-xuan-paper/85 dark:bg-night-elevated/85 border border-bamboo-deep/15 dark:border-bamboo-mid/20 p-0.5">
            <button
              type="button"
              onClick={() => zoomSkyAtPoint(camera.zoom - 0.18)}
              disabled={camera.zoom <= SKY_MIN_ZOOM + 0.01}
              aria-label="縮小空島視角"
              title="縮小觀看空島全景"
              className="p-1.5 rounded-lg text-ink-wash dark:text-ink-paper-light hover:bg-xuan-warm dark:hover:bg-night-slate disabled:opacity-35 transition-colors duration-150"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setCamera(INITIAL_SKY_CAMERA)}
              title="重設空島視角為 100%"
              className="px-1.5 py-0.5 text-[11px] font-mono tabular-nums text-ink-deep dark:text-ink-paper-light hover:text-mineral-cyan dark:hover:text-mineral-cyan-soft min-w-[42px] text-center"
            >
              {Math.round(camera.zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => zoomSkyAtPoint(camera.zoom + 0.18)}
              disabled={camera.zoom >= SKY_MAX_ZOOM - 0.01}
              aria-label="放大空島視角"
              title="放大細看空島水墨"
              className="p-1.5 rounded-lg text-ink-wash dark:text-ink-paper-light hover:bg-xuan-warm dark:hover:bg-night-slate disabled:opacity-35 transition-colors duration-150"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          {isCustomCamera && (
            <button
              type="button"
              onClick={() => setCamera(INITIAL_SKY_CAMERA)}
              aria-label="重設空島視角"
              title="回到預設視角"
              className="p-1.5 rounded-xl text-ink-wash dark:text-ink-mist hover:text-ink-deep dark:hover:text-ink-paper-light hover:bg-xuan-warm dark:hover:bg-night-elevated transition-colors duration-150"
            >
              <LocateFixed className="w-4 h-4" />
            </button>
          )}

          {onUpdateIslandLayout && (
            <>
              <span
                aria-hidden="true"
                className="w-px h-5 bg-bamboo-deep/20 dark:bg-bamboo-mid/20"
              />
              <button
                type="button"
                aria-pressed={isLayoutEditMode}
                onClick={() => {
                  setIsLayoutEditMode((prev) => {
                    const next = !prev;
                    if (!next) setEditingIslandId(null);
                    setArmedSubjectId(null);
                    return next;
                  });
                }}
                title={isLayoutEditMode ? '完成空島格局調整' : '拖曳位置與調整各空島大小'}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium transition-colors duration-150 tactile-press ${
                  isLayoutEditMode
                    ? 'bg-mineral-cyan text-xuan-elevated shadow-sm'
                    : 'text-ink-deep dark:text-ink-paper-light hover:bg-xuan-warm dark:hover:bg-night-elevated'
                }`}
              >
                {isLayoutEditMode ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span className="font-kaiti">完成格局</span>
                  </>
                ) : (
                  <>
                    <SlidersHorizontal className="w-3.5 h-3.5 text-mineral-cyan dark:text-mineral-cyan-soft" />
                    <span className="font-kaiti">調整格局</span>
                  </>
                )}
              </button>

              {isLayoutEditMode && onResetIslandsLayout && (
                <button
                  type="button"
                  onClick={() => {
                    onResetIslandsLayout(group.id);
                    setCamera(INITIAL_SKY_CAMERA);
                  }}
                  aria-label="重設所有空島預設格局與大小"
                  title="恢復預設格局"
                  className="inline-flex items-center gap-1 px-2 py-1.5 rounded-xl text-xs text-ink-wash dark:text-ink-mist hover:text-cinnabar dark:hover:text-cinnabar-soft hover:bg-xuan-warm dark:hover:bg-night-elevated transition-colors duration-150 tactile-press"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline font-kaiti">恢復預設</span>
                </button>
              )}
            </>
          )}
        </div>
      )}

      {/* Gentle Max-15 Capacity Notice Toast */}
      <AnimatePresence>
        {limitNoticeVisible && (
          <motion.div
            key="max-islands-toast"
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, transform: 'translate3d(-50%, 12px, 0) scale(0.96)' }}
            animate={{ opacity: 1, transform: 'translate3d(-50%, 0, 0) scale(1)' }}
            exit={{ opacity: 0, transform: 'translate3d(-50%, 8px, 0) scale(0.96)' }}
            transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
            className="fixed z-40 left-1/2 bottom-24 sm:bottom-8 max-w-[calc(100vw-2rem)] px-4 py-2.5 rounded-2xl bg-xuan-elevated/95 dark:bg-night-slate/95 backdrop-blur-md border border-cinnabar/35 shadow-xuan-float text-xs sm:text-sm font-sans text-ink-deep dark:text-ink-paper-light text-center"
          >
            {APP_COPY.islandScene.maxReachedNotice}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Bottom-Right Realistic Small Chinese Ink Brush FAB */}
      <InkBrushFab
        count={subjectCount}
        maxCount={MAX_SUBJECT_ISLANDS}
        onClick={handleOpenCreate}
      />

      {/* Create Subject Modal with 15 Live Image-1 Shuimo Island Previews */}
      <CreateSubjectModal
        open={modalOpen}
        existingSubjects={group.subjects}
        onClose={() => setModalOpen(false)}
        onCreate={handleCreateSubject}
      />
    </div>
  );
};

export default GroupIslandsPage;
